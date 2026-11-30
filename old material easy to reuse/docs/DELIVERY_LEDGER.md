## Full Detailed Plan

### 1) Product Scope (MVP V1, 3 months, Android-first)
- Primary client: Android app for diabetic users (Type 1 and Type 2), caregivers supported via web companion.
- Target outcomes:
  - Daily glycemic follow-up and risk reduction.
  - Ramadan-safe mode with conservative clinical behavior.
  - Tunisian dialect-first conversational coaching.
  - Motivation uplift through opt-in gamification.
- Out of scope V1:
  - Full iOS app.
  - CGM proprietary integrations.
  - Advanced treatment personalization automation.

### 2) Functional Modules
- Glycemia Tracking:
  - Reading ingestion (manual and OCR text extraction pipeline entrypoint).
  - Time-window framing: `SUHOOR_PRE`, `FASTING_DAY`, `IFTAR`.
  - Detection: hypo/hyper + trend.
- Ramadan Risk Module:
  - Risk score from glucose + symptom stream + repeated-red patterns.
  - Critical recommendation to interrupt fasting when severe risk is detected.
- Nutrition Module:
  - Tunisian dishes risk model.
  - Portion and safer-alternative recommendations.
- Intelligent Reminders:
  - Medication/insulin/glucose/meal reminder APIs.
  - Ramadan-aware scheduling metadata (`fasting_adjusted`).
- Conversational AI:
  - TN/AR/FR support.
  - Guardrails (non-judgmental tone, no unsafe treatment edits).
  - Emotion and speech-style tags for ElevenLabs voice rendering.
  - Duolingo-like speaking animations for chatbot turns (listening/thinking/talking states).
- Gamification:
  - Points/badges/weekly events.
  - Leaderboard pseudonymized and opt-in.
- Audit and Quality:
  - Prompt event logging with pseudonymized trace fields.
  - Quality incident listing endpoint for admin workflow.

### 3) Public API Contract (Implemented in backend)
- Auth:
  - `POST /v1/auth/totp/setup`
  - `POST /v1/auth/totp/verify`
  - `POST /v1/auth/token/refresh`
  - `POST /v1/auth/logout`
- Glucose:
  - `POST /v1/glucose/readings`
  - `GET /v1/glucose/readings`
  - `GET /v1/glucose/insights?window=suhoor|day|iftar`
  - `POST /v1/glucose/photo-ocr`
- Ramadan:
  - `POST /v1/ramadan/symptoms`
  - `GET /v1/ramadan/risk-evaluation`
- Nutrition:
  - `POST /v1/nutrition/analyze-meal`
  - `GET /v1/nutrition/recommendations`
- Chat:
  - POST /v1/chat/messages
  - POST /v1/chat/source-feedback
  - POST /v1/chat/voice/transcribe
  - POST /v1/chat/voice/synthesize
- Reminders:
  - `GET /v1/reminders`
  - `POST /v1/reminders`
  - `PATCH /v1/reminders/{id}`
- Gamification:
  - `GET /v1/gamification/profile`
  - `GET /v1/gamification/leaderboard`
  - `POST /v1/gamification/events/weekly`
- Audit/Ops:
  - POST /v1/audit/prompt-event
  - GET /v1/admin/quality-incidents
  - POST /v1/admin/rag/ingestions
  - GET /v1/admin/rag/ingestions/{run_id}
  - GET /v1/admin/rag/documents
  - GET /v1/admin/rag/sources?status=pending|approved|rejected
  - POST /v1/admin/rag/sources/{source_id}/approve
  - POST /v1/admin/rag/sources/{source_id}/reject

### 4) Core Types
- `RiskLevel = GREEN|AMBER|RED`
- `FastingWindow = SUHOOR_PRE|FASTING_DAY|IFTAR`
- `Language = TN|AR|FR`
- `PromptAuditEvent` fields:
  - `timestamp_utc`
  - `user_pseudo_id`
  - `input_lang`
  - `model_used`
  - `rag_sources`
  - `guardrails_triggered`
  - `clinical_action`

### 5) Architecture & Deployment
- Backend:
  - FastAPI + Pydantic v2 + JWT access/refresh flow.
  - SQLAlchemy persistence layer with migration support (Alembic).
  - Redis-backed distributed state for auth challenges/refresh/rate-limit with fallback.
  - Service modules: risk engine, guardrails, Qdrant-enabled RAG, LLM orchestration, audit service.
