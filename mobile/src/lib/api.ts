import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type {
  Course,
  DashboardPayload,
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

export function getApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }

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
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as OfflineCacheData) : {};
    memoryCache = parsed;
    return parsed;
  } catch {
    return memoryCache;
  }
}

export async function saveOfflineCache(
  patch: Partial<OfflineCacheData>
): Promise<void> {
  try {
    const current = await loadOfflineCache();
    const next: OfflineCacheData = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    memoryCache = next;
    await AsyncStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export interface ReactNativeFilePayload {
  uri: string;
  name: string;
  type: string;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getStoredToken();
  const headers: Record<string, string> = {};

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

  const url = `${getApiBaseUrl()}${path}`;
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch {
    throw new Error(
      `Impossible de joindre l'API Memorix (${getApiBaseUrl()}). Vérifiez que le backend FastAPI est démarré sur le port 8000.`
    );
  }

  let data: (T & { error?: string; detail?: string }) | null = null;
  try {
    data = (await res.json()) as T & { error?: string; detail?: string };
  } catch {
    if (!res.ok) {
      throw new Error(`Erreur serveur (${res.status})`);
    }
    throw new Error('Réponse serveur invalide.');
  }

  if (!res.ok) {
    throw new Error(
      data?.error || data?.detail || `Erreur serveur (${res.status})`
    );
  }
  return data;
}

export const api = {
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

  me() {
    return apiFetch<{ user: UserProfile }>('/api/auth/me');
  },

  updatePreferences(payload: Partial<UserProfile>) {
    return apiFetch<{ user: UserProfile }>('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async dashboard() {
    const data = await apiFetch<DashboardPayload>('/api/dashboard');
    await saveOfflineCache({ dashboard: data });
    return data;
  },

  async progression() {
    const data = await apiFetch<ProgressionPayload>('/api/progression');
    await saveOfflineCache({ progression: data });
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

  summarizeCourse(courseId: string) {
    return apiFetch<{ summary: Course['summary'] }>(
      `/api/courses/${courseId}/summarize`,
      { method: 'POST' }
    );
  },

  uploadDocument(payload: {
    courseId: string;
    docType: DocumentType;
    file?: ReactNativeFilePayload;
    filename?: string;
    textNote?: string;
  }) {
    const form = new FormData();
    form.append('courseId', payload.courseId);
    form.append('docType', payload.docType);
    if (payload.filename) form.append('filename', payload.filename);
    if (payload.textNote) form.append('textNote', payload.textNote);
    if (payload.file) {
      form.append('file', {
        uri: payload.file.uri,
        name: payload.file.name,
        type: payload.file.type,
      } as unknown as Blob);
    }
    return apiFetch<{ taskId: string; document: DocumentRecord }>(
      '/api/documents/upload',
      { method: 'POST', body: form }
    );
  },

  documentStatus(docId: string) {
    return apiFetch<{ document: DocumentRecord }>(
      `/api/documents/${docId}/status`
    );
  },

  retryDocument(docId: string) {
    return apiFetch<{ document: DocumentRecord }>(
      `/api/documents/${docId}/retry`,
      { method: 'POST' }
    );
  },

  transcribeAudio(audioFile: ReactNativeFilePayload) {
    const form = new FormData();
    form.append('audio', {
      uri: audioFile.uri,
      name: audioFile.name,
      type: audioFile.type,
    } as unknown as Blob);
    return apiFetch<{ text: string }>('/api/audio/transcribe', {
      method: 'POST',
      body: form,
    });
  },

  askRag(question: string, courseId: string | null) {
    return apiFetch<{ session: RagSession }>('/api/rag/ask', {
      method: 'POST',
      body: JSON.stringify({ question, courseId }),
    });
  },

  async ragHistory(q = '') {
    const data = await apiFetch<{ sessions: RagSession[] }>(
      `/api/rag/history?q=${encodeURIComponent(q)}`
    );
    if (!q) await saveOfflineCache({ ragHistory: data.sessions });
    return data;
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
  }) {
    const data = await apiFetch<{ quiz: QuizSession }>('/api/quiz/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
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

  submitQuiz(quizId: string, answers: Record<string, number>) {
    return apiFetch<{ quiz: QuizSession }>(`/api/quiz/${quizId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    });
  },

  async flashcards(courseId = '') {
    const data = await apiFetch<{ flashcards: FlashcardItem[] }>(
      `/api/flashcards${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ''}`
    );
    if (!courseId) await saveOfflineCache({ flashcards: data.flashcards });
    return data;
  },

  reviewFlashcard(id: string, confidence: FlashcardConfidence) {
    return apiFetch<{ flashcard: FlashcardItem }>(
      `/api/flashcards/${id}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ confidence }),
      }
    );
  },
};
