"""Language route table for the self-hosted voice agent.

Keep this aligned with server/languages.js. Unit tests assert the same six codes.
LiveKit is a later scale-up path and is not selected here.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class LanguageRoute:
    code: str
    label: str
    stt: str
    tts: str
    turn: str
    whisper_language: str | None
    indic_language: str | None
    default_voice_id: str


ROUTES: dict[str, LanguageRoute] = {
    "en-US": LanguageRoute("en-US", "English", "whisper", "kokoro", "smart_turn_v3", "en", None, "af_heart"),
    "ar-AE": LanguageRoute("ar-AE", "Arabic", "whisper", "voxcpm2", "smart_turn_v3", "ar", None, "default"),
    "hi-IN": LanguageRoute("hi-IN", "Hindi", "indic_conformer", "indic_parler", "smart_turn_v3", None, "hi", "hindi-clear"),
    "ml-IN": LanguageRoute("ml-IN", "Malayalam", "indic_conformer", "indic_parler", "vad_timer", None, "ml", "malayalam-clear"),
    "ta-IN": LanguageRoute("ta-IN", "Tamil", "indic_conformer", "indic_parler", "vad_timer", None, "ta", "tamil-clear"),
    "fil-PH": LanguageRoute("fil-PH", "Tagalog", "whisper", "voxcpm2", "vad_timer", "tl", None, "default"),
}

# Whisper's Tagalog code is `tl`. Filipino callers use fil-PH in the product
# and `tl` only when the audio reaches Whisper.


def route_for(code: str) -> LanguageRoute:
    try:
        return ROUTES[code]
    except KeyError as error:
        raise ValueError(f"Unsupported language: {code}") from error


def supported_codes() -> tuple[str, ...]:
    return tuple(ROUTES)
