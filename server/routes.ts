import bcrypt from 'bcryptjs';
import { Router, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { extractText } from 'unpdf';
import type {
  ChunkVectorRecord,
  CitationRef,
  Course,
  DocumentRecord,
  DocumentType,
  FlashcardConfidence,
  QuizCorrectionItem,
  QuizSession,
  RagSession,
  StudyLevel,
  Subject,
} from '../src/types/memorix.ts';
import { requireAuth, signToken, type AuthenticatedRequest } from './auth.ts';
import {
  GeminiConfigError,
  answerGroundedQuestion,
  assertGeminiConfigured,
  embedText,
  extractTextFromImage,
  extractTextFromPdfWithGemini,
  generateCourseSummaryWithGemini,
  generateFlashcardsWithGemini,
  generateQuizWithGemini,
  generateRecommendationsWithGemini,
  isGeminiConfigured,
  transcribeAudioNote,
} from './gemini.ts';
import { store } from './store.ts';
import {
  chunkTextByPages,
  rankChunks,
  syncChunksToQdrantIfConfigured,
} from './vector.ts';

const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const RAG_SIMILARITY_THRESHOLD = 0.38;

function sendGeminiError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof GeminiConfigError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  res.status(502).json({
    error: (err as Error)?.message || fallbackMessage,
  });
}

interface StoredRawUpload {
  bufferBase64: string;
  mimeType: string;
  docType: DocumentType;
}

const pendingUploads = new Map<string, StoredRawUpload>();

