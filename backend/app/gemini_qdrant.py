from __future__ import annotations

import os
import uuid
from typing import Any

from google import genai
from google.genai import types
from qdrant_client import QdrantClient
from qdrant_client.http import models as qmodels

COLLECTION_NAME = os.getenv("QDRANT_COLLECTION", "memorix_chunks")
SIMILARITY_THRESHOLD = float(os.getenv("RAG_SIMILARITY_THRESHOLD", "0.38"))


def get_genai_client() -> genai.Client:
    return genai.Client(api_key=os.environ["GEMINI_API_KEY"])


def get_qdrant_client() -> QdrantClient:
    return QdrantClient(
        url=os.getenv("QDRANT_URL", "http://localhost:6333"),
        api_key=os.getenv("QDRANT_API_KEY") or None,
    )


def embed_text(text: str) -> list[float]:
    client = get_genai_client()
    res = client.models.embed_content(
        model="gemini-embedding-2",
        contents=text,
    )
    return list(res.embeddings[0].values)


def ensure_collection(qdrant: QdrantClient, vector_size: int) -> None:
    existing = [c.name for c in qdrant.get_collections().collections]
    if COLLECTION_NAME not in existing:
        qdrant.create_collection(
            collection_name=COLLECTION_NAME,
            vectors_config=qmodels.VectorParams(
                size=vector_size,
                distance=qmodels.Distance.COSINE,
            ),
        )


def upsert_course_chunks(user_id: str, course_id: str, doc_id: str, doc_name: str, chunks: list[dict[str, Any]]) -> int:
    qdrant = get_qdrant_client()
    points: list[qmodels.PointStruct] = []
    for chunk in chunks:
        vec = embed_text(chunk["text"])
        if not points:
            ensure_collection(qdrant, len(vec))
        points.append(
            qmodels.PointStruct(
                id=str(uuid.uuid4()),
                vector=vec,
                payload={
                    "user_id": user_id,
                    "course_id": course_id,
                    "document_id": doc_id,
                    "doc_name": doc_name,
                    "page_number": chunk["page_number"],
                    "text": chunk["text"],
                },
            )
        )
    if points:
        qdrant.upsert(collection_name=COLLECTION_NAME, points=points)
    return len(points)


def search_course_chunks(user_id: str, course_id: str | None, query: str, top_k: int = 5):
    qdrant = get_qdrant_client()
    vec = embed_text(query)
    must_filters = [
        qmodels.FieldCondition(key="user_id", match=qmodels.MatchValue(value=user_id))
    ]
    if course_id:
        must_filters.append(
            qmodels.FieldCondition(key="course_id", match=qmodels.MatchValue(value=course_id))
        )

    hits = qdrant.query_points(
        collection_name=COLLECTION_NAME,
        query=vec,
        query_filter=qmodels.Filter(must=must_filters),
        limit=top_k,
    ).points
    return hits


def answer_with_guardrail(question: str, hits: list[Any]) -> dict[str, Any]:
    if not hits or hits[0].score < SIMILARITY_THRESHOLD:
        return {
            "out_of_scope": True,
            "answer": "Pas d'information dans vos cours.",
            "citations": [],
        }

    context = "\n\n".join(
        f"[{h.id} | {h.payload['doc_name']} p.{h.payload['page_number']}] {h.payload['text']}"
        for h in hits
    )
    client = get_genai_client()
    response = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=f"Question: {question}\n\nExtraits:\n{context}",
        config=types.GenerateContentConfig(
            system_instruction=(
                "Réponds uniquement à partir des extraits fournis. "
                "Si la réponse n'y figure pas, réponds exactement: Pas d'information dans vos cours."
            )
        ),
    )
    return {
        "out_of_scope": False,
        "answer": response.text or "",
        "citations": [
            {
                "chunk_id": str(h.id),
                "doc_name": h.payload["doc_name"],
                "page_number": h.payload["page_number"],
                "score": round(float(h.score), 2),
                "excerpt": h.payload["text"],
            }
            for h in hits
        ],
    }
