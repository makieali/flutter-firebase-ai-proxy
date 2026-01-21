import 'ai_model.dart';
import 'tool_definition.dart';

/// Represents a response from the AI chat API.
class ChatResponse {
  /// Creates a new chat response.
  const ChatResponse({
    required this.content,
    required this.model,
    required this.usage,
    required this.finishReason,
    this.toolCalls,
    this.conversationId,
  });

  /// Creates a ChatResponse from a JSON map.
  factory ChatResponse.fromJson(Map<String, dynamic> json) {
    List<ToolCall>? toolCalls;
    if (json['toolCalls'] != null) {
      toolCalls = (json['toolCalls'] as List)
          .map((e) => ToolCall.fromJson(e as Map<String, dynamic>))
          .toList();
    }

    return ChatResponse(
      content: json['content'] as String?,
      model: AIModel.fromString(json['model'] as String),
      usage: TokenUsage.fromJson(json['usage'] as Map<String, dynamic>),
      finishReason: json['finishReason'] as String,
      toolCalls: toolCalls,
      conversationId: json['conversationId'] as String?,
    );
  }

  /// The content of the response (may be null if tool calls are present).
  final String? content;

  /// The model that generated the response.
  final AIModel model;

  /// Token usage information.
  final TokenUsage usage;

  /// The reason the response finished.
  ///
  /// Common values: 'stop', 'length', 'content_filter', 'tool_calls'
  final String finishReason;

  /// Tool calls made by the assistant (if any).
  final List<ToolCall>? toolCalls;

  /// The conversation ID (if conversation was saved).
  final String? conversationId;

  /// Whether the response contains tool calls.
  bool get hasToolCalls => toolCalls != null && toolCalls!.isNotEmpty;

  /// Converts this response to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'content': content,
      'model': model.id,
      'usage': usage.toJson(),
      'finishReason': finishReason,
      if (toolCalls != null)
        'toolCalls': toolCalls!.map((tc) => tc.toJson()).toList(),
      if (conversationId != null) 'conversationId': conversationId,
    };
  }

  @override
  String toString() =>
      'ChatResponse(content: ${content?.substring(0, (content?.length ?? 0) > 50 ? 50 : content?.length ?? 0)}..., model: ${model.id}, hasToolCalls: $hasToolCalls)';
}

/// Represents a chunk in a streaming response.
class ChatChunk {
  /// Creates a new chat chunk.
  const ChatChunk({
    required this.content,
    required this.done,
    this.toolCalls,
  });

  /// Creates a ChatChunk from a JSON map.
  factory ChatChunk.fromJson(Map<String, dynamic> json) {
    List<ToolCall>? toolCalls;
    if (json['toolCalls'] != null) {
      toolCalls = (json['toolCalls'] as List)
          .map((e) => ToolCall.fromJson(e as Map<String, dynamic>))
          .toList();
    }

    return ChatChunk(
      content: json['content'] as String,
      done: json['done'] as bool,
      toolCalls: toolCalls,
    );
  }

  /// The content of this chunk.
  final String content;

  /// Whether this is the last chunk.
  final bool done;

  /// Tool calls in this chunk (for streaming tool calls).
  final List<ToolCall>? toolCalls;

  @override
  String toString() => 'ChatChunk(content: $content, done: $done)';
}

/// Token usage information for a request.
class TokenUsage {
  /// Creates token usage information.
  const TokenUsage({
    required this.promptTokens,
    required this.completionTokens,
    required this.totalTokens,
  });

  /// Creates TokenUsage from a JSON map.
  factory TokenUsage.fromJson(Map<String, dynamic> json) {
    return TokenUsage(
      promptTokens: json['promptTokens'] as int,
      completionTokens: json['completionTokens'] as int,
      totalTokens: json['totalTokens'] as int,
    );
  }

  /// Number of tokens in the prompt.
  final int promptTokens;

  /// Number of tokens in the completion.
  final int completionTokens;

  /// Total tokens used.
  final int totalTokens;

  /// Converts to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'promptTokens': promptTokens,
      'completionTokens': completionTokens,
      'totalTokens': totalTokens,
    };
  }

  @override
  String toString() =>
      'TokenUsage(prompt: $promptTokens, completion: $completionTokens, total: $totalTokens)';
}
