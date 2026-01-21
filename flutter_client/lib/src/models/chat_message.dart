import 'dart:convert';
import 'dart:typed_data';

import 'tool_definition.dart';

/// Represents a message in a chat conversation.
class ChatMessage {
  /// Creates a new chat message.
  const ChatMessage({
    required this.role,
    this.content,
    this.contentParts,
    this.toolCalls,
    this.toolCallId,
    this.name,
  });

  /// Creates a system message.
  ///
  /// System messages set the behavior of the AI assistant.
  factory ChatMessage.system(String content) {
    return ChatMessage(role: MessageRole.system, content: content);
  }

  /// Creates a user message.
  factory ChatMessage.user(String content) {
    return ChatMessage(role: MessageRole.user, content: content);
  }

  /// Creates a user message with images.
  ///
  /// [text] - The text content of the message
  /// [images] - List of image URLs or base64-encoded images
  factory ChatMessage.userWithImages(String text, List<ImageContent> images) {
    return ChatMessage(
      role: MessageRole.user,
      contentParts: [
        ContentPart.text(text),
        ...images.map((img) => ContentPart.image(img)),
      ],
    );
  }

  /// Creates an assistant message.
  ///
  /// Used for including previous assistant responses in the conversation.
  factory ChatMessage.assistant(String content, {List<ToolCall>? toolCalls}) {
    return ChatMessage(
      role: MessageRole.assistant,
      content: content,
      toolCalls: toolCalls,
    );
  }

  /// Creates a tool result message.
  ///
  /// Used to provide the result of a tool call back to the AI.
  factory ChatMessage.toolResult({
    required String toolCallId,
    required String output,
  }) {
    return ChatMessage(
      role: MessageRole.tool,
      content: output,
      toolCallId: toolCallId,
    );
  }

  /// Creates a ChatMessage from a JSON map.
  factory ChatMessage.fromJson(Map<String, dynamic> json) {
    final role = MessageRole.values.firstWhere(
      (e) => e.name == json['role'],
      orElse: () => MessageRole.user,
    );

    // Parse content - can be string or array
    String? content;
    List<ContentPart>? contentParts;
    final rawContent = json['content'];

    if (rawContent is String) {
      content = rawContent;
    } else if (rawContent is List) {
      contentParts = rawContent
          .map((e) => ContentPart.fromJson(e as Map<String, dynamic>))
          .toList();
    }

    // Parse tool calls
    List<ToolCall>? toolCalls;
    if (json['toolCalls'] != null) {
      toolCalls = (json['toolCalls'] as List)
          .map((e) => ToolCall.fromJson(e as Map<String, dynamic>))
          .toList();
    }

    return ChatMessage(
      role: role,
      content: content,
      contentParts: contentParts,
      toolCalls: toolCalls,
      toolCallId: json['toolCallId'] as String?,
      name: json['name'] as String?,
    );
  }

  /// The role of the message sender.
  final MessageRole role;

  /// The text content of the message (for simple messages).
  final String? content;

  /// The content parts (for messages with images).
  final List<ContentPart>? contentParts;

  /// Tool calls made by the assistant.
  final List<ToolCall>? toolCalls;

  /// The tool call ID (for tool result messages).
  final String? toolCallId;

  /// Optional name for the message author.
  final String? name;

  /// Gets the text content of the message.
  String get textContent {
    if (content != null) return content!;
    if (contentParts != null) {
      return contentParts!
          .whereType<TextContentPart>()
          .map((p) => p.text)
          .join('\n');
    }
    return '';
  }

  /// Whether this message has images.
  bool get hasImages {
    return contentParts?.any((p) => p is ImageContentPart) ?? false;
  }

  /// Gets the images in this message.
  List<ImageContent> get images {
    return contentParts
            ?.whereType<ImageContentPart>()
            .map((p) => p.image)
            .toList() ??
        [];
  }

  /// Converts this message to a JSON map.
  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{
      'role': role.name,
    };

    // Handle content
    if (contentParts != null && contentParts!.isNotEmpty) {
      json['content'] = contentParts!.map((p) => p.toJson()).toList();
    } else if (content != null) {
      json['content'] = content;
    }

    // Handle tool-related fields
    if (toolCalls != null && toolCalls!.isNotEmpty) {
      json['toolCalls'] = toolCalls!.map((tc) => tc.toJson()).toList();
    }

    if (toolCallId != null) {
      json['toolCallId'] = toolCallId;
    }

