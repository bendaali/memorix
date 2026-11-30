from __future__ import annotations

import base64
import json
import re
from typing import Any

import httpx

from app.core.config import settings


def _extract_text_from_candidates(data: dict[str, Any]) -> str | None:
    candidates = data.get("candidates", [])
    if not candidates:
        return None
    first = candidates[0] or {}
    content = first.get("content", {}) or {}
    parts = content.get("parts", []) or []
    text_parts: list[str] = []
    for part in parts:
        text = (part or {}).get("text")
        if text:
            text_parts.append(str(text))
    if not text_parts:
        return None
    return "\n".join(text_parts).strip()


def _parse_json_candidate(text: str) -> dict[str, Any] | None:
    raw = (text or "").strip()
    if not raw:
        return None

    candidates = [raw]

    fenced = re.findall(r"```(?:json)?\s*(.*?)```", raw, flags=re.DOTALL | re.IGNORECASE)
    candidates.extend(item.strip() for item in fenced if item.strip())

    object_matches = re.findall(r"\{.*\}", raw, flags=re.DOTALL)
    candidates.extend(item.strip() for item in object_matches if item.strip())

    for candidate in candidates:
        cleaned = (
            candidate.replace("\u201c", '"')
            .replace("\u201d", '"')
            .replace("\u2018", "'")
            .replace("\u2019", "'")
            .strip()
        )
        try:
            parsed = json.loads(cleaned)
        except Exception:
            continue
        if isinstance(parsed, dict):
            return parsed
    return None


def _build_request_payload(
    prompt: str,
    language: str,
    *,
    system_instruction: str | None,
    temperature: float,
    max_output_tokens: int,
    image_base64: str | None = None,
    mime_type: str = "image/jpeg",
) -> dict[str, Any]:
    parts: list[dict[str, Any]] = [{"text": f"Language={language}\n{prompt}"}]
    if image_base64:
        parts.append(
            {
                "inline_data": {
                    "mime_type": mime_type,
                    "data": image_base64,
                }
            }
        )
    payload: dict[str, Any] = {
        "contents": [{"parts": parts}],
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens,
            "responseMimeType": "application/json",
        },
    }
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}
    return payload


def generate_google_reply(
    prompt: str,
    language: str,
    *,
    system_instruction: str | None = None,
    temperature: float = 0.2,
    max_output_tokens: int = 240,
) -> dict[str, Any] | None:
    if not settings.google_ai_api_key:
        return None
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.google_ai_model}:generateContent"
    params = {"key": settings.google_ai_api_key}
    payload = _build_request_payload(
        prompt,
        language,
        system_instruction=system_instruction,
        temperature=temperature,
        max_output_tokens=max_output_tokens,
    )
    try:
        with httpx.Client(timeout=8.0) as client:
            response = client.post(url, params=params, json=payload)
            response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        # Some model IDs do not accept `systemInstruction`; retry with inline prompt.
        if system_instruction and exc.response is not None and exc.response.status_code == 400:
            fallback_payload: dict[str, Any] = {
                "contents": [
                    {
                        "parts": [
                            {
                                "text": (
                                    f"Language={language}\nSystem rules:\n{system_instruction}\n\nUser request:\n{prompt}"
                                )
                            }
                        ]
                    }
                ],
                "generationConfig": {"temperature": temperature, "maxOutputTokens": max_output_tokens},
            }
            try:
                with httpx.Client(timeout=8.0) as client:
                    response = client.post(url, params=params, json=fallback_payload)
                    response.raise_for_status()
            except Exception:
                return None
        else:
            return None
    except Exception:
        return None
    try:
        data = response.json()
        text = _extract_text_from_candidates(data)
        if not text:
            return None
        return {"model": settings.google_ai_model, "text": text}
    except Exception:
        return None


def generate_google_multimodal_json(
    *,
    prompt: str,
    image_base64: str,
    language: str = "FR",
    mime_type: str = "image/jpeg",
    system_instruction: str | None = None,
    temperature: float = 0.1,
    max_output_tokens: int = 420,
) -> dict[str, Any] | None:
    if not settings.google_ai_api_key:
        return None
    try:
        normalized_image = image_base64.split(",", 1)[1] if image_base64.startswith("data:") else image_base64
        base64.b64decode(normalized_image, validate=True)
    except Exception:
        return None

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.google_ai_model}:generateContent"
    params = {"key": settings.google_ai_api_key}
    payload = _build_request_payload(
        prompt,
        language,
        system_instruction=system_instruction,
        temperature=temperature,
        max_output_tokens=max_output_tokens,
        image_base64=normalized_image,
        mime_type=mime_type,
    )

    try:
        with httpx.Client(timeout=20.0) as client:
            response = client.post(url, params=params, json=payload)
            response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        if system_instruction and exc.response is not None and exc.response.status_code == 400:
            fallback_payload = _build_request_payload(
                f"System rules:\n{system_instruction}\n\nUser request:\n{prompt}",
                language,
                system_instruction=None,
                temperature=temperature,
                max_output_tokens=max_output_tokens,
                image_base64=normalized_image,
                mime_type=mime_type,
            )
            try:
                with httpx.Client(timeout=20.0) as client:
                    response = client.post(url, params=params, json=fallback_payload)
                    response.raise_for_status()
            except Exception:
                return None
        else:
            return None
    except Exception:
        return None

    try:
        data = response.json()
        text = _extract_text_from_candidates(data)
        if not text:
            return None
        parsed = _parse_json_candidate(text)
        if not isinstance(parsed, dict):
            return None
        return {"model": settings.google_ai_model, "text": text, "json": parsed}
    except Exception:
        return None


def generate_google_json(
    *,
    prompt: str,
    language: str = "FR",
    system_instruction: str | None = None,
    temperature: float = 0.1,
    max_output_tokens: int = 420,
) -> dict[str, Any] | None:
    if not settings.google_ai_api_key:
        return None
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.google_ai_model}:generateContent"
    params = {"key": settings.google_ai_api_key}
    payload = _build_request_payload(
        prompt,
        language,
        system_instruction=system_instruction,
        temperature=temperature,
        max_output_tokens=max_output_tokens,
    )

    try:
        with httpx.Client(timeout=20.0) as client:
            response = client.post(url, params=params, json=payload)
            response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        if system_instruction and exc.response is not None and exc.response.status_code == 400:
            fallback_payload = _build_request_payload(
                f"System rules:\n{system_instruction}\n\nUser request:\n{prompt}",
                language,
                system_instruction=None,
                temperature=temperature,
                max_output_tokens=max_output_tokens,
            )
            try:
                with httpx.Client(timeout=20.0) as client:
                    response = client.post(url, params=params, json=fallback_payload)
                    response.raise_for_status()
            except Exception:
                return None
        else:
            return None
    except Exception:
        return None

    try:
        data = response.json()
        text = _extract_text_from_candidates(data)
        if not text:
            return None
        parsed = _parse_json_candidate(text)
        if not isinstance(parsed, dict):
            return None
        return {"model": settings.google_ai_model, "text": text, "json": parsed}
    except Exception:
        return None
