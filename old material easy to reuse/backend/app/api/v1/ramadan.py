from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies import CurrentUser, get_current_user
from app.schemas.common import ApiResponse, FastingWindow, Language, RiskLevel
from app.services import repository
from app.services.guardrails import critical_action_message
from app.services.risk_engine import classify_glucose, evaluate_symptom_risk, fasting_recommendation

router = APIRouter(prefix="/ramadan", tags=["ramadan"])


class SymptomsIn(BaseModel):
    dizziness: bool = False
    sweating: bool = False
    confusion: bool = False
    fainting: bool = False
    vomiting: bool = False
    notes: str = ""


@router.post("/symptoms", response_model=ApiResponse)
def record_symptoms(
    payload: SymptomsIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    entry = repository.add_symptom_entry(db, user.user_id, payload.model_dump())
    return ApiResponse(message="Symptoms captured", data={"symptoms": repository.serialize_symptom(entry)})


@router.get("/risk-evaluation", response_model=ApiResponse)
def risk_evaluation(
    language: Language = Language.FR,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    readings = repository.list_glucose_readings(db, user.user_id)
    symptoms = repository.list_symptoms(db, user.user_id)
    latest_value = readings[0].value_mg_dl if readings else 110.0
    glucose_risk, glucose_reason = classify_glucose(latest_value)
    recent_reds = [r for r in readings[:5] if r.risk_level == RiskLevel.RED.value]
    latest_symptom = repository.serialize_symptom(symptoms[-1]) if symptoms else {}
    symptom_risk = evaluate_symptom_risk(latest_symptom, has_repeated_red=len(recent_reds) >= 2)

    if glucose_risk == RiskLevel.RED or symptom_risk == RiskLevel.RED:
        final_risk = RiskLevel.RED
    elif glucose_risk == RiskLevel.AMBER or symptom_risk == RiskLevel.AMBER:
        final_risk = RiskLevel.AMBER
    else:
        final_risk = RiskLevel.GREEN

    if readings:
        window = FastingWindow(readings[0].window)
    else:
        window = FastingWindow.FASTING_DAY
    action = critical_action_message(final_risk, language) or fasting_recommendation(final_risk, window)
    return ApiResponse(
        data={
            "risk_level": final_risk.value,
            "glucose_reason": glucose_reason,
            "symptom_snapshot": latest_symptom,
            "action_message": action,
            "escalate_to_caregiver": final_risk == RiskLevel.RED,
            "evaluated_at_utc": datetime.now(tz=timezone.utc).isoformat(),
        }
    )

