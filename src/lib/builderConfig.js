import { STORAGE_KEYS, readStored, writeStored } from "./storage.js";
import { SUPPORTED_LANGUAGES } from "../../server/languages.js";

export const LANGUAGES = SUPPORTED_LANGUAGES.map(({ code, label, nativeLabel, defaultVoiceId }) => ({
  code, label, nativeLabel, defaultVoiceId,
}));

export const DEFAULT_CONFIG = {
  client: { name: "Your Client", tagline: "AI-powered customer conversations", website: "", maps: "", linkedin: "", instagram: "", facebook: "" },
  brand: { primary: "#2563EB", accent: "#059669", background: "#F8FAFC", logo: "", font: "Plus Jakarta Sans" },
  media: [],
  knowledge: { text: "", fileName: "", extractedText: "" },
  research: { status: "idle", sources: [], summary: "", facts: [] },
  arabicVariant: "gulf",
  agents: [{ id: crypto.randomUUID(), language: "en-US", label: "English", voiceId: "af_heart" }],
  recommendations: [],
  updatedAt: new Date().toISOString(),
};

function supportedAgent(agent) {
  const language = LANGUAGES.find((item) => item.code === agent?.language);
  if (!language) return null;
  return {
    id: agent.id || crypto.randomUUID(),
    language: language.code,
    label: language.label,
    voiceId: String(agent.voiceId || language.defaultVoiceId),
  };
}

export function loadConfig() {
  const saved = readStored(STORAGE_KEYS.config, null);
  if (!saved) return DEFAULT_CONFIG;
  const agents = (saved.agents || []).map(supportedAgent).filter(Boolean);
  return {
    ...DEFAULT_CONFIG, ...saved,
    client: { ...DEFAULT_CONFIG.client, ...(saved.client || {}) },
    brand: { ...DEFAULT_CONFIG.brand, ...(saved.brand || {}) },
    knowledge: { ...DEFAULT_CONFIG.knowledge, ...(saved.knowledge || {}) },
    research: { ...DEFAULT_CONFIG.research, ...(saved.research || {}) },
    arabicVariant: saved.arabicVariant === "msa" ? "msa" : "gulf",
    agents: agents.length ? agents : DEFAULT_CONFIG.agents,
  };
}

export function saveConfig(config) {
  writeStored(STORAGE_KEYS.config, { ...config, updatedAt: new Date().toISOString() });
}

export function exportableConfig(config) {
  return { ...config, exportedAt: new Date().toISOString() };
}

export const EMBEDDED_BUILD_RULES = {
  scraping: ["Fetch public HTML directly", "Pin DNS and block private addresses", "Never invent client facts", "Keep secrets server-side"],
  mobile: ["44px minimum touch targets", "Safe-area aware", "Mobile-first layout", "Language selector fits 375px"],
  interaction: ["150–300ms feedback", "Async loading state", "Reduced-motion support", "No hover-only actions"],
  responsive: ["Fluid type and spacing", "Content-driven breakpoints", "No horizontal overflow", "Card-based mobile data"],
  visual: ["Token-driven client branding", "WCAG AA contrast", "Consistent Lucide icons", "No decorative 3D effects"],
};
