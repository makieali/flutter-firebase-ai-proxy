import * as logger from 'firebase-functions/logger';
import { ValidationError, ChatMessage } from '../types';

// ============================================
// Configuration
// ============================================

export interface ValidationConfig {
  maxMessageLength: number;
  maxMessagesPerRequest: number;
  maxTotalContentLength: number;
  maxImageCount: number;
  maxImageSizeMB: number;
  blockedPatterns: RegExp[];
  enableContentModeration: boolean;
}

export const defaultValidationConfig: ValidationConfig = {
  maxMessageLength: 100000, // ~25k tokens
  maxMessagesPerRequest: 100,
  maxTotalContentLength: 500000, // ~125k tokens
  maxImageCount: 10,
  maxImageSizeMB: 20,
  blockedPatterns: [],
  enableContentModeration: false,
};

// ============================================
// Validation Functions
// ============================================

/**
 * Validates chat messages
 */
export function validateMessages(
  messages: ChatMessage[],
  config: ValidationConfig = defaultValidationConfig
): void {
  // Check message count
  if (messages.length > config.maxMessagesPerRequest) {
    throw new ValidationError(
      `Too many messages. Maximum is ${config.maxMessagesPerRequest}.`,
      { messageCount: messages.length, max: config.maxMessagesPerRequest }
    );
  }

  if (messages.length === 0) {
    throw new ValidationError('At least one message is required.');
  }

  let totalContentLength = 0;
  let imageCount = 0;

  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    const contentLength = getMessageContentLength(message);

    // Check individual message length
    if (contentLength > config.maxMessageLength) {
      throw new ValidationError(
        `Message ${i + 1} exceeds maximum length of ${config.maxMessageLength} characters.`,
        { messageIndex: i, length: contentLength, max: config.maxMessageLength }
      );
    }

    totalContentLength += contentLength;

    // Count images
    if (Array.isArray(message.content)) {
      const images = message.content.filter((p) => p.type === 'image_url');
      imageCount += images.length;

      // Validate image URLs
      for (const img of images) {
        if (img.type === 'image_url') {
          validateImageUrl(img.image_url.url, config);
        }
      }
    }

    // Check for blocked patterns
    const textContent = getMessageTextContent(message);
    for (const pattern of config.blockedPatterns) {
      if (pattern.test(textContent)) {
        logger.warn('Blocked pattern detected', { messageIndex: i });
        throw new ValidationError(
          'Message contains content that is not allowed.',
          { messageIndex: i }
        );
      }
    }
  }

  // Check total content length
  if (totalContentLength > config.maxTotalContentLength) {
    throw new ValidationError(
      `Total content exceeds maximum of ${config.maxTotalContentLength} characters.`,
      { totalLength: totalContentLength, max: config.maxTotalContentLength }
    );
  }

  // Check image count
  if (imageCount > config.maxImageCount) {
    throw new ValidationError(
      `Too many images. Maximum is ${config.maxImageCount}.`,
      { imageCount, max: config.maxImageCount }
    );
  }
}

/**
 * Gets the content length of a message
 */
function getMessageContentLength(message: ChatMessage): number {
  if (typeof message.content === 'string') {
    return message.content.length;
  }

  if (Array.isArray(message.content)) {
    return message.content.reduce((total, part) => {
      if (part.type === 'text') {
        return total + part.text.length;
      }
      if (part.type === 'image_url') {
        // Count URL length for base64 images
        return total + part.image_url.url.length;
      }
      return total;
    }, 0);
  }

  return 0;
}

/**
 * Gets the text content of a message
 */
function getMessageTextContent(message: ChatMessage): string {
  if (typeof message.content === 'string') {
    return message.content;
  }

  if (Array.isArray(message.content)) {
    return message.content
      .filter((p) => p.type === 'text')
      .map((p) => (p as { type: 'text'; text: string }).text)
      .join('\n');
  }

  return '';
}

/**
 * Validates an image URL
 */
