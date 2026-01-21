import { AIModel } from './types';

// ============================================
// Rate Limiting Configuration
// ============================================

export const rateLimits = {
  // Requests per time window
  requestsPerMinute: 20,
  requestsPerHour: 200,
  requestsPerDay: 1000,

  // Token limits
  tokensPerDay: 100000,
  maxTokensPerRequest: 4096,

  // Concurrent requests
  maxConcurrentRequests: 5,
};

// ============================================
// Model Pricing (USD per 1K tokens)
// ============================================

export const pricing: Record<AIModel, { input: number; output: number }> = {
  // OpenAI
  'gpt-4': { input: 0.03, output: 0.06 },
  'gpt-4-turbo': { input: 0.01, output: 0.03 },
  'gpt-4-turbo-preview': { input: 0.01, output: 0.03 },
  'gpt-4o': { input: 0.005, output: 0.015 },
  'gpt-4o-mini': { input: 0.00015, output: 0.0006 },
  'gpt-3.5-turbo': { input: 0.0005, output: 0.0015 },

  // Anthropic
  'claude-3-opus-20240229': { input: 0.015, output: 0.075 },
  'claude-3-sonnet-20240229': { input: 0.003, output: 0.015 },
  'claude-3-haiku-20240307': { input: 0.00025, output: 0.00125 },
  'claude-3-5-sonnet-20241022': { input: 0.003, output: 0.015 },

  // Google
  'gemini-pro': { input: 0.00025, output: 0.0005 },
  'gemini-pro-vision': { input: 0.00025, output: 0.0005 },
  'gemini-1.5-pro': { input: 0.00125, output: 0.005 },
  'gemini-1.5-flash': { input: 0.000075, output: 0.0003 },
};

// ============================================
// Default Model Settings
// ============================================

export const defaultSettings = {
  model: 'gpt-4-turbo' as AIModel,
  temperature: 0.7,
  maxTokens: 2048,
};

// ============================================
// Provider Configuration
// ============================================

export const providerConfig = {
  openai: {
    apiVersion: '2024-01-01',
    timeout: 60000, // 60 seconds
    maxRetries: 3,
  },
  anthropic: {
    apiVersion: '2023-06-01',
    timeout: 60000,
    maxRetries: 3,
  },
  google: {
    apiVersion: 'v1',
    timeout: 60000,
    maxRetries: 3,
  },
};

// ============================================
// Firestore Collections
// ============================================

export const collections = {
  usage: 'ai_proxy_usage',
  rateLimits: 'ai_proxy_rate_limits',
  users: 'ai_proxy_users',
};

// ============================================
// Feature Flags
// ============================================

export const features = {
  enableRateLimiting: true,
  enableUsageTracking: true,
  enableCostTracking: true,
  enableStreaming: true,
  requireAuthentication: true,
  enableAppCheck: false, // Enable in production
  // New features
  enableSemanticCache: true,
  enableConversationHistory: true,
  enableFunctionCalling: true,
  enableVisionSupport: true,
  enableInputValidation: true,
  enableContentModeration: false, // Enable for production
};

// ============================================
// Semantic Cache Configuration
// ============================================

export const cacheConfig = {
  enabled: features.enableSemanticCache,
  ttlHours: 24,
  similarityThreshold: 0.9,
  maxEntries: 10000,
};

// ============================================
// Validation Configuration
// ============================================

export const validationConfig = {
  maxMessageLength: 100000,
  maxMessagesPerRequest: 100,
  maxTotalContentLength: 500000,
  maxImageCount: 10,
  maxImageSizeMB: 20,
  blockedPatterns: [] as RegExp[],
  enableContentModeration: features.enableContentModeration,
};

// ============================================
// Helper Functions
// ============================================

export function calculateCost(
  model: AIModel,
  promptTokens: number,
  completionTokens: number
): number {
  const modelPricing = pricing[model];
  if (!modelPricing) return 0;

  const inputCost = (promptTokens / 1000) * modelPricing.input;
  const outputCost = (completionTokens / 1000) * modelPricing.output;

  return Math.round((inputCost + outputCost) * 1000000) / 1000000; // Round to 6 decimal places
}
