"""Small WebRTC signalling for the Aqion voice agent.

The browser posts an SDP offer to the Express server, which proxies it here.
Media UDP flows between the browser and this process. LiveKit is not started
by this service; it is a later scale-up path described in the deployment notes.
"""

from __future__ import annotations

import hmac
import os
from typing import Any

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="Aqion Voice Agent")
_sessions: dict[str, dict] = {}
_handler = None


class SessionBody(BaseModel):
    callId: str = Field(min_length=8, max_length=80)
    language: str
    arabicVariant: str = "gulf"
    voiceId: str = ""
    client: dict[str, Any] = Field(default_factory=dict)


def _secret_matches(header: str | None) -> bool:
    expected = os.environ.get("AGENT_INTERNAL_SECRET", "")
    received = header or ""
    if not expected or not received or len(expected) != len(received):
        return False
    return hmac.compare_digest(expected, received)


def _ice_servers():
    from pipecat.transports.smallwebrtc.connection import IceServer

    servers = []
    stun = os.environ.get("STUN_URL", "stun:stun.l.google.com:19302").strip()
    if stun:
        servers.append(IceServer(urls=stun))
    turn = os.environ.get("TURN_URL", "").strip()
    if turn:
        servers.append(IceServer(
            urls=turn,
            username=os.environ.get("TURN_USERNAME") or None,
            credential=os.environ.get("TURN_PASSWORD") or None,
        ))
    return servers or None


def _webrtc():
    global _handler
    if _handler is None:
        from pipecat.transports.smallwebrtc.request_handler import SmallWebRTCRequestHandler

        _handler = SmallWebRTCRequestHandler(ice_servers=_ice_servers())
    return _handler


@app.get("/health")
async def health():
    return {"ok": True, "provider": "pipecat", "transport": "small-webrtc"}


@app.post("/internal/sessions")
async def create_session(body: SessionBody, agent_internal_secret: str | None = Header(default=None, alias="AGENT_INTERNAL_SECRET")):
    if not _secret_matches(agent_internal_secret):
        raise HTTPException(status_code=401, detail="Unauthorized.")
    from languages import route_for

    try:
        route_for(body.language)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    _sessions[body.callId] = body.model_dump()
    return {"ok": True, "callId": body.callId}


@app.post("/api/offer")
async def offer(payload: dict):
    from pipecat.transports.smallwebrtc.request_handler import SmallWebRTCRequest

    request = SmallWebRTCRequest.from_dict(dict(payload))
    data = request.request_data if isinstance(request.request_data, dict) else {}
    call_id = str(data.get("callId") or data.get("call_id") or "")
    session = _sessions.get(call_id)
    if not session:
        raise HTTPException(status_code=400, detail="Unknown call session.")

    async def start_pipeline(connection):
        from pipeline import run_call

        import asyncio
        asyncio.create_task(run_call(connection, session))

    answer = await _webrtc().handle_web_request(request, start_pipeline)
    return answer


@app.patch("/api/offer")
async def ice_candidates(payload: dict):
    from pipecat.transports.smallwebrtc.request_handler import IceCandidate, SmallWebRTCPatchRequest

    candidates = [
        IceCandidate(
            candidate=str(item.get("candidate") or ""),
            sdp_mid=str(item.get("sdp_mid") or item.get("sdpMid") or ""),
            sdp_mline_index=int(item.get("sdp_mline_index") if item.get("sdp_mline_index") is not None else item.get("sdpMLineIndex") or 0),
        )
        for item in payload.get("candidates") or []
    ]
    await _webrtc().handle_patch_request(SmallWebRTCPatchRequest(pc_id=str(payload.get("pc_id") or ""), candidates=candidates))
    return {"ok": True}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=int(os.environ.get("AGENT_PORT", "7860")))
