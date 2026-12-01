import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type {
  DashboardPayload,
  DocumentRecord,
  DocumentType,
  FlashcardConfidence,
  FlashcardItem,
  ProgressionPayload,
  QuizSession,
  RagSession,
  StudyLevel,
  UserProfile,
} from './types';

export const DEFAULT_API_URL =
  'https://ais-dev-divegntujcozbjg43j325r-760098631641.europe-west1.run.app';

const TOKEN_KEY = 'memorix_jwt_token';
const URL_KEY = 'memorix_api_url';

const memoryStorage: Record<string, string> = {};

async function storeGet(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return memoryStorage[key] ?? null;
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return memoryStorage[key] ?? null;
  }
}

async function storeSet(key: string, value: string | null): Promise<void> {
  if (value === null) {
    delete memoryStorage[key];
    if (Platform.OS !== 'web') {
      try {
        await SecureStore.deleteItemAsync(key);
      } catch {
        // ignore
      }
    }
    return;
  }
  memoryStorage[key] = value;
  if (Platform.OS !== 'web') {
    try {
      await SecureStore.setItemAsync(key, value);
    } catch {
      // ignore
    }
  }
}

let cachedApiUrl = DEFAULT_API_URL;
let cachedToken: string | null = null;

export async function initApiConfig(): Promise<{ apiUrl: string; token: string | null }> {
  const [savedUrl, savedToken] = await Promise.all([
    storeGet(URL_KEY),
    storeGet(TOKEN_KEY),
  ]);
  if (savedUrl) cachedApiUrl = savedUrl;
  cachedToken = savedToken;
  return { apiUrl: cachedApiUrl, token: cachedToken };
}

export function getApiUrl(): string {
  return cachedApiUrl;
}

export async function setApiUrl(url: string): Promise<string> {
  const clean = url.trim().replace(/\/+$/, '') || DEFAULT_API_URL;
  cachedApiUrl = clean;
  await storeSet(URL_KEY, clean);
  return clean;
}

export async function setToken(token: string | null): Promise<void> {
  cachedToken = token;
  await storeSet(TOKEN_KEY, token);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (cachedToken) {
    headers.set('Authorization', `Bearer ${cachedToken}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${cachedApiUrl}${path}`, { ...init, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(`Réponse non-JSON du serveur (${res.status}). Vérifiez l'URL API.`);
    }
  }
  if (!res.ok) {
    throw new Error(
      typeof data.error === 'string' ? data.error : `Erreur serveur (${res.status})`
    );
  }
  return data as T;
}

export const mobileApi = {
  async health(testUrl?: string): Promise<{ status: string; service: string }> {
    const target = (testUrl || cachedApiUrl).trim().replace(/\/+$/, '');
    const res = await fetch(`${target}/api/health`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as { status: string; service: string };
  },

  async login(email: string, password: string) {
    const data = await request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    await setToken(data.token);
    return data;
  },

  async register(payload: {
    fullName: string;
    email: string;
    password: string;
    studyLevel: StudyLevel;
  }) {
    const data = await request<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await setToken(data.token);
    return data;
  },

  me() {
    return request<{ user: UserProfile }>('/api/auth/me');
  },

  getDashboard() {
    return request<DashboardPayload>('/api/dashboard');
  },

  getProgression() {
    return request<ProgressionPayload>('/api/progression');
  },

  async uploadFile(payload: {
    courseId: string;
    docType: DocumentType;
    file?: { uri: string; name: string; mimeType: string };
    textNote?: string;
    filename?: string;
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
        type: payload.file.mimeType,
      } as unknown as Blob);
    }
    return request<{ taskId: string; document: DocumentRecord }>('/api/documents/upload', {
      method: 'POST',
      body: form,
    });
  },

  getDocumentStatus(docId: string) {
    return request<{ document: DocumentRecord }>(`/api/documents/${docId}/status`);
  },

  askRag(question: string, courseId: string | null) {
    return request<{ session: RagSession }>('/api/rag/ask', {
      method: 'POST',
      body: JSON.stringify({ question, courseId }),
    });
  },

  getRagHistory() {
    return request<{ sessions: RagSession[] }>('/api/rag/history');
  },

  generateQuiz(courseId: string, count = 5) {
    return request<{ quiz: QuizSession }>('/api/quiz/generate', {
      method: 'POST',
      body: JSON.stringify({ courseId, count }),
    });
  },

  submitQuiz(quizId: string, answers: Record<string, number>) {
    return request<{ quiz: QuizSession }>(`/api/quiz/${quizId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    });
  },

  getFlashcards(courseId?: string) {
    const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
    return request<{ flashcards: FlashcardItem[] }>(`/api/flashcards${qs}`);
  },

  reviewFlashcard(id: string, confidence: FlashcardConfidence) {
    return request<{ flashcard: FlashcardItem }>(`/api/flashcards/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ confidence }),
    });
  },
};