    if (name != null) {
      json['name'] = name;
    }

    return json;
  }

  /// Creates a copy of this message with the given fields replaced.
  ChatMessage copyWith({
    MessageRole? role,
    String? content,
    List<ContentPart>? contentParts,
    List<ToolCall>? toolCalls,
    String? toolCallId,
    String? name,
  }) {
    return ChatMessage(
      role: role ?? this.role,
      content: content ?? this.content,
      contentParts: contentParts ?? this.contentParts,
      toolCalls: toolCalls ?? this.toolCalls,
      toolCallId: toolCallId ?? this.toolCallId,
      name: name ?? this.name,
    );
  }

  @override
  String toString() =>
      'ChatMessage(role: ${role.name}, content: ${textContent.substring(0, textContent.length > 50 ? 50 : textContent.length)}...)';

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is ChatMessage &&
        other.role == role &&
        other.content == content &&
        other.toolCallId == toolCallId;
  }

  @override
  int get hashCode => role.hashCode ^ content.hashCode ^ toolCallId.hashCode;
}

/// The role of a message sender in a conversation.
enum MessageRole {
  /// System messages set the behavior of the assistant.
  system,

  /// User messages are from the human user.
  user,

  /// Assistant messages are from the AI.
  assistant,

  /// Tool messages are tool results.
  tool,
}

/// Represents a part of a message's content.
abstract class ContentPart {
  /// Creates a text content part.
  factory ContentPart.text(String text) = TextContentPart;

  /// Creates an image content part.
  factory ContentPart.image(ImageContent image) = ImageContentPart;

  /// Creates a ContentPart from JSON.
  factory ContentPart.fromJson(Map<String, dynamic> json) {
    final type = json['type'] as String;
    switch (type) {
      case 'text':
        return TextContentPart(json['text'] as String);
      case 'image_url':
        return ImageContentPart(ImageContent.fromJson(
          json['image_url'] as Map<String, dynamic>,
        ));
      default:
        throw ArgumentError('Unknown content part type: $type');
    }
  }

  /// Converts to JSON.
  Map<String, dynamic> toJson();
}

/// A text content part.
class TextContentPart implements ContentPart {
  /// Creates a text content part.
  const TextContentPart(this.text);

  /// The text content.
  final String text;

  @override
  Map<String, dynamic> toJson() => {'type': 'text', 'text': text};
}

/// An image content part.
class ImageContentPart implements ContentPart {
  /// Creates an image content part.
  const ImageContentPart(this.image);

  /// The image content.
  final ImageContent image;

  @override
  Map<String, dynamic> toJson() => {
        'type': 'image_url',
        'image_url': image.toJson(),
      };
}

/// Represents image content in a message.
class ImageContent {
  /// Creates image content from a URL.
  const ImageContent.url(this.url, {this.detail = ImageDetail.auto});

  /// Creates image content from base64-encoded data.
  factory ImageContent.base64({
    required String data,
    required String mimeType,
    ImageDetail detail = ImageDetail.auto,
  }) {
    return ImageContent.url(
      'data:$mimeType;base64,$data',
      detail: detail,
    );
  }

  /// Creates image content from bytes.
  factory ImageContent.bytes({
    required Uint8List bytes,
    required String mimeType,
    ImageDetail detail = ImageDetail.auto,
  }) {
    final base64Data = base64Encode(bytes);
    return ImageContent.base64(
      data: base64Data,
      mimeType: mimeType,
      detail: detail,
    );
  }

  /// Creates ImageContent from JSON.
  factory ImageContent.fromJson(Map<String, dynamic> json) {
    return ImageContent.url(
      json['url'] as String,
      detail: ImageDetail.values.firstWhere(
        (e) => e.name == (json['detail'] as String? ?? 'auto'),
        orElse: () => ImageDetail.auto,
      ),
    );
  }

  /// The URL of the image (can be a regular URL or data URL).
  final String url;

  /// The detail level for image processing.
  final ImageDetail detail;

  /// Whether this is a base64-encoded image.
  bool get isBase64 => url.startsWith('data:');

  /// Converts to JSON.
  Map<String, dynamic> toJson() => {
        'url': url,
        'detail': detail.name,
      };
}

/// The detail level for image processing.
enum ImageDetail {
  /// Let the model decide.
  auto,

  /// Use low-resolution processing.
  low,

  /// Use high-resolution processing.
  high,
}
