from __future__ import annotations

import base64
import os
import time
from uuid import uuid4
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

import pymupdf
from dotenv import load_dotenv
from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.chunking import chunk_order, course_text, page_texts
from app.auth import get_current_user, hash_password, sign_token, verify_password
from app.db import (
    SessionLocal,
    get_db,
    init_db_and_seed,
    recalculate_mastery,
    serialize_chunk,
    serialize_course,
    serialize_document,
    serialize_flashcard,
    serialize_mastery_node,
    serialize_quiz,
    serialize_rag_session,
    serialize_recommendation,
    serialize_subject,
    serialize_user,
)
from app.gemini_service import (
    GeminiConfigError,
    answer_grounded_question,
    extract_text_from_image,
    extract_text_from_pdf_with_gemini,
    generate_course_summary,
    generate_flashcards,
    generate_quiz,
    get_ai_config_summary,
    is_gemini_configured,
    transcribe_audio_note,
)
from app.knowledge import apply_answers, course_nodes, find_node, recommend, sync_graph
from app.practice import practice_questions
from app.models import (
    Course,
    Document,
    DocumentChunk,
    Flashcard,
    MasteryEvolution,
    MasteryNode,
    Quiz,
    RagSession,
    Recommendation,
    Subject,
    User,
)
from app.qdrant_service import (
    chunk_text_by_pages,
    delete_course_vectors,
    delete_document_vectors,
    rank_chunks_hybrid,
    upsert_chunks_to_qdrant,
)

load_dotenv()

RAG_SIMILARITY_THRESHOLD = float(os.getenv("RAG_SIMILARITY_THRESHOLD", "0.38"))
MAX_UPLOAD_BYTES = 20 * 1024 * 1024

_pending_uploads: dict[str, dict[str, Any]] = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db_and_seed()
    yield


app = FastAPI(title="Memorix API", version="2.0.0", lifespan=lifespan)

raw_origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:3000,http://localhost:8081,http://localhost:19006",
)
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$",
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": str(exc.detail)},
    )


@app.exception_handler(GeminiConfigError)
async def gemini_config_exception_handler(_request: Request, exc: GeminiConfigError):
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": str(exc)},
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError):
    errors = exc.errors() or []
    message = "Données de requête invalides."
    if errors:
        first = errors[0]
        loc = [str(x) for x in first.get("loc", ()) if x != "body"]
        field = loc[-1] if loc else ""
        err_type = str(first.get("type", ""))
        if field == "password" and "too_short" in err_type:
            message = "Le mot de passe doit contenir au moins 8 caractères."
        elif field == "password" and "too_long" in err_type:
            message = "Le mot de passe est trop long (max 128 caractères)."
        elif field == "fullName":
            message = "Veuillez saisir votre nom complet."
        elif field == "email":
            message = "Veuillez saisir une adresse email valide."
        elif first.get("msg"):
            message = str(first["msg"])
    return JSONResponse(status_code=422, content={"error": message})


# ---------------- SCHEMAS ----------------
class RegisterBody(BaseModel):
    fullName: str = Field(min_length=1, max_length=255)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    studyLevel: str | None = "Licence"


class LoginBody(BaseModel):
    email: str
    password: str


class PreferencesBody(BaseModel):
    themePreference: str | None = None
    language: str | None = None
    reminders: dict[str, Any] | None = None
    fullName: str | None = None


class CreateSubjectBody(BaseModel):
    name: str
    colorHex: str | None = "#A78BFA"
    iconName: str | None = "book"


class UpdateSubjectBody(BaseModel):
    name: str | None = None
    colorHex: str | None = None


class CreateCourseBody(BaseModel):
    subjectId: str
    title: str
    chapterLabel: str | None = None


class RagAskBody(BaseModel):
    question: str
    courseId: str | None = None


class QuizGenerateBody(BaseModel):
    courseId: str
    weakNotions: list[str] = Field(default_factory=list)
    count: int = 5
    replayId: str | None = None


class QuizSubmitBody(BaseModel):
    answers: dict[str, int] = Field(default_factory=dict)


class FlashcardReviewBody(BaseModel):
    confidence: str


class UploadDocumentJsonBody(BaseModel):
    courseId: str
    docType: str = "PDF_NATIF"
    filename: str | None = None
    textNote: str | None = None
    fileBase64: str | None = None
    mimeType: str | None = None


class TranscribeAudioJsonBody(BaseModel):
    audioBase64: str
    mimeType: str | None = "audio/m4a"
    filename: str | None = "note_vocale.m4a"


# ---------------- BACKGROUND INGESTION ----------------
def _extract_pdf_pages_pymupdf(raw_bytes: bytes) -> list[str]:
    pages: list[str] = []
    with pymupdf.open(stream=raw_bytes, filetype="pdf") as pdf:
        for page in pdf:
            txt = (page.get_text("text") or "").strip()
            pages.append(txt)
    return pages


