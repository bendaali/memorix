from __future__ import annotations

import os
import re
import unicodedata
import uuid
from typing import Any

from qdrant_client import QdrantClient
from qdrant_client.http import models as qmodels

from app.gemini_service import GeminiConfigError, embed_text, is_gemini_configured

COLLECTION_NAME = os.getenv("QDRANT_COLLECTION", "memorix_chunks")
QDRANT_URL = os.getenv("QDRANT_URL", "http://localhost:6333")
QDRANT_API_KEY = os.getenv("QDRANT_API_KEY") or None

_STOP_WORDS = {
    "dans",
    "avec",
    "pour",
    "quel",
    "quelle",
    "quels",
    "quelles",
    "entre",
    "comment",
    "pourquoi",
    "cest",
    "quoi",
    "vous",
    "nous",
    "leur",
    "leurs",
    "sont",
    "etre",
    "avoir",
    "plus",
    "moins",
    "une",
    "des",
    "les",
}


def chunk_text_by_pages(
    pages: list[str],
    max_chunk_chars: int = 750,
    overlap_chars: int = 120,
) -> list[dict[str, Any]]:
    chunks: list[dict[str, Any]] = []
    for idx, raw_page in enumerate(pages):
        page_number = idx + 1
        text = re.sub(r"\s+", " ", raw_page).strip()
        if not text:
            continue
        if len(text) <= max_chunk_chars:
            chunks.append({"pageNumber": page_number, "textContent": text})
            continue
        start = 0
        while start < len(text):
            end = min(len(text), start + max_chunk_chars)
            piece = text[start:end].strip()
            if len(piece) > 30:
                chunks.append({"pageNumber": page_number, "textContent": piece})
            if end >= len(text):
                break
            start = max(0, end - overlap_chars)
    return chunks


def _normalize_text(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", value.lower())
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def lexical_similarity(query: str, text: str) -> float:
    tokens = {
        w
        for w in re.sub(r"[^a-z0-9\s]", " ", _normalize_text(query)).split()
        if len(w) >= 3 and w not in _STOP_WORDS
    }
    if not tokens:
        return 0.0
    norm_text = _normalize_text(text)
    matches = sum(1 for tok in tokens if tok in norm_text)
    ratio = matches / len(tokens)
    return (0.35 + ratio * 0.55) if ratio > 0 else 0.0


def _qdrant_point_id(chunk_id: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"memorix:{chunk_id}"))


def get_qdrant_client() -> QdrantClient:
    return QdrantClient(url=QDRANT_URL, api_key=QDRANT_API_KEY, timeout=10.0)


def ensure_collection(client: QdrantClient, vector_size: int) -> None:
    existing = [c.name for c in client.get_collections().collections]
    if COLLECTION_NAME not in existing:
        client.create_collection(
            collection_name=COLLECTION_NAME,
            vectors_config=qmodels.VectorParams(
                size=vector_size,
                distance=qmodels.Distance.COSINE,
            ),
        )


def delete_document_vectors(document_id: str) -> None:
    try:
        client = get_qdrant_client()
        existing = [c.name for c in client.get_collections().collections]
        if COLLECTION_NAME not in existing:
            return
        client.delete(
            collection_name=COLLECTION_NAME,
            points_selector=qmodels.FilterSelector(
                filter=qmodels.Filter(
                    must=[
                        qmodels.FieldCondition(
                            key="document_id",
                            match=qmodels.MatchValue(value=document_id),
                        )
                    ]
                )
            ),
        )
    except Exception as exc:
        print(f"[Qdrant] delete_document_vectors skipped: {exc}")


def delete_course_vectors(course_id: str) -> None:
    try:
        client = get_qdrant_client()
        existing = [c.name for c in client.get_collections().collections]
        if COLLECTION_NAME not in existing:
            return
        client.delete(
            collection_name=COLLECTION_NAME,
            points_selector=qmodels.FilterSelector(
                filter=qmodels.Filter(
                    must=[
                        qmodels.FieldCondition(
                            key="course_id",
                            match=qmodels.MatchValue(value=course_id),
                        )
                    ]
                )
            ),
        )
    except Exception as exc:
        print(f"[Qdrant] delete_course_vectors skipped: {exc}")


def upsert_chunks_to_qdrant(chunks: list[dict[str, Any]]) -> list[str]:
    """Embed and upsert chunks into Qdrant. Returns list of chunk IDs indexed."""
    if not chunks or not is_gemini_configured():
        return []

    client = get_qdrant_client()
    points: list[qmodels.PointStruct] = []
    indexed_ids: list[str] = []

    for chunk in chunks:
        vec = embed_text(chunk["textContent"])
        if not vec:
            continue
        if not points:
            ensure_collection(client, len(vec))
        points.append(
            qmodels.PointStruct(
                id=_qdrant_point_id(chunk["id"]),
                vector=vec,
                payload={
                    "chunk_id": chunk["id"],
                    "user_id": chunk["userId"],
                    "course_id": chunk["courseId"],
                    "document_id": chunk["documentId"],
                    "doc_name": chunk["docName"],
                    "chapter_label": chunk["chapterLabel"],
                    "page_number": chunk["pageNumber"],
                    "text_content": chunk["textContent"],
                },
            )
        )
        indexed_ids.append(chunk["id"])

    if points:
        client.upsert(collection_name=COLLECTION_NAME, points=points)
    return indexed_ids


def rank_chunks_hybrid(
    user_id: str,
    course_id: str | None,
    query: str,
    db_chunks: list[dict[str, Any]],
    top_k: int = 5,
    use_vectors: bool = True,
) -> list[dict[str, Any]]:
    """Query Qdrant cosine similarity (lazily syncing missing chunks) + lexical boost."""
    vector_scores: dict[str, float] = {}

    if use_vectors and is_gemini_configured():
        try:
            q_vec = embed_text(query)
            client = get_qdrant_client()
            ensure_collection(client, len(q_vec))

            must_filters = [
                qmodels.FieldCondition(
                    key="user_id",
                    match=qmodels.MatchValue(value=user_id),
                )
            ]
            if course_id:
                must_filters.append(
                    qmodels.FieldCondition(
                        key="course_id",
                        match=qmodels.MatchValue(value=course_id),
                    )
                )

            hits = client.query_points(
                collection_name=COLLECTION_NAME,
                query=q_vec,
                query_filter=qmodels.Filter(must=must_filters),
                limit=max(top_k * 2, 10),
            ).points

            for h in hits:
                payload = h.payload or {}
                cid = str(payload.get("chunk_id") or "")
                if cid:
                    vector_scores[cid] = float(h.score)
        except GeminiConfigError:
            raise
        except Exception as exc:
            print(f"[Qdrant] query fallback to lexical: {exc}")

    scored: list[dict[str, Any]] = []
    for chunk in db_chunks:
        v_score = vector_scores.get(chunk["id"], 0.0)
        l_score = lexical_similarity(query, chunk["textContent"])
        score = min(0.99, v_score * 0.8 + l_score * 0.25) if v_score > 0 else l_score
        scored.append({**chunk, "score": score})

    scored.sort(key=lambda item: item["score"], reverse=True)
    return scored[:top_k]
