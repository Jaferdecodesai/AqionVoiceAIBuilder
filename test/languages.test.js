import assert from "node:assert/strict";
import test from "node:test";
import { LANGUAGES } from "../src/lib/builderConfig.js";
import { SUPPORTED_LANGUAGES } from "../server/languages.js";

const EXPECTED = [
  ["en-US", "whisper", "en", "kokoro", "smart_turn_v3"],
  ["ar-AE", "whisper", "ar", "voxcpm2", "smart_turn_v3"],
  ["hi-IN", "indic_conformer", null, "indic_parler", "smart_turn_v3"],
  ["ml-IN", "indic_conformer", null, "indic_parler", "vad_timer"],
  ["ta-IN", "indic_conformer", null, "indic_parler", "vad_timer"],
  ["fil-PH", "whisper", "tl", "voxcpm2", "vad_timer"],
];

const REMOVED = ["de-DE", "fr-FR", "it-IT", "es-ES", "ru-RU"];

test("the route table is exactly the six supported languages", () => {
  assert.deepEqual(
    SUPPORTED_LANGUAGES.map((language) => [language.code, language.stt, language.whisperLanguage, language.tts, language.turn]),
    EXPECTED,
  );
  assert.deepEqual(LANGUAGES.map((language) => language.code), EXPECTED.map((row) => row[0]));
  for (const code of REMOVED) {
    assert.equal(SUPPORTED_LANGUAGES.some((language) => language.code === code), false);
    assert.equal(LANGUAGES.some((language) => language.code === code), false);
  }
});
