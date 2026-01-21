import Anthropic from '@anthropic-ai/sdk';
import { defineSecret } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import {
  ChatMessage,
  ChatResponse,
  AIModel,
  ProviderError,
  StreamChunk,
  ToolCall,
} from '../types';
import { providerConfig } from '../config';

// Define the secret
export const anthropicApiKey = defineSecret('ANTHROPIC_API_KEY');

let anthropicClient: Anthropic | null = null;

function getClient(): Anthropic {
  if (!anthropicClient) {
    const apiKey = anthropicApiKey.value();
    if (!apiKey) {
      throw new ProviderError('Anthropic API key not configured', 'anthropic');
    }
    anthropicClient = new Anthropic({
      apiKey,
      timeout: providerConfig.anthropic.timeout,
      maxRetries: providerConfig.anthropic.maxRetries,
    });
  }
  return anthropicClient;
}

// Tool definition interface
interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
}

// Tool choice type
type ToolChoice =
  | 'auto'
  | 'none'
  | 'required'
  | { type: 'function'; function: { name: string } };

export interface ChatOptions {
  tools?: ToolDefinition[];
  toolChoice?: ToolChoice;
}

// Convert content to Anthropic format
function convertContent(
  content: ChatMessage['content']
): Anthropic.MessageParam['content'] {
  if (typeof content === 'string') {
    return content;
  }

  if (Array.isArray(content)) {
    return content.map((part) => {
      if (part.type === 'text') {
        return { type: 'text' as const, text: part.text };
      }
      if (part.type === 'image_url') {
        // Handle base64 or URL images
        const url = part.image_url.url;
        if (url.startsWith('data:')) {
          // Parse base64 data URL
          const match = url.match(/^data:(.+);base64,(.+)$/);
          if (match) {
            return {
              type: 'image' as const,
              source: {
                type: 'base64' as const,
                media_type: match[1] as 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp',
                data: match[2],
              },
            };
          }
        }
        // URL-based images
        return {
          type: 'image' as const,
          source: {
            type: 'url' as const,
            url,
          },
        };
      }
      throw new Error(`Unknown content type: ${(part as {type: string}).type}`);
    });
  }

  return '';
}

// Convert messages format for Anthropic
function convertMessages(messages: ChatMessage[]): {
  system?: string;
  messages: Anthropic.MessageParam[];
} {
  const systemMessages = messages.filter((m) => m.role === 'system');
  const chatMessages = messages.filter((m) => m.role !== 'system');

  const convertedMessages: Anthropic.MessageParam[] = [];

  for (const m of chatMessages) {
    // Handle tool result messages
    if (m.role === 'tool' && m.toolCallId) {
      convertedMessages.push({
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: m.toolCallId,
            content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
          },
        ],
      });
      continue;
    }

    // Handle assistant messages with tool calls
    if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
      const content: Anthropic.ContentBlock[] = [];

      // Add text if present
      if (m.content && typeof m.content === 'string') {
        content.push({ type: 'text', text: m.content });
      }

      // Add tool use blocks
      for (const tc of m.toolCalls) {
        content.push({
          type: 'tool_use',
          id: tc.id,
          name: tc.function.name,
          input: JSON.parse(tc.function.arguments),
        });
      }

      convertedMessages.push({
        role: 'assistant',
        content,
      });
      continue;
    }

    // Regular messages
    if (m.role === 'user') {
      convertedMessages.push({
        role: 'user',
        content: convertContent(m.content),
      });
    } else if (m.role === 'assistant') {
      convertedMessages.push({
        role: 'assistant',
        content: convertContent(m.content),
      });
    }
  }

  return {
    system: systemMessages.map((m) =>
      typeof m.content === 'string' ? m.content : ''
    ).join('\n') || undefined,
    messages: convertedMessages,
  };
}

// Convert tools to Anthropic format
function convertTools(tools?: ToolDefinition[]): Anthropic.Tool[] | undefined {
  if (!tools || tools.length === 0) return undefined;

  return tools.map((t) => ({
    name: t.function.name,
    description: t.function.description || '',
    input_schema: (t.function.parameters || { type: 'object' }) as Anthropic.Tool['input_schema'],
  }));
}

