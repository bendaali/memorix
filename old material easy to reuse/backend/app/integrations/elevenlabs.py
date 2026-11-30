import base64
import re
from collections.abc import Iterator
from typing import Any

import httpx

from app.core.config import settings


def _normalize_tag(raw_value: str, default: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", (raw_value or "").strip().lower()).strip("_")
    return cleaned or default


def _build_tagged_tts_text(text: str, emotion_tag: str, speech_style: str) -> str:
    normalized_lines = [" ".join(line.split()) for line in str(text).splitlines()]
    normalized_text = "\n".join(line for line in normalized_lines if line).strip()
    emotion = _normalize_tag(emotion_tag, "supportive")
    style = _normalize_tag(speech_style, "warm_guidance")
    return f"[{emotion}] [{style}] [tunisian arabic dialect] {normalized_text} [tunisian arabic dialect]"


def _is_free_tier_library_voice_error(response: httpx.Response | None) -> bool:
    if response is None or response.status_code != 402:
        return False
    detail = (response.text or "").lower()
    return "paid_plan_required" in detail or "library voices" in detail


def _candidate_requests() -> list[tuple[str, str, str]]:
    configured_model = settings.elevenlabs_model_id
    configured_voice = settings.elevenlabs_voice_id
    free_tier_voice = settings.elevenlabs_free_tier_voice_id
    candidates = [("configured", configured_model, configured_voice)]
    if free_tier_voice and free_tier_voice != configured_voice:
        candidates.append(("free_tier_voice_fallback", configured_model, free_tier_voice))
    return candidates


def _build_base_payload(text: str, emotion_tag: str, speech_style: str) -> dict[str, Any]:
    tagged_text = _build_tagged_tts_text(text, emotion_tag=emotion_tag, speech_style=speech_style)
    return {
        "text": tagged_text,
        "language_code": "ar",
        "apply_text_normalization": settings.elevenlabs_apply_text_normalization,
        "voice_settings": {
            "stability": 1.0,
        },
    }


def _timeouts() -> httpx.Timeout:
    return httpx.Timeout(connect=10.0, read=60.0, write=20.0, pool=60.0)


def synthesize_with_elevenlabs(text: str, emotion_tag: str, speech_style: str) -> dict[str, Any]:
    base_payload = _build_base_payload(text, emotion_tag=emotion_tag, speech_style=speech_style)
    request_payload = {**base_payload, "model_id": settings.elevenlabs_model_id, "voice_id": settings.elevenlabs_voice_id}
    if not settings.elevenlabs_api_key:
        return {
            "provider": "elevenlabs_v3",
            "audio_base64": None,
            "request_payload": request_payload,
            "mode": "dry_run_no_api_key",
        }

    headers = {"xi-api-key": settings.elevenlabs_api_key, "Content-Type": "application/json", "accept": "audio/mpeg"}

    errors: list[str] = []
    with httpx.Client(timeout=_timeouts()) as client:
        for candidate_name, model_id, voice_id in _candidate_requests():
            url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/stream"
            candidate_payload = {**base_payload, "model_id": model_id, "voice_id": voice_id}
            try:
                response = client.post(url, headers=headers, json=candidate_payload)
                response.raise_for_status()
                audio_b64 = base64.b64encode(response.content).decode("ascii")
                return {
                    "provider": "elevenlabs_v3",
                    "audio_base64": audio_b64,
                    "request_payload": candidate_payload,
                    "mode": "live" if candidate_name == "configured" else candidate_name,
                }
            except httpx.HTTPStatusError as exc:
                detail = (exc.response.text or "").strip()[:280] if exc.response is not None else ""
                errors.append(
                    f"candidate={candidate_name} model={model_id} voice={voice_id} "
                    f"status={exc.response.status_code if exc.response else 'n/a'} detail={detail}"
                )
                if candidate_name == "configured" and _is_free_tier_library_voice_error(exc.response):
                    continue
            except Exception as exc:
                errors.append(f"candidate={candidate_name} model={model_id} voice={voice_id} error={exc}")

    return {
        "provider": "elevenlabs_v3",
        "audio_base64": None,
        "request_payload": request_payload,
        "mode": "payment_required_browser_fallback" if any("status=402" in err for err in errors) else "error_fallback",
        "browser_fallback_recommended": any("status=402" in err for err in errors),
        "error": " | ".join(errors) if errors else "Unknown ElevenLabs failure.",
    }


def stream_synthesize_with_elevenlabs(text: str, emotion_tag: str, speech_style: str) -> dict[str, Any]:
    base_payload = _build_base_payload(text, emotion_tag=emotion_tag, speech_style=speech_style)
    request_payload = {**base_payload, "model_id": settings.elevenlabs_model_id, "voice_id": settings.elevenlabs_voice_id}
    if not settings.elevenlabs_api_key:
        raise RuntimeError("ElevenLabs API key is not configured.")

    headers = {"xi-api-key": settings.elevenlabs_api_key, "Content-Type": "application/json", "accept": "audio/mpeg"}
    errors: list[str] = []

    for candidate_name, model_id, voice_id in _candidate_requests():
        candidate_payload = {**base_payload, "model_id": model_id, "voice_id": voice_id}
        url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/stream"
        client = httpx.Client(timeout=_timeouts())
        stream_cm = client.stream("POST", url, headers=headers, json=candidate_payload)
        try:
            response = stream_cm.__enter__()
            response.raise_for_status()

            def iterator() -> Iterator[bytes]:
                try:
                    for chunk in response.iter_bytes():
                        if chunk:
                            yield chunk
                finally:
                    stream_cm.__exit__(None, None, None)
                    client.close()

            return {
                "provider": "elevenlabs_v3",
                "request_payload": candidate_payload,
                "mode": "live" if candidate_name == "configured" else candidate_name,
                "stream": iterator(),
            }
        except httpx.HTTPStatusError as exc:
            detail = (exc.response.text or "").strip()[:280] if exc.response is not None else ""
            errors.append(
                f"candidate={candidate_name} model={model_id} voice={voice_id} "
                f"status={exc.response.status_code if exc.response else 'n/a'} detail={detail}"
            )
            stream_cm.__exit__(None, None, None)
            client.close()
            if candidate_name == "configured" and _is_free_tier_library_voice_error(exc.response):
                continue
        except Exception as exc:
            errors.append(f"candidate={candidate_name} model={model_id} voice={voice_id} error={exc}")
            try:
                stream_cm.__exit__(None, None, None)
            except Exception:
                pass
            client.close()

    raise RuntimeError(" | ".join(errors) if errors else "Unknown ElevenLabs streaming failure.")
