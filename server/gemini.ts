import { GoogleGenAI, Type } from '@google/genai';
import type {
  CourseDefinition,
  QuizQuestion,
  RevisionRecommendation,
} from '../src/types/memorix.ts';

export class GeminiConfigError extends Error {
  public readonly statusCode = 503;
  constructor(
    message = 'GEMINI_API_KEY manquant. Configurez votre clé dans Settings > Secrets.'
  ) {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

function resolveGeminiApiKey(): string | null {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_AI_API_KEY,
    process.env.API_KEY,
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed && trimmed !== 'MY_GEMINI_API_KEY') {
      return trimmed;
    }
  }
  return null;
}

export function isGeminiConfigured(): boolean {
  return resolveGeminiApiKey() !== null;
}

export function assertGeminiConfigured(): void {
  if (!isGeminiConfigured()) {
    throw new GeminiConfigError();
  }
}

function getAiClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    throw new GeminiConfigError();
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeGeminiError(err: unknown): Error {
  if (err instanceof GeminiConfigError) return err;
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(raw)) {
    return new GeminiConfigError(
      'Clé Gemini invalide ou refusée. Vérifiez GEMINI_API_KEY dans Settings > Secrets.'
    );
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return new Error(
      'Quota API Gemini temporairement atteint. Réessayez dans quelques instants ou vérifiez votre clé dans Settings > Secrets.'
    );
  }
  return err instanceof Error ? err : new Error(raw);
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        !(err instanceof GeminiConfigError) &&
        !/API_KEY_INVALID|PERMISSION_DENIED|INVALID_ARGUMENT/i.test(msg) &&
        attempt < maxAttempts;
      if (!isRetryable) {
        throw normalizeGeminiError(err);
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
  }
  throw normalizeGeminiError(lastErr);
}

export async function embedText(text: string): Promise<number[]> {
  const ai = getAiClient();
  const clean = text.trim().slice(0, 8000);
  if (!clean) return [];

  const result = await withGeminiRetry(() =>
    ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [clean],
    })
  );

  const values = result.embeddings?.[0]?.values;
  if (!values || !Array.isArray(values) || values.length === 0) {
    throw new Error("Impossible de générer l'embedding Gemini.");
  }
  return values;
}

export async function extractTextFromImage(
  base64Data: string,
  mimeType: string
): Promise<{ text: string; unreadable: boolean; reason?: string }> {
  const ai = getAiClient();
  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text:
              "Extrais fidèlement tout le texte et les schémas lisibles de cette photo de cours ou tableau universitaire. " +
              "Si l'image est trop floue, trop sombre ou ne contient aucun texte de cours exploitable, marque unreadable=true et explique brièvement pourquoi en français.",
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            unreadable: { type: Type.BOOLEAN },
            reason: { type: Type.STRING },
            extractedText: { type: Type.STRING },
          },
          required: ['unreadable', 'extractedText'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    unreadable?: boolean;
    reason?: string;
    extractedText?: string;
  };

  return {
    text: (parsed.extractedText ?? '').trim(),
    unreadable: Boolean(parsed.unreadable) || !(parsed.extractedText ?? '').trim(),
    reason: parsed.reason,
  };
}

export async function extractTextFromPdfWithGemini(
  base64Data: string
): Promise<string[]> {
  const ai = getAiClient();
  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: base64Data,
            },
          },
          {
            text:
              'Extrais le contenu textuel page par page de ce document PDF de cours universitaire. ' +
              'Retourne un tableau JSON de chaînes (une chaîne par page).',
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            pages: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['pages'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{"pages":[]}').trim()) as {
    pages?: string[];
  };
  return (parsed.pages ?? []).map((p) => p.trim()).filter(Boolean);
}

export async function transcribeAudioNote(
  base64Data: string,
  mimeType: string
): Promise<string> {
  const ai = getAiClient();
  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: 'Transcris fidèlement cette note vocale de cours universitaire en français avec une ponctuation claire.',
          },
        ],
      },
    })
  );

  return (response.text ?? '').trim();
}

