from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field


class RiskLevel(StrEnum):
    GREEN = "GREEN"
    AMBER = "AMBER"
    RED = "RED"


class FastingWindow(StrEnum):
    SUHOOR_PRE = "SUHOOR_PRE"
    FASTING_DAY = "FASTING_DAY"
    IFTAR = "IFTAR"


class Language(StrEnum):
    TN = "TN"
    AR = "AR"
    FR = "FR"


class ApiMeta(BaseModel):
    version: str = "v1"
    trace_id: str | None = None


class ApiResponse(BaseModel):
    success: bool = True
    message: str = "ok"
    meta: ApiMeta = Field(default_factory=ApiMeta)
    data: dict[str, Any] = Field(default_factory=dict)

