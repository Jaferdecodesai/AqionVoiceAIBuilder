import importlib
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


class ImportTest(unittest.TestCase):
    def test_core_modules_import_without_models(self):
        for name in ("languages", "prompt", "analysis", "services", "pipeline", "main"):
            importlib.import_module(name)

    def test_pipecat_runtime_imports_when_installed(self):
        try:
            import pipecat  # noqa: F401
        except ImportError:
            self.skipTest("pipecat-ai is not installed")
        from pipeline import load_runtime

        runtime = load_runtime()
        self.assertIn("SmallWebRTCTransport", runtime)
        self.assertIn("LocalSmartTurnAnalyzerV3", runtime)
        self.assertIn("SileroVADAnalyzer", runtime)

    def test_voice_cloning_inputs_are_rejected(self):
        from services import _reject_clone_reference

        self.assertEqual(_reject_clone_reference("speaker.wav"), "")
        self.assertEqual(_reject_clone_reference("/tmp/ref.mp3"), "")
        self.assertEqual(_reject_clone_reference("af_heart"), "af_heart")


if __name__ == "__main__":
    unittest.main()
