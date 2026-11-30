# DiaBuddy Coach Animation Pack (Rive + Fallback)

This app is wired to load a Rive file from:

- `app/src/main/assets/animations/coach_mascot.riv`

If that file is missing or the device is in low-profile mode, the app automatically uses the built-in Compose fallback animation.
If the `.riv` is invalid or input names do not match, the app also falls back automatically.

## 0) Placeholder Folder Layout

Use this layout so all animation artifacts are versioned in one place:

- `app/src/main/assets/animations/coach_mascot.riv` (runtime file loaded by app)
- `app/src/main/assets/animations/coach_manifest.example.json` (contract reference)
- `app/src/main/assets/animations/source/gemini_mascot_prompt.txt.placeholder` (prompt history)
- `app/src/main/assets/animations/source/coach_layers.svg.placeholder` (layered source)
- `app/src/main/assets/animations/source/coach_layers.psd.placeholder` (layered source)
- `app/src/main/assets/animations/rive/coach_mascot_working.riv.placeholder` (editable working file)
- `app/src/main/assets/animations/exports/coach_preview.mp4.placeholder` (review preview)
- `app/src/main/assets/animations/exports/coach_preview.gif.placeholder` (review preview)
- `app/src/main/assets/animations/qa/animation_checklist.md` (QA checklist)

## 1) Required Rive Contract

Create one state machine in your `.riv` file with **exactly** these names:

- State machine: `CoachMachine`
- Boolean input: `isListening`
- Boolean input: `isThinking`
- Boolean input: `isTalking`

The Android app toggles those inputs on every chat state change.

## 2) Recommended Animation Design

- Target FPS: `24`
- Listening loop: `1.5s to 2.0s`
- Thinking loop: `1.8s to 2.5s`
- Talking loop: `0.8s to 1.2s`
- Transition blend between states: `180ms to 300ms`

## 3) Gemini Mascot to Rive Rig Pipeline

1. Generate the mascot in Gemini with neutral pose and clean silhouette.
2. Export layered assets (SVG/PSD if possible). If Gemini exports flat PNG, separate parts manually:
   - head, eyes, brows, mouth, torso, accents/shadows
3. Import layers into Rive and build bone/transform controls.
4. Create state machine `CoachMachine` with listening/thinking/talking states.
5. Bind boolean inputs:
   - `isListening` -> listening state
   - `isThinking` -> thinking state
   - `isTalking` -> talking state
6. Export as `coach_mascot.riv`.
7. Place it in `app/src/main/assets/animations/`.

## 4) Performance Guidelines

- Keep total drawables/layers minimal for low-memory phones.
- Prefer transform animation over heavy mesh deformation.
- Avoid high-frequency particle effects for always-on loops.
- Test on low profile devices (animation fallback must still look correct).

## 5) Quick Validation

1. Put your `.riv` file at the required path.
2. Build and run:
   - `./gradlew :app:assembleDebug`
3. Open the Coach tab and switch states:
   - Listening / Thinking / Talking chips should drive the Rive state machine.
