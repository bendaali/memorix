from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import asc, case, desc, func, select
from sqlalchemy.orm import Session

from app.db.models import (
    AuthChallenge,
    ChatConversation,
    ChatMessage,
    ChatSourceFeedback,
    GlucoseReading,
    PatientContextProfile,
    PromptAuditEvent,
    RagChunk,
    RagDocument,
    RagIngestionRun,
    QualityIncident,
    RefreshToken,
    Reminder,
    SourceApprovalEvent,
    SourceRegistry,
    SymptomEntry,
    UserProfile,
)


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()


def create_auth_challenge(db: Session, phone: str, totp_secret: str, expires_at: datetime) -> AuthChallenge:
    record = AuthChallenge(phone=phone, totp_secret=totp_secret, expires_at=expires_at)
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def get_auth_challenge(db: Session, request_id: str) -> AuthChallenge | None:
    return db.get(AuthChallenge, request_id)


def mark_auth_challenge_consumed(db: Session, record: AuthChallenge) -> None:
    record.consumed = True
    db.add(record)
    db.commit()


def get_user_profile_by_phone(db: Session, phone: str) -> UserProfile | None:
    stmt = select(UserProfile).where(UserProfile.phone == phone)
    return db.scalars(stmt).first()


def get_or_create_user_profile(
    db: Session,
    phone: str,
    role: str = "patient",
    totp_secret: str | None = None,
) -> UserProfile:
    user_id = f"user:{phone}"
    profile = db.get(UserProfile, user_id)
    if profile:
        touched = False
        if totp_secret and not profile.totp_secret:
            profile.totp_secret = totp_secret
            touched = True
        if role and profile.role != role:
            profile.role = role
            touched = True
        if touched:
            db.add(profile)
            db.commit()
            db.refresh(profile)
        return profile
    profile = UserProfile(
        user_id=user_id,
        phone=phone,
        totp_secret=totp_secret,
        pseudonym=f"buddy-{phone[-4:]}",
        role=role,
    )
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


def get_user_profile(db: Session, user_id: str) -> UserProfile | None:
    return db.get(UserProfile, user_id)


def upsert_refresh_token(db: Session, token: str, user_id: str) -> None:
    existing = db.get(RefreshToken, token)
    if existing:
        existing.user_id = user_id
        db.add(existing)
    else:
        db.add(RefreshToken(token=token, user_id=user_id))
    db.commit()


def get_refresh_token_user(db: Session, token: str) -> str | None:
    record = db.get(RefreshToken, token)
    return record.user_id if record else None


def delete_refresh_token(db: Session, token: str) -> None:
    record = db.get(RefreshToken, token)
    if record:
        db.delete(record)
        db.commit()


def add_glucose_reading(
    db: Session,
    user_id: str,
    value_mg_dl: float,
    window: str,
    source: str,
    measured_at: datetime,
    risk_level: str,
    risk_rationale: str,
    advice: str,
) -> GlucoseReading:
    reading = GlucoseReading(
        user_id=user_id,
        value_mg_dl=value_mg_dl,
        window=window,
        source=source,
        measured_at=measured_at,
        risk_level=risk_level,
        risk_rationale=risk_rationale,
        advice=advice,
    )
    db.add(reading)
    db.commit()
    db.refresh(reading)
    return reading


def list_glucose_readings(db: Session, user_id: str) -> list[GlucoseReading]:
    stmt = select(GlucoseReading).where(GlucoseReading.user_id == user_id).order_by(desc(GlucoseReading.measured_at))
    return list(db.scalars(stmt))


def list_glucose_by_window(db: Session, user_id: str, window: str) -> list[GlucoseReading]:
    stmt = (
        select(GlucoseReading)
        .where(GlucoseReading.user_id == user_id, GlucoseReading.window == window)
        .order_by(GlucoseReading.measured_at)
    )
    return list(db.scalars(stmt))


def increment_points(db: Session, user_id: str, points: int) -> UserProfile:
    profile = db.get(UserProfile, user_id)
    if not profile:
        # fallback profile for non-auth bootstrap calls
        phone = user_id.split("user:", 1)[1] if user_id.startswith("user:") else user_id
        profile = UserProfile(user_id=user_id, phone=phone, pseudonym=f"buddy-{phone[-4:]}", role="patient")
    profile.points += points
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


