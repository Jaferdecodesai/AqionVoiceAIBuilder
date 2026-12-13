"""Speech services for the six-language route table.

Model libraries are imported inside the call that needs them. Importing this
module does not download weights. Voice cloning is not available: VoxCPM2 is
only called without a reference recording.
"""

from __future__ import annotations

import asyncio
import os
import platform
import shutil
import subprocess
import tempfile
import wave
from collections.abc import AsyncGenerator

WHISPER_MODEL_IDS = {
    "large-v3-turbo": "deepdml/faster-whisper-large-v3-turbo-ct2",
}

MLX_MODEL_IDS = {
    "large-v3-turbo": "mlx-community/whisper-large-v3-turbo",
}

PARLER_PROMPTS = {
    "hindi-clear": "A clear adult speaker delivers Hindi at a moderate pace with a natural conversational tone.",
    "malayalam-clear": "A clear adult speaker delivers Malayalam at a moderate pace with a natural conversational tone.",
    "tamil-clear": "A clear adult speaker delivers Tamil at a moderate pace with a natural conversational tone.",
}

VOX_DESIGN = {
    "ar-AE": {
        "gulf": "A clear adult speaker using Gulf Arabic",
        "msa": "A clear adult speaker using Modern Standard Arabic",
    },
    "fil-PH": {"default": "A clear adult speaker using Filipino"},
}


def whisper_model_id() -> str:
    alias = os.environ.get("STT_WHISPER_MODEL", "large-v3-turbo").strip()
    return WHISPER_MODEL_IDS.get(alias, alias)


def _reject_clone_reference(voice_id: str) -> str:
    value = str(voice_id or "").strip()
    lowered = value.lower()
    if not value or "/" in value or "\\" in value or lowered.endswith((".wav", ".mp3", ".flac", ".ogg", ".m4a")):
        return ""
    return value


def build_stt(route):
    if route.stt == "whisper":
        return _build_whisper(route)
    if route.stt == "indic_conformer":
        return _indic_stt(route.indic_language)
    raise ValueError(f"No speech recognition route for {route.code}")


def build_tts(route, voice_id, arabic_variant="gulf"):
    if route.tts == "kokoro":
        return _build_kokoro(voice_id or route.default_voice_id)
    if route.tts == "indic_parler":
        return _parler_tts(_reject_clone_reference(voice_id) or route.default_voice_id)
    if route.tts == "voxcpm2":
        return _vox_tts(route.code, voice_id, arabic_variant)
    raise ValueError(f"No speech synthesis route for {route.code}")


def _pipecat_language(code: str):
    from pipecat.transcriptions.language import Language

    return {"en": Language.EN, "ar": Language.AR, "tl": Language.TL}[code]


def _build_whisper(route):
    backend = os.environ.get("STT_MAC_BACKEND", "").strip().lower()
    apple = platform.system() == "Darwin" and platform.machine() == "arm64"
    if backend == "whisper.cpp":
        return _whisper_cpp_stt(route.whisper_language)
    if apple and backend in {"", "mlx"}:
        from pipecat.services.whisper.stt import WhisperSTTServiceMLX

        return WhisperSTTServiceMLX(
            model=MLX_MODEL_IDS.get(os.environ.get("STT_WHISPER_MODEL", "large-v3-turbo"), MLX_MODEL_IDS["large-v3-turbo"]),
            language=_pipecat_language(route.whisper_language),
        )
    from pipecat.services.whisper.stt import WhisperSTTService

    return WhisperSTTService(
        model=whisper_model_id(),
        language=_pipecat_language(route.whisper_language),
        device=os.environ.get("STT_DEVICE", "auto"),
        compute_type=os.environ.get("STT_COMPUTE_TYPE", "default"),
    )


def _build_kokoro(voice_id: str):
    from pipecat.services.kokoro.tts import KokoroTTSService
    from pipecat.transcriptions.language import Language

    voice = _reject_clone_reference(voice_id) or os.environ.get("TTS_KOKORO_VOICE_EN", "af_heart")
    return KokoroTTSService(settings=KokoroTTSService.Settings(voice=voice, language=Language.EN))