- Data & AI:
  - Production target: PostgreSQL + Redis + Qdrant.
  - RAG sources modeled with reliability metadata and locale/topic filters.
  - If RAG evidence insufficient, response marks need for external trusted source.
- Infra:
  - Docker Compose local stack (`postgres`, `redis`, `qdrant`).
  - Kubernetes manifests for backend deployment/service/ingress.
  - GitHub Actions CI for backend tests.

### 6) Security & Compliance Baseline
- Secrets never embedded in client code.
- JWT with short-lived access and separate refresh token.
- Bearer auth required on protected routes.
- Guardrail policies:
  - No guilt-inducing language.
  - No autonomous treatment changes.
  - Conservative fasting interruption recommendation on severe risk.
- Logging and audit fields structured for pseudonymized traceability.

### 7) Android and Web Companion Foundations
- Android implemented primitives:
  - Device low-spec detector and runtime profile toggles (`LOW/MID/HIGH`).
  - Notification channels (`critical`, `reminder`, `motivation`).
  - Design tokens from provided visual language.
  - Emotion formatter for ElevenLabs directive shaping.
  - Compose app shell + navigation + Worker scheduling + Firebase messaging service.
- Web admin scaffold:
  - Next.js workspace initialized with minimal landing page and scripts.

### 8) Delivery Phases
- Phase A (current): foundational scaffolding and contract-first backend.
- Phase B: persistent data layer and async jobs.
- Phase C: provider integrations (Google AI, ElevenLabs, ASR server runtime).
- Phase D: clinical validation, load/security hardening, controlled pilot.
### 9) Current Verified State
- Canonical workspace synchronized from Windows implementation into WSL while preserving WSL authoritative docs and palette token files.
- Auth implementation and contract are aligned to authenticator-app TOTP + local PIN (`/v1/auth/totp/setup`, `/v1/auth/totp/verify`, `/v1/auth/token/refresh`, `/v1/auth/logout`).
- Android chatbot now includes Rive integration with safe Compose fallback and animation asset placeholder pipeline in `app/src/main/assets/animations/`.
- Android wrapper and CI workflows are present (`android-ci`, `backend-ci`, `backend-integration`).
- PostgreSQL/Redis/Qdrant docker stack remains the local backend baseline.
- Chat now supports persisted `chat_messages` plus additive `chat_conversations` for conversation-scoped history and `/v1/chat/voice/turn`.
- Backend demo is now a guided TOTP + patient-context + voice-turn surface with browser speech fallback when ElevenLabs API audio is unavailable.
- `web-admin` now builds successfully on patched Next.js (`15.5.9`) and is wired to admin auth, dashboard summary, incidents, audit events, RAG runs, sources, documents, and chunks.
- Local SalahZa ASR assets now use a persistent cache path (`/home/aziz/.cache/diabuddy-asr`) so downloaded models stay on disk across restarts; local dev prewarm is disabled in `.env` to avoid blocking startup.

### 10) Gap Analysis vs First Prompt
- Security hardening still pending for production bar: secrets governance completion, WAF policy execution tests, and broader abuse simulation.
- Clinical and localization test matrices are still pending (`QA-CLINICAL-020`, `QA-LOCALIZATION-021`).
- Low-spec and instrumentation validation are still pending despite runtime profile logic being implemented (`QA-LOWSPEC-022`).
- Refresh token flow remains partially hardened and needs rotation/replay-resistance strengthening.
- Web admin remains scaffold-level relative to operational ambitions in first prompt.

### 11) RAG V2 Implementation State (2026-02-22)
- Added ingestion/governance persistence with dedicated tables: rag_ingestion_runs, rag_documents, rag_chunks, source_registry, source_approval_events, chat_source_feedback.
- Added backend ingestion engine under backend/app/rag/ (legacy JSON import + PDF extraction/OCR fallback hooks + chunking + Qdrant upsert).
- Replaced prototype hash-based retrieval with Qdrant-backed retrieval in medical_corpus_v2, dual-query language flow (FR/AR), and evidence sufficiency scoring.
- Added admin governance APIs for ingestion runs and source approval/rejection, and chat feedback endpoint for demo source suitability.
- Added CI secret scanning workflow and removed hardcoded keys from Pacte/Qdrant prototype scripts.

