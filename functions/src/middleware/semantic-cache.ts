import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';
import { ChatMessage, ChatResponse, AIModel } from '../types';

const db = admin.firestore();

// ============================================
// Configuration
// ============================================

const CACHE_COLLECTION = 'ai_proxy_cache';
const DEFAULT_TTL_HOURS = 24;
const DEFAULT_SIMILARITY_THRESHOLD = 0.9;
const MAX_CACHE_ENTRIES = 10000;

export interface SemanticCacheConfig {
  enabled: boolean;
  ttlHours: number;
  similarityThreshold: number;
  maxEntries: number;
}

export const defaultCacheConfig: SemanticCacheConfig = {
  enabled: true,
  ttlHours: DEFAULT_TTL_HOURS,
  similarityThreshold: DEFAULT_SIMILARITY_THRESHOLD,
  maxEntries: MAX_CACHE_ENTRIES,
};

// ============================================
// Types
// ============================================

interface CacheEntry {
  promptHash: string;
  promptText: string;
  promptEmbedding?: number[];
  model: string;
  response: ChatResponse;
  createdAt: admin.firestore.Timestamp;
  expiresAt: admin.firestore.Timestamp;
  hitCount: number;
  lastHitAt?: admin.firestore.Timestamp;
}

interface CacheStats {
  totalEntries: number;
  hits: number;
  misses: number;
  hitRate: number;
}

// ============================================
// Hash Functions
// ============================================

/**
 * Creates a deterministic hash of the messages for exact matching
 */
function hashMessages(messages: ChatMessage[], model: AIModel): string {
  const content = messages
    .map((m) => {
      const msgContent = typeof m.content === 'string'
        ? m.content
        : JSON.stringify(m.content);
      return `${m.role}:${msgContent}`;
    })
    .join('|');

  const key = `${model}:${content}`;

  // Simple hash function (for exact matching)
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    const char = key.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(16);
}

/**
 * Extracts the main text content from messages for embedding
 */
function extractTextContent(messages: ChatMessage[]): string {
  // Focus on user messages for semantic matching
  return messages
    .filter((m) => m.role === 'user')
    .map((m) => {
      if (typeof m.content === 'string') {
        return m.content;
      }
      if (Array.isArray(m.content)) {
        return m.content
          .filter((p) => p.type === 'text')
          .map((p) => 'text' in p ? p.text : '')
          .join(' ');
      }
      return '';
    })
    .join('\n');
}

/**
 * Simple text similarity using Jaccard similarity on word sets
 * For production, consider using embeddings from OpenAI/Vertex AI
 */
function calculateSimilarity(text1: string, text2: string): number {
  const normalize = (text: string) =>
    text.toLowerCase().replace(/[^\w\s]/g, '').split(/\s+/).filter(Boolean);

  const words1 = new Set(normalize(text1));
  const words2 = new Set(normalize(text2));

  if (words1.size === 0 || words2.size === 0) {
    return 0;
  }

  const intersection = new Set([...words1].filter((x) => words2.has(x)));
  const union = new Set([...words1, ...words2]);

  return intersection.size / union.size;
}

// ============================================
// Cache Operations
// ============================================

/**
 * Looks up a cached response for the given messages
 */
export async function getCachedResponse(
  messages: ChatMessage[],
  model: AIModel,
  config: SemanticCacheConfig = defaultCacheConfig
): Promise<ChatResponse | null> {
  if (!config.enabled) {
    return null;
  }

  const promptHash = hashMessages(messages, model);
  const promptText = extractTextContent(messages);
  const now = admin.firestore.Timestamp.now();

  try {
    // First, try exact match
    const exactMatch = await db
      .collection(CACHE_COLLECTION)
      .where('promptHash', '==', promptHash)
      .where('model', '==', model)
      .where('expiresAt', '>', now)
      .limit(1)
      .get();

    if (!exactMatch.empty) {
      const entry = exactMatch.docs[0];
      const data = entry.data() as CacheEntry;

      // Update hit count
      await entry.ref.update({
        hitCount: admin.firestore.FieldValue.increment(1),
        lastHitAt: now,
      });

      logger.info('Cache hit (exact)', { promptHash, model });
      return data.response;
    }

    // Try semantic matching (for similar but not identical prompts)
    const candidates = await db
      .collection(CACHE_COLLECTION)
      .where('model', '==', model)
      .where('expiresAt', '>', now)
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();

    for (const doc of candidates.docs) {
      const data = doc.data() as CacheEntry;
      const similarity = calculateSimilarity(promptText, data.promptText);

      if (similarity >= config.similarityThreshold) {
        // Update hit count
        await doc.ref.update({
          hitCount: admin.firestore.FieldValue.increment(1),
          lastHitAt: now,
        });

        logger.info('Cache hit (semantic)', {
          promptHash,
          model,
          similarity,
          cachedHash: data.promptHash,
        });
        return data.response;
      }
    }

    logger.info('Cache miss', { promptHash, model });
    return null;
  } catch (error) {
    logger.error('Cache lookup error', { error });
    return null;
  }
}

