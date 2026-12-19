# Memorix · Study reminders that open a quiz

**Implementation handoff · Android first · Proposed for the release after v1.0.0**

A reminder should make the next step feel small enough to take right now. When Memorix can reach the learner’s course, one tap starts a question about a specific concept. When the server is unavailable, a playful reminder offers a way to revise without a connection.

## What the learner sees

| | Connected, with a recent study target | Offline or no usable target |
| --- | --- | --- |
| Title | Dijkstra a trouvé un raccourci 🗺️ | Cerveau en mode avion ? ✈️ |
| Body | Il mène à une question. On y va ? | Cite une chose apprise hier. Même à voix basse, ça compte. |
| Tap | Open the first Dijkstra question immediately. | Open Accueil with available cached resources. |
| Result | Normal correction, mastery and recommendations. | No network request is required to see the home screen. The learner can choose a saved exercise. |

The **entire notification** is tappable. No intermediate landing page, course picker or confirmation for a valid target. Never create or submit a quiz just because a notification was displayed. Dismissing it has no consequence.

## Copy bank

Use the saved profile language. Start with French and English. Pair each title with its own body. The topic-specific rows require the exact matching concept. The other targeted rows use one short, approved display label.

| Use when | French title / body | English title / body |
| --- | --- | --- |
| Dijkstra | **Dijkstra a trouvé un raccourci 🗺️**<br>Il mène à une question. On y va ? | **Dijkstra found a shortcut 🗺️**<br>It leads straight to one question. Coming? |
| DNS | **Le DNS connaît l’adresse 📬**<br>Et toi, tu te souviens de son boulot ? Un quiz pour voir. | **DNS knows the address 📬**<br>Remember its day job? Try one question. |
| Bayes | **Bayes a un petit doute 🎲**<br>Une question pour lui faire changer d’avis ? | **Bayes has a hunch 🎲**<br>One question. Care to change his mind? |
| First practice | **{topic} passe le bonjour 👋**<br>Une question pour faire connaissance ? | **{topic} says hi 👋**<br>Break the ice with one question? |
| Previous mistake | **{topic} veut sa revanche 🥊**<br>Cette fois, tu connais déjà le piège. On retente ? | **{topic} wants a rematch 🥊**<br>You’ve seen the trick. Give it another go? |
| Recent improvement | **{topic} prend ses aises 📦**<br>Encore un quiz et on lui fait une place sur le canapé ? | **{topic} is moving in 📦**<br>Help it unpack with a quick quiz? |
| Any valid target | **Toc toc. C’est {topic}.**<br>J’ai apporté une question. Tu ouvres ? | **Knock knock. It’s {topic}.**<br>I brought a question. Got a second? |
| General A | **Cerveau en mode avion ? ✈️**<br>Cite une chose apprise hier. Même à voix basse, ça compte. | **Brain on airplane mode? ✈️**<br>Name one thing you learned yesterday. Whispering counts. |
| General B | **Le prof, c’est toi 🎓**<br>Explique une idée à ta tasse. Elle ne coupe jamais la parole. | **You’re teaching today 🎓**<br>Explain an idea to your mug. Excellent listener. |
| General C | **Petit défi de mémoire 🧠**<br>Ferme tes notes. Retrouve trois mots du cours. Deux, c’est déjà bien. | **Tiny memory challenge 🧠**<br>Close your notes. Recall three keywords. Two is a win, too. |
| General D | **Un dessin vaut mille notes ✏️**<br>Dessine de mémoire une idée du cours. Les bonshommes bâtons sont admis. | **Sketchy study plan ✏️**<br>Draw one idea from memory. Stick figures welcome. |

**Writing rules**

- Joke about the topic or the situation. Never shame the learner, invent a streak, imply a deadline or threaten a loss. No guilt follow-ups.
- Use the mistake or improvement variants only with evidence for that exact concept. A starting mastery of 50% says nothing about previous attempts. Use neutral targeted copy when history is unavailable.
- Aim for a short title and a single action. Preview long translations on a narrow screen. Rotate eligible pairs without repeating yesterday’s joke. Use local templates so a network call to Gemini is unnecessary.
- Offer **Afficher le nom de la notion** as a separate device preference, off by default. With previews disabled, keep the quiz destination and use **Ton cerveau a du courrier ✉️** / « Une question t’attend. On l’ouvre ? » or **Brain mail ✉️** / “One question just landed. Open it?” Use the same treatment for long, sensitive or untrusted labels. Hide details on the lock screen. Never include grades, learner names, filenames or course excerpts.

