import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';
import { UsageRecord, UserUsageStats, AIModel } from '../types';
import { collections, features, calculateCost } from '../config';

const db = admin.firestore();

export async function trackUsage(
  userId: string,
  model: AIModel,
  promptTokens: number,
  completionTokens: number
): Promise<void> {
  if (!features.enableUsageTracking) {
    return;
  }

  const totalTokens = promptTokens + completionTokens;
  const estimatedCost = calculateCost(model, promptTokens, completionTokens);

  const record: UsageRecord = {
    userId,
    timestamp: new Date(),
    model,
    promptTokens,
    completionTokens,
    totalTokens,
    estimatedCost,
  };

  try {
    // Add usage record
    await db.collection(collections.usage).add({
      ...record,
      timestamp: admin.firestore.Timestamp.now(),
    });

    // Update user stats
    const userRef = db.collection(collections.users).doc(userId);
    await userRef.set(
      {
        totalRequests: admin.firestore.FieldValue.increment(1),
        totalTokens: admin.firestore.FieldValue.increment(totalTokens),
        totalPromptTokens: admin.firestore.FieldValue.increment(promptTokens),
        totalCompletionTokens: admin.firestore.FieldValue.increment(completionTokens),
        totalEstimatedCost: admin.firestore.FieldValue.increment(estimatedCost),
        lastRequestAt: admin.firestore.Timestamp.now(),
        models: {
          [model]: admin.firestore.FieldValue.increment(1),
        },
      },
      { merge: true }
    );

    logger.info('Usage tracked', {
      userId,
      model,
      totalTokens,
      estimatedCost,
    });
  } catch (error) {
    logger.error('Failed to track usage', { error, userId, model });
  }
}

export async function getUserUsageStats(userId: string): Promise<UserUsageStats> {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const oneMinuteAgo = new Date(now.getTime() - 60000);

  try {
    // Get today's usage
    const todaySnapshot = await db
      .collection(collections.usage)
      .where('userId', '==', userId)
      .where('timestamp', '>=', admin.firestore.Timestamp.fromDate(startOfDay))
      .get();

    // Get last minute's usage
    const minuteSnapshot = await db
      .collection(collections.usage)
      .where('userId', '==', userId)
      .where('timestamp', '>=', admin.firestore.Timestamp.fromDate(oneMinuteAgo))
      .get();

    // Get user totals
    const userDoc = await db.collection(collections.users).doc(userId).get();
    const userData = userDoc.data();

    let tokensToday = 0;
    let costToday = 0;

    todaySnapshot.forEach((doc) => {
      const data = doc.data();
      tokensToday += data.totalTokens || 0;
      costToday += data.estimatedCost || 0;
    });

    return {
      requestsToday: todaySnapshot.size,
      requestsThisMinute: minuteSnapshot.size,
      tokensToday,
      totalRequests: userData?.totalRequests || 0,
      totalTokens: userData?.totalTokens || 0,
      estimatedCostToday: Math.round(costToday * 1000000) / 1000000,
      estimatedCostTotal: Math.round((userData?.totalEstimatedCost || 0) * 1000000) / 1000000,
    };
  } catch (error) {
    logger.error('Failed to get usage stats', { error, userId });
    return {
      requestsToday: 0,
      requestsThisMinute: 0,
      tokensToday: 0,
      totalRequests: 0,
      totalTokens: 0,
      estimatedCostToday: 0,
      estimatedCostTotal: 0,
    };
  }
}

export async function getUsageHistory(
  userId: string,
  days: number = 30
): Promise<Array<{ date: string; requests: number; tokens: number; cost: number }>> {
  const now = new Date();
  const startDate = new Date(now.getTime() - days * 86400000);

  try {
    const snapshot = await db
      .collection(collections.usage)
      .where('userId', '==', userId)
      .where('timestamp', '>=', admin.firestore.Timestamp.fromDate(startDate))
      .orderBy('timestamp', 'asc')
      .get();

    // Group by date
    const byDate = new Map<string, { requests: number; tokens: number; cost: number }>();

    snapshot.forEach((doc) => {
      const data = doc.data();
      const date = data.timestamp.toDate().toISOString().split('T')[0];

      const existing = byDate.get(date) || { requests: 0, tokens: 0, cost: 0 };
      byDate.set(date, {
        requests: existing.requests + 1,
        tokens: existing.tokens + (data.totalTokens || 0),
        cost: existing.cost + (data.estimatedCost || 0),
      });
    });

    return Array.from(byDate.entries()).map(([date, stats]) => ({
      date,
      ...stats,
      cost: Math.round(stats.cost * 1000000) / 1000000,
    }));
  } catch (error) {
    logger.error('Failed to get usage history', { error, userId });
    return [];
  }
}
