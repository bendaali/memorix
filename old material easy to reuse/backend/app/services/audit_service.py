from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.services import repository


def log_prompt_event(db: Session, event: dict[str, Any]) -> dict[str, Any]:
    payload = {"timestamp_utc": datetime.now(tz=timezone.utc), **event}
    created = repository.create_prompt_event(db, payload=payload)
    return repository.serialize_prompt_event(created)


def register_quality_incident(db: Session, incident_type: str, details: dict[str, Any]) -> None:
    repository.create_quality_incident(db, incident_type=incident_type, details=details)


def list_quality_incidents(db: Session) -> list[dict[str, Any]]:
    items = repository.list_quality_incidents(db)
    return [repository.serialize_quality_incident(item) for item in items]

