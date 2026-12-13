# Aqion VoiceAgent AI

Open source studio for a client-branded AqionVOX voice demo. Callers talk through a self-hosted [Pipecat](https://github.com/pipecat-ai/pipecat) voice agent. Transcripts and leads stay in the browser.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## Overview

Aqion VoiceAgent AI assembles a client-specific voice demo without a database. You enter the client's public pages and knowledge, brand the page, and choose a language and voice profile. Callers use a phone-style panel.

The browser does not hold a speech API key. Express fetches public pages, extracts text from uploaded documents, opens a voice session, and stores the post-call summary in memory until the browser polls for it. A separate Python process runs the Pipecat pipeline. Email uses SMTP when it is configured, and Mailpit in the Compose file for local mail.

LiveKit is a later scale-up path for many concurrent calls. This repository does not run a LiveKit server.

## Features

- Client name, tagline, website, Google Maps, LinkedIn, Instagram, and Facebook fields.
- Public HTML capture with JSDOM, Mozilla Readability, and Turndown. The fetch resolves DNS first, refuses private, loopback, link-local, IPv4-mapped, unspecified, and CGNAT addresses, connects to the resolved address, and checks every redirect the same way.
- Logo upload, primary and accent colors, up to 12 images, a pasted brief, and text extraction from PDF, DOCX, TXT, MD, and CSV uploads.
- Six languages: Arabic (`ar-AE`), English (`en-US`), Hindi (`hi-IN`), Malayalam (`ml-IN`), Tamil (`ta-IN`), and Tagalog/Filipino (`fil-PH`). German, French, Italian, Spanish, and Russian are not offered.
- Arabic register is a client setting: Gulf/UAE colloquial (`gulf`) or Modern Standard Arabic (`msa`). It changes the system prompt, not the speech model.
- Each language row stores a voice profile id. Kokoro ids such as `af_heart` select a preset English voice. The agent does not clone a voice from a reference recording.
- Live call in the phone panel: microphone permission, connect, mute, hang up, and a scrolling transcript.
- After the call, the same Qwen3 endpoint writes a summary and lead fields (name, company, phone, email, requirement, location). Empty and "not captured" values are dropped.
- Browser dashboard with call counts, average duration, languages used, a lead search, and call transcripts. Records are capped at 100 and stored in `localStorage`.
- Call-summary email. The default stored recipient is `jaferm@aqionlabs.com`. SMTP sends the message when `SMTP_HOST` and `EMAIL_FROM` are set. Otherwise the browser opens a mail draft.
- Up to three recommendation cards chosen by keyword rules on the captured text. If none of those terms appear, the section stays empty.
- Preview mode at `?view=demo`, which hides the builder panel.
- JSON export of the saved configuration.

## Speech route

| Language | Recognition | Voice | Turn taking |
| --- | --- | --- | --- |
| English (`en-US`) | Whisper large-v3-turbo | Kokoro-82M | Smart Turn v3 |
| Arabic (`ar-AE`) | Whisper large-v3-turbo | VoxCPM2, no reference audio | Smart Turn v3 |
| Hindi (`hi-IN`) | IndicConformer 600M multilingual | Indic Parler-TTS | Smart Turn v3 |
| Malayalam (`ml-IN`) | IndicConformer 600M multilingual | Indic Parler-TTS | VAD silence timer |
| Tamil (`ta-IN`) | IndicConformer 600M multilingual | Indic Parler-TTS | VAD silence timer |
| Tagalog (`fil-PH`) | Whisper large-v3-turbo (`tl`) | VoxCPM2, no reference audio | VAD silence timer |

Whisper on the server uses faster-whisper. On Apple Silicon the agent uses MLX when `mlx-whisper` is installed, unless `STT_MAC_BACKEND` is `faster-whisper` or `whisper.cpp`. `whisper.cpp` needs `WHISPER_CPP_BIN` and `WHISPER_CPP_MODEL`.

The language model is Qwen3-8B with thinking disabled, through an OpenAI-compatible endpoint. Ollama (`qwen3:8b`) is the development default. vLLM is the GPU option. Qwen3-4B-Instruct-2507 is the lighter Hugging Face weight; Ollama's `qwen3:4b` tag is a separate digest, so set `LLM_MODEL` to the weight you actually loaded.

Malayalam, Tamil, and Tagalog speech synthesis has not been signed off by a native speaker in this repository. Use `eval/tts_listening_sheet.md` before a production call in those languages. Hindi and both Arabic registers need the same kind of listen, even though Hindi shares the Smart Turn path with English and Arabic.

## Tech stack

- React 19 and Vite 7 for the client
- `@pipecat-ai/client-js` and `@pipecat-ai/small-webrtc-transport` in the browser
- Express 5 for the API and, in production, static hosting of `dist/`
- Pipecat (`pipecat-ai` 1.18.0) with Small WebRTC, Silero VAD, and Smart Turn v3 where the table says so
- JSDOM, `@mozilla/readability`, and Turndown for public pages
- Multer, pdf-parse, and Mammoth for knowledge files
- Nodemailer for SMTP, Mailpit in Compose for local mail
- Plus Jakarta Sans self-hosted with `@fontsource/plus-jakarta-sans` (the font is SIL OFL-1.1)
- Browser `localStorage` for demo data

Component licences, revisions, and caveats are in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

## Architecture

```mermaid
flowchart TD
  subgraph browserApp [Browser]
    Builder[Builder panel]
    Demo[Phone demo and dashboard]
    Store[localStorage]
  end
  subgraph api [Express]
    Research["POST /api/client-research"]
    Session["POST /api/voice/session"]
    Offer["POST /api/voice/offer"]
    CallResult["POST /api/calls/result"]
    Email["POST /api/email-updates"]
  end
  subgraph agent [Python agent]
    Signalling["POST /api/offer"]
    Pipeline[Pipecat pipeline]
  end
  Builder --> Research
  Builder --> Store
  Demo --> Session
  Demo --> Offer
  Demo --> CallResult
  Demo --> Email
  Demo --> Store
  Research --> Page[Pinned public HTML fetch]
  Session --> Signalling
  Offer --> Signalling
  Pipeline --> Llm[Qwen3 via Ollama or vLLM]
  Pipeline --> Result["POST /internal/calls/:id/result"]
  Result --> CallResult
  Email --> Smtp[SMTP or Mailpit]
```

`GET /api/health` reports the voice provider, whether `AGENT_URL` is set, the configured model name, and whether SMTP is configured. It does not return secrets.

`GET /api/voice/config` returns the six language routes and the Arabic variants.

`POST /internal/calls/:id/result` requires the `AGENT_INTERNAL_SECRET` header. The browser cannot call it successfully without that secret.

## Hardware

A 32 GB M1 Pro is enough for the development loop: the web app, Ollama with Qwen3-8B, and one call at a time, if the machine is not also loading every speech model at once.

Production multilingual calls want an NVIDIA GPU server. 24 GB is the minimum worth planning for. A 48 GB-class GPU is the recommendation when Whisper large-v3-turbo, IndicConformer, a Qwen3-8B server, and a speech synthesizer are resident together. That is an estimate, not a measurement from this repository. `eval/latency_recorder.py` can reduce timestamps once a live call records them. No p50 or p95 from a real call is claimed here.

## Prerequisites

- Node.js `^20.19.0` or `>=22.12.0`, and npm
- Python 3.11 or newer for the voice agent
- A modern browser and microphone permission. Away from localhost, the page must be served over HTTPS
- For a live call: the Python agent, a running Qwen3 endpoint, and the speech weights for the language you select
- Optional: `HF_TOKEN` for the gated Indic models, and SMTP if you want the server to send mail
- Callers on another network need a TURN server such as coturn. STUN alone is not enough when both sides are behind NAT

## Local setup

1. Clone the repository and install dependencies.

   ```bash
   git clone https://github.com/Jaferdecodesai/AqionVoiceAgentAI.git
   cd AqionVoiceAgentAI
   npm install
   python3 -m venv .venv
   .venv/bin/pip install -r agent/requirements.txt
   ```

   Hindi, Malayalam, Tamil, Arabic, and Filipino synthesis need the extra file, which is large and is not installed by the command above:

   ```bash
   .venv/bin/pip install -r agent/requirements-models.txt
   ```

2. Copy the example environment file and edit it. `.env.local` overrides `.env` only when a variable is not already in the process environment.

   ```bash
   cp .env.example .env.local
   ```

   | Variable | Required for a live call | Purpose |
   | --- | --- | --- |
   | `AGENT_URL` | Yes | Python agent origin. Defaults to `http://127.0.0.1:7860` when unset. |
   | `AGENT_INTERNAL_SECRET` | Yes | Shared header for session registration and post-call results. |
   | `LLM_BASE_URL` | Yes | OpenAI-compatible base, including `/v1`. |
   | `LLM_MODEL` | No | Defaults to `qwen3:8b`. |
   | `LLM_ENABLE_THINKING` | No | Defaults to `false`. |
   | `STT_WHISPER_MODEL` | No | Defaults to `large-v3-turbo`. |
   | `STT_INDIC_MODEL_DIR` | No | Local IndicConformer directory. Empty uses the Hugging Face repo. |
   | `TTS_KOKORO_VOICE_EN` | No | Default Kokoro voice `af_heart`. |
   | `TTS_PARLER_MODEL` | No | Defaults to `ai4bharat/indic-parler-tts`. |
   | `TTS_VOXCPM_MODEL` | No | Defaults to `openbmb/VoxCPM2`. |
   | `HF_TOKEN` | For gated Indic models | Hugging Face token. Do not commit it. |
   | `STUN_URL` | No | Default public STUN. |
   | `TURN_URL` | Off-LAN callers | TURN URI, usually coturn. |
   | `SMTP_HOST` | No | SMTP host. Mail is not sent when this or `EMAIL_FROM` is empty. |
   | `SMTP_PORT` | No | `587` in the example. Compose's Mailpit uses `1025`. |
   | `SMTP_SECURE` | No | `true` or `false`. |
   | `SMTP_USER` / `SMTP_PASS` | No | SMTP auth when the server requires it. |
   | `EMAIL_FROM` | With SMTP | From address. |
   | `AQION_NOTIFICATION_EMAIL` | No | Server fallback recipient. Defaults to `jaferm@aqionlabs.com`. |
   | `PORT` | No | Defaults to `5173`. |
   | `HMR_PORT` | No | Dev hot-reload port. Leave unset to use `PORT + 20000`. |
   | `VITE_EMAIL_UPDATES_URL` | No | Browser email endpoint. Do not put secrets in `VITE_` variables. |

3. Start Ollama (or another OpenAI-compatible server) and the agent, then the web app.

   ```bash
   ollama pull qwen3:8b
   AGENT_INTERNAL_SECRET=dev-secret LLM_BASE_URL=http://127.0.0.1:11434/v1 .venv/bin/python agent/main.py
   npm run dev
   ```

   Or use Compose, which also starts Mailpit. The first Ollama run still needs `docker compose exec llm ollama pull qwen3:8b`.

   ```bash
   docker compose up --build
   ```

4. Open `http://localhost:5173`.

5. Confirm the API is up.

   ```bash
   curl http://localhost:5173/api/health
   ```

   A healthy process returns JSON with `"ok": true` and `"voice": "pipecat"`.

## Usage

1. In the builder, set the client name and any public URLs, then choose **Capture & analyse sources**. Unavailable sources stay marked unavailable.
2. Upload a logo, set colors, paste a brief or upload a knowledge file, and add images if you want them on the demo page.
3. Choose a language, a voice profile, and the Arabic variant when you will demo Arabic. **Save draft** writes the configuration to `localStorage`.
4. Choose **Preview demo**, pick a language on the phone, and start a call. Allow the microphone.
5. When the call ends, the dashboard fills from the post-call summary when the agent has posted it. Use **Send** under call insights to email the summary or open a mail draft.
6. **Export** downloads a JSON file named from the client name.

### Commands

| Command | What it does |
| --- | --- |
| `npm test` | Node tests for the SSRF guard, language table, scrape extraction, and call-result shape. |
| `npm run test:agent` | Python tests for the route table, prompt, analysis, and imports. No model download. |
| `npm run dev` | Dev server on `PORT` (default 5173): API and Vite together. `npm start` is the same command. |
| `npm run dev:vite` | Vite only. API routes are not available. |
| `npm run build` | Writes the client bundle to `dist/`. |
| `npm run preview` | Serves `dist/` with Vite. API routes are not available. |
| `npm run deploy` | `npm ci --omit=dev` and then `npm run build`. |

Production: set `NODE_ENV=production` and run `npm start` after `npm run build`. The Express process serves `dist/` and the API. Hosts that load the app with CommonJS `require()` can use `server/start.cjs`. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Project structure

```
.
├── index.html                 Client entry
├── server.js                  Imports the dev server
├── server/dev-server.js       Starts Express and Vite or production static files
├── server/app.js              HTTP routes
├── server/ssrf.js             Pinned public-page fetch
├── server/languages.js        Six-language route table
├── agent/                     Pipecat process
├── eval/                      WER/CER, listening sheet, latency, lead accuracy
├── docker-compose.yml         Web, agent, Ollama, optional vLLM, Mailpit
├── src/lib/voice/             Call state and Pipecat browser hook
├── THIRD_PARTY_LICENSES.md    Code and weight licences
└── DEPLOYMENT.md              Host notes
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). To report a vulnerability, write to jaferm@aqionlabs.com as described in [SECURITY.md](SECURITY.md).

## License

This project is licensed under the [MIT License](LICENSE). It is maintained by AqionLabs (https://aqionlabs.ai).

Third-party code and model weights keep their own licences. Read [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) before redistributing a model or an agent image. Plus Jakarta Sans is shipped through Fontsource and remains under the SIL Open Font License.

## Credits

Built by Mohammed Jafer at AqionLabs (https://aqionlabs.ai)
