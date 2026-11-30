from datetime import datetime, timedelta, timezone

import pyotp
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, create_refresh_token, decode_token
from app.db.session import get_db
from app.dependencies import CurrentUser, get_current_user
from app.integrations.redis_store import redis_store
from app.schemas.common import ApiResponse
from app.services import repository

router = APIRouter(prefix="/auth", tags=["auth"])


class TotpSetupIn(BaseModel):
    phone: str = Field(min_length=8, max_length=20)
    eula_accepted: bool = True


class TotpVerifyIn(BaseModel):
    request_id: str
    totp_code: str = Field(min_length=6, max_length=6)
    pin: str = Field(min_length=4, max_length=8)


class RefreshIn(BaseModel):
    refresh_token: str


class LogoutIn(BaseModel):
    refresh_token: str


def _normalized_phone(phone: str) -> str:
    return phone.strip().replace(" ", "")


def _role_for_phone(phone: str) -> str:
    return "admin" if _normalized_phone(phone) == _normalized_phone(settings.admin_phone) else "patient"


def _auth_response_payload(profile: repository.UserProfile, access_token: str, refresh_token: str | None = None) -> dict:
    data = {
        "access_token": access_token,
        "token_type": "bearer",
        "token_expires_in_seconds": settings.access_token_minutes * 60,
        "user_id": profile.user_id,
        "phone": profile.phone,
        "role": profile.role,
        "pseudonym": profile.pseudonym,
        "web_admin_url": settings.web_admin_url if profile.role == "admin" else None,
    }
    if refresh_token is not None:
        data["refresh_token"] = refresh_token
    return data


@router.post("/totp/setup", response_model=ApiResponse)
def setup_totp(payload: TotpSetupIn, db: Session = Depends(get_db)) -> ApiResponse:
    if not payload.eula_accepted:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="EULA must be accepted")

    phone = _normalized_phone(payload.phone)
    existing_profile = repository.get_user_profile_by_phone(db, phone)
    totp_secret = existing_profile.totp_secret if existing_profile and existing_profile.totp_secret else pyotp.random_base32()
    expires_at = datetime.now(tz=timezone.utc) + timedelta(minutes=settings.auth_challenge_ttl_minutes)
    record = repository.create_auth_challenge(db, phone=phone, totp_secret=totp_secret, expires_at=expires_at)
    redis_store.set_json(
        key=f"auth_challenge:{record.id}",
        payload={"phone": phone, "totp_secret": totp_secret, "expires_at": expires_at.isoformat()},
        ttl_seconds=settings.auth_challenge_ttl_minutes * 60,
    )
    provisioning_uri = pyotp.TOTP(totp_secret).provisioning_uri(name=phone, issuer_name=settings.totp_issuer)

    return ApiResponse(
        message="Authenticator app setup initiated",
        data={
            "request_id": record.id,
            "expires_at": expires_at.isoformat(),
            "phone": phone,
            "provisioning_uri": provisioning_uri,
            "totp_secret_debug": totp_secret if settings.env != "prod" else None,
        },
    )


@router.post("/totp/verify", response_model=ApiResponse)
def verify_totp(payload: TotpVerifyIn, db: Session = Depends(get_db)) -> ApiResponse:
    cached = redis_store.get_json(f"auth_challenge:{payload.request_id}")
    if cached:
        record_phone = str(cached["phone"])
        totp_secret = str(cached["totp_secret"])
        expires_at = datetime.fromisoformat(str(cached["expires_at"]))
        consumed = False
    else:
        record = repository.get_auth_challenge(db, payload.request_id)
        if not record:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid request_id")
        record_phone = record.phone
        totp_secret = record.totp_secret
        expires_at = record.expires_at if record.expires_at.tzinfo else record.expires_at.replace(tzinfo=timezone.utc)
        consumed = record.consumed

    if consumed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Auth challenge already used")
    if datetime.now(tz=timezone.utc) > expires_at:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Auth challenge expired")
    if not pyotp.TOTP(totp_secret).verify(payload.totp_code, valid_window=settings.totp_valid_window):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid authenticator code")

    record = repository.get_auth_challenge(db, payload.request_id)
    if record:
        repository.mark_auth_challenge_consumed(db, record)
    redis_store.delete(f"auth_challenge:{payload.request_id}")

    role = _role_for_phone(record_phone)
    profile = repository.get_or_create_user_profile(db, phone=record_phone, role=role, totp_secret=totp_secret)
    access_token = create_access_token(subject=profile.user_id, role=profile.role)
    refresh_token = create_refresh_token(subject=profile.user_id, role=profile.role)
    repository.upsert_refresh_token(db, token=refresh_token, user_id=profile.user_id)
    redis_store.set_json(
        key=f"refresh:{refresh_token}",
        payload={"user_id": profile.user_id},
        ttl_seconds=settings.refresh_token_minutes * 60,
    )

    return ApiResponse(
        message="Authentication successful",
        data=_auth_response_payload(profile, access_token=access_token, refresh_token=refresh_token),
    )


@router.post("/token/refresh", response_model=ApiResponse)
def refresh_token(payload: RefreshIn, db: Session = Depends(get_db)) -> ApiResponse:
    token_payload = decode_token(payload.refresh_token, expected_type="refresh")
    cached = redis_store.get_json(f"refresh:{payload.refresh_token}")
    user_id = cached["user_id"] if cached else repository.get_refresh_token_user(db, payload.refresh_token)
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unknown refresh token")
    if token_payload.sub != user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token mismatch")

    profile = repository.get_user_profile(db, user_id=user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User profile not found")
    new_access = create_access_token(subject=user_id, role=profile.role)
    return ApiResponse(message="Token refreshed", data=_auth_response_payload(profile, access_token=new_access))


@router.get("/session", response_model=ApiResponse)
def session_summary(
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    profile = repository.get_user_profile(db, user.user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User profile not found")
    return ApiResponse(data={"session": repository.serialize_profile(profile)})


@router.post("/logout", response_model=ApiResponse)
def logout(payload: LogoutIn, db: Session = Depends(get_db)) -> ApiResponse:
    repository.delete_refresh_token(db, token=payload.refresh_token)
    redis_store.delete(f"refresh:{payload.refresh_token}")
    return ApiResponse(message="Logged out", data={})
