# Memorix — Full-Stack Action Plan & Architecture Roadmap

Memorix is an AI-powered mobile study assistant that centralizes scattered university materials (PDFs, whiteboard photos, and lecture voice notes) into structured courses, answers questions strictly from cited course passages, and drives active recall through adaptive quizzes and an interactive mastery graph. This action plan defines the end-to-end roadmap for the **React Native + Expo**, **FastAPI**, **Qdrant**, **local PostgreSQL**, and **Gemini AI** ecosystem, ready to begin as soon as the base repository is pushed to `bendaali/memorix.git`.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> **Execution Gate — Base Repository & Design Exports**: No source files will be created or modified until you push the base repository to `https://github.com/bendaali/memorix.git` and confirm to proceed. If you later export frames from Google Stitch (which is currently gated behind Google Sign-In), they can be layered directly onto the Week 4 mockup specification below.

- **Confirmed Prerequisite**: Wait until you push the base repository to `bendaali/memorix.git` before starting implementation.
- **Confirmed Target Stack**: Full roadmap targeting **React Native + Expo** (TypeScript) mobile client, **FastAPI** async Python backend, **Qdrant** vector database, and **local PostgreSQL** relational database.
- **Confirmed AI & Persistence**: **Local PostgreSQL** (users, subjects, courses, documents, RAG history, quizzes, mastery metrics) paired with **Gemini** models for multimodal ingestion, embeddings, grounded RAG with citations, and adaptive quiz generation.
- **Open Choice — Local File Storage**: Recommended default is local filesystem/MinIO-compatible object storage inside the local Docker Compose dev stack so document upload URLs (`urlStockage`) mirror S3/MinIO production semantics without cloud setup friction.

---

## 1. Overview & Core Concept

- **What It Does**: Eliminates fragmented revision across WhatsApp, Drive, and phone galleries by giving students a unified mobile workspace to capture lectures (PDF upload, camera OCR scan, voice recording), explore AI-generated summaries and semantic search, ask course-grounded questions with exact page citations, and test retention via auto-generated multiple-choice quizzes and flashcards.
- **Target Audience & Personas**:
  - **Yassine (Licence, 20)**: Overwhelmed by scattered PDFs, board photos, and voice memos; needs fast centralization and instant semantic lookup.
  - **Nour (Master Data/GI, 22)**: Analytical learner; needs an interactive mastery knowledge graph, adaptive quizzes, and spaced-repetition tracking to avoid the illusion of competence.
  - **Amine (Alternance, 24)**: Time-constrained; needs 1-tap camera/voice capture in lecture halls and 5-minute offline-capable mobile revision during commutes.
- **Key Value**: Combines multimodal ingestion, strict anti-hallucination RAG (`"Pas d'information dans vos cours"` when vector similarity falls below threshold), and closed-loop mastery analytics in one cohesive mobile experience.

---

## 2. User Experience & Visual Design

### Key User Flows

```
┌─────────────┐     ┌──────────────────┐     ┌───────────────────────────────────┐
│   Splash    │────▶│  Auth (JWT)      │────▶│        Main Tab Shell + [+]       │
│ Session Chk │     │ Login / Register │     │ Accueil │ Cours │ Assistant │ Prog│
└─────────────┘     └──────────────────┘     └───────────────────────────────────┘
                                                │            │           │
                       ┌────────────────────────┘            │           └──────────────────┐
                       ▼                                     ▼                              ▼
              ┌─────────────────┐                  ┌──────────────────┐          ┌───────────────────┐
              │ Capture Modal + │                  │ Course Workspace │          │ Mastery & Review  │
              │ PDF / OCR / Mic │                  │ Docs / Sum / Quiz│          │ Graph / Weak Spot │
              └────────┬────────┘                  └────────┬─────────┘          └─────────┬─────────┘
                       │                                    │                              │
                       ▼                                    ▼                              ▼
              ┌─────────────────┐                  ┌──────────────────┐          ┌───────────────────┐
              │ Async Indexing  │                  │ RAG Chat + Cite  │          │ Adaptive QCM Quiz │
              │ 3-Step Ready UI │                  │ Highlighted Page │          │ Immediate Feedback│
              └─────────────────┘                  └──────────────────┘          └───────────────────┘
```

