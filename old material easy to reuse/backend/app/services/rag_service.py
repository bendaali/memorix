from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from qdrant_client import QdrantClient
from sqlalchemy.orm import Session

from app.core.config import settings
from app.services.rag_embedding import embed_text, translate_text
from app.services.source_governance import propose_source_for_query


def _normalize_language(value: str) -> str:
    raw = (value or "").upper()
    if raw == "TN":
        return "AR"
    if raw in {"FR", "AR"}:
        return raw
    return "FR"


@dataclass
class _ScoredChunk:
    chunk_id: str
    score: float
    payload: dict[str, Any]


class RAGService:
    def __init__(self) -> None:
        self.collection = settings.qdrant_active_collection
        self.client: QdrantClient | None = None
        try:
            self.client = QdrantClient(
                url=settings.qdrant_url,
                api_key=settings.qdrant_api_key,
                timeout=4.0,
                check_compatibility=False,
            )
        except Exception:
            self.client = None

    def retrieve(self, query: str, locale: str, db: Session) -> dict[str, Any]:
        primary_lang = _normalize_language(locale)
        secondary_lang = "FR" if primary_lang == "AR" else "AR"
        translated = translate_text(query, secondary_lang)
        dual_query_enabled = translated.strip() and translated.strip().lower() != query.strip().lower()
        query_bundle: list[tuple[str, str]] = [(query, primary_lang)]
        if dual_query_enabled:
            query_bundle.append((translated, secondary_lang))

        gathered: dict[str, _ScoredChunk] = {}
        if self.client and self._collection_exists():
            for query_text, _lang in query_bundle:
                vector = embed_text(query_text, task_type="RETRIEVAL_QUERY")
                if not vector:
                    continue
                for hit in self._query_qdrant(vector):
                    payload = hit.get("payload", {})
                    if not self._is_payload_eligible(payload):
                        continue
                    chunk_id = str(payload.get("chunk_id") or hit.get("id") or "")
                    if not chunk_id:
                        continue
                    score = float(hit.get("score") or 0.0)
                    current = gathered.get(chunk_id)
                    if current is None or score > current.score:
                        gathered[chunk_id] = _ScoredChunk(chunk_id=chunk_id, score=score, payload=payload)

        ranked = sorted(gathered.values(), key=lambda item: item.score, reverse=True)[:5]
        sources = [self._serialize_source(item) for item in ranked]
        sufficient = len(ranked) >= settings.rag_min_results and (ranked[0].score if ranked else 0.0) >= settings.rag_min_score

        source_proposal = None
        if not sufficient:
            source_proposal = propose_source_for_query(db, query)
        return {
            "sources": sources,
            "evidence_status": "sufficient" if sufficient else "insufficient",
            "insufficient": not sufficient,
            "retrieval_language_used": "BOTH" if dual_query_enabled else primary_lang,
            "source_proposal": source_proposal,
        }

    def _query_qdrant(self, vector: list[float]) -> list[dict[str, Any]]:
        if not self.client:
            return []
        try:
            if hasattr(self.client, "query_points"):
                response = self.client.query_points(
                    collection_name=self.collection,
                    query=vector,
                    limit=8,
                    with_payload=True,
                )
                points = response.points
            else:
                points = self.client.search(
                    collection_name=self.collection,
                    query_vector=vector,
                    limit=8,
                    with_payload=True,
                )
        except Exception:
            return []
        rows: list[dict[str, Any]] = []
        for item in points:
            rows.append(
                {
                    "id": str(getattr(item, "id", "")),
                    "score": float(getattr(item, "score", 0.0)),
                    "payload": dict(getattr(item, "payload", {}) or {}),
                }
            )
        return rows

    def _collection_exists(self) -> bool:
        if not self.client:
            return False
        try:
            return self.client.collection_exists(self.collection)
        except Exception:
            return False

    @staticmethod
    def _is_payload_eligible(payload: dict[str, Any]) -> bool:
        approved = bool(payload.get("approved", False))
        clinical_grade = str(payload.get("clinical_grade") or "C")
        return approved and clinical_grade in {"A", "B", "C"}

    @staticmethod
    def _serialize_source(hit: _ScoredChunk) -> dict[str, Any]:
        payload = hit.payload
        page_from = payload.get("page_from")
        page_to = payload.get("page_to")
        if page_from and page_to and page_from != page_to:
            page = f"{page_from}-{page_to}"
        else:
            page = str(page_from or payload.get("page_raw") or "")
        return {
            "id": payload.get("chunk_id") or hit.chunk_id,
            "source_id": payload.get("source_id"),
            "source": payload.get("source_name", "unknown"),
            "source_domain": payload.get("source_domain"),
            "source_url": payload.get("source_url"),
            "topic": payload.get("topic"),
            "clinical_grade": payload.get("clinical_grade"),
            "lang": payload.get("lang"),
            "excerpt": payload.get("chunk_text", "")[:360] or "",
            "page": page,
            "score": round(hit.score, 4),
        }


rag_service = RAGService()
