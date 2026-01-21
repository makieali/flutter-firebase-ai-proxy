import * as admin from 'firebase-admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { z } from 'zod';

import { AuthenticationError, ValidationError } from '../types';
import { verifyAuth, verifyAppCheck } from '../middleware';
import { getCacheStats, invalidateCache, cleanupExpiredEntries } from '../middleware/semantic-cache';
import { collections, features, pricing } from '../config';

const db = admin.firestore();

// ============================================
// Types
// ============================================

interface CostBreakdown {
  model: string;
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cost: number;
}

interface UserCostSummary {
  userId: string;
  email?: string;
  totalRequests: number;
  totalTokens: number;
  totalCost: number;
  lastRequestAt?: Date;
}

interface CostReport {
  period: {
    start: Date;
    end: Date;
  };
  summary: {
    totalRequests: number;
    totalTokens: number;
    totalCost: number;
  };
  byModel: CostBreakdown[];
  byUser: UserCostSummary[];
  byDay: Array<{
    date: string;
    requests: number;
    tokens: number;
    cost: number;
  }>;
}

// ============================================
// Admin Check
// ============================================

const ADMIN_UIDS: string[] = []; // Add admin user IDs here, or use custom claims

async function verifyAdmin(userId: string): Promise<boolean> {
  // Check if user is in admin list
  if (ADMIN_UIDS.includes(userId)) {
    return true;
  }

  // Check for admin custom claim
  try {
    const user = await admin.auth().getUser(userId);
    return user.customClaims?.admin === true;
  } catch {
    return false;
  }
}

// ============================================
// Cost Monitoring Endpoints
// ============================================

const CostReportSchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  days: z.number().min(1).max(365).default(30),
});

/**
 * Get comprehensive cost report (admin only)
 */
export const getCostReport = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      // Verify admin access
      const isAdmin = await verifyAdmin(authContext.userId);
      if (!isAdmin) {
        throw new AuthenticationError('Admin access required');
      }

      const parseResult = CostReportSchema.safeParse(request.data || {});
      if (!parseResult.success) {
        throw new ValidationError('Invalid request', {
          errors: parseResult.error.errors,
        });
      }

      const { startDate, endDate, days } = parseResult.data;

      // Calculate date range
      const end = endDate ? new Date(endDate) : new Date();
      const start = startDate
        ? new Date(startDate)
        : new Date(end.getTime() - days * 86400000);

      // Fetch usage data
      const usageSnapshot = await db
        .collection(collections.usage)
        .where('timestamp', '>=', admin.firestore.Timestamp.fromDate(start))
        .where('timestamp', '<=', admin.firestore.Timestamp.fromDate(end))
        .orderBy('timestamp', 'asc')
        .get();

      // Aggregate data
      const byModel = new Map<string, CostBreakdown>();
      const byUser = new Map<string, UserCostSummary>();
      const byDay = new Map<string, { requests: number; tokens: number; cost: number }>();

      let totalRequests = 0;
      let totalTokens = 0;
      let totalCost = 0;

      for (const doc of usageSnapshot.docs) {
        const data = doc.data();
        const model = data.model as string;
        const userId = data.userId as string;
        const timestamp = data.timestamp?.toDate() as Date;
        const date = timestamp?.toISOString().split('T')[0] || 'unknown';
        const promptTokens = data.promptTokens as number || 0;
        const completionTokens = data.completionTokens as number || 0;
        const tokens = data.totalTokens as number || 0;
        const cost = data.estimatedCost as number || 0;

        totalRequests++;
        totalTokens += tokens;
        totalCost += cost;

        // By model
        const modelEntry = byModel.get(model) || {
          model,
          requests: 0,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          cost: 0,
        };
        modelEntry.requests++;
        modelEntry.promptTokens += promptTokens;
        modelEntry.completionTokens += completionTokens;
        modelEntry.totalTokens += tokens;
        modelEntry.cost += cost;
        byModel.set(model, modelEntry);

        // By user
        const userEntry = byUser.get(userId) || {
          userId,
          totalRequests: 0,
          totalTokens: 0,
          totalCost: 0,
        };
        userEntry.totalRequests++;
        userEntry.totalTokens += tokens;
        userEntry.totalCost += cost;
        userEntry.lastRequestAt = timestamp;
        byUser.set(userId, userEntry);

        // By day
        const dayEntry = byDay.get(date) || { requests: 0, tokens: 0, cost: 0 };
        dayEntry.requests++;
        dayEntry.tokens += tokens;
        dayEntry.cost += cost;
        byDay.set(date, dayEntry);
      }

      const report: CostReport = {
        period: { start, end },
        summary: {
          totalRequests,
          totalTokens,
          totalCost: Math.round(totalCost * 1000000) / 1000000,
        },
        byModel: Array.from(byModel.values()).map((m) => ({
          ...m,
          cost: Math.round(m.cost * 1000000) / 1000000,
        })),
        byUser: Array.from(byUser.values())
          .sort((a, b) => b.totalCost - a.totalCost)
          .slice(0, 100)
          .map((u) => ({
            ...u,
            totalCost: Math.round(u.totalCost * 1000000) / 1000000,
          })),
        byDay: Array.from(byDay.entries())
          .map(([date, stats]) => ({
            date,
            ...stats,
            cost: Math.round(stats.cost * 1000000) / 1000000,
          }))
          .sort((a, b) => a.date.localeCompare(b.date)),
      };

      return { success: true, data: report };
    } catch (error) {
      logger.error('Get cost report error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      if (error instanceof ValidationError) {
        throw new HttpsError('invalid-argument', error.message);
      }

      throw new HttpsError('internal', 'Failed to get cost report');
    }
  }
);