1. **Onboarding & Session Restore**: Splash verifies stored JWT token; unauthenticated users sign in or register with 3 fields (Full Name, Email, Password) plus Study Level (`Licence`, `Master`, `Alternance`).
2. **Home Dashboard (`Accueil`)**: Displays global mastery percentage with trend sparkline, a 2-column subject grid with per-subject progress bars, or a single-CTA empty state (`Importer mon premier cours`) for new accounts.
3. **Multimodal Capture (`+` Floating Action)**: User picks destination (`Matière › Cours`), then selects **Document PDF**, **Photo / Scan** (guided framing overlay, flash, gallery picker), or **Note vocale** (live timer, waveform, pause/stop/confirm). Processing shows step-by-step progress (`Texte extrait` → `Découpé en N passages` → `Indexé pour la recherche`) and actionable recovery (`Reprendre la photo` / `Réessayer`) on errors.
4. **Course Study & Semantic Search (`Cours`)**: Browse subjects and chapters, toggle `Documents` / `Résumé` / `Quiz` segmented tabs, run semantic search filtered across `Tout · Cours · Questions · Notions`, open concept cards (`Fiche notion`), and practice flip flashcards (`À revoir · Moyen · Acquis`).
5. **Grounded AI Assistant (`Assistant`)**: Filter context by course, ask via text or voice, inspect clickable inline source chips (`Chap. 3 • p.12`) opening the highlighted passage with relevance score (`0,87`), or browse searchable `Historique` (flagging unanswerable queries in amber).
6. **Mastery & Adaptive Evaluation (`Progression` & `Quiz`)**: Single-question-per-screen QCM flow with immediate bottom feedback banner, detailed correction review, weak-notion extraction, interactive dependency **Mastery Graph** (tap any node to jump to its course), and prioritized revision recommendations.
7. **Profile & Offline Resilience (`Profil`)**: Account stats, subject color customization, weekday/time revision reminders, Light/Dark/Auto theme toggle, and an amber offline banner (`Hors connexion • consultation seule`) keeping cached courses and quizzes usable in transit.

### Visual Identity, Ergonomics & Theme Architecture

- **Aesthetic Direction — "Study Night"**: Calm, distraction-free nocturnal study environment inspired by Notion's clarity, NotebookLM's source grounding, and Duolingo's immediate quiz feedback—explicitly omitting streaks, lives, or leaderboards to keep a focused academic tone.
- **60–30–10 Color Tokens (Dark Default + Light Mode Pair)**:
  - **60% Neutral Canvas (`--background`)**: Deep Night (`#0B1020`) in dark mode; crisp Soft Off-White (`#F8FAFC`) in light mode.
  - **30% Structural Surfaces (`--surface`, `--border`)**: Slate (`#161D31`) with hairline borders (`rgba(255,255,255,0.08)`) in dark mode; White (`#FFFFFF`) with `#E2E8F0` borders in light mode.
  - **10% Brand & Semantic Accents**: Brand Violet (`#6D28D9` / `#7C3AED` primary CTAs, `#A78BFA` lilac dark-mode highlights). Semantic feedback colors are **always paired with an icon and text label** (never hue-only): Emerald (`#16A34A` / `Indexé` / `Maîtrisé`), Amber (`#D97706` / `En cours` / `Moyen`), Coral Red (`#DC2626` / `Erreur` / `Faible`).
- **Typography & Tabular Discipline**: Single family **Plus Jakarta Sans** (`Regular 400`, `SemiBold 600`, `Bold 700`) with tabular numerals (`tabular-nums`) for all mastery percentages, quiz scores (`8/10`), and timestamps; 24px Bold screen titles, 16px SemiBold section headers, 14px Regular body (1.4–1.5 line height), and 11–12px metadata separated cleanly by `·` rather than pill clutter.
- **Mobile Touch Ergonomics**:
  - Every interactive element maintains at least a **44 × 44 px** hit target (`16px` card radius, `rounded-2xl` / `rounded-3xl` sheets).
  - **Thumb-Zone Distribution**: Bottom tab bar + central `+` FAB and primary quiz `Valider` / `Continuer` CTAs sit in the bottom 40% natural reach zone; scrollable course/chat cards occupy the middle zone; compact sticky headers (`≤ 56 px`, aggregate sticky chrome `≤ 15%` viewport height) stay at the top.
  - **Motion Budget**: Micro-interactions, tab switches, and card flips settle within `150–200ms` using transform/opacity transitions only.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Gemini Multimodal & RAG Model Selection**
  - *Chosen Approach*: Use **`gemini-4-hydrogen`** for RAG answer synthesis (with strict citation JSON schema), course summarization, QCM quiz generation, and handwritten/whiteboard image OCR via multimodal `inlineData`; **`gemini-embedding-2`** for generating unified vector embeddings stored in Qdrant; and **`gemini-3.5-transcribe`** for pre-recorded lecture voice note transcription.
  - *Why*: Consolidates PDF/vision OCR, audio STT, embeddings, and structured quiz JSON under one coherent Gemini backend pipeline without maintaining separate fragile Tesseract/Whisper runtimes locally, while keeping latency and cost low.
  - *Alternatives Considered*: Local Tesseract + Whisper + OpenAI `text-embedding-3-small`—rejected because local OCR struggles on angled lecture-hall photos and splitting providers adds operational overhead.

