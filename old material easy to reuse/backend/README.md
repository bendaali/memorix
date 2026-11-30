# DiaBuddy Backend

FastAPI implementation of DiaBuddy V1 API contract.

## Run

```bash
# from repo root
docker compose up -d postgres redis qdrant

# from backend/
pip install -e .[dev]
python -m alembic upgrade head
uvicorn app.main:app --reload --reload-exclude '.cache/*'
```

## Demo Web Console

After starting the API, open:

- `http://127.0.0.1:8000/demo`

This page now acts as the guided patient demo:

- TOTP signup/login with QR flow
- patient context form
- glucose image upload -> OCR -> parsed reading storage
- conversation-scoped voice turns
- uploaded audio -> ASR -> chat -> streamed TTS flow
- browser speech fallback when ElevenLabs is unavailable

## Env vars

- `DIABUDDY_ENV` (`dev`|`staging`|`prod`)
- `DIABUDDY_JWT_SECRET`
- `DIABUDDY_JWT_ALG` (default `HS256`)
- `DIABUDDY_ACCESS_TOKEN_MINUTES` (default `30`)
- `DIABUDDY_REFRESH_TOKEN_MINUTES` (default `43200`)
- `DIABUDDY_AUTH_CHALLENGE_TTL_MINUTES` (default `5`)
- `DIABUDDY_TOTP_ISSUER` (default `DiaBuddy`)
- `DIABUDDY_TOTP_VALID_WINDOW` (default `1`)
- `DIABUDDY_ADMIN_PHONE` (default `+21695532551`)
- `DIABUDDY_WEB_ADMIN_URL` (default `http://127.0.0.1:3000`)
- `DIABUDDY_CORS_ORIGINS` (comma-separated origins)
- `DIABUDDY_DATABASE_URL` (default `postgresql+psycopg://diabuddy:diabuddy@localhost:5432/diabuddy`)
- `DIABUDDY_REDIS_URL` (default `redis://localhost:6379/0`)
- `DIABUDDY_USE_REDIS` (`true`|`false`)
- `DIABUDDY_QDRANT_URL` (default `http://localhost:6333`)
- `DIABUDDY_QDRANT_API_KEY`
- `DIABUDDY_QDRANT_COLLECTION_V2` (default `medical_corpus_v2`)
- `DIABUDDY_QDRANT_ACTIVE_COLLECTION` (default `medical_corpus_v2`)
- `DIABUDDY_RAG_CORPUS_PATH` (default `../Pacte`)
- `DIABUDDY_RAG_EMBEDDING_MODEL` (default `gemini-embedding-001`)
- `DIABUDDY_RAG_MIN_SCORE` (default `0.45`)
- `DIABUDDY_RAG_MIN_RESULTS` (default `1`)
- `DIABUDDY_RAG_CHUNK_CHARS` (default `900`)
- `DIABUDDY_RAG_CHUNK_OVERLAP` (default `150`)
- `DIABUDDY_RAG_OCR_LANGS` (default `fra+ara`)
- `DIABUDDY_RAG_AI_ENRICHMENT` (`true`|`false`)
- `DIABUDDY_DEMO_SOURCE_PROPOSAL_ENABLED` (`true`|`false`)
- `GOOGLE_AI_API_KEY`
- `GOOGLE_AI_MODEL` (default `gemini-3.1-flash-lite-preview`)
- `ELEVENLABS_API_KEY`
- `ELEVENLABS_VOICE_ID` (default `JBFqnCBsd6RMkjVDRZzb`)
- `ELEVENLABS_FREE_TIER_VOICE_ID` (default `JBFqnCBsd6RMkjVDRZzb`)
- `ELEVENLABS_MODEL_ID` (default `eleven_v3`)
- `ELEVENLABS_APPLY_TEXT_NORMALIZATION` (default `on`)
- `DIABUDDY_ASR_MODE` (`hf_api`|`local`, default `hf_api`)
- `DIABUDDY_ASR_LOCAL_CACHE_DIR` (default `/home/aziz/.cache/diabuddy-asr`)
- `DIABUDDY_ASR_ALLOW_HOSTED_FALLBACK`
- `DIABUDDY_ASR_PREWARM`
- `HF_API_TOKEN`

## Migrations

```bash
python -m alembic upgrade head
python -m alembic downgrade -1
```

## Integration Tests (Docker Stack)

Run these against local `postgres` + `redis` + `qdrant` containers:

```bash
DIABUDDY_RUN_DOCKER_INTEGRATION=true \
DIABUDDY_DATABASE_URL=postgresql+psycopg://diabuddy:diabuddy@localhost:5432/diabuddy \
DIABUDDY_REDIS_URL=redis://localhost:6379/0 \
DIABUDDY_QDRANT_URL=http://localhost:6333 \
python -m pytest -m integration -q
```

## RAG Ingestion (Pacte -> PostgreSQL + Qdrant)

```bash
# preview discovered files
python -m app.rag.cli --source-path ../Pacte --preview

# run ingestion (legacy json + pdf)
python -m app.rag.cli \
  --source-path ../Pacte \
  --trust-tier bronze \
  --clinical-grade-default B
```

Admin API endpoints:

- `POST /v1/admin/rag/ingestions`
- `GET /v1/admin/rag/ingestions/{run_id}`
- `GET /v1/admin/rag/documents`
- `GET /v1/admin/rag/sources?status=pending|approved|rejected`
- `POST /v1/admin/rag/sources/{source_id}/approve`
- `POST /v1/admin/rag/sources/{source_id}/reject`
- `POST /v1/chat/source-feedback`

Glucose OCR endpoint:

- `POST /v1/glucose/photo-ocr`
  - accepts either `raw_text` or `image_base64`
  - extracts glucose values in `mg/dL` or `mmol/L`
  - stores the parsed reading as `source=photo-ocr`
  - uses RapidOCR plus a meter-specific 7-segment parser
  - if the OCR runtime fails to initialize, returns a clean `503` instead of crashing

## Local ASR Mode (SalahZa SpeechBrain)

If you want `SalahZa/Tunisian_Automatic_Speech_Recognition` locally, install local ASR deps and switch mode:

```bash
sudo apt-get update
sudo apt-get install -y libsndfile1
pip install -e .[asr-local]
```

In `backend/.env`:

```env
DIABUDDY_ASR_MODE=local
HF_ASR_MODEL=SalahZa/Tunisian_Automatic_Speech_Recognition
DIABUDDY_ASR_LOCAL_CACHE_DIR=/home/aziz/.cache/diabuddy-asr
```

Notes:

- first local run downloads model weights to cache (can take time)
- once cached, SalahZa stays on disk and is reused on startup
- `HF_API_TOKEN` is not required in `local` mode
- if local load/inference fails and `HF_API_TOKEN` is set, backend auto-falls back to HF hosted inference for the same model

## ElevenLabs free-tier note

If your configured `ELEVENLABS_VOICE_ID` is a Voice Library voice, ElevenLabs free-tier API calls can fail with `paid_plan_required`.
The backend now retries `eleven_v3` automatically with a free-tier-compatible default voice (`ELEVENLABS_FREE_TIER_VOICE_ID`, default `JBFqnCBsd6RMkjVDRZzb`).
