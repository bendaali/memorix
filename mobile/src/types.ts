export type StudyLevel = 'Licence' | 'Master' | 'Alternance';
export type DocumentType = 'PDF_NATIF' | 'IMAGE_OCR' | 'AUDIO_STT';
export type IndexingStatus = 'EN_ATTENTE' | 'EN_COURS' | 'INDEXE' | 'ERREUR';
export type FlashcardConfidence = 'a_revoir' | 'moyen' | 'acquis';
export type MasteryLevel = 'maitrise' | 'moyen' | 'faible';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  studyLevel: StudyLevel;
  globalMastery: number;
  coursesCount: number;
  quizzesCount: number;
}

export interface DocumentRecord {
  id: string;
  courseId: string;
  filename: string;
  docType: DocumentType;
  pageCount: number;
  chunkCount: number;
  indexingStatus: IndexingStatus;
  errorMessage?: string;
}

export interface CourseSummary {
  keyPoints: string[];
  definitions: Array<{ term: string; definition: string }>;
  sourceDocCount: number;
}

export interface Course {
  id: string;
  subjectId: string;
  title: string;
  chapterLabel: string;
  summary: CourseSummary | null;
  documents: DocumentRecord[];
}

export interface Subject {
  id: string;
  name: string;
  colorHex: string;
  masteryRate: number;
  courses: Course[];
}

export interface CitationRef {
  chunkId: string;
  docName: string;
  chapterLabel: string;
  pageNumber: number;
  totalPages: number;
  excerpt: string;
  score: number;
}

export interface RagSession {
  id: string;
  courseId: string | null;
  courseTitle: string;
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
}

export interface QuizCorrectionItem {
  questionId: string;
  prompt: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
  sourceLabel: string;
}

export interface QuizSession {
  id: string;
  courseId: string;
  courseTitle: string;
  questions: QuizQuestion[];
  scoreObtained: number | null;
  weakNotions: string[];
  corrections: QuizCorrectionItem[];
}

export interface MasteryNode {
  id: string;
  label: string;
  fullTitle: string;
  masteryPercent: number;
  level: MasteryLevel;
}

export interface RevisionRecommendation {
  id: string;
  priority: string;
  notionName: string;
  courseId: string;
  sourceLabel: string;
  reason: string;
}

export interface FlashcardItem {
  id: string;
  courseId: string;
  question: string;
  answer: string;
  sourceLabel: string;
  confidence: FlashcardConfidence;
}

export interface DashboardPayload {
  user: UserProfile;
  subjects: Subject[];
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
  subjects: Array<{
    id: string;
    name: string;
    colorHex: string;
    masteryRate: number;
  }>;
  weakNotions: MasteryNode[];
  recommendations: RevisionRecommendation[];
}
