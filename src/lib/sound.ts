// Synthesized Duolingo-inspired sound effects using Web Audio API (zero external audio files)

const SOUND_PREF_KEY = 'memorix_sound_enabled';

let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!isSoundEnabled()) return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SOUND_PREF_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
  if (enabled) {
    playPop();
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  options: {
    type?: OscillatorType;
    gain?: number;
    endFreq?: number;
  } = {}
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = options.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, now);
  if (options.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, options.endFreq),
      now + duration
    );
  }
  const peak = options.gain ?? 0.14;
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.exponentialRampToValueAtTime(peak, now + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** Crisp soft click/pop for tabs, selections, and toggles */
export function playTap(): void {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 640, 0, 0.055, { type: 'sine', gain: 0.08, endFreq: 480 });
}

/** Bubbly pop for opening modals or receiving a message */
export function playPop(): void {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 420, 0, 0.07, { type: 'sine', gain: 0.1, endFreq: 760 });
}

/** Subtle airy swish for page/card transitions & flashcard flip */
export function playWhoosh(): void {
  const ctx = getContext();
  if (!ctx) return;
  const duration = 0.11;
  const sampleCount = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.sin((i / sampleCount) * Math.PI);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(600, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(1900, ctx.currentTime + duration);
  filter.Q.value = 1.4;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.06, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start();
}

/** Iconic cheerful Duolingo-style rising chime on correct answer (scales slightly with streak) */
export function playCorrect(streak = 1): void {
  const ctx = getContext();
  if (!ctx) return;
  const semitoneBoost = Math.min(5, Math.max(0, streak - 1));
  const pitchFactor = Math.pow(2, semitoneBoost / 12);

  playTone(ctx, 523.25 * pitchFactor, 0, 0.14, { type: 'triangle', gain: 0.16 }); // C5
  playTone(ctx, 659.25 * pitchFactor, 0.075, 0.16, { type: 'triangle', gain: 0.16 }); // E5
  playTone(ctx, 783.99 * pitchFactor, 0.15, 0.24, { type: 'sine', gain: 0.15 }); // G5
}

/** Warm, gentle low double-bonk on wrong answer (never harsh) */
export function playWrong(): void {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 270, 0, 0.14, { type: 'triangle', gain: 0.14, endFreq: 230 });
  playTone(ctx, 205, 0.12, 0.22, { type: 'triangle', gain: 0.14, endFreq: 165 });
}

/** Triumphant Duolingo-style end-of-quiz fanfare */
export function playQuizComplete(ratio: number): void {
  const ctx = getContext();
  if (!ctx) return;
  if (ratio >= 0.7) {
    // Celebratory major arpeggio + top sparkle
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    notes.forEach((n, i) => {
      playTone(ctx, n, i * 0.085, i === notes.length - 1 ? 0.45 : 0.18, {
        type: i === notes.length - 1 ? 'sine' : 'triangle',
        gain: 0.15,
      });
    });
    // Harmonic shimmer chord
    playTone(ctx, 783.99, 0.28, 0.42, { type: 'sine', gain: 0.08 });
    playTone(ctx, 1318.5, 0.32, 0.38, { type: 'sine', gain: 0.07 });
  } else if (ratio >= 0.4) {
    // Encouraging warm 3-note chime
    playTone(ctx, 440, 0, 0.16, { type: 'triangle', gain: 0.13 });
    playTone(ctx, 554.37, 0.1, 0.18, { type: 'triangle', gain: 0.13 });
    playTone(ctx, 659.25, 0.2, 0.32, { type: 'sine', gain: 0.14 });
  } else {
    // Gentle supportive finish chime
    playTone(ctx, 392, 0, 0.18, { type: 'sine', gain: 0.11 });
    playTone(ctx, 493.88, 0.12, 0.26, { type: 'sine', gain: 0.11 });
  }
}

/** Bright sparkle chime for course ready or flashcard mastered */
export function playSuccess(): void {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 587.33, 0, 0.12, { type: 'triangle', gain: 0.13 }); // D5
  playTone(ctx, 880, 0.08, 0.22, { type: 'sine', gain: 0.14 }); // A5
}
