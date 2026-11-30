from app.schemas.common import Language, RiskLevel


def enforce_tone(message: str, language: Language, clinical_context: bool = True) -> str:
    return " ".join((message or "").split())


def enforce_medical_guardrails(message: str) -> str:
    banned_fragments = ["increase insulin", "double insulin", "stop medication"]
    lowered = message.lower()
    if any(fragment in lowered for fragment in banned_fragments):
        return (
            "Je ne peux pas modifier votre traitement. "
            "Contactez votre medecin pour toute adaptation therapeutique."
        )
    return message


def critical_action_message(level: RiskLevel, language: Language) -> str | None:
    if level != RiskLevel.RED:
        return None
    prompts = {
        Language.TN: "Khatar fel glycemie. Yousa b iftar taw wa i3adet l9yas bser3a.",
        Language.AR: "Yujad khatar fi sukkar aldam. Yunsa bi iqaf alsiyam alan wa i3adat alqiyas.",
        Language.FR: "Glycemie dangereuse detectee. Il est recommande d'interrompre le jeune immediatement.",
    }
    return prompts.get(language, prompts[Language.FR])
