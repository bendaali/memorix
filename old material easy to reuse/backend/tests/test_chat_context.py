from datetime import datetime, timezone

from app.schemas.common import RiskLevel
from app.services.chat_context import (
    build_patient_snapshot,
    format_recent_history_for_prompt,
    is_generic_small_talk_prompt,
    normalize_user_text,
)


class _Profile:
    def __init__(self, pseudonym: str = "buddy-0001") -> None:
        self.pseudonym = pseudonym


class _ContextProfile:
    def __init__(self, display_name: str, age_years: int | None, gender: str, notes: str) -> None:
        self.display_name = display_name
        self.age_years = age_years
        self.gender = gender
        self.notes = notes


class _Reading:
    def __init__(self, value_mg_dl: float, risk_level: str, window: str) -> None:
        self.value_mg_dl = value_mg_dl
        self.risk_level = risk_level
        self.window = window
        self.measured_at = datetime.now(tz=timezone.utc)


class _Message:
    def __init__(self, role: str, content: str) -> None:
        self.role = role
        self.content = content


def test_normalize_user_text_compacts_and_lowercases() -> None:
    assert normalize_user_text("  Hello,  DiaBuddy!! ") == "hello diabuddy"


def test_generic_small_talk_detection() -> None:
    assert is_generic_small_talk_prompt("hello")
    assert is_generic_small_talk_prompt("bonjour dia")
    assert not is_generic_small_talk_prompt("ramadan hypo advice")


def test_format_recent_history_for_prompt_limits_length() -> None:
    messages = [
        _Message("user", "hello"),
        _Message("assistant", "hi there"),
        _Message("user", "x" * 300),
    ]
    block = format_recent_history_for_prompt(messages, max_messages=2, max_chars_per_message=30)
    assert block.startswith("A: hi there")
    assert "\nU: " in block
    assert "..." in block


def test_build_patient_snapshot_uses_context_profile() -> None:
    profile = _Profile("buddy-7777")
    context_profile = _ContextProfile("Noura", 34, "female", "prefers concise coaching")
    readings = [
        _Reading(78, RiskLevel.AMBER.value, "FASTING_DAY"),
        _Reading(112, RiskLevel.GREEN.value, "FASTING_DAY"),
        _Reading(130, RiskLevel.GREEN.value, "IFTAR"),
    ]
    snapshot = build_patient_snapshot(profile, context_profile, readings, RiskLevel.AMBER)
    assert "name=Noura" in snapshot
    assert "age=34" in snapshot
    assert "latest_risk=AMBER" in snapshot
    assert "latest_glucose_mg_dl=78" in snapshot