// Convert tool choice to Anthropic format
function convertToolChoice(
  toolChoice?: ToolChoice
): Anthropic.MessageCreateParams['tool_choice'] {
  if (!toolChoice) return undefined;

  if (toolChoice === 'auto') return { type: 'auto' };
  if (toolChoice === 'none') return undefined; // Anthropic doesn't have explicit 'none'
  if (toolChoice === 'required') return { type: 'any' };
  if (typeof toolChoice === 'object') {
    return { type: 'tool', name: toolChoice.function.name };
  }
  return undefined;
}

export async function chat(
  messages: ChatMessage[],
  model: AIModel,
  temperature: number,
  maxTokens?: number,
  options?: ChatOptions
): Promise<ChatResponse> {
  const client = getClient();
  const { system, messages: convertedMessages } = convertMessages(messages);

  try {
    logger.info('Anthropic chat request', {
      model,
      messageCount: messages.length,
      hasTools: !!options?.tools?.length,
    });

    const requestParams: Anthropic.MessageCreateParamsNonStreaming = {
      model,
      max_tokens: maxTokens || 4096,
      temperature,
      system,
      messages: convertedMessages,
    };

    // Add tools if provided
    const tools = convertTools(options?.tools);
    if (tools && tools.length > 0) {
      requestParams.tools = tools;
      const toolChoice = convertToolChoice(options?.toolChoice);
      if (toolChoice) {
        requestParams.tool_choice = toolChoice;
      }
    }

    const response = await client.messages.create(requestParams);

    // Extract text content and tool calls
    let textContent: string | null = null;
    const toolCalls: ToolCall[] = [];

    for (const block of response.content) {
      if (block.type === 'text') {
        textContent = block.text;
      } else if (block.type === 'tool_use') {
        toolCalls.push({
          id: block.id,
          type: 'function',
          function: {
            name: block.name,
            arguments: JSON.stringify(block.input),
          },
        });
      }
    }

    return {
      content: textContent,
      model,
      usage: {
        promptTokens: response.usage.input_tokens,
        completionTokens: response.usage.output_tokens,
        totalTokens: response.usage.input_tokens + response.usage.output_tokens,
      },
      finishReason: response.stop_reason || 'unknown',
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    };
  } catch (error) {
    logger.error('Anthropic chat error', { error });

    if (error instanceof Anthropic.APIError) {
      throw new ProviderError(
        error.message,
        'anthropic',
        { status: error.status }
      );
    }
    throw error;
  }
}

export async function* chatStream(
  messages: ChatMessage[],
  model: AIModel,
  temperature: number,
  maxTokens?: number,
  options?: ChatOptions
): AsyncGenerator<StreamChunk> {
  const client = getClient();
  const { system, messages: convertedMessages } = convertMessages(messages);

  try {
    logger.info('Anthropic streaming chat request', { model, messageCount: messages.length });

    const requestParams: Anthropic.MessageStreamParams = {
      model,
      max_tokens: maxTokens || 4096,
      temperature,
      system,
      messages: convertedMessages,
    };

    // Add tools if provided
    const tools = convertTools(options?.tools);
    if (tools && tools.length > 0) {
      requestParams.tools = tools;
    }

    const stream = client.messages.stream(requestParams);

    for await (const event of stream) {
      if (event.type === 'content_block_delta') {
        const delta = event.delta;
        if ('text' in delta) {
          yield { content: delta.text, done: false };
        }
      } else if (event.type === 'message_stop') {
        yield { content: '', done: true };
        break;
      }
    }
  } catch (error) {
    logger.error('Anthropic streaming error', { error });

    if (error instanceof Anthropic.APIError) {
      throw new ProviderError(
        error.message,
        'anthropic',
        { status: error.status }
      );
    }
    throw error;
  }
}

// Estimate tokens (rough approximation for Claude)
export function estimateTokens(text: string): number {
  // Rough estimate: ~4 characters per token
  return Math.ceil(text.length / 4);
}
