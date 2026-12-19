from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path
from typing import Any, Callable, TypeVar

from google import genai
from google.genai import types

T = TypeVar("T")

_DEFAULT_MODELS: dict[str, list[str]] = {
    "text": ["gemini-3.1-flash-lite", "gemini-4-hydrogen"],
    "vision": ["gemini-3.1-flash-lite", "gemini-4-hydrogen"],
    "audio": ["gemini-3.1-flash-lite", "gemini-4-hydrogen"],
    "embedding": ["gemini-embedding-2"],
}

_DEFAULT_RETRY = {
    "maxAttemptsPerCombo": 1,
    "backoffSeconds": 0.4,
}

_PLACEHOLDER_KEYS = {
    "",
    "MY_GEMINI_API_KEY",
    "YOUR_GEMINI_API_KEY",
    "REPLACE_ME",
}

_config_cache: dict[str, Any] = {
    "path": None,
    "mtime": None,
    "data": {},
}
_client_cache: dict[str, genai.Client] = {}


class GeminiConfigError(Exception):
    def __init__(
        self,
        message: str = "Aucune clé API Gemini configurée. Ajoutez GEMINI_API_KEY dans le fichier .env ou dans backend/ai_config.json.",
    ) -> None:
        super().__init__(message)
        self.status_code = 503


def _resolve_config_path() -> Path | None:
    env_path = (os.getenv("AI_CONFIG_PATH") or "").strip()
    candidates: list[Path] = []
    if env_path:
        candidates.append(Path(env_path))
    candidates.extend(
        [
            Path("/app/ai_config.json"),
            Path(__file__).resolve().parent.parent / "ai_config.json",
            Path.cwd() / "ai_config.json",
            Path.cwd() / "backend" / "ai_config.json",
        ]
    )
    for path in candidates:
        if path.is_file():
            return path
    return None


def _load_ai_config() -> dict[str, Any]:
    path = _resolve_config_path()
    if not path:
        return {}
    try:
        mtime = path.stat().st_mtime
        if _config_cache["path"] == str(path) and _config_cache["mtime"] == mtime:
            return _config_cache["data"]
        with path.open("r", encoding="utf-8") as fh:
            parsed = json.load(fh)
        if isinstance(parsed, dict):
            _config_cache["path"] = str(path)
            _config_cache["mtime"] = mtime
            _config_cache["data"] = parsed
            return parsed
    except Exception as exc:
        print(f"[AI Config] Impossible de charger {path}: {exc}")
    return _config_cache["data"] if isinstance(_config_cache["data"], dict) else {}


def _clean_key_entry(entry: str) -> str | None:
    raw = (entry or "").strip()
    if not raw:
        return None
    if raw.startswith("$"):
        env_name = raw[1:].strip()
        val = (os.getenv(env_name) or "").strip()
    else:
        val = raw
    if not val or val in _PLACEHOLDER_KEYS:
        return None
    return val


def resolve_gemini_api_keys() -> list[str]:
    """Return an ordered, deduplicated list of configured Gemini API keys."""
    keys: list[str] = []
    seen: set[str] = set()

    def _add(candidate: str | None) -> None:
        if candidate and candidate not in seen:
            seen.add(candidate)
            keys.append(candidate)

    # 1. Explicit comma-separated GEMINI_API_KEYS env var (highest precedence)
    csv_keys = (os.getenv("GEMINI_API_KEYS") or "").strip()
    if csv_keys:
        for item in csv_keys.split(","):
            _add(_clean_key_entry(item))

    # 2. Ordered keys / $ENV_VAR references from ai_config.json
    cfg = _load_ai_config()
    cfg_keys = cfg.get("apiKeys")
    if isinstance(cfg_keys, list):
        for entry in cfg_keys:
            if isinstance(entry, str):
                _add(_clean_key_entry(entry))

    # 3. Standard single/numbered env vars as automatic fallback
    for env_name in (
        "GEMINI_API_KEY",
        "GEMINI_API_KEY_1",
        "GEMINI_API_KEY_2",
        "GEMINI_API_KEY_3",
        "GEMINI_API_KEY_4",
        "GEMINI_API_KEY_5",
        "GOOGLE_AI_API_KEY",
        "API_KEY",
    ):
        _add(_clean_key_entry(f"${env_name}"))

    # 4. Any additional GEMINI_API_KEY_<N> env vars
    extra_numbered = sorted(
        (k for k in os.environ if re.fullmatch(r"GEMINI_API_KEY_\d+", k)),
        key=lambda name: int(name.rsplit("_", 1)[1]),
    )
    for env_name in extra_numbered:
        _add(_clean_key_entry(f"${env_name}"))

    return keys


