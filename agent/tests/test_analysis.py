import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import analysis


class AnalysisTest(unittest.TestCase):
    def test_clean_lead_drops_placeholders(self):
        self.assertIsNone(analysis.clean_lead({"customer_name": "Not captured", "email": ""}))
        self.assertEqual(
            analysis.clean_lead({"customer_name": "Amina", "phone_number": "+971500000000", "company_name": "N/A"}),
            {"customer_name": "Amina", "phone_number": "+971500000000"},
        )

    def test_request_uses_json_schema_and_disables_thinking(self):
        body = analysis.build_analysis_request(
            [{"speaker": "user", "text": "I am Amina."}],
            client_name="Harbor Clinic",
            model="qwen3:8b",
        )
        self.assertEqual(body["model"], "qwen3:8b")
        self.assertEqual(body["response_format"]["type"], "json_schema")
        self.assertIn("summary", body["response_format"]["json_schema"]["schema"]["required"])
        self.assertEqual(body["extra_body"]["chat_template_kwargs"]["enable_thinking"], False)
        self.assertIn("Amina", body["messages"][1]["content"])

    def test_parse_analysis_and_result_shape(self):
        parsed = analysis.parse_analysis_content(
            '{"summary": "Amina asked about hours.", "customer_name": "Amina", "company_name": "", "phone_number": "not captured", "email": "", "requirement_summary": "Sunday hours", "location": ""}'
        )
        body = analysis.result_body(parsed["summary"], parsed["lead"], [{"speaker": "user", "text": "Sunday?"}])
        self.assertEqual(body["summary"], "Amina asked about hours.")
        self.assertEqual(body["lead"], {"customer_name": "Amina", "requirement_summary": "Sunday hours"})
        self.assertEqual(body["transcript"], [{"speaker": "user", "text": "Sunday?"}])

    def test_analyze_call_reads_a_mocked_completion(self):
        payload = {
            "choices": [{
                "message": {
                    "content": json.dumps({
                        "summary": "Caller left a number.",
                        "customer_name": "",
                        "company_name": "",
                        "phone_number": "+971500000000",
                        "email": "",
                        "requirement_summary": "",
                        "location": "",
                    })
                }
            }]
        }

        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return json.dumps(payload).encode()

        def urlopen(request, timeout):
            sent = json.loads(request.data.decode())
            self.assertEqual(sent["response_format"]["json_schema"]["name"], "call_analysis")
            return Response()

        result = analysis.analyze_call([{"speaker": "user", "text": "My number is +971500000000."}], urlopen=urlopen)
        self.assertEqual(result["lead"], {"phone_number": "+971500000000"})
        self.assertEqual(result["summary"], "Caller left a number.")
        self.assertEqual(result["transcript"][0]["speaker"], "user")


if __name__ == "__main__":
    unittest.main()
