import { timingSafeEqual } from "node:crypto";

const TTL_MS = 30 * 60 * 1000;
const calls = new Map();

const LEAD_FIELDS = ["customer_name", "company_name", "phone_number", "email", "requirement_summary", "location"];
const EMPTY_LEAD = /^(none|unknown|not (provided|captured|available)|n\/a|—|-)$/i;

export function resetCalls() {
  calls.clear();
}

export function pruneCalls(now = Date.now()) {
  for (const [id, row] of calls) {
    if (row.expiresAt <= now) calls.delete(id);
  }
}

export function rememberCall(id, record = {}, now = Date.now()) {
  calls.set(id, {
    id,
    ready: false,
    summary: "",
    lead: null,
    transcript: [],
    ...record,
    expiresAt: now + TTL_MS,
  });
  return calls.get(id);
}

export function cleanLead(lead) {
  if (!lead || typeof lead !== "object") return null;
  const cleaned = {};
  for (const key of LEAD_FIELDS) {
    const value = String(lead[key] || "").trim().replace(/\.$/, "");
    if (!value || EMPTY_LEAD.test(value)) continue;
    cleaned[key] = value.slice(0, 240);
  }
  return Object.keys(cleaned).length ? cleaned : null;
}

export function normalizeTranscript(items, callId) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item, index) => {
      const text = String(item?.text || item?.content || "").trim();
      if (!text) return null;
      const speaker = item?.speaker === "agent" || item?.role === "agent" || item?.role === "assistant" ? "agent" : "user";
      return { id: String(item?.id || `${callId}-${index}`), speaker, text, isFinal: item?.isFinal !== false };
    })
    .filter(Boolean);
}

export function resultShape({ ready, summary = "", lead = null, transcript = [], callId = "" }) {
  return {
    ok: true,
    ready: Boolean(ready),
    summary: ready ? String(summary || "") : "",
    lead: ready ? cleanLead(lead) : null,
    transcript: ready ? normalizeTranscript(transcript, callId) : [],
  };
}

export function saveCallResult(id, body, now = Date.now()) {
  pruneCalls(now);
  const existing = calls.get(id);
  if (!existing || existing.expiresAt <= now) return false;
  calls.set(id, {
    ...existing,
    ready: true,
    summary: String(body?.summary || ""),
    lead: cleanLead(body?.lead),
    transcript: normalizeTranscript(body?.transcript, id),
    expiresAt: now + TTL_MS,
  });
  return true;
}

export function readCallResult(id, now = Date.now()) {
  pruneCalls(now);
  const row = calls.get(id);
  if (!row || row.expiresAt <= now || !row.ready) return resultShape({ ready: false, callId: id });
  return resultShape({ ready: true, summary: row.summary, lead: row.lead, transcript: row.transcript, callId: id });
}

export function internalSecretMatches(header) {
  const expected = String(process.env.AGENT_INTERNAL_SECRET || "");
  const received = String(header || "");
  if (!expected || !received) return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(received);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
