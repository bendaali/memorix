from statistics import mean

from app.schemas.common import FastingWindow, RiskLevel


def classify_glucose(value_mg_dl: float) -> tuple[RiskLevel, str]:
    if value_mg_dl < 70:
        return RiskLevel.RED, "Hypoglycemie severe detectee"
    if value_mg_dl < 80:
        return RiskLevel.AMBER, "Glycemie basse a surveiller"
    if value_mg_dl <= 180:
        return RiskLevel.GREEN, "Glycemie dans une plage acceptable"
    if value_mg_dl <= 250:
        return RiskLevel.AMBER, "Hyperglycemie moderee detectee"
    return RiskLevel.RED, "Hyperglycemie severe detectee"


def compute_trend(values: list[float]) -> str:
    if len(values) < 2:
        return "stable"
    recent = values[-3:]
    avg_recent = mean(recent)
    avg_all = mean(values)
    delta = avg_recent - avg_all
    if delta > 10:
        return "en hausse"
    if delta < -10:
        return "en baisse"
    return "stable"


def fasting_recommendation(level: RiskLevel, window: FastingWindow) -> str:
    if level == RiskLevel.RED:
        if window == FastingWindow.FASTING_DAY:
            return "Par securite, il est recommande d'arreter le jeune maintenant et de reprendre une mesure."
        return "Risque eleve detecte. Controle immediat recommande et contact medical si symptomes."
    if level == RiskLevel.AMBER:
        return "Surveillance rapprochee recommandee avec hydratation et recontrole rapide."
    return "Poursuivre le suivi habituel et les mesures prevues."


def evaluate_symptom_risk(symptoms: dict[str, bool], has_repeated_red: bool) -> RiskLevel:
    severe_flags = ["confusion", "fainting", "vomiting"]
    if has_repeated_red:
        return RiskLevel.RED
    if any(symptoms.get(key, False) for key in severe_flags):
        return RiskLevel.RED
    if symptoms.get("dizziness", False) or symptoms.get("sweating", False):
        return RiskLevel.AMBER
    return RiskLevel.GREEN

