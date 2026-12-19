import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type {
  Course,
  DashboardPayload,
  DocumentContentPayload,
  DocumentRecord,
  DocumentType,
  FlashcardConfidence,
  FlashcardItem,
  ProgressionPayload,
  QuizSession,
  RagSession,
  StudyLevel,
  Subject,
  UserProfile,
} from '../types/memorix';

const TOKEN_KEY = 'memorix_jwt_token';
const OFFLINE_CACHE_KEY = 'memorix_offline_cache_v1';

let memoryToken: string | null = null;
let memoryCache: OfflineCacheData = {};
let cacheWrite = Promise.resolve();
let sessionVersion = 0;

export function getApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }

  if (Platform.OS === 'web') return window.location.origin;

  // Auto-detect LAN host IP when running inside Expo Go on a physical phone
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
      .manifest2?.extra?.expoGo?.debuggerHost;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:8000`;
    }
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8000';
  }
  return 'http://localhost:8000';
}

export async function getStoredToken(): Promise<string | null> {
  if (memoryToken) return memoryToken;
  if (Platform.OS === 'web') return null;
  try {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    memoryToken = token;
    return token;
  } catch {
    return null;
  }
}

export async function setStoredToken(token: string | null): Promise<void> {
  memoryToken = token;
  sessionVersion++;
  await cacheWrite;
  memoryCache = {};
  await AsyncStorage.removeItem(OFFLINE_CACHE_KEY).catch(() => {});
  if (Platform.OS === 'web') return;
  try {
    if (token) {
      await SecureStore.setItemAsync(TOKEN_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    }
  } catch {
    // ignore secure store fallback issues in non-native environments
  }
}

export interface OfflineCacheData {
  dashboard?: DashboardPayload;
  progression?: ProgressionPayload;
  ragHistory?: RagSession[];
  flashcards?: FlashcardItem[];
  cachedQuizzes?: QuizSession[];
  updatedAt?: string;
}

export async function loadOfflineCache(): Promise<OfflineCacheData> {
  if (Platform.OS === 'web') return memoryCache;
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as OfflineCacheData) : {};
    memoryCache = parsed;
    return parsed;
  } catch {
    return memoryCache;
  }
}

export function saveOfflineCache(
  patch: Partial<OfflineCacheData> | ((current: OfflineCacheData) => Partial<OfflineCacheData>)
): Promise<void> {
  const version = sessionVersion;
  cacheWrite = cacheWrite.then(async () => {
    if (version !== sessionVersion) return;
    const current = await loadOfflineCache();
    const next = {
      ...current,
      ...(typeof patch === 'function' ? patch(current) : patch),
      updatedAt: new Date().toISOString(),
    };
    if (next.dashboard) {
      const courses = new Set(next.dashboard.subjects.flatMap(s => s.courses.map(c => c.id)));
      next.flashcards = next.flashcards?.filter(f => courses.has(f.courseId));
      next.cachedQuizzes = next.cachedQuizzes?.filter(q => courses.has(q.courseId));
      next.ragHistory = next.ragHistory?.filter(r => !r.courseId || courses.has(r.courseId));
    }
    memoryCache = next;
    if (Platform.OS !== 'web') await AsyncStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(next));
  }).catch(() => {});
  return cacheWrite;
}

export interface ReactNativeFilePayload {
  uri: string;
  name: string;
  type: string;
  base64?: string;
}

export const BOOT_TIMEOUT_MS = 4000;
export const DEFAULT_TIMEOUT_MS = 10000;
export const LONG_TIMEOUT_MS = 60000;
const MAX_BASE64_BYTES = 16 * 1024 * 1024;

export class ApiNetworkError extends Error {
  readonly isNetworkError = true;
  constructor(message: string) {
    super(message);
    this.name = 'ApiNetworkError';
  }
}

export class ApiTimeoutError extends Error {
  readonly isTimeoutError = true;
  constructor(message: string) {
    super(message);
    this.name = 'ApiTimeoutError';
  }
}

export class ApiHttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

export function isConnectionError(err: unknown): boolean {
  return err instanceof ApiNetworkError || err instanceof ApiTimeoutError;
}

function extractErrorMessage(
  data: { error?: string; detail?: unknown } | null,
  status: number
): string {
  if (data?.error && typeof data.error === 'string') {
    return data.error;
  }
  if (typeof data?.detail === 'string' && data.detail.trim()) {
    return data.detail;
  }
  if (Array.isArray(data?.detail) && data.detail.length > 0) {
    const first = data.detail[0] as { msg?: string; loc?: unknown[] };
    if (first?.msg) {
      return String(first.msg);
    }
  }
  return `Erreur serveur (${status})`;
}

function sanitizeFilename(name: string | undefined, fallback: string): string {
  const cleaned = (name || fallback).replace(/[\\/]/g, '_').trim();
  return cleaned || fallback;
}

function normalizeMimeType(
  mimeType: string | undefined,
  docType?: DocumentType,
  filename?: string
): string {
  const raw = (mimeType || '').trim().toLowerCase();
  if (raw && raw.includes('/') && raw !== 'application/octet-stream') {
    return raw;
  }
  const lower = (filename || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return 'text/plain';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.m4a') || lower.endsWith('.aac')) return 'audio/m4a';
  if (docType === 'IMAGE_OCR') return 'image/jpeg';
  if (docType === 'AUDIO_STT') return 'audio/m4a';
  return 'application/pdf';
}

function readLocalUriAsBase64(uri: string): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const xhr = new XMLHttpRequest();
      xhr.onload = () => {
        const blob = xhr.response as Blob | null;
        if (!blob || (typeof blob.size === 'number' && blob.size > MAX_BASE64_BYTES)) {
          resolve(null);
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          if (!result) {
            resolve(null);
            return;
          }
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      };
      xhr.onerror = () => resolve(null);
      xhr.onabort = () => resolve(null);
      xhr.responseType = 'blob';
      xhr.open('GET', uri, true);
      xhr.send(null);
    } catch {
      resolve(null);
    }
  });
}

async function uploadMultipartViaXhr<T>(
  path: string,
  form: FormData,
  timeoutMs = LONG_TIMEOUT_MS
): Promise<T> {
  const token = await getStoredToken();
  const url = `${getApiBaseUrl()}${path}`;

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.onload = () => {
      let data: (T & { error?: string; detail?: string }) | null = null;
      try {
        data = xhr.responseText
          ? (JSON.parse(xhr.responseText) as T & {
              error?: string;
              detail?: string;
            })
          : null;
      } catch {
        data = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && data) {
        resolve(data);
        return;
      }
      const msg = extractErrorMessage(data, xhr.status);
      reject(new ApiHttpError(xhr.status || 500, msg));
    };

    xhr.ontimeout = () => {
      reject(
        new ApiTimeoutError(
          `Délai d'envoi dépassé (${Math.round(timeoutMs / 1000)}s) vers ${getApiBaseUrl()}.`
        )
      );
    };

    xhr.onerror = () => {
      reject(
        new ApiNetworkError(
          `Impossible d'envoyer le fichier vers l'API Memorix (${getApiBaseUrl()}).`
        )
      );
    };

    xhr.send(form as unknown as Document);
  });
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const version = sessionVersion;
  const token = await getStoredToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (init.headers) {
    Object.assign(headers, init.headers as Record<string, string>);
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const isFormData = init.body instanceof FormData;
  if (!isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const url = `${getApiBaseUrl()}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    const isAbort =
      (err as { name?: string })?.name === 'AbortError' ||
      controller.signal.aborted;
    if (isAbort) {
      throw new ApiTimeoutError(
        `Le serveur Memorix (${getApiBaseUrl()}) ne répond pas après ${Math.round(timeoutMs / 1000)}s.`
      );
    }
    throw new ApiNetworkError(
      `Impossible de joindre l'API Memorix (${getApiBaseUrl()}). Vérifiez que le backend FastAPI est démarré sur le port 8000.`
    );
  } finally {
    clearTimeout(timer);
  }

  let data: (T & { error?: string; detail?: string }) | null = null;
  try {
    data = (await res.json()) as T & { error?: string; detail?: string };
  } catch {
    if (!res.ok) {
      throw new ApiHttpError(res.status, `Erreur serveur (${res.status})`);
    }
    throw new ApiHttpError(res.status, 'Réponse serveur invalide.');
  }

  if (!res.ok) {
    throw new ApiHttpError(res.status, extractErrorMessage(data, res.status));
  }
  if (version !== sessionVersion) throw new ApiHttpError(401, 'Session terminée.');
  return data;
}

