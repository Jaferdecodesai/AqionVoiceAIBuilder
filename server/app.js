import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import "./load-env.js";
import express from "express";
import mammoth from "mammoth";
import multer from "multer";
import nodemailer from "nodemailer";
import pdfParse from "pdf-parse";
import { createServer as createViteServer } from "vite";
import {
  internalSecretMatches,
  readCallResult,
  rememberCall,
  saveCallResult,
} from "./calls.js";
import { ARABIC_VARIANTS, KNOWLEDGE_LIMIT, SUPPORTED_LANGUAGES, languageRoute, normalizeArabicVariant } from "./languages.js";
import { fetchPublicPage } from "./scrape.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const defaultRecipient = process.env.AQION_NOTIFICATION_EMAIL || "jaferm@aqionlabs.com";

function apiError(response, error, status = 500) {
  console.error(error);
  response.status(status).json({ ok: false, error: error?.message || "Unexpected server error" });
}

function sourceLabel(key) {
  return { website: "Website", maps: "Google Maps", linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook" }[key] || key;
}

function factsFromPages(pages) {
  const facts = [];
  pages.forEach((page) => {
    if (page.title) facts.push({ label: "Page title", value: page.title, source: page.url });
    if (page.description) facts.push({ label: "Published description", value: page.description, source: page.url });
  });
  return facts.slice(0, 12);
}

function recommendationsFor(text) {
  const haystack = String(text || "").toLowerCase();
  const rules = [
    { terms: ["appointment", "booking", "schedule", "reservation"], title: "Automated appointment workflow", description: "Connect qualified voice enquiries to availability, confirmations and reminders.", evidence: "Booking or appointment language in supplied content" },
    { terms: ["quote", "quotation", "estimate", "pricing"], title: "AI-assisted quotation intake", description: "Structure requirements from calls and route complete requests to the estimating team.", evidence: "Quote or pricing language in supplied content" },
    { terms: ["support", "service request", "maintenance", "complaint"], title: "Customer support triage", description: "Classify requests, capture urgency and hand off a clear case summary to the right team.", evidence: "Support or service language in supplied content" },
    { terms: ["property", "real estate", "listing", "viewing"], title: "Property enquiry qualification", description: "Capture preferences, budget signals and viewing intent before the human follow-up.", evidence: "Property-related language in supplied content" },
    { terms: ["restaurant", "menu", "delivery", "order"], title: "Conversational order and enquiry handling", description: "Answer common service questions and structure orders or reservation requests for staff review.", evidence: "Food service or order language in supplied content" },
    { terms: ["lead", "sales", "customer", "contact"], title: "Lead routing and follow-up automation", description: "Move structured AqionVOX call outcomes into an approved CRM or follow-up workflow.", evidence: "Lead, sales or customer language in supplied content" },
    { terms: ["document", "pdf", "form", "application"], title: "Document intake automation", description: "Classify uploaded documents, extract agreed fields and route exceptions for human review.", evidence: "Document or application language in supplied content" },
  ];
  return rules.filter((rule) => rule.terms.some((term) => haystack.includes(term))).slice(0, 3).map(({ title, description, evidence }) => ({ title, description, evidence }));
}

export function iceServers() {
  const servers = [];
  const stun = String(process.env.STUN_URL || "stun:stun.l.google.com:19302").trim();
  if (stun) servers.push({ urls: stun });
  const turn = String(process.env.TURN_URL || "").trim();
  if (turn) {
    servers.push({
      urls: turn,
      username: process.env.TURN_USERNAME || undefined,
      credential: process.env.TURN_PASSWORD || undefined,
    });
  }
  return servers;
}

function agentUrl() {
  return String(process.env.AGENT_URL || "http://127.0.0.1:7860").replace(/\/$/, "");
}

function clipKnowledge(value) {
  return String(value || "").slice(0, KNOWLEDGE_LIMIT);
}

function clipFacts(facts) {
  if (!Array.isArray(facts)) return [];
  return facts.slice(0, 40).map((fact) => {
    if (typeof fact === "string") return fact.slice(0, 500);
    return {
      label: String(fact?.label || "").slice(0, 120),
      value: String(fact?.value || "").slice(0, 500),
      source: String(fact?.source || "").slice(0, 300),
    };
  }).filter((fact) => (typeof fact === "string" ? fact.trim() : fact.value.trim()));
}

export async function createApp({ serveClient = true, fetchImpl = globalThis.fetch } = {}) {
  const app = express();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
  const isProduction = process.env.NODE_ENV === "production";
  const port = Number(process.env.PORT || 5173);
  const hmrPort = Number(process.env.HMR_PORT || port + 20000);

  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_request, response) => {
    response.json({
      ok: true,
      storage: "browser-only",
      voice: "pipecat",
      agentConfigured: Boolean(process.env.AGENT_URL),
      llmModel: process.env.LLM_MODEL || "qwen3:8b",
      smtp: Boolean(process.env.SMTP_HOST && process.env.EMAIL_FROM),
      languages: SUPPORTED_LANGUAGES.map((language) => language.code),
    });
  });

  app.get("/api/voice/config", (_request, response) => {
    response.json({
      ok: true,
      provider: "pipecat",
      languages: SUPPORTED_LANGUAGES,
      arabicVariants: ARABIC_VARIANTS,
      iceServers: iceServers(),
      knowledgeLimit: KNOWLEDGE_LIMIT,
    });
  });

  app.post("/api/client-research", async (request, response) => {
    try {
      const client = request.body?.client || {};
      const entries = ["website", "maps", "linkedin", "instagram", "facebook"].filter((key) => client[key]).map((key) => [key, client[key]]);
      const results = await Promise.all(entries.map(async ([key, rawUrl]) => {
        try {
          const page = await fetchPublicPage(rawUrl);
          return { key, url: page.url, label: sourceLabel(key), status: "captured", provider: "Direct public page", page };
        } catch (error) {
          return { key, url: rawUrl, label: sourceLabel(key), status: "unavailable", reason: error.message };
        }
      }));
      const pages = results.filter((item) => item.page).map((item) => item.page);
      const knowledge = clipKnowledge(request.body?.knowledge);
      const combined = [...pages.map((page) => `${page.title}\n${page.description}\n${page.text}`), knowledge].join("\n");
      const first = pages[0];
      const inferredName = first?.title?.split(/[|–—-]/)[0]?.trim();
      response.json({
        ok: true,
        client: client.name === "Your Client" && inferredName ? { name: inferredName } : {},
        sources: results.map(({ page, ...item }) => item),
        facts: factsFromPages(pages),
        summary: pages.length ? `Captured public content from ${pages.length} source${pages.length === 1 ? "" : "s"}. Review the extracted facts before using them in a client demo.` : "No public source content was captured. Only the supplied knowledge base was analysed.",
        recommendations: recommendationsFor(combined),
      });
    } catch (error) {
      apiError(response, error, 400);
    }
  });

  app.post("/api/knowledge/extract", upload.single("file"), async (request, response) => {
    try {
      if (!request.file) throw new Error("Choose a knowledge-base file first.");
      const ext = path.extname(request.file.originalname).toLowerCase();
      let text = "";
      if ([".txt", ".md", ".csv"].includes(ext)) text = request.file.buffer.toString("utf8");
      else if (ext === ".pdf") text = (await pdfParse(request.file.buffer)).text;
      else if (ext === ".docx") text = (await mammoth.extractRawText({ buffer: request.file.buffer })).value;
      else throw new Error("Supported knowledge files are PDF, DOCX, TXT, MD and CSV.");
      response.json({ ok: true, text: String(text || "").replace(/\u0000/g, "").trim().slice(0, KNOWLEDGE_LIMIT), fileName: request.file.originalname });
    } catch (error) {
      apiError(response, error, 400);
    }
  });

  app.post("/api/voice/session", async (request, response) => {
    try {
      const secret = String(process.env.AGENT_INTERNAL_SECRET || "");
      if (!secret) return response.status(503).json({ ok: false, error: "AGENT_INTERNAL_SECRET is not set." });
      const route = languageRoute(request.body?.language);
      if (!route) return response.status(400).json({ ok: false, error: "Choose one of the six supported languages." });
      const client = request.body?.client || {};
      const callId = crypto.randomUUID();
      const session = {
        callId,
        language: route.code,
        arabicVariant: normalizeArabicVariant(request.body?.arabicVariant),
        voiceId: String(request.body?.voiceId || route.defaultVoiceId).slice(0, 200),
        client: {
          clientName: String(client.clientName || client.name || "").slice(0, 200),
          tagline: String(client.tagline || "").slice(0, 300),
          facts: clipFacts(client.facts),
          knowledge: clipKnowledge(client.knowledge),
        },
      };
      rememberCall(callId, { language: route.code });
      let agentResponse;
      try {
        agentResponse = await fetchImpl(`${agentUrl()}/internal/sessions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", AGENT_INTERNAL_SECRET: secret },
          body: JSON.stringify(session),
          signal: AbortSignal.timeout(8000),
        });
      } catch (error) {
        return response.status(502).json({ ok: false, error: "The voice service is not reachable." });
      }
      if (!agentResponse.ok) {
        const detail = await agentResponse.json().catch(() => ({}));
        return response.status(502).json({ ok: false, error: detail.error || detail.detail || "The voice service rejected the session." });
      }
      response.json({
        ok: true,
        callId,
        signalingUrl: "/api/voice/offer",
        iceServers: iceServers(),
        language: route.code,
        turn: route.turn,
        voiceId: session.voiceId,
      });
    } catch (error) {
      apiError(response, error, 500);
    }
  });

  async function proxyOffer(request, response) {
    try {
      const upstream = await fetchImpl(`${agentUrl()}/api/offer`, {
        method: request.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request.body || {}),
        signal: AbortSignal.timeout(20000),
      });
      const payload = await upstream.json().catch(() => ({ ok: false, error: "The voice service returned an unreadable signalling response." }));
      response.status(upstream.status).json(payload);
    } catch (error) {
      apiError(response, error, 502);
    }
  }

  app.post("/api/voice/offer", proxyOffer);
  app.patch("/api/voice/offer", proxyOffer);

  app.post("/internal/calls/:id/result", (request, response) => {
    if (!internalSecretMatches(request.get("AGENT_INTERNAL_SECRET"))) {
      return response.status(401).json({ ok: false, error: "Unauthorized." });
    }
    const id = String(request.params.id || "");
    if (!saveCallResult(id, request.body || {})) {
      return response.status(404).json({ ok: false, error: "Unknown call." });
    }
    response.json({ ok: true });
  });

  app.post("/api/calls/result", (request, response) => {
    const callId = String(request.body?.callId || "").trim();
    if (!callId) return response.status(400).json({ ok: false, error: "A call ID is required." });
    response.json(readCallResult(callId));
  });

  app.post("/api/email-updates", async (request, response) => {
    try {
      const recipients = [...new Set((Array.isArray(request.body?.recipients) ? request.body.recipients : [defaultRecipient]).map((value) => String(value).trim().toLowerCase()).filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)))];
      const message = String(request.body?.message || "").trim();
      if (!recipients.length || !message) return response.status(400).json({ ok: false, error: "A valid recipient and call summary are required." });
      if (!process.env.SMTP_HOST || !process.env.EMAIL_FROM) return response.json({ ok: true, configured: false, sent: 0, recipients });
      const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: String(process.env.SMTP_SECURE).toLowerCase() === "true", auth: process.env.SMTP_USER && process.env.SMTP_PASS ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
      const result = await transport.sendMail({ from: process.env.EMAIL_FROM, to: recipients, subject: String(request.body?.subject || "AqionVOX call summary"), text: message });
      response.json({ ok: true, configured: true, sent: recipients.length, messageId: result.messageId });
    } catch (error) {
      apiError(response, error);
    }
  });

  app.use("/api", (_request, response) => {
    response.status(404).json({ ok: false, error: "Not found." });
  });
  app.use("/internal", (_request, response) => {
    response.status(404).json({ ok: false, error: "Not found." });
  });

  if (serveClient && isProduction) {
    const dist = path.join(root, "dist");
    app.use(express.static(dist));
    app.get(/.*/, (_request, response) => response.sendFile(path.join(dist, "index.html")));
  } else if (serveClient) {
    const vite = await createViteServer({ root, server: { middlewareMode: true, host: "0.0.0.0", hmr: { port: hmrPort } }, appType: "spa" });
    app.use(vite.middlewares);
  }

  return app;
}
