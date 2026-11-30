# DiaBuddy First Prompt Baseline (Canonical)

## 1. Vision
DiaBuddy is an AI daily companion for people living with diabetes.
It combines:
- intelligent follow-up,
- culturally adapted nutrition guidance,
- Tunisian-dialect accessibility,
- and gamification to improve long-term adherence.

The assistant supports patients and does not replace physicians.

## 2. Clinical and Product Goals
- Make glycemia follow-up simpler, clearer, and safer.
- Reduce risk situations through early detection and conservative guidance.
- Keep communication reassuring, respectful, and non-judgmental.
- Increase engagement with motivational mechanisms.

## 3. Core Functional Requirements
### 3.1 Glycemia Follow-Up (Ramadan aware)
- Analyze readings before suhoor, during fasting day, and at iftar.
- Detect hypoglycemia and hyperglycemia.
- Detect trend direction (stable/rising/falling).
- Trigger fasting-aware alerts.

### 3.2 Nutrition Module (Tunisian context)
- Meal guidance for suhoor and iftar.
- Estimate glycemic impact with context.
- Include Tunisian dishes and safer alternatives/portion tips.
- Keep recommendations practical and culturally realistic.

### 3.3 Smart Reminders
- Adaptive reminders for medication, insulin, meals, and glucose checks.
- Replanning based on fasting schedule.

### 3.4 Risk Escalation
- Recommend fasting interruption when clinically risky.
- Include symptom-based escalation and trend-based escalation.
- Always present non-culpabilizing guidance.

## 4. Conversational Requirements
- Languages: Tunisian dialect, Arabic, French.
- Tone: simple, supportive, medically safe.
- Chatbot mascot should speak with duolingo-style motion and contextual animation states.
- LLM output must be formatted with emotion/speaking style tags for ElevenLabs voice rendering.

## 5. Gamification Requirements
- Points for consistency and healthy behaviors.
- Badges/levels/objectives.
- Weekly event style (example: "7 days without spikes").
- Optional pseudonymized leaderboards.

## 6. Technical Constraints from First Prompt
- Backend: FastAPI with Bearer token auth.
- AI core: Google API as primary agent.
- Voice:
  - ASR server path using `SalahZa/Tunisian_Automatic_Speech_Recognition`
  - Optional Tunisian language fallback/intents using TunBERT (`instadeepai/tunbert`).
  - TTS with ElevenLabs v3.
- RAG:
  - Production retrieval over validated medical sources.
  - Qdrant selected for production.
  - PageIndex allowed only as evaluation track.
  - If RAG evidence is insufficient, pull from trusted whitelist source with clear labeling.
- Multimodal pipeline requested for chunking/embedding/indexing and source registry.

## 7. Platform and Accessibility Constraints
- Android-first product.
- Web is optional companion and must not limit mobile capabilities.
- iOS can be phase 2.
- App must detect low-spec devices and adapt effects/animations accordingly.

## 8. Design Constraints
- Use provided visual language from project images.
- Official palette tokens:
  - `primary-900 #2D2A8C`
  - `primary-700 #4A47B8`
  - `lavender-100 #D6D3F4`
  - `lavender-200 #B8B4E8`
  - `accent-pink #FF5AAE`
  - `sky-soft #9DD7FF`
  - `neutral-0 #FFFFFF`

## 9. Documentation and Continuity Constraints
- Every prompt execution must be logged in a structured file.
- Required structured file sections:
  1. Full detailed plan
  2. Master checklist (features, bugs, functions)
  3. Advancement log with UTC timestamped actions
- This baseline file is the reference for future delta comparisons.
