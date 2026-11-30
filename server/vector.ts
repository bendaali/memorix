import type { ChunkVectorRecord } from '../src/types/memorix.ts';

export function chunkTextByPages(
  pages: string[],
  maxChunkChars = 750,
  overlapChars = 120
): Array<{ pageNumber: number; textContent: string }> {
  const chunks: Array<{ pageNumber: number; textContent: string }> = [];

  pages.forEach((rawPage, idx) => {
    const pageNumber = idx + 1;
    const text = rawPage.replace(/\s+/g, ' ').trim();
    if (!text) return;

    if (text.length <= maxChunkChars) {
      chunks.push({ pageNumber, textContent: text });
      return;
    }

    let start = 0;
    while (start < text.length) {
      const end = Math.min(text.length, start + maxChunkChars);
      const slice = text.slice(start, end).trim();
      if (slice.length > 30) {
        chunks.push({ pageNumber, textContent: slice });
      }
      if (end >= text.length) break;
      start = Math.max(0, end - overlapChars);
    }
  });

  return chunks;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function lexicalSimilarity(query: string, text: string): number {
  const stopWords = new Set([
    'dans',
    'avec',
    'pour',
    'quel',
    'quelle',
    'quels',
    'quelles',
    'entre',
    'comment',
    'pourquoi',
    'cest',
    'quoi',
    'vous',
    'nous',
    'leur',
    'leurs',
    'sont',
    'etre',
    'avoir',
    'plus',
    'moins',
    'une',
    'des',
    'les',
  ]);
  const tokenize = (input: string) =>
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !stopWords.has(w));

  const qTokens = Array.from(new Set(tokenize(query)));
  if (qTokens.length === 0) return 0;

  const normalizedText = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  let matches = 0;
  for (const token of qTokens) {
    if (normalizedText.includes(token)) {
      matches += 1;
    }
  }
  const ratio = matches / qTokens.length;
  return ratio > 0 ? 0.35 + ratio * 0.55 : 0;
}

export function rankChunks(
  query: string,
  queryEmbedding: number[] | null,
  chunks: ChunkVectorRecord[],
  topK = 5
): Array<ChunkVectorRecord & { score: number }> {
  const scored = chunks.map((chunk) => {
    let vectorScore = 0;
    if (queryEmbedding && chunk.embedding && chunk.embedding.length === queryEmbedding.length) {
      vectorScore = cosineSimilarity(queryEmbedding, chunk.embedding);
    }
    const lexScore = lexicalSimilarity(query, chunk.textContent);

    // Combine vector similarity with lexical boost when vectors exist;
    // otherwise rely on calibrated lexical score for pre-seeded items awaiting lazy embedding.
    const score =
      vectorScore > 0
        ? Math.min(0.99, vectorScore * 0.8 + lexScore * 0.25)
        : lexScore;

    return {
      ...chunk,
      score,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

export async function syncChunksToQdrantIfConfigured(
  chunks: ChunkVectorRecord[]
): Promise<void> {
  const qdrantUrl = process.env.QDRANT_URL?.replace(/\/$/, '');
  if (!qdrantUrl || chunks.length === 0 || !chunks[0].embedding?.length) return;

  const collection = process.env.QDRANT_COLLECTION || 'memorix_chunks';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (process.env.QDRANT_API_KEY) {
    headers['api-key'] = process.env.QDRANT_API_KEY;
  }

  try {
    const dim = chunks[0].embedding.length;
    await fetch(`${qdrantUrl}/collections/${collection}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        vectors: { size: dim, distance: 'Cosine' },
      }),
    });

    await fetch(`${qdrantUrl}/collections/${collection}/points`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        points: chunks
          .filter((c) => c.embedding && c.embedding.length === dim)
          .map((c) => ({
            id: c.id,
            vector: c.embedding,
            payload: {
              userId: c.userId,
              courseId: c.courseId,
              documentId: c.documentId,
              docName: c.docName,
              chapterLabel: c.chapterLabel,
              pageNumber: c.pageNumber,
              textContent: c.textContent,
            },
          })),
      }),
    });
  } catch (err) {
    console.warn('[Qdrant optional sync skipped]:', (err as Error).message);
  }
}