def _indic_stt(language_code: str):
    from pipecat.frames.frames import TranscriptionFrame
    from pipecat.services.stt_service import SegmentedSTTService
    from pipecat.utils.time import time_now_iso8601

    class IndicConformerSTT(SegmentedSTTService):
        def __init__(self, **kwargs):
            super().__init__(sample_rate=16000, **kwargs)
            self._language_code = language_code

        @property
        def wants_wav_segments(self) -> bool:
            return False

        @property
        def segment_sample_rate(self) -> int:
            return 16000

        async def run_stt(self, audio: bytes) -> AsyncGenerator:
            text = await asyncio.to_thread(transcribe_indic, audio, self._language_code)
            if text:
                yield TranscriptionFrame(text, getattr(self, "_user_id", "") or "", time_now_iso8601(), self._language_code)

    return IndicConformerSTT()


def _whisper_cpp_stt(language: str):
    from pipecat.frames.frames import TranscriptionFrame
    from pipecat.services.stt_service import SegmentedSTTService
    from pipecat.utils.time import time_now_iso8601

    class WhisperCppSTT(SegmentedSTTService):
        def __init__(self, **kwargs):
            super().__init__(sample_rate=16000, **kwargs)

        @property
        def wants_wav_segments(self) -> bool:
            return False

        @property
        def segment_sample_rate(self) -> int:
            return 16000

        async def run_stt(self, audio: bytes) -> AsyncGenerator:
            text = await asyncio.to_thread(transcribe_whisper_cpp, audio, language)
            if text:
                yield TranscriptionFrame(text, getattr(self, "_user_id", "") or "", time_now_iso8601(), language)

    return WhisperCppSTT()


def _parler_tts(voice_id: str):
    from pipecat.frames.frames import TTSAudioRawFrame
    from pipecat.services.tts_service import TTSService

    class IndicParlerTTS(TTSService):
        def __init__(self, **kwargs):
            super().__init__(sample_rate=24000, **kwargs)

        async def run_tts(self, text: str, context_id: str) -> AsyncGenerator:
            pcm, sample_rate = await asyncio.to_thread(synthesize_parler, text, voice_id)
            yield TTSAudioRawFrame(audio=pcm, sample_rate=sample_rate, num_channels=1, context_id=context_id)

    return IndicParlerTTS()


def _vox_tts(language: str, voice_id: str, arabic_variant: str):
    from pipecat.frames.frames import TTSAudioRawFrame
    from pipecat.services.tts_service import TTSService

    class VoxCPMTTS(TTSService):
        def __init__(self, **kwargs):
            super().__init__(sample_rate=48000, **kwargs)

        async def run_tts(self, text: str, context_id: str) -> AsyncGenerator:
            pcm, sample_rate = await asyncio.to_thread(synthesize_voxcpm, text, language, voice_id, arabic_variant)
            yield TTSAudioRawFrame(audio=pcm, sample_rate=sample_rate, num_channels=1, context_id=context_id)

    return VoxCPMTTS()


_INDIC_MODEL = None
_PARLER = None
_VOX = None


def _hf_token() -> str:
    token = os.environ.get("HF_TOKEN", "").strip()
    if not token:
        raise RuntimeError("HF_TOKEN is required to load the gated Indic speech models.")
    return token


def transcribe_indic(pcm: bytes, language_code: str) -> str:
    global _INDIC_MODEL
    if _INDIC_MODEL is None:
        import torch
        from transformers import AutoModel

        model_id = os.environ.get("STT_INDIC_MODEL", "ai4bharat/indic-conformer-600m-multilingual")
        local_dir = os.environ.get("STT_INDIC_MODEL_DIR", "").strip()
        source = local_dir or model_id
        _INDIC_MODEL = AutoModel.from_pretrained(source, trust_remote_code=True, token=_hf_token() if not local_dir else None)
        _INDIC_MODEL.eval()
        _INDIC_MODEL._aqion_torch = torch
    torch = _INDIC_MODEL._aqion_torch
    audio = torch.frombuffer(bytearray(pcm), dtype=torch.int16).float() / 32768.0
    with torch.no_grad():
        result = _INDIC_MODEL(audio, language_code, "rnnt")
    if isinstance(result, str):
        return result.strip()
    text = getattr(result, "text", None)
    return str(text or result or "").strip()


