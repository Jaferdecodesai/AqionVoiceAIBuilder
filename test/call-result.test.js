import assert from "node:assert/strict";
import test from "node:test";
import { cleanLead, resetCalls } from "../server/calls.js";
import { createApp } from "../server/app.js";

async function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function request(port, method, path, body, headers = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() };
}

test("cleanLead drops empty and placeholder fields", () => {
  assert.equal(cleanLead({ customer_name: "Not captured", email: "", phone_number: "  " }), null);
  assert.deepEqual(cleanLead({ customer_name: "Amina", company_name: "N/A", phone_number: "+971500000000" }), {
    customer_name: "Amina",
    phone_number: "+971500000000",
  });
});

test("call result keeps the polled shape and the internal route stays private", async () => {
  process.env.AGENT_INTERNAL_SECRET = "test-secret";
  resetCalls();
  const calls = [];
  const app = await createApp({
    serveClient: false,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
    },
  });
  const server = await listen(app);
  const port = server.address().port;
  try {
    const health = await request(port, "GET", "/api/health");
    assert.equal(health.json.ok, true);
    assert.equal(health.json.voice, "pipecat");
    assert.equal("retellDefault" in health.json, false);
    assert.equal("firecrawl" in health.json, false);
    assert.deepEqual(health.json.languages, ["en-US", "ar-AE", "hi-IN", "ml-IN", "ta-IN", "fil-PH"]);

    const config = await request(port, "GET", "/api/voice/config");
    assert.equal(config.json.languages.length, 6);
    assert.deepEqual(config.json.arabicVariants.map((item) => item.id), ["gulf", "msa"]);

    const missing = await request(port, "POST", "/api/calls/result", {});
    assert.equal(missing.status, 400);

    const unknown = await request(port, "POST", "/api/calls/result", { callId: "not-a-session" });
    assert.deepEqual(Object.keys(unknown.json).sort(), ["lead", "ok", "ready", "summary", "transcript"]);
    assert.equal(unknown.json.ok, true);
    assert.equal(unknown.json.ready, false);
    assert.equal(unknown.json.summary, "");
    assert.equal(unknown.json.lead, null);
    assert.deepEqual(unknown.json.transcript, []);

    const denied = await request(port, "POST", "/internal/calls/abc/result", { summary: "secret" });
    assert.equal(denied.status, 401);

    const session = await request(port, "POST", "/api/voice/session", {
      language: "ar-AE",
      arabicVariant: "msa",
      voiceId: "default",
      client: { clientName: "Harbor Clinic", tagline: "Care, clearly", facts: [{ label: "Hours", value: "9 to 5" }], knowledge: "Open Sunday." },
    });
    assert.equal(session.status, 200);
    assert.equal(session.json.ok, true);
    assert.equal(session.json.signalingUrl, "/api/voice/offer");
    assert.equal(session.json.language, "ar-AE");
    const forwarded = JSON.parse(calls[0].options.body);
    assert.equal(forwarded.language, "ar-AE");
    assert.equal(forwarded.arabicVariant, "msa");
    assert.equal(forwarded.client.clientName, "Harbor Clinic");
    assert.equal(forwarded.client.knowledge, "Open Sunday.");
    assert.equal(calls[0].options.headers.AGENT_INTERNAL_SECRET, "test-secret");

    const pending = await request(port, "POST", "/api/calls/result", { callId: session.json.callId });
    assert.equal(pending.json.ready, false);

    const stored = await request(port, "POST", `/internal/calls/${session.json.callId}/result`, {
      summary: "Amina asked about Sunday hours.",
      lead: { customer_name: "Amina", email: "not captured", phone_number: "+971500000000" },
      transcript: [{ speaker: "user", text: "Are you open Sunday?" }, { role: "assistant", text: "I do not know." }],
    }, { AGENT_INTERNAL_SECRET: "test-secret" });
    assert.equal(stored.status, 200);

    const ready = await request(port, "POST", "/api/calls/result", { callId: session.json.callId });
    assert.equal(ready.json.ok, true);
    assert.equal(ready.json.ready, true);
    assert.equal(ready.json.summary, "Amina asked about Sunday hours.");
    assert.deepEqual(ready.json.lead, { customer_name: "Amina", phone_number: "+971500000000" });
    assert.equal(ready.json.transcript.length, 2);
    assert.equal(ready.json.transcript[0].speaker, "user");
    assert.equal(ready.json.transcript[1].speaker, "agent");
    assert.equal(typeof ready.json.transcript[0].id, "string");
    assert.equal(ready.json.transcript[0].isFinal, true);

    const removed = await request(port, "POST", "/api/voice/session", { language: "de-DE" });
    assert.equal(removed.status, 400);

    const gone = await request(port, "POST", "/api/retell/web-call", {});
    assert.equal(gone.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
