# Voice evaluations

These checks do not download models and do not place a call.

- `stt_wer_cer.py` scores word error rate and character error rate. Character error rate ignores spaces so Arabic and Indic text can be compared. Feed it JSONL with `reference`, `hypothesis`, and `language`.
- `tts_listening_sheet.md` is the native-speaker sheet for Malayalam, Tamil, Tagalog, Gulf Arabic, Modern Standard Arabic, and Hindi. Do not ship those languages on a blank sheet.
- `latency_recorder.py` reads `end_of_speech_ms` and `first_audio_ms` and prints p50 and p95. A live call has to write those timestamps; this file only reduces them.
- `lead_accuracy.py` compares gold and predicted lead JSONL on name, company, phone, email, requirement, and location.

```bash
python eval/stt_wer_cer.py eval/fixtures/stt.jsonl
python eval/latency_recorder.py eval/fixtures/latency.jsonl
python eval/lead_accuracy.py eval/fixtures/leads-gold.jsonl eval/fixtures/leads-predicted.jsonl
```

No latency number in this repository was measured on a live call.