## Where to make changes

The [profile](../mobile/src/components/ProfileView.tsx) already saves reminder preferences. The released app has no OS scheduler. The [API](../backend/app/main.py) accepts reminders at `PATCH /api/auth/preferences`. The [profile type](../mobile/src/types/memorix.ts) uses this shape.

```json
{"reminders":{"enabled":true,"time":"19:00","days":[0,1,2,3,4]}}
```

| Area | Implementation work |
| --- | --- |
| Profile | Keep Monday = 0 through Sunday = 6. Validate a complete 24-hour time and unique weekdays on save, including server validation. Replace per-keystroke requests and the hardcoded “Aujourd’hui” preview with the next actual local slot, disabled state or permission status. |
| New reminder logic in `mobile/src/lib/` | Separate pure functions for slot calculation, target selection, copy choice and tap routing. Share the same decisions between the preview and delivery. Provide a web adapter that never imports Android code. |
| Android delivery | Add a [local Expo module](https://docs.expo.dev/modules/get-started/) under `mobile/modules/` for scheduling, notification display and click events. Include it in [Android staging](../scripts/build-demo.ps1) and the [submission file list](../scripts/package.py). Rebuild the APK. Keep native changes in tracked sources so Expo prebuild can reproduce them. |
| [App.tsx](../mobile/App.tsx) | Register one response listener and read the initial launch intent. Drain a pending tap only after session restoration. Reuse `handleStartQuiz`, `selectedNodeId` and `QuizRunnerView`. Cancel reminders and pending taps on sign-out. |
| [API and cache](../mobile/src/lib/api.ts) | Reuse `api.progression()`, `api.generateQuiz()`, `loadOfflineCache()` and the existing account boundary. Distinguish offline errors, authentication failures and deleted targets. |

## Delivery decisions

1. **Ask at the point of use.** The server currently defaults to enabled. Require an explicit device opt-in in **Profil → Rappels de révision** before scheduling, including existing accounts. Create a revision channel and handle [Android notification permission](https://developer.android.com/develop/ui/compose/notifications/notification-permission). On refusal, show a settings shortcut and leave studying available. Disabling reminders must cancel local work immediately, even offline. Persist pending changes per account and retry on reconnect.
2. **Schedule one local occurrence.** Use [unique WorkManager work](https://developer.android.com/develop/background-work/background-tasks/persistent/how-to/manage-work) with no network constraint. Compute the next selected weekday in device local time. Recompute after edits, login, time-zone or clock changes and each run. Use a schedule revision to invalidate superseded work. On daylight-saving changes, use the first valid minute after a skipped time and the first occurrence of a repeated time. WorkManager [can run late](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work). Skip a slot more than 60 minutes late or on another local date. Schedule the next eligible day even when skipping. No catch-up burst.
3. **Respect attention.** At most one reminder per local day per account. Skip if the learner already completed a quiz today, is taking one now, has no selected day, withdrew consent or signed out. Track actual completion locally, including offline practice. A generated quiz or an entry in quiz history alone is insufficient. Never send a second reminder after reconnecting.
4. **Prepare a target while the session is active.** After a successful dashboard and progression refresh, select a node from `progression.weakNotions` with a matching `courseId` and an indexed document. Prefer the lowest mastery, break ties by least recently reminded, then stable node ID. Store a small account-scoped snapshot with node ID, course ID, copy variant, locale, update time and an optional safe display label. Refresh after correction or document deletion. Expire it after 24 hours.
5. **Choose the message at delivery.** Check the active account and schedule revision again. When offline simulation is enabled, the snapshot is stale or there is no target, use general copy. Otherwise allow up to two seconds for an unauthenticated `GET /api/health` against the configured Memorix API. Require `status == "ok"` and `service == "memorix-fastapi"`. A phone with Wi-Fi may still be unable to reach the demo PC. On failure show a general reminder. A healthy API and a fresh target allow a quiz reminder. Pass the configured API base URL to the worker at setup, including the demo build’s USB tunnel at `http://127.0.0.1:8000`. A prewritten notification scheduled days earlier cannot make this distinction.
6. **Post once.** Use one notification ID per occurrence and an explicit immutable [PendingIntent](https://developer.android.com/develop/ui/views/notifications/navigation) to the app. Store the destination locally against an opaque occurrence ID. The intent carries only a version, kind and occurrence ID. No tokens, arbitrary routes, answer keys or serialized questions. Clear delivered notifications and stored destinations on account change.

## Tap handling

Example internal event after opening a reminder

```json
{"version":1,"kind":"revision","occurrenceId":"opaque-random-id"}
```

Resolve the event once for both a cold launch and an already running app. Reject unknown versions, mismatched account epochs, disabled reminders and events older than 24 hours. Persist consumption across restarts. Never interrupt an active quiz or an unsaved import. Leave the current screen intact and offer a non-blocking action when safe. In particular, `navigateTab()` currently resets the active quiz.

| State at tap | Expected destination |
| --- | --- |
| General reminder, even if connectivity returned | Accueil. Show available cached material. If empty, offer **Reconnecter**. Never surprise the learner with a quiz. |
| Targeted reminder and valid session | Refresh progression, match **both** node ID and course ID, obtain the current label, then call `handleStartQuiz(courseId, [node.label], 3)`. Show a loading state followed by the first question. |
| Target removed, now mastered or no longer in the course | Open Progression with a short explanation. Never silently substitute another topic or a similarly named node. |
| Server lost after delivery or during generation | Open Accueil with a short offline notice and optional cached practice. Keep offline results local. |
| Signed out, stale account or HTTP 401 | Discard the destination. Show sign-in if necessary. Never replay a previous account’s tap after login. |

**Important integration detail.** The current `handleStartQuiz` catches all failures and may immediately open a cached quiz. Add a notification-specific failure policy or return a typed result so the table above takes precedence. Recheck the session epoch after every asynchronous step. The [quiz endpoint](../backend/app/main.py) clamps the requested count to at least three, but [targeted practice](../backend/app/practice.py) can return just one question for a single concept. Do not promise a question count or duration. Never retry an ambiguous quiz creation automatically.

## Acceptance checklist

Use a fake clock and stubbed health responses for automated tests. On an Android test build, provide a **debug-only** trigger for the same delivery logic so QA can test without waiting for the next evening.

- [ ] A fresh installation sends nothing before opt-in. Denying permission, turning reminders off or deselecting every day leaves no scheduled occurrence.
- [ ] Monday at 19:00 stays Monday after a time-zone change. Editing the time twice leaves one occurrence. A delayed or repeated worker cannot send two notifications.
- [ ] With a test snapshot for Dijkstra, the matching course opens directly at question one in foreground, background and cold-start tests. Two callbacks for one tap produce a single quiz. Only submission changes mastery.
- [ ] With the demo server unreachable, the reminder is general even if Wi-Fi is connected. Test the Android demo with the ADB tunnel disconnected. Tapping works with both populated and empty caches.
- [ ] Disconnect after receiving a quiz reminder. A tap lands safely on Accueil. Reconnect after a general reminder. Its tap still opens Accueil.
- [ ] Delete the concept, create an identical label in another course, switch accounts and expire the session in separate tests. No old content or unrelated quiz opens.
- [ ] Complete a quiz earlier that day or leave one in progress. Verify suppression in both cases. Dismissing yesterday’s reminder should neither cancel today’s slot nor trigger a follow-up.
- [ ] Check both languages, hidden previews, long labels and repeated days. No raw placeholders, unsupported progress claims or course text on the lock screen.
- [ ] Build Android from the submission archive, run the existing mobile type check and web export, and verify the browser still starts without native dependencies.

**Scope of this handoff.** Android local delivery is the proposed first release. Web push, iOS scheduling, remote campaigns and cross-device deduplication are separate work. The current APK remains unchanged.