- **Decision 2 — Strict Anti-Hallucination Similarity Gate**
  - *Chosen Approach*: Enforce a configurable cosine-similarity threshold (`scoreMax`) on Qdrant `top-k = 5` retrieval scoped by `(user_id, course_id)`. When `scoreMax` is below threshold, bypass generation and return `"Pas d'information dans vos cours"` with `0 source`.
  - *Why*: Academic reliability is Memorix's core differentiator over generic chatbots; every factual claim must trace back to a verifiable `Document` and page/segment.
  - *Alternatives Considered*: Allowing fallback general LLM knowledge—rejected as it breaks student trust during exam prep.

- **Decision 3 — Local PostgreSQL + Qdrant Dual Persistence**
  - *Chosen Approach*: Run **PostgreSQL** locally (via Docker Compose or local service) with SQLAlchemy + Alembic migrations for relational integrity (users, subjects, courses, document lifecycle states, RAG sessions, quiz attempts, weak notions) and **Qdrant** for vector similarity search with payload filtering (`user_id`, `course_id`, `document_id`, `page_number`).
  - *Why*: Matches the Week 3 UML Class Diagram cleanly, keeps sensitive student notes private in local development, and separates relational transactions from high-speed vector retrieval.
  - *Alternatives Considered*: `pgvector` inside PostgreSQL alone—viable later, but keeping Qdrant preserves the dedicated vector filtering and roadmap alignment specified by the team.

- **Decision 4 — Background Ingestion & Offline Mobile Cache**
  - *Chosen Approach*: `POST /documents/upload` immediately persists the document record with `EN_ATTENTE`, returns `202 Accepted` with `taskId`, and dispatches async background extraction/chunking/embedding (`EN_COURS` → `INDEXE` / `ERREUR`), while Expo caches downloaded summaries, flashcards, and pre-fetched quizzes in local SQLite/AsyncStorage.
  - *Why*: Multimodal OCR/STT and embedding of large PDFs must not block the mobile UI thread; local caching satisfies Amine's commute offline requirement.

---

## 4. Technical Architecture & Data Strategy

### System Architecture Diagram

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ TIER 1 · MOBILE CLIENT (React Native + Expo, TypeScript, NativeWind/Paper)   │
│  ┌──────────────┐  ┌───────────────┐  ┌───────────────┐  ┌────────────────┐  │
│  │ Auth & Theme │  │ Capture Modals│  │ RAG Chat &    │  │ Quiz, Graph &  │  │
│  │ Context      │  │ PDF/Cam/Audio │  │ Source Viewer │  │ Offline Cache  │  │
│  └──────┬───────┘  └───────┬───────┘  └───────┬───────┘  └───────┬────────┘  │
└─────────┼──────────────────┼──────────────────┼──────────────────┼───────────┘
          │ HTTPS / REST (JWT Bearer) + Polling / SSE Status
          ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ TIER 2 · FASTAPI BACKEND (Async Python, Pydantic v2, JWT Auth, Workers)      │
│  ┌──────────────┐  ┌───────────────┐  ┌───────────────┐  ┌────────────────┐  │
│  │ Auth & CRUD  │  │ Async Ingest  │  │ RAG Engine    │  │ Quiz & Mastery │  │
│  │ Routers      │  │ & Chunking    │  │ & Guardrail   │  │ Recommender    │  │
│  └──────┬───────┘  └───────┬───────┘  └───────┬───────┘  └───────┬────────┘  │
└─────────┼──────────────────┼──────────────────┼──────────────────┼───────────┘
          │                  │                  │                  │
          ▼                  ▼                  ▼                  ▼
┌───────────────────┐ ┌───────────────┐ ┌───────────────┐ ┌────────────────────┐
│ Local PostgreSQL  │ │ Local Object  │ │   Qdrant DB   │ │   Gemini API       │
│ Users, Matieres,  │ │ Storage /     │ │ Vectors +     │ │ - gemini-4-hydrogen│
│ Cours, Documents, │ │ MinIO Bucket  │ │ (userId,      │ │ - gemini-embedding-2│
│ Sessions, Quizzes │ │ (PDF/Img/Wav) │ │  coursId)     │ │ - gemini-3.5-      │
└───────────────────┘ └───────────────┘ └───────────────┘ │   transcribe       │
                                                          └────────────────────┘
