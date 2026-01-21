import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';
import { ExtendedChatMessage } from '../types/tools';

const db = admin.firestore();

// ============================================
// Configuration
// ============================================

const COLLECTION_NAME = 'ai_proxy_conversations';
const MAX_CONTEXT_MESSAGES = 50; // Maximum messages to keep in context
const MAX_CONTEXT_TOKENS = 100000; // Approximate max tokens for context

// ============================================
// Types
// ============================================

export interface Conversation {
  id: string;
  userId: string;
  title?: string;
  messages: ExtendedChatMessage[];
  metadata: {
    createdAt: Date;
    updatedAt: Date;
    messageCount: number;
    totalTokens: number;
    model?: string;
  };
}

export interface ConversationSummary {
  id: string;
  title?: string;
  createdAt: Date;
  updatedAt: Date;
  messageCount: number;
  preview?: string;
}

// ============================================
// Core Functions
// ============================================

/**
 * Creates a new conversation
 */
export async function createConversation(
  userId: string,
  initialMessages: ExtendedChatMessage[] = [],
  title?: string
): Promise<string> {
  const now = new Date();
  const docRef = db.collection(COLLECTION_NAME).doc();

  const conversation: Omit<Conversation, 'id'> = {
    userId,
    title: title || generateTitle(initialMessages),
    messages: initialMessages,
    metadata: {
      createdAt: now,
      updatedAt: now,
      messageCount: initialMessages.length,
      totalTokens: estimateMessageTokens(initialMessages),
    },
  };

  await docRef.set({
    ...conversation,
    metadata: {
      ...conversation.metadata,
      createdAt: admin.firestore.Timestamp.fromDate(now),
      updatedAt: admin.firestore.Timestamp.fromDate(now),
    },
  });

  logger.info('Created conversation', { conversationId: docRef.id, userId });
  return docRef.id;
}

/**
 * Gets a conversation by ID
 */
export async function getConversation(
  conversationId: string,
  userId: string
): Promise<Conversation | null> {
  const doc = await db.collection(COLLECTION_NAME).doc(conversationId).get();

  if (!doc.exists) {
    return null;
  }

  const data = doc.data()!;

  // Verify ownership
  if (data.userId !== userId) {
    logger.warn('Unauthorized conversation access', { conversationId, userId });
    return null;
  }

  return {
    id: doc.id,
    userId: data.userId,
    title: data.title,
    messages: data.messages || [],
    metadata: {
      createdAt: data.metadata.createdAt?.toDate() || new Date(),
      updatedAt: data.metadata.updatedAt?.toDate() || new Date(),
      messageCount: data.metadata.messageCount || 0,
      totalTokens: data.metadata.totalTokens || 0,
      model: data.metadata.model,
    },
  };
}

/**
 * Adds messages to an existing conversation
 */
export async function addMessages(
  conversationId: string,
  userId: string,
  messages: ExtendedChatMessage[],
  tokens: number = 0
): Promise<void> {
  const docRef = db.collection(COLLECTION_NAME).doc(conversationId);

  await db.runTransaction(async (transaction) => {
    const doc = await transaction.get(docRef);

    if (!doc.exists) {
      throw new Error('Conversation not found');
    }

    const data = doc.data()!;

    // Verify ownership
    if (data.userId !== userId) {
      throw new Error('Unauthorized');
    }

    const existingMessages: ExtendedChatMessage[] = data.messages || [];
    const updatedMessages = [...existingMessages, ...messages];

    // Apply context window management
    const trimmedMessages = trimConversation(updatedMessages);

    transaction.update(docRef, {
      messages: trimmedMessages,
      'metadata.updatedAt': admin.firestore.Timestamp.now(),
      'metadata.messageCount': trimmedMessages.length,
      'metadata.totalTokens': admin.firestore.FieldValue.increment(tokens),
    });
  });

  logger.info('Added messages to conversation', {
    conversationId,
    messageCount: messages.length,
  });
}

/**
 * Gets messages from a conversation with context window management
 */
export async function getConversationContext(
  conversationId: string,
  userId: string,
  maxMessages?: number
): Promise<ExtendedChatMessage[]> {
  const conversation = await getConversation(conversationId, userId);

  if (!conversation) {
    return [];
  }

  const messages = conversation.messages;
  const limit = maxMessages || MAX_CONTEXT_MESSAGES;

  // Keep system messages and recent messages
  const systemMessages = messages.filter((m) => m.role === 'system');
  const otherMessages = messages.filter((m) => m.role !== 'system');

  // Take the most recent messages within the limit
  const recentMessages = otherMessages.slice(-Math.max(0, limit - systemMessages.length));

  return [...systemMessages, ...recentMessages];
}

/**
 * Lists conversations for a user
 */
