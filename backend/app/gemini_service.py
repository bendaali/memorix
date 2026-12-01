from __future__ import annotations

import json
import os
import re
import time
from typing import Any, Callable, TypeVar

from google import genai
from google.genai import types

T = TypeVar("T")


class GeminiConfigError(Exception):
    def __init__(
        self,
        message: str = "GEMINI_API_KEY manquant. Configurez votre clé dans le fichier .env du backend.",
    ) -> None:
        super().__init__(message)
        self.status_code = 503


def resolve_gemini_api_key() -> str | None:
    for env_name in ("GEMINI_API_KEY", "GOOGLE_AI_API_KEY", "API_KEY"):
        val = (os.getenv(env_name) or "").strip()
        if val and val != "MY_GEMINI_API_KEY":
            return val
    return None


def is_gemini_configured() -> bool:
    return resolve_gemini_api_key() is not None


def assert_gemini_configured() -> None:
    if not is_gemini_configured():
        raise GeminiConfigError()


def _get_client() -> genai.Client:
    api_key = resolve_gemini_api_key()
    if not api_key:
        raise GeminiConfigError()
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(headers={"User-Agent": "aistudio-build"}),
    )


def _normalize_error(err: Exception) -> Exception:
    if isinstance(err, GeminiConfigError):
        return err
    raw = str(err)
    if re.search(r"API_KEY_INVALID|PERMISSION_DENIED|API key not valid", raw, re.I):
        return GeminiConfigError(
            "Clé Gemini invalide ou refusée. Vérifiez GEMINI_API_KEY côté backend."
        )
    if re.search(r"RESOURCE_EXHAUSTED|429", raw, re.I):
        return RuntimeError(
            "Quota API Gemini temporairement atteint. Réessayez dans quelques instants."
        )
    return err


def _with_retry(fn: Callable[[], T], max_attempts: int = 2) -> T:
    last_err: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            return fn()
        except Exception as err:
            last_err = err
            msg = str(err)
            retryable = (
                not isinstance(err, GeminiConfigError)
                and not re.search(r"API_KEY_INVALID|PERMISSION_DENIED|INVALID_ARGUMENT", msg, re.I)
                and attempt < max_attempts
            )
            if not retryable:
                raise _normalize_error(err) from err
            time.sleep(0.4 * attempt)
    assert last_err is not None
    raise _normalize_error(last_err)


def embed_text(text: str) -> list[float]:
    client = _get_client()
    clean = text.strip()[:8000]
    if not clean:
        return []
    res = _with_retry(
        lambda: client.models.embed_content(
            model="gemini-embedding-2",
            contents=[clean],
        )
    )
    embeddings = res.embeddings or []
    if not embeddings or not embeddings[0].values:
        raise RuntimeError("Impossible de générer l'embedding Gemini.")
    return list(embeddings[0].values)


