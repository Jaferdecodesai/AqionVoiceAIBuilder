# Deployment notes

The web app is a Node process. Live calls also need the Python agent, a Qwen3 endpoint, and the speech weights for the languages you enable. Do not put `HF_TOKEN`, `AGENT_INTERNAL_SECRET`, or SMTP passwords in the client bundle.

## Web process

1. Run `npm ci` and `npm run build`.
2. Set `NODE_ENV=production` and the variables from `.env.example`.
3. Start with `npm start`.
4. Terminate TLS at the platform or reverse proxy. Microphone access requires HTTPS outside localhost.

`server/start.cjs` is the CommonJS boot path for hosts that cannot load a top-level await. It builds `dist/` when that folder is missing, then imports the server.

The browser reaches the agent only through same-origin `/api/voice/session` and `/api/voice/offer`. Media UDP does not pass through Express. Publish the agent so the browser can exchange ICE candidates with it, or put coturn in front of that path.

## Agent process

The agent listens on port 7860.

```bash
python3 -m venv .venv
.venv/bin/pip install -r agent/requirements.txt
# Hindi, Malayalam, Tamil, Arabic, and Filipino synthesis:
.venv/bin/pip install -r agent/requirements-models.txt
AGENT_INTERNAL_SECRET=... WEB_INTERNAL_URL=https://your-web-origin \
  LLM_BASE_URL=http://127.0.0.1:11434/v1 LLM_MODEL=qwen3:8b \
  .venv/bin/python agent/main.py
```

`WEB_INTERNAL_URL` is where the agent posts `/internal/calls/:id/result`. On Compose that is `http://web:5173`. The header is `AGENT_INTERNAL_SECRET`.

English Kokoro needs `espeak-ng` on the machine. The agent image installs it. That package is GPL-3.0. See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

## Compose

`docker compose up --build` starts:

- `web` on port 5173
- `agent` on port 7860 and UDP 50000-50100
- `llm` as `ollama/ollama:0.40.22`
- `mailpit` on SMTP 1025 and the mailbox UI on 8025

Pull the weight after Ollama is up:

```bash
docker compose exec llm ollama pull qwen3:8b
```

The GPU profile starts vLLM instead of replacing the file's default:

```bash
docker compose --profile gpu up --build llm-vllm
```

Then set `LLM_BASE_URL=http://llm-vllm:8000/v1` and `LLM_MODEL=Qwen/Qwen3-8B` for the web and agent services. The image is `vllm/vllm-openai:v0.11.2` and requests one NVIDIA GPU. The app sends `chat_template_kwargs.enable_thinking=false` when `LLM_ENABLE_THINKING` is false.

For a lighter model on vLLM, serve `Qwen/Qwen3-4B-Instruct-2507` and set `LLM_MODEL` to that name. Ollama's `qwen3:4b` tag is a different distribution. Check `ollama show qwen3:4b` before treating it as that Hugging Face revision.

aiortc chooses ephemeral UDP ports. The published 50000-50100 range only forwards packets if the process binds inside it. For callers outside the host network, run coturn and set `TURN_URL`, `TURN_USERNAME`, and `TURN_PASSWORD`. A public STUN URL is not a substitute for TURN.

## LiveKit

LiveKit is the scale-up path when one Small WebRTC process is not enough. This repository does not ship a LiveKit service, a LiveKit transport, or a migration. Adding it means a new transport beside Pipecat, a published LiveKit URL, and the same language route table. Do not add it by reintroducing a hosted voice vendor.

## What this file does not do

Nothing in this repository deploys itself. Compose and the Dockerfiles are for an operator to run. Model weights download on first use into the host cache. They are not baked into the images in this tree, and the gated Indic models will fail closed without `HF_TOKEN`.

## Hardware

A 32 GB M1 Pro can run the development loop. Production multilingual calls should be planned on an NVIDIA GPU server: 24 GB minimum, 48 GB-class recommended when the recogniser, Qwen3-8B, and a synthesizer are loaded together. Those figures are planning estimates. They were not measured in this repository.
