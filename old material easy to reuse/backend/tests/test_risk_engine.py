from app.schemas.common import FastingWindow, RiskLevel
from app.services.risk_engine import classify_glucose, fasting_recommendation


def test_classify_glucose_hypo() -> None:
    level, reason = classify_glucose(62)
    assert level == RiskLevel.RED
    assert "Hypoglycemie" in reason


def test_fasting_recommendation_red_day() -> None:
    message = fasting_recommendation(RiskLevel.RED, FastingWindow.FASTING_DAY)
    assert "arreter le jeune" in message

