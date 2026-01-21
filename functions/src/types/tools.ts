import { z } from 'zod';

// ============================================
// Tool/Function Definitions
// ============================================

/**
 * JSON Schema for tool parameters
 */
export const JsonSchemaSchema = z.object({
  type: z.string(),
  properties: z.record(z.any()).optional(),
  required: z.array(z.string()).optional(),
  description: z.string().optional(),
}).passthrough();

export type JsonSchema = z.infer<typeof JsonSchemaSchema>;

/**
 * Tool definition (OpenAI format)
 */
export const ToolDefinitionSchema = z.object({
  type: z.literal('function'),
  function: z.object({
    name: z.string(),
    description: z.string().optional(),
    parameters: JsonSchemaSchema.optional(),
  }),
});

export type ToolDefinition = z.infer<typeof ToolDefinitionSchema>;

/**
 * Tool call made by the assistant
 */
export const ToolCallSchema = z.object({
  id: z.string(),
  type: z.literal('function'),
  function: z.object({
    name: z.string(),
    arguments: z.string(), // JSON string
  }),
});

export type ToolCall = z.infer<typeof ToolCallSchema>;

/**
 * Tool result provided by the user
 */
export const ToolResultSchema = z.object({
  toolCallId: z.string(),
  output: z.string(),
});

export type ToolResult = z.infer<typeof ToolResultSchema>;

// ============================================
// Image Content Types (Vision Support)
// ============================================

/**
 * Image URL content
 */
export const ImageUrlContentSchema = z.object({
  type: z.literal('image_url'),
  image_url: z.object({
    url: z.string(), // Can be a URL or base64 data URL
    detail: z.enum(['auto', 'low', 'high']).optional().default('auto'),
  }),
});

export type ImageUrlContent = z.infer<typeof ImageUrlContentSchema>;

/**
 * Text content
 */
export const TextContentSchema = z.object({
  type: z.literal('text'),
  text: z.string(),
});

export type TextContent = z.infer<typeof TextContentSchema>;

/**
 * Message content can be text or image
 */
export const ContentPartSchema = z.union([TextContentSchema, ImageUrlContentSchema]);
export type ContentPart = z.infer<typeof ContentPartSchema>;

// ============================================
// Extended Message Types
// ============================================

/**
 * Extended message role to include tool responses
 */
export const ExtendedMessageRoleSchema = z.enum(['system', 'user', 'assistant', 'tool']);
export type ExtendedMessageRole = z.infer<typeof ExtendedMessageRoleSchema>;

/**
 * Extended chat message with support for:
 * - Multi-part content (text + images)
 * - Tool calls
 * - Tool responses
 */
export const ExtendedChatMessageSchema = z.object({
  role: ExtendedMessageRoleSchema,
  // Content can be a string or array of content parts
  content: z.union([z.string(), z.array(ContentPartSchema)]).optional(),
  // Tool calls made by the assistant
  toolCalls: z.array(ToolCallSchema).optional(),
  // For tool role messages
  toolCallId: z.string().optional(),
  // Optional name for the message author
  name: z.string().optional(),
});

export type ExtendedChatMessage = z.infer<typeof ExtendedChatMessageSchema>;

// ============================================
// Extended Request/Response Types
// ============================================

/**
 * Extended chat request with tool and vision support
 */
export const ExtendedChatRequestSchema = z.object({
  messages: z.array(ExtendedChatMessageSchema).min(1),
  model: z.string().default('gpt-4-turbo'),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().positive().optional(),
  stream: z.boolean().default(false),
  // Tool/function calling
  tools: z.array(ToolDefinitionSchema).optional(),
  toolChoice: z.union([
    z.literal('auto'),
    z.literal('none'),
    z.literal('required'),
    z.object({
      type: z.literal('function'),
      function: z.object({ name: z.string() }),
    }),
  ]).optional(),
  // Conversation management
  conversationId: z.string().optional(),
  saveConversation: z.boolean().default(false),
});

export type ExtendedChatRequest = z.infer<typeof ExtendedChatRequestSchema>;

/**
 * Extended chat response with tool call support
 */
export interface ExtendedChatResponse {
  content: string | null;
  model: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  finishReason: string;
  toolCalls?: ToolCall[];
  // Conversation ID if saved
  conversationId?: string;
}