export async function answerGroundedQuestion(
  question: string,
  chunks: Array<{
    id: string;
    docName: string;
    chapterLabel: string;
    pageNumber: number;
    textContent: string;
    score: number;
  }>
): Promise<{
  answer: string;
  outOfScope: boolean;
  citedChunkIds: string[];
}> {
  const ai = getAiClient();
  const contextBlock = chunks
    .map(
      (c) =>
        `[CHUNK_ID=${c.id} | SOURCE=${c.docName} | ${c.chapterLabel} p.${c.pageNumber} | SCORE=${c.score.toFixed(2)}]\n${c.textContent}`
    )
    .join('\n\n---\n\n');

  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Question de l'étudiant : "${question}"\n\nPassages extraits des cours :\n${contextBlock}`,
      config: {
        systemInstruction:
          "Tu es l'assistant pédagogique Memorix. Réponds UNIQUEMENT à partir des passages fournis ci-dessous. " +
          "N'utilise JAMAIS de connaissances externes. Si les passages ne contiennent pas la réponse à la question, " +
          "mets outOfScope=true et answer='Pas d\\'information dans vos cours.' avec citedChunkIds=[]. " +
          "Sinon, rédige une réponse claire, concise et structurée en français (2 à 5 phrases) et cite uniquement les CHUNK_ID réellement utilisés.",
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            outOfScope: { type: Type.BOOLEAN },
            answer: { type: Type.STRING },
            citedChunkIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['outOfScope', 'answer', 'citedChunkIds'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    outOfScope?: boolean;
    answer?: string;
    citedChunkIds?: string[];
  };

  const validIds = new Set(chunks.map((c) => c.id));
  const verifiedCitations = (parsed.citedChunkIds ?? []).filter((id) =>
    validIds.has(id)
  );

  if (parsed.outOfScope || verifiedCitations.length === 0) {
    return {
      outOfScope: true,
      answer:
        "Pas d'information dans vos cours. Aucun passage pertinent n'a été trouvé dans les documents indexés.",
      citedChunkIds: [],
    };
  }

  return {
    outOfScope: false,
    answer: (parsed.answer ?? '').trim(),
    citedChunkIds: verifiedCitations,
  };
}

export async function generateCourseSummaryWithGemini(
  courseTitle: string,
  chunksText: string
): Promise<{
  keyPoints: string[];
  definitions: CourseDefinition[];
}> {
  const ai = getAiClient();
  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Cours : ${courseTitle}\n\nExtraits du cours :\n${chunksText.slice(0, 24000)}`,
      config: {
        systemInstruction:
          'Synthétise ce cours universitaire en français uniquement à partir des extraits fournis. ' +
          'Fournis 4 à 6 points clés précis et 3 à 6 définitions essentielles à retenir.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            keyPoints: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            definitions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  definition: { type: Type.STRING },
                },
                required: ['term', 'definition'],
              },
            },
          },
          required: ['keyPoints', 'definitions'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    keyPoints?: string[];
    definitions?: CourseDefinition[];
  };

  return {
    keyPoints: (parsed.keyPoints ?? []).slice(0, 6),
    definitions: (parsed.definitions ?? []).slice(0, 6),
  };
}

export async function generateQuizWithGemini(
  courseTitle: string,
  chunks: Array<{
    id: string;
    chapterLabel: string;
    pageNumber: number;
    textContent: string;
  }>,
  weakNotions: string[],
  count: number
): Promise<Omit<QuizQuestion, 'id' | 'citation'>[]> {
  const ai = getAiClient();
  const context = chunks
    .slice(0, 20)
    .map(
      (c) =>
        `[${c.chapterLabel} • p.${c.pageNumber}]\n${c.textContent}`
    )
    .join('\n\n');

  const focusHint =
    weakNotions.length > 0
      ? `Priorise en particulier ces notions faibles : ${weakNotions.join(', ')}.`
      : 'Couvre équitablement les notions clés du chapitre.';

  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Cours : ${courseTitle}\n${focusHint}\nGénère exactement ${count} questions QCM à 4 choix.\n\nContenu du cours :\n${context}`,
      config: {
        systemInstruction:
          'Crée des QCM universitaires rigoureux en français basés exclusivement sur les extraits fournis. ' +
          'Chaque question doit avoir exactement 4 options distinctes, un correctIndex entre 0 et 3, une explication pédagogique courte, ' +
          'un notionTag concis (ex: "OSPF", "Vecteur de distance"), et un sourceLabel exact (ex: "Chap. 3 • p.12").',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  prompt: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                  notionTag: { type: Type.STRING },
                  sourceLabel: { type: Type.STRING },
                },
                required: [
                  'prompt',
                  'options',
                  'correctIndex',
                  'explanation',
                  'notionTag',
                  'sourceLabel',
                ],
              },
            },
          },
          required: ['questions'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{"questions":[]}').trim()) as {
    questions?: Array<{
      prompt: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      notionTag: string;
      sourceLabel: string;
    }>;
  };

  return (parsed.questions ?? [])
    .filter((q) => Array.isArray(q.options) && q.options.length === 4)
    .slice(0, count)
    .map((q) => ({
      prompt: q.prompt,
      options: q.options,
      correctIndex: Math.min(3, Math.max(0, Number(q.correctIndex) || 0)),
      explanation: q.explanation,
      notionTag: q.notionTag,
      sourceLabel: q.sourceLabel,
    }));
}

