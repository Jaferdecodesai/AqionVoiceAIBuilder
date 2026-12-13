"""System prompt for the business voice receptionist.

The live vendor prompt is not in this repository. This prompt is built from
what the studio stores: client name, tagline, captured facts, and knowledge.
"""

from __future__ import annotations

KNOWLEDGE_LIMIT = 50_000

LANGUAGE_LINES = {
    "en-US": "Reply in English.",
    "hi-IN": "Reply in Hindi.",
    "ml-IN": "Reply in Malayalam.",
    "ta-IN": "Reply in Tamil.",
    "fil-PH": "Reply in Filipino (Tagalog).",
}

ARABIC_LINES = {
    "gulf": (
        "Reply in Gulf Arabic as spoken in the UAE. Use colloquial Gulf phrasing, "
        "not Modern Standard Arabic, unless the caller switches to Modern Standard Arabic."
    ),
    "msa": (
        "Reply in Modern Standard Arabic. Keep it clear and formal. "
        "Do not switch into Gulf dialect unless the caller does."
    ),
}


def _fact_lines(facts) -> str:
    lines = []
    for fact in facts or []:
        if isinstance(fact, str):
            text = fact.strip()
            if text:
                lines.append(f"- {text}")
            continue
        if not isinstance(fact, dict):
            continue
        label = str(fact.get("label") or "").strip()
        value = str(fact.get("value") or "").strip()
        source = str(fact.get("source") or "").strip()
        if not value:
            continue
        prefix = f"{label}: " if label else ""
        suffix = f" (source: {source})" if source else ""
        lines.append(f"- {prefix}{value}{suffix}")
    return "\n".join(lines) if lines else "- No captured facts were supplied."


def build_system_prompt(*, client_name, tagline="", facts=None, knowledge="", language="en-US", arabic_variant="gulf") -> str:
    name = str(client_name or "").strip() or "the business"
    line = str(tagline or "").strip()
    variant = "msa" if arabic_variant == "msa" else "gulf"
    if language == "ar-AE":
        language_line = ARABIC_LINES[variant]
    else:
        language_line = LANGUAGE_LINES.get(language, "Reply in the caller's language.")
    known = str(knowledge or "").strip()[:KNOWLEDGE_LIMIT]
    if not known:
        known = "No extra knowledge was supplied."
    tagline_line = f"Tagline: {line}" if line else "No tagline was supplied."
    return "\n".join([
        f"You are the voice receptionist and sales assistant for {name}.",
        tagline_line,
        "You speak with callers on a live phone call. Your replies are spoken aloud.",
        language_line,
        "Keep each reply short enough to say in one breath, usually one or two sentences.",
        "Do not use markdown, bullet lists, emoji, or stage directions.",
        "Use only the client name, tagline, facts, and knowledge in this prompt.",
        "Never invent prices, hours, addresses, staff names, policies, or availability.",
        "If the caller asks for something that is not in those sources, say you do not know and offer to take a message.",
        "When the caller may be a lead, collect their name, company, phone, email, what they need, and location.",
        "Ask for one of those details at a time. Repeat back only what the caller actually said.",
        "Do not pretend a detail was captured when it was not.",
        "If asked whether you are human, say you are the voice assistant for the business.",
        "When the conversation starts, greet the caller in one short sentence and offer help.",
        "",
        "Facts:",
        _fact_lines(facts),
        "",
        "Knowledge:",
        known,
    ])
