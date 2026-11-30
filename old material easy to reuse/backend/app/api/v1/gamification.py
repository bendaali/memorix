from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies import CurrentUser, get_current_user
from app.schemas.common import ApiResponse
from app.services import repository

router = APIRouter(prefix="/gamification", tags=["gamification"])


class WeeklyEventIn(BaseModel):
    event_key: str = "7_days_without_spikes"
    completed: bool = False
    opt_in_leaderboard: bool = False


@router.get("/profile", response_model=ApiResponse)
def profile(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)) -> ApiResponse:
    phone = user.user_id.replace("user:", "")
    profile_data = repository.get_or_create_user_profile(db, phone=phone, role=user.role)
    return ApiResponse(data={"profile": repository.serialize_profile(profile_data)})


@router.get("/leaderboard", response_model=ApiResponse)
def leaderboard(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)) -> ApiResponse:
    _ = user  # auth gate only
    rows = repository.leaderboard_rows(db, limit=50)
    return ApiResponse(data={"items": rows, "visibility": "opt_in_pseudonymized"})


@router.post("/events/weekly", response_model=ApiResponse)
def weekly_event(
    payload: WeeklyEventIn,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    profile_data = repository.update_weekly_event(
        db=db,
        user_id=user.user_id,
        event_key=payload.event_key,
        completed=payload.completed,
        opt_in=payload.opt_in_leaderboard,
    )
    return ApiResponse(message="Weekly event updated", data={"profile": repository.serialize_profile(profile_data)})

