from datetime import datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies import CurrentUser, get_current_admin_user, get_current_user
from app.schemas.common import ApiResponse, Language
from app.services import repository
from app.services.audit_service import list_quality_incidents, log_prompt_event

router = APIRouter(prefix="/audit", tags=["audit"])
admin_router = APIRouter(prefix="/admin", tags=["admin"])


class PromptAuditEventIn(BaseModel):
    timestamp_utc: str
    user_pseudo_id: str
    input_lang: Language
    model_used: str
    rag_sources: list[str] = Field(default_factory=list)
    guardrails_triggered: bool = False
    clinical_action: str


@router.post("/prompt-event", response_model=ApiResponse)
def create_prompt_event(
    payload: PromptAuditEventIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    event_data = payload.model_dump()
    normalized_ts = payload.timestamp_utc.replace("Z", "+00:00")
    event_data["timestamp_utc"] = datetime.fromisoformat(normalized_ts)
    event = log_prompt_event(db, event_data)
    return ApiResponse(message="Prompt event logged", data={"event": event, "requested_by": user.user_id})


@admin_router.get("/quality-incidents", response_model=ApiResponse)
def quality_incidents(
    _user: CurrentUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    return ApiResponse(data={"items": list_quality_incidents(db)})


@admin_router.get("/prompt-audit-events", response_model=ApiResponse)
def prompt_audit_events(
    limit: int = Query(default=200, ge=1, le=500),
    _user: CurrentUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    rows = repository.list_prompt_events(db, limit=limit)
    return ApiResponse(data={"items": [repository.serialize_prompt_event(row) for row in rows], "count": len(rows)})


@admin_router.get("/dashboard/summary", response_model=ApiResponse)
def dashboard_summary(
    _user: CurrentUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    return ApiResponse(data={"summary": repository.admin_dashboard_summary(db)})