/**
 * Stores a response in the cache
 */
export async function setCachedResponse(
  messages: ChatMessage[],
  model: AIModel,
  response: ChatResponse,
  config: SemanticCacheConfig = defaultCacheConfig
): Promise<void> {
  if (!config.enabled) {
    return;
  }

  const promptHash = hashMessages(messages, model);
  const promptText = extractTextContent(messages);
  const now = admin.firestore.Timestamp.now();
  const expiresAt = admin.firestore.Timestamp.fromDate(
    new Date(Date.now() + config.ttlHours * 60 * 60 * 1000)
  );

  const entry: CacheEntry = {
    promptHash,
    promptText,
    model,
    response,
    createdAt: now,
    expiresAt,
    hitCount: 0,
  };

  try {
    // Use promptHash as document ID for easy deduplication
    await db.collection(CACHE_COLLECTION).doc(`${model}_${promptHash}`).set(entry);

    logger.info('Cache entry created', { promptHash, model });

    // Cleanup old entries if needed (async, don't wait)
    cleanupExpiredEntries().catch((e) =>
      logger.warn('Cache cleanup error', { error: e })
    );
  } catch (error) {
    logger.error('Cache write error', { error });
  }
}

/**
 * Invalidates cache entries for a specific model
 */
export async function invalidateCache(model?: AIModel): Promise<number> {
  try {
    let query: admin.firestore.Query = db.collection(CACHE_COLLECTION);

    if (model) {
      query = query.where('model', '==', model);
    }

    const snapshot = await query.get();
    const batch = db.batch();

    snapshot.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });

    await batch.commit();

    logger.info('Cache invalidated', { model: model || 'all', count: snapshot.size });
    return snapshot.size;
  } catch (error) {
    logger.error('Cache invalidation error', { error });
    return 0;
  }
}

/**
 * Cleans up expired cache entries
 */
export async function cleanupExpiredEntries(): Promise<number> {
  const now = admin.firestore.Timestamp.now();

  try {
    const expired = await db
      .collection(CACHE_COLLECTION)
      .where('expiresAt', '<=', now)
      .limit(500)
      .get();

    if (expired.empty) {
      return 0;
    }

    const batch = db.batch();
    expired.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });

    await batch.commit();

    logger.info('Cache cleanup completed', { deletedCount: expired.size });
    return expired.size;
  } catch (error) {
    logger.error('Cache cleanup error', { error });
    return 0;
  }
}

/**
 * Gets cache statistics
 */
export async function getCacheStats(): Promise<CacheStats> {
  try {
    const now = admin.firestore.Timestamp.now();

    const snapshot = await db
      .collection(CACHE_COLLECTION)
      .where('expiresAt', '>', now)
      .get();

    let totalHits = 0;
    snapshot.docs.forEach((doc) => {
      const data = doc.data() as CacheEntry;
      totalHits += data.hitCount;
    });

    const totalEntries = snapshot.size;
    const misses = totalEntries; // Each entry represents at least one miss (the original request)

    return {
      totalEntries,
      hits: totalHits,
      misses,
      hitRate: totalEntries > 0 ? totalHits / (totalHits + misses) : 0,
    };
  } catch (error) {
    logger.error('Get cache stats error', { error });
    return {
      totalEntries: 0,
      hits: 0,
      misses: 0,
      hitRate: 0,
    };
  }
}

// ============================================
// Middleware Helper
// ============================================

/**
 * Wraps a chat function with caching
 */
export function withCache<T extends (...args: Parameters<T>) => Promise<ChatResponse>>(
  chatFn: T,
  config: SemanticCacheConfig = defaultCacheConfig
): T {
  return (async (
    messages: ChatMessage[],
    model: AIModel,
    ...rest: unknown[]
  ): Promise<ChatResponse> => {
    // Check cache first
    const cached = await getCachedResponse(messages, model, config);
    if (cached) {
      return cached;
    }

    // Call the actual function
    const response = await chatFn(messages, model, ...rest);

    // Cache the response (don't cache tool calls as they're context-dependent)
    if (!response.toolCalls || response.toolCalls.length === 0) {
      await setCachedResponse(messages, model, response, config);
    }

    return response;
  }) as T;
}
