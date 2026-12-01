from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "utilisateurs"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    study_level: Mapped[str] = mapped_column(String(32), default="Licence", nullable=False)
    theme_preference: Mapped[str] = mapped_column(String(16), default="dark", nullable=False)
    language: Mapped[str] = mapped_column(String(8), default="fr", nullable=False)
    reminders_json: Mapped[dict] = mapped_column(
        JSON,
        default=lambda: {"enabled": True, "time": "19:00", "days": [0, 1, 2, 3, 4]},
        nullable=False,
    )
    global_mastery: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    subjects: Mapped[list[Subject]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    mastery_evolution: Mapped[list[MasteryEvolution]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    quizzes: Mapped[list[Quiz]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    rag_sessions: Mapped[list[RagSession]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )


class Subject(Base):
    __tablename__ = "matieres"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    color_hex: Mapped[str] = mapped_column(String(16), default="#A78BFA", nullable=False)
    icon_name: Mapped[str] = mapped_column(String(32), default="book", nullable=False)
    mastery_rate: Mapped[int] = mapped_column(Integer, default=50, nullable=False)

    user: Mapped[User] = relationship(back_populates="subjects")
    courses: Mapped[list[Course]] = relationship(
        back_populates="subject",
        cascade="all, delete-orphan",
    )
    mastery_nodes: Mapped[list[MasteryNode]] = relationship(
        back_populates="subject",
        cascade="all, delete-orphan",
    )


class Course(Base):
    __tablename__ = "cours"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    subject_id: Mapped[str] = mapped_column(
        ForeignKey("matieres.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    chapter_label: Mapped[str] = mapped_column(String(80), default="Chap. 1", nullable=False)
    summary_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    subject: Mapped[Subject] = relationship(back_populates="courses")
    documents: Mapped[list[Document]] = relationship(
        back_populates="course",
        cascade="all, delete-orphan",
    )
    chunks: Mapped[list[DocumentChunk]] = relationship(
        back_populates="course",
        cascade="all, delete-orphan",
    )
    quizzes: Mapped[list[Quiz]] = relationship(
        back_populates="course",
        cascade="all, delete-orphan",
    )
    flashcards: Mapped[list[Flashcard]] = relationship(
        back_populates="course",
        cascade="all, delete-orphan",
    )
    recommendations: Mapped[list[Recommendation]] = relationship(
        back_populates="course",
        cascade="all, delete-orphan",
    )
    mastery_nodes: Mapped[list[MasteryNode]] = relationship(
        back_populates="course",
        cascade="all, delete-orphan",
    )


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    course_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    doc_type: Mapped[str] = mapped_column(String(32), default="PDF_NATIF", nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    page_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    indexing_status: Mapped[str] = mapped_column(String(32), default="EN_ATTENTE", nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    steps_completed_json: Mapped[dict] = mapped_column(
        JSON,
        default=lambda: {"textExtracted": False, "chunked": False, "indexed": False},
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    course: Mapped[Course] = relationship(back_populates="documents")
    chunks: Mapped[list[DocumentChunk]] = relationship(
        back_populates="document",
        cascade="all, delete-orphan",
    )


class DocumentChunk(Base):
    __tablename__ = "document_chunks"

    id: Mapped[str] = mapped_column(String(120), primary_key=True)
    document_id: Mapped[str] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    course_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    doc_name: Mapped[str] = mapped_column(String(255), nullable=False)
    chapter_label: Mapped[str] = mapped_column(String(80), nullable=False)
    page_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    text_content: Mapped[str] = mapped_column(Text, nullable=False)
    has_qdrant_vector: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    document: Mapped[Document] = relationship(back_populates="chunks")
    course: Mapped[Course] = relationship(back_populates="chunks")


class RagSession(Base):
    __tablename__ = "sessions_rag"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    course_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    course_title: Mapped[str] = mapped_column(String(255), nullable=False)
    subject_name: Mapped[str] = mapped_column(String(120), nullable=False)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    answer: Mapped[str] = mapped_column(Text, nullable=False)
    out_of_scope: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    citations_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="rag_sessions")


class Quiz(Base):
    __tablename__ = "quizzes"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    course_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    course_title: Mapped[str] = mapped_column(String(255), nullable=False)
    subject_id: Mapped[str] = mapped_column(String(80), nullable=False)
    subject_name: Mapped[str] = mapped_column(String(120), nullable=False)
    questions_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    score_obtained: Mapped[int | None] = mapped_column(Integer, nullable=True)
    weak_notions_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    corrections_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    recommendations_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    taken_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="quizzes")
    course: Mapped[Course] = relationship(back_populates="quizzes")


class MasteryNode(Base):
    __tablename__ = "mastery_nodes"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    subject_id: Mapped[str] = mapped_column(
        ForeignKey("matieres.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    course_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="CASCADE"),
        nullable=False,
    )
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    full_title: Mapped[str] = mapped_column(String(160), nullable=False)
    mastery_percent: Mapped[int] = mapped_column(Integer, default=50, nullable=False)
    level: Mapped[str] = mapped_column(String(24), default="moyen", nullable=False)
    description: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    definition: Mapped[str] = mapped_column(Text, default="", nullable=False)
    seen_in_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    parent_ids_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    tier: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    subject: Mapped[Subject] = relationship(back_populates="mastery_nodes")
    course: Mapped[Course] = relationship(back_populates="mastery_nodes")


class Flashcard(Base):
    __tablename__ = "flashcards"

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    course_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    course_title: Mapped[str] = mapped_column(String(255), nullable=False)
    notion_id: Mapped[str] = mapped_column(String(80), nullable=False)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    answer: Mapped[str] = mapped_column(Text, nullable=False)
    source_label: Mapped[str] = mapped_column(String(120), nullable=False)
    confidence: Mapped[str] = mapped_column(String(24), default="a_revoir", nullable=False)
    last_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    course: Mapped[Course] = relationship(back_populates="flashcards")


class Recommendation(Base):
    __tablename__ = "recommendations"

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    course_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    priority: Mapped[str] = mapped_column(String(32), default="À consolider", nullable=False)
    notion_name: Mapped[str] = mapped_column(String(160), nullable=False)
    source_label: Mapped[str] = mapped_column(String(120), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    course: Mapped[Course] = relationship(back_populates="recommendations")


class MasteryEvolution(Base):
    __tablename__ = "mastery_evolution"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    label: Mapped[str] = mapped_column(String(32), nullable=False)
    score: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    order_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    user: Mapped[User] = relationship(back_populates="mastery_evolution")
