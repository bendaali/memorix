from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies import CurrentUser, get_current_user
from app.schemas.common import ApiResponse
from app.services import repository

router = APIRouter(prefix="/reminders", tags=["reminders"])


class ReminderIn(BaseModel):
    title: str = Field(min_length=2)
    reminder_type: str = Field(pattern="^(medication|insulin|glucose_check|meal)$")
    scheduled_at_utc: datetime
    fasting_adjusted: bool = True
    enabled: bool = True


class ReminderPatchIn(BaseModel):
    title: str | None = None
    scheduled_at_utc: datetime | None = None
    enabled: bool | None = None


@router.get("", response_model=ApiResponse)
def list_reminders(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)) -> ApiResponse:
    reminders = repository.list_reminders(db, user.user_id)
    serialized = [repository.serialize_reminder(r) for r in reminders]
    return ApiResponse(data={"items": serialized, "count": len(serialized)})


@router.post("", response_model=ApiResponse)
def create_reminder(
    payload: ReminderIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    reminder = repository.create_reminder(
        db,
        user.user_id,
        {
            "title": payload.title,
            "reminder_type": payload.reminder_type,
            "scheduled_at_utc": payload.scheduled_at_utc,
            "fasting_adjusted": payload.fasting_adjusted,
            "enabled": payload.enabled,
        },
    )
    return ApiResponse(message="Reminder created", data={"reminder": repository.serialize_reminder(reminder)})


@router.patch("/{reminder_id}", response_model=ApiResponse)
def patch_reminder(
    reminder_id: str,
    payload: ReminderPatchIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    existing = repository.get_reminder(db, user.user_id, reminder_id)
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reminder not found")
    updates = payload.model_dump(exclude_none=True)
    updated = repository.update_reminder(db, existing, updates)
    return ApiResponse(message="Reminder updated", data={"reminder": repository.serialize_reminder(updated)})

