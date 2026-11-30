from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException, status
from jose import JWTError, jwt
from pydantic import BaseModel

from app.core.config import settings


class TokenPayload(BaseModel):
    sub: str
    role: str = "patient"
    typ: str
    exp: int


def _create_token(subject: str, token_type: str, minutes: int, role: str = "patient") -> str:
    now = datetime.now(tz=timezone.utc)
    exp = now + timedelta(minutes=minutes)
    payload: dict[str, Any] = {
        "sub": subject,
        "typ": token_type,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_alg)


def create_access_token(subject: str, role: str = "patient") -> str:
    return _create_token(subject=subject, token_type="access", minutes=settings.access_token_minutes, role=role)


def create_refresh_token(subject: str, role: str = "patient") -> str:
    return _create_token(subject=subject, token_type="refresh", minutes=settings.refresh_token_minutes, role=role)


def decode_token(token: str, expected_type: str = "access") -> TokenPayload:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_alg])
        parsed = TokenPayload(**payload)
    except (JWTError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid authentication token"
        ) from exc
    if parsed.typ != expected_type:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")
    return parsed

