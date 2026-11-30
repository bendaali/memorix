from datetime import datetime, timezone
from statistics import mean

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies import CurrentUser, get_current_user
from app.schemas.common import ApiResponse, FastingWindow
from app.services.glucose_ocr import extract_glucose_value_from_image_base64, parse_glucose_value
from app.services import repository
from app.services.risk_engine import classify_glucose, compute_trend, fasting_recommendation

router = APIRouter(prefix="/glucose", tags=["glucose"])


class GlucoseReadingIn(BaseModel):
    value_mg_dl: float = Field(gt=20, lt=700)
    measured_at: datetime | None = None
    window: FastingWindow = FastingWindow.FASTING_DAY
    source: str = "manual"


class OCRIn(BaseModel):
    raw_text: str | None = Field(default=None)
    image_base64: str | None = Field(default=None)
    window: FastingWindow = FastingWindow.FASTING_DAY


@router.post("/readings", response_model=ApiResponse)
def create_glucose_reading(
    payload: GlucoseReadingIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    ts = payload.measured_at or datetime.now(tz=timezone.utc)
    level, rationale = classify_glucose(payload.value_mg_dl)
    advice = fasting_recommendation(level=level, window=payload.window)
    repository.get_or_create_user_profile(db, phone=user.user_id.replace("user:", ""), role=user.role)
    reading = repository.add_glucose_reading(
        db=db,
        user_id=user.user_id,
        value_mg_dl=payload.value_mg_dl,
        window=payload.window.value,
        source=payload.source,
        measured_at=ts,
        risk_level=level.value,
        risk_rationale=rationale,
        advice=advice,
    )
    repository.increment_points(db, user_id=user.user_id, points=5)
    return ApiResponse(message="Glucose reading stored", data={"reading": repository.serialize_reading(reading)})


@router.get("/readings", response_model=ApiResponse)
def list_glucose_readings(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)) -> ApiResponse:
    readings = repository.list_glucose_readings(db, user_id=user.user_id)
    serialized = [repository.serialize_reading(r) for r in readings]
    return ApiResponse(data={"items": serialized, "count": len(serialized)})


@router.get("/insights", response_model=ApiResponse)
def glucose_insights(
    window: str = Query(default="day", pattern="^(suhoor|day|iftar)$"),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    map_window = {"suhoor": FastingWindow.SUHOOR_PRE.value, "day": FastingWindow.FASTING_DAY.value, "iftar": FastingWindow.IFTAR.value}
    target_window = map_window[window]
    filtered = repository.list_glucose_by_window(db, user_id=user.user_id, window=target_window)
    values = [r.value_mg_dl for r in filtered]
    if not values:
        return ApiResponse(message="No readings for selected window", data={"window": window, "trend": "unknown", "risk_level": "GREEN"})
    avg = round(mean(values), 2)
    trend = compute_trend(values)
    risk_level, rationale = classify_glucose(values[-1])
    return ApiResponse(
        data={
            "window": window,
            "average_mg_dl": avg,
            "trend": trend,
            "latest_value_mg_dl": values[-1],
            "risk_level": risk_level.value,
            "rationale": rationale,
            "advice": fasting_recommendation(risk_level, FastingWindow(target_window)),
        }
    )


@router.post("/photo-ocr", response_model=ApiResponse)
def glucose_photo_ocr(
    payload: OCRIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    raw_text = (payload.raw_text or "").strip()
    if not raw_text:
        if not payload.image_base64:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Provide raw_text or image_base64 for OCR processing",
            )
        try:
            parsed = extract_glucose_value_from_image_base64(payload.image_base64)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    else:
        try:
            parsed = parse_glucose_value(raw_text)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    reading = GlucoseReadingIn(value_mg_dl=parsed.value_mg_dl, window=payload.window, source="photo-ocr")
    response = create_glucose_reading(reading, user, db)
    response.data["ocr"] = {
        "raw_text": parsed.raw_text,
        "matched_text": parsed.matched_text,
        "unit": parsed.unit,
        "value_mg_dl": parsed.value_mg_dl,
    }
    return response