export async function generateFlashcardsWithGemini(
  courseTitle: string,
  chunksText: string
): Promise<Array<{ question: string; answer: string; sourceLabel: string }>> {
  const ai = getAiClient();
  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Cours : ${courseTitle}\n\nExtraits :\n${chunksText.slice(0, 16000)}`,
      config: {
        systemInstruction:
          'Génère 4 à 6 fiches de révision (question courte au recto, réponse précise au verso, sourceLabel ex: "Chap. 3 • p.12") en français, ' +
          'strictement à partir du contenu fourni.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            cards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  answer: { type: Type.STRING },
                  sourceLabel: { type: Type.STRING },
                },
                required: ['question', 'answer', 'sourceLabel'],
              },
            },
          },
          required: ['cards'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{"cards":[]}').trim()) as {
    cards?: Array<{ question: string; answer: string; sourceLabel: string }>;
  };

  return parsed.cards ?? [];
}

export async function generateRecommendationsWithGemini(
  weakNotions: string[],
  courseId: string,
  courseTitle: string
): Promise<RevisionRecommendation[]> {
  if (weakNotions.length === 0) return [];
  const ai = getAiClient();
  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Cours : ${courseTitle}\nNotions faibles détectées : ${weakNotions.join(', ')}`,
      config: {
        systemInstruction:
          'Génère une liste de recommandations de révision priorisées en français pour les notions faibles détectées.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  priority: {
                    type: Type.STRING,
                    description: 'Prioritaire, Important, ou À consolider',
                  },
                  notionName: { type: Type.STRING },
                  sourceLabel: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['priority', 'notionName', 'sourceLabel', 'reason'],
              },
            },
          },
          required: ['items'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{"items":[]}').trim()) as {
    items?: Array<{
      priority: string;
      notionName: string;
      sourceLabel: string;
      reason: string;
    }>;
  };

  return (parsed.items ?? []).map((item, idx) => ({
    id: `rec-${Date.now()}-${idx}`,
    priority:
      item.priority === 'Prioritaire' || item.priority === 'Important'
        ? item.priority
        : 'À consolider',
    notionName: item.notionName,
    courseId,
    sourceLabel: item.sourceLabel || courseTitle,
    reason: item.reason,
  }));
}
