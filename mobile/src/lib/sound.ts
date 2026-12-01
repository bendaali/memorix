import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { Platform, Vibration } from 'react-native';

const STORAGE_KEY = 'memorix_sound_enabled';

let soundEnabled = true;
let audioModeReady = false;

export async function initSoundPreference(): Promise<boolean> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    soundEnabled = stored !== 'false';
  } catch {
    soundEnabled = true;
  }
  return soundEnabled;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
  void AsyncStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false').catch(
    () => {}
  );
}

// Pure-JS Base64 encoder (no Node Buffer required in Hermes/RN)
const B64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += B64_CHARS[(triple >> 18) & 63];
    out += B64_CHARS[(triple >> 12) & 63];
    out += i + 1 < len ? B64_CHARS[(triple >> 6) & 63] : '=';
    out += i + 2 < len ? B64_CHARS[triple & 63] : '=';
  }
  return out;
}

interface ToneSpec {
  freq: number;
  freqEnd?: number;
  startSec: number;
  durationSec: number;
  gain: number;
  wave?: 'sine' | 'triangle';
}

const SAMPLE_RATE = 16000;
const uriCache = new Map<string, { uri: string; totalMs: number }>();

function buildWavDataUri(tones: ToneSpec[]): { uri: string; totalMs: number } {
  const totalSec =
    tones.reduce((m, t) => Math.max(m, t.startSec + t.durationSec), 0.1) + 0.04;
  const numSamples = Math.ceil(totalSec * SAMPLE_RATE);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const samples = new Float32Array(numSamples);

  for (const t of tones) {
    const startIdx = Math.floor(t.startSec * SAMPLE_RATE);
    const lenIdx = Math.max(1, Math.floor(t.durationSec * SAMPLE_RATE));
    const endIdx = Math.min(numSamples, startIdx + lenIdx);
    const f0 = t.freq;
    const f1 = t.freqEnd ?? t.freq;
    let phase = 0;

    for (let i = startIdx; i < endIdx; i++) {
      const local = (i - startIdx) / lenIdx;
      const freq = f0 + (f1 - f0) * local;
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;

      // Soft attack + exponential decay envelope
      const attack = Math.min(1, local / 0.06);
      const decay = Math.pow(1 - local, 1.8);
      const env = attack * decay * t.gain;

      const raw =
        t.wave === 'triangle'
          ? (2 / Math.PI) * Math.asin(Math.sin(phase))
          : Math.sin(phase);

      samples[i] += raw * env;
    }
  }

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-0.98, Math.min(0.98, samples[i]));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return {
    uri: `data:audio/wav;base64,${bytesToBase64(new Uint8Array(buffer))}`,
    totalMs: Math.ceil(totalSec * 1000) + 180,
  };
}

function playClip(key: string, tones: ToneSpec[], vibrateMs?: number | number[]): void {
  if (!soundEnabled) return;

  if (vibrateMs !== undefined && Platform.OS !== 'web') {
    try {
      Vibration.vibrate(vibrateMs);
    } catch {
      // ignore haptic failure
    }
  }

  try {
    if (!audioModeReady) {
      audioModeReady = true;
      void setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
      }).catch(() => {});
    }

    let entry = uriCache.get(key);
    if (!entry) {
      entry = buildWavDataUri(tones);
      uriCache.set(key, entry);
    }

    const player = createAudioPlayer({ uri: entry.uri });
    player.play();
    setTimeout(() => {
      try {
        player.remove();
      } catch {
        // ignore cleanup error
      }
    }, entry.totalMs);
  } catch {
    // Graceful no-op if audio device is unavailable
  }
}

export function playTap(): void {
  playClip(
    'tap',
    [{ freq: 520, freqEnd: 390, startSec: 0, durationSec: 0.045, gain: 0.22 }],
    8
  );
}

export function playPop(): void {
  playClip(
    'pop',
    [
      {
        freq: 380,
        freqEnd: 740,
        startSec: 0,
        durationSec: 0.085,
        gain: 0.28,
        wave: 'triangle',
      },
    ],
    14
  );
}

export function playWhoosh(): void {
  playClip(
    'whoosh',
    [{ freq: 240, freqEnd: 560, startSec: 0, durationSec: 0.11, gain: 0.18 }],
    10
  );
}

export function playCorrect(streak = 1): void {
  const step = Math.min(streak - 1, 5);
  const mult = Math.pow(2, (step * 1.5) / 12);
  playClip(
    `correct-${step}`,
    [
      {
        freq: 523.25 * mult,
        startSec: 0,
        durationSec: 0.16,
        gain: 0.32,
        wave: 'triangle',
      },
      {
        freq: 659.25 * mult,
        startSec: 0.075,
        durationSec: 0.2,
        gain: 0.34,
        wave: 'triangle',
      },
      {
        freq: 783.99 * mult,
        startSec: 0.15,
        durationSec: 0.28,
        gain: 0.36,
        wave: 'sine',
      },
    ],
    [0, 18, 45, 22]
  );
}

export function playWrong(): void {
  playClip(
    'wrong',
    [
      {
        freq: 250,
        freqEnd: 215,
        startSec: 0,
        durationSec: 0.15,
        gain: 0.28,
        wave: 'triangle',
      },
      {
        freq: 195,
        freqEnd: 162,
        startSec: 0.12,
        durationSec: 0.24,
        gain: 0.26,
        wave: 'triangle',
      },
    ],
    [0, 35, 35, 35]
  );
}

export function playQuizComplete(scoreRatio: number): void {
  if (scoreRatio >= 0.7) {
    playClip(
      'complete-high',
      [
        { freq: 523.25, startSec: 0, durationSec: 0.18, gain: 0.3, wave: 'triangle' },
        { freq: 659.25, startSec: 0.09, durationSec: 0.18, gain: 0.32, wave: 'triangle' },
        { freq: 783.99, startSec: 0.18, durationSec: 0.22, gain: 0.34, wave: 'triangle' },
        { freq: 1046.5, startSec: 0.28, durationSec: 0.45, gain: 0.38, wave: 'sine' },
        { freq: 783.99, startSec: 0.28, durationSec: 0.42, gain: 0.2, wave: 'sine' },
      ],
      [0, 25, 50, 25, 50, 45]
    );
  } else {
    playClip(
      'complete-mid',
      [
        { freq: 440, startSec: 0, durationSec: 0.2, gain: 0.26, wave: 'triangle' },
        { freq: 554.37, startSec: 0.1, durationSec: 0.22, gain: 0.28, wave: 'triangle' },
        { freq: 659.25, startSec: 0.21, durationSec: 0.34, gain: 0.3, wave: 'sine' },
      ],
      [0, 20, 40, 25]
    );
  }
}

export function playSuccess(): void {
  playClip(
    'success',
    [
      { freq: 587.33, startSec: 0, durationSec: 0.15, gain: 0.28, wave: 'triangle' },
      { freq: 880, startSec: 0.08, durationSec: 0.28, gain: 0.34, wave: 'sine' },
    ],
    [0, 16, 35, 22]
  );
}
