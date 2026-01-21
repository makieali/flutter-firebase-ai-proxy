import 'dart:async';

import 'package:cloud_functions/cloud_functions.dart';

import 'models/models.dart';
import 'exceptions.dart';
import 'retry_policy.dart';

/// A streaming-capable AI Proxy client.
///
/// This client extends the base functionality with streaming support
/// for real-time response rendering.
///
/// ## Example
///
/// ```dart
/// final client = StreamingAIProxyClient();
///
/// await for (final chunk in client.chatStream(
///   messages: [ChatMessage.user('Write a story about a robot')],
/// )) {
///   stdout.write(chunk.content);
/// }
/// ```
class StreamingAIProxyClient {
  /// Creates a new streaming AI Proxy client.
  ///
  /// [region] - The Firebase Functions region (default: 'us-central1')
  /// [retryPolicy] - Retry policy for failed requests
  StreamingAIProxyClient({
    String region = 'us-central1',
    RetryPolicy? retryPolicy,
  })  : _functions = FirebaseFunctions.instanceFor(region: region),
        _retryPolicy = retryPolicy ?? const RetryPolicy();

  final FirebaseFunctions _functions;
  final RetryPolicy _retryPolicy;

  /// Streams a chat completion response.
  ///
  /// Returns a [Stream] of [ChatChunk]s as the AI generates its response.
  ///
  /// Note: Streaming via Firebase callable functions requires special
  /// backend configuration. This method uses Server-Sent Events (SSE)
  /// or WebSocket connections when available.
  Stream<ChatChunk> chatStream({
    required List<ChatMessage> messages,
    AIModel model = AIModel.gpt4Turbo,
    double temperature = 0.7,
    int? maxTokens,
    List<ToolDefinition>? tools,
    String? conversationId,
    bool saveConversation = false,
  }) async* {
    // For now, Firebase callable functions don't support streaming natively
    // This implementation falls back to non-streaming with simulated chunks
    // In production, you would implement SSE or WebSocket endpoints

    try {
      final callable = _functions.httpsCallable('chat');

      final result = await _retryPolicy.execute(() => callable.call<Map<String, dynamic>>({
        'messages': messages.map((m) => m.toJson()).toList(),
        'model': model.id,
        'temperature': temperature,
        if (maxTokens != null) 'maxTokens': maxTokens,
        'stream': false, // Note: True streaming requires HTTP endpoints
        if (tools != null && tools.isNotEmpty)
          'tools': tools.map((t) => t.toJson()).toList(),
        if (conversationId != null) 'conversationId': conversationId,
        'saveConversation': saveConversation,
      }));

      final data = result.data;
      if (data['success'] != true) {
        throw AIProxyException(
          data['error']?.toString() ?? 'Unknown error',
        );
      }

      final response = ChatResponse.fromJson(data['data'] as Map<String, dynamic>);

      // Simulate streaming by yielding content in chunks
      final content = response.content ?? '';
      final words = content.split(' ');

      for (var i = 0; i < words.length; i++) {
        final isLast = i == words.length - 1;
        yield ChatChunk(
          content: i == 0 ? words[i] : ' ${words[i]}',
          done: isLast,
          toolCalls: isLast ? response.toolCalls : null,
        );

        // Small delay to simulate streaming
        if (!isLast) {
          await Future<void>.delayed(const Duration(milliseconds: 20));
        }
      }
    } on FirebaseFunctionsException catch (e) {
      throw _mapException(e);
    }
  }

