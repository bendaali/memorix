# DiaBuddy Plan Log

This file is append-only. Each new entry captures execution decisions, scope, and acceptance criteria.

## Logging Rules
- Canonical workspace: \wsl.localhost\Ubuntu\home\aziz\projects\DiaBuddy
- Every entry starts with firstprompt vs current state delta summary.
- docs/DELIVERY_LEDGER.md remains the authoritative advancement timeline.
- This file stores plan intent and execution specs (not raw action logs).

## Entry PLAN-0001
- Date UTC: 2026-02-21
- Title: Production V1 Baseline (Corrected)
- Scope: Android-first MVP in 3 months with backend-first safety architecture.

### Firstprompt vs Current State Delta
- Auth baseline corrected to TOTP + local PIN (replacing OTP phone wording).
- API auth contract corrected to:
  - POST /v1/auth/totp/setup
  - POST /v1/auth/totp/verify
  - POST /v1/auth/token/refresh
  - POST /v1/auth/logout
- Design palette baseline fixed to plan tokens from provided visual language.

### Locked Decisions
1. Platform V1: Android first, web companion/admin, iOS phase 2.
2. Data stores: PostgreSQL + Redis + Qdrant.
3. AI orchestration: Google primary, controlled fallback.
4. Clinical policy: conservative Ramadan safety mode.
5. Offline: partial only (no local LLM inference).
6. Leaderboard: pseudonymized opt-in.

### Design Baseline
- primary-900 #2D2A8C
- primary-700 #4A47B8
- lavender-100 #D6D3F4
- lavender-200 #B8B4E8
- accent-pink #FF5AAE
- sky-soft #9DD7FF
- neutral-0 #FFFFFF

## Entry PLAN-0002
- Date UTC: 2026-02-21
- Title: Windows to WSL Sync + Plan Correction
- Scope: Mirror implementation updates from Windows into WSL while preserving WSL docs and palette files.

### Firstprompt vs Current State Delta
- First prompt requires duolingo-style animated mascot behavior and strict structured documentation.
- Workspace drift created inconsistent implementation and documentation snapshots.
- This entry reconciles code sync and documentation correctness without changing backend route contracts.

### Decisions
1. Full mirror implementation from Windows into WSL.
2. Preserve WSL authoritative files:
   - docs/plan.md
   - docs/firstprompt.md
   - docs/DELIVERY_LEDGER.md
   - mobile-android/app/src/main/java/com/diabuddy/ui/Theme.kt
   - mobile-android/app/src/main/java/com/diabuddy/design/DesignTokens.kt
   - mobile-android/app/src/main/res/values/colors.xml
3. Exclude runtime artifacts during mirror (diabuddy.db, test_contract.db, caches/build dirs).

### Workspace Sync Record
- Imported from Windows:
  - Android wrapper (gradlew, wrapper jar/properties)
  - Android CI workflow
  - Backend integration workflow + integration test
  - Rive dependency + chat animation wiring + animation placeholder assets
- Preserved from WSL:
  - Plan/baseline docs
  - Palette token files to avoid green regression

### Acceptance Criteria
1. WSL contains Windows implementation deltas needed for CI, Rive animation scaffolding, and integration tests.
2. Auth/API docs use TOTP endpoints only.
3. firstprompt.md is deduplicated and UTF-8 readable.
4. DELIVERY_LEDGER.md keeps only the three required top-level sections.
5. Android build remains deferred unless explicitly requested.

## Entry PLAN-0003
- Date UTC: 2026-02-22
- Title: Medical RAG Pipeline Implementation (Pacte to Qdrant v2)
- Scope: Production-grade backend RAG ingestion, retrieval, and governance for FR/AR medical content with admin-gated fallback flow.

### Firstprompt vs Current State Delta
- First prompt required production RAG over validated corpus with whitelist fallback; backend had only prototype seeded docs and hash pseudo-embedding retrieval.
- This entry replaces prototype retrieval with governed RAG v2 contracts and adds ingestion/source lifecycle APIs.

### Decisions
1. Keep Android build deferred; execute backend-only tranche.
2. Implement open-source ingestion pipeline with optional OCR path and deterministic repertorization.
3. Use dual retrieval query strategy (user language + translated counterpart) and answer in current user language.
4. Gate source whitelisting by admin role only; user feedback can inform but not auto-approve.
5. Keep medical_corpus untouched; index new assets to medical_corpus_v2 and use active collection setting.

