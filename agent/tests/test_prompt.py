import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from prompt import build_system_prompt


class PromptTest(unittest.TestCase):
    def test_uses_client_facts_and_refuses_invention(self):
        text = build_system_prompt(
            client_name="Harbor Clinic",
            tagline="Care, clearly",
            facts=[{"label": "Hours", "value": "Sunday 9 to 5", "source": "https://harbor.example"}],
            knowledge="Walk-ins are accepted.",
            language="en-US",
        )
        self.assertIn("Harbor Clinic", text)
        self.assertIn("Care, clearly", text)
        self.assertIn("Sunday 9 to 5", text)
        self.assertIn("Walk-ins are accepted.", text)
        self.assertIn("Never invent", text)
        self.assertIn("say you do not know", text)
        self.assertIn("Reply in English.", text)

    def test_arabic_variants_change_the_spoken_register(self):
        gulf = build_system_prompt(client_name="Harbor", language="ar-AE", arabic_variant="gulf")
        msa = build_system_prompt(client_name="Harbor", language="ar-AE", arabic_variant="msa")
        self.assertIn("Gulf Arabic", gulf)
        self.assertIn("UAE", gulf)
        self.assertIn("Modern Standard Arabic", msa)
        self.assertNotIn("Use colloquial Gulf phrasing", msa)

    def test_non_arabic_calls_ignore_the_variant(self):
        text = build_system_prompt(client_name="Harbor", language="hi-IN", arabic_variant="msa")
        self.assertIn("Reply in Hindi.", text)
        self.assertNotIn("Modern Standard Arabic", text)

    def test_knowledge_is_capped(self):
        text = build_system_prompt(client_name="Harbor", knowledge="x" * 60_000, language="ta-IN")
        self.assertLessEqual(text.count("x"), 50_000)
        self.assertIn("Reply in Tamil.", text)


if __name__ == "__main__":
    unittest.main()
