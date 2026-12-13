"""Post-call summary and lead extraction.

Uses the same OpenAI-compatible Qwen3 endpoint as the live call, with JSON-schema
structured output. Empty and placeholder lead fields are dropped.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

LEAD_FIELDS = (
    "customer_name",
    "company_name",
    "phone_number",
    "email",
    "requirement_summary",
    "location",
)

EMPTY_VALUES = {
    "",
    "none",
    "unknown",
    "n/a",
    "na",
    "not provided",
    "not captured",
    "not available",
    "—",
    "-",
}

ANALYSIS_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "summary": {"type": "string"},
        **{field: {"type": "string"} for field in LEAD_FIELDS},
    },
    "required": ["summary", *LEAD_FIELDS],
}


def thinking_enabled() -> bool:
    return os.environ.get("LLM_ENABLE_THINKING", "false").strip().lower() in {"1", "true", "yes", "on"}


def clean_lead(lead) -> dict | None:
    if not isinstance(lead, dict):
        return None
    cleaned = {}
    for field in LEAD_FIELDS:
        value = str(lead.get(field) or "").strip().rstrip(".")
        if value.casefold() in EMPTY_VALUES:
            continue
        if value:
            cleaned[field] = value[:240]
    return cleaned or None


def normalize_transcript(items) -> list[dict]:
    turns = []
    if not isinstance(items, list):
        return turns
    for item in items:
        if not isinstance(item, dict):
            continue
        text = str(item.get("text") or item.get("content") or "").strip()
        if not text:
            continue
        role = item.get("speaker") or item.get("role") or "user"
        speaker = "agent" if role in {"agent", "assistant"} else "user"
        turns.append({"speaker": speaker, "text": text})
    return turns


def transcript_text(turns) -> str:
    lines = []
    for turn in normalize_transcript(turns):
        who = "Agent" if turn["speaker"] == "agent" else "Caller"
        lines.append(f"{who}: {turn['text']}")
    return "\n".join(lines)


def build_analysis_request(turns, *, client_name="", model=None) -> dict:
    body = {
        "model": model or os.environ.get("LLM_MODEL", "qwen3:8b"),
        "temperature": 0,
        "messages": [
            {
                "role": "system",
                "content": (
                    "Extract a short call summary and any lead details the caller actually gave. "
                    "Use an empty string for every field that was not said. Do not guess. "
                    f"The business is {client_name or 'unknown'}."
                ),
            },
            {"role": "user", "content": transcript_text(turns) or "No transcript."},
        ],
        "response_format": {
            "type": "json_schema",
            "json_schema": {"name": "call_analysis", "strict": True, "schema": ANALYSIS_SCHEMA},
        },
    }
    if not thinking_enabled():
        body["extra_body"] = {"chat_template_kwargs": {"enable_thinking": False}, "think": False}
    return body


def parse_analysis_content(content: str) -> dict:
    text = str(content or "").strip()
    if text.startswith("<think>"):
        end = text.find("</think>")
        if end != -1:
            text = text[end + len("</think>"):].strip()
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end < start:
        raise ValueError("Analysis response did not contain JSON.")
    data = json.loads(text[start:end + 1])
    if not isinstance(data, dict):
        raise ValueError("Analysis JSON must be an object.")
    lead_source = data.get("lead") if isinstance(data.get("lead"), dict) else data
    return {
        "summary": str(data.get("summary") or "").strip(),
        "lead": clean_lead(lead_source),
    }


def result_body(summary, lead, transcript) -> dict:
    return {
        "summary": str(summary or ""),
        "lead": clean_lead(lead),
        "transcript": normalize_transcript(transcript),
    }


def llm_base_url() -> str:
    return os.environ.get("LLM_BASE_URL", "http://127.0.0.1:11434/v1").rstrip("/")


def analyze_call(turns, *, client_name="", urlopen=urllib.request.urlopen) -> dict:
    request_body = build_analysis_request(turns, client_name=client_name)
    payload = json.dumps(request_body).encode("utf-8")
    request = urllib.request.Request(
        f"{llm_base_url()}/chat/completions",
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {os.environ.get('LLM_API_KEY', 'ollama')}",
        },
        method="POST",
    )
    with urlopen(request, timeout=60) as response:
        raw = json.loads(response.read().decode("utf-8"))
    content = raw["choices"][0]["message"]["content"]
    parsed = parse_analysis_content(content)
    return result_body(parsed["summary"], parsed["lead"], turns)


def post_result(call_id, body, *, urlopen=urllib.request.urlopen) -> None:
    base = os.environ.get("WEB_INTERNAL_URL", "http://127.0.0.1:5173").rstrip("/")
    secret = os.environ.get("AGENT_INTERNAL_SECRET", "")
    payload = json.dumps(result_body(body.get("summary"), body.get("lead"), body.get("transcript"))).encode("utf-8")
    request = urllib.request.Request(
        f"{base}/internal/calls/{call_id}/result",
        data=payload,
        headers={"Content-Type": "application/json", "AGENT_INTERNAL_SECRET": secret},
        method="POST",
    )
    with urlopen(request, timeout=15) as response:
        response.read()