def add_symptom_entry(db: Session, user_id: str, payload: dict) -> SymptomEntry:
    entry = SymptomEntry(user_id=user_id, **payload)
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


def list_symptoms(db: Session, user_id: str) -> list[SymptomEntry]:
    stmt = select(SymptomEntry).where(SymptomEntry.user_id == user_id).order_by(SymptomEntry.timestamp_utc)
    return list(db.scalars(stmt))


def create_reminder(db: Session, user_id: str, payload: dict) -> Reminder:
    reminder = Reminder(id=str(uuid4()), user_id=user_id, **payload)
    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    return reminder


def list_reminders(db: Session, user_id: str) -> list[Reminder]:
    stmt = select(Reminder).where(Reminder.user_id == user_id).order_by(desc(Reminder.scheduled_at_utc))
    return list(db.scalars(stmt))


def get_reminder(db: Session, user_id: str, reminder_id: str) -> Reminder | None:
    stmt = select(Reminder).where(Reminder.user_id == user_id, Reminder.id == reminder_id)
    return db.scalars(stmt).first()


def update_reminder(db: Session, reminder: Reminder, payload: dict) -> Reminder:
    for key, value in payload.items():
        setattr(reminder, key, value)
    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    return reminder


def leaderboard_rows(db: Session, limit: int = 50) -> list[dict]:
    stmt = (
        select(UserProfile)
        .where(UserProfile.opt_in_leaderboard.is_(True))
        .order_by(desc(UserProfile.points))
        .limit(limit)
    )
    return [{"pseudonym": p.pseudonym, "points": p.points} for p in db.scalars(stmt)]


def update_weekly_event(db: Session, user_id: str, event_key: str, completed: bool, opt_in: bool) -> UserProfile:
    profile = db.get(UserProfile, user_id)
    if not profile:
        phone = user_id.split("user:", 1)[1] if user_id.startswith("user:") else user_id
        profile = UserProfile(user_id=user_id, phone=phone, pseudonym=f"buddy-{phone[-4:]}", role="patient")
    profile.opt_in_leaderboard = opt_in
    badges = list(profile.badges or [])
    if completed:
        profile.points += 70
        badge = f"{event_key}:{datetime.now(tz=timezone.utc).date().isoformat()}"
        if badge not in badges:
            badges.append(badge)
    profile.badges = badges
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


def create_prompt_event(db: Session, payload: dict) -> PromptAuditEvent:
    event = PromptAuditEvent(**payload)
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


def create_quality_incident(db: Session, incident_type: str, details: dict) -> QualityIncident:
    incident = QualityIncident(incident_type=incident_type, details=details, status="open")
    db.add(incident)
    db.commit()
    db.refresh(incident)
    return incident


def list_quality_incidents(db: Session) -> list[QualityIncident]:
    stmt = select(QualityIncident).order_by(desc(QualityIncident.timestamp_utc))
    return list(db.scalars(stmt))


def serialize_profile(profile: UserProfile) -> dict:
    return {
        "user_id": profile.user_id,
        "phone": profile.phone,
        "pseudonym": profile.pseudonym,
        "points": profile.points,
        "opt_in_leaderboard": profile.opt_in_leaderboard,
        "badges": profile.badges or [],
        "role": profile.role,
    }


def serialize_reading(reading: GlucoseReading) -> dict:
    return {
        "id": reading.id,
        "value_mg_dl": reading.value_mg_dl,
        "window": reading.window,
        "source": reading.source,
        "measured_at": _iso(reading.measured_at),
        "risk_level": reading.risk_level,
        "risk_rationale": reading.risk_rationale,
        "advice": reading.advice,
    }


def serialize_symptom(entry: SymptomEntry) -> dict:
    return {
        "id": entry.id,
        "timestamp_utc": _iso(entry.timestamp_utc),
        "dizziness": entry.dizziness,
        "sweating": entry.sweating,
        "confusion": entry.confusion,
        "fainting": entry.fainting,
        "vomiting": entry.vomiting,
        "notes": entry.notes,
    }