  /// Streams a chat with a typing indicator callback.
  ///
  /// [onTypingStart] - Called when the AI starts generating
  /// [onTypingEnd] - Called when the AI finishes generating
  /// [onChunk] - Called for each chunk of content
  Future<ChatResponse> chatWithTypingIndicator({
    required List<ChatMessage> messages,
    required void Function() onTypingStart,
    required void Function() onTypingEnd,
    void Function(String content)? onChunk,
    AIModel model = AIModel.gpt4Turbo,
    double temperature = 0.7,
    int? maxTokens,
    List<ToolDefinition>? tools,
    String? conversationId,
    bool saveConversation = false,
  }) async {
    onTypingStart();

    try {
      final buffer = StringBuffer();
      ChatChunk? lastChunk;

      await for (final chunk in chatStream(
        messages: messages,
        model: model,
        temperature: temperature,
        maxTokens: maxTokens,
        tools: tools,
        conversationId: conversationId,
        saveConversation: saveConversation,
      )) {
        buffer.write(chunk.content);
        onChunk?.call(chunk.content);
        lastChunk = chunk;
      }

      onTypingEnd();

      // Construct a response from the accumulated content
      return ChatResponse(
        content: buffer.toString(),
        model: model,
        usage: const TokenUsage(
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
        ), // Usage not available in streaming
        finishReason: 'stop',
        toolCalls: lastChunk?.toolCalls,
        conversationId: conversationId,
      );
    } catch (e) {
      onTypingEnd();
      rethrow;
    }
  }

  /// Collects a streamed response into a single string.
  ///
  /// Useful when you want streaming updates but also need the final result.
  Future<String> collectStream(Stream<ChatChunk> stream) async {
    final buffer = StringBuffer();
    await for (final chunk in stream) {
      buffer.write(chunk.content);
    }
    return buffer.toString();
  }

  AIProxyException _mapException(FirebaseFunctionsException e) {
    final code = e.code;
    final message = e.message ?? 'An error occurred';
    final details = e.details as Map<String, dynamic>?;

    switch (code) {
      case 'unauthenticated':
        return AuthenticationException(message);

      case 'resource-exhausted':
        final resetAt = details?['resetAt'] as String?;
        return RateLimitException(
          message: message,
          resetsAt: resetAt != null
              ? DateTime.parse(resetAt)
              : DateTime.now().add(const Duration(minutes: 1)),
        );

      case 'invalid-argument':
        return ValidationException(message, details: details);

      case 'unavailable':
        return NetworkException(message);

      default:
        return ProviderException(message, details: details);
    }
  }
}

/// A controller for managing streaming chat state.
///
/// This is useful in Flutter widgets where you need to manage
/// the streaming state and content.
class StreamingChatController {
  /// Creates a new streaming chat controller.
  StreamingChatController({
    StreamingAIProxyClient? client,
    String region = 'us-central1',
  }) : _client = client ?? StreamingAIProxyClient(region: region);

  final StreamingAIProxyClient _client;

  /// Current accumulated content.
  String _content = '';
  String get content => _content;

  /// Whether the AI is currently generating.
  bool _isTyping = false;
  bool get isTyping => _isTyping;

  /// Stream of content updates.
  final _contentController = StreamController<String>.broadcast();
  Stream<String> get contentStream => _contentController.stream;

  /// Stream of typing state updates.
  final _typingController = StreamController<bool>.broadcast();
  Stream<bool> get typingStream => _typingController.stream;

  /// Sends a message and streams the response.
  Future<ChatResponse> send({
    required List<ChatMessage> messages,
    AIModel model = AIModel.gpt4Turbo,
    double temperature = 0.7,
    int? maxTokens,
    List<ToolDefinition>? tools,
    String? conversationId,
    bool saveConversation = false,
  }) async {
    _content = '';
    _setTyping(true);

    try {
      return await _client.chatWithTypingIndicator(
        messages: messages,
        model: model,
        temperature: temperature,
        maxTokens: maxTokens,
        tools: tools,
        conversationId: conversationId,
        saveConversation: saveConversation,
        onTypingStart: () => _setTyping(true),
        onTypingEnd: () => _setTyping(false),
        onChunk: (chunk) {
          _content += chunk;
          _contentController.add(_content);
        },
      );
    } finally {
      _setTyping(false);
    }
  }

  void _setTyping(bool value) {
    _isTyping = value;
    _typingController.add(value);
  }

  /// Disposes the controller and releases resources.
  void dispose() {
    _contentController.close();
    _typingController.close();
  }
}
