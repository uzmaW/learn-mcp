import type { AppEnv } from "../types";
import { DIMENSIONS, coverage, embed } from "./embeddings";

export interface KnowledgeDocument {
  id: string;
  companyId: string;
  path: string;
  title: string;
  sourceType: string;
  contentHash: string;
  createdAt: string;
}

export interface KnowledgeChunk {
  id: string;
  documentId: string;
  companyId: string;
  chunkIndex: number;
  content: string;
  embedding: number[];
}

export interface KnowledgeResult {
  documentId: string;
  path: string;
  title: string;
  chunkIndex: number;
  content: string;
  score: number;
}

export function chunkText(text: string, maxChars = 1200): string[] {
  const paragraphs = String(text ?? "")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const paragraph of paragraphs) {
    if (current.length + paragraph.length + 2 <= maxChars) {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
      continue;
    }
    if (current) chunks.push(current);
    current = paragraph;
  }
  if (current) chunks.push(current);
  if (chunks.length === 0 && text.trim()) chunks.push(text.trim());
  return chunks;
}

async function contentHash(content: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(content),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function storeDocument(
  env: AppEnv,
  input: {
    companyId: string;
    path: string;
    title: string;
    content: string;
    sourceType?: string;
  },
): Promise<{ document: KnowledgeDocument; chunks: number }> {
  const hash = await contentHash(input.content);
  const documentId = crypto.randomUUID();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO documents (id, company_id, path, title, source_type, content_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      documentId,
      input.companyId,
      input.path,
      input.title,
      input.sourceType ?? "text",
      hash,
      now,
    )
    .run();

  const chunks = chunkText(input.content);
  const statements = chunks.map((content, index) =>
    env.DB.prepare(
      `INSERT INTO document_chunks (id, document_id, company_id, chunk_index, content, embedding, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      documentId,
      input.companyId,
      index,
      content,
      JSON.stringify(embed(content)),
      now,
    ),
  );
  if (statements.length > 0) await env.DB.batch(statements);

  return {
    document: {
      id: documentId,
      companyId: input.companyId,
      path: input.path,
      title: input.title,
      sourceType: input.sourceType ?? "text",
      contentHash: hash,
      createdAt: now,
    },
    chunks: chunks.length,
  };
}

export async function listDocuments(
  env: AppEnv,
  companyId: string,
): Promise<KnowledgeDocument[]> {
  const rows = await env.DB.prepare(
    "SELECT id, company_id, path, title, source_type, content_hash, created_at FROM documents WHERE company_id = ? ORDER BY created_at DESC",
  )
    .bind(companyId)
    .all<{
      id: string;
      company_id: string;
      path: string;
      title: string;
      source_type: string;
      content_hash: string;
      created_at: string;
    }>();
  return rows.results.map((row) => ({
    id: row.id,
    companyId: row.company_id,
    path: row.path,
    title: row.title,
    sourceType: row.source_type,
    contentHash: row.content_hash,
    createdAt: row.created_at,
  }));
}

export async function searchDocuments(
  env: AppEnv,
  input: {
    companyId: string;
    query: string;
    limit: number;
    minScore: number;
  },
): Promise<KnowledgeResult[]> {
  const rows = await env.DB.prepare(
    `SELECT c.id, c.document_id, c.chunk_index, c.content, c.embedding, d.path, d.title
     FROM document_chunks c JOIN documents d ON d.id = c.document_id
     WHERE c.company_id = ?`,
  )
    .bind(input.companyId)
    .all<{
      id: string;
      document_id: string;
      chunk_index: number;
      content: string;
      embedding: string;
      path: string;
      title: string;
    }>();

  const queryVector = embed(input.query);
  const scored = rows.results.map((row) => {
    const score = coverage(input.query, row.content);
    return {
      documentId: row.document_id,
      path: row.path,
      title: row.title,
      chunkIndex: row.chunk_index,
      content: row.content,
      score,
      vector: queryVector,
    };
  });

  return scored
    .filter((row) => row.score >= input.minScore)
    .sort((left, right) => right.score - left.score)
    .slice(0, input.limit)
    .map(({ vector: _vector, ...row }) => row);
}

export async function logSearchQuery(
  env: AppEnv,
  input: {
    companyId: string;
    userId: string;
    query: string;
    resultCount: number;
  },
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO search_queries (id, company_id, user_id, query, result_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      input.companyId,
      input.userId,
      input.query,
      input.resultCount,
      new Date().toISOString(),
    )
    .run();
}

export { DIMENSIONS };