## Master Checklist

| id | type | priority | owner | status | tests | release |
|---|---|---|---|---|---|---|
| FEAT-API-001 | feature | P0 | backend | done | `backend/tests/test_api_contract.py` | V1 |
| FEAT-AUTH-TOTP-002 | feature | P0 | backend | done | auth flow in API contract test | V1 |
| FEAT-GLUCOSE-003 | feature | P0 | backend | done | API + risk engine tests | V1 |
| FEAT-RAMADAN-RISK-004 | feature | P0 | backend | done | manual + upcoming clinical scenario tests | V1 |
| FEAT-NUTRITION-005 | feature | P1 | backend | done | endpoint smoke tests pending expansion | V1 |
| FEAT-CHAT-006 | feature | P0 | ai-backend | done | `backend/tests/test_api_contract.py::test_chat_message_contract` | V1 |
| FEAT-CHAT-ANIM-034 | feature | P1 | android/design | done | Rive + fallback chatbot speaking states wired; runtime validation pending low-spec device | V1 |
| FEAT-VOICE-007 | feature | P1 | ai-backend | done | dry-run and live provider paths implemented | V1 |
| FEAT-REMINDERS-008 | feature | P1 | backend | done | endpoint smoke tests pending | V1 |
| FEAT-GAMIFICATION-009 | feature | P1 | backend | done | endpoint smoke tests pending | V1 |
| FEAT-AUDIT-010 | feature | P0 | backend | done | manual verification + CI pending extension | V1 |
| FEAT-ANDROID-LOWSPEC-011 | feature | P0 | android | done | unit tests pending | V1 |
| FEAT-ANDROID-NOTIF-012 | feature | P1 | android | done | instrumentation tests pending | V1 |
| FEAT-DESIGN-TOKENS-013 | feature | P1 | android/design | done | visual QA pending | V1 |
| FEAT-WEB-ADMIN-014 | feature | P2 | web | done | `cd web-admin && npm run build` (WSL Node 20) | V1 |
| OPS-INFRA-015 | function | P0 | devops | done | manifest lint pending | V1 |
| OPS-CI-016 | function | P0 | devops | done | GitHub Actions run on push/PR | V1 |
| OPS-ANDROID-CI-035 | function | P1 | devops/android | done | `.github/workflows/android-ci.yml` wrapper debug build | V1 |
| FEAT-DB-MIG-025 | feature | P0 | backend | done | `python -m pytest -q` + `alembic` files created | V1 |
| FEAT-REDIS-026 | feature | P0 | backend | done | middleware/auth runtime path validated by tests | V1 |
| QA-BACKEND-INTEG-036 | function | P1 | backend | done | `pytest -m integration -q` + `.github/workflows/backend-integration.yml` | V1 |
| FEAT-QDRANT-027 | feature | P1 | ai-backend | done | fallback path covered, Qdrant live path runtime | V1 |
| FEAT-GEMINI-028 | feature | P1 | ai-backend | done | provider fallback tested via no-key mode | V1 |
| FEAT-ELEVEN-029 | feature | P1 | ai-backend | done | dry-run payload + live call path implemented | V1 |
| FEAT-ASR-030 | feature | P1 | ai-backend | done | hint and HF inference paths implemented | V1 |
| FEAT-ANDROID-COMPOSE-031 | feature | P0 | android | done | source-level review, build pending local SDK | V1 |
| FEAT-ANDROID-WORKER-032 | feature | P1 | android | done | source-level review, runtime test pending device | V1 |
| FEAT-ANDROID-FCM-033 | feature | P1 | android | done | source-level review, Firebase env pending | V1 |
| FEAT-RAG-037 | feature | P0 | ai-backend | done | backend/tests/test_api_contract.py::test_admin_rag_ingestion_contract | V1 |
| FEAT-RAG-GOV-038 | feature | P0 | ai-backend | done | admin source governance routes + role checks covered in API contract tests | V1 |
| FEAT-RAG-DUAL-039 | feature | P0 | ai-backend | done | test_chat_message_contract validates evidence and retrieval metadata fields | V1 |
| OPS-SECRET-SCAN-040 | function | P0 | security/devops | done | .github/workflows/secret-scan.yml | V1 |
| QA-RAG-EVAL-041 | function | P1 | qa-ai | pending | FR/AR offline retrieval benchmark thresholds pending | V1 |
| SEC-SECRETS-017 | function | P0 | security | in_progress | policy and IaC checks pending | V1 |
| SEC-RATE-LIMIT-018 | feature | P0 | backend | done | middleware validation + tests | V1 |
| SEC-WAF-019 | function | P1 | devops | pending | Cloud Armor policy tests pending | V1 |
| QA-CLINICAL-020 | function | P0 | qa-clinical | pending | threshold matrix tests pending | V1 |
| QA-LOCALIZATION-021 | function | P1 | qa | pending | TN/AR/FR copy tests pending | V1 |
| QA-LOWSPEC-022 | function | P1 | android-qa | pending | device matrix pending | V1 |
| BUG-TRIAGE-023 | bug | P1 | all | pending | centralized bug board setup pending | V1 |
| FUNC-DELIVERY-LEDGER-024 | function | P0 | pm/tech | done | structure validated manually | V1 |