def extract_text_from_image(raw_bytes: bytes, mime_type: str) -> dict[str, Any]:
    client = _get_client()
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "unreadable": types.Schema(type=types.Type.BOOLEAN),
            "reason": types.Schema(type=types.Type.STRING),
            "extractedText": types.Schema(type=types.Type.STRING),
        },
        required=["unreadable", "extractedText"],
    )
    res = _with_retry(
        lambda: client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=[
                types.Part.from_bytes(data=raw_bytes, mime_type=mime_type),
                (
                    "Extrais fidèlement tout le texte et les schémas lisibles de cette photo de cours ou tableau universitaire. "
                    "Si l'image est trop floue, trop sombre ou ne contient aucun texte de cours exploitable, "
                    "marque unreadable=true et explique brièvement pourquoi en français."
                ),
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
    )
    parsed = json.loads((res.text or "{}").strip())
    extracted = str(parsed.get("extractedText") or "").strip()
    return {
        "text": extracted,
        "unreadable": bool(parsed.get("unreadable")) or not extracted,
        "reason": parsed.get("reason"),
    }


def extract_text_from_pdf_with_gemini(raw_bytes: bytes) -> list[str]:
    client = _get_client()
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "pages": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(type=types.Type.STRING),
            )
        },
        required=["pages"],
    )
    res = _with_retry(
        lambda: client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=[
                types.Part.from_bytes(data=raw_bytes, mime_type="application/pdf"),
                (
                    "Extrais le contenu textuel page par page de ce document PDF de cours universitaire. "
                    "Retourne un tableau JSON de chaînes (une chaîne par page)."
                ),
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
    )
    parsed = json.loads((res.text or '{"pages":[]}').strip())
    return [str(p).strip() for p in (parsed.get("pages") or []) if str(p).strip()]


def transcribe_audio_note(raw_bytes: bytes, mime_type: str) -> str:
    client = _get_client()
    res = _with_retry(
        lambda: client.models.generate_content(
            model="gemini-3.5-transcribe",
            contents=[
                types.Part.from_bytes(data=raw_bytes, mime_type=mime_type),
                "Transcris fidèlement cette note vocale de cours universitaire en français avec une ponctuation claire.",
            ],
        )
    )
    return (res.text or "").strip()


def answer_grounded_question(
    question: str,
    chunks: list[dict[str, Any]],
) -> dict[str, Any]:
    client = _get_client()
    context_block = "\n\n---\n\n".join(
        f"[CHUNK_ID={c['id']} | SOURCE={c['docName']} | {c['chapterLabel']} p.{c['pageNumber']} | SCORE={c['score']:.2f}]\n{c['textContent']}"
        for c in chunks
    )
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "outOfScope": types.Schema(type=types.Type.BOOLEAN),
            "answer": types.Schema(type=types.Type.STRING),
            "citedChunkIds": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(type=types.Type.STRING),
            ),
        },
        required=["outOfScope", "answer", "citedChunkIds"],
    )
    res = _with_retry(
        lambda: client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=f"Question de l'étudiant : \"{question}\"\n\nPassages extraits des cours :\n{context_block}",
            config=types.GenerateContentConfig(
                system_instruction=(
                    "Tu es l'assistant pédagogique Memorix. Réponds UNIQUEMENT à partir des passages fournis ci-dessous. "
                    "N'utilise JAMAIS de connaissances externes. Si les passages ne contiennent pas la réponse à la question, "
                    "mets outOfScope=true et answer=\"Pas d'information dans vos cours.\" avec citedChunkIds=[]. "
                    "Sinon, rédige une réponse claire, concise et structurée en français (2 à 5 phrases) "
                    "et cite uniquement les CHUNK_ID réellement utilisés."
                ),
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
    )
    parsed = json.loads((res.text or "{}").strip())
    valid_ids = {c["id"] for c in chunks}
    verified = [cid for cid in (parsed.get("citedChunkIds") or []) if cid in valid_ids]
    if parsed.get("outOfScope") or not verified:
        return {
            "outOfScope": True,
            "answer": "Pas d'information dans vos cours. Aucun passage pertinent n'a été trouvé dans les documents indexés.",
            "citedChunkIds": [],
        }
    return {
        "outOfScope": False,
        "answer": str(parsed.get("answer") or "").strip(),
        "citedChunkIds": verified,
    }


def generate_course_summary(course_title: str, chunks_text: str) -> dict[str, Any]:
    client = _get_client()
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "keyPoints": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(type=types.Type.STRING),
            ),
            "definitions": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "term": types.Schema(type=types.Type.STRING),
                        "definition": types.Schema(type=types.Type.STRING),
                    },
                    required=["term", "definition"],
                ),
            ),
        },
        required=["keyPoints", "definitions"],
    )
    res = _with_retry(
        lambda: client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=f"Cours : {course_title}\n\nExtraits du cours :\n{chunks_text[:24000]}",
            config=types.GenerateContentConfig(
                system_instruction=(
                    "Synthétise ce cours universitaire en français uniquement à partir des extraits fournis. "
                    "Fournis 4 à 6 points clés précis et 3 à 6 définitions essentielles à retenir."
                ),
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
    )
    parsed = json.loads((res.text or "{}").strip())
    return {
        "keyPoints": (parsed.get("keyPoints") or [])[:6],
        "definitions": (parsed.get("definitions") or [])[:6],
    }


def generate_quiz(
    course_title: str,
    chunks: list[dict[str, Any]],
    weak_notions: list[str],
    count: int,
) -> list[dict[str, Any]]:
    client = _get_client()
    context = "\n\n".join(
        f"[{c['chapterLabel']} • p.{c['pageNumber']}]\n{c['textContent']}"
        for c in chunks[:20]
    )
    focus_hint = (
        f"Priorise en particulier ces notions faibles : {', '.join(weak_notions)}."
        if weak_notions
        else "Couvre équitablement les notions clés du chapitre."
    )
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "questions": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "prompt": types.Schema(type=types.Type.STRING),
                        "options": types.Schema(
                            type=types.Type.ARRAY,
                            items=types.Schema(type=types.Type.STRING),
                        ),
                        "correctIndex": types.Schema(type=types.Type.INTEGER),
                        "explanation": types.Schema(type=types.Type.STRING),
                        "notionTag": types.Schema(type=types.Type.STRING),
                        "sourceLabel": types.Schema(type=types.Type.STRING),
                    },
                    required=[
                        "prompt",
                        "options",
                        "correctIndex",
                        "explanation",
                        "notionTag",
                        "sourceLabel",
                    ],
                ),
            )
        },
        required=["questions"],
    )
    res = _with_retry(
        lambda: client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=(
                f"Cours : {course_title}\n{focus_hint}\n"
                f"Génère exactement {count} questions QCM à 4 choix.\n\nContenu du cours :\n{context}"
            ),
            config=types.GenerateContentConfig(
                system_instruction=(
                    "Crée des QCM universitaires rigoureux en français basés exclusivement sur les extraits fournis. "
                    "Chaque question doit avoir exactement 4 options distinctes, un correctIndex entre 0 et 3, "
                    "une explication pédagogique courte, un notionTag concis (ex: \"OSPF\", \"Vecteur de distance\"), "
                    "et un sourceLabel exact (ex: \"Chap. 3 • p.12\")."
                ),
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
    )
    parsed = json.loads((res.text or '{"questions":[]}').strip())
    items = []
    for q in parsed.get("questions") or []:
        options = q.get("options") or []
        if isinstance(options, list) and len(options) == 4:
            items.append(
                {
                    "prompt": str(q.get("prompt") or ""),
                    "options": [str(o) for o in options],
                    "correctIndex": min(3, max(0, int(q.get("correctIndex") or 0))),
                    "explanation": str(q.get("explanation") or ""),
                    "notionTag": str(q.get("notionTag") or "Notion"),
                    "sourceLabel": str(q.get("sourceLabel") or course_title),
                }
            )
    return items[:count]


def generate_flashcards(course_title: str, chunks_text: str) -> list[dict[str, str]]:
    client = _get_client()
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "cards": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "question": types.Schema(type=types.Type.STRING),
                        "answer": types.Schema(type=types.Type.STRING),
                        "sourceLabel": types.Schema(type=types.Type.STRING),
                    },
                    required=["question", "answer", "sourceLabel"],
                ),
            )
        },
        required=["cards"],
    )
    res = _with_retry(
        lambda: client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=f"Cours : {course_title}\n\nExtraits :\n{chunks_text[:16000]}",
            config=types.GenerateContentConfig(
                system_instruction=(
                    'Génère 4 à 6 fiches de révision (question courte au recto, réponse précise au verso, '
                    'sourceLabel ex: "Chap. 3 • p.12") en français, strictement à partir du contenu fourni.'
                ),
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
    )
    parsed = json.loads((res.text or '{"cards":[]}').strip())
    return list(parsed.get("cards") or [])


def generate_recommendations(
    weak_notions: list[str],
    course_id: str,
    course_title: str,
) -> list[dict[str, str]]:
    if not weak_notions:
        return []
    client = _get_client()
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "items": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "priority": types.Schema(
                            type=types.Type.STRING,
                            description="Prioritaire, Important, ou À consolider",
                        ),
                        "notionName": types.Schema(type=types.Type.STRING),
                        "sourceLabel": types.Schema(type=types.Type.STRING),
                        "reason": types.Schema(type=types.Type.STRING),
                    },
                    required=["priority", "notionName", "sourceLabel", "reason"],
                ),
            )
        },
        required=["items"],
    )
    res = _with_retry(
        lambda: client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=f"Cours : {course_title}\nNotions faibles détectées : {', '.join(weak_notions)}",
            config=types.GenerateContentConfig(
                system_instruction=(
                    "Génère une liste de recommandations de révision priorisées en français "
                    "pour les notions faibles détectées."
                ),
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
    )
    parsed = json.loads((res.text or '{"items":[]}').strip())
    ts = int(time.time() * 1000)
    out = []
    for idx, item in enumerate(parsed.get("items") or []):
        prio = item.get("priority")
        out.append(
            {
                "id": f"rec-{ts}-{idx}",
                "priority": prio if prio in ("Prioritaire", "Important") else "À consolider",
                "notionName": str(item.get("notionName") or ""),
                "courseId": course_id,
                "sourceLabel": str(item.get("sourceLabel") or course_title),
                "reason": str(item.get("reason") or ""),
            }
        )
    return out
