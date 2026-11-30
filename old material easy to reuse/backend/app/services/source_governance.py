from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import settings
from app.services import repository


@dataclass
class ExternalSourceCandidate:
    source_name: str
    source_domain: str
    source_url: str
    topic: str
    excerpt: str


def propose_source_for_query(db: Session, query: str) -> dict[str, Any] | None:
    candidate = _candidate_for_query(query)
    if not candidate:
        return None

    approved = _find_approved_source_by_domain(db, candidate.source_domain)
    if approved:
        return {
            "proposal_id": f"approved:{approved.id}",
            "source_id": approved.id,
            "source_name": approved.source_name,
            "source_domain": approved.source_domain,
            "source_url": approved.source_url,
            "status": approved.status,
            "topic": candidate.topic,
            "excerpt": candidate.excerpt,
            "requires_admin_approval": False,
        }

    if not settings.demo_source_proposal_enabled:
        return None

    pending = repository.create_or_get_source_registry(
        db=db,
        source_name=candidate.source_name,
        source_domain=candidate.source_domain,
        source_url=candidate.source_url,
        source_kind="external",
        source_raw=f"demo-proposal:{query[:180]}",
        status="pending",
        trust_tier="bronze",
        notes="Pending admin validation after demo fallback trigger.",
    )
    return {
        "proposal_id": f"pending:{pending.id}",
        "source_id": pending.id,
        "source_name": pending.source_name,
        "source_domain": pending.source_domain,
        "source_url": pending.source_url,
        "status": pending.status,
        "topic": candidate.topic,
        "excerpt": candidate.excerpt,
        "requires_admin_approval": True,
    }


def create_source_feedback(
    db: Session,
    *,
    user_id: str,
    proposal_id: str,
    source_id: str | None,
    source_domain: str,
    source_url: str,
    appropriate: bool,
    context_query: str,
) -> dict[str, Any]:
    row = repository.create_chat_source_feedback(
        db=db,
        user_id=user_id,
        source_id=source_id,
        source_domain=source_domain,
        source_url=source_url,
        proposal_id=proposal_id,
        appropriate=appropriate,
        context_query=context_query,
    )
    return repository.serialize_chat_source_feedback(row)


def _find_approved_source_by_domain(db: Session, domain: str):
    for source in repository.list_approved_sources(db):
        if source.source_domain == domain:
            return source
    return None


def _candidate_for_query(query: str) -> ExternalSourceCandidate | None:
    lowered = query.lower()
    if any(token in lowered for token in ("hypo", "low", "3.9", "0.70")):
        return ExternalSourceCandidate(
            source_name="ADA Standards of Care",
            source_domain="diabetesjournals.org",
            source_url="https://diabetesjournals.org/care/issue/49/Supplement_1",
            topic="hypoglycemia",
            excerpt="Treat low glucose quickly and recheck in approximately 15 minutes.",
        )
    if any(token in lowered for token in ("ramadan", "jeune", "iftar", "suhour")):
        return ExternalSourceCandidate(
            source_name="IDF-DAR Ramadan Guidance",
            source_domain="idf.org",
            source_url="https://idf.org/our-activities/care-prevention/ramadan/",
            topic="ramadan",
            excerpt="Breaking the fast is recommended when glucose reaches unsafe levels.",
        )
    if any(token in lowered for token in ("nutrition", "meal", "diet", "couscous", "brik")):
        return ExternalSourceCandidate(
            source_name="WHO Healthy Diet",
            source_domain="who.int",
            source_url="https://www.who.int/news-room/fact-sheets/detail/healthy-diet",
            topic="nutrition",
            excerpt="Favor high-fiber food patterns and reduce free sugars to limit glycemic spikes.",
        )
    return None
