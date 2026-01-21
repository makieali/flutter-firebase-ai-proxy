import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/chat_message.dart';

/// Theme configuration for message bubbles.
class MessageBubbleTheme {
  /// Creates a message bubble theme.
  const MessageBubbleTheme({
    this.userBubbleColor,
    this.assistantBubbleColor,
    this.systemBubbleColor,
    this.userTextColor,
    this.assistantTextColor,
    this.systemTextColor,
    this.borderRadius = 16.0,
    this.padding = const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
    this.margin = const EdgeInsets.symmetric(vertical: 4, horizontal: 8),
    this.maxWidth = 0.8,
    this.showTimestamp = false,
    this.timestampFormat,
  });

  /// Creates a light theme.
  factory MessageBubbleTheme.light() {
    return MessageBubbleTheme(
      userBubbleColor: Colors.blue.shade600,
      assistantBubbleColor: Colors.grey.shade200,
      systemBubbleColor: Colors.amber.shade100,
      userTextColor: Colors.white,
      assistantTextColor: Colors.black87,
      systemTextColor: Colors.black87,
    );
  }

  /// Creates a dark theme.
  factory MessageBubbleTheme.dark() {
    return MessageBubbleTheme(
      userBubbleColor: Colors.blue.shade700,
      assistantBubbleColor: Colors.grey.shade800,
      systemBubbleColor: Colors.amber.shade900,
      userTextColor: Colors.white,
      assistantTextColor: Colors.white,
      systemTextColor: Colors.white,
    );
  }

  final Color? userBubbleColor;
  final Color? assistantBubbleColor;
  final Color? systemBubbleColor;
  final Color? userTextColor;
  final Color? assistantTextColor;
  final Color? systemTextColor;
  final double borderRadius;
  final EdgeInsets padding;
  final EdgeInsets margin;
  final double maxWidth;
  final bool showTimestamp;
  final String Function(DateTime)? timestampFormat;
}

/// A chat message bubble widget.
///
/// Displays a chat message with appropriate styling based on the message role.
///
/// ## Example
///
/// ```dart
/// MessageBubble(
///   message: ChatMessage.user('Hello!'),
/// )
/// ```
class MessageBubble extends StatelessWidget {
  /// Creates a message bubble.
  const MessageBubble({
    super.key,
    required this.message,
    this.theme,
    this.timestamp,
    this.onCopy,
    this.onLongPress,
    this.leading,
    this.trailing,
  });

  /// The chat message to display.
  final ChatMessage message;

  /// The theme for styling the bubble.
  final MessageBubbleTheme? theme;

  /// Optional timestamp for the message.
  final DateTime? timestamp;

  /// Callback when the message is copied.
  final VoidCallback? onCopy;

  /// Callback when the message is long-pressed.
  final VoidCallback? onLongPress;

  /// Widget to show before the bubble (e.g., avatar).
  final Widget? leading;

  /// Widget to show after the bubble (e.g., status indicator).
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final bubbleTheme = theme ??
        (Theme.of(context).brightness == Brightness.dark
            ? MessageBubbleTheme.dark()
            : MessageBubbleTheme.light());

    final isUser = message.role == MessageRole.user;
    final isSystem = message.role == MessageRole.system;

    final bubbleColor = isUser
        ? bubbleTheme.userBubbleColor
        : isSystem
            ? bubbleTheme.systemBubbleColor
            : bubbleTheme.assistantBubbleColor;

    final textColor = isUser
        ? bubbleTheme.userTextColor
        : isSystem
            ? bubbleTheme.systemTextColor
            : bubbleTheme.assistantTextColor;

    final alignment = isUser
        ? CrossAxisAlignment.end
        : isSystem
            ? CrossAxisAlignment.center
            : CrossAxisAlignment.start;

    final mainAxisAlignment =
        isUser ? MainAxisAlignment.end : MainAxisAlignment.start;

