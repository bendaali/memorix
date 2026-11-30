from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies import CurrentUser, get_current_admin_user
from app.rag.pipeline import run_ingestion_sync, summarize_corpus
from app.schemas.common import ApiResponse
from app.services import repository

router = APIRouter(prefix="/admin/rag", tags=["admin-rag"])


class RagIngestionRequestIn(BaseModel):
    source_path: str | None = None
    include_legacy_json: bool = True
    include_pdfs: bool = True
    trust_tier: str = Field(default="bronze", pattern="^(bronze|silver|gold)$")
    approved: bool = False
    clinical_grade_default: str = Field(default="B", pattern="^(A|B|C)$")


class SourceDecisionIn(BaseModel):
    reason: str = ""


@router.post("/ingestions", response_model=ApiResponse)
def create_ingestion(
    payload: RagIngestionRequestIn,
    admin: CurrentUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    run = run_ingestion_sync(db, payload=payload.model_dump())
    return ApiResponse(message="RAG ingestion run completed", data={"run": run, "requested_by": admin.user_id})


@router.get("/ingestions", response_model=ApiResponse)
def list_ingestions(
    limit: int = Query(default=100, ge=1, le=500),
    _admin: CurrentUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    runs = repository.list_rag_ingestion_runs(db, limit=limit)
    return ApiResponse(data={"items": [repository.serialize_rag_ingestion_run(run) for run in runs], "count": len(runs)})


@router.get("/ingestions/{run_id}", response_model=ApiResponse)
def get_ingestion(run_id: str, _admin: CurrentUser = Depends(get_current_admin_user), db: Session = Depends(get_db)) -> ApiResponse:
    run = repository.get_rag_ingestion_run(db, run_id)
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ingestion run not found")
    return ApiResponse(data={"run": repository.serialize_rag_ingestion_run(run)})


@router.get("/documents", response_model=ApiResponse)
def list_documents(
    run_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    _admin: CurrentUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    docs = repository.list_rag_documents(db, run_id=run_id, limit=limit)
    return ApiResponse(data={"items": [repository.serialize_rag_document(item) for item in docs], "count": len(docs)})


@router.get("/chunks", response_model=ApiResponse)
def list_chunks(
    run_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    _admin: CurrentUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    rows = repository.list_rag_chunks(db, run_id=run_id, limit=limit)
    return ApiResponse(data={"items": [repository.serialize_rag_chunk(item) for item in rows], "count": len(rows)})


@router.get("/sources", response_model=ApiResponse)
def list_sources(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=200, ge=1, le=500),
    _admin: CurrentUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    if status_filter not in {None, "pending", "approved", "rejected"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid status filter")
    rows = repository.list_source_registry(db, status=status_filter, limit=limit)
    return ApiResponse(data={"items": [repository.serialize_source_registry(row) for row in rows], "count": len(rows)})


@router.post("/sources/{source_id}/approve", response_model=ApiResponse)
def approve_source(
    source_id: str,
    payload: SourceDecisionIn,
    admin: CurrentUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    source = repository.get_source_registry(db, source_id)
    if not source:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source not found")
    updated = repository.update_source_registry_status(
        db,
        source=source,
        status="approved",
        actor_user_id=admin.user_id,
        reason=payload.reason,
    )
    return ApiResponse(message="Source approved", data={"source": repository.serialize_source_registry(updated)})


@router.post("/sources/{source_id}/reject", response_model=ApiResponse)
def reject_source(
    source_id: str,
    payload: SourceDecisionIn,
    admin: CurrentUser = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
) -> ApiResponse:
    source = repository.get_source_registry(db, source_id)
    if not source:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source not found")
    updated = repository.update_source_registry_status(
        db,
        source=source,
        status="rejected",
        actor_user_id=admin.user_id,
        reason=payload.reason,
    )
    return ApiResponse(message="Source rejected", data={"source": repository.serialize_source_registry(updated)})


@router.get("/corpus/summary", response_model=ApiResponse)
def corpus_summary(
    source_path: str | None = None,
    _admin: CurrentUser = Depends(get_current_admin_user),
) -> ApiResponse:
    return ApiResponse(data={"summary": summarize_corpus(source_path or "")})