def resolve_gemini_api_key() -> str | None:
    keys = resolve_gemini_api_keys()
    return keys[0] if keys else None


def resolve_models_for_task(task: str) -> list[str]:
    cfg = _load_ai_config()
    models_map = cfg.get("models")
    configured: list[str] = []
    if isinstance(models_map, dict):
        raw_list = models_map.get(task)
        if isinstance(raw_list, list):
            for item in raw_list:
                if isinstance(item, str) and item.strip():
                    configured.append(item.strip())
    if configured:
        return configured
    return list(_DEFAULT_MODELS.get(task, _DEFAULT_MODELS["text"]))


def _resolve_retry_config() -> tuple[int, float]:
    cfg = _load_ai_config()
    retry_cfg = cfg.get("retry") if isinstance(cfg.get("retry"), dict) else {}
    max_attempts = max(1, min(3, int(retry_cfg.get("maxAttemptsPerCombo", _DEFAULT_RETRY["maxAttemptsPerCombo"]))))
    backoff = max(0.1, min(3.0, float(retry_cfg.get("backoffSeconds", _DEFAULT_RETRY["backoffSeconds"]))))
    return max_attempts, backoff


def get_ai_config_summary() -> dict[str, Any]:
    """Return non-sensitive AI configuration metadata for diagnostics/health checks."""
    keys = resolve_gemini_api_keys()
    path = _resolve_config_path()
    return {
        "configured": len(keys) > 0,
        "apiKeyCount": len(keys),
        "configFileLoaded": path is not None,
        "models": {
            task: resolve_models_for_task(task)
            for task in ("text", "vision", "audio", "embedding")
        },
    }


def is_gemini_configured() -> bool:
    return len(resolve_gemini_api_keys()) > 0


def assert_gemini_configured() -> None:
    if not is_gemini_configured():
        raise GeminiConfigError()


def _get_client_for_key(api_key: str) -> genai.Client:
    client = _client_cache.get(api_key)
    if client is None:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(
                timeout=25000, retry_options=types.HttpRetryOptions(attempts=1)
            ),
        )
        _client_cache[api_key] = client
    return client


def _is_key_auth_error(raw: str) -> bool:
    return bool(
        re.search(
            r"API_KEY_INVALID|PERMISSION_DENIED|API key not valid|UNAUTHENTICATED|\b401\b|\b403\b",
            raw,
            re.I,
        )
    )


def _is_model_unavailable_error(raw: str) -> bool:
    return bool(
        re.search(
            r"NOT_FOUND|is not found|not supported for generateContent|not supported for embedContent|\b404\b",
            raw,
            re.I,
        )
    )


def _is_bad_payload_error(raw: str) -> bool:
    return bool(re.search(r"INVALID_ARGUMENT", raw, re.I)) and not _is_model_unavailable_error(raw)


def _normalize_error(err: Exception) -> Exception:
    if isinstance(err, GeminiConfigError):
        return err
    raw = str(err)
    if _is_key_auth_error(raw):
        return GeminiConfigError(
            "Toutes les clés Gemini configurées sont invalides ou refusées. Vérifiez .env ou backend/ai_config.json."
        )
    if re.search(r"RESOURCE_EXHAUSTED|\b429\b", raw, re.I):
        return RuntimeError(
            "Quota API Gemini temporairement atteint sur toutes les clés/modèles configurés. Réessayez dans quelques instants."
        )
    return err


def _run_with_fallback(
    task: str,
    call_fn: Callable[[genai.Client, str], T],
) -> T:
    """Execute a Gemini call across configured fallback keys and models."""
    api_keys = resolve_gemini_api_keys()
    if not api_keys:
        raise GeminiConfigError()

    models = resolve_models_for_task(task)
    max_attempts, backoff = _resolve_retry_config()
    last_err: Exception | None = None

    for key_idx, api_key in enumerate(api_keys, start=1):
        client = _get_client_for_key(api_key)
        skip_remaining_models_for_key = False

        for model_name in models:
            if skip_remaining_models_for_key:
                break

            for attempt in range(1, max_attempts + 1):
                try:
                    return call_fn(client, model_name)
                except Exception as err:
                    last_err = err
                    msg = str(err)

                    if _is_bad_payload_error(msg):
                        raise _normalize_error(err) from err

                    if _is_key_auth_error(msg):
                        print(
                            f"[AI Fallback] Clé #{key_idx} refusée — passage à la clé suivante."
                        )
                        skip_remaining_models_for_key = True
                        break

                    if _is_model_unavailable_error(msg):
                        print(
                            f"[AI Fallback] Modèle '{model_name}' indisponible pour '{task}' — essai du modèle suivant."
                        )
                        break

                    if attempt < max_attempts:
                        time.sleep(backoff * attempt)
                        continue

                    print(
                        f"[AI Fallback] Échec {task} ({model_name}, clé #{key_idx}): {type(err).__name__}"
                    )

    assert last_err is not None
    raise _normalize_error(last_err)


