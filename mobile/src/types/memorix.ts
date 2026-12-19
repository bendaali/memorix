export type StudyLevel = 'Licence' | 'Master' | 'Alternance';
export type ThemeMode = 'dark' | 'light' | 'auto';
export type DocumentType = 'PDF_NATIF' | 'IMAGE_OCR' | 'AUDIO_STT';
export type IndexingStatus = 'EN_ATTENTE' | 'EN_COURS' | 'INDEXE' | 'ERREUR';
export type FlashcardConfidence = 'a_revoir' | 'moyen' | 'acquis';
export type MasteryLevel = 'maitrise' | 'moyen' | 'faible';
export type RecommendationPriority = 'Prioritaire' | 'Important' | 'À consolider';

export interface ReminderConfig {
  enabled: boolean;
  time: string; // HH:mm
  days: number[]; // 0=L .. 6=D
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  studyLevel: StudyLevel;
  themePreference: ThemeMode;
  language: 'fr' | 'en';
  reminders: ReminderConfig;
  globalMastery: number;
  coursesCount: number;
  quizzesCount: number;
}

export interface Subject {
  id: string;
  userId: string;
  name: string;
  colorHex: string;
  iconName: 'network' | 'database' | 'calculator' | 'brain' | 'book';
  masteryRate: number;
  courses: Course[];
}

export interface CourseDefinition {
  term: string;
  definition: string;
}

export interface CourseSummary {
  keyPoints: string[];
  definitions: CourseDefinition[];
  sourceDocCount: number;
  updatedAt: string;
}

export interface Course {
  id: string;
  subjectId: string;
  userId: string;
  title: string;
  chapterLabel: string;
  summary: CourseSummary | null;
  createdAt: string;
  documents: DocumentRecord[];
}

export interface DocumentRecord {
  id: string;
  courseId: string;
  userId: string;
  filename: string;
  docType: DocumentType;
  sizeBytes: number;
  pageCount: number;
  chunkCount: number;
  indexingStatus: IndexingStatus;
  errorMessage?: string;
  createdAt: string;
  stepsCompleted: {
    textExtracted: boolean;
    chunked: boolean;
    indexed: boolean;
  };
}

export interface DocumentContentPage {
  pageNumber: number;
  text: string;
}

export interface DocumentContentPayload {
  document: DocumentRecord;
  pages: DocumentContentPage[];
  fullText: string;
}

export interface CitationRef {
  chunkId: string;
  documentId: string;
  courseId: string;
  docName: string;
  chapterLabel: string;
  pageNumber: number;
  totalPages: number;
  excerpt: string;
  contextBefore: string;
  contextAfter: string;
  score: number;
}

export interface RagSession {
  id: string;
  userId: string;
  courseId: string | null;
  courseTitle: string;
  subjectName: string;
  question: string;
  answer: string;
  outOfScope: boolean;
  citations: CitationRef[];
  createdAt: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  notionTag: string;
  sourceLabel: string;
  citation?: CitationRef;
}

export interface QuizCorrectionItem {
  questionId: string;
  prompt: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
  sourceLabel: string;
  notionTag: string;
}

export interface QuizSession {
  id: string;
  userId: string;
  courseId: string;
  courseTitle: string;
  subjectId: string;
  subjectName: string;
  questions: QuizQuestion[];
  scoreObtained: number | null;
  weakNotions: string[];
  corrections: QuizCorrectionItem[];
  recommendations: RevisionRecommendation[];
  takenAt: string;
}

export interface RevisionRecommendation {
  id: string;
  priority: RecommendationPriority;
  notionName: string;
  courseId: string;
  sourceLabel: string;
  reason: string;
}

export interface MasteryNode {
  id: string;
  label: string;
  fullTitle: string;
  courseId: string;
  subjectId: string;
  masteryPercent: number;
  level: MasteryLevel;
  description: string;
  definition: string;
  seenIn: string[];
  parentIds: string[];
  tier: number;
}

export interface FlashcardItem {
  id: string;
  courseId: string;
  courseTitle: string;
  notionId: string;
  question: string;
  answer: string;
  sourceLabel: string;
  confidence: FlashcardConfidence;
  lastReviewedAt?: string;
}

export interface DashboardPayload {
  user: UserProfile;
  subjects: Subject[];
  masteryEvolution: Array<{ label: string; score: number }>;
  weakNotions: MasteryNode[];
  recommendations: RevisionRecommendation[];
  nextRevision: {
    title: string;
    subtitle: string;
    durationMinutes: number;
    courseId: string | null;
  } | null;
}

export interface ProgressionPayload {
  globalMastery: number;
  masteryDelta: number;
  evolution: Array<{ label: string; score: number }>;
  subjects: Array<{
    id: string;
    name: string;
    colorHex: string;
    masteryRate: number;
  }>;
  weakNotions: MasteryNode[];
  recommendations: RevisionRecommendation[];
  graphNodes: MasteryNode[];
  courseTitles?: Record<string, string>;
}
