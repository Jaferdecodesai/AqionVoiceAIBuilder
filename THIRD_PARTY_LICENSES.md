# Third-party licences

This file records the code and weights the voice stack is built to run, the revision checked while writing it, and the caveats that are not obvious from a licence name. It is not a legal opinion. Confirm the current model card before you ship a weight.

Nothing in this list is XTTS-v2, Meta MMS, OmniVoice, F5-TTS, Higgs, a Piper Hindi or Malayalam voice, Aya, Gemma, Llama, or Firecrawl. Those were excluded because their terms are non-commercial, restricted, or AGPL.

## Application code

| Piece | Version pinned or resolved here | Licence |
| --- | --- | --- |
| This repository | current tree | MIT |
| Pipecat `pipecat-ai` | 1.18.0 | BSD-2-Clause |
| `@pipecat-ai/client-js` | 1.19.0 | BSD-2-Clause |
| `@pipecat-ai/small-webrtc-transport` | 1.12.0 | BSD-2-Clause |
| `@daily-co/daily-js` | 0.94.x, transitive of the Small WebRTC transport | BSD-2-Clause. The demo does not open a Daily call. The package is pulled in by the transport. |
| aiortc | pulled by `pipecat-ai[webrtc]` | BSD |
| FastAPI | 0.168.0 | MIT |
| Uvicorn | 0.56.0 | BSD-3-Clause |
| faster-whisper | pulled by `pipecat-ai[whisper]`, 1.2.1 on PyPI at time of writing | MIT |
| kokoro-onnx | pulled by `pipecat-ai[kokoro]` | Check the package metadata at install time. The Kokoro weights below are Apache-2.0. |
| Ollama image `ollama/ollama` | 0.40.22 | MIT |
| vLLM image `vllm/vllm-openai` | v0.11.2 | Apache-2.0 |
| Mailpit image `axllent/mailpit` | v1.35.1 | MIT |
| JSDOM | 26.1.0 | MIT |
| `@mozilla/readability` | 0.6.0 | Apache-2.0 |
| Turndown | 7.2.5 | MIT |
| Nodemailer, pdf-parse, Mammoth | as in `package-lock.json` | MIT, MIT, BSD-2-Clause |
| `@fontsource/plus-jakarta-sans` | 5.3.1 | Package MIT. Font files are SIL OFL-1.1. |

## Weights

Revisions are the Hugging Face `sha` returned by the model API on 13 December 2026. A later commit can change the card. Pin the sha in the host that downloads the weight if you need a frozen file.

| Weight | Revision checked | Declared licence |
| --- | --- | --- |
| Whisper large-v3-turbo, CTranslate2 build `deepdml/faster-whisper-large-v3-turbo-ct2` | `4df90f753211` | MIT |
| MLX build `mlx-community/whisper-large-v3-turbo` | not re-fetched for this note; use it only on Apple Silicon | Inherits the Whisper MIT terms. Confirm the model card before relying on it. |
| Silero VAD | ONNX bundled in `pipecat-ai` 1.18.0. Upstream project is `snakers4/silero-vad`. | MIT |
| Smart Turn v3 `pipecat-ai/smart-turn-v3` | `f766f81d3cfd` | BSD-2-Clause. Pipecat also bundles `smart-turn-v3.2-cpu.onnx`. |
| Qwen3-8B `Qwen/Qwen3-8B` | `b968826d9c46` | Apache-2.0 |
| Qwen3-4B-Instruct-2507 `Qwen/Qwen3-4B-Instruct-2507` | `cdbee75f17c0` | Apache-2.0. This is the light vLLM option. Ollama's `qwen3:4b` tag is not this digest unless `ollama show` says so. |
| Kokoro-82M `hexgrad/Kokoro-82M` | `f3ff3571791e` | Apache-2.0 |
| IndicConformer 600M multilingual `ai4bharat/indic-conformer-600m-multilingual` | `2a77d305038d` | MIT on the model API. The repo is gated (`gated: auto`). Load it with `HF_TOKEN`. Do not commit the token or the weights. |
| Indic Parler-TTS `ai4bharat/indic-parler-tts` | `660bc53c64ae` | Apache-2.0 on the model API. The repo is gated. The README did not return without a token, so the training-data wording on the card was not read. Have counsel read that card before production use. |
| VoxCPM2 `openbmb/VoxCPM2` | `7936080b4116` | Apache-2.0. The Python package `voxcpm` 2.0.3 is also Apache-2.0. This stack calls `generate` without `reference_wav_path`, `prompt_wav_path`, or `prompt_text`. |

`parler-tts` 0.2.3 is Apache-2.0 and pins `transformers==4.46.1`. That pin is why Indic Parler and VoxCPM live in `agent/requirements-models.txt` instead of the default image. `voxcpm` 2.0.3 accepts that transformers pin. Its dependency `funasr` is MIT and `modelscope` is Apache-2.0. The `addict` package omitted a licence string on PyPI when this file was written; treat that as unresolved until you read its repository licence.

## Caveats

**espeak-ng is GPL-3.0.** Kokoro's English grapheme-to-phoneme path uses [misaki](https://github.com/hexgrad/misaki), which calls espeak-ng. The agent image installs espeak-ng from Debian. The Kokoro weights stay Apache-2.0. espeak-ng source is not copied into this repository. If you distribute an image that contains the espeak-ng binaries, the GPL obligations for that package apply to those binaries.

**Indic Parler-TTS training data.** The API reports Apache-2.0, and the card text could not be fetched without a Hugging Face token. Read the card, including any training-data restriction, before you use the voice with customers.

**Malayalam, Tamil, and Tagalog synthesis are unproven here.** Indic Parler-TTS for Malayalam and Tamil, and VoxCPM2 for Tagalog, need a native-speaker pass on `eval/tts_listening_sheet.md` before production. Hindi and both Arabic registers should get the same listen. No listening result is recorded in this repository.

**Smart Turn v3 on Arabic and Hindi** is what the route table asks for. The published Smart Turn model is not a substitute for a measurement on those languages. Malayalam, Tamil, and Filipino use a VAD silence timer instead.

**Voice cloning is off.** VoxCPM2 can clone from a reference recording. This agent never passes a reference path. A voice id that looks like an audio path is ignored. Kokoro voice ids are preset names such as `af_heart`, not cloned speakers.

**Gated downloads.** IndicConformer and Indic Parler-TTS return 401 without a token. `HF_TOKEN` is an environment variable. It is not in `.env.example` as a real token, and it must not be committed.

**Hardware numbers in the README are estimates.** They were not measured on a live call.