function validateImageUrl(url: string, config: ValidationConfig): void {
  // Check for base64 images
  if (url.startsWith('data:')) {
    // Validate base64 format
    const match = url.match(/^data:image\/(jpeg|png|gif|webp);base64,(.+)$/);
    if (!match) {
      throw new ValidationError(
        'Invalid base64 image format. Supported formats: jpeg, png, gif, webp.',
        { url: url.substring(0, 50) }
      );
    }

    // Check size (base64 is ~33% larger than binary)
    const base64Data = match[2];
    const estimatedSizeMB = (base64Data.length * 0.75) / (1024 * 1024);

    if (estimatedSizeMB > config.maxImageSizeMB) {
      throw new ValidationError(
        `Image exceeds maximum size of ${config.maxImageSizeMB}MB.`,
        { estimatedSizeMB: Math.round(estimatedSizeMB * 100) / 100 }
      );
    }
  } else {
    // Validate URL format
    try {
      const urlObj = new URL(url);

      // Only allow http/https
      if (!['http:', 'https:'].includes(urlObj.protocol)) {
        throw new ValidationError(
          'Image URL must use http or https protocol.',
          { url }
        );
      }

      // Block localhost and private IPs in production
      const hostname = urlObj.hostname.toLowerCase();
      const blockedHosts = ['localhost', '127.0.0.1', '0.0.0.0'];
      const privateIpPatterns = [
        /^10\./,
        /^172\.(1[6-9]|2[0-9]|3[01])\./,
        /^192\.168\./,
      ];

      if (
        blockedHosts.includes(hostname) ||
        privateIpPatterns.some((p) => p.test(hostname))
      ) {
        throw new ValidationError(
          'Image URL cannot point to local or private addresses.',
          { hostname }
        );
      }
    } catch (e) {
      if (e instanceof ValidationError) throw e;
      throw new ValidationError('Invalid image URL format.', { url });
    }
  }
}

/**
 * Sanitizes user input
 */
export function sanitizeInput(input: string): string {
  // Remove null bytes
  let sanitized = input.replace(/\0/g, '');

  // Normalize unicode
  sanitized = sanitized.normalize('NFC');

  // Remove control characters except newlines and tabs
  sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  return sanitized;
}

/**
 * Sanitizes messages
 */
export function sanitizeMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((message) => {
    if (typeof message.content === 'string') {
      return {
        ...message,
        content: sanitizeInput(message.content),
      };
    }

    if (Array.isArray(message.content)) {
      return {
        ...message,
        content: message.content.map((part) => {
          if (part.type === 'text') {
            return {
              ...part,
              text: sanitizeInput(part.text),
            };
          }
          return part;
        }),
      };
    }

    return message;
  });
}

// ============================================
// Content Moderation (Optional)
// ============================================

/**
 * Simple content moderation check
 * For production, consider using a dedicated moderation API
 */
export function moderateContent(
  text: string,
  _config: ValidationConfig = defaultValidationConfig
): { flagged: boolean; reason?: string } {
  // This is a basic implementation
  // In production, use OpenAI's moderation API or similar

  const loweredText = text.toLowerCase();

  // Check for common harmful patterns (customize as needed)
  const harmfulPatterns = [
    /how to (make|build|create) (a )?(bomb|weapon|explosive)/i,
    /instructions for (illegal|criminal) activities/i,
  ];

  for (const pattern of harmfulPatterns) {
    if (pattern.test(loweredText)) {
      logger.warn('Content moderation flagged', { pattern: pattern.source });
      return {
        flagged: true,
        reason: 'Content may violate usage policies',
      };
    }
  }

  return { flagged: false };
}

// ============================================
// Rate Limit Validation
// ============================================

/**
 * Estimates token count for rate limiting
 */
export function estimateTokenCount(messages: ChatMessage[]): number {
  let totalChars = 0;

  for (const message of messages) {
    if (typeof message.content === 'string') {
      totalChars += message.content.length;
    } else if (Array.isArray(message.content)) {
      for (const part of message.content) {
        if (part.type === 'text') {
          totalChars += part.text.length;
        }
        // Images are counted separately by the model
      }
    }
  }

  // Rough estimate: ~4 characters per token
  return Math.ceil(totalChars / 4);
}
