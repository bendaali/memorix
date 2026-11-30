from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.gemini_qdrant import answer_with_guardrail, search_course_chunks, upsert_course_chunks
from app.models import Base, Document, StatutIndexation, TypeDocument

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://memorix:memorix_local_password@localhost:5432/memorix",
)
engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(title="Memorix API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


class RagAskRequest(BaseModel):
    user_id: str
    course_id: str | None = None
    question: str


@app.get("/health")
def health():
    return {"status": "ok", "service": "memorix-fastapi"}


def _process_document_task(doc_id: str, user_id: str, course_id: str, filename: str, raw_bytes: bytes):
    db = SessionLocal()
    try:
        doc = db.get(Document, doc_id)
        if not doc:
            return
        doc.statut_indexation = StatutIndexation.EN_COURS
        db.commit()

        text = raw_bytes.decode("utf-8", errors="ignore")
        chunks = [{"page_number": 1, "text": text[:1000]}] if text.strip() else []
        if not chunks:
            doc.statut_indexation = StatutIndexation.ERREUR
            db.commit()
            return

        upsert_course_chunks(user_id, course_id, doc_id, filename, chunks)
        doc.statut_indexation = StatutIndexation.INDEXE
        db.commit()
    except Exception:
        doc = db.get(Document, doc_id)
        if doc:
            doc.statut_indexation = StatutIndexation.ERREUR
            db.commit()
    finally:
        db.close()


@app.post("/documents/upload", status_code=202)
async def upload_document(
    background_tasks: BackgroundTasks,
    user_id: str = Form(...),
    course_id: str = Form(...),
    doc_type: TypeDocument = Form(TypeDocument.PDF_NATIF),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    raw_bytes = await file.read()
    doc = Document(
        cours_id=course_id,
        nom_fichier=file.filename or "cours.pdf",
        type=doc_type,
        url_stockage=f"local://uploads/{file.filename}",
        taille_octets=len(raw_bytes),
        statut_indexation=StatutIndexation.EN_ATTENTE,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    background_tasks.add_task(
        _process_document_task,
        str(doc.id),
        user_id,
        course_id,
        doc.nom_fichier,
        raw_bytes,
    )
    return {"task_id": str(doc.id), "doc_id": str(doc.id), "statut": doc.statut_indexation}


@app.post("/api/rag/ask")
def ask_rag(body: RagAskRequest):
    if not body.question.strip():
        raise HTTPException(status_code=400, detail="Question requise.")
    hits = search_course_chunks(body.user_id, body.course_id, body.question, top_k=5)
    return answer_with_guardrail(body.question, hits)
