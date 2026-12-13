import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import languages


EXPECTED = [
    ("en-US", "whisper", "en", "kokoro", "smart_turn_v3"),
    ("ar-AE", "whisper", "ar", "voxcpm2", "smart_turn_v3"),
    ("hi-IN", "indic_conformer", None, "indic_parler", "smart_turn_v3"),
    ("ml-IN", "indic_conformer", None, "indic_parler", "vad_timer"),
    ("ta-IN", "indic_conformer", None, "indic_parler", "vad_timer"),
    ("fil-PH", "whisper", "tl", "voxcpm2", "vad_timer"),
]


class LanguageRouteTest(unittest.TestCase):
    def test_exact_table(self):
        actual = [
            (route.code, route.stt, route.whisper_language, route.tts, route.turn)
            for route in languages.ROUTES.values()
        ]
        self.assertEqual(actual, EXPECTED)

    def test_removed_languages_are_absent(self):
        for code in ("de-DE", "fr-FR", "it-IT", "es-ES", "ru-RU"):
            with self.assertRaises(ValueError):
                languages.route_for(code)

    def test_filipino_uses_whisper_tagalog_code(self):
        self.assertEqual(languages.route_for("fil-PH").whisper_language, "tl")


if __name__ == "__main__":
    unittest.main()
