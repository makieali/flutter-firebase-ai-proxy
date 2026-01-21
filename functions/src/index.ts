import * as admin from 'firebase-admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { setGlobalOptions } from 'firebase-functions/v2';
import { z } from 'zod';

import {
  ChatRequestSchema,
  AIProxyError,
  RateLimitError,
  AuthenticationError,
  ValidationError,
  ChatMessage,
} from './types';
import * as providers from './providers';
import {
  verifyAuth,
  verifyAppCheck,
  checkRateLimit,
  updateTokenUsage,
  trackUsage,
  getUserUsageStats,
  getUsageHistory,
  getRateLimitStatus,
  createConversation,
  getConversation,
  addMessages,
  getConversationContext,
  listConversations,
  deleteConversation,
  searchConversations,
  updateConversationTitle,
} from './middleware';
import { features } from './config';

// Initialize Firebase Admin
admin.initializeApp();

// Set global options
setGlobalOptions({
  maxInstances: 10,
  region: 'us-central1',
});

// Get all secrets
const secrets = [
  providers.openaiApiKey,
  providers.anthropicApiKey,
  providers.googleAiApiKey,
];

/**
 * Main chat completion endpoint
 */
export const chat = onCall(
  {
    secrets,
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    const startTime = Date.now();

    try {
      // Verify authentication
      const authContext = await verifyAuth(request);

      // Verify App Check
      await verifyAppCheck(request);

      // Validate request
      const parseResult = ChatRequestSchema.safeParse(request.data);
      if (!parseResult.success) {
        throw new ValidationError('Invalid request', {
          errors: parseResult.error.errors,
        });
      }

      const {
        messages,
        model,
        temperature,
        maxTokens,
        stream,
        tools,
        toolChoice,
        conversationId,
        saveConversation,
      } = parseResult.data;

      // Check rate limits
      await checkRateLimit(authContext.userId);

      // Log request
      logger.info('Chat request', {
        userId: authContext.userId,
        model,
        messageCount: messages.length,
        stream,
        hasTools: !!tools?.length,
        conversationId,
      });

      // If streaming is requested, use streaming endpoint
      if (stream) {
        throw new ValidationError(
          'Streaming is not supported via callable functions. Use the streaming endpoint instead.'
        );
      }

      // Load conversation context if conversationId provided
      let contextMessages = messages;
      if (conversationId) {
        const existingContext = await getConversationContext(
          conversationId,
          authContext.userId
        );
        if (existingContext.length > 0) {
          // Merge: existing context + new messages (excluding system if already in context)
          const systemInContext = existingContext.some((m) => m.role === 'system');
          const newNonSystem = messages.filter((m) =>
            systemInContext ? m.role !== 'system' : true
          );
          contextMessages = [...existingContext, ...newNonSystem] as ChatMessage[];
        }
      }

      // Make the AI request with tools support
      const response = await providers.chat(
        contextMessages,
        model,
        temperature,
        maxTokens,
        tools && tools.length > 0 ? { tools, toolChoice } : undefined
      );

      // Track usage
      await trackUsage(
        authContext.userId,
        model,
        response.usage.promptTokens,
        response.usage.completionTokens
      );

      // Update token usage for rate limiting
      await updateTokenUsage(authContext.userId, response.usage.totalTokens);

      // Save conversation if requested
      let resultConversationId = conversationId;
      if (saveConversation) {
        // Prepare messages to save
        const userMessage = messages[messages.length - 1];
        const assistantMessage: ChatMessage = {
          role: 'assistant',
          content: response.content || undefined,
          toolCalls: response.toolCalls,
        };

        if (conversationId) {
          // Add to existing conversation
          await addMessages(
            conversationId,
            authContext.userId,
            [userMessage, assistantMessage],
            response.usage.totalTokens
          );
        } else {
          // Create new conversation
          resultConversationId = await createConversation(
            authContext.userId,
            [...messages, assistantMessage]
          );
        }
      }

      const duration = Date.now() - startTime;
      logger.info('Chat response', {
        userId: authContext.userId,
        model,
        tokens: response.usage.totalTokens,
        durationMs: duration,
        hasToolCalls: !!response.toolCalls?.length,
      });

      return {
        success: true,
        data: {
          ...response,
          conversationId: resultConversationId,
        },
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      logger.error('Chat error', { error, durationMs: duration });

      if (error instanceof AIProxyError) {
        throw new HttpsError(
          error.code === 'RATE_LIMIT_EXCEEDED' ? 'resource-exhausted' :
          error.code === 'UNAUTHENTICATED' ? 'unauthenticated' :
          error.code === 'INVALID_ARGUMENT' ? 'invalid-argument' :
          'internal',
          error.message,
          error.details
        );
      }

      throw new HttpsError('internal', 'An unexpected error occurred');
    }
  }
);

/**
 * Get user usage statistics
 */
export const getUsage = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const [stats, rateLimitStatus] = await Promise.all([
        getUserUsageStats(authContext.userId),
        getRateLimitStatus(authContext.userId),
      ]);

      return {
        success: true,
        data: {
          ...stats,
          rateLimits: rateLimitStatus,
        },
      };
    } catch (error) {
      logger.error('Get usage error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      throw new HttpsError('internal', 'Failed to get usage statistics');
    }
  }
);