async function runAsyncIngestion(
  userId: string,
  subjectId: string,
  courseId: string,
  docId: string,
  raw: StoredRawUpload,
  chapterLabel: string
): Promise<void> {
  const found = store.findDocumentForUser(userId, docId);
  if (!found) return;
  const { course, doc } = found;

  try {
    doc.indexingStatus = 'EN_COURS';
    doc.errorMessage = undefined;
    store.persist();

    let pages: string[] = [];

    if (raw.docType === 'PDF_NATIF') {
      const buffer = Buffer.from(raw.bufferBase64, 'base64');
      if (raw.mimeType === 'text/plain' || doc.filename.endsWith('.txt') || doc.filename.endsWith('.md')) {
        pages = [buffer.toString('utf-8')];
      } else {
        try {
          const pdfResult = await extractText(new Uint8Array(buffer), {
            mergePages: false,
          });
          pages = Array.isArray(pdfResult.text)
            ? pdfResult.text
            : [String(pdfResult.text ?? '')];
        } catch {
          pages = [];
        }
        if (pages.join('').trim().length < 25) {
          pages = await extractTextFromPdfWithGemini(raw.bufferBase64);
        }
      }
      if (pages.join('').trim().length < 15) {
        throw new Error(
          "Impossible d'extraire du texte exploitable depuis ce document."
        );
      }
    } else if (raw.docType === 'IMAGE_OCR') {
      const ocr = await extractTextFromImage(raw.bufferBase64, raw.mimeType);
      if (ocr.unreadable || ocr.text.length < 10) {
        throw new Error(
          ocr.reason ||
            'La photo est floue ou trop sombre. Reprenez-la avec plus de lumière, bien à plat.'
        );
      }
      pages = [ocr.text];
    } else if (raw.docType === 'AUDIO_STT') {
      const transcript = await transcribeAudioNote(raw.bufferBase64, raw.mimeType);
      if (!transcript || transcript.length < 10) {
        throw new Error(
          'Audio trop faible ou inaudible. Enregistrez la note vocale dans un environnement plus calme.'
        );
      }
      pages = [transcript];
    }

    doc.pageCount = Math.max(1, pages.length);
    doc.stepsCompleted.textExtracted = true;
    store.persist();

    const rawChunks = chunkTextByPages(pages);
    if (rawChunks.length === 0) {
      throw new Error('Aucun passage exploitable détecté après découpage.');
    }
    doc.chunkCount = rawChunks.length;
    doc.stepsCompleted.chunked = true;
    store.persist();

    const newChunks: ChunkVectorRecord[] = [];
    const geminiReady = isGeminiConfigured();
    for (let i = 0; i < rawChunks.length; i++) {
      const c = rawChunks[i];
      let embedding: number[] | undefined;
      if (geminiReady) {
        try {
          embedding = await embedText(c.textContent);
        } catch (err) {
          if (err instanceof GeminiConfigError) {
            break;
          }
          console.warn('[Ingest] Embedding skipped for chunk:', (err as Error).message);
        }
      }
      newChunks.push({
        id: `chunk-${doc.id}-${i}-${Date.now()}`,
        documentId: doc.id,
        courseId,
        userId,
        docName: doc.filename,
        chapterLabel,
        pageNumber: c.pageNumber,
        textContent: c.textContent,
        embedding,
      });
    }

    // Ensure all chunks are added even if embedding stopped early due to invalid key
    for (let i = newChunks.length; i < rawChunks.length; i++) {
      const c = rawChunks[i];
      newChunks.push({
        id: `chunk-${doc.id}-${i}-${Date.now()}`,
        documentId: doc.id,
        courseId,
        userId,
        docName: doc.filename,
        chapterLabel,
        pageNumber: c.pageNumber,
        textContent: c.textContent,
      });
    }

    // Remove older chunks for this document if retrying
    store.state.chunks = store.state.chunks.filter((c) => c.documentId !== doc.id);
    store.state.chunks.push(...newChunks);

    await syncChunksToQdrantIfConfigured(newChunks);

    doc.stepsCompleted.indexed = true;
    doc.indexingStatus = 'INDEXE';
    store.persist();

    // Auto-refresh course summary and flashcards on first/new indexed content
    const allCourseChunks = store.state.chunks
      .filter((c) => c.courseId === courseId && c.userId === userId)
      .map((c) => c.textContent)
      .join('\n\n');

    if (allCourseChunks && geminiReady) {
      try {
        const sum = await generateCourseSummaryWithGemini(course.title, allCourseChunks);
        course.summary = {
          keyPoints: sum.keyPoints,
          definitions: sum.definitions,
          sourceDocCount: course.documents.filter((d) => d.indexingStatus === 'INDEXE').length,
          updatedAt: new Date().toISOString(),
        };

        const existingCards = store.state.flashcards.filter((f) => f.courseId === courseId);
        if (existingCards.length === 0) {
          const cards = await generateFlashcardsWithGemini(course.title, allCourseChunks);
          cards.forEach((card, idx) => {
            store.state.flashcards.push({
              id: `fc-${courseId}-${Date.now()}-${idx}`,
              courseId,
              courseTitle: course.title,
              notionId: `notion-${subjectId}`,
              question: card.question,
              answer: card.answer,
              sourceLabel: card.sourceLabel,
              confidence: 'a_revoir',
            });
          });
        }
        store.persist();
      } catch (err) {
        if (!(err instanceof GeminiConfigError)) {
          console.warn('[Ingest] Post-index summary skipped:', (err as Error).message);
        }
      }
    }
  } catch (err) {
    doc.indexingStatus = 'ERREUR';
    doc.errorMessage = (err as Error).message || "Erreur lors de l'extraction du document.";
    store.persist();
  }
}

