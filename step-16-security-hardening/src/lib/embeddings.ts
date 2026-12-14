/**
 * Deterministic local embeddings.
 *
 * Production uses a hosted embedding model (Workers AI or an API) and pgvector.
 * Locally the server needs a vector space that never calls the network, so this
 * module builds a hashed bag-of-words vector: every token is hashed into one
 * of `DIMENSIONS` buckets and the vector is normalised. The same text always
 * gives the same vector, which is what the retrieval tests rely on.
 */

export const DIMENSIONS = 256;

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "how",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "that",
  "the",
  "to",
  "was",
  "what",
  "when",
  "where",
  "which",
  "who",
  "with",
]);

export function tokenize(text: string): string[] {
  return String(text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

function hash(token: string): number {
  let hash = 2166136261;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function embed(text: string, dimensions = DIMENSIONS): number[] {
  const vector = new Array<number>(dimensions).fill(0);
  const tokens = tokenize(text);
  for (const token of tokens) {
    vector[hash(token) % dimensions] += 1;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) return vector;
  return vector.map((value) => value / norm);
}

/**
 * Query coverage: the share of the query's tokens that the chunk contains.
 *
 * A cosine score is harsh on short questions, so retrieval scores with
 * coverage instead: a chunk that contains every word of the question scores
 * 1, a chunk that contains half of them scores 0.5.
 */
export function coverage(query: string, chunk: string): number {
  const queryTokens = new Set(tokenize(query));
  if (queryTokens.size === 0) return 0;
  const chunkTokens = new Set(tokenize(chunk));
  let hits = 0;
  for (const token of queryTokens) {
    if (chunkTokens.has(token)) hits += 1;
  }
  return hits / queryTokens.size;
}

export function cosineSimilarity(left: number[], right: number[]): number {
  if (left.length !== right.length) {
    throw new Error("Vectors must have the same length");
  }
  let dot = 0;
  let normLeft = 0;
  let normRight = 0;
  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index];
    normLeft += left[index] * left[index];
    normRight += right[index] * right[index];
  }
  if (normLeft === 0 || normRight === 0) return 0;
  return dot / (Math.sqrt(normLeft) * Math.sqrt(normRight));
}
