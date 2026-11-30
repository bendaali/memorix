"""Add RAG ingestion and source governance tables.

Revision ID: 20260222_03
Revises: 20260220_02
Create Date: 2026-02-22
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20260222_03"
down_revision: str | None = "20260220_02"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "rag_ingestion_runs",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("started_at_utc", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at_utc", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("request_payload", sa.JSON(), nullable=False),
        sa.Column("stats", sa.JSON(), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
    )
    op.create_index("ix_rag_ingestion_runs_started_at_utc", "rag_ingestion_runs", ["started_at_utc"])
    op.create_index("ix_rag_ingestion_runs_status", "rag_ingestion_runs", ["status"])

    op.create_table(
        "source_registry",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("source_name", sa.String(length=255), nullable=False),
        sa.Column("source_domain", sa.String(length=255), nullable=False),
        sa.Column("source_url", sa.String(length=1024), nullable=False),
        sa.Column("source_kind", sa.String(length=24), nullable=False),
        sa.Column("source_raw", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("trust_tier", sa.String(length=24), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("created_at_utc", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at_utc", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("source_domain", "source_url", "source_kind", name="uq_source_registry_domain_url_kind"),
    )
    op.create_index("ix_source_registry_source_domain", "source_registry", ["source_domain"])
    op.create_index("ix_source_registry_status", "source_registry", ["status"])

    op.create_table(
        "rag_documents",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("ingestion_run_id", sa.String(length=64), sa.ForeignKey("rag_ingestion_runs.id"), nullable=False),
        sa.Column("source_id", sa.String(length=64), sa.ForeignKey("source_registry.id"), nullable=True),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("source_path", sa.Text(), nullable=False),
        sa.Column("source_raw", sa.Text(), nullable=False),
        sa.Column("locale", sa.String(length=8), nullable=False),
        sa.Column("file_sha256", sa.String(length=64), nullable=False),
        sa.Column("trust_tier", sa.String(length=24), nullable=False),
        sa.Column("approved", sa.Boolean(), nullable=False),
        sa.Column("created_at_utc", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_rag_documents_ingestion_run_id", "rag_documents", ["ingestion_run_id"])
    op.create_index("ix_rag_documents_source_id", "rag_documents", ["source_id"])
    op.create_index("ix_rag_documents_locale", "rag_documents", ["locale"])
    op.create_index("ix_rag_documents_file_sha256", "rag_documents", ["file_sha256"])
    op.create_index("ix_rag_documents_approved", "rag_documents", ["approved"])

    op.create_table(
        "rag_chunks",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("ingestion_run_id", sa.String(length=64), sa.ForeignKey("rag_ingestion_runs.id"), nullable=False),
        sa.Column("document_id", sa.String(length=64), sa.ForeignKey("rag_documents.id"), nullable=False),
        sa.Column("source_id", sa.String(length=64), sa.ForeignKey("source_registry.id"), nullable=True),
        sa.Column("legacy_chunk_id", sa.String(length=128), nullable=True),
        sa.Column("page_raw", sa.String(length=64), nullable=False),
        sa.Column("page_from", sa.Integer(), nullable=True),
        sa.Column("page_to", sa.Integer(), nullable=True),
        sa.Column("topic", sa.String(length=64), nullable=False),
        sa.Column("tags", sa.JSON(), nullable=False),
        sa.Column("lang", sa.String(length=8), nullable=False),
        sa.Column("chunk_text", sa.Text(), nullable=False),
        sa.Column("text_hash", sa.String(length=64), nullable=False),
        sa.Column("clinical_grade", sa.String(length=16), nullable=False),
        sa.Column("trust_tier", sa.String(length=24), nullable=False),
        sa.Column("approved", sa.Boolean(), nullable=False),
        sa.Column("created_at_utc", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_rag_chunks_ingestion_run_id", "rag_chunks", ["ingestion_run_id"])
    op.create_index("ix_rag_chunks_document_id", "rag_chunks", ["document_id"])
    op.create_index("ix_rag_chunks_source_id", "rag_chunks", ["source_id"])
    op.create_index("ix_rag_chunks_legacy_chunk_id", "rag_chunks", ["legacy_chunk_id"])
    op.create_index("ix_rag_chunks_topic", "rag_chunks", ["topic"])
    op.create_index("ix_rag_chunks_lang", "rag_chunks", ["lang"])
    op.create_index("ix_rag_chunks_text_hash", "rag_chunks", ["text_hash"])
    op.create_index("ix_rag_chunks_clinical_grade", "rag_chunks", ["clinical_grade"])
    op.create_index("ix_rag_chunks_approved", "rag_chunks", ["approved"])

    op.create_table(
        "source_approval_events",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("source_id", sa.String(length=64), sa.ForeignKey("source_registry.id"), nullable=False),
        sa.Column("action", sa.String(length=16), nullable=False),
        sa.Column("actor_user_id", sa.String(length=80), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("created_at_utc", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_source_approval_events_source_id", "source_approval_events", ["source_id"])

    op.create_table(
        "chat_source_feedback",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("user_id", sa.String(length=80), nullable=False),
        sa.Column("source_id", sa.String(length=64), sa.ForeignKey("source_registry.id"), nullable=True),
        sa.Column("source_domain", sa.String(length=255), nullable=False),
        sa.Column("source_url", sa.String(length=1024), nullable=False),
        sa.Column("proposal_id", sa.String(length=64), nullable=False),
        sa.Column("appropriate", sa.Boolean(), nullable=False),
        sa.Column("context_query", sa.Text(), nullable=False),
        sa.Column("created_at_utc", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_chat_source_feedback_user_id", "chat_source_feedback", ["user_id"])
    op.create_index("ix_chat_source_feedback_source_id", "chat_source_feedback", ["source_id"])
    op.create_index("ix_chat_source_feedback_source_domain", "chat_source_feedback", ["source_domain"])
    op.create_index("ix_chat_source_feedback_proposal_id", "chat_source_feedback", ["proposal_id"])


def downgrade() -> None:
    op.drop_index("ix_chat_source_feedback_proposal_id", table_name="chat_source_feedback")
    op.drop_index("ix_chat_source_feedback_source_domain", table_name="chat_source_feedback")
    op.drop_index("ix_chat_source_feedback_source_id", table_name="chat_source_feedback")
    op.drop_index("ix_chat_source_feedback_user_id", table_name="chat_source_feedback")
    op.drop_table("chat_source_feedback")

    op.drop_index("ix_source_approval_events_source_id", table_name="source_approval_events")
    op.drop_table("source_approval_events")

    op.drop_index("ix_rag_chunks_approved", table_name="rag_chunks")
    op.drop_index("ix_rag_chunks_clinical_grade", table_name="rag_chunks")
    op.drop_index("ix_rag_chunks_text_hash", table_name="rag_chunks")
    op.drop_index("ix_rag_chunks_lang", table_name="rag_chunks")
    op.drop_index("ix_rag_chunks_topic", table_name="rag_chunks")
    op.drop_index("ix_rag_chunks_legacy_chunk_id", table_name="rag_chunks")
    op.drop_index("ix_rag_chunks_source_id", table_name="rag_chunks")
    op.drop_index("ix_rag_chunks_document_id", table_name="rag_chunks")
    op.drop_index("ix_rag_chunks_ingestion_run_id", table_name="rag_chunks")
    op.drop_table("rag_chunks")

    op.drop_index("ix_rag_documents_approved", table_name="rag_documents")
    op.drop_index("ix_rag_documents_file_sha256", table_name="rag_documents")
    op.drop_index("ix_rag_documents_locale", table_name="rag_documents")
    op.drop_index("ix_rag_documents_source_id", table_name="rag_documents")
    op.drop_index("ix_rag_documents_ingestion_run_id", table_name="rag_documents")
    op.drop_table("rag_documents")

    op.drop_index("ix_source_registry_status", table_name="source_registry")
    op.drop_index("ix_source_registry_source_domain", table_name="source_registry")
    op.drop_table("source_registry")

    op.drop_index("ix_rag_ingestion_runs_status", table_name="rag_ingestion_runs")
    op.drop_index("ix_rag_ingestion_runs_started_at_utc", table_name="rag_ingestion_runs")
    op.drop_table("rag_ingestion_runs")