/**
 * Get current pricing configuration
 */
export const getPricing = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      await verifyAuth(request);
      await verifyAppCheck(request);

      return {
        success: true,
        data: {
          models: Object.entries(pricing).map(([model, prices]) => ({
            model,
            inputPrice: prices.input,
            outputPrice: prices.output,
            currency: 'USD',
            per: 1000,
          })),
        },
      };
    } catch (error) {
      logger.error('Get pricing error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      throw new HttpsError('internal', 'Failed to get pricing');
    }
  }
);

// ============================================
// Cache Management Endpoints
// ============================================

/**
 * Get cache statistics (admin only)
 */
export const getCacheStatsFn = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const isAdmin = await verifyAdmin(authContext.userId);
      if (!isAdmin) {
        throw new AuthenticationError('Admin access required');
      }

      const stats = await getCacheStats();

      return { success: true, data: stats };
    } catch (error) {
      logger.error('Get cache stats error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      throw new HttpsError('internal', 'Failed to get cache stats');
    }
  }
);

const InvalidateCacheSchema = z.object({
  model: z.string().optional(),
});

/**
 * Invalidate cache (admin only)
 */
export const invalidateCacheFn = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const isAdmin = await verifyAdmin(authContext.userId);
      if (!isAdmin) {
        throw new AuthenticationError('Admin access required');
      }

      const parseResult = InvalidateCacheSchema.safeParse(request.data || {});
      if (!parseResult.success) {
        throw new ValidationError('Invalid request', {
          errors: parseResult.error.errors,
        });
      }

      const model = parseResult.data.model as any;
      const deletedCount = await invalidateCache(model);

      return {
        success: true,
        data: { deletedCount, model: model || 'all' },
      };
    } catch (error) {
      logger.error('Invalidate cache error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      throw new HttpsError('internal', 'Failed to invalidate cache');
    }
  }
);

/**
 * Cleanup expired cache entries (admin only)
 */
export const cleanupCacheFn = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const isAdmin = await verifyAdmin(authContext.userId);
      if (!isAdmin) {
        throw new AuthenticationError('Admin access required');
      }

      const deletedCount = await cleanupExpiredEntries();

      return { success: true, data: { deletedCount } };
    } catch (error) {
      logger.error('Cleanup cache error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      throw new HttpsError('internal', 'Failed to cleanup cache');
    }
  }
);

// ============================================
// Budget Alerts
// ============================================

interface BudgetAlert {
  id: string;
  userId: string;
  threshold: number;
  period: 'daily' | 'weekly' | 'monthly';
  notificationEmail?: string;
  enabled: boolean;
}

const BUDGET_ALERTS_COLLECTION = 'ai_proxy_budget_alerts';

const SetBudgetAlertSchema = z.object({
  threshold: z.number().positive(),
  period: z.enum(['daily', 'weekly', 'monthly']),
  notificationEmail: z.string().email().optional(),
  enabled: z.boolean().default(true),
});

/**
 * Set a budget alert for the current user
 */
export const setBudgetAlert = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const parseResult = SetBudgetAlertSchema.safeParse(request.data);
      if (!parseResult.success) {
        throw new ValidationError('Invalid request', {
          errors: parseResult.error.errors,
        });
      }

      const { threshold, period, notificationEmail, enabled } = parseResult.data;

      const alertId = `${authContext.userId}_${period}`;
      const alert: BudgetAlert = {
        id: alertId,
        userId: authContext.userId,
        threshold,
        period,
        notificationEmail,
        enabled,
      };

      await db.collection(BUDGET_ALERTS_COLLECTION).doc(alertId).set(alert);

      return { success: true, data: alert };
    } catch (error) {
      logger.error('Set budget alert error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      if (error instanceof ValidationError) {
        throw new HttpsError('invalid-argument', error.message);
      }

      throw new HttpsError('internal', 'Failed to set budget alert');
    }
  }
);

/**
 * Get budget alerts for the current user
 */
export const getBudgetAlerts = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const snapshot = await db
        .collection(BUDGET_ALERTS_COLLECTION)
        .where('userId', '==', authContext.userId)
        .get();

      const alerts = snapshot.docs.map((doc) => doc.data() as BudgetAlert);

      return { success: true, data: alerts };
    } catch (error) {
      logger.error('Get budget alerts error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      throw new HttpsError('internal', 'Failed to get budget alerts');
    }
  }
);

const DeleteBudgetAlertSchema = z.object({
  period: z.enum(['daily', 'weekly', 'monthly']),
});

/**
 * Delete a budget alert
 */
export const deleteBudgetAlert = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const parseResult = DeleteBudgetAlertSchema.safeParse(request.data);
      if (!parseResult.success) {
        throw new ValidationError('Invalid request', {
          errors: parseResult.error.errors,
        });
      }

      const alertId = `${authContext.userId}_${parseResult.data.period}`;
      await db.collection(BUDGET_ALERTS_COLLECTION).doc(alertId).delete();

      return { success: true, data: { deleted: true } };
    } catch (error) {
      logger.error('Delete budget alert error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      if (error instanceof ValidationError) {
        throw new HttpsError('invalid-argument', error.message);
      }

      throw new HttpsError('internal', 'Failed to delete budget alert');
    }
  }
);