def serialize_reminder(reminder: Reminder) -> dict:
    return {
        "id": reminder.id,
        "title": reminder.title,
        "reminder_type": reminder.reminder_type,
        "scheduled_at_utc": _iso(reminder.scheduled_at_utc),
        "fasting_adjusted": reminder.fasting_adjusted,
        "enabled": reminder.enabled,
        "created_at_utc": _iso(reminder.created_at_utc),
    }


def serialize_prompt_event(event: PromptAuditEvent) -> dict:
    return {
        "timestamp_utc": _iso(event.timestamp_utc),
        "user_pseudo_id": event.user_pseudo_id,
        "input_lang": event.input_lang,
        "model_used": event.model_used,
        "rag_sources": event.rag_sources,
        "guardrails_triggered": event.guardrails_triggered,
        "clinical_action": event.clinical_action,
        "prompt_excerpt": event.prompt_excerpt,
    }


def serialize_quality_incident(incident: QualityIncident) -> dict:
    return {
        "timestamp_utc": _iso(incident.timestamp_utc),
        "incident_type": incident.incident_type,
        "details": incident.details,
        "status": incident.status,
    }


def create_rag_ingestion_run(db: Session, request_payload: dict) -> RagIngestionRun:
    run = RagIngestionRun(request_payload=request_payload, status="running", stats={})
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def get_rag_ingestion_run(db: Session, run_id: str) -> RagIngestionRun | None:
    return db.get(RagIngestionRun, run_id)


def complete_rag_ingestion_run(
    db: Session,
    run: RagIngestionRun,
    status: str,
    stats: dict,
    error_message: str | None = None,
) -> RagIngestionRun:
    run.status = status
    run.stats = stats
    run.error_message = error_message
    run.finished_at_utc = datetime.now(tz=timezone.utc)
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def create_or_get_source_registry(
    db: Session,
    source_name: str,
    source_domain: str,
    source_url: str,
    source_kind: str = "external",
    source_raw: str = "",
    status: str = "pending",
    trust_tier: str = "bronze",
    notes: str = "",
) -> SourceRegistry:
    stmt = select(SourceRegistry).where(
        SourceRegistry.source_domain == source_domain,
        SourceRegistry.source_url == source_url,
        SourceRegistry.source_kind == source_kind,
    )
    found = db.scalars(stmt).first()
    if found:
        touched = False
        if source_raw and source_raw not in found.source_raw:
            found.source_raw = f"{found.source_raw}\n{source_raw}".strip()
            touched = True
        if touched:
            found.updated_at_utc = datetime.now(tz=timezone.utc)
            db.add(found)
            db.commit()
            db.refresh(found)
        return found
    created = SourceRegistry(
        source_name=source_name,
        source_domain=source_domain,
        source_url=source_url,
        source_kind=source_kind,
        source_raw=source_raw,
        status=status,
        trust_tier=trust_tier,
        notes=notes,
    )
    db.add(created)
    db.commit()
    db.refresh(created)
    return created


def get_source_registry(db: Session, source_id: str) -> SourceRegistry | None:
    return db.get(SourceRegistry, source_id)


def list_source_registry(db: Session, status: str | None = None, limit: int = 200) -> list[SourceRegistry]:
    stmt = select(SourceRegistry).order_by(desc(SourceRegistry.updated_at_utc)).limit(limit)
    if status:
        stmt = stmt.where(SourceRegistry.status == status)
    return list(db.scalars(stmt))


def update_source_registry_status(
    db: Session,
    source: SourceRegistry,
    status: str,
    actor_user_id: str,
    reason: str = "",
) -> SourceRegistry:
    source.status = status
    source.updated_at_utc = datetime.now(tz=timezone.utc)
    db.add(source)
    db.add(
        SourceApprovalEvent(
            source_id=source.id,
            action=status,
            actor_user_id=actor_user_id,
            reason=reason,
        )
    )
    db.commit()
    db.refresh(source)
    return source


def list_approved_sources(db: Session) -> list[SourceRegistry]:
    stmt = select(SourceRegistry).where(SourceRegistry.status == "approved")
    return list(db.scalars(stmt))


