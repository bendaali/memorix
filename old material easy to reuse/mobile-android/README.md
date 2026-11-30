# DiaBuddy Android (V1 foundation)

This module contains Android-first implementation primitives aligned to the production plan:

- Device capability profiling for low-spec accessibility mode.
- Notification channels (critical, reminders, motivation).
- Design tokens mapped from DiaBuddy visual assets.
- Chat emotion formatting for ElevenLabs-friendly payloads.
- Compose application shell with home/glucose/chat navigation.
- WorkManager recurring reminder worker.
- Firebase Messaging service wiring.

## Planned stack

- Kotlin
- Jetpack Compose
- Room + WorkManager + FCM

## Build

```bash
cd mobile-android
./gradlew assembleDebug
```

Notes:

- Run Android Studio and emulator on Windows.
- If needed in terminal, set `ANDROID_SDK_ROOT` to your SDK path before running Gradle.

## Firebase Setup (FCM)

- Create `mobile-android/app/google-services.json` from your Firebase project.
- Keep this file out of git (already ignored).
- The Google Services plugin is applied only when this file exists.
- For CI, store a base64-encoded version in `ANDROID_GOOGLE_SERVICES_JSON_B64` and decode it during the workflow.

## Rive Coach Animation + Fallback

- The app tries to load `app/src/main/assets/animations/coach_mascot.riv`.
- If missing/invalid (or device is low-profile), it falls back to built-in Compose animation.
- Full rig/animation contract is documented in:
  - `app/src/main/assets/animations/ANIMATION_INSTRUCTIONS.md`
  - `app/src/main/assets/animations/coach_manifest.example.json`