export function createApiRouter(): Router {
  const router = Router();

  // ---------------- AUTH ----------------
  router.post('/auth/register', (req, res: Response) => {
    const { fullName, email, password, studyLevel } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      studyLevel?: StudyLevel;
    };

    if (!fullName?.trim() || !email?.trim() || !password || password.length < 8) {
      res.status(400).json({
        error:
          'Nom complet, email valide et mot de passe (8 caractères minimum) requis.',
      });
      return;
    }

    if (store.findUserByEmail(email)) {
      res.status(409).json({ error: 'Un compte existe déjà avec cet email.' });
      return;
    }

    const level: StudyLevel =
      studyLevel === 'Licence' || studyLevel === 'Master' || studyLevel === 'Alternance'
        ? studyLevel
        : 'Licence';

    const user = store.createUser({
      fullName,
      email,
      password,
      studyLevel: level,
    });

    const token = signToken(user.id);
    res.status(201).json({
      token,
      user: store.sanitizeUser(user),
    });
  });

  router.post('/auth/login', (req, res: Response) => {
    const { email, password } = req.body as {
      email?: string;
      password?: string;
    };

    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Email et mot de passe requis.' });
      return;
    }

    const user = store.findUserByEmail(email);
    if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
      res.status(401).json({ error: 'Identifiants invalides.' });
      return;
    }

    const token = signToken(user.id);
    res.json({
      token,
      user: store.sanitizeUser(user),
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = store.findUserById(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }
    res.json({ user: store.sanitizeUser(user) });
  });

  router.patch(
    '/auth/preferences',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const user = store.findUserById(req.userId!);
      if (!user) {
        res.status(404).json({ error: 'Utilisateur introuvable.' });
        return;
      }
      const { themePreference, language, reminders, fullName } = req.body as Partial<{
        themePreference: 'dark' | 'light' | 'auto';
        language: 'fr' | 'en';
        reminders: { enabled: boolean; time: string; days: number[] };
        fullName: string;
      }>;

      if (themePreference) user.themePreference = themePreference;
      if (language) user.language = language;
      if (reminders) user.reminders = reminders;
      if (fullName?.trim()) user.fullName = fullName.trim();

      store.persist();
      res.json({ user: store.sanitizeUser(user) });
    }
  );

  // ---------------- DASHBOARD & PROGRESSION ----------------
  router.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const user = store.findUserById(userId)!;
    const subjects = store.getSubjectsForUser(userId);
    const subjectIds = new Set(subjects.map((s) => s.id));

    const weakNotions = store.state.masteryNodes.filter(
      (n) => subjectIds.has(n.subjectId) && n.level !== 'maitrise'
    );
    const recommendations = store.state.recommendations.filter((r) =>
      subjects.some((s) => s.courses.some((c) => c.id === r.courseId))
    );

    const firstCourse = subjects.flatMap((s) => s.courses)[0] || null;

    res.json({
      user: store.sanitizeUser(user),
      subjects,
      masteryEvolution: store.state.evolutionByUser[userId] || [
        { label: 'Auj.', score: user.globalMastery },
      ],
      weakNotions,
      recommendations,
      nextRevision: firstCourse
        ? {
            title: `Aujourd'hui • ${firstCourse.title}`,
            subtitle:
              weakNotions.length > 0
                ? `Quiz ciblé de 5 questions sur vos notions faibles (${weakNotions
                    .slice(0, 2)
                    .map((n) => n.label)
                    .join(', ')})`
                : `Révision active sur ${firstCourse.chapterLabel}`,
            durationMinutes: 5,
            courseId: firstCourse.id,
          }
        : null,
    });
  });

  router.get('/progression', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const user = store.findUserById(userId)!;
    const subjects = store.getSubjectsForUser(userId);
    const subjectIds = new Set(subjects.map((s) => s.id));
    const evolution = store.state.evolutionByUser[userId] || [
      { label: 'Auj.', score: user.globalMastery },
    ];
    const firstScore = evolution[0]?.score ?? user.globalMastery;
    const masteryDelta = user.globalMastery - firstScore;

    const graphNodes = store.state.masteryNodes.filter((n) =>
      subjectIds.has(n.subjectId)
    );
    const weakNotions = graphNodes.filter((n) => n.level !== 'maitrise');
    const recommendations = store.state.recommendations.filter((r) =>
      subjects.some((s) => s.courses.some((c) => c.id === r.courseId))
    );

    res.json({
      globalMastery: user.globalMastery,
      masteryDelta,
      evolution,
      subjects: subjects.map((s) => ({
        id: s.id,
        name: s.name,
        colorHex: s.colorHex,
        masteryRate: s.masteryRate,
      })),
      weakNotions,
      recommendations,
      graphNodes,
    });
  });

  // ---------------- SUBJECTS & COURSES ----------------
  router.get('/subjects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ subjects: store.getSubjectsForUser(req.userId!) });
  });

  router.post('/subjects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { name, colorHex, iconName } = req.body as {
      name?: string;
      colorHex?: string;
      iconName?: Subject['iconName'];
    };
    if (!name?.trim()) {
      res.status(400).json({ error: 'Le nom de la matière est requis.' });
      return;
    }

    const subject: Subject = {
      id: `subj-${Date.now()}`,
      userId: req.userId!,
      name: name.trim(),
      colorHex: colorHex || '#A78BFA',
      iconName: iconName || 'book',
      masteryRate: 50,
      courses: [],
    };
    store.state.subjects.push(subject);
    store.recalculateMastery(req.userId!);
    res.status(201).json({ subject });
  });

  router.patch(
    '/subjects/:subjectId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const subject = store
        .getSubjectsForUser(req.userId!)
        .find((s) => s.id === req.params.subjectId);
      if (!subject) {
        res.status(404).json({ error: 'Matière introuvable.' });
        return;
      }
      const { name, colorHex } = req.body as { name?: string; colorHex?: string };
      if (name?.trim()) subject.name = name.trim();
      if (colorHex) subject.colorHex = colorHex;
      store.persist();
      res.json({ subject });
    }
  );

  router.post('/courses', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { subjectId, title, chapterLabel } = req.body as {
      subjectId?: string;
      title?: string;
      chapterLabel?: string;
    };
    const subject = store
      .getSubjectsForUser(req.userId!)
      .find((s) => s.id === subjectId);
    if (!subject || !title?.trim()) {
      res.status(400).json({ error: 'Matière valide et titre du cours requis.' });
      return;
    }

    const course: Course = {
      id: `course-${Date.now()}`,
      subjectId: subject.id,
      userId: req.userId!,
      title: title.trim(),
      chapterLabel: chapterLabel?.trim() || `Chap. ${subject.courses.length + 1}`,
      summary: null,
      createdAt: new Date().toISOString(),
      documents: [],
    };
    subject.courses.push(course);
    store.persist();
    res.status(201).json({ course });
  });

  router.post(
    '/courses/:courseId/summarize',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const found = store.findCourseForUser(req.userId!, req.params.courseId);
      if (!found) {
        res.status(404).json({ error: 'Cours introuvable.' });
        return;
      }

      const courseChunks = store.state.chunks.filter(
        (c) => c.courseId === found.course.id && c.userId === req.userId
      );
      if (courseChunks.length === 0) {
        res.status(400).json({
          error: 'Importez et indexez au moins un document avant de générer le résumé.',
        });
        return;
      }

      try {
        const text = courseChunks.map((c) => c.textContent).join('\n\n');
        const summary = await generateCourseSummaryWithGemini(
          found.course.title,
          text
        );
        found.course.summary = {
          ...summary,
          sourceDocCount: found.course.documents.filter(
            (d) => d.indexingStatus === 'INDEXE'
          ).length,
          updatedAt: new Date().toISOString(),
        };
        store.persist();
        res.json({ summary: found.course.summary });
      } catch (err) {
        sendGeminiError(res, err, 'Erreur lors de la synthèse IA.');
      }
    }
  );

  // ---------------- MULTIMODAL DOCUMENT INGESTION ----------------
  router.post(
    '/documents/upload',
    requireAuth,
    upload.single('file'),
    (req: AuthenticatedRequest, res: Response) => {
      const userId = req.userId!;
      const { courseId, docType, textNote, filename } = req.body as {
        courseId?: string;
        docType?: DocumentType;
        textNote?: string;
        filename?: string;
      };

      if (!courseId) {
        res.status(400).json({ error: 'courseId requis.' });
        return;
      }

      const found = store.findCourseForUser(userId, courseId);
      if (!found) {
        res.status(404).json({ error: 'Cours de destination introuvable.' });
        return;
      }

      const resolvedType: DocumentType =
        docType === 'IMAGE_OCR' || docType === 'AUDIO_STT'
          ? docType
          : 'PDF_NATIF';

      let bufferBase64 = '';
      let mimeType = 'text/plain';
      let sizeBytes = 0;
      let resolvedName = filename?.trim() || 'document_cours.pdf';

      if (req.file) {
        bufferBase64 = req.file.buffer.toString('base64');
        mimeType = req.file.mimetype || 'application/octet-stream';
        sizeBytes = req.file.size;
        resolvedName = req.file.originalname || resolvedName;
      } else if (textNote?.trim()) {
        const buf = Buffer.from(textNote.trim(), 'utf-8');
        bufferBase64 = buf.toString('base64');
        mimeType = 'text/plain';
        sizeBytes = buf.byteLength;
        resolvedName = filename?.trim() || `note_${Date.now()}.txt`;
      } else {
        res.status(400).json({ error: 'Fichier ou note texte requis.' });
        return;
      }

      const docId = `doc-${Date.now()}`;
      const doc: DocumentRecord = {
        id: docId,
        courseId: found.course.id,
        userId,
        filename: resolvedName,
        docType: resolvedType,
        sizeBytes,
        pageCount: 1,
        chunkCount: 0,
        indexingStatus: 'EN_ATTENTE',
        createdAt: new Date().toISOString(),
        stepsCompleted: {
          textExtracted: false,
          chunked: false,
          indexed: false,
        },
      };

      found.course.documents.unshift(doc);
      store.persist();

      const raw: StoredRawUpload = {
        bufferBase64,
        mimeType,
        docType: resolvedType,
      };
      pendingUploads.set(docId, raw);

      // Dispatch async pipeline matching UML Sequence 1 (202 Accepted)
      setTimeout(() => {
        void runAsyncIngestion(
          userId,
          found.subject.id,
          found.course.id,
          docId,
          raw,
          found.course.chapterLabel
        );
      }, 150);

      res.status(202).json({
        taskId: `task-${docId}`,
        document: doc,
      });
    }
  );

  router.get(
    '/documents/:docId/status',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const found = store.findDocumentForUser(req.userId!, req.params.docId);
      if (!found) {
        res.status(404).json({ error: 'Document introuvable.' });
        return;
      }
      res.json({ document: found.doc });
    }
  );

  router.post(
    '/documents/:docId/retry',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const found = store.findDocumentForUser(req.userId!, req.params.docId);
      if (!found) {
        res.status(404).json({ error: 'Document introuvable.' });
        return;
      }
      const raw = pendingUploads.get(found.doc.id);
      if (!raw) {
        res.status(400).json({
          error: 'Le fichier brut n’est plus en mémoire. Veuillez le réimporter.',
        });
        return;
      }
      found.doc.indexingStatus = 'EN_ATTENTE';
      found.doc.errorMessage = undefined;
      store.persist();

      setTimeout(() => {
        void runAsyncIngestion(
          req.userId!,
          found.subject.id,
          found.course.id,
          found.doc.id,
          raw,
          found.course.chapterLabel
        );
      }, 120);

      res.status(202).json({ document: found.doc });
    }
  );

  // ---------------- VOICE TRANSCRIPTION FOR CHAT INPUT ----------------
  router.post(
    '/audio/transcribe',
    requireAuth,
    upload.single('audio'),
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.file) {
        res.status(400).json({ error: 'Fichier audio requis.' });
        return;
      }
      try {
        const text = await transcribeAudioNote(
          req.file.buffer.toString('base64'),
          req.file.mimetype || 'audio/webm'
        );
        res.json({ text });
      } catch (err) {
        sendGeminiError(res, err, 'Erreur de transcription audio.');
      }
    }
  );

  // ---------------- GROUNDED RAG & ANTI-HALLUCINATION ----------------
  router.post(
    '/rag/ask',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.userId!;
      const { question, courseId } = req.body as {
        question?: string;
        courseId?: string | null;
      };

      if (!question?.trim()) {
        res.status(400).json({ error: 'La question ne peut pas être vide.' });
        return;
      }

      const scopedChunks = store.state.chunks.filter(
        (c) => c.userId === userId && (!courseId || c.courseId === courseId)
      );

      let courseTitle = 'Tous les cours';
      let subjectName = 'Bibliothèque';
      if (courseId) {
        const found = store.findCourseForUser(userId, courseId);
        if (found) {
          courseTitle = found.course.title;
          subjectName = found.subject.name;
        }
      }

      if (scopedChunks.length === 0) {
        const emptySession: RagSession = {
          id: `rag-${Date.now()}`,
          userId,
          courseId: courseId || null,
          courseTitle,
          subjectName,
          question: question.trim(),
          answer:
            "Pas d'information dans vos cours. Importez un document dans ce cours pour activer l'assistant sourcé.",
          outOfScope: true,
          citations: [],
          createdAt: new Date().toISOString(),
        };
        store.state.ragSessions.unshift(emptySession);
        store.persist();
        res.json({ session: emptySession });
        return;
      }

      try {
        assertGeminiConfigured();

        let queryEmbedding: number[] | null = null;
        try {
          queryEmbedding = await embedText(question.trim());
          // Lazily compute missing embeddings on scoped chunks in small batches
          const missing = scopedChunks.filter(
            (chunk) => !chunk.embedding || chunk.embedding.length === 0
          );
          for (let i = 0; i < missing.length; i += 3) {
            const batch = missing.slice(i, i + 3);
            await Promise.all(
              batch.map(async (chunk) => {
                chunk.embedding = await embedText(chunk.textContent);
              })
            );
          }
          if (missing.length > 0) {
            store.persist();
          }
        } catch (embedErr) {
          if (embedErr instanceof GeminiConfigError) {
            throw embedErr;
          }
          console.warn(
            '[RAG] Query embedding transient error, using lexical fallback:',
            (embedErr as Error).message
          );
        }

        const topK = rankChunks(question.trim(), queryEmbedding, scopedChunks, 5);
        const scoreMax = topK[0]?.score ?? 0;

        if (scoreMax < RAG_SIMILARITY_THRESHOLD) {
          const guarded: RagSession = {
            id: `rag-${Date.now()}`,
            userId,
            courseId: courseId || null,
            courseTitle,
            subjectName,
            question: question.trim(),
            answer:
              "Pas d'information dans vos cours. Reformulez votre question ou importez un document.",
            outOfScope: true,
            citations: [],
            createdAt: new Date().toISOString(),
          };
          store.state.ragSessions.unshift(guarded);
          store.persist();
          res.json({ session: guarded });
          return;
        }

        const ragResult = await answerGroundedQuestion(question.trim(), topK);

        const citations: CitationRef[] = ragResult.outOfScope
          ? []
          : ragResult.citedChunkIds
              .map((cid) => topK.find((c) => c.id === cid))
              .filter((c): c is NonNullable<typeof c> => Boolean(c))
              .map((chunk) => {
                const docInfo = store.findDocumentForUser(userId, chunk.documentId);
                return {
                  chunkId: chunk.id,
                  documentId: chunk.documentId,
                  courseId: chunk.courseId,
                  docName: chunk.docName,
                  chapterLabel: chunk.chapterLabel,
                  pageNumber: chunk.pageNumber,
                  totalPages: docInfo?.doc.pageCount ?? chunk.pageNumber,
                  excerpt: chunk.textContent,
                  contextBefore:
                    "Contexte précédent du document indexé pour vérification immédiate.",
                  contextAfter:
                    "Suite du passage dans le support de cours importé.",
                  score: Number(chunk.score.toFixed(2)),
                };
              });

        const session: RagSession = {
          id: `rag-${Date.now()}`,
          userId,
          courseId: courseId || null,
          courseTitle,
          subjectName,
          question: question.trim(),
          answer: ragResult.answer,
          outOfScope: ragResult.outOfScope,
          citations,
          createdAt: new Date().toISOString(),
        };

        store.state.ragSessions.unshift(session);
        store.persist();
        res.json({ session });
      } catch (err) {
        sendGeminiError(
          res,
          err,
          "Erreur lors de l'interrogation de l'assistant RAG."
        );
      }
    }
  );

  router.get(
    '/rag/history',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const q = String(req.query.q ?? '').trim().toLowerCase();
      const sessions = store.state.ragSessions.filter((s) => {
        if (s.userId !== req.userId) return false;
        if (!q) return true;
        return (
          s.question.toLowerCase().includes(q) ||
          s.answer.toLowerCase().includes(q) ||
          s.courseTitle.toLowerCase().includes(q)
        );
      });
      res.json({ sessions });
    }
  );

  // ---------------- SEMANTIC SEARCH ----------------
  router.get('/search', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.userId!;
    const q = String(req.query.q ?? '').trim();
    const filter = String(req.query.type ?? 'all');

    if (!q) {
      res.json({ results: [] });
      return;
    }

    const userSubjects = store.getSubjectsForUser(userId);
    const subjectIds = new Set(userSubjects.map((s) => s.id));
    const userChunks = store.state.chunks.filter((c) => c.userId === userId);

    let qEmbed: number[] | null = null;
    if (isGeminiConfigured()) {
      try {
        qEmbed = await embedText(q);
      } catch {
        qEmbed = null;
      }
    }

    const results: Array<{
      id: string;
      kind: 'COURS' | 'QUESTION' | 'NOTION';
      title: string;
      subtitle: string;
      snippet: string;
      courseId?: string;
      notionId?: string;
      score: number;
    }> = [];

    if (filter === 'all' || filter === 'courses') {
      const ranked = rankChunks(q, qEmbed, userChunks, 5).filter((c) => c.score >= 0.3);
      ranked.forEach((c) => {
        results.push({
          id: `res-c-${c.id}`,
          kind: 'COURS',
          title: `${c.chapterLabel} • p.${c.pageNumber}`,
          subtitle: c.docName,
          snippet: c.textContent.slice(0, 160),
          courseId: c.courseId,
          score: c.score,
        });
      });
    }

    if (filter === 'all' || filter === 'questions') {
      const lower = q.toLowerCase();
      store.state.ragSessions
        .filter(
          (s) =>
            s.userId === userId &&
            (s.question.toLowerCase().includes(lower) ||
              s.answer.toLowerCase().includes(lower))
        )
        .slice(0, 4)
        .forEach((s) => {
          results.push({
            id: `res-q-${s.id}`,
            kind: 'QUESTION',
            title: `${s.courseTitle} • Question`,
            subtitle: s.question,
            snippet: s.answer.slice(0, 140),
            courseId: s.courseId || undefined,
            score: 0.78,
          });
        });
    }

    if (filter === 'all' || filter === 'notions') {
      const lower = q.toLowerCase();
      store.state.masteryNodes
        .filter(
          (n) =>
            subjectIds.has(n.subjectId) &&
            (n.fullTitle.toLowerCase().includes(lower) ||
              n.definition.toLowerCase().includes(lower) ||
              n.label.toLowerCase().includes(lower))
        )
        .slice(0, 4)
        .forEach((n) => {
          results.push({
            id: `res-n-${n.id}`,
            kind: 'NOTION',
            title: n.fullTitle,
            subtitle: `${n.masteryPercent}% maîtrise`,
            snippet: n.definition,
            courseId: n.courseId,
            notionId: n.id,
            score: 0.82,
          });
        });
    }

    results.sort((a, b) => b.score - a.score);
    res.json({ results });
  });

  // ---------------- QUIZ GENERATION & SUBMISSION ----------------
  router.post(
    '/quiz/generate',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.userId!;
      const { courseId, weakNotions, count } = req.body as {
        courseId?: string;
        weakNotions?: string[];
        count?: number;
      };

      const found = courseId ? store.findCourseForUser(userId, courseId) : null;
      if (!found) {
        res.status(404).json({ error: 'Cours introuvable pour générer le quiz.' });
        return;
      }

      const chunks = store.state.chunks.filter(
        (c) => c.courseId === found.course.id && c.userId === userId
      );
      if (chunks.length === 0) {
        res.status(400).json({
          error: 'Ce cours ne contient aucun passage indexé pour générer un quiz.',
        });
        return;
      }

      const qCount = Math.min(10, Math.max(3, Number(count) || 5));
      try {
        const generated = await generateQuizWithGemini(
          found.course.title,
          chunks,
          weakNotions ?? [],
          qCount
        );

        if (generated.length === 0) {
          throw new Error('Aucune question QCM générée.');
        }

        const quiz: QuizSession = {
          id: `quiz-${Date.now()}`,
          userId,
          courseId: found.course.id,
          courseTitle: found.course.title,
          subjectId: found.subject.id,
          subjectName: found.subject.name,
          questions: generated.map((g, idx) => ({
            ...g,
            id: `q-${Date.now()}-${idx}`,
          })),
          scoreObtained: null,
          weakNotions: [],
          corrections: [],
          recommendations: [],
          takenAt: new Date().toISOString(),
        };

        store.state.quizzes.unshift(quiz);
        store.persist();
        res.status(201).json({ quiz });
      } catch (err) {
        sendGeminiError(res, err, 'Erreur lors de la génération du quiz.');
      }
    }
  );

  router.post(
    '/quiz/:quizId/submit',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.userId!;
      const quiz = store.state.quizzes.find(
        (q) => q.id === req.params.quizId && q.userId === userId
      );
      if (!quiz) {
        res.status(404).json({ error: 'Quiz introuvable.' });
        return;
      }

      const { answers } = req.body as { answers?: Record<string, number> };
      const answerMap = answers ?? {};

      let correctCount = 0;
      const weakSet = new Set<string>();
      const corrections: QuizCorrectionItem[] = quiz.questions.map((q) => {
        const selectedIndex =
          typeof answerMap[q.id] === 'number' ? answerMap[q.id] : -1;
        const isCorrect = selectedIndex === q.correctIndex;
        if (isCorrect) {
          correctCount += 1;
        } else if (q.notionTag) {
          weakSet.add(q.notionTag);
        }
        return {
          questionId: q.id,
          prompt: q.prompt,
          selectedIndex,
          correctIndex: q.correctIndex,
          isCorrect,
          explanation: q.explanation,
          sourceLabel: q.sourceLabel,
          notionTag: q.notionTag,
        };
      });

      const scorePercent = Math.round(
        (correctCount / Math.max(1, quiz.questions.length)) * 100
      );
      quiz.scoreObtained = correctCount;
      quiz.weakNotions = Array.from(weakSet);
      quiz.corrections = corrections;

      // Update Subject Mastery (recency weighted)
      const subject = store
        .getSubjectsForUser(userId)
        .find((s) => s.id === quiz.subjectId);
      if (subject) {
        subject.masteryRate = Math.round(
          subject.masteryRate * 0.65 + scorePercent * 0.35
        );
      }

      // Update matching MasteryNodes
      store.state.masteryNodes
        .filter((n) => n.subjectId === quiz.subjectId)
        .forEach((node) => {
          const missed = corrections.some(
            (c) =>
              !c.isCorrect &&
              (c.notionTag.toLowerCase().includes(node.label.toLowerCase()) ||
                node.fullTitle.toLowerCase().includes(c.notionTag.toLowerCase()))
          );
          const hit = corrections.some(
            (c) =>
              c.isCorrect &&
              (c.notionTag.toLowerCase().includes(node.label.toLowerCase()) ||
                node.fullTitle.toLowerCase().includes(c.notionTag.toLowerCase()))
          );
          if (missed) {
            node.masteryPercent = Math.max(25, node.masteryPercent - 12);
          } else if (hit) {
            node.masteryPercent = Math.min(98, node.masteryPercent + 8);
          }
          node.level =
            node.masteryPercent >= 80
              ? 'maitrise'
              : node.masteryPercent >= 55
                ? 'moyen'
                : 'faible';
        });

      // Generate revision recommendations if weak notions exist
      let recs = [] as QuizSession['recommendations'];
      if (quiz.weakNotions.length > 0 && isGeminiConfigured()) {
        try {
          recs = await generateRecommendationsWithGemini(
            quiz.weakNotions,
            quiz.courseId,
            quiz.courseTitle
          );
          if (recs.length > 0) {
            store.state.recommendations = [
              ...recs,
              ...store.state.recommendations.filter(
                (r) => r.courseId !== quiz.courseId
              ),
            ].slice(0, 8);
          }
        } catch (err) {
          if (!(err instanceof GeminiConfigError)) {
            console.warn('[Quiz] Recommendations fallback:', (err as Error).message);
          }
        }
      }
      quiz.recommendations = recs;

      store.recalculateMastery(userId);
      res.json({ quiz });
    }
  );

  // ---------------- FLASHCARDS & NOTIONS ----------------
  router.get(
    '/flashcards',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const courseId = String(req.query.courseId ?? '');
      const userCourseIds = new Set(
        store
          .getSubjectsForUser(req.userId!)
          .flatMap((s) => s.courses.map((c) => c.id))
      );
      const cards = store.state.flashcards.filter(
        (f) => userCourseIds.has(f.courseId) && (!courseId || f.courseId === courseId)
      );
      res.json({ flashcards: cards });
    }
  );

  router.post(
    '/flashcards/:id/review',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const { confidence } = req.body as { confidence?: FlashcardConfidence };
      const card = store.state.flashcards.find((f) => f.id === req.params.id);
      if (!card || !confidence) {
        res.status(404).json({ error: 'Fiche introuvable.' });
        return;
      }
      card.confidence = confidence;
      card.lastReviewedAt = new Date().toISOString();
      store.persist();
      res.json({ flashcard: card });
    }
  );

  return router;
}
