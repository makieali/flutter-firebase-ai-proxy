import { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } from '@google/generative-ai';
import { defineSecret } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import {
  ChatMessage,
  ChatResponse,
  AIModel,
  ProviderError,
  StreamChunk,
} from '../types';

// Define the secret
export const googleAiApiKey = defineSecret('GOOGLE_AI_API_KEY');

let googleClient: GoogleGenerativeAI | null = null;

function getClient(): GoogleGenerativeAI {
  if (!googleClient) {
    const apiKey = googleAiApiKey.value();
    if (!apiKey) {
      throw new ProviderError('Google AI API key not configured', 'google');
    }
    googleClient = new GoogleGenerativeAI(apiKey);
  }
  return googleClient;
}

// Map model names
function mapModel(model: AIModel): string {
  const modelMap: Record<string, string> = {
    'gemini-pro': 'gemini-pro',
    'gemini-pro-vision': 'gemini-pro-vision',
    'gemini-1.5-pro': 'gemini-1.5-pro',
    'gemini-1.5-flash': 'gemini-1.5-flash',
  };
  return modelMap[model] || model;
}

// Convert messages format for Google AI
function convertMessages(messages: ChatMessage[]): {
  systemInstruction?: string;
  history: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
  lastMessage: string;
} {
  const systemMessages = messages.filter((m) => m.role === 'system');
  const chatMessages = messages.filter((m) => m.role !== 'system');

  // Google AI expects alternating user/model messages
  const history = chatMessages.slice(0, -1).map((m) => ({
    role: (m.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
    parts: [{ text: m.content }],
  }));

  const lastMessage = chatMessages[chatMessages.length - 1]?.content || '';

  return {
    systemInstruction: systemMessages.map((m) => m.content).join('\n') || undefined,
    history,
    lastMessage,
  };
}

// Safety settings
const safetySettings = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
];

export async function chat(
  messages: ChatMessage[],
  model: AIModel,
  temperature: number,
  maxTokens?: number
): Promise<ChatResponse> {
  const client = getClient();
  const { systemInstruction, history, lastMessage } = convertMessages(messages);

  try {
    logger.info('Google AI chat request', { model, messageCount: messages.length });

    const genModel = client.getGenerativeModel({
      model: mapModel(model),
      systemInstruction,
      safetySettings,
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
      },
    });

    const chat = genModel.startChat({ history });
    const result = await chat.sendMessage(lastMessage);
    const response = result.response;

    const text = response.text();
    const usageMetadata = response.usageMetadata;

    return {
      content: text,
      model,
      usage: {
        promptTokens: usageMetadata?.promptTokenCount || 0,
        completionTokens: usageMetadata?.candidatesTokenCount || 0,
        totalTokens: usageMetadata?.totalTokenCount || 0,
      },
      finishReason: response.candidates?.[0]?.finishReason || 'unknown',
    };
  } catch (error) {
    logger.error('Google AI chat error', { error });
    throw new ProviderError(
      error instanceof Error ? error.message : 'Unknown Google AI error',
      'google'
    );
  }
}

export async function* chatStream(
  messages: ChatMessage[],
  model: AIModel,
  temperature: number,
  maxTokens?: number
): AsyncGenerator<StreamChunk> {
  const client = getClient();
  const { systemInstruction, history, lastMessage } = convertMessages(messages);

  try {
    logger.info('Google AI streaming chat request', { model, messageCount: messages.length });

    const genModel = client.getGenerativeModel({
      model: mapModel(model),
      systemInstruction,
      safetySettings,
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
      },
    });

    const chat = genModel.startChat({ history });
    const result = await chat.sendMessageStream(lastMessage);

    for await (const chunk of result.stream) {
      const text = chunk.text();
      yield { content: text, done: false };
    }

    yield { content: '', done: true };
  } catch (error) {
    logger.error('Google AI streaming error', { error });
    throw new ProviderError(
      error instanceof Error ? error.message : 'Unknown Google AI error',
      'google'
    );
  }
}

// Estimate tokens (rough approximation)
export function estimateTokens(text: string): number {
  // Rough estimate: ~4 characters per token
  return Math.ceil(text.length / 4);
}
