from __future__ import annotations

from typing import Any

import httpx

from app.core.config import settings


def _resolved_embedding_model() -> str:
    raw = (settings.rag_embedding_model or "").strip()
    if raw in {"gemini-embedding-001", "models/gemini-embedding-001", "gemini-embedding-001", "models/gemini-embedding-001"}:
        return "gemini-embedding-001"
    if raw.startswith("models/"):
        return raw.split("/", 1)[1]
    return raw or "gemini-embedding-001"



def embed_text(text: str, task_type: str = "RETRIEVAL_DOCUMENT") -> list[float] | None:
    if not settings.google_ai_api_key:
        return None
    cleaned = text.strip()
    if not cleaned:
        return None
    model_name = _resolved_embedding_model()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:embedContent"
    params = {"key": settings.google_ai_api_key}
    payload: dict[str, Any] = {
        "model": f"models/{model_name}",
        "content": {"parts": [{"text": cleaned}]},
        "taskType": task_type,
    }
    try:
        with httpx.Client(timeout=15.0) as client:
            response = client.post(url, params=params, json=payload)
            response.raise_for_status()
        body = response.json()
        values = body.get("embedding", {}).get("values")
        if not isinstance(values, list) or not values:
            return None
        return [float(v) for v in values]
    except Exception:
        return None


def translate_text(text: str, target_language: str) -> str:
    if not settings.google_ai_api_key or not text.strip():
        return text
    target = target_language.upper()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.google_ai_model}:generateContent"
    params = {"key": settings.google_ai_api_key}
    prompt = (
        "Translate this medical diabetes query to "
        f"{target}. Keep numbers, units, and medical terms exact.\n"
        f"Query: {text}\n"
        "Only output translated query text."
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.0, "maxOutputTokens": 120},
    }
    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.post(url, params=params, json=payload)
            response.raise_for_status()
        body = response.json()
        candidates = body.get("candidates", [])
        if not candidates:
            return text
        translated = candidates[0].get("content", {}).get("parts", [{}])[0].get("text")
        if not translated:
            return text
        return str(translated).strip()
    except Exception:
        return text
