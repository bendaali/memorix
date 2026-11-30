"""Replace OTP auth requests with authenticator-app TOTP challenges.

Revision ID: 20260220_02
Revises: 20260218_01
Create Date: 2026-02-20
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20260220_02"
down_revision: str | None = "20260218_01"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "auth_challenges",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("phone", sa.String(length=32), nullable=False),
        sa.Column("totp_secret", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed", sa.Boolean(), nullable=False),
    )
    op.create_index("ix_auth_challenges_phone", "auth_challenges", ["phone"])
    op.add_column("user_profiles", sa.Column("totp_secret", sa.String(length=64), nullable=True))

    op.drop_index("ix_otp_requests_phone", table_name="otp_requests")
    op.drop_table("otp_requests")


def downgrade() -> None:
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

    op.drop_column("user_profiles", "totp_secret")
    op.drop_index("ix_auth_challenges_phone", table_name="auth_challenges")
    op.drop_table("auth_challenges")