def synthesize_parler(text: str, voice_id: str) -> tuple[bytes, int]:
    global _PARLER
    if _PARLER is None:
        import torch
        from parler_tts import ParlerTTSForConditionalGeneration
        from transformers import AutoTokenizer

        model_id = os.environ.get("TTS_PARLER_MODEL", "ai4bharat/indic-parler-tts")
        model = ParlerTTSForConditionalGeneration.from_pretrained(model_id, token=_hf_token())
        tokenizer = AutoTokenizer.from_pretrained(model_id, token=_hf_token())
        description_id = getattr(getattr(model.config, "text_encoder", None), "_name_or_path", None) or model_id
        description_tokenizer = AutoTokenizer.from_pretrained(description_id, token=_hf_token())
        _PARLER = (model, tokenizer, description_tokenizer, torch)
    model, tokenizer, description_tokenizer, torch = _PARLER
    description = PARLER_PROMPTS.get(voice_id, voice_id)
    description_inputs = description_tokenizer(description, return_tensors="pt")
    prompt = tokenizer(text, return_tensors="pt")
    with torch.no_grad():
        generation = model.generate(
            input_ids=prompt.input_ids,
            attention_mask=prompt.attention_mask,
            prompt_input_ids=description_inputs.input_ids,
            prompt_attention_mask=description_inputs.attention_mask,
        )
    audio = generation.cpu().numpy().squeeze()
    sample_rate = int(model.config.sampling_rate)
    pcm = _float_to_pcm(audio)
    return pcm, sample_rate


def synthesize_voxcpm(text: str, language: str, voice_id: str, arabic_variant: str) -> tuple[bytes, int]:
    global _VOX
    if _VOX is None:
        from voxcpm import VoxCPM

        model_id = os.environ.get("TTS_VOXCPM_MODEL", "openbmb/VoxCPM2")
        _VOX = VoxCPM.from_pretrained(model_id, load_denoiser=False)
    design = _reject_clone_reference(voice_id)
    if not design or design == "default":
        if language == "ar-AE":
            design = VOX_DESIGN["ar-AE"].get(arabic_variant, VOX_DESIGN["ar-AE"]["gulf"])
        else:
            design = VOX_DESIGN.get(language, {}).get("default", "")
    spoken = f"({design}){text}" if design else text
    # No reference_wav_path, prompt_wav_path, or prompt_text: cloning stays off.
    wav = _VOX.generate(text=spoken, cfg_value=2.0, inference_timesteps=10)
    sample_rate = int(_VOX.tts_model.sample_rate)
    return _float_to_pcm(wav), sample_rate


def _float_to_pcm(samples) -> bytes:
    import numpy as np

    array = np.asarray(samples, dtype="float32").reshape(-1)
    array = np.clip(array, -1.0, 1.0)
    return (array * 32767.0).astype("<i2").tobytes()


def transcribe_whisper_cpp(pcm: bytes, language: str) -> str:
    binary = os.environ.get("WHISPER_CPP_BIN", "whisper-cli")
    model = os.environ.get("WHISPER_CPP_MODEL", "").strip()
    if not model:
        raise RuntimeError("WHISPER_CPP_MODEL must point at a whisper.cpp large-v3-turbo model file.")
    if shutil.which(binary) is None and not os.path.isfile(binary):
        raise RuntimeError(f"whisper.cpp binary was not found: {binary}")
    with tempfile.TemporaryDirectory() as directory:
        wav_path = os.path.join(directory, "segment.wav")
        with wave.open(wav_path, "wb") as handle:
            handle.setnchannels(1)
            handle.setsampwidth(2)
            handle.setframerate(16000)
            handle.writeframes(pcm)
        completed = subprocess.run(
            [binary, "-m", model, "-l", language, "-f", wav_path, "--no-timestamps", "-otxt"],
            check=False,
            capture_output=True,
            text=True,
            timeout=120,
        )
        if completed.returncode != 0:
            raise RuntimeError(completed.stderr.strip() or "whisper.cpp failed.")
        txt_path = f"{wav_path}.txt"
        if os.path.isfile(txt_path):
            with open(txt_path, encoding="utf-8") as handle:
                return handle.read().strip()
        return completed.stdout.strip()
