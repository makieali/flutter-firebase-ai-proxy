import OpenAI from 'openai';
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
export const openaiApiKey = defineSecret('OPENAI_API_KEY');

let openaiClient: OpenAI | null = null;

function getClient(): OpenAI {
  if (!openaiClient) {
    const apiKey = openaiApiKey.value();
    if (!apiKey) {
      throw new ProviderError('OpenAI API key not configured', 'openai');
    }
    openaiClient = new OpenAI({
      apiKey,
      timeout: providerConfig.openai.timeout,
      maxRetries: providerConfig.openai.maxRetries,
    });
  }
  return openaiClient;
}

// Convert message content to OpenAI format
function convertContent(
  content: ChatMessage['content']
): string | OpenAI.Chat.ChatCompletionContentPart[] {
  if (typeof content === 'string') {
    return content;
  }

  if (Array.isArray(content)) {
    return content.map((part) => {
      if (part.type === 'text') {
        return { type: 'text' as const, text: part.text };
      }
      if (part.type === 'image_url') {
        return {
          type: 'image_url' as const,
          image_url: {
            url: part.image_url.url,
            detail: part.image_url.detail || 'auto',
          },
        };
      }
      throw new Error(`Unknown content type: ${(part as {type: string}).type}`);
    });
  }

  return '';
}

// Convert messages to OpenAI format
function convertMessages(
  messages: ChatMessage[]
): OpenAI.Chat.ChatCompletionMessageParam[] {
  return messages.map((m) => {
    // Handle tool response messages
    if (m.role === 'tool' && m.toolCallId) {
      return {
        role: 'tool' as const,
        content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
        tool_call_id: m.toolCallId,
      };
    }

    // Handle assistant messages with tool calls
    if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
      return {
        role: 'assistant' as const,
        content: typeof m.content === 'string' ? m.content : null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function' as const,
          function: {
            name: tc.function.name,
            arguments: tc.function.arguments,
          },
        })),
      };
    }

    // Handle regular messages
    const content = convertContent(m.content);

    if (m.role === 'system') {
      return {
        role: 'system' as const,
        content: typeof content === 'string' ? content : content.map(p => p.type === 'text' ? p.text : '').join('\n'),
      };
    }

    if (m.role === 'user') {
      return {
        role: 'user' as const,
        content,
      };
    }

    // Assistant without tool calls
    return {
      role: 'assistant' as const,
      content: typeof content === 'string' ? content : null,
    };
  });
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

export async function chat(
  messages: ChatMessage[],
  model: AIModel,
  temperature: number,
  maxTokens?: number,
  options?: ChatOptions
): Promise<ChatResponse> {
  const client = getClient();

  try {
    logger.info('OpenAI chat request', {
      model,
      messageCount: messages.length,
      hasTools: !!options?.tools?.length,
    });

    const requestParams: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming = {
      model,
      messages: convertMessages(messages),
      temperature,
      max_tokens: maxTokens,
    };

    // Add tools if provided
    if (options?.tools && options.tools.length > 0) {
      requestParams.tools = options.tools.map((t) => ({
        type: 'function' as const,
        function: {
          name: t.function.name,
          description: t.function.description,
          parameters: t.function.parameters,
        },
      }));

      if (options.toolChoice) {
        if (typeof options.toolChoice === 'string') {
          requestParams.tool_choice = options.toolChoice;
        } else {
          requestParams.tool_choice = options.toolChoice;
        }
      }
    }

    const response = await client.chat.completions.create(requestParams);

    const choice = response.choices[0];
    if (!choice || !choice.message) {
      throw new ProviderError('No response from OpenAI', 'openai');
    }

    // Handle tool calls
    let toolCalls: ToolCall[] | undefined;
    if (choice.message.tool_calls && choice.message.tool_calls.length > 0) {
      toolCalls = choice.message.tool_calls.map((tc) => ({
        id: tc.id,
        type: 'function' as const,
        function: {
          name: tc.function.name,
          arguments: tc.function.arguments,
        },
      }));
    }

    return {
      content: choice.message.content,
      model,
      usage: {
        promptTokens: response.usage?.prompt_tokens || 0,
        completionTokens: response.usage?.completion_tokens || 0,
        totalTokens: response.usage?.total_tokens || 0,
      },
      finishReason: choice.finish_reason || 'unknown',
      toolCalls,
    };
  } catch (error) {
    logger.error('OpenAI chat error', { error });

    if (error instanceof OpenAI.APIError) {
      throw new ProviderError(
        error.message,
        'openai',
        { status: error.status, code: error.code }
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

  try {
    logger.info('OpenAI streaming chat request', { model, messageCount: messages.length });

    const requestParams: OpenAI.Chat.ChatCompletionCreateParamsStreaming = {
      model,
      messages: convertMessages(messages),
      temperature,
      max_tokens: maxTokens,
      stream: true,
    };

    // Add tools if provided (note: tool calls in streaming require special handling)
    if (options?.tools && options.tools.length > 0) {
      requestParams.tools = options.tools.map((t) => ({
        type: 'function' as const,
        function: {
          name: t.function.name,
          description: t.function.description,
          parameters: t.function.parameters,
        },
      }));
    }

    const stream = await client.chat.completions.create(requestParams);

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || '';
      const done = chunk.choices[0]?.finish_reason !== null;

      yield { content, done };

      if (done) break;
    }
  } catch (error) {
    logger.error('OpenAI streaming error', { error });

    if (error instanceof OpenAI.APIError) {
      throw new ProviderError(
        error.message,
        'openai',
        { status: error.status, code: error.code }
      );
    }
    throw error;
  }
}

// Estimate tokens (rough approximation)
export function estimateTokens(text: string): number {
  // Rough estimate: ~4 characters per token for English
  return Math.ceil(text.length / 4);
}