### Implemented Interfaces
- New admin endpoints:
  - POST /v1/admin/rag/ingestions
  - GET /v1/admin/rag/ingestions/{run_id}
  - GET /v1/admin/rag/documents
  - GET /v1/admin/rag/sources
  - POST /v1/admin/rag/sources/{source_id}/approve
  - POST /v1/admin/rag/sources/{source_id}/reject
- New chat endpoint:
  - POST /v1/chat/source-feedback
- Extended POST /v1/chat/messages payload with:
  - evidence_status
  - retrieval_language_used
  - source_proposal

### Acceptance Checks
1. Added Alembic revision 20260222_03_rag_pipeline.py for ingestion/governance tables.
2. Added backend/app/rag modules and CLI (python -m app.rag.cli).
3. Added secret scanning workflow (.github/workflows/secret-scan.yml).
4. Backend validation passed in canonical WSL: python3 -m pytest -q => 8 passed, 3 skipped.

## Entry PLAN-0004
- Date UTC: 2026-03-09
- Title: Final Pre-Mobile Hardening and Demo Readiness
- Scope: Close the web/admin/demo tranche before mobile implementation by hardening auth/session flow, conversation voice turns, admin build/runtime, provider behavior, and documentation.

### Firstprompt vs Current State Delta
- The first prompt required a polished, Duolingo-style assistant experience with clinically safer behavior and structured delivery tracking.
- Canonical WSL state already had TOTP auth, chat persistence, RAG governance, demo routes, and admin scaffolding, but still needed final integration polish: conversation-scoped voice turns, admin runtime fixes, reply cleanup, patched Next.js, and end-to-end smoke validation.
- This tranche keeps Android build deferred while locking the backend/web surfaces into a stable pre-mobile baseline.

### Decisions
1. Keep WSL as canonical runtime and documentation target.
2. Patch `web-admin` to a security-fixed Next.js release and validate build under WSL Node 20 only.
3. Keep SalahZa local ASR assets on a persistent filesystem cache path instead of temp/repo-local cache.
4. Disable ASR prewarm in the live dev `.env` to avoid blocking startup during large first-time model downloads; retain prewarm support in code for container/prod.
5. Remove non-user-facing safety/evidence boilerplate from `reply_text`; expose insufficiency as structured metadata instead.
6. Keep ElevenLabs server-side, but use browser speech fallback in `/demo` until a usable paid/API-compatible voice is configured.
7. Switch Google text generation default to `gemini-3.1-flash-lite-preview`.

### Implemented Changes
- Backend:
  - Added CORS middleware and configurable allowed origins for `web-admin` and `/demo`.
  - Cleaned guardrail prefix injection from assistant text and stopped appending insufficiency disclaimers directly into `reply_text`.
  - Tightened Ramadan phrasing guidance to avoid unsafe “drink water while fasting” phrasing unless explicitly advising breaking the fast.
  - Added persistent ASR cache defaults and kept local SalahZa assets outside the repo tree.
  - Added browser TTS fallback signaling when ElevenLabs returns account/voice payment restrictions.
- Web admin:
  - Upgraded `next` to `15.5.9` with compatible React 19 typings and verified production build under WSL Node 20.
- Docs:
  - Updated delivery ledger verified-state/checklist/advancement entries to match the implemented backend/demo/admin state.

### Validation
1. Backend tests in canonical WSL: `python3 -m pytest -q` => `24 passed, 3 skipped`.
2. `web-admin` build in canonical WSL: `npm run build` succeeded on Next `15.5.9`.
3. In-process smoke test validated:
  - patient TOTP setup/verify/session,
  - patient context update,
  - voice turn with clean assistant text,
  - admin TOTP setup/verify,
  - admin dashboard summary and RAG sources access,
  - CORS preflight for auth endpoints from `http://127.0.0.1:3000`.

### Deferred
1. Real ElevenLabs API audio remains blocked by current account/voice plan restrictions; browser speech fallback covers demo playback for now.
2. Full browser-driven smoke automation is still pending; current smoke verification is backend-driven.
3. Production containerization and persistent-volume wiring for ASR cache remain infra tasks, not local dev tasks.