```

### Data Model & Entity Relationships

- **Utilisateur**: `id` (UUID), `email` (unique), `password_hash`, `full_name`, `study_level` (`Licence | Master | Alternance`), `theme_preference`, `reminder_config`, derived `global_mastery` (average across subjects).
- **Matiere**: `id` (UUID), `user_id` (FK), `name`, `color_hex`, derived `mastery_rate` (recency-weighted average from completed course quizzes).
- **Cours**: `id` (UUID), `subject_id` (FK), `title`, `summary_json` (key points + definitions), `created_at`.
- **Document**: `id` (UUID), `course_id` (FK), `filename`, `doc_type` (`PDF_NATIF | IMAGE_OCR | AUDIO_STT`), `storage_url`, `size_bytes`, `indexing_status` (`EN_ATTENTE | EN_COURS | INDEXE | ERREUR`), `error_reason`, `chunk_count`.
- **ChunkVecteur (Qdrant Payload + Reference)**: `chunk_id` (UUID), `user_id`, `course_id`, `document_id`, `page_or_timestamp`, `text_content`, `vector` (from `gemini-embedding-2`).
- **SessionRAG**: `id` (UUID), `user_id`, `course_id`, `question`, `answer`, `cited_chunks_json` (chunk ID, source label, excerpt, score), `created_at`.
- **Quiz & QuestionQCM**: `quiz_id`, `user_id`, `course_id`, `taken_at`, `score`, `weak_notions` (`string[]`); child questions store `prompt`, `options` (`string[4]`), `correct_index`, `explanation`, and `source_chunk_ref`.
- **NotionMastery / Flashcard**: Tracks per-concept mastery (`À consolider | Moyen | Maîtrisé`), dependency links for the Mastery Graph, and self-evaluation state (`À revoir | Moyen | Acquis`).

### Interactive State & Sequence Mapping

- **Ingestion Flow**: Selecting a file/photo/audio records an optimistic `EN_COURS` card in the Import modal -> `POST /documents/upload` returns `202 Accepted` -> client polls `GET /documents/{id}/status` -> backend extracts native PDF text (`pypdf`/`pymupdf`), OCR via `gemini-4-hydrogen` vision, or audio via `gemini-3.5-transcribe`, splits into overlapping semantic chunks with page metadata, embeds via `gemini-embedding-2`, upserts to Qdrant, and flips status to `INDEXE` (unlocking `Poser une question` / `Voir le cours`) or `ERREUR` (surfacing retry/retake actions).
- **RAG Query & Citation Flow**: Submitting a question triggers `POST /api/rag/ask` -> backend embeds query with `gemini-embedding-2`, queries Qdrant `top-k = 5` filtered by `user_id` and optional `course_id` -> if `scoreMax < threshold`, stores `0 source` entry and returns guardrail message -> otherwise calls `gemini-4-hydrogen` with structured citation schema, validates chunk IDs against retrieved passages, saves `SessionRAG`, and renders clickable chips opening the **Source citée** highlight view.
- **Quiz, Mastery & Graph Flow**: `POST /api/quiz/generate` pulls course chunks (optionally weighted toward `weak_notions`) and asks `gemini-4-hydrogen` for structured QCM JSON -> client steps through one question per screen with instant green/red bottom feedback -> `POST /api/quiz/{id}/submit` computes score, updates weak notions, recalculates subject & global mastery in PostgreSQL, updates concept graph node states, and generates prioritized revision cards.

### Phased Execution Roadmap (Once Base Repo Is Pushed)

1. **Phase 1 — Base Repo Audit & Local Infrastructure**: Pull `bendaali/memorix.git`, align workspace structure, provision `docker-compose` for **local PostgreSQL** + **Qdrant** (+ MinIO/local storage) and `.env` configuration for `GEMINI_API_KEY` & JWT secrets.
2. **Phase 2 — Database Schema & Auth API**: Implement SQLAlchemy models, Alembic migrations, JWT register/login endpoints, and Subject/Course CRUD routers in FastAPI.
3. **Phase 3 — Multimodal Ingestion & Vector Pipeline**: Build `POST /documents/upload`, async worker queue, PDF/Gemini-OCR/Gemini-STT extractors, page-preserving chunker, `gemini-embedding-2` indexer, and Qdrant collection management.
4. **Phase 4 — Grounded RAG, Summaries, Flashcards & Quiz Engine**: Implement `POST /api/rag/ask` (with threshold guardrail & verified citations), semantic search across courses/history/notions, AI summary & flashcard generation, and `POST /api/quiz/generate` + `/submit` mastery recalculation.
5. **Phase 5 — React Native + Expo "Study Night" Client**: Build the `Plus Jakarta Sans` dual-theme design system, Auth/Splash flow, Home Dashboard, `+` Capture Modals (DocumentPicker, Expo Camera, Expo AV), Course Workspace, RAG Chat + Source Viewer, QCM Quiz Runner, Interactive Mastery Graph, Reminders, and Offline Cache.
6. **Phase 6 — End-to-End Verification**: Validate all 3 UML sequence diagrams end-to-end against local Postgres + Qdrant + Gemini, verify WCAG contrast in both dark and light modes, and test offline fallback behavior.
