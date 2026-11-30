from __future__ import annotations

import re
from statistics import mean

from app.db.models import ChatMessage, GlucoseReading, PatientContextProfile, UserProfile
from app.schemas.common import RiskLevel
from app.services.risk_engine import compute_trend

_GENERIC_SMALL_TALK_KEYS = {
    "hi",
    "hello",
    "hey",
    "yo",
    "salut",
    "bonjour",
    "bonsoir",
    "salam",
    "slm",
    "coucou",
    "ok",
    "okay",
    "test",
    "thanks",
    "merci",
}


def normalize_user_text(text: str) -> str:
    lowered = (text or "").strip().lower()
    lowered = re.sub(r"[^\w\s\u0600-\u06FF]", " ", lowered)
    lowered = re.sub(r"\s+", " ", lowered).strip()
    return lowered


def is_generic_small_talk_prompt(normalized_text: str) -> bool:
    if not normalized_text:
        return False
    if normalized_text in _GENERIC_SMALL_TALK_KEYS:
        return True
    return any(normalized_text.startswith(prefix) for prefix in ("hello ", "bonjour ", "salut ", "salam "))


def format_recent_history_for_prompt(
    messages: list[ChatMessage],
    max_messages: int,
    max_chars_per_message: int,
) -> str:
    if not messages:
        return "none"
    lines: list[str] = []
    for row in messages[-max_messages:]:
        prefix = "U" if row.role == "user" else "A"
        compact = " ".join((row.content or "").split())
        if len(compact) > max_chars_per_message:
            compact = f"{compact[: max_chars_per_message - 3].rstrip()}..."
        lines.append(f"{prefix}: {compact}")
    return "\n".join(lines) if lines else "none"


def build_patient_snapshot(
    profile: UserProfile | None,
    context_profile: PatientContextProfile | None,
    readings: list[GlucoseReading],
    latest_risk: RiskLevel,
) -> str:
    latest = readings[0] if readings else None
    last_values = [reading.value_mg_dl for reading in readings[:3]]
    avg3 = round(mean(last_values), 1) if last_values else None
    trend = compute_trend(list(reversed(last_values))) if len(last_values) >= 2 else "stable"
    red_count_recent = len([reading for reading in readings[:5] if reading.risk_level == RiskLevel.RED.value])

    name = context_profile.display_name if context_profile and context_profile.display_name else ""
    if not name and profile:
        name = profile.pseudonym
    age_years = context_profile.age_years if context_profile else None
    gender = context_profile.gender if context_profile else ""
    notes = context_profile.notes if context_profile else ""
    notes_compact = " ".join((notes or "").split()) or "none"
    if len(notes_compact) > 120:
        notes_compact = f"{notes_compact[:117].rstrip()}..."

    latest_value = f"{latest.value_mg_dl:.0f}" if latest else "n/a"
    avg3_value = f"{avg3:.1f}" if avg3 is not None else "n/a"
    latest_window = latest.window if latest else "n/a"
    return (
        f"name={name or 'unknown'}; age={age_years if age_years is not None else 'unknown'}; "
        f"gender={gender or 'unknown'}; latest_risk={latest_risk.value}; latest_glucose_mg_dl={latest_value}; "
        f"avg_last3_mg_dl={avg3_value}; trend_last3={trend}; latest_window={latest_window}; "
        f"red_count_last5={red_count_recent}; notes={notes_compact}"
    )
