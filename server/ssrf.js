import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

/**
 * Public-page fetch that pins DNS.
 *
 * A check-then-connect using the hostname again can be rebound to a private
 * address between the lookup and the socket. This module resolves the name,
 * rejects private, loopback, link-local, IPv4-mapped, unspecified, and CGNAT
 * answers, then connects to that address with the original hostname only as
 * the Host header and TLS server name. Every redirect is resolved again.
 */

const block4 = new net.BlockList();
const block6 = new net.BlockList();

// Private, loopback, link-local, unspecified (0.0.0.0/8), CGNAT, and
// non-global ranges a public page fetch must not reach.
const IPV4_SUBNETS = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

const IPV6_SUBNETS = [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
  // NAT64 prefixes can embed an IPv4 target. The IPv4-mapped range is not
  // listed here: Node treats ::ffff:0:0/96 as every IPv4 address.
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["2001:db8::", 32],
];

for (const [address, prefix] of IPV4_SUBNETS) block4.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of IPV6_SUBNETS) block6.addSubnet(address, prefix, "ipv6");

function expandIPv6(ip) {
  const value = ip.toLowerCase();
  if (value.includes(".")) return null;
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1) {
    if (head.length !== 8) return null;
    return head.map((part) => part.padStart(4, "0"));
  }
  const missing = 8 - head.length - tail.length;
  if (missing < 0) return null;
  return [...head, ...Array(missing).fill("0"), ...tail].map((part) => part.padStart(4, "0"));
}

function isIpv4Mapped(ip) {
  if (/^::ffff:\d{1,3}(?:\.\d{1,3}){3}$/i.test(ip)) return true;
  const parts = expandIPv6(ip);
  return Boolean(parts && parts.slice(0, 5).every((part) => part === "0000") && parts[5] === "ffff");
}

const PRIVATE_MESSAGE = "Private or local network URLs are not allowed.";
const MAX_BODY_BYTES = 800_000;

export function isBlockedAddress(ip) {
  const value = String(ip || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  const family = net.isIP(value);
  if (family === 0) return true;
  // Block every IPv4-mapped address, including ones whose embedded IPv4 is public.
  if (family === 6 && isIpv4Mapped(value)) return true;
  try {
    return family === 4 ? block4.check(value, "ipv4") : block6.check(value, "ipv6");
  } catch {
    return true;
  }
}

export function vettedUrl(value) {
  let url;
  try {
    url = new URL(String(value || ""));
  } catch {
    throw new Error("Source URL is not valid.");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP and HTTPS sources are supported.");
  if (url.username || url.password) throw new Error("Source URLs must not include credentials.");
  if (!url.hostname) throw new Error("Source hostname is missing.");
  return url;
}

export async function resolvePublicAddress(hostname, lookup = dns.lookup) {
  const host = String(hostname || "").trim().replace(/\.$/, "");
  if (!host) throw new Error("Source hostname is missing.");
  if (net.isIP(host)) {
    if (isBlockedAddress(host)) throw new Error(PRIVATE_MESSAGE);
    return { address: host, family: net.isIP(host) };
  }
  let records;
  try {
    records = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve ${host}.`);
  }
  if (!Array.isArray(records) || records.length === 0) throw new Error(`Could not resolve ${host}.`);
  if (records.some((record) => isBlockedAddress(record.address))) throw new Error(PRIVATE_MESSAGE);
  const chosen = records[0];
  return { address: chosen.address, family: chosen.family === 6 ? 6 : 4 };
}

function readBody(response) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    response.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        response.destroy();
        reject(new Error("Source page is too large."));
        return;
      }
      chunks.push(chunk);
    });
    response.on("end", () => resolve(Buffer.concat(chunks)));
    response.on("error", reject);
  });
}

export function requestPinned({ url, address, family }) {
  const lib = url.protocol === "https:" ? https : http;
  const port = url.port || (url.protocol === "https:" ? 443 : 80);
  return new Promise((resolve, reject) => {
    const req = lib.request({
      host: address,
      servername: url.hostname,
      port,
      family,
      method: "GET",
      path: `${url.pathname || "/"}${url.search}`,
      headers: {
        Host: url.host,
        "User-Agent": "AqionVoiceAgentAI/1.0 (+https://aqionlabs.com)",
        Accept: "text/html,application/xhtml+xml",
      },
      timeout: 15000,
    }, async (response) => {
      try {
        const body = await readBody(response);
        resolve({ status: response.statusCode || 0, headers: response.headers, body });
      } catch (error) {
        reject(error);
      }
    });
    req.on("timeout", () => req.destroy(new Error("Source timed out.")));
    req.on("error", reject);
    req.end();
  });
}

export async function fetchPublic(rawUrl, options = {}) {
  const lookup = options.lookup || dns.lookup;
  const request = options.request || requestPinned;
  const maxRedirects = options.maxRedirects ?? 5;
  let current = vettedUrl(rawUrl);
  const seen = new Set();

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (seen.has(current.href)) throw new Error("Redirect loop.");
    seen.add(current.href);
    const pinned = await resolvePublicAddress(current.hostname, lookup);
    const response = await request({ url: current, address: pinned.address, family: pinned.family });
    const status = Number(response.status || 0);
    if (status >= 300 && status < 400) {
      if (hop === maxRedirects) throw new Error("Too many redirects.");
      const location = response.headers?.location || response.headers?.Location;
      if (!location) throw new Error("Redirect missing a Location header.");
      current = vettedUrl(new URL(location, current).href);
      continue;
    }
    if (status < 200 || status >= 300) throw new Error(`Source returned ${status}`);
    return { ...response, finalUrl: current.href, pinnedAddress: pinned.address };
  }
  throw new Error("Too many redirects.");
}