def _run_async_ingestion(
    user_id: str,
    subject_id: str,
    course_id: str,
    doc_id: str,
    raw: dict[str, Any],
    chapter_label: str,
) -> None:
    db = SessionLocal()
    try:
        doc = db.get(Document, doc_id)
        course = db.get(Course, course_id)
        if not doc or not course or doc.user_id != user_id or course.user_id != user_id or doc.course_id != course.id:
            return

        all_text = ""
        doc.indexing_status = "EN_COURS"
        doc.error_message = None
        db.commit()

        raw_bytes: bytes = raw["bytes"]
        mime_type: str = raw["mimeType"]
        doc_type: str = raw["docType"]
        pages: list[str] = []

        if doc_type == "PDF_NATIF":
            if (
                mime_type == "text/plain"
                or doc.filename.lower().endswith((".txt", ".md"))
            ):
                pages = [raw_bytes.decode("utf-8", errors="ignore")]
            else:
                try:
                    pages = _extract_pdf_pages_pymupdf(raw_bytes)
                except Exception:
                    pages = []
                if len("".join(pages).strip()) < 25:
                    pages = extract_text_from_pdf_with_gemini(raw_bytes)
            if len("".join(pages).strip()) < 15:
                raise RuntimeError(
                    "Impossible d'extraire du texte exploitable depuis ce document."
                )
        elif doc_type == "IMAGE_OCR":
            ocr = extract_text_from_image(raw_bytes, mime_type)
            if ocr["unreadable"] or len(ocr["text"]) < 10:
                raise RuntimeError(
                    ocr.get("reason")
                    or "La photo est floue ou trop sombre. Reprenez-la avec plus de lumière, bien à plat."
                )
            pages = [ocr["text"]]
        elif doc_type == "AUDIO_STT":
            transcript = transcribe_audio_note(raw_bytes, mime_type)
            if not transcript or len(transcript) < 10:
                raise RuntimeError(
                    "Audio trop faible ou inaudible. Enregistrez la note vocale dans un environnement plus calme."
                )
            pages = [transcript]

        doc.page_count = max(1, len(pages))
        steps = dict(doc.steps_completed_json or {})
        steps["textExtracted"] = True
        doc.steps_completed_json = steps
        db.commit()

        raw_chunks = chunk_text_by_pages(pages)
        if not raw_chunks:
            raise RuntimeError("Aucun passage exploitable détecté après découpage.")

        doc.chunk_count = len(raw_chunks)
        steps = dict(doc.steps_completed_json or {})
        steps["chunked"] = True
        doc.steps_completed_json = steps
        db.commit()

        # Replace previous chunks for retries
        db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == doc.id))
        delete_document_vectors(doc.id)

        ts = int(time.time() * 1000)
        chunk_records: list[DocumentChunk] = []
        serialized_for_qdrant: list[dict[str, Any]] = []
        for idx, c in enumerate(raw_chunks):
            cid = f"chunk-{doc.id}-{idx:08d}-{ts}"
            rec = DocumentChunk(
                id=cid,
                document_id=doc.id,
                course_id=course_id,
                user_id=user_id,
                doc_name=doc.filename,
                chapter_label=chapter_label,
                page_number=c["pageNumber"],
                text_content=c["textContent"],
                has_qdrant_vector=False,
            )
            chunk_records.append(rec)
            serialized_for_qdrant.append(serialize_chunk(rec))

        db.add_all(chunk_records)
        db.flush()

        if is_gemini_configured():
            try:
                indexed_ids = set(upsert_chunks_to_qdrant(serialized_for_qdrant))
                for rec in chunk_records:
                    if rec.id in indexed_ids:
                        rec.has_qdrant_vector = True
            except Exception as exc:
                print(f"[Ingest] Qdrant vector upsert skipped: {exc}")

        # Build the graph before reporting success to the mobile polling loop.
        steps = dict(doc.steps_completed_json or {})
        steps["indexed"] = True
        steps["vectorized"] = all(c.has_qdrant_vector for c in chunk_records)
        doc.steps_completed_json = steps
        sync_graph(db, course)
        db.commit()

        # Never hold a course row lock while waiting on a remote model.
        try:
            all_chunks = db.scalars(select(DocumentChunk).where(
                DocumentChunk.course_id == course_id, DocumentChunk.user_id == user_id
            )).all()
            all_text = course_text(all_chunks)
            source_ids = {c.document_id for c in all_chunks}
            if all_text and is_gemini_configured():
                summary = generate_course_summary(course.title, all_text)
                db.refresh(course, with_for_update=True)
                current_ids = set(db.scalars(select(DocumentChunk.document_id).where(
                    DocumentChunk.course_id == course_id
                )))
                if source_ids == current_ids:
                    course.summary_json = {
                        **summary, "sourceDocCount": len(source_ids),
                        "updatedAt": datetime.now(timezone.utc).isoformat(),
                    }
                    sync_graph(db, course)
                db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[Ingest] Optional summary unavailable: {type(exc).__name__}")

        try:
            nodes = course_nodes(db, course_id)
            existing = db.scalar(select(Flashcard.id).where(Flashcard.course_id == course_id))
            if nodes and not existing and all_text and is_gemini_configured():
                cards = generate_flashcards(course.title, all_text, [n.label for n in nodes][:60])
                for card in cards:
                    node = find_node(nodes, card.get("notionTag", ""))
                    if not node or not card.get("question") or not card.get("answer"):
                        continue
                    db.add(Flashcard(
                        id=f"fc-{uuid4().hex}", course_id=course_id, course_title=course.title,
                        notion_id=node.id, question=card["question"], answer=card["answer"],
                        source_label=(node.seen_in_json or [course.chapter_label])[0][:120],
                        confidence="a_revoir",
                    ))
                db.commit()
        except Exception as exc:
            db.rollback()
            print(f"[Ingest] Optional flashcards unavailable: {type(exc).__name__}")

        doc = db.get(Document, doc_id)
        if doc:
            doc.indexing_status = "INDEXE"
            db.commit()
        _pending_uploads.pop(doc_id, None)
    except Exception as exc:
        db.rollback()
        doc = db.get(Document, doc_id)
        if doc:
            doc.indexing_status = "ERREUR"
            doc.error_message = str(exc) or "Erreur lors de l'extraction du document."
            db.commit()
    finally:
        db.close()


# ---------------- HEALTH ----------------
@app.get("/health")
@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "memorix-fastapi",
        "ai": get_ai_config_summary(),
    }