    return Container(
      margin: bubbleTheme.margin,
      child: Row(
        mainAxisAlignment: mainAxisAlignment,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          if (!isUser && leading != null) ...[
            leading!,
            const SizedBox(width: 8),
          ],
          Flexible(
            child: Column(
              crossAxisAlignment: alignment,
              children: [
                GestureDetector(
                  onLongPress: onLongPress ?? () => _copyMessage(context),
                  child: Container(
                    constraints: BoxConstraints(
                      maxWidth: MediaQuery.of(context).size.width *
                          bubbleTheme.maxWidth,
                    ),
                    padding: bubbleTheme.padding,
                    decoration: BoxDecoration(
                      color: bubbleColor,
                      borderRadius: BorderRadius.only(
                        topLeft: Radius.circular(bubbleTheme.borderRadius),
                        topRight: Radius.circular(bubbleTheme.borderRadius),
                        bottomLeft: Radius.circular(
                            isUser ? bubbleTheme.borderRadius : 4),
                        bottomRight: Radius.circular(
                            isUser ? 4 : bubbleTheme.borderRadius),
                      ),
                    ),
                    child: _buildContent(textColor),
                  ),
                ),
                if (bubbleTheme.showTimestamp && timestamp != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      bubbleTheme.timestampFormat?.call(timestamp!) ??
                          _formatTimestamp(timestamp!),
                      style: TextStyle(
                        fontSize: 10,
                        color: textColor?.withOpacity(0.5),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          if (isUser && trailing != null) ...[
            const SizedBox(width: 8),
            trailing!,
          ],
        ],
      ),
    );
  }

  Widget _buildContent(Color? textColor) {
    final textContent = message.textContent;

    // Handle images
    if (message.hasImages) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (textContent.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: SelectableText(
                textContent,
                style: TextStyle(color: textColor),
              ),
            ),
          ...message.images.map((img) => Padding(
                padding: const EdgeInsets.only(top: 8),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: img.isBase64
                      ? _buildBase64Image(img)
                      : Image.network(
                          img.url,
                          fit: BoxFit.cover,
                          loadingBuilder: (context, child, loadingProgress) {
                            if (loadingProgress == null) return child;
                            return const SizedBox(
                              width: 200,
                              height: 100,
                              child: Center(
                                child: CircularProgressIndicator(),
                              ),
                            );
                          },
                          errorBuilder: (context, error, stackTrace) {
                            return Container(
                              width: 200,
                              height: 100,
                              color: Colors.grey.shade300,
                              child: const Icon(Icons.broken_image),
                            );
                          },
                        ),
                ),
              )),
        ],
      );
    }

    // Handle tool calls
    if (message.toolCalls != null && message.toolCalls!.isNotEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (textContent.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: SelectableText(
                textContent,
                style: TextStyle(color: textColor),
              ),
            ),
          ...message.toolCalls!.map((tc) => Container(
                margin: const EdgeInsets.only(top: 8),
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.black12,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.build, size: 16),
                        const SizedBox(width: 4),
                        Text(
                          tc.name,
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            color: textColor,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      tc.arguments,
                      style: TextStyle(
                        fontSize: 12,
                        fontFamily: 'monospace',
                        color: textColor?.withOpacity(0.8),
                      ),
                    ),
                  ],
                ),
              )),
        ],
      );
    }

    // Simple text content
    return SelectableText(
      textContent,
      style: TextStyle(color: textColor),
    );
  }

  Widget _buildBase64Image(ImageContent img) {
    // Extract base64 data from data URL
    final match = RegExp(r'^data:image/\w+;base64,(.+)$').firstMatch(img.url);
    if (match == null) {
      return const Icon(Icons.broken_image);
    }

    return Image.memory(
      Uri.parse(img.url).data!.contentAsBytes(),
      fit: BoxFit.cover,
      errorBuilder: (context, error, stackTrace) {
        return Container(
          width: 200,
          height: 100,
          color: Colors.grey.shade300,
          child: const Icon(Icons.broken_image),
        );
      },
    );
  }

  String _formatTimestamp(DateTime timestamp) {
    final now = DateTime.now();
    final isToday = timestamp.day == now.day &&
        timestamp.month == now.month &&
        timestamp.year == now.year;

    if (isToday) {
      return '${timestamp.hour.toString().padLeft(2, '0')}:${timestamp.minute.toString().padLeft(2, '0')}';
    }

    return '${timestamp.month}/${timestamp.day} ${timestamp.hour.toString().padLeft(2, '0')}:${timestamp.minute.toString().padLeft(2, '0')}';
  }

  void _copyMessage(BuildContext context) {
    Clipboard.setData(ClipboardData(text: message.textContent));
    onCopy?.call();
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Message copied'),
        duration: Duration(seconds: 1),
      ),
    );
  }
}