## Advancement Log (Timestamped)

- `2026-02-18T14:05:42.1598954Z` | author: codex | action: Repository bootstrap started from empty workspace | files: root directories | result: monorepo structure created | risk_remaining: none.
- `2026-02-18T14:06:00.0000000Z` | author: codex | action: Added root hygiene files (`.gitignore`, `README`, `docker-compose`) | files: `.gitignore`, `README.md`, `docker-compose.yml` | result: local stack and onboarding baseline ready | risk_remaining: runtime secrets still required.
- `2026-02-18T14:06:30.0000000Z` | author: codex | action: Implemented backend packaging and core modules | files: `backend/pyproject.toml`, `backend/app/core/*`, `backend/app/dependencies.py`, `backend/app/schemas/common.py` | result: config/security/types ready | risk_remaining: production secret rotation and IAM not yet wired.
- `2026-02-18T14:06:55.0000000Z` | author: codex | action: Implemented service layer (store, risk engine, guardrails, RAG, LLM orchestration, audit) | files: `backend/app/services/*` | result: domain logic available for all target endpoints | risk_remaining: persistent DB and external AI providers pending.
- `2026-02-18T14:07:20.0000000Z` | author: codex | action: Implemented all V1 API routers and route aggregation | files: `backend/app/api/v1/*`, `backend/app/main.py` | result: contract endpoints available | risk_remaining: some route-level auth/role policies need expansion.
- `2026-02-18T14:07:40.0000000Z` | author: codex | action: Added backend tests for health/auth/glucose + risk engine | files: `backend/tests/test_api_contract.py`, `backend/tests/test_risk_engine.py` | result: initial validation suite ready | risk_remaining: coverage incomplete for all modules.
- `2026-02-18T14:07:50.0000000Z` | author: codex | action: Ran static compile validation (`python -m compileall app`) | files: `backend/app/*` | result: Python modules compile successfully | risk_remaining: runtime integration checks still needed.
- `2026-02-18T14:07:55.0000000Z` | author: codex | action: Installed backend dependencies (`pip install -e .[dev]`) | files: `backend/pyproject.toml` dependency graph | result: dev/test environment prepared | risk_remaining: lockfile and reproducible builds pending.
- `2026-02-18T14:08:05.0000000Z` | author: codex | action: Executed test suite (`python -m pytest -q`) | files: `backend/tests/*` | result: 4 tests passed | risk_remaining: broader integration/security/load tests pending.
- `2026-02-18T14:08:07.5703194Z` | author: codex | action: Updated ignore rules for packaging artifacts | files: `.gitignore` | result: `*.egg-info` excluded from version control | risk_remaining: cleanup automation for local artifacts pending.
- `2026-02-18T14:08:20.0000000Z` | author: codex | action: Added Android foundational runtime/design/notification/chat classes | files: `mobile-android/app/src/main/java/com/diabuddy/**`, `mobile-android/app/src/main/res/values/colors.xml`, `mobile-android/README.md` | result: low-spec and design policy implemented at code level | risk_remaining: full app wiring and Compose screens pending.
- `2026-02-18T14:08:40.0000000Z` | author: codex | action: Added web admin scaffold | files: `web-admin/*` | result: companion portal workspace initialized | risk_remaining: RBAC/auth integration pending.
- `2026-02-18T14:09:00.0000000Z` | author: codex | action: Added infra and CI templates | files: `infra/gcp/README.md`, `infra/k8s/*`, `.github/workflows/backend-ci.yml` | result: deployment baseline and CI pipeline prepared | risk_remaining: environment-specific values not configured.
- `2026-02-18T14:09:20.0000000Z` | author: codex | action: Created and populated structured delivery ledger | files: `docs/DELIVERY_LEDGER.md` | result: plan/checklist/advancement structure enforced | risk_remaining: log retention policy automation pending.
- `2026-02-18T14:10:00.0000000Z` | author: codex | action: Added API security and abuse protections | files: `backend/app/core/middleware.py`, `backend/app/main.py`, `backend/app/core/config.py` | result: security headers + rate limiting middleware active | risk_remaining: distributed rate limiting with Redis pending.
- `2026-02-18T14:10:14.5725114Z` | author: codex | action: Re-ran backend tests after security middleware integration | files: `backend/tests/test_api_contract.py` | result: 4 tests passed | risk_remaining: dedicated rate-limit stress tests pending.
- `2026-02-18T14:10:20.0000000Z` | author: codex | action: Added environment template for secure local setup | files: `backend/.env.example` | result: required runtime vars documented without leaking secrets | risk_remaining: secret manager sync automation pending.
- `2026-02-18T14:10:30.0000000Z` | author: codex | action: Attempted workspace cleanup for generated caches/artifacts | files: `backend/**/__pycache__`, `backend/diabuddy_backend.egg-info` | result: blocked by execution policy (no delete command allowed) | risk_remaining: local generated artifacts remain present.
- `2026-02-18T14:20:00.0000000Z` | author: codex | action: Added SQLAlchemy persistence layer and schema models | files: `backend/app/db/*`, `backend/app/services/repository.py` | result: in-memory store replaced by relational persistence | risk_remaining: production DB pooling/HA tuning pending.
- `2026-02-18T14:23:00.0000000Z` | author: codex | action: Migrated API routers to DB + Redis-backed state | files: `backend/app/api/v1/auth.py`, `backend/app/api/v1/glucose.py`, `backend/app/api/v1/ramadan.py`, `backend/app/api/v1/reminders.py`, `backend/app/api/v1/gamification.py`, `backend/app/api/v1/chat.py`, `backend/app/api/v1/audit.py`, `backend/app/integrations/redis_store.py` | result: contract preserved with persistent storage | risk_remaining: Redis HA and key eviction policies pending.
- `2026-02-18T14:25:00.0000000Z` | author: codex | action: Added Alembic migration system and initial schema revision | files: `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/versions/20260218_01_init_schema.py` | result: deterministic migration path established | risk_remaining: migration CI gate and rollback playbook pending.
- `2026-02-18T14:27:00.0000000Z` | author: codex | action: Wired provider integrations (Gemini, Qdrant, ElevenLabs, HF ASR, trusted external fallback) | files: `backend/app/integrations/google_ai.py`, `backend/app/integrations/elevenlabs.py`, `backend/app/integrations/asr_hf.py`, `backend/app/services/rag_service.py`, `backend/app/services/external_sources.py`, `backend/app/services/llm_orchestrator.py` | result: real provider paths active with safe fallbacks | risk_remaining: staging credentials and latency budget validation pending.
- `2026-02-18T14:30:00.0000000Z` | author: codex | action: Implemented Android app shell with Compose + WorkManager + Firebase messaging | files: `mobile-android/settings.gradle.kts`, `mobile-android/build.gradle.kts`, `mobile-android/app/build.gradle.kts`, `mobile-android/app/src/main/**` | result: Android foundation now runnable as full project scaffold | risk_remaining: local SDK build verification and Firebase config pending.
- `2026-02-18T14:32:00.0000000Z` | author: codex | action: Fixed packaging/test issues after DB migration | files: `backend/pyproject.toml`, `backend/app/main.py` | result: editable install restored and DB initialized via lifespan | risk_remaining: cross-environment startup parity checks pending.
- `2026-02-18T14:34:37.1936390Z` | author: codex | action: Final validation run completed | files: `backend/tests/*` | result: `python -m pytest -q` => 4 passed | risk_remaining: integration and load test suites still to be added.
- `2026-02-18T14:35:20.0000000Z` | author: codex | action: Added chat contract coverage test and reran test suite | files: `backend/tests/test_api_contract.py` | result: `python -m pytest -q` => 5 passed | risk_remaining: provider live-key integration tests pending.
- `2026-02-18T14:36:00.0000000Z` | author: codex | action: Updated Android documentation for new project scaffold | files: `mobile-android/README.md` | result: build guidance documented | risk_remaining: Gradle wrapper still pending.
- `2026-02-18T14:36:55.3121810Z` | author: codex | action: Refreshed delivery ledger continuity state | files: `docs/DELIVERY_LEDGER.md` | result: checklist/next-steps synchronized with current implementation | risk_remaining: continue updating this section every prompt.
- `2026-02-20T20:41:15.7515140Z` | author: codex | action: Updated continuity priorities for auth hardening and chatbot speaking animations | files: `docs/DELIVERY_LEDGER.md` | result: SMS-specific auth wording removed and Duolingo-like chat animation requirement added to scope/checklist | risk_remaining: animation spec details and implementation tasks pending.
- `2026-02-20T20:49:58.4082915Z` | author: codex | action: Migrated authentication contract from OTP to authenticator-app TOTP and aligned default DB to PostgreSQL | files: `backend/app/api/v1/auth.py`, `backend/app/core/config.py`, `backend/app/db/models.py`, `backend/app/services/repository.py`, `backend/tests/test_api_contract.py`, `backend/.env.example`, `backend/README.md`, `backend/alembic/versions/20260220_02_totp_auth.py`, `docs/DELIVERY_LEDGER.md` | result: TOTP setup/verify endpoints active and SQLite default removed from backend config/docs | risk_remaining: production backup-factor/recovery-code flow still pending.



