/**
 * Voice route table for the six supported languages.
 * Keep this aligned with agent/languages.py. Tests assert both against the same codes.
 *
 * Smart Turn v3 is used for English, Arabic, and Hindi. Malayalam, Tamil, and
 * Filipino use a VAD silence timer because Smart Turn v3 is not validated for them.
 * Filipino speech recognition uses Whisper's Tagalog code (`tl`).
 */

export const KNOWLEDGE_LIMIT = 50_000;

export const SUPPORTED_LANGUAGES = [
  {
    code: "en-US",
    label: "English",
    nativeLabel: "English",
    stt: "whisper",
    whisperLanguage: "en",
    tts: "kokoro",
    defaultVoiceId: "af_heart",
    turn: "smart_turn_v3",
  },
  {
    code: "ar-AE",
    label: "Arabic",
    nativeLabel: "العربية",
    stt: "whisper",
    whisperLanguage: "ar",
    tts: "voxcpm2",
    defaultVoiceId: "default",
    turn: "smart_turn_v3",
  },
  {
    code: "hi-IN",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    stt: "indic_conformer",
    whisperLanguage: null,
    indicLanguage: "hi",
    tts: "indic_parler",
    defaultVoiceId: "hindi-clear",
    turn: "smart_turn_v3",
  },
  {
    code: "ml-IN",
    label: "Malayalam",
    nativeLabel: "മലയാളം",
    stt: "indic_conformer",
    whisperLanguage: null,
    indicLanguage: "ml",
    tts: "indic_parler",
    defaultVoiceId: "malayalam-clear",
    turn: "vad_timer",
  },
  {
    code: "ta-IN",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    stt: "indic_conformer",
    whisperLanguage: null,
    indicLanguage: "ta",
    tts: "indic_parler",
    defaultVoiceId: "tamil-clear",
    turn: "vad_timer",
  },
  {
    code: "fil-PH",
    label: "Tagalog",
    nativeLabel: "Tagalog",
    stt: "whisper",
    whisperLanguage: "tl",
    tts: "voxcpm2",
    defaultVoiceId: "default",
    turn: "vad_timer",
  },
];

export const LANGUAGE_BY_CODE = Object.fromEntries(SUPPORTED_LANGUAGES.map((language) => [language.code, language]));

export const ARABIC_VARIANTS = [
  { id: "gulf", label: "Gulf Arabic (UAE colloquial)" },
  { id: "msa", label: "Modern Standard Arabic" },
];

export function languageRoute(code) {
  return LANGUAGE_BY_CODE[String(code || "")] || null;
}

export function normalizeArabicVariant(value) {
  return value === "msa" ? "msa" : "gulf";
}
