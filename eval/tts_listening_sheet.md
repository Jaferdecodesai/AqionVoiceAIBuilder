# Native-speaker listening sheet

Use this sheet before treating Malayalam, Tamil, Tagalog, Arabic, or Hindi speech as production-ready. Kokoro English is the only voice in this stack with a widely used preset. The others are unproven here.

Do not score a cloned voice. The agent is not allowed to synthesise from a reference recording.

For each row, play the agent’s audio for the sentence and mark pass or fail. A fail on intelligibility blocks that language.

| Language | Code | Voice path | Sentence to synthesise | Intelligible | Natural | Accent acceptable | Notes | Pass |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Malayalam | ml-IN | Indic Parler-TTS | നിങ്ങളുടെ പേരും ഫോൺ നമ്പറും പറയാമോ? | | | | | |
| Tamil | ta-IN | Indic Parler-TTS | உங்கள் பெயரையும் தொலைபேசி எண்ணையும் சொல்லுங்களேன். | | | | | |
| Tagalog | fil-PH | VoxCPM2, no reference audio | Maaari po ba ninyong sabihin ang inyong pangalan at numero? | | | | | |
| Arabic, Gulf | ar-AE / gulf | VoxCPM2, no reference audio | ممكن تقول لي اسمك ورقم جوالك؟ | | | | | |
| Arabic, MSA | ar-AE / msa | VoxCPM2, no reference audio | هل يمكنك ذكر اسمك ورقم هاتفك؟ | | | | | |
| Hindi | hi-IN | Indic Parler-TTS | क्या आप अपना नाम और फ़ोन नंबर बता सकते हैं? | | | | | |

Listener name, date, and the model revision (Hugging Face commit) belong at the top of the completed sheet. One listener is not enough for a language that will take live calls.