export const api = {
  health(timeoutMs = 3500) {
    return apiFetch<{ status: string; service?: string }>(
      '/api/health',
      { method: 'GET' },
      timeoutMs
    );
  },

  register(payload: {
    fullName: string;
    email: string;
    password: string;
    studyLevel: StudyLevel;
  }) {
    return apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: { email: string; password: string }) {
    return apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  me(timeoutMs = DEFAULT_TIMEOUT_MS) {
    return apiFetch<{ user: UserProfile }>('/api/auth/me', {}, timeoutMs);
  },

  updatePreferences(payload: Partial<UserProfile>) {
    return apiFetch<{ user: UserProfile }>('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async dashboard(timeoutMs = DEFAULT_TIMEOUT_MS) {
    const data = await apiFetch<DashboardPayload>('/api/dashboard', {}, timeoutMs);
    return data;
  },

  async progression(timeoutMs = DEFAULT_TIMEOUT_MS) {
    const data = await apiFetch<ProgressionPayload>(
      '/api/progression',
      {},
      timeoutMs
    );
    return data;
  },

  createSubject(payload: {
    name: string;
    colorHex: string;
    iconName?: Subject['iconName'];
  }) {
    return apiFetch<{ subject: Subject }>('/api/subjects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateSubject(
    subjectId: string,
    payload: { name?: string; colorHex?: string }
  ) {
    return apiFetch<{ subject: Subject }>(`/api/subjects/${subjectId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteSubject(subjectId: string) {
    return apiFetch<{ deleted: boolean; subjectId: string }>(
      `/api/subjects/${subjectId}`,
      { method: 'DELETE' }
    );
  },

  createCourse(payload: {
    subjectId: string;
    title: string;
    chapterLabel?: string;
  }) {
    return apiFetch<{ course: Course }>('/api/courses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteCourse(courseId: string) {
    return apiFetch<{ deleted: boolean; courseId: string }>(
      `/api/courses/${courseId}`,
      { method: 'DELETE' }
    );
  },

  summarizeCourse(courseId: string) {
    return apiFetch<{ summary: Course['summary'] }>(
      `/api/courses/${courseId}/summarize`,
      { method: 'POST' },
      LONG_TIMEOUT_MS
    );
  },

  async uploadDocument(payload: {
    courseId: string;
    docType: DocumentType;
    file?: ReactNativeFilePayload;
    filename?: string;
    textNote?: string;
  }) {
    const safeName = sanitizeFilename(
      payload.filename || payload.file?.name,
      payload.docType === 'IMAGE_OCR'
        ? 'scan_cours.jpg'
        : payload.docType === 'AUDIO_STT'
          ? 'note_vocale.m4a'
          : 'document_cours.pdf'
    );

    const buildMultipartForm = (): FormData => {
      const form = new FormData();
      form.append('courseId', payload.courseId);
      form.append('docType', payload.docType);
      form.append('filename', safeName);
      if (payload.textNote) form.append('textNote', payload.textNote);
      if (payload.file) {
        form.append('file', {
          uri: payload.file.uri,
          name: safeName,
          type: normalizeMimeType(payload.file.type, payload.docType, safeName),
        } as unknown as Blob);
      }
      return form;
    };

    // Prefer JSON upload (/api/documents/upload-json) which bypasses React Native FormData/OkHttp issues.
    // Falls back cleanly to XHR multipart (/api/documents/upload) if the file is >16MB or backend hasn't updated yet.
    let fileBase64: string | null = null;
    if (payload.file) {
      fileBase64 =
        payload.file.base64 || (await readLocalUriAsBase64(payload.file.uri));
    }

    const canUseJson = Boolean(
      fileBase64 || (!payload.file && payload.textNote?.trim())
    );

    if (canUseJson) {
      try {
        return await apiFetch<{ taskId: string; document: DocumentRecord }>(
          '/api/documents/upload-json',
          {
            method: 'POST',
            body: JSON.stringify({
              courseId: payload.courseId,
              docType: payload.docType,
              filename: safeName,
              textNote: payload.textNote,
              fileBase64: fileBase64 || undefined,
              mimeType: payload.file
                ? normalizeMimeType(payload.file.type, payload.docType, safeName)
                : 'text/plain',
            }),
          },
          LONG_TIMEOUT_MS
        );
      } catch (err) {
        // Only fall back to multipart XHR if the backend doesn't expose /upload-json yet (404/405)
        if (!(err instanceof ApiHttpError && (err.status === 404 || err.status === 405))) {
          throw err;
        }
      }
    }

    try {
      return await uploadMultipartViaXhr<{
        taskId: string;
        document: DocumentRecord;
      }>('/api/documents/upload', buildMultipartForm(), LONG_TIMEOUT_MS);
    } catch (err) {
      if (err instanceof ApiNetworkError) {
        const backendReachable = await api
          .health(2500)
          .then(() => true)
          .catch(() => false);
        if (backendReachable) {
          throw new Error(
            "Le serveur Memorix est bien joignable, mais l'envoi du fichier a échoué. Vérifiez le format/la taille du fichier (max 20 Mo) ou redémarrez le backend FastAPI."
          );
        }
      }
      throw err;
    }
  },

  documentStatus(docId: string) {
    return apiFetch<{ document: DocumentRecord }>(
      `/api/documents/${docId}/status`
    );
  },

  documentContent(docId: string) {
    return apiFetch<DocumentContentPayload>(
      `/api/documents/${docId}/content`,
      { method: 'GET' }
    );
  },

  deleteDocument(docId: string) {
    return apiFetch<{ deleted: boolean; documentId: string }>(
      `/api/documents/${docId}`,
      { method: 'DELETE' }
    );
  },

  retryDocument(docId: string) {
    return apiFetch<{ document: DocumentRecord }>(
      `/api/documents/${docId}/retry`,
      { method: 'POST' }
    );
  },

  async transcribeAudio(audioFile: ReactNativeFilePayload) {
    const safeName = sanitizeFilename(audioFile.name, 'dictation.m4a');
    const mimeType = normalizeMimeType(audioFile.type, 'AUDIO_STT', safeName);
    const audioBase64 =
      audioFile.base64 || (await readLocalUriAsBase64(audioFile.uri));

    if (audioBase64) {
      try {
        return await apiFetch<{ text: string }>(
          '/api/audio/transcribe-json',
          {
            method: 'POST',
            body: JSON.stringify({
              audioBase64,
              mimeType,
              filename: safeName,
            }),
          },
          LONG_TIMEOUT_MS
        );
      } catch (err) {
        if (!(err instanceof ApiHttpError && (err.status === 404 || err.status === 405))) {
          throw err;
        }
      }
    }

    const form = new FormData();
    form.append('audio', {
      uri: audioFile.uri,
      name: safeName,
      type: mimeType,
    } as unknown as Blob);
    return uploadMultipartViaXhr<{ text: string }>(
      '/api/audio/transcribe',
      form,
      LONG_TIMEOUT_MS
    );
  },

  async askRag(question: string, courseId: string | null) {
    const data = await apiFetch<{ session: RagSession }>(
      '/api/rag/ask',
      {
        method: 'POST',
        body: JSON.stringify({ question, courseId }),
      },
      LONG_TIMEOUT_MS
    );
    await saveOfflineCache(c => ({
      ragHistory: [data.session, ...(c.ragHistory || []).filter(r => r.id !== data.session.id)].slice(0, 30),
    }));
    return data;
  },

  async ragHistory(q = '') {
    const data = await apiFetch<{ sessions: RagSession[] }>(
      `/api/rag/history?q=${encodeURIComponent(q)}`
    );
    if (!q) await saveOfflineCache({ ragHistory: data.sessions.slice(0, 30) });
    return data;
  },

  deleteRagSession(sessionId: string) {
    return apiFetch<{ deleted: boolean; sessionId: string }>(
      `/api/rag/history/${sessionId}`,
      { method: 'DELETE' }
    );
  },

  search(
    q: string,
    type: 'all' | 'courses' | 'questions' | 'notions' = 'all'
  ) {
    return apiFetch<{
      results: Array<{
        id: string;
        kind: 'COURS' | 'QUESTION' | 'NOTION';
        title: string;
        subtitle: string;
        snippet: string;
        courseId?: string;
        notionId?: string;
        score: number;
      }>;
    }>(`/api/search?q=${encodeURIComponent(q)}&type=${type}`);
  },

  async generateQuiz(payload: {
    courseId: string;
    weakNotions?: string[];
    count?: number;
    replayId?: string;
  }) {
    const data = await apiFetch<{ quiz: QuizSession }>(
      '/api/quiz/generate',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      LONG_TIMEOUT_MS
    );
    const cache = await loadOfflineCache();
    const existing = cache.cachedQuizzes || [];
    await saveOfflineCache({
      cachedQuizzes: [
        data.quiz,
        ...existing.filter((q) => q.id !== data.quiz.id),
      ].slice(0, 6),
    });
    return data;
  },

  async submitQuiz(quizId: string, answers: Record<string, number>) {
    const data = await apiFetch<{ quiz: QuizSession }>(
      `/api/quiz/${quizId}/submit`,
      {
        method: 'POST',
        body: JSON.stringify({ answers }),
      }
    );
    const cache = await loadOfflineCache();
    const existing = cache.cachedQuizzes || [];
    await saveOfflineCache({
      cachedQuizzes: [
        data.quiz,
        ...existing.filter((q) => q.id !== data.quiz.id),
      ].slice(0, 15),
    });
    return data;
  },

  async quizzes(courseId = '') {
    const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
    const data = await apiFetch<{ quizzes: QuizSession[] }>(`/api/quizzes${qs}`);
    await saveOfflineCache(c => ({
      cachedQuizzes: [...data.quizzes, ...(courseId ? (c.cachedQuizzes || []).filter(q => q.courseId !== courseId) : [])].slice(0, 15),
    }));
    return data;
  },

  quizById(quizId: string) {
    return apiFetch<{ quiz: QuizSession }>(`/api/quizzes/${quizId}`);
  },

  async deleteQuiz(quizId: string) {
    const res = await apiFetch<{ deleted: boolean; quizId: string }>(
      `/api/quizzes/${quizId}`,
      { method: 'DELETE' }
    );
    const cache = await loadOfflineCache();
    if (cache.cachedQuizzes) {
      await saveOfflineCache({
        cachedQuizzes: cache.cachedQuizzes.filter((q) => q.id !== quizId),
      });
    }
    return res;
  },

  async flashcards(courseId = '') {
    const data = await apiFetch<{ flashcards: FlashcardItem[] }>(
      `/api/flashcards${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ''}`
    );
    await saveOfflineCache(c => ({
      flashcards: [...data.flashcards, ...(courseId ? (c.flashcards || []).filter(f => f.courseId !== courseId) : [])],
    }));
    return data;
  },

  async reviewFlashcard(id: string, confidence: FlashcardConfidence) {
    const data = await apiFetch<{ flashcard: FlashcardItem }>(
      `/api/flashcards/${id}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ confidence }),
      }
    );
    await saveOfflineCache(c => ({
      flashcards: c.flashcards?.map(f => f.id === id ? data.flashcard : f),
    }));
    return data;
  },
};
