from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def utcnow() -> datetime:
    return datetime.now(tz=timezone.utc)


class AuthChallenge(Base):
    __tablename__ = "auth_challenges"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    phone: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    totp_secret: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    consumed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class UserProfile(Base):
    __tablename__ = "user_profiles"

    user_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    phone: Mapped[str] = mapped_column(String(32), nullable=False, unique=True, index=True)
    totp_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    pseudonym: Mapped[str] = mapped_column(String(64), nullable=False)
    role: Mapped[str] = mapped_column(String(24), default="patient", nullable=False)
    points: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    opt_in_leaderboard: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    badges: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    token: Mapped[str] = mapped_column(Text, primary_key=True)
    user_id: Mapped[str] = mapped_column(String(80), ForeignKey("user_profiles.user_id"), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class GlucoseReading(Base):
    __tablename__ = "glucose_readings"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(String(80), ForeignKey("user_profiles.user_id"), nullable=False, index=True)
    value_mg_dl: Mapped[float] = mapped_column(Float, nullable=False)
    window: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="manual")
    measured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    risk_level: Mapped[str] = mapped_column(String(16), nullable=False)
    risk_rationale: Mapped[str] = mapped_column(String(255), nullable=False)
    advice: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class SymptomEntry(Base):
    __tablename__ = "symptom_entries"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(String(80), ForeignKey("user_profiles.user_id"), nullable=False, index=True)
    dizziness: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    sweating: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    confusion: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    fainting: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    vomiting: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    timestamp_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Reminder(Base):
    __tablename__ = "reminders"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(String(80), ForeignKey("user_profiles.user_id"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(128), nullable=False)
    reminder_type: Mapped[str] = mapped_column(String(32), nullable=False)
    scheduled_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    fasting_adjusted: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class PromptAuditEvent(Base):
    __tablename__ = "prompt_audit_events"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    timestamp_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    user_pseudo_id: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    input_lang: Mapped[str] = mapped_column(String(8), nullable=False)
    model_used: Mapped[str] = mapped_column(String(64), nullable=False)
    rag_sources: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    guardrails_triggered: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    clinical_action: Mapped[str] = mapped_column(String(64), nullable=False)
    prompt_excerpt: Mapped[str] = mapped_column(String(255), default="", nullable=False)


class QualityIncident(Base):
    __tablename__ = "quality_incidents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    timestamp_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    incident_type: Mapped[str] = mapped_column(String(64), nullable=False)
    details: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="open", nullable=False)


class RagIngestionRun(Base):
    __tablename__ = "rag_ingestion_runs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    started_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    finished_at_utc: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="running", nullable=False, index=True)
    request_payload: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    stats: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)


class SourceRegistry(Base):
    __tablename__ = "source_registry"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    source_name: Mapped[str] = mapped_column(String(255), nullable=False)
    source_domain: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    source_url: Mapped[str] = mapped_column(String(1024), nullable=False)
    source_kind: Mapped[str] = mapped_column(String(24), default="external", nullable=False)
    source_raw: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False, index=True)
    trust_tier: Mapped[str] = mapped_column(String(24), default="bronze", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class RagDocument(Base):
    __tablename__ = "rag_documents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    ingestion_run_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("rag_ingestion_runs.id"),
        nullable=False,
        index=True,
    )
    source_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("source_registry.id"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    source_path: Mapped[str] = mapped_column(Text, nullable=False)
    source_raw: Mapped[str] = mapped_column(Text, default="", nullable=False)
    locale: Mapped[str] = mapped_column(String(8), default="FR", nullable=False, index=True)
    file_sha256: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    trust_tier: Mapped[str] = mapped_column(String(24), default="bronze", nullable=False)
    approved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class RagChunk(Base):
    __tablename__ = "rag_chunks"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    ingestion_run_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("rag_ingestion_runs.id"),
        nullable=False,
        index=True,
    )
    document_id: Mapped[str] = mapped_column(String(64), ForeignKey("rag_documents.id"), nullable=False, index=True)
    source_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("source_registry.id"), nullable=True, index=True)
    legacy_chunk_id: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    page_raw: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    page_from: Mapped[int | None] = mapped_column(Integer, nullable=True)
    page_to: Mapped[int | None] = mapped_column(Integer, nullable=True)
    topic: Mapped[str] = mapped_column(String(64), default="general", nullable=False, index=True)
    tags: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    lang: Mapped[str] = mapped_column(String(8), default="FR", nullable=False, index=True)
    chunk_text: Mapped[str] = mapped_column(Text, nullable=False)
    text_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    clinical_grade: Mapped[str] = mapped_column(String(16), default="B", nullable=False, index=True)
    trust_tier: Mapped[str] = mapped_column(String(24), default="bronze", nullable=False)
    approved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class SourceApprovalEvent(Base):
    __tablename__ = "source_approval_events"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    source_id: Mapped[str] = mapped_column(String(64), ForeignKey("source_registry.id"), nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(16), nullable=False)
    actor_user_id: Mapped[str] = mapped_column(String(80), nullable=False)
    reason: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ChatSourceFeedback(Base):
    __tablename__ = "chat_source_feedback"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    source_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("source_registry.id"), nullable=True, index=True)
    source_domain: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    source_url: Mapped[str] = mapped_column(String(1024), nullable=False)
    proposal_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    appropriate: Mapped[bool] = mapped_column(Boolean, nullable=False)
    context_query: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class PatientContextProfile(Base):
    __tablename__ = "patient_context_profiles"

    user_id: Mapped[str] = mapped_column(String(80), ForeignKey("user_profiles.user_id"), primary_key=True)
    display_name: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    age_years: Mapped[int | None] = mapped_column(Integer, nullable=True)
    gender: Mapped[str] = mapped_column(String(24), default="", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    updated_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ChatConversation(Base):
    __tablename__ = "chat_conversations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(String(80), ForeignKey("user_profiles.user_id"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(160), default="New conversation", nullable=False)
    last_language: Mapped[str] = mapped_column(String(8), default="FR", nullable=False)
    started_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(String(80), ForeignKey("user_profiles.user_id"), nullable=False, index=True)
    conversation_id: Mapped[str | None] = mapped_column(
        String(64),
        ForeignKey("chat_conversations.id"),
        nullable=True,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    language: Mapped[str] = mapped_column(String(8), default="FR", nullable=False, index=True)
    content: Mapped[str] = mapped_column(Text, default="", nullable=False)
    normalized_text: Mapped[str] = mapped_column(String(512), default="", nullable=False, index=True)
    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
