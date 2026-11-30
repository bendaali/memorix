from __future__ import annotations

from pydantic import BaseModel, Field


class RagIngestionRequest(BaseModel):
    source_path: str | None = None
    include_legacy_json: bool = True
    include_pdfs: bool = True
    trust_tier: str = Field(default="bronze", pattern="^(bronze|silver|gold)$")
    approved: bool = False
    clinical_grade_default: str = Field(default="B", pattern="^(A|B|C)$")


class RagIngestionStatus(BaseModel):
    id: str
    status: str
    started_at_utc: str
    finished_at_utc: str | None = None
    stats: dict = Field(default_factory=dict)
    error_message: str | None = None


class RagDocumentRecord(BaseModel):
    id: str
    ingestion_run_id: str
    source_id: str | None = None
    title: str
    source_path: str
    locale: str
    approved: bool


class RagChunkRecord(BaseModel):
    id: str
    document_id: str
    source_id: str | None = None
    topic: str
    lang: str
    clinical_grade: str
    approved: bool


class SourceRegistryRecord(BaseModel):
    id: str
    source_name: str
    source_domain: str
    source_url: str
    status: str
    trust_tier: str


class SourceApprovalEvent(BaseModel):
    source_id: str
    action: str
    actor_user_id: str
    reason: str = ""


class ChatSourceProposal(BaseModel):
    proposal_id: str
    source_id: str | None = None
    source_name: str
    source_domain: str
    source_url: str
    status: str
    requires_admin_approval: bool = True


class ChatSourceFeedback(BaseModel):
    proposal_id: str
    source_id: str | None = None
    source_domain: str
    source_url: str
    appropriate: bool
    context_query: str = ""
