import 'chat_message.dart';

/// Represents a stored conversation.
class Conversation {
  /// Creates a new conversation.
  const Conversation({
    required this.id,
    required this.userId,
    required this.messages,
    required this.metadata,
    this.title,
  });

  /// Creates a Conversation from a JSON map.
  factory Conversation.fromJson(Map<String, dynamic> json) {
    return Conversation(
      id: json['id'] as String,
      userId: json['userId'] as String,
      title: json['title'] as String?,
      messages: (json['messages'] as List)
          .map((e) => ChatMessage.fromJson(e as Map<String, dynamic>))
          .toList(),
      metadata: ConversationMetadata.fromJson(
        json['metadata'] as Map<String, dynamic>,
      ),
    );
  }

  /// The unique ID of the conversation.
  final String id;

  /// The ID of the user who owns the conversation.
  final String userId;

  /// The title of the conversation.
  final String? title;

  /// The messages in the conversation.
  final List<ChatMessage> messages;

  /// Metadata about the conversation.
  final ConversationMetadata metadata;

  /// Converts to JSON.
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'userId': userId,
      if (title != null) 'title': title,
      'messages': messages.map((m) => m.toJson()).toList(),
      'metadata': metadata.toJson(),
    };
  }

  @override
  String toString() =>
      'Conversation(id: $id, title: $title, messageCount: ${messages.length})';
}

/// Metadata about a conversation.
class ConversationMetadata {
  /// Creates conversation metadata.
  const ConversationMetadata({
    required this.createdAt,
    required this.updatedAt,
    required this.messageCount,
    required this.totalTokens,
    this.model,
  });

  /// Creates ConversationMetadata from JSON.
  factory ConversationMetadata.fromJson(Map<String, dynamic> json) {
    return ConversationMetadata(
      createdAt: _parseDateTime(json['createdAt']),
      updatedAt: _parseDateTime(json['updatedAt']),
      messageCount: json['messageCount'] as int? ?? 0,
      totalTokens: json['totalTokens'] as int? ?? 0,
      model: json['model'] as String?,
    );
  }

  /// When the conversation was created.
  final DateTime createdAt;

  /// When the conversation was last updated.
  final DateTime updatedAt;

  /// The number of messages in the conversation.
  final int messageCount;

  /// The total tokens used in the conversation.
  final int totalTokens;

  /// The model used in the conversation.
  final String? model;

  /// Converts to JSON.
  Map<String, dynamic> toJson() {
    return {
      'createdAt': createdAt.toIso8601String(),
      'updatedAt': updatedAt.toIso8601String(),
      'messageCount': messageCount,
      'totalTokens': totalTokens,
      if (model != null) 'model': model,
    };
  }

  static DateTime _parseDateTime(dynamic value) {
    if (value is String) {
      return DateTime.parse(value);
    }
    if (value is Map) {
      // Firestore Timestamp format
      final seconds = value['_seconds'] as int? ?? 0;
      return DateTime.fromMillisecondsSinceEpoch(seconds * 1000);
    }
    return DateTime.now();
  }
}

/// A summary of a conversation (for listing).
class ConversationSummary {
  /// Creates a conversation summary.
  const ConversationSummary({
    required this.id,
    required this.createdAt,
    required this.updatedAt,
    required this.messageCount,
    this.title,
    this.preview,
  });

  /// Creates a ConversationSummary from JSON.
  factory ConversationSummary.fromJson(Map<String, dynamic> json) {
    return ConversationSummary(
      id: json['id'] as String,
      title: json['title'] as String?,
      createdAt: ConversationMetadata._parseDateTime(json['createdAt']),
      updatedAt: ConversationMetadata._parseDateTime(json['updatedAt']),
      messageCount: json['messageCount'] as int? ?? 0,
      preview: json['preview'] as String?,
    );
  }

  /// The unique ID of the conversation.
  final String id;

  /// The title of the conversation.
  final String? title;

  /// When the conversation was created.
  final DateTime createdAt;

  /// When the conversation was last updated.
  final DateTime updatedAt;

  /// The number of messages.
  final int messageCount;

  /// A preview of the conversation content.
  final String? preview;

  /// Converts to JSON.
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      if (title != null) 'title': title,
      'createdAt': createdAt.toIso8601String(),
      'updatedAt': updatedAt.toIso8601String(),
      'messageCount': messageCount,
      if (preview != null) 'preview': preview,
    };
  }

  @override
  String toString() =>
      'ConversationSummary(id: $id, title: $title, messageCount: $messageCount)';
}