def embed_text(text: str) -> list[float]:
    clean = text.strip()[:8000]
    if not clean:
        return []
    res = _run_with_fallback(
        "embedding",
        lambda client, model: client.models.embed_content(
            model=model,
            contents=[clean],
        ),
    )
    embeddings = res.embeddings or []
    if not embeddings or not embeddings[0].values:
        raise RuntimeError("Impossible de générer l'embedding Gemini.")
    return list(embeddings[0].values)


def extract_text_from_image(raw_bytes: bytes, mime_type: str) -> dict[str, Any]:
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "unreadable": types.Schema(type=types.Type.BOOLEAN),
            "reason": types.Schema(type=types.Type.STRING),
            "extractedText": types.Schema(type=types.Type.STRING),
        },
        required=["unreadable", "extractedText"],
    )
    res = _run_with_fallback(
        "vision",
        lambda client, model: client.models.generate_content(
            model=model,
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
        ),
    )
    parsed = json.loads((res.text or "{}").strip())
    extracted = str(parsed.get("extractedText") or "").strip()
    return {
        "text": extracted,
        "unreadable": bool(parsed.get("unreadable")) or not extracted,
        "reason": parsed.get("reason"),
    }


def extract_text_from_pdf_with_gemini(raw_bytes: bytes) -> list[str]:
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
    res = _run_with_fallback(
        "vision",
        lambda client, model: client.models.generate_content(
            model=model,
            contents=[
                types.Part.from_bytes(data=raw_bytes, mime_type="application/pdf"),
                (
                    "Extrais le contenu textuel page par page de ce document PDF de cours universitaire. "
                    "Retourne un tableau JSON de chaînes (une chaîne par page, y compris une chaîne vide par page blanche)."
                ),
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=schema,
            ),
        ),
    )
    parsed = json.loads((res.text or '{"pages":[]}').strip())
    return [str(p).strip() for p in (parsed.get("pages") or [])]


def transcribe_audio_note(raw_bytes: bytes, mime_type: str) -> str:
    res = _run_with_fallback(
        "audio",
        lambda client, model: client.models.generate_content(
            model=model,
            contents=[
                types.Part.from_bytes(data=raw_bytes, mime_type=mime_type),
                "Transcris fidèlement cette note vocale de cours universitaire en français avec une ponctuation claire.",
            ],
        ),
    )
    return (res.text or "").strip()


def answer_grounded_question(
    question: str,
    chunks: list[dict[str, Any]],
) -> dict[str, Any]:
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
    res = _run_with_fallback(
        "text",
        lambda client, model: client.models.generate_content(
            model=model,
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
        ),
    )
    parsed = json.loads((res.text or "{}").strip())
    valid_ids = {c["id"] for c in chunks}
    verified = list(dict.fromkeys(cid for cid in (parsed.get("citedChunkIds") or []) if isinstance(cid, str) and cid in valid_ids))
    if parsed.get("outOfScope") or not verified or not str(parsed.get("answer") or "").strip():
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
                        "prerequisites": types.Schema(
                            type=types.Type.ARRAY, items=types.Schema(type=types.Type.STRING)
                        ),
                    },
                    required=["term", "definition", "prerequisites"],
                ),
            ),
        },
        required=["keyPoints", "definitions"],
    )
    res = _run_with_fallback(
        "text",
        lambda client, model: client.models.generate_content(
            model=model,
            contents=f"Cours : {course_title}\n\nExtraits du cours :\n{chunks_text[:24000]}",
            config=types.GenerateContentConfig(
                system_instruction=(
                    "Synthétise ce cours universitaire en français uniquement à partir des extraits fournis. "
                    "Fournis 4 à 6 points clés précis et 3 à 6 définitions essentielles à retenir. "
                    "Pour chaque définition, indique dans prerequisites les termes exacts des autres "
                    "définitions nécessaires à sa compréhension. Utilise [] sans prérequis et évite les cycles."
                ),
                response_mime_type="application/json",
                response_schema=schema,
            ),
        ),
    )
    parsed = json.loads((res.text or "{}").strip())
    return {
        "keyPoints": (parsed.get("keyPoints") or [])[:6],
        "definitions": (parsed.get("definitions") or [])[:6],
    }