/**
 * Get usage history for the past N days
 */
export const getUsageHistoryFn = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const days = request.data?.days || 30;
      if (typeof days !== 'number' || days < 1 || days > 365) {
        throw new ValidationError('Days must be a number between 1 and 365');
      }

      const history = await getUsageHistory(authContext.userId, days);

      return {
        success: true,
        data: history,
      };
    } catch (error) {
      logger.error('Get usage history error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      if (error instanceof ValidationError) {
        throw new HttpsError('invalid-argument', error.message);
      }

      throw new HttpsError('internal', 'Failed to get usage history');
    }
  }
);

// ============================================
// Conversation Management Endpoints
// ============================================

const ListConversationsSchema = z.object({
  limit: z.number().min(1).max(100).default(20),
  offset: z.number().min(0).default(0),
});

/**
 * List user's conversations
 */
export const listConversationsFn = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const parseResult = ListConversationsSchema.safeParse(request.data || {});
      if (!parseResult.success) {
        throw new ValidationError('Invalid request', {
          errors: parseResult.error.errors,
        });
      }

      const { limit, offset } = parseResult.data;
      const conversations = await listConversations(authContext.userId, limit, offset);

      return {
        success: true,
        data: conversations,
      };
    } catch (error) {
      logger.error('List conversations error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      throw new HttpsError('internal', 'Failed to list conversations');
    }
  }
);

const GetConversationSchema = z.object({
  conversationId: z.string(),
});

/**
 * Get a specific conversation
 */
export const getConversationFn = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const parseResult = GetConversationSchema.safeParse(request.data);
      if (!parseResult.success) {
        throw new ValidationError('Invalid request', {
          errors: parseResult.error.errors,
        });
      }

      const conversation = await getConversation(
        parseResult.data.conversationId,
        authContext.userId
      );

      if (!conversation) {
        throw new ValidationError('Conversation not found');
      }

      return {
        success: true,
        data: conversation,
      };
    } catch (error) {
      logger.error('Get conversation error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      if (error instanceof ValidationError) {
        throw new HttpsError('invalid-argument', error.message);
      }

      throw new HttpsError('internal', 'Failed to get conversation');
    }
  }
);

const DeleteConversationSchema = z.object({
  conversationId: z.string(),
});

/**
 * Delete a conversation
 */
export const deleteConversationFn = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const parseResult = DeleteConversationSchema.safeParse(request.data);
      if (!parseResult.success) {
        throw new ValidationError('Invalid request', {
          errors: parseResult.error.errors,
        });
      }

      const deleted = await deleteConversation(
        parseResult.data.conversationId,
        authContext.userId
      );

      if (!deleted) {
        throw new ValidationError('Conversation not found');
      }

      return {
        success: true,
        data: { deleted: true },
      };
    } catch (error) {
      logger.error('Delete conversation error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      if (error instanceof ValidationError) {
        throw new HttpsError('invalid-argument', error.message);
      }

      throw new HttpsError('internal', 'Failed to delete conversation');
    }
  }
);

const SearchConversationsSchema = z.object({
  query: z.string().min(1),
  limit: z.number().min(1).max(50).default(10),
});

/**
 * Search conversations
 */
export const searchConversationsFn = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const parseResult = SearchConversationsSchema.safeParse(request.data);
      if (!parseResult.success) {
        throw new ValidationError('Invalid request', {
          errors: parseResult.error.errors,
        });
      }

      const { query, limit } = parseResult.data;
      const results = await searchConversations(authContext.userId, query, limit);

      return {
        success: true,
        data: results,
      };
    } catch (error) {
      logger.error('Search conversations error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      throw new HttpsError('internal', 'Failed to search conversations');
    }
  }
);

const UpdateConversationSchema = z.object({
  conversationId: z.string(),
  title: z.string().min(1).max(200),
});

/**
 * Update conversation title
 */
export const updateConversationFn = onCall(
  {
    enforceAppCheck: features.enableAppCheck,
  },
  async (request) => {
    try {
      const authContext = await verifyAuth(request);
      await verifyAppCheck(request);

      const parseResult = UpdateConversationSchema.safeParse(request.data);
      if (!parseResult.success) {
        throw new ValidationError('Invalid request', {
          errors: parseResult.error.errors,
        });
      }

      await updateConversationTitle(
        parseResult.data.conversationId,
        authContext.userId,
        parseResult.data.title
      );

      return {
        success: true,
        data: { updated: true },
      };
    } catch (error) {
      logger.error('Update conversation error', { error });

      if (error instanceof AuthenticationError) {
        throw new HttpsError('unauthenticated', error.message);
      }

      if (error instanceof ValidationError) {
        throw new HttpsError('invalid-argument', error.message);
      }

      throw new HttpsError('internal', 'Failed to update conversation');
    }
  }
);

/**
 * Health check endpoint
 */
export const health = onCall(async () => {
  return {
    success: true,
    data: {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      features: {
        rateLimiting: features.enableRateLimiting,
        usageTracking: features.enableUsageTracking,
        streaming: features.enableStreaming,
        appCheck: features.enableAppCheck,
        conversationHistory: true,
        functionCalling: true,
        visionSupport: true,
      },
    },
  };
});
