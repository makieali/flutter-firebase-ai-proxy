import * as openai from './openai';
import * as anthropic from './anthropic';
import * as googleAi from './google-ai';
import {
  ChatMessage,
  ChatResponse,
  AIModel,
  AIProvider,
  MODEL_PROVIDERS,
  StreamChunk,
  ProviderError,
} from '../types';

export { openaiApiKey } from './openai';
export { anthropicApiKey } from './anthropic';
export { googleAiApiKey } from './google-ai';

// Shared chat options type
export interface ChatOptions {
  tools?: Array<{
    type: 'function';
    function: {
      name: string;
      description?: string;
      parameters?: Record<string, unknown>;
    };
  }>;
  toolChoice?:
    | 'auto'
    | 'none'
    | 'required'
    | { type: 'function'; function: { name: string } };
}

export function getProvider(model: AIModel): AIProvider {
  const provider = MODEL_PROVIDERS[model];
  if (!provider) {
    throw new ProviderError(`Unknown model: ${model}`, 'openai');
  }
  return provider;
}

export async function chat(
  messages: ChatMessage[],
  model: AIModel,
  temperature: number,
  maxTokens?: number,
  options?: ChatOptions
): Promise<ChatResponse> {
  const provider = getProvider(model);

  switch (provider) {
    case 'openai':
      return openai.chat(messages, model, temperature, maxTokens, options);
    case 'anthropic':
      return anthropic.chat(messages, model, temperature, maxTokens, options);
    case 'google':
      // Google AI doesn't support tools in the same way yet
      return googleAi.chat(messages, model, temperature, maxTokens);
    default:
      throw new ProviderError(`Unsupported provider: ${provider}`, provider);
  }
}

export async function* chatStream(
  messages: ChatMessage[],
  model: AIModel,
  temperature: number,
  maxTokens?: number,
  options?: ChatOptions
): AsyncGenerator<StreamChunk> {
  const provider = getProvider(model);

  switch (provider) {
    case 'openai':
      yield* openai.chatStream(messages, model, temperature, maxTokens, options);
      break;
    case 'anthropic':
      yield* anthropic.chatStream(messages, model, temperature, maxTokens, options);
      break;
    case 'google':
      yield* googleAi.chatStream(messages, model, temperature, maxTokens);
      break;
    default:
      throw new ProviderError(`Unsupported provider: ${provider}`, provider);
  }
}

export function estimateTokens(text: string, model: AIModel): number {
  const provider = getProvider(model);

  switch (provider) {
    case 'openai':
      return openai.estimateTokens(text);
    case 'anthropic':
      return anthropic.estimateTokens(text);
    case 'google':
      return googleAi.estimateTokens(text);
    default:
      return Math.ceil(text.length / 4);
  }
}
