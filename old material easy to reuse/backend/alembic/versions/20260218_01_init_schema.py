"""Initial DiaBuddy schema.

Revision ID: 20260218_01
Revises:
Create Date: 2026-02-18
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20260218_01"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "otp_requests",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("phone", sa.String(length=32), nullable=False),
        sa.Column("otp_code", sa.String(length=8), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed", sa.Boolean(), nullable=False),
    )
    op.create_index("ix_otp_requests_phone", "otp_requests", ["phone"])

    op.create_table(
        "user_profiles",
        sa.Column("user_id", sa.String(length=80), primary_key=True),
        sa.Column("phone", sa.String(length=32), nullable=False, unique=True),
        sa.Column("pseudonym", sa.String(length=64), nullable=False),
        sa.Column("role", sa.String(length=24), nullable=False),
        sa.Column("points", sa.Integer(), nullable=False),
        sa.Column("opt_in_leaderboard", sa.Boolean(), nullable=False),
        sa.Column("badges", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_user_profiles_phone", "user_profiles", ["phone"])

    op.create_table(
        "refresh_tokens",
        sa.Column("token", sa.Text(), primary_key=True),
        sa.Column("user_id", sa.String(length=80), sa.ForeignKey("user_profiles.user_id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])

    op.create_table(
        "glucose_readings",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("user_id", sa.String(length=80), sa.ForeignKey("user_profiles.user_id"), nullable=False),
        sa.Column("value_mg_dl", sa.Float(), nullable=False),
        sa.Column("window", sa.String(length=24), nullable=False),
        sa.Column("source", sa.String(length=32), nullable=False),
        sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("risk_level", sa.String(length=16), nullable=False),
        sa.Column("risk_rationale", sa.String(length=255), nullable=False),
        sa.Column("advice", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_glucose_readings_user_id", "glucose_readings", ["user_id"])
    op.create_index("ix_glucose_readings_window", "glucose_readings", ["window"])

    op.create_table(
        "symptom_entries",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("user_id", sa.String(length=80), sa.ForeignKey("user_profiles.user_id"), nullable=False),
        sa.Column("dizziness", sa.Boolean(), nullable=False),
        sa.Column("sweating", sa.Boolean(), nullable=False),
        sa.Column("confusion", sa.Boolean(), nullable=False),
        sa.Column("fainting", sa.Boolean(), nullable=False),
        sa.Column("vomiting", sa.Boolean(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("timestamp_utc", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_symptom_entries_user_id", "symptom_entries", ["user_id"])

    op.create_table(
        "reminders",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("user_id", sa.String(length=80), sa.ForeignKey("user_profiles.user_id"), nullable=False),
        sa.Column("title", sa.String(length=128), nullable=False),
        sa.Column("reminder_type", sa.String(length=32), nullable=False),
        sa.Column("scheduled_at_utc", sa.DateTime(timezone=True), nullable=False),
        sa.Column("fasting_adjusted", sa.Boolean(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("created_at_utc", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_reminders_user_id", "reminders", ["user_id"])

    op.create_table(
        "prompt_audit_events",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("timestamp_utc", sa.DateTime(timezone=True), nullable=False),
        sa.Column("user_pseudo_id", sa.String(length=80), nullable=False),
        sa.Column("input_lang", sa.String(length=8), nullable=False),
        sa.Column("model_used", sa.String(length=64), nullable=False),
        sa.Column("rag_sources", sa.JSON(), nullable=False),
        sa.Column("guardrails_triggered", sa.Boolean(), nullable=False),
        sa.Column("clinical_action", sa.String(length=64), nullable=False),
        sa.Column("prompt_excerpt", sa.String(length=255), nullable=False),
    )
    op.create_index("ix_prompt_audit_events_timestamp_utc", "prompt_audit_events", ["timestamp_utc"])
    op.create_index("ix_prompt_audit_events_user_pseudo_id", "prompt_audit_events", ["user_pseudo_id"])

    op.create_table(
        "quality_incidents",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("timestamp_utc", sa.DateTime(timezone=True), nullable=False),
        sa.Column("incident_type", sa.String(length=64), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
    )
    op.create_index("ix_quality_incidents_timestamp_utc", "quality_incidents", ["timestamp_utc"])


def downgrade() -> None:
    op.drop_index("ix_quality_incidents_timestamp_utc", table_name="quality_incidents")
    op.drop_table("quality_incidents")
    op.drop_index("ix_prompt_audit_events_user_pseudo_id", table_name="prompt_audit_events")
    op.drop_index("ix_prompt_audit_events_timestamp_utc", table_name="prompt_audit_events")
    op.drop_table("prompt_audit_events")
    op.drop_index("ix_reminders_user_id", table_name="reminders")
    op.drop_table("reminders")
    op.drop_index("ix_symptom_entries_user_id", table_name="symptom_entries")
    op.drop_table("symptom_entries")
    op.drop_index("ix_glucose_readings_window", table_name="glucose_readings")
    op.drop_index("ix_glucose_readings_user_id", table_name="glucose_readings")
    op.drop_table("glucose_readings")
    op.drop_index("ix_refresh_tokens_user_id", table_name="refresh_tokens")
    op.drop_table("refresh_tokens")
    op.drop_index("ix_user_profiles_phone", table_name="user_profiles")
    op.drop_table("user_profiles")
    op.drop_index("ix_otp_requests_phone", table_name="otp_requests")
    op.drop_table("otp_requests")