- `2026-02-21T21:38:21.2582304Z` | author: codex | action: Mirrored Windows implementation snapshot into WSL canonical workspace with artifact exclusions and protected-file backup/restore | files: `.github/workflows/*`, `backend/tests/test_integration_docker_stack.py`, `mobile-android/gradle/wrapper/*`, `mobile-android/gradlew*`, `mobile-android/app/src/main/assets/animations/*` | result: implementation deltas synchronized while preserving WSL docs/palette authority | risk_remaining: post-sync doc normalization and validation still required.
- `2026-02-21T21:38:21.2807629Z` | author: codex | action: Normalized planning baselines and corrected canonical docs contracts | files: `docs/plan.md`, `docs/firstprompt.md` | result: append-only plan log established, first prompt deduplicated/UTF-8 normalized, and auth/API language aligned to TOTP baseline | risk_remaining: none for documentation baseline integrity.
- `2026-02-21T21:38:21.2945948Z` | author: codex | action: Reconciled delivery ledger structure/checklist with post-sync repository reality | files: `docs/DELIVERY_LEDGER.md` | result: non-structured trailing blocks removed, verified/gap subsections integrated, and missing CI/integration checklist rows restored | risk_remaining: execution of remaining pending QA/security tickets.

- `2026-02-21T21:41:06.2501316Z` | author: codex | action: Completed post-sync verification pass (hash delta, workflow presence, backend tests with local temp sqlite path) | files: `docs/DELIVERY_LEDGER.md`, `.github/workflows/*`, `backend/tests/*` | result: sync integrity confirmed (only expected docs/palette divergence), workflows present, and `pytest -q` passed (`5 passed, 3 skipped`) using temp sqlite DB path | risk_remaining: default UNC sqlite test path can still lock on this host setup.



