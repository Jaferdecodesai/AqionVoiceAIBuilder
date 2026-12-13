"""Assemble one Pipecat call. Pipecat itself is imported only when a call starts."""

from __future__ import annotations

import os

from analysis import analyze_call, post_result
from languages import route_for
from prompt import build_system_prompt
from services import build_stt, build_tts


def load_runtime():
    """Import the Pipecat types used to build a call. Does not load speech models."""
    from pipecat.audio.turn.smart_turn.local_smart_turn_v3 import LocalSmartTurnAnalyzerV3
    from pipecat.audio.vad.silero import SileroVADAnalyzer
    from pipecat.frames.frames import LLMRunFrame
    from pipecat.pipeline.pipeline import Pipeline
    from pipecat.pipeline.worker import PipelineParams, PipelineWorker, ProcessorUnusablePolicy
    from pipecat.processors.aggregators.llm_context import LLMContext
    from pipecat.processors.aggregators.llm_response_universal import (
        LLMContextAggregatorPair,
        LLMUserAggregatorParams,
    )
    from pipecat.services.openai.llm import OpenAILLMService
    from pipecat.transports.base_transport import TransportParams
    from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport
    from pipecat.turns.user_start.vad_user_turn_start_strategy import VADUserTurnStartStrategy
    from pipecat.turns.user_stop.speech_timeout_user_turn_stop_strategy import SpeechTimeoutUserTurnStopStrategy
    from pipecat.turns.user_stop.turn_analyzer_user_turn_stop_strategy import TurnAnalyzerUserTurnStopStrategy
    from pipecat.turns.user_turn_strategies import UserTurnStrategies
    from pipecat.workers.runner import WorkerRunner

    return {
        "LocalSmartTurnAnalyzerV3": LocalSmartTurnAnalyzerV3,
        "SileroVADAnalyzer": SileroVADAnalyzer,
        "LLMRunFrame": LLMRunFrame,
        "Pipeline": Pipeline,
        "PipelineParams": PipelineParams,
        "PipelineWorker": PipelineWorker,
        "ProcessorUnusablePolicy": ProcessorUnusablePolicy,
        "LLMContext": LLMContext,
        "LLMContextAggregatorPair": LLMContextAggregatorPair,
        "LLMUserAggregatorParams": LLMUserAggregatorParams,
        "OpenAILLMService": OpenAILLMService,
        "TransportParams": TransportParams,
        "SmallWebRTCTransport": SmallWebRTCTransport,
        "VADUserTurnStartStrategy": VADUserTurnStartStrategy,
        "SpeechTimeoutUserTurnStopStrategy": SpeechTimeoutUserTurnStopStrategy,
        "TurnAnalyzerUserTurnStopStrategy": TurnAnalyzerUserTurnStopStrategy,
        "UserTurnStrategies": UserTurnStrategies,
        "WorkerRunner": WorkerRunner,
    }


def thinking_extra() -> dict:
    enabled = os.environ.get("LLM_ENABLE_THINKING", "false").strip().lower() in {"1", "true", "yes", "on"}
    if enabled:
        return {}
    return {"extra_body": {"chat_template_kwargs": {"enable_thinking": False}, "think": False}}


def _user_params(runtime, route):
    vad = runtime["SileroVADAnalyzer"]()
    if route.turn == "smart_turn_v3":
        stop = [runtime["TurnAnalyzerUserTurnStopStrategy"](turn_analyzer=runtime["LocalSmartTurnAnalyzerV3"]())]
    else:
        stop = [runtime["SpeechTimeoutUserTurnStopStrategy"](user_speech_timeout=0.8)]
    return runtime["LLMUserAggregatorParams"](
        vad_analyzer=vad,
        user_turn_strategies=runtime["UserTurnStrategies"](
            start=[runtime["VADUserTurnStartStrategy"]()],
            stop=stop,
        ),
    )


async def run_call(connection, session: dict) -> None:
    runtime = load_runtime()
    route = route_for(session["language"])
    client = session.get("client") or {}
    prompt = build_system_prompt(
        client_name=client.get("clientName") or "",
        tagline=client.get("tagline") or "",
        facts=client.get("facts") or [],
        knowledge=client.get("knowledge") or "",
        language=route.code,
        arabic_variant=session.get("arabicVariant") or "gulf",
    )
    transport = runtime["SmallWebRTCTransport"](
        webrtc_connection=connection,
        params=runtime["TransportParams"](audio_in_enabled=True, audio_out_enabled=True),
    )

    class CompatibleQwen(runtime["OpenAILLMService"]):
        # Ollama's OpenAI-compatible API does not accept the developer role.
        supports_developer_role = False

    llm = CompatibleQwen(
        api_key=os.environ.get("LLM_API_KEY", "ollama"),
        base_url=os.environ.get("LLM_BASE_URL", "http://127.0.0.1:11434/v1"),
        settings=runtime["OpenAILLMService"].Settings(
            model=os.environ.get("LLM_MODEL", "qwen3:8b"),
            system_instruction=prompt,
            temperature=0.3,
            extra=thinking_extra(),
        ),
    )
    stt = build_stt(route)
    tts = build_tts(route, session.get("voiceId") or route.default_voice_id, session.get("arabicVariant") or "gulf")
    context = runtime["LLMContext"]()
    user_aggregator, assistant_aggregator = runtime["LLMContextAggregatorPair"](
        context,
        user_params=_user_params(runtime, route),
    )
    pipeline = runtime["Pipeline"]([
        transport.input(),
        stt,
        user_aggregator,
        llm,
        tts,
        transport.output(),
        assistant_aggregator,
    ])
    worker = runtime["PipelineWorker"](
        pipeline,
        params=runtime["PipelineParams"](enable_metrics=True, enable_usage_metrics=True),
        processor_unusable_policy=runtime["ProcessorUnusablePolicy"].END,
    )
    runner = runtime["WorkerRunner"](handle_sigint=False)
    await runner.add_workers(worker)
    transcript = []

    @user_aggregator.event_handler("on_user_turn_message_added")
    async def on_user_turn(_aggregator, message):
        text = str(getattr(message, "content", "") or "").strip()
        if text:
            transcript.append({"speaker": "user", "text": text})

    @assistant_aggregator.event_handler("on_assistant_turn_stopped")
    async def on_assistant_turn(_aggregator, message):
        text = str(getattr(message, "content", "") or "").strip()
        if text:
            transcript.append({"speaker": "agent", "text": text})

    @transport.event_handler("on_client_connected")
    async def on_client_connected(_transport, _client):
        context.add_message({
            "role": "developer",
            "content": "The caller just connected. Greet them in one short sentence and offer help.",
        })
        await worker.queue_frames([runtime["LLMRunFrame"]()])

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(_transport, _client):
        await runner.cancel()

    try:
        await runner.run()
    finally:
        await _publish(session, transcript, client.get("clientName") or "")


async def _publish(session, transcript, client_name) -> None:
    try:
        body = analyze_call(transcript, client_name=client_name)
    except Exception:
        body = {"summary": "", "lead": None, "transcript": transcript}
    try:
        post_result(session["callId"], body)
    except Exception:
        return
