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

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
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

export function loadOfflineCache(): OfflineCacheData {
  try {
    const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
    return raw ? (JSON.parse(raw) as OfflineCacheData) : {};
  } catch {
    return {};
  }
}

export function saveOfflineCache(patch: Partial<OfflineCacheData>): void {
  try {
    const current = loadOfflineCache();
    localStorage.setItem(
      OFFLINE_CACHE_KEY,
      JSON.stringify({
        ...current,
        ...patch,
        updatedAt: new Date().toISOString(),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  let data: (T & { error?: string }) | null = null;
  try {
    data = (await res.json()) as T & { error?: string };
  } catch {
    if (!res.ok) {
      throw new Error(`Erreur serveur (${res.status})`);
    }
    throw new Error('Réponse serveur invalide.');
  }
  if (!res.ok) {
    throw new Error(data?.error || `Erreur serveur (${res.status})`);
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
    saveOfflineCache({ dashboard: data });
    return data;
  },

  async progression() {
    const data = await apiFetch<ProgressionPayload>('/api/progression');
    saveOfflineCache({ progression: data });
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

  updateSubject(subjectId: string, payload: { name?: string; colorHex?: string }) {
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

  deleteSubject(subjectId: string) {
    return apiFetch<{ deleted: boolean; subjectId: string }>(
      `/api/subjects/${subjectId}`,
      { method: 'DELETE' }
    );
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
      { method: 'POST' }
    );
  },

  uploadDocument(payload: {
    courseId: string;
    docType: DocumentType;
    file?: File | Blob;
    filename?: string;
    textNote?: string;
  }) {
    const form = new FormData();
    form.append('courseId', payload.courseId);
    form.append('docType', payload.docType);
    if (payload.filename) form.append('filename', payload.filename);
    if (payload.textNote) form.append('textNote', payload.textNote);
    if (payload.file) {
      form.append('file', payload.file, payload.filename || 'upload');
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

  documentContent(docId: string) {
    return apiFetch<{
      document: DocumentRecord;
      pages: Array<{ pageNumber: number; text: string }>;
      fullText: string;
    }>(`/api/documents/${docId}/content`);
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

  transcribeAudio(audioBlob: Blob) {
    const form = new FormData();
    form.append('audio', audioBlob, 'dictation.webm');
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
    if (!q) saveOfflineCache({ ragHistory: data.sessions });
    return data;
  },

  search(q: string, type: 'all' | 'courses' | 'questions' | 'notions' = 'all') {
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
    const cache = loadOfflineCache();
    const existing = cache.cachedQuizzes || [];
    saveOfflineCache({
      cachedQuizzes: [data.quiz, ...existing.filter((q) => q.id !== data.quiz.id)].slice(0, 6),
    });
    return data;
  },

  submitQuiz(quizId: string, answers: Record<string, number>) {
    return apiFetch<{ quiz: QuizSession }>(`/api/quiz/${quizId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    });
  },

  quizzes(courseId = '') {
    const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
    return apiFetch<{ quizzes: QuizSession[] }>(`/api/quizzes${qs}`);
  },

  deleteQuiz(quizId: string) {
    return apiFetch<{ deleted: boolean; quizId: string }>(
      `/api/quizzes/${quizId}`,
      { method: 'DELETE' }
    );
  },

  async flashcards(courseId = '') {
    const data = await apiFetch<{ flashcards: FlashcardItem[] }>(
      `/api/flashcards${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ''}`
    );
    if (!courseId) saveOfflineCache({ flashcards: data.flashcards });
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