- 2026-02-22T22:34:00.0000000Z | author: codex | action: Implemented RAG v2 persistence and migration layer | files: backend/app/db/models.py, backend/alembic/versions/20260222_03_rag_pipeline.py, backend/app/services/repository.py | result: ingestion/source governance lifecycle now persisted in PostgreSQL-compatible schema | risk_remaining: historical data backfill policy still pending.
- 2026-02-22T22:47:00.0000000Z | author: codex | action: Added ingestion pipeline and retrieval rewrite for FR/AR medical RAG | files: backend/app/rag/*, backend/app/services/rag_service.py, backend/app/services/rag_embedding.py, backend/app/services/source_governance.py | result: Pacte-to-Qdrant flow, dual-language retrieval metadata, and evidence sufficiency path implemented | risk_remaining: production retrieval quality benchmark not yet signed off.
- 2026-02-22T23:02:00.0000000Z | author: codex | action: Added admin RAG APIs, chat source feedback API, and secret-scan CI workflow | files: backend/app/api/v1/rag_admin.py, backend/app/api/v1/chat.py, backend/app/api/v1/router.py, .github/workflows/secret-scan.yml | result: admin-gated whitelist workflow and demo source feedback loop enabled | risk_remaining: RBAC expansion for caregiver/admin split remains pending.
- 2026-02-22T23:12:00.0000000Z | author: codex | action: Validated backend after RAG changes and sanitized Pacte prototype keys | files: backend/tests/test_api_contract.py, backend/README.md, backend/.env.example, Pacte/Qdrant/* | result: python3 -m pytest -q => 8 passed, 3 skipped; alembic upgrade head applies through 20260222_03; hardcoded key strings replaced with placeholders | risk_remaining: leaked keys from prior history must still be rotated in provider consoles.
- 2026-02-23T00:10:16Z | author: codex | action: Hardened chat generation behavior and fixed voice/demo UX integration gaps | files: backend/app/services/llm_orchestrator.py, backend/app/services/guardrails.py, backend/app/integrations/google_ai.py, backend/app/api/v1/chat.py, backend/app/integrations/elevenlabs.py, backend/app/demo/*, backend/tests/test_api_contract.py, backend/app/core/config.py, backend/.env.example, backend/README.md | result: strict system-instruction orchestration added, small-talk no longer forces RAG insufficiency suffix, ElevenLabs now receives `[emotion][style]` tagged text with valid voice settings, demo supports audio-file import for ASR and MP3 download for TTS; tests passed (`11 passed, 3 skipped`) | risk_remaining: live provider behavior still depends on valid external keys/quota and model availability.
- 2026-02-23T00:12:30Z | author: codex | action: Added provider-compatibility retries and surfaced TTS provider errors in API response | files: backend/app/integrations/google_ai.py, backend/app/integrations/elevenlabs.py, backend/app/api/v1/chat.py | result: Gemini call now retries without systemInstruction on incompatible model configs; ElevenLabs TTS retries with `eleven_multilingual_v2` fallback model and returns actionable error details when audio generation fails | risk_remaining: account-level billing/plan limits can still block live TTS.
- 2026-02-23T00:13:27Z | author: codex | action: Corrected ElevenLabs v3 stability parameter to valid API value | files: backend/app/integrations/elevenlabs.py | result: removed invalid-parameter 400 path (`stability=0.45`); remaining live failures now report true account/plan restrictions (402) instead of payload schema error | risk_remaining: paid-plan/library-voice restrictions still apply to current key/voice selection.
- 2026-02-23T00:21:30Z | author: codex | action: Added true local ASR runtime mode (no HF Inference API token required) | files: backend/app/integrations/asr_hf.py, backend/app/core/config.py, backend/pyproject.toml, backend/.env.example, backend/README.md | result: backend now supports `DIABUDDY_ASR_MODE=local` with on-device Transformers pipeline and retained `hf_api` mode as default; tests passed (`11 passed, 3 skipped`) | risk_remaining: first local model download can be heavy and audio decode support depends on installed codecs/libs.
- 2026-02-23T00:55:51Z | author: codex | action: Aligned local ASR implementation to mandatory SalahZa model path with SpeechBrain loader and safe hosted fallback | files: backend/app/integrations/asr_hf.py, backend/app/core/config.py, backend/pyproject.toml, backend/.env.example, backend/README.md | result: local ASR no longer attempts incompatible Transformers pipeline for `SalahZa/Tunisian_Automatic_Speech_Recognition`; WSL validation passed (`11 passed, 3 skipped`) and endpoint now returns structured errors instead of 500 on local model load failures | risk_remaining: local inference still depends on SpeechBrain/torchaudio/ffmpeg installation and model repo compatibility with `EncoderDecoderASR`.
- 2026-02-23T01:29:48Z | author: codex | action: Implemented working local inference path for SalahZa ASR by loading repo training recipe + checkpoints directly | files: backend/app/integrations/asr_hf.py, backend/app/api/v1/chat.py, backend/pyproject.toml | result: `DIABUDDY_ASR_MODE=local` with `HF_ASR_MODEL=SalahZa/Tunisian_Automatic_Speech_Recognition` now returns live local output (`mode=live_local_salahza`) and avoids HF hosted 410 dependency; WSL tests passed (`11 passed, 3 skipped`) | risk_remaining: first model load is heavy and requires speechbrain/ffmpeg/libsndfile compatibility in the active venv.
- 2026-03-09T22:58:00Z | author: codex | action: Hardened final pre-mobile backend/auth/demo/admin tranche | files: `backend/app/api/v1/auth.py`, `backend/app/api/v1/chat.py`, `backend/app/api/v1/audit.py`, `backend/app/api/v1/rag_admin.py`, `backend/app/db/models.py`, `backend/app/db/bootstrap.py`, `backend/app/services/repository.py`, `backend/app/services/chat_context.py`, `backend/app/services/llm_orchestrator.py`, `web-admin/app/*` | result: role-aware auth/session bootstrap, conversation-scoped voice turns, admin dashboard APIs/UI, and conversation persistence are implemented in canonical WSL repo | risk_remaining: no browser-driven smoke automation yet; ElevenLabs API playback still depends on plan/voice availability.
- 2026-03-09T23:05:00Z | author: codex | action: Fixed admin CORS, cleaned chat reply wrappers, patched Next.js, and verified final build/smoke paths | files: `backend/app/main.py`, `backend/app/core/config.py`, `backend/app/services/guardrails.py`, `backend/app/api/v1/chat.py`, `backend/app/integrations/elevenlabs.py`, `backend/app/demo/demo.js`, `backend/.env`, `backend/.env.example`, `backend/README.md`, `web-admin/package.json`, `web-admin/app/layout.tsx` | result: admin preflight requests now return CORS headers, chat replies no longer prepend/append guardrail/evidence boilerplate into `reply_text`, Gemini switched to `gemini-3.1-flash-lite-preview`, local ASR cache moved to persistent path, browser TTS fallback added for ElevenLabs 402, backend tests passed (`24 passed, 3 skipped`), `web-admin` build passed on Next `15.5.9`, and in-process smoke test validated TOTP -> session -> voice turn -> admin endpoints -> CORS | risk_remaining: live ElevenLabs API audio is still blocked by current paid-plan/library-voice restriction; demo relies on browser speech fallback until a usable API voice is configured.
- 2026-03-10T00:20:00Z | author: codex | action: Removed Whisper comparison/runtime surface from ASR stack | files: `backend/app/integrations/asr_hf.py`, `backend/app/api/v1/chat.py`, `backend/app/demo/index.html`, `backend/app/demo/demo.js`, `backend/app/core/config.py`, `backend/pyproject.toml`, `backend/.env.example`, `backend/README.md`, `backend/tests/test_api_contract.py`, `docs/plan.md`, `docs/DELIVERY_LEDGER.md` | result: SalahZa is now the only ASR path exposed by API/demo/config/docs; stale compare endpoint, env vars, UI button, and tests removed | risk_remaining: existing local environments may still have old Whisper env vars installed, but they are ignored by current config.

## Next Steps (Continuity)

1. Rotate any provider keys previously exposed in prototype scripts and confirm revocation in Gemini/Qdrant consoles.
2. Run first full Pacte ingestion in staging (python -m app.rag.cli) and approve initial trusted sources through /v1/admin/rag/sources/*.
3. Execute offline FR/AR retrieval benchmark and define cutover threshold before switching default clinical traffic fully to medical_corpus_v2.
4. Add integration tests for source approval/rejection lifecycle and insufficient-evidence fallback behavior under load.
5. Harden authenticator-app verification flow with anti-abuse controls (attempt throttling, replay mitigation, recovery codes).
6. Continue Android workstream separately (instrumentation on low-spec profile, then Room + sync layer).
7. Shift reminders execution to client-side scheduling (WorkManager) so critical reminder behavior remains available offline; backend stays source-of-truth for sync/history.
8. Plan Android home-screen widget (progress snapshot + motivational message) with opt-in privacy controls and low-spec friendly rendering.