def create_rag_document(
    db: Session,
    ingestion_run_id: str,
    title: str,
    source_path: str,
    source_raw: str,
    locale: str,
    file_sha256: str,
    trust_tier: str,
    approved: bool,
    source_id: str | None = None,
) -> RagDocument:
    doc = RagDocument(
        ingestion_run_id=ingestion_run_id,
        source_id=source_id,
        title=title,
        source_path=source_path,
        source_raw=source_raw,
        locale=locale,
        file_sha256=file_sha256,
        trust_tier=trust_tier,
        approved=approved,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


def list_rag_documents(db: Session, run_id: str | None = None, limit: int = 200) -> list[RagDocument]:
    stmt = select(RagDocument).order_by(desc(RagDocument.created_at_utc)).limit(limit)
    if run_id:
        stmt = stmt.where(RagDocument.ingestion_run_id == run_id)
    return list(db.scalars(stmt))


def get_rag_document_by_fingerprint(db: Session, file_sha256: str, source_path: str) -> RagDocument | None:
    stmt = select(RagDocument).where(
        RagDocument.file_sha256 == file_sha256,
        RagDocument.source_path == source_path,
    )
    return db.scalars(stmt).first()


def find_rag_chunk_by_text_hash(db: Session, text_hash: str) -> RagChunk | None:
    stmt = select(RagChunk).where(RagChunk.text_hash == text_hash)
    return db.scalars(stmt).first()


def create_rag_chunk(
    db: Session,
    ingestion_run_id: str,
    document_id: str,
    source_id: str | None,
    legacy_chunk_id: str | None,
    page_raw: str,
    page_from: int | None,
    page_to: int | None,
    topic: str,
    tags: list[str],
    lang: str,
    chunk_text: str,
    text_hash: str,
    clinical_grade: str,
    trust_tier: str,
    approved: bool,
) -> RagChunk:
    chunk = RagChunk(
        ingestion_run_id=ingestion_run_id,
        document_id=document_id,
        source_id=source_id,
        legacy_chunk_id=legacy_chunk_id,
        page_raw=page_raw,
        page_from=page_from,
        page_to=page_to,
        topic=topic,
        tags=tags,
        lang=lang,
        chunk_text=chunk_text,
        text_hash=text_hash,
        clinical_grade=clinical_grade,
        trust_tier=trust_tier,
        approved=approved,
    )
    db.add(chunk)
    db.commit()
    db.refresh(chunk)
    return chunk


def create_chat_source_feedback(
    db: Session,
    user_id: str,
    source_id: str | None,
    source_domain: str,
    source_url: str,
    proposal_id: str,
    appropriate: bool,
    context_query: str,
) -> ChatSourceFeedback:
    row = ChatSourceFeedback(
        user_id=user_id,
        source_id=source_id,
        source_domain=source_domain,
        source_url=source_url,
        proposal_id=proposal_id,
        appropriate=appropriate,
        context_query=context_query,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def serialize_rag_ingestion_run(run: RagIngestionRun) -> dict:
    return {
        "id": run.id,
        "started_at_utc": _iso(run.started_at_utc),
        "finished_at_utc": _iso(run.finished_at_utc) if run.finished_at_utc else None,
        "status": run.status,
        "request_payload": run.request_payload,
        "stats": run.stats,
        "error_message": run.error_message,
    }


def serialize_source_registry(source: SourceRegistry) -> dict:
    return {
        "id": source.id,
        "source_name": source.source_name,
        "source_domain": source.source_domain,
        "source_url": source.source_url,
        "source_kind": source.source_kind,
        "source_raw": source.source_raw,
        "status": source.status,
        "trust_tier": source.trust_tier,
        "notes": source.notes,
        "created_at_utc": _iso(source.created_at_utc),
        "updated_at_utc": _iso(source.updated_at_utc),
    }


def serialize_rag_document(doc: RagDocument) -> dict:
    return {
        "id": doc.id,
        "ingestion_run_id": doc.ingestion_run_id,
        "source_id": doc.source_id,
        "title": doc.title,
        "source_path": doc.source_path,
        "source_raw": doc.source_raw,
        "locale": doc.locale,
        "file_sha256": doc.file_sha256,
        "trust_tier": doc.trust_tier,
        "approved": doc.approved,
        "created_at_utc": _iso(doc.created_at_utc),
    }


def serialize_chat_source_feedback(row: ChatSourceFeedback) -> dict:
    return {
        "id": row.id,
        "user_id": row.user_id,
        "source_id": row.source_id,
        "source_domain": row.source_domain,
        "source_url": row.source_url,
        "proposal_id": row.proposal_id,
        "appropriate": row.appropriate,
        "context_query": row.context_query,
        "created_at_utc": _iso(row.created_at_utc),
    }


def list_prompt_events(db: Session, limit: int = 200) -> list[PromptAuditEvent]:
    stmt = select(PromptAuditEvent).order_by(desc(PromptAuditEvent.timestamp_utc)).limit(limit)
    return list(db.scalars(stmt))


def list_rag_ingestion_runs(db: Session, limit: int = 100) -> list[RagIngestionRun]:
    stmt = select(RagIngestionRun).order_by(desc(RagIngestionRun.started_at_utc)).limit(limit)
    return list(db.scalars(stmt))


def list_rag_chunks(db: Session, run_id: str | None = None, limit: int = 200) -> list[RagChunk]:
    stmt = select(RagChunk).order_by(desc(RagChunk.created_at_utc)).limit(limit)
    if run_id:
        stmt = stmt.where(RagChunk.ingestion_run_id == run_id)
    return list(db.scalars(stmt))


def serialize_rag_chunk(chunk: RagChunk) -> dict:
    return {
        "id": chunk.id,
        "ingestion_run_id": chunk.ingestion_run_id,
        "document_id": chunk.document_id,
        "source_id": chunk.source_id,
        "legacy_chunk_id": chunk.legacy_chunk_id,
        "page_raw": chunk.page_raw,
        "page_from": chunk.page_from,
        "page_to": chunk.page_to,
        "topic": chunk.topic,
        "tags": chunk.tags,
        "lang": chunk.lang,
        "chunk_text": chunk.chunk_text,
        "text_hash": chunk.text_hash,
        "clinical_grade": chunk.clinical_grade,
        "trust_tier": chunk.trust_tier,
        "approved": chunk.approved,
        "created_at_utc": _iso(chunk.created_at_utc),
    }


def upsert_patient_context_profile(
    db: Session,
    user_id: str,
    display_name: str | None = None,
    age_years: int | None = None,
    gender: str | None = None,
    notes: str | None = None,
) -> PatientContextProfile:
    row = db.get(PatientContextProfile, user_id)
    if row is None:
        row = PatientContextProfile(user_id=user_id)
    if display_name is not None:
        row.display_name = display_name.strip()
    if age_years is not None:
        row.age_years = age_years
    if gender is not None:
        row.gender = gender.strip()
    if notes is not None:
        row.notes = notes.strip()
    row.updated_at_utc = datetime.now(tz=timezone.utc)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def get_patient_context_profile(db: Session, user_id: str) -> PatientContextProfile | None:
    return db.get(PatientContextProfile, user_id)


def serialize_patient_context_profile(row: PatientContextProfile) -> dict:
    return {
        "user_id": row.user_id,
        "display_name": row.display_name,
        "age_years": row.age_years,
        "gender": row.gender,
        "notes": row.notes,
        "updated_at_utc": _iso(row.updated_at_utc),
    }


def create_chat_conversation(
    db: Session,
    user_id: str,
    title: str,
    language: str,
) -> ChatConversation:
    row = ChatConversation(
        user_id=user_id,
        title=(title or "New conversation")[:160],
        last_language=language,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def get_chat_conversation(db: Session, conversation_id: str, user_id: str) -> ChatConversation | None:
    stmt = select(ChatConversation).where(
        ChatConversation.id == conversation_id,
        ChatConversation.user_id == user_id,
    )
    return db.scalars(stmt).first()


def get_current_chat_conversation(db: Session, user_id: str, language: str | None = None) -> ChatConversation | None:
    stmt = select(ChatConversation).where(ChatConversation.user_id == user_id)
    if language is not None:
        stmt = stmt.where(ChatConversation.last_language == language)
    stmt = stmt.order_by(desc(ChatConversation.updated_at_utc), desc(ChatConversation.started_at_utc)).limit(1)
    return db.scalars(stmt).first()


def touch_chat_conversation(
    db: Session,
    conversation: ChatConversation,
    language: str,
    title: str | None = None,
) -> ChatConversation:
    conversation.last_language = language
    conversation.updated_at_utc = datetime.now(tz=timezone.utc)
    if title and conversation.title == "New conversation":
        conversation.title = title[:160]
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return conversation


def serialize_chat_conversation(row: ChatConversation) -> dict:
    return {
        "id": row.id,
        "user_id": row.user_id,
        "title": row.title,
        "last_language": row.last_language,
        "started_at_utc": _iso(row.started_at_utc),
        "updated_at_utc": _iso(row.updated_at_utc),
    }


def create_chat_message(
    db: Session,
    user_id: str,
    role: str,
    language: str,
    content: str,
    normalized_text: str = "",
    conversation_id: str | None = None,
) -> ChatMessage:
    row = ChatMessage(
        user_id=user_id,
        conversation_id=conversation_id,
        role=role,
        language=language,
        content=content,
        normalized_text=normalized_text,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def list_recent_chat_messages(
    db: Session,
    user_id: str,
    limit: int = 8,
    conversation_id: str | None = None,
) -> list[ChatMessage]:
    stmt = select(ChatMessage).where(ChatMessage.user_id == user_id)
    if conversation_id is not None:
        stmt = stmt.where(ChatMessage.conversation_id == conversation_id)
    stmt = stmt.order_by(
        desc(ChatMessage.created_at_utc),
        desc(case((ChatMessage.role == "assistant", 1), else_=0)),
        desc(ChatMessage.id),
    ).limit(limit)
    rows = list(db.scalars(stmt))
    rows.reverse()
    return rows


def list_conversation_messages(db: Session, user_id: str, conversation_id: str, limit: int = 100) -> list[ChatMessage]:
    stmt = (
        select(ChatMessage)
        .where(ChatMessage.user_id == user_id, ChatMessage.conversation_id == conversation_id)
        .order_by(
            asc(ChatMessage.created_at_utc),
            asc(case((ChatMessage.role == "user", 0), else_=1)),
            asc(ChatMessage.id),
        )
        .limit(limit)
    )
    return list(db.scalars(stmt))


def has_recent_user_message(
    db: Session,
    user_id: str,
    normalized_text: str,
    limit: int = 8,
    conversation_id: str | None = None,
) -> bool:
    if not normalized_text:
        return False
    stmt = select(ChatMessage.normalized_text).where(
        ChatMessage.user_id == user_id,
        ChatMessage.role == "user",
    )
    if conversation_id is not None:
        stmt = stmt.where(ChatMessage.conversation_id == conversation_id)
    stmt = stmt.order_by(
        desc(ChatMessage.created_at_utc),
        desc(case((ChatMessage.role == "assistant", 1), else_=0)),
        desc(ChatMessage.id),
    ).limit(limit)
    return any((value or "") == normalized_text for value in db.scalars(stmt))


def conversation_has_foreign_language_messages(
    db: Session,
    user_id: str,
    conversation_id: str,
    language: str,
) -> bool:
    stmt = select(func.count()).select_from(ChatMessage).where(
        ChatMessage.user_id == user_id,
        ChatMessage.conversation_id == conversation_id,
        ChatMessage.language != language,
    )
    return bool((db.scalar(stmt) or 0) > 0)


def serialize_chat_message(row: ChatMessage) -> dict:
    return {
        "id": row.id,
        "user_id": row.user_id,
        "conversation_id": row.conversation_id,
        "role": row.role,
        "language": row.language,
        "content": row.content,
        "normalized_text": row.normalized_text,
        "created_at_utc": _iso(row.created_at_utc),
    }


def admin_dashboard_summary(db: Session) -> dict:
    return {
        "quality_incidents_open": db.scalar(
            select(func.count()).select_from(QualityIncident).where(QualityIncident.status == "open")
        )
        or 0,
        "prompt_audit_events": db.scalar(select(func.count()).select_from(PromptAuditEvent)) or 0,
        "rag_ingestion_runs": db.scalar(select(func.count()).select_from(RagIngestionRun)) or 0,
        "rag_documents": db.scalar(select(func.count()).select_from(RagDocument)) or 0,
        "rag_chunks": db.scalar(select(func.count()).select_from(RagChunk)) or 0,
        "pending_sources": db.scalar(
            select(func.count()).select_from(SourceRegistry).where(SourceRegistry.status == "pending")
        )
        or 0,
        "approved_sources": db.scalar(
            select(func.count()).select_from(SourceRegistry).where(SourceRegistry.status == "approved")
        )
        or 0,
    }