# ---------------- AUTH ----------------
@app.post("/api/auth/register", status_code=201)
def register(body: RegisterBody, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    full_name = body.fullName.strip()
    if not full_name:
        raise HTTPException(status_code=400, detail="Veuillez saisir votre nom complet.")
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(
            status_code=400, detail="Veuillez saisir une adresse email valide."
        )
    if len(body.password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Le mot de passe doit contenir au moins 8 caractères.",
        )

    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        raise HTTPException(
            status_code=409,
            detail="Un compte existe déjà avec cet email.",
        )

    level = (
        body.studyLevel
        if body.studyLevel in ("Licence", "Master", "Alternance")
        else "Licence"
    )
    user_id = f"user-{int(time.time() * 1000)}"
    user = User(
        id=user_id,
        email=email,
        password_hash=hash_password(body.password),
        full_name=full_name,
        study_level=level,
        theme_preference="dark",
        language="fr",
        reminders_json={"enabled": True, "time": "19:00", "days": [0, 1, 2, 3, 4]},
        global_mastery=0,
    )
    try:
        db.add(user)
        # Flush parent user row before inserting dependent MasteryEvolution row
        db.flush()
        db.add(MasteryEvolution(user_id=user.id, label="Auj.", score=0, order_index=0))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if "email" in str(exc).lower() or "unique" in str(exc).lower():
            raise HTTPException(
                status_code=409,
                detail="Un compte existe déjà avec cet email.",
            ) from exc
        raise HTTPException(
            status_code=500,
            detail="Impossible de créer le compte suite à une erreur de base de données.",
        ) from exc

    db.refresh(user)
    token = sign_token(user.id)
    return {"token": token, "user": serialize_user(user, db)}


@app.post("/api/auth/login")
def login(body: LoginBody, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    if not email or not body.password:
        raise HTTPException(status_code=400, detail="Email et mot de passe requis.")
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Identifiants invalides.")
    return {"token": sign_token(user.id), "user": serialize_user(user, db)}


@app.get("/api/auth/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"user": serialize_user(user, db)}


@app.patch("/api/auth/preferences")
def update_preferences(
    body: PreferencesBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if body.themePreference in ("dark", "light", "auto"):
        user.theme_preference = body.themePreference
    if body.language in ("fr", "en"):
        user.language = body.language
    if body.reminders is not None:
        user.reminders_json = body.reminders
    if body.fullName and body.fullName.strip():
        user.full_name = body.fullName.strip()
    db.commit()
    db.refresh(user)
    return {"user": serialize_user(user, db)}


# ---------------- DASHBOARD & PROGRESSION ----------------
@app.get("/api/dashboard")
def get_dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subjects_orm = db.scalars(select(Subject).where(Subject.user_id == user.id)).all()
    subjects = [serialize_subject(s, db) for s in subjects_orm]
    subject_ids = [s.id for s in subjects_orm]
    course_ids = [c["id"] for s in subjects for c in s["courses"]]

    weak_nodes_orm = (
        db.scalars(
            select(MasteryNode).where(
                MasteryNode.subject_id.in_(subject_ids),
                MasteryNode.level != "maitrise",
            ).order_by(MasteryNode.mastery_percent, MasteryNode.label)
        ).all()
        if subject_ids
        else []
    )
    weak_notions = [serialize_mastery_node(n) for n in weak_nodes_orm]

    recs_orm = (
        db.scalars(
            select(Recommendation)
            .where(Recommendation.course_id.in_(course_ids))
            .order_by(Recommendation.created_at.desc())
        ).all()
        if course_ids
        else []
    )
    recommendations = [serialize_recommendation(r) for r in recs_orm]

    evo_orm = db.scalars(
        select(MasteryEvolution)
        .where(MasteryEvolution.user_id == user.id)
        .order_by(MasteryEvolution.order_index.asc())
    ).all()
    evolution = (
        [{"label": e.label, "score": e.score} for e in evo_orm]
        if evo_orm
        else [{"label": "Auj.", "score": user.global_mastery}]
    )

    all_courses = [c for s in subjects for c in s["courses"]]
    first_course = next((c for c in all_courses if weak_notions and c["id"] == weak_notions[0]["courseId"]),
                        next((c for c in all_courses if any(d["indexingStatus"] == "INDEXE" for d in c["documents"])), None))
    focus = [n["label"] for n in weak_notions if first_course and n["courseId"] == first_course["id"]][:2]
    next_revision = None
    if first_course:
        subtitle = (
            f"Quiz ciblé sur vos notions faibles ({', '.join(focus)})"
            if weak_notions
            else f"Révision active sur {first_course['chapterLabel']}"
        )
        next_revision = {
            "title": f"Aujourd'hui • {first_course['title']}",
            "subtitle": subtitle,
            "durationMinutes": 5,
            "courseId": first_course["id"],
        }

    return {
        "user": serialize_user(user, db),
        "subjects": subjects,
        "masteryEvolution": evolution,
        "weakNotions": weak_notions,
        "recommendations": recommendations,
        "nextRevision": next_revision,
    }


@app.get("/api/progression")
def get_progression(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    subjects_orm = db.scalars(select(Subject).where(Subject.user_id == user.id)).all()
    subject_ids = [s.id for s in subjects_orm]
    course_titles = dict(db.execute(select(Course.id, Course.title).where(Course.user_id == user.id)).all())
    course_ids = list(course_titles)

    evo_orm = db.scalars(
        select(MasteryEvolution)
        .where(MasteryEvolution.user_id == user.id)
        .order_by(MasteryEvolution.order_index.asc())
    ).all()
    evolution = (
        [{"label": e.label, "score": e.score} for e in evo_orm]
        if evo_orm
        else [{"label": "Auj.", "score": user.global_mastery}]
    )
    first_score = evolution[0]["score"] if evolution else user.global_mastery
    mastery_delta = user.global_mastery - first_score

    nodes_orm = (
        db.scalars(
            select(MasteryNode).where(MasteryNode.subject_id.in_(subject_ids)).order_by(MasteryNode.course_id, MasteryNode.tier, MasteryNode.label)
        ).all()
        if subject_ids
        else []
    )
    graph_nodes = [serialize_mastery_node(n) for n in nodes_orm]
    weak_notions = sorted((n for n in graph_nodes if n["level"] != "maitrise"), key=lambda n: n["masteryPercent"])

    recs_orm = (
        db.scalars(
            select(Recommendation)
            .where(Recommendation.course_id.in_(course_ids))
            .order_by(Recommendation.created_at.desc())
        ).all()
        if course_ids
        else []
    )
    recommendations = [serialize_recommendation(r) for r in recs_orm]

    return {
        "globalMastery": user.global_mastery,
        "masteryDelta": mastery_delta,
        "evolution": evolution,
        "subjects": [
            {
                "id": s.id,
                "name": s.name,
                "colorHex": s.color_hex,
                "masteryRate": s.mastery_rate,
            }
            for s in subjects_orm
        ],
        "weakNotions": weak_notions,
        "recommendations": recommendations,
        "graphNodes": graph_nodes,
        "courseTitles": course_titles,
    }


# ---------------- SUBJECTS & COURSES ----------------
@app.get("/api/subjects")
def list_subjects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subjects_orm = db.scalars(select(Subject).where(Subject.user_id == user.id)).all()
    return {"subjects": [serialize_subject(s, db) for s in subjects_orm]}


@app.post("/api/subjects", status_code=201)
def create_subject(
    body: CreateSubjectBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not body.name.strip():
        raise HTTPException(status_code=400, detail="Le nom de la matière est requis.")
    subj = Subject(
        id=f"subj-{int(time.time() * 1000)}",
        user_id=user.id,
        name=body.name.strip(),
        color_hex=body.colorHex or "#A78BFA",
        icon_name=body.iconName or "book",
        mastery_rate=50,
    )
    db.add(subj)
    db.commit()
    recalculate_mastery(db, user.id)
    return {"subject": serialize_subject(subj, db)}


@app.patch("/api/subjects/{subject_id}")
def update_subject(
    subject_id: str,
    body: UpdateSubjectBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subj = db.get(Subject, subject_id)
    if not subj or subj.user_id != user.id:
        raise HTTPException(status_code=404, detail="Matière introuvable.")
    if body.name and body.name.strip():
        subj.name = body.name.strip()
    if body.colorHex:
        subj.color_hex = body.colorHex
    db.commit()
    return {"subject": serialize_subject(subj, db)}


@app.delete("/api/subjects/{subject_id}")
def delete_subject(
    subject_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subj = db.get(Subject, subject_id)
    if not subj or subj.user_id != user.id:
        raise HTTPException(status_code=404, detail="Matière introuvable.")

    courses = db.scalars(
        select(Course).where(Course.subject_id == subj.id, Course.user_id == user.id)
    ).all()
    course_ids = [c.id for c in courses]
    for cid in course_ids:
        delete_course_vectors(cid)
        docs = db.scalars(select(Document).where(Document.course_id == cid)).all()
        for d in docs:
            _pending_uploads.pop(d.id, None)

    if course_ids:
        db.execute(
            delete(RagSession).where(
                RagSession.user_id == user.id,
                RagSession.course_id.in_(course_ids),
            )
        )

    db.delete(subj)
    db.commit()
    recalculate_mastery(db, user.id)
    return {"deleted": True, "subjectId": subject_id}


@app.post("/api/courses", status_code=201)
def create_course(
    body: CreateCourseBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subj = db.get(Subject, body.subjectId)
    if not subj or subj.user_id != user.id or not body.title.strip():
        raise HTTPException(
            status_code=400, detail="Matière valide et titre du cours requis."
        )
    existing_count = db.query(Course).filter(Course.subject_id == subj.id).count()
    course = Course(
        id=f"course-{int(time.time() * 1000)}",
        subject_id=subj.id,
        user_id=user.id,
        title=body.title.strip(),
        chapter_label=(body.chapterLabel or "").strip() or f"Chap. {existing_count + 1}",
        summary_json=None,
    )
    db.add(course)
    db.commit()
    return {"course": serialize_course(course, db)}


@app.delete("/api/courses/{course_id}")
def delete_course(
    course_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    course = db.get(Course, course_id)
    if not course or course.user_id != user.id:
        raise HTTPException(status_code=404, detail="Cours introuvable.")

    delete_course_vectors(course.id)
    docs = db.scalars(select(Document).where(Document.course_id == course.id)).all()
    for d in docs:
        _pending_uploads.pop(d.id, None)

    db.execute(
        delete(RagSession).where(
            RagSession.user_id == user.id,
            RagSession.course_id == course.id,
        )
    )
    db.delete(course)
    db.commit()
    recalculate_mastery(db, user.id)
    return {"deleted": True, "courseId": course_id}


@app.post("/api/courses/{course_id}/summarize")
def summarize_course(
    course_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    course = db.get(Course, course_id)
    if not course or course.user_id != user.id:
        raise HTTPException(status_code=404, detail="Cours introuvable.")

    chunks = db.scalars(
        select(DocumentChunk).where(
            DocumentChunk.course_id == course.id,
            DocumentChunk.user_id == user.id,
        )
    ).all()
    if not chunks:
        raise HTTPException(
            status_code=400,
            detail="Importez et indexez au moins un document avant de générer le résumé.",
        )

    try:
        text = course_text(chunks)
        summary = generate_course_summary(course.title, text)
        indexed_count = (
            db.query(Document)
            .filter(
                Document.course_id == course.id,
                Document.indexing_status == "INDEXE",
            )
            .count()
        )
        course.summary_json = {
            **summary,
            "sourceDocCount": indexed_count,
            "updatedAt": datetime.now(timezone.utc).isoformat(),
        }
        sync_graph(db, course)
        db.commit()
        return {"summary": course.summary_json}
    except GeminiConfigError:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=str(exc) or "Erreur lors de la synthèse IA.",
        )


# ---------------- MULTIMODAL DOCUMENT INGESTION ----------------
def _enqueue_document_ingestion(
    *,
    background_tasks: BackgroundTasks,
    db: Session,
    user: User,
    course: Course,
    resolved_type: str,
    resolved_name: str,
    raw_bytes: bytes,
    mime_type: str,
) -> dict[str, Any]:
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413, detail="Fichier trop volumineux (max 20 Mo)."
        )

    resolved_name = resolved_name[:255]
    doc_id = f"doc-{uuid4().hex}"
    doc = Document(
        id=doc_id,
        course_id=course.id,
        user_id=user.id,
        filename=resolved_name,
        doc_type=resolved_type,
        size_bytes=len(raw_bytes),
        page_count=1,
        chunk_count=0,
        indexing_status="EN_ATTENTE",
        steps_completed_json={
            "textExtracted": False,
            "chunked": False,
            "indexed": False,
        },
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    raw_payload = {
        "bytes": raw_bytes,
        "mimeType": mime_type,
        "docType": resolved_type,
    }
    _pending_uploads[doc_id] = raw_payload

    background_tasks.add_task(
        _run_async_ingestion,
        user.id,
        course.subject_id,
        course.id,
        doc_id,
        raw_payload,
        course.chapter_label,
    )

    return {"taskId": f"task-{doc_id}", "document": serialize_document(doc)}


def _decode_base64_payload(raw_b64: str) -> bytes:
    cleaned = raw_b64.strip()
    if "," in cleaned and cleaned.lower().startswith("data:"):
        cleaned = cleaned.split(",", 1)[1]
    if len(cleaned) > 4 * ((MAX_UPLOAD_BYTES + 2) // 3):
        raise HTTPException(status_code=413, detail="Fichier trop volumineux (max 20 Mo).")
    try:
        return base64.b64decode(cleaned, validate=True)
    except Exception as exc:
        raise HTTPException(
            status_code=400, detail="Contenu de fichier encodé invalide."
        ) from exc


@app.post("/api/documents/upload", status_code=202)
async def upload_document(
    background_tasks: BackgroundTasks,
    courseId: str = Form(...),
    docType: str = Form("PDF_NATIF"),
    textNote: str | None = Form(None),
    filename: str | None = Form(None),
    file: UploadFile | None = File(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    course = db.get(Course, courseId)
    if not course or course.user_id != user.id:
        raise HTTPException(status_code=404, detail="Cours de destination introuvable.")

    resolved_type = (
        docType if docType in ("IMAGE_OCR", "AUDIO_STT") else "PDF_NATIF"
    )

    raw_bytes = b""
    mime_type = "text/plain"
    resolved_name = os.path.basename((filename or "").strip()) or "document_cours.pdf"

    if file is not None:
        raw_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
        mime_type = file.content_type or "application/octet-stream"
        if file.filename:
            resolved_name = os.path.basename(file.filename)
    elif textNote and textNote.strip():
        raw_bytes = textNote.strip().encode("utf-8")
        mime_type = "text/plain"
        if not filename:
            resolved_name = f"note_{int(time.time() * 1000)}.txt"
    else:
        raise HTTPException(status_code=400, detail="Fichier ou note texte requis.")

    return _enqueue_document_ingestion(
        background_tasks=background_tasks,
        db=db,
        user=user,
        course=course,
        resolved_type=resolved_type,
        resolved_name=resolved_name,
        raw_bytes=raw_bytes,
        mime_type=mime_type,
    )


@app.post("/api/documents/upload-json", status_code=202)
def upload_document_json(
    body: UploadDocumentJsonBody,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    course = db.get(Course, body.courseId)
    if not course or course.user_id != user.id:
        raise HTTPException(status_code=404, detail="Cours de destination introuvable.")

    resolved_type = (
        body.docType if body.docType in ("IMAGE_OCR", "AUDIO_STT") else "PDF_NATIF"
    )
    resolved_name = (
        os.path.basename((body.filename or "").strip()) or "document_cours.pdf"
    )

    if body.fileBase64 and body.fileBase64.strip():
        raw_bytes = _decode_base64_payload(body.fileBase64)
        if not raw_bytes:
            raise HTTPException(status_code=400, detail="Le fichier envoyé est vide.")
        mime_type = (body.mimeType or "").strip() or (
            "image/jpeg"
            if resolved_type == "IMAGE_OCR"
            else "audio/m4a"
            if resolved_type == "AUDIO_STT"
            else "application/pdf"
        )
    elif body.textNote and body.textNote.strip():
        raw_bytes = body.textNote.strip().encode("utf-8")
        mime_type = "text/plain"
        if not body.filename or not body.filename.strip():
            resolved_name = f"note_{int(time.time() * 1000)}.txt"
    else:
        raise HTTPException(status_code=400, detail="Fichier ou note texte requis.")

    return _enqueue_document_ingestion(
        background_tasks=background_tasks,
        db=db,
        user=user,
        course=course,
        resolved_type=resolved_type,
        resolved_name=resolved_name,
        raw_bytes=raw_bytes,
        mime_type=mime_type,
    )


@app.get("/api/documents/{doc_id}/status")
def document_status(
    doc_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.get(Document, doc_id)
    if not doc or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document introuvable.")
    return {"document": serialize_document(doc)}


@app.post("/api/documents/{doc_id}/retry", status_code=202)
def retry_document(
    doc_id: str,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.get(Document, doc_id)
    if not doc or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document introuvable.")
    course = db.get(Course, doc.course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Cours introuvable.")
    raw = _pending_uploads.get(doc.id)
    if doc.indexing_status != "ERREUR" or not raw:
        raise HTTPException(
            status_code=400,
            detail="Le fichier brut n’est plus en mémoire. Veuillez le réimporter.",
        )

    doc.indexing_status = "EN_ATTENTE"
    doc.error_message = None
    db.commit()

    background_tasks.add_task(
        _run_async_ingestion,
        user.id,
        course.subject_id,
        course.id,
        doc.id,
        raw,
        course.chapter_label,
    )
    return {"document": serialize_document(doc)}


@app.get("/api/documents/{doc_id}/content")
def document_content(
    doc_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.get(Document, doc_id)
    if not doc or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document introuvable.")

    chunks = db.scalars(
        select(DocumentChunk)
        .where(
            DocumentChunk.document_id == doc.id,
            DocumentChunk.user_id == user.id,
        )
        .order_by(DocumentChunk.page_number.asc(), DocumentChunk.id.asc())
    ).all()

    pages = [{"pageNumber": c.page_number, "text": text} for c, text in page_texts(chunks)]
    full_text = "\n\n".join(
        f"--- Page {p['pageNumber']} ---\n{p['text']}" if len(pages) > 1 else p["text"]
        for p in pages
    )
    return {
        "document": serialize_document(doc),
        "pages": pages,
        "fullText": full_text,
    }


@app.delete("/api/documents/{doc_id}")
def delete_document(
    doc_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.get(Document, doc_id)
    if not doc or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document introuvable.")

    course_id = doc.course_id
    delete_document_vectors(doc.id)
    _pending_uploads.pop(doc.id, None)
    db.delete(doc)
    db.flush()

    course = db.get(Course, course_id)
    if course and doc.chunk_count:
        # The previous synthesis may quote passages that have just been removed.
        course.summary_json = None
        remaining_nodes = sync_graph(db, course, prune=True)
        db.execute(delete(Flashcard).where(
            Flashcard.course_id == course_id, Flashcard.notion_id.not_in([n.id for n in remaining_nodes])
        ))
        db.execute(delete(Recommendation).where(Recommendation.course_id == course_id))

    db.commit()
    return {"deleted": True, "documentId": doc_id}


# ---------------- AUDIO TRANSCRIPTION ----------------
@app.post("/api/audio/transcribe")
async def audio_transcribe(
    audio: UploadFile = File(...),
    _user: User = Depends(get_current_user),
):
    raw_bytes = await audio.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Fichier audio requis.")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Fichier audio trop volumineux.")
    try:
        text = transcribe_audio_note(raw_bytes, audio.content_type or "audio/m4a")
        return {"text": text}
    except GeminiConfigError:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=str(exc) or "Erreur de transcription audio.",
        )


@app.post("/api/audio/transcribe-json")
def audio_transcribe_json(
    body: TranscribeAudioJsonBody,
    _user: User = Depends(get_current_user),
):
    raw_bytes = _decode_base64_payload(body.audioBase64)
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Fichier audio requis.")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Fichier audio trop volumineux.")
    try:
        text = transcribe_audio_note(raw_bytes, body.mimeType or "audio/m4a")
        return {"text": text}
    except GeminiConfigError:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=str(exc) or "Erreur de transcription audio.",
        )


# ---------------- GROUNDED RAG & ANTI-HALLUCINATION ----------------
@app.post("/api/rag/ask")
def rag_ask(
    body: RagAskBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    question = body.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="La question ne peut pas être vide.")

    stmt = select(DocumentChunk).where(DocumentChunk.user_id == user.id)
    if body.courseId:
        if not db.scalar(select(Course.id).where(Course.id == body.courseId, Course.user_id == user.id)):
            raise HTTPException(status_code=404, detail="Cours introuvable.")
        stmt = stmt.where(DocumentChunk.course_id == body.courseId)
    scoped_orm = db.scalars(stmt).all()

    course_title = "Tous les cours"
    subject_name = "Bibliothèque"
    if body.courseId:
        course = db.get(Course, body.courseId)
        if course and course.user_id == user.id:
            course_title = course.title
            subj = db.get(Subject, course.subject_id)
            if subj:
                subject_name = subj.name

    if not scoped_orm:
        empty_session = RagSession(
            id=f"rag-{uuid4().hex}",
            user_id=user.id,
            course_id=body.courseId,
            course_title=course_title,
            subject_name=subject_name,
            question=question,
            answer="Pas d'information dans vos cours. Importez un document dans ce cours pour activer l'assistant sourcé.",
            out_of_scope=True,
            citations_json=[],
        )
        db.add(empty_session)
        db.commit()
        return {"session": serialize_rag_session(empty_session)}

    # Lazily sync any unindexed chunks (e.g. seeded chunks) into Qdrant
    missing_orm = [c for c in scoped_orm if not c.has_qdrant_vector]
    if missing_orm and is_gemini_configured():
        try:
            synced = set(upsert_chunks_to_qdrant([serialize_chunk(c) for c in missing_orm]))
            for c in missing_orm:
                if c.id in synced:
                    c.has_qdrant_vector = True
            db.commit()
        except Exception as exc:
            print(f"[RAG] Qdrant lazy sync warning: {type(exc).__name__}")

    scoped_dicts = [serialize_chunk(c) for c in scoped_orm]
    top_k = rank_chunks_hybrid(
        user_id=user.id,
        course_id=body.courseId,
        query=question,
        db_chunks=scoped_dicts,
        top_k=5,
        use_vectors=True,
    )
    score_max = top_k[0]["score"] if top_k else 0.0

    if score_max < RAG_SIMILARITY_THRESHOLD:
        guarded = RagSession(
            id=f"rag-{uuid4().hex}",
            user_id=user.id,
            course_id=body.courseId,
            course_title=course_title,
            subject_name=subject_name,
            question=question,
            answer="Pas d'information dans vos cours. Reformulez votre question ou importez un document.",
            out_of_scope=True,
            citations_json=[],
        )
        db.add(guarded)
        db.commit()
        return {"session": serialize_rag_session(guarded)}

    rag_result = None
    if is_gemini_configured():
        try:
            rag_result = answer_grounded_question(question, top_k)
        except Exception as exc:
            print(f"[RAG] Local retrieval fallback: {type(exc).__name__}")
    if rag_result is None:
        hits = [c for c in top_k if c["score"] >= RAG_SIMILARITY_THRESHOLD][:2]
        rag_result = {
            "answer": "Extraits correspondants (recherche locale)\n\n" + "\n\n".join(c["textContent"] for c in hits),
            "outOfScope": False,
            "citedChunkIds": [c["id"] for c in hits],
        }

    top_map = {c["id"]: c for c in top_k}
    ordered = sorted(scoped_orm, key=chunk_order)
    neighbors = {c.id: idx for idx, c in enumerate(ordered)}
    citations: list[dict[str, Any]] = []
    if not rag_result["outOfScope"]:
        for cid in rag_result["citedChunkIds"]:
            chunk = top_map.get(cid)
            if not chunk:
                continue
            doc = db.get(Document, chunk["documentId"])
            idx = neighbors[cid]
            before = ordered[idx - 1] if idx > 0 else None
            after = ordered[idx + 1] if idx + 1 < len(ordered) else None
            citations.append(
                {
                    "chunkId": chunk["id"],
                    "documentId": chunk["documentId"],
                    "courseId": chunk["courseId"],
                    "docName": chunk["docName"],
                    "chapterLabel": chunk["chapterLabel"],
                    "pageNumber": chunk["pageNumber"],
                    "totalPages": doc.page_count if doc else chunk["pageNumber"],
                    "excerpt": chunk["textContent"],
                    "contextBefore": before.text_content[-300:] if before and before.document_id == chunk["documentId"] else "",
                    "contextAfter": after.text_content[:300] if after and after.document_id == chunk["documentId"] else "",
                    "score": round(float(chunk["score"]), 2),
                }
            )

    session = RagSession(
        id=f"rag-{uuid4().hex}",
        user_id=user.id,
        course_id=body.courseId,
        course_title=course_title,
        subject_name=subject_name,
        question=question,
        answer=rag_result["answer"],
        out_of_scope=rag_result["outOfScope"],
        citations_json=citations,
    )
    db.add(session)
    db.commit()
    return {"session": serialize_rag_session(session)}


@app.get("/api/rag/history")
def rag_history(
    q: str = Query(""),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sessions = db.scalars(
        select(RagSession)
        .where(RagSession.user_id == user.id)
        .order_by(RagSession.created_at.desc())
    ).all()
    q_low = q.strip().lower()
    out = []
    for s in sessions:
        if q_low and not (
            q_low in s.question.lower()
            or q_low in s.answer.lower()
            or q_low in s.course_title.lower()
        ):
            continue
        out.append(serialize_rag_session(s))
    return {"sessions": out}


@app.delete("/api/rag/history/{session_id}")
def delete_rag_session(
    session_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = db.get(RagSession, session_id)
    if not session or session.user_id != user.id:
        raise HTTPException(status_code=404, detail="Session introuvable.")
    db.delete(session)
    db.commit()
    return {"deleted": True, "sessionId": session_id}


# ---------------- SEMANTIC SEARCH ----------------
@app.get("/api/search")
def semantic_search(
    q: str = Query(""),
    type: str = Query("all"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query_str = q.strip()
    if not query_str:
        return {"results": []}

    subjects_orm = db.scalars(select(Subject).where(Subject.user_id == user.id)).all()
    subject_ids = [s.id for s in subjects_orm]
    results: list[dict[str, Any]] = []

    if type in ("all", "courses"):
        chunks_orm = db.scalars(
            select(DocumentChunk).where(DocumentChunk.user_id == user.id)
        ).all()
        chunk_dicts = [serialize_chunk(c) for c in chunks_orm]
        ranked = [
            c
            for c in rank_chunks_hybrid(
                user_id=user.id,
                course_id=None,
                query=query_str,
                db_chunks=chunk_dicts,
                top_k=5,
                use_vectors=is_gemini_configured(),
            )
            if c["score"] >= 0.3
        ]
        for c in ranked:
            results.append(
                {
                    "id": f"res-c-{c['id']}",
                    "kind": "COURS",
                    "title": f"{c['chapterLabel']} • p.{c['pageNumber']}",
                    "subtitle": c["docName"],
                    "snippet": c["textContent"][:160],
                    "courseId": c["courseId"],
                    "score": c["score"],
                }
            )

    q_low = query_str.lower()

    if type in ("all", "questions"):
        sessions = db.scalars(
            select(RagSession)
            .where(RagSession.user_id == user.id)
            .order_by(RagSession.created_at.desc())
        ).all()
        matched_q = [
            s
            for s in sessions
            if q_low in s.question.lower() or q_low in s.answer.lower()
        ][:4]
        for s in matched_q:
            results.append(
                {
                    "id": f"res-q-{s.id}",
                    "kind": "QUESTION",
                    "title": f"{s.course_title} • Question",
                    "subtitle": s.question,
                    "snippet": s.answer[:140],
                    "courseId": s.course_id,
                    "score": 0.78,
                }
            )

    if type in ("all", "notions") and subject_ids:
        nodes = db.scalars(
            select(MasteryNode).where(MasteryNode.subject_id.in_(subject_ids)).order_by(MasteryNode.course_id, MasteryNode.tier, MasteryNode.label)
        ).all()
        matched_n = [
            n
            for n in nodes
            if q_low in n.full_title.lower()
            or q_low in n.definition.lower()
            or q_low in n.label.lower()
        ][:4]
        for n in matched_n:
            results.append(
                {
                    "id": f"res-n-{n.id}",
                    "kind": "NOTION",
                    "title": n.full_title,
                    "subtitle": f"{n.mastery_percent}% maîtrise",
                    "snippet": n.definition,
                    "courseId": n.course_id,
                    "notionId": n.id,
                    "score": 0.82,
                }
            )

    results.sort(key=lambda item: item["score"], reverse=True)
    return {"results": results}


# ---------------- QUIZ GENERATION & SUBMISSION ----------------
def validate_quiz_nodes(questions: list[dict], nodes: list[MasteryNode]) -> None:
    # Keep history readable without recreating concepts after source deletion.
    ids = {n.id for n in nodes}
    if any(q.get("nodeId") and q["nodeId"] not in ids for q in questions):
        raise HTTPException(status_code=409, detail="Une notion a été supprimée. Générez un nouveau quiz.")


@app.post("/api/quiz/generate", status_code=201)
def quiz_generate(
    body: QuizGenerateBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    course = db.get(Course, body.courseId)
    if not course or course.user_id != user.id:
        raise HTTPException(
            status_code=404, detail="Cours introuvable pour générer le quiz."
        )
    subj = db.get(Subject, course.subject_id)
    chunks_orm = db.scalars(
        select(DocumentChunk).where(
            DocumentChunk.course_id == course.id,
            DocumentChunk.user_id == user.id,
        )
    ).all()
    if not chunks_orm:
        raise HTTPException(
            status_code=400,
            detail="Ce cours ne contient aucun passage indexé pour générer un quiz.",
        )

    q_count = min(10, max(3, int(body.count or 5)))
    questions = []
    if body.replayId:
        original = db.get(Quiz, body.replayId)
        if not original or original.user_id != user.id or original.course_id != course.id:
            raise HTTPException(status_code=404, detail="Quiz introuvable.")
        if not original.questions_json:
            raise HTTPException(status_code=422, detail="Ce quiz est vide.")
        questions = original.questions_json
    elif body.weakNotions:
        # Direct selection must always test this exact concept.
        questions = practice_questions(db, course, body.weakNotions, q_count)
        if not questions:
            raise HTTPException(status_code=422, detail="Aucune notion correspondante dans ce cours.")
    if not questions and is_gemini_configured():
        try:
            terms = [n.label for n in course_nodes(db, course.id)][:60]
            questions = generate_quiz(
                course.title, [serialize_chunk(c) for c in sorted(chunks_orm, key=chunk_order)],
                terms, q_count,
            )
        except Exception as exc:
            print(f"[Quiz] Using course practice ({type(exc).__name__})")
    if not questions:
        questions = practice_questions(db, course, body.weakNotions, q_count)
    if not questions:
        raise HTTPException(status_code=422, detail="Aucune question disponible pour cette sélection.")

    nodes = course_nodes(db, course.id)
    validate_quiz_nodes(questions, nodes)
    uid = uuid4().hex
    bound_questions = []
    for idx, q in enumerate(questions):
        node = find_node(nodes, q["notionTag"])
        bound_questions.append({**q, "id": f"q-{uid}-{idx}", "nodeId": node.id if node else None})
    quiz = Quiz(
        id=f"quiz-{uid}", user_id=user.id, course_id=course.id, course_title=course.title,
        subject_id=course.subject_id, subject_name=subj.name if subj else "Cours",
        questions_json=bound_questions,
    )
    db.add(quiz)
    db.commit()
    return {"quiz": serialize_quiz(quiz)}


@app.post("/api/quiz/{quiz_id}/submit")
def quiz_submit(
    quiz_id: str,
    body: QuizSubmitBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    quiz = db.scalar(select(Quiz).where(Quiz.id == quiz_id, Quiz.user_id == user.id).with_for_update())
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")

    if quiz.score_obtained is not None:
        return {"quiz": serialize_quiz(quiz)}
    db.refresh(user, with_for_update=True)
    course = db.get(Course, quiz.course_id, with_for_update=True)
    validate_quiz_nodes(quiz.questions_json, course_nodes(db, course.id))
    correct_count = 0
    corrections: list[dict[str, Any]] = []

    for q in quiz.questions_json or []:
        qid = str(q["id"])
        selected_index = body.answers.get(qid, -1)
        is_correct = selected_index == q["correctIndex"]
        if is_correct:
            correct_count += 1
        corrections.append(
            {
                "questionId": qid,
                "prompt": q["prompt"],
                "selectedIndex": selected_index,
                "correctIndex": q["correctIndex"],
                "isCorrect": is_correct,
                "explanation": q["explanation"],
                "sourceLabel": q["sourceLabel"],
                "notionTag": q["notionTag"],
            }
        )

    total_q = max(1, len(quiz.questions_json or []))
    score_percent = round((correct_count / total_q) * 100)
    quiz.score_obtained = correct_count
    missed = apply_answers(db, course, corrections)
    quiz.weak_notions_json = sorted({c["notionTag"] for c in corrections if not c["isCorrect"]})
    quiz.corrections_json = corrections

    subject = db.get(Subject, quiz.subject_id)
    if subject and subject.user_id == user.id:
        subject.mastery_rate = round(subject.mastery_rate * 0.65 + score_percent * 0.35)

    quiz.recommendations_json = recommend(missed)
    db.flush()
    db.execute(delete(Recommendation).where(Recommendation.course_id == course.id))
    for r in reversed(recommend([n for n in course_nodes(db, course.id) if n.level != "maitrise"])):
        db.add(Recommendation(
            id=r["id"], course_id=course.id, priority=r["priority"], notion_name=r["notionName"],
            source_label=r["sourceLabel"], reason=r["reason"],
        ))
    recalculate_mastery(db, user.id, record_quiz=True)
    return {"quiz": serialize_quiz(quiz)}


@app.get("/api/quizzes")
def list_quizzes(
    courseId: str = Query(""),
    onlyCompleted: bool = Query(False),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Quiz)
        .where(Quiz.user_id == user.id)
        .order_by(Quiz.taken_at.desc())
    )
    if courseId:
        stmt = stmt.where(Quiz.course_id == courseId)
    if onlyCompleted:
        stmt = stmt.where(Quiz.score_obtained.is_not(None))
    quizzes = db.scalars(stmt).all()
    return {"quizzes": [serialize_quiz(q) for q in quizzes]}


@app.get("/api/quizzes/{quiz_id}")
def get_quiz_detail(
    quiz_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    quiz = db.get(Quiz, quiz_id)
    if not quiz or quiz.user_id != user.id:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    return {"quiz": serialize_quiz(quiz)}


@app.delete("/api/quizzes/{quiz_id}")
def delete_quiz(
    quiz_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    quiz = db.get(Quiz, quiz_id)
    if not quiz or quiz.user_id != user.id:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    db.delete(quiz)
    db.commit()
    return {"deleted": True, "quizId": quiz_id}


# ---------------- FLASHCARDS ----------------
@app.get("/api/flashcards")
def list_flashcards(
    courseId: str = Query(""),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_course_ids = [
        c.id
        for c in db.scalars(select(Course).where(Course.user_id == user.id)).all()
    ]
    if not user_course_ids:
        return {"flashcards": []}
    stmt = select(Flashcard).where(Flashcard.course_id.in_(user_course_ids))
    if courseId:
        stmt = stmt.where(Flashcard.course_id == courseId)
    cards = db.scalars(stmt).all()
    return {"flashcards": [serialize_flashcard(c) for c in cards]}


@app.post("/api/flashcards/{card_id}/review")
def review_flashcard(
    card_id: str,
    body: FlashcardReviewBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = db.get(Flashcard, card_id)
    if not card:
        raise HTTPException(status_code=404, detail="Fiche introuvable.")
    course = db.get(Course, card.course_id)
    if not course or course.user_id != user.id:
        raise HTTPException(status_code=404, detail="Fiche introuvable.")
    if body.confidence not in ("a_revoir", "moyen", "acquis"):
        raise HTTPException(status_code=400, detail="Niveau de confiance invalide.")
    card.confidence = body.confidence
    card.last_reviewed_at = datetime.now(timezone.utc)
    db.commit()
    return {"flashcard": serialize_flashcard(card)}
