import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';
import { RateLimitResult, RateLimitError } from '../types';
import { rateLimits, collections, features } from '../config';

const db = admin.firestore();

interface RateLimitDoc {
  minuteCount: number;
  minuteReset: admin.firestore.Timestamp;
  hourCount: number;
  hourReset: admin.firestore.Timestamp;
  dayCount: number;
  dayReset: admin.firestore.Timestamp;
  tokensToday: number;
  tokensDayReset: admin.firestore.Timestamp;
}

export async function checkRateLimit(userId: string): Promise<RateLimitResult> {
  if (!features.enableRateLimiting) {
    return { allowed: true, remaining: Infinity, resetAt: new Date() };
  }

  const now = new Date();
  const docRef = db.collection(collections.rateLimits).doc(userId);

  try {
    const result = await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(docRef);
      const data = doc.data() as RateLimitDoc | undefined;

      // Initialize or reset counters
      const minuteReset = data?.minuteReset?.toDate() || new Date(0);
      const hourReset = data?.hourReset?.toDate() || new Date(0);
      const dayReset = data?.dayReset?.toDate() || new Date(0);

      let minuteCount = data?.minuteCount || 0;
      let hourCount = data?.hourCount || 0;
      let dayCount = data?.dayCount || 0;
      let tokensToday = data?.tokensToday || 0;

      // Reset minute counter
      if (now.getTime() - minuteReset.getTime() >= 60000) {
        minuteCount = 0;
      }

      // Reset hour counter
      if (now.getTime() - hourReset.getTime() >= 3600000) {
        hourCount = 0;
      }

      // Reset day counter
      if (now.getTime() - dayReset.getTime() >= 86400000) {
        dayCount = 0;
        tokensToday = 0;
      }

      // Check limits
      if (minuteCount >= rateLimits.requestsPerMinute) {
        const resetAt = new Date(minuteReset.getTime() + 60000);
        return {
          allowed: false,
          remaining: 0,
          resetAt,
          reason: 'Rate limit exceeded (per minute)',
        };
      }

      if (hourCount >= rateLimits.requestsPerHour) {
        const resetAt = new Date(hourReset.getTime() + 3600000);
        return {
          allowed: false,
          remaining: 0,
          resetAt,
          reason: 'Rate limit exceeded (per hour)',
        };
      }

      if (dayCount >= rateLimits.requestsPerDay) {
        const resetAt = new Date(dayReset.getTime() + 86400000);
        return {
          allowed: false,
          remaining: 0,
          resetAt,
          reason: 'Rate limit exceeded (per day)',
        };
      }

      if (tokensToday >= rateLimits.tokensPerDay) {
        const resetAt = new Date(dayReset.getTime() + 86400000);
        return {
          allowed: false,
          remaining: 0,
          resetAt,
          reason: 'Token limit exceeded (per day)',
        };
      }

      // Increment counters
      const updates: Partial<RateLimitDoc> = {
        minuteCount: minuteCount + 1,
        hourCount: hourCount + 1,
        dayCount: dayCount + 1,
      };

      if (now.getTime() - minuteReset.getTime() >= 60000) {
        updates.minuteReset = admin.firestore.Timestamp.now();
        updates.minuteCount = 1;
      }

      if (now.getTime() - hourReset.getTime() >= 3600000) {
        updates.hourReset = admin.firestore.Timestamp.now();
        updates.hourCount = 1;
      }

      if (now.getTime() - dayReset.getTime() >= 86400000) {
        updates.dayReset = admin.firestore.Timestamp.now();
        updates.dayCount = 1;
        updates.tokensToday = 0;
      }

      transaction.set(docRef, updates, { merge: true });

      return {
        allowed: true,
        remaining: Math.min(
          rateLimits.requestsPerMinute - (updates.minuteCount || 0),
          rateLimits.requestsPerDay - (updates.dayCount || 0)
        ),
        resetAt: new Date(now.getTime() + 60000),
      };
    });

    if (!result.allowed) {
      logger.warn('Rate limit exceeded', { userId, reason: result.reason });
      throw new RateLimitError(result.reason || 'Rate limit exceeded', result.resetAt);
    }

    return result;
  } catch (error) {
    if (error instanceof RateLimitError) {
      throw error;
    }
    logger.error('Rate limit check failed', { error });
    // Allow request on error to prevent blocking users
    return { allowed: true, remaining: 0, resetAt: new Date() };
  }
}

export async function updateTokenUsage(userId: string, tokens: number): Promise<void> {
  if (!features.enableRateLimiting) {
    return;
  }

  const docRef = db.collection(collections.rateLimits).doc(userId);

  try {
    await docRef.update({
      tokensToday: admin.firestore.FieldValue.increment(tokens),
    });
  } catch (error) {
    logger.error('Failed to update token usage', { error, userId, tokens });
  }
}

export async function getRateLimitStatus(userId: string): Promise<{
  requestsRemaining: number;
  tokensRemaining: number;
  resetsAt: Date;
}> {
  const docRef = db.collection(collections.rateLimits).doc(userId);
  const doc = await docRef.get();
  const data = doc.data() as RateLimitDoc | undefined;

  const now = new Date();
  const dayReset = data?.dayReset?.toDate() || new Date(0);
  const dayCount = now.getTime() - dayReset.getTime() >= 86400000 ? 0 : (data?.dayCount || 0);
  const tokensToday = now.getTime() - dayReset.getTime() >= 86400000 ? 0 : (data?.tokensToday || 0);

  return {
    requestsRemaining: Math.max(0, rateLimits.requestsPerDay - dayCount),
    tokensRemaining: Math.max(0, rateLimits.tokensPerDay - tokensToday),
    resetsAt: new Date(dayReset.getTime() + 86400000),
  };
}
