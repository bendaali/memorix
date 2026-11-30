from sqlalchemy import inspect, text

from app.db.base import Base
from app.db.models import (  # noqa: F401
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
from app.db.session import engine


def _ensure_runtime_chat_columns() -> None:
    inspector = inspect(engine)
    if not inspector.has_table("chat_messages"):
        return

    columns = {column["name"] for column in inspector.get_columns("chat_messages")}
    if "conversation_id" in columns:
        return

    dialect = engine.dialect.name
    statement = "ALTER TABLE chat_messages ADD COLUMN conversation_id VARCHAR(64)"
    if dialect == "postgresql":
        statement += " NULL"
    with engine.begin() as connection:
        connection.execute(text(statement))


def init_database() -> None:
    Base.metadata.create_all(bind=engine)
    _ensure_runtime_chat_columns()
