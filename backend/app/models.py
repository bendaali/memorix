from __future__ import annotations

import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, Enum, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class TypeDocument(str, enum.Enum):
    PDF_NATIF = "PDF_NATIF"
    IMAGE_OCR = "IMAGE_OCR"
    AUDIO_STT = "AUDIO_STT"


class StatutIndexation(str, enum.Enum):
    EN_ATTENTE = "EN_ATTENTE"
    EN_COURS = "EN_COURS"
    INDEXE = "INDEXE"
    ERREUR = "ERREUR"


class Utilisateur(Base):
    __tablename__ = "utilisateurs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    mot_de_passe_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    nom_complet: Mapped[str] = mapped_column(String(255), nullable=False)
    niveau_etudes: Mapped[str] = mapped_column(String(50), default="Licence")
    maitrise_globale: Mapped[float] = mapped_column(Float, default=0.0)

    matieres: Mapped[list[Matiere]] = relationship(back_populates="utilisateur", cascade="all, delete-orphan")


class Matiere(Base):
    __tablename__ = "matieres"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False)
    nom: Mapped[str] = mapped_column(String(120), nullable=False)
    couleur_hex: Mapped[str] = mapped_column(String(16), default="#38BDF8")
    taux_maitrise: Mapped[float] = mapped_column(Float, default=0.0)

    utilisateur: Mapped[Utilisateur] = relationship(back_populates="matieres")
    cours: Mapped[list[Cours]] = relationship(back_populates="matiere", cascade="all, delete-orphan")


class Cours(Base):
    __tablename__ = "cours"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    matiere_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("matieres.id", ondelete="CASCADE"), nullable=False)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    resume_synthese: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    date_creation: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    matiere: Mapped[Matiere] = relationship(back_populates="cours")
    documents: Mapped[list[Document]] = relationship(back_populates="cours", cascade="all, delete-orphan")


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    cours_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cours.id", ondelete="CASCADE"), nullable=False)
    nom_fichier: Mapped[str] = mapped_column(String(255), nullable=False)
    type: Mapped[TypeDocument] = mapped_column(Enum(TypeDocument), nullable=False)
    url_stockage: Mapped[str] = mapped_column(String(500), nullable=False)
    taille_octets: Mapped[int] = mapped_column(Integer, default=0)
    statut_indexation: Mapped[StatutIndexation] = mapped_column(
        Enum(StatutIndexation), default=StatutIndexation.EN_ATTENTE
    )

    cours: Mapped[Cours] = relationship(back_populates="documents")


class SessionRAG(Base):
    __tablename__ = "sessions_rag"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False)
    cours_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("cours.id", ondelete="SET NULL"), nullable=True)
    question_posee: Mapped[str] = mapped_column(Text, nullable=False)
    reponse_generee: Mapped[str] = mapped_column(Text, nullable=False)
    citations_json: Mapped[list] = mapped_column(JSON, default=list)
    horodatage: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Quiz(Base):
    __tablename__ = "quizzes"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False)
    cours_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cours.id", ondelete="CASCADE"), nullable=False)
    date_passage: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    score_obtenu: Mapped[float | None] = mapped_column(Float, nullable=True)
    notions_faibles: Mapped[list] = mapped_column(JSON, default=list)

    questions: Mapped[list[QuestionQCM]] = relationship(back_populates="quiz", cascade="all, delete-orphan")


class QuestionQCM(Base):
    __tablename__ = "questions_qcm"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    quiz_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False)
    enonce: Mapped[str] = mapped_column(Text, nullable=False)
    choix_options: Mapped[list] = mapped_column(JSON, nullable=False)
    index_bonne_reponse: Mapped[int] = mapped_column(Integer, nullable=False)
    explication_detaillee: Mapped[str] = mapped_column(Text, nullable=False)
    page_source: Mapped[int] = mapped_column(Integer, default=1)

    quiz: Mapped[Quiz] = relationship(back_populates="questions")