export async function listConversations(
  userId: string,
  limit: number = 20,
  offset: number = 0
): Promise<ConversationSummary[]> {
  const snapshot = await db
    .collection(COLLECTION_NAME)
    .where('userId', '==', userId)
    .orderBy('metadata.updatedAt', 'desc')
    .offset(offset)
    .limit(limit)
    .get();

  return snapshot.docs.map((doc) => {
    const data = doc.data();
    const messages: ExtendedChatMessage[] = data.messages || [];

    // Get first user message for preview
    const firstUserMessage = messages.find((m) => m.role === 'user');
    const preview = typeof firstUserMessage?.content === 'string'
      ? firstUserMessage.content.substring(0, 100)
      : undefined;

    return {
      id: doc.id,
      title: data.title,
      createdAt: data.metadata.createdAt?.toDate() || new Date(),
      updatedAt: data.metadata.updatedAt?.toDate() || new Date(),
      messageCount: data.metadata.messageCount || 0,
      preview,
    };
  });
}

/**
 * Deletes a conversation
 */
export async function deleteConversation(
  conversationId: string,
  userId: string
): Promise<boolean> {
  const docRef = db.collection(COLLECTION_NAME).doc(conversationId);
  const doc = await docRef.get();

  if (!doc.exists) {
    return false;
  }

  const data = doc.data()!;

  // Verify ownership
  if (data.userId !== userId) {
    logger.warn('Unauthorized conversation deletion', { conversationId, userId });
    return false;
  }

  await docRef.delete();
  logger.info('Deleted conversation', { conversationId, userId });
  return true;
}

/**
 * Searches conversations by content
 */
export async function searchConversations(
  userId: string,
  query: string,
  limit: number = 10
): Promise<ConversationSummary[]> {
  // Note: For production, consider using Algolia or Elasticsearch
  // This is a basic implementation that searches in memory
  const conversations = await listConversations(userId, 100);

  const results = conversations.filter((conv) => {
    const lowerQuery = query.toLowerCase();
    return (
      conv.title?.toLowerCase().includes(lowerQuery) ||
      conv.preview?.toLowerCase().includes(lowerQuery)
    );
  });

  return results.slice(0, limit);
}

/**
 * Updates conversation title
 */
export async function updateConversationTitle(
  conversationId: string,
  userId: string,
  title: string
): Promise<void> {
  const docRef = db.collection(COLLECTION_NAME).doc(conversationId);
  const doc = await docRef.get();

  if (!doc.exists) {
    throw new Error('Conversation not found');
  }

  const data = doc.data()!;

  if (data.userId !== userId) {
    throw new Error('Unauthorized');
  }

  await docRef.update({
    title,
    'metadata.updatedAt': admin.firestore.Timestamp.now(),
  });
}

// ============================================
// Helper Functions
// ============================================

/**
 * Generates a title from the first user message
 */
function generateTitle(messages: ExtendedChatMessage[]): string {
  const firstUserMessage = messages.find((m) => m.role === 'user');
  if (firstUserMessage && typeof firstUserMessage.content === 'string') {
    // Take first 50 characters
    const title = firstUserMessage.content.substring(0, 50);
    return title.length < firstUserMessage.content.length ? `${title}...` : title;
  }
  return `Conversation ${new Date().toLocaleDateString()}`;
}

/**
 * Estimates token count for messages
 */
function estimateMessageTokens(messages: ExtendedChatMessage[]): number {
  let totalChars = 0;

  for (const message of messages) {
    if (typeof message.content === 'string') {
      totalChars += message.content.length;
    } else if (Array.isArray(message.content)) {
      for (const part of message.content) {
        if (part.type === 'text') {
          totalChars += part.text.length;
        }
      }
    }
  }

  // Rough estimate: ~4 characters per token
  return Math.ceil(totalChars / 4);
}

/**
 * Trims conversation to fit within context limits
 */
function trimConversation(messages: ExtendedChatMessage[]): ExtendedChatMessage[] {
  // Always keep system messages
  const systemMessages = messages.filter((m) => m.role === 'system');
  const otherMessages = messages.filter((m) => m.role !== 'system');

  // If within limits, return as-is
  if (otherMessages.length <= MAX_CONTEXT_MESSAGES) {
    const totalTokens = estimateMessageTokens(messages);
    if (totalTokens <= MAX_CONTEXT_TOKENS) {
      return messages;
    }
  }

  // Trim from the beginning (oldest messages first)
  let trimmedOther = otherMessages.slice(-MAX_CONTEXT_MESSAGES);
  let combined = [...systemMessages, ...trimmedOther];

  // Further trim if token count is too high
  while (
    trimmedOther.length > 2 &&
    estimateMessageTokens(combined) > MAX_CONTEXT_TOKENS
  ) {
    // Remove oldest pair (user + assistant)
    trimmedOther = trimmedOther.slice(2);
    combined = [...systemMessages, ...trimmedOther];
  }

  logger.info('Trimmed conversation', {
    originalCount: messages.length,
    trimmedCount: combined.length,
  });

  return combined;
}

/**
 * Summarizes old messages to reduce context size
 * For future implementation with AI-based summarization
 */
export async function summarizeOldMessages(
  _conversationId: string,
  _userId: string
): Promise<void> {
  // TODO: Implement AI-based summarization
  // This would call the AI to summarize older messages
  // and replace them with a summary message
  logger.info('Message summarization not yet implemented');
}
