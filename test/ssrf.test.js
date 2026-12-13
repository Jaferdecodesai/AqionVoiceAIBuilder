import assert from "node:assert/strict";
import test from "node:test";
import { fetchPublic, isBlockedAddress, resolvePublicAddress, vettedUrl } from "../server/ssrf.js";

test("blocks private, loopback, link-local, unspecified, CGNAT, and IPv4-mapped addresses", () => {
  for (const address of [
    "0.0.0.0",
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "100.127.255.255",
    "::1",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "::ffff:7f00:1",
  ]) {
    assert.equal(isBlockedAddress(address), true, address);
  }
});

test("allows public addresses", () => {
  for (const address of ["8.8.8.8", "1.1.1.1", "100.128.0.1", "2606:4700:4700::1111"]) {
    assert.equal(isBlockedAddress(address), false, address);
  }
});

test("rejects a loopback URL before connecting", async () => {
  let called = false;
  await assert.rejects(
    () => fetchPublic("http://127.0.0.1/secret", { request: async () => { called = true; return { status: 200, headers: {}, body: "" }; } }),
    /Private or local/,
  );
  assert.equal(called, false);
});

test("pins the resolved public address into the request", async () => {
  const seen = [];
  const lookup = async () => [{ address: "8.8.8.8", family: 4 }];
  const request = async ({ address }) => {
    seen.push(address);
    return { status: 200, headers: { "content-type": "text/html" }, body: Buffer.from("<html></html>") };
  };
  const result = await fetchPublic("https://example.com/about", { lookup, request });
  assert.deepEqual(seen, ["8.8.8.8"]);
  assert.equal(result.pinnedAddress, "8.8.8.8");
  assert.equal(result.finalUrl, "https://example.com/about");
});

test("re-checks DNS on every redirect and stops a rebound private target", async () => {
  const lookups = [["1.1.1.1", 4], ["10.0.0.8", 4]];
  const lookup = async () => {
    const [address, family] = lookups.shift();
    return [{ address, family }];
  };
  const seen = [];
  const request = async ({ address }) => {
    seen.push(address);
    return { status: 302, headers: { location: "http://rebound.internal/admin" }, body: Buffer.from("") };
  };
  await assert.rejects(
    () => fetchPublic("https://public.example/start", { lookup, request }),
    /Private or local/,
  );
  assert.deepEqual(seen, ["1.1.1.1"]);
});

test("follows a redirect only after the next address is public", async () => {
  const lookups = [["1.1.1.1", 4], ["8.8.4.4", 4]];
  const lookup = async () => {
    const [address, family] = lookups.shift();
    return [{ address, family }];
  };
  const seen = [];
  const request = async ({ url, address }) => {
    seen.push([url.hostname, address]);
    if (url.hostname === "public.example") return { status: 302, headers: { location: "https://cdn.example/page" }, body: Buffer.from("") };
    return { status: 200, headers: { "content-type": "text/html" }, body: Buffer.from("<html>ok</html>") };
  };
  const result = await fetchPublic("https://public.example/start", { lookup, request });
  assert.deepEqual(seen, [["public.example", "1.1.1.1"], ["cdn.example", "8.8.4.4"]]);
  assert.equal(result.finalUrl, "https://cdn.example/page");
});

test("rejects non-http URLs and credentialed URLs", () => {
  assert.throws(() => vettedUrl("file:///etc/passwd"), /HTTP and HTTPS/);
  assert.throws(() => vettedUrl("http://user:pass@example.com"), /credentials/);
});

test("resolvePublicAddress rejects a hostname that also has a private record", async () => {
  const lookup = async () => [{ address: "8.8.8.8", family: 4 }, { address: "127.0.0.1", family: 4 }];
  await assert.rejects(() => resolvePublicAddress("split.example", lookup), /Private or local/);
});