def generate_quiz(
    course_title: str,
    chunks: list[dict[str, Any]],
    allowed_terms: list[str],
    count: int,
) -> list[dict[str, Any]]:
    sources = {f"S{i}": c for i, c in enumerate(chunks[:20], 1)}
    context = "\n\n".join(f"[{ref}]\n{c['textContent']}" for ref, c in sources.items())
    focus_hint = (
        f"Utilise uniquement ces valeurs exactes pour notionTag et couvre chacune si possible : {', '.join(allowed_terms)}."
        if allowed_terms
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
                        "notionTag": types.Schema(type=types.Type.STRING, enum=allowed_terms or None),
                        "sourceRef": types.Schema(type=types.Type.STRING, enum=list(sources)),
                    },
                    required=[
                        "prompt",
                        "options",
                        "correctIndex",
                        "explanation",
                        "notionTag",
                        "sourceRef",
                    ],
                ),
            )
        },
        required=["questions"],
    )
    res = _run_with_fallback(
        "text",
        lambda client, model: client.models.generate_content(
            model=model,
            contents=(
                f"Cours : {course_title}\n{focus_hint}\n"
                f"Génère exactement {count} questions QCM à 4 choix.\n\nContenu du cours :\n{context}"
            ),
            config=types.GenerateContentConfig(
                system_instruction=(
                    "Crée des QCM universitaires rigoureux en français basés exclusivement sur les extraits fournis. "
                    "Chaque question doit avoir exactement 4 options distinctes, un correctIndex entre 0 et 3, "
                    "une explication pédagogique courte, un seul notionTag et le sourceRef de l’extrait utilisé."
                ),
                response_mime_type="application/json",
                response_schema=schema,
            ),
        ),
    )
    parsed = json.loads((res.text or '{"questions":[]}').strip())
    items = []
    for q in parsed.get("questions") or []:
        options = q.get("options") or []
        source = sources.get(q.get("sourceRef"))
        tag = str(q.get("notionTag") or "").strip()
        if not source or not tag or (allowed_terms and tag not in allowed_terms):
            continue
        if not isinstance(options, list) or len(options) != 4 or q.get("correctIndex") not in range(4):
            continue
        options = [str(o).strip() for o in options]
        if not all(options) or len(set(options)) != 4 or not q.get("prompt"):
            continue
        items.append({
            "prompt": q["prompt"], "options": options, "correctIndex": q["correctIndex"],
            "explanation": str(q.get("explanation") or ""), "notionTag": tag,
            "sourceLabel": f"{source['docName']} · p. {source['pageNumber']}",
        })
    return items[:count]


def generate_flashcards(course_title: str, chunks_text: str, terms: list[str]) -> list[dict[str, str]]:
    schema = types.Schema(
        type=types.Type.OBJECT,
        properties={
            "cards": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "question": types.Schema(type=types.Type.STRING),
                        "notionTag": types.Schema(type=types.Type.STRING, enum=terms or None),
                        "answer": types.Schema(type=types.Type.STRING),
                        "sourceLabel": types.Schema(type=types.Type.STRING),
                    },
                    required=["question", "answer", "sourceLabel", "notionTag"],
                ),
            )
        },
        required=["cards"],
    )
    res = _run_with_fallback(
        "text",
        lambda client, model: client.models.generate_content(
            model=model,
            contents=f"Cours : {course_title}\n\nExtraits :\n{chunks_text[:16000]}",
            config=types.GenerateContentConfig(
                system_instruction=(
                    'Génère 4 à 6 fiches de révision (question courte au recto, réponse précise au verso, '
                    'une notionTag par fiche, sourceLabel ex: "Chap. 3 • p.12") en français, strictement à partir du contenu fourni.'
                ),
                response_mime_type="application/json",
                response_schema=schema,
            ),
        ),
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
    res = _run_with_fallback(
        "text",
        lambda client, model: client.models.generate_content(
            model=model,
            contents=f"Cours : {course_title}\nNotions faibles détectées : {', '.join(weak_notions)}",
            config=types.GenerateContentConfig(
                system_instruction=(
                    "Génère une liste de recommandations de révision priorisées en français "
                    "pour les notions faibles détectées."
                ),
                response_mime_type="application/json",
                response_schema=schema,
            ),
        ),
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
