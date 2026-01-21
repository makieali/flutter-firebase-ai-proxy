import { z } from 'zod';

// Re-export tool types
export * from './tools';

// ============================================
// Chat Message Types
// ============================================

export const MessageRoleSchema = z.enum(['system', 'user', 'assistant', 'tool']);
export type MessageRole = z.infer<typeof MessageRoleSchema>;

// Image content for vision models
export const ImageContentSchema = z.object({
  type: z.literal('image_url'),
  image_url: z.object({
    url: z.string(),
    detail: z.enum(['auto', 'low', 'high']).optional().default('auto'),
  }),
});

// Text content
export const TextContentSchema = z.object({
  type: z.literal('text'),
  text: z.string(),
});

// Content can be string or array of text/image parts
export const MessageContentSchema = z.union([
  z.string(),
  z.array(z.union([TextContentSchema, ImageContentSchema])),
]);

// Tool call schema
export const ToolCallSchema = z.object({
  id: z.string(),
  type: z.literal('function'),
  function: z.object({
    name: z.string(),
    arguments: z.string(),
  }),
});

export const ChatMessageSchema = z.object({
  role: MessageRoleSchema,
  content: MessageContentSchema.optional(),
  // For tool calls from assistant
  toolCalls: z.array(ToolCallSchema).optional(),
  // For tool response messages
  toolCallId: z.string().optional(),
  name: z.string().optional(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

// ============================================
// AI Model Types
// ============================================

export const AIProviderSchema = z.enum(['openai', 'anthropic', 'google']);
export type AIProvider = z.infer<typeof AIProviderSchema>;

export const AIModelSchema = z.enum([
  // OpenAI Models
  'gpt-4',
  'gpt-4-turbo',
  'gpt-4-turbo-preview',
  'gpt-4o',
  'gpt-4o-mini',
  'gpt-3.5-turbo',

  // Anthropic Models
  'claude-3-opus-20240229',
  'claude-3-sonnet-20240229',
  'claude-3-haiku-20240307',
  'claude-3-5-sonnet-20241022',

  // Google Models
  'gemini-pro',
  'gemini-pro-vision',
  'gemini-1.5-pro',
  'gemini-1.5-flash',
]);
export type AIModel = z.infer<typeof AIModelSchema>;

// Model to provider mapping
export const MODEL_PROVIDERS: Record<AIModel, AIProvider> = {
  'gpt-4': 'openai',
  'gpt-4-turbo': 'openai',
  'gpt-4-turbo-preview': 'openai',
  'gpt-4o': 'openai',
  'gpt-4o-mini': 'openai',
  'gpt-3.5-turbo': 'openai',
  'claude-3-opus-20240229': 'anthropic',
  'claude-3-sonnet-20240229': 'anthropic',
  'claude-3-haiku-20240307': 'anthropic',
  'claude-3-5-sonnet-20241022': 'anthropic',
  'gemini-pro': 'google',
  'gemini-pro-vision': 'google',
  'gemini-1.5-pro': 'google',
  'gemini-1.5-flash': 'google',
};

// ============================================
// Tool Definitions
// ============================================

export const ToolDefinitionSchema = z.object({
  type: z.literal('function'),
  function: z.object({
    name: z.string(),
    description: z.string().optional(),
    parameters: z.record(z.any()).optional(),
  }),
});

export const ToolChoiceSchema = z.union([
  z.literal('auto'),
  z.literal('none'),
  z.literal('required'),
  z.object({
    type: z.literal('function'),
    function: z.object({ name: z.string() }),
  }),
]);

// ============================================
// Request/Response Types
// ============================================

export const ChatRequestSchema = z.object({
  messages: z.array(ChatMessageSchema).min(1),
  model: AIModelSchema.default('gpt-4-turbo'),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().positive().optional(),
  stream: z.boolean().default(false),
  // Tool/function calling support
  tools: z.array(ToolDefinitionSchema).optional(),
  toolChoice: ToolChoiceSchema.optional(),
  // Conversation persistence
  conversationId: z.string().optional(),
  saveConversation: z.boolean().default(false),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface ChatResponse {
  content: string | null;
  model: AIModel;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  finishReason: string;
  // Tool calls if any
  toolCalls?: ToolCall[];
  // Conversation ID if saved
  conversationId?: string;
}

export interface StreamChunk {
  content: string;
  done: boolean;
}

// ============================================
// Usage Tracking Types
// ============================================

export interface UsageRecord {
  userId: string;
  timestamp: Date;
  model: AIModel;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCost: number;
}

export interface UserUsageStats {
  requestsToday: number;
  requestsThisMinute: number;
  tokensToday: number;
  totalRequests: number;
  totalTokens: number;
  estimatedCostToday: number;
  estimatedCostTotal: number;
}

// ============================================
// Rate Limit Types
// ============================================

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  reason?: string;
}

// ============================================
// Error Types
// ============================================

export class AIProxyError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 500,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'AIProxyError';
  }
}

export class RateLimitError extends AIProxyError {
  constructor(message: string, resetAt: Date) {
    super(message, 'RATE_LIMIT_EXCEEDED', 429, { resetAt: resetAt.toISOString() });
    this.name = 'RateLimitError';
  }
}

export class AuthenticationError extends AIProxyError {
  constructor(message: string = 'Authentication required') {
    super(message, 'UNAUTHENTICATED', 401);
    this.name = 'AuthenticationError';
  }
}

export class ValidationError extends AIProxyError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'INVALID_ARGUMENT', 400, details);
    this.name = 'ValidationError';
  }
}

export class ProviderError extends AIProxyError {
  constructor(message: string, provider: AIProvider, details?: Record<string, unknown>) {
    super(message, 'PROVIDER_ERROR', 502, { provider, ...details });
    this.name = 'ProviderError';
  }
}
