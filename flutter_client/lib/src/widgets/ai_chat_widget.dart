import 'package:flutter/material.dart';

import '../client.dart';
import '../streaming_client.dart';
import '../models/models.dart';
import 'message_bubble.dart';
import 'typing_indicator.dart';

/// A complete, ready-to-use AI chat widget.
///
/// This widget provides a full chat interface with:
/// - Message list with bubbles
/// - Text input field
/// - Send button
/// - Typing indicator
/// - Conversation persistence (optional)
///
/// ## Example
///
/// ```dart
/// AIChatWidget(
///   systemPrompt: 'You are a helpful assistant.',
///   model: AIModel.gpt4Turbo,
/// )
/// ```
///
/// ## With Conversation Persistence
///
/// ```dart
/// AIChatWidget(
///   systemPrompt: 'You are a helpful assistant.',
///   conversationId: 'my-conversation-id',
///   saveConversation: true,
/// )
/// ```
class AIChatWidget extends StatefulWidget {
  /// Creates an AI chat widget.
  const AIChatWidget({
    super.key,
    this.systemPrompt,
    this.model = AIModel.gpt4Turbo,
    this.temperature = 0.7,
    this.maxTokens,
    this.conversationId,
    this.saveConversation = false,
    this.tools,
    this.toolExecutor,
    this.initialMessages,
    this.region = 'us-central1',
    this.theme,
    this.inputDecoration,
    this.sendButtonBuilder,
    this.emptyStateBuilder,
    this.errorBuilder,
    this.onMessageSent,
    this.onResponseReceived,
    this.onError,
    this.scrollController,
  });

  /// System prompt to set AI behavior.
  final String? systemPrompt;

  /// The AI model to use.
  final AIModel model;

  /// Temperature for response randomness.
  final double temperature;

  /// Maximum tokens in the response.
  final int? maxTokens;

  /// Conversation ID for persistence.
  final String? conversationId;

  /// Whether to save the conversation.
  final bool saveConversation;

  /// Tools/functions the AI can call.
  final List<ToolDefinition>? tools;

  /// Executor for tool calls.
  final Future<String> Function(ToolCall call)? toolExecutor;

  /// Initial messages to display.
  final List<ChatMessage>? initialMessages;

  /// Firebase Functions region.
  final String region;

  /// Theme for message bubbles.
  final MessageBubbleTheme? theme;

  /// Decoration for the input field.
  final InputDecoration? inputDecoration;

  /// Custom builder for the send button.
  final Widget Function(VoidCallback? onPressed, bool isLoading)? sendButtonBuilder;

  /// Builder for empty state (no messages).
  final Widget Function()? emptyStateBuilder;

  /// Builder for error state.
  final Widget Function(Object error, VoidCallback retry)? errorBuilder;

  /// Callback when a message is sent.
  final void Function(ChatMessage message)? onMessageSent;

  /// Callback when a response is received.
  final void Function(ChatResponse response)? onResponseReceived;

  /// Callback when an error occurs.
  final void Function(Object error)? onError;

  /// Scroll controller for the message list.
  final ScrollController? scrollController;

  @override
  State<AIChatWidget> createState() => _AIChatWidgetState();
}

class _AIChatWidgetState extends State<AIChatWidget> {
  late final AIProxyClient _client;
  late final TextEditingController _textController;
  late final ScrollController _scrollController;
  late final FocusNode _focusNode;

  final List<ChatMessage> _messages = [];
  bool _isLoading = false;
  Object? _error;
  String? _currentConversationId;

  @override
  void initState() {
    super.initState();
    _client = AIProxyClient(region: widget.region);
    _textController = TextEditingController();
    _scrollController = widget.scrollController ?? ScrollController();
    _focusNode = FocusNode();
    _currentConversationId = widget.conversationId;

    // Add initial messages
    if (widget.initialMessages != null) {
      _messages.addAll(widget.initialMessages!);
    }
  }

  @override
  void dispose() {
    _textController.dispose();
    if (widget.scrollController == null) {
      _scrollController.dispose();
    }
    _focusNode.dispose();
    super.dispose();
  }

  Future<void> _sendMessage() async {
    final text = _textController.text.trim();
    if (text.isEmpty || _isLoading) return;

    final userMessage = ChatMessage.user(text);

    setState(() {
      _textController.clear();
      _messages.add(userMessage);
      _isLoading = true;
      _error = null;
    });

    widget.onMessageSent?.call(userMessage);
    _scrollToBottom();

    try {
      // Build the request messages
      final requestMessages = <ChatMessage>[
        if (widget.systemPrompt != null)
          ChatMessage.system(widget.systemPrompt!),
        ..._messages,
      ];

      ChatResponse response;

      if (widget.tools != null &&
          widget.tools!.isNotEmpty &&
          widget.toolExecutor != null) {
        // Use tool execution flow
        response = await _client.chatWithToolExecution(
          messages: requestMessages,
          tools: widget.tools!,
          toolExecutor: widget.toolExecutor!,
          model: widget.model,
          temperature: widget.temperature,
          maxTokens: widget.maxTokens,
          conversationId: _currentConversationId,
          saveConversation: widget.saveConversation,
        );
      } else {
        // Regular chat
        response = await _client.chat(
          messages: requestMessages,
          model: widget.model,
          temperature: widget.temperature,
          maxTokens: widget.maxTokens,
          tools: widget.tools,
          conversationId: _currentConversationId,
          saveConversation: widget.saveConversation,
        );
      }

      // Update conversation ID if saved
      if (response.conversationId != null) {
        _currentConversationId = response.conversationId;
      }

      // Add assistant message
      final assistantMessage = ChatMessage.assistant(
        response.content ?? '',
        toolCalls: response.toolCalls,
      );

      setState(() {
        _messages.add(assistantMessage);
        _isLoading = false;
      });

      widget.onResponseReceived?.call(response);
      _scrollToBottom();
    } catch (e) {
      setState(() {
        _isLoading = false;
        _error = e;
      });

      widget.onError?.call(e);
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _retry() {
    setState(() {
      _error = null;
    });
    // Remove the last user message and resend
    if (_messages.isNotEmpty && _messages.last.role == MessageRole.user) {
      final lastMessage = _messages.removeLast();
      _textController.text = lastMessage.textContent;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Expanded(
          child: _buildMessageList(),
        ),
        if (_error != null) _buildErrorBanner(),
        _buildInputArea(),
      ],
    );
  }

  Widget _buildMessageList() {
    if (_messages.isEmpty) {
      return widget.emptyStateBuilder?.call() ??
          const Center(
            child: Text(
              'Start a conversation',
              style: TextStyle(
                fontSize: 16,
                color: Colors.grey,
              ),
            ),
          );
    }

    return ListView.builder(
      controller: _scrollController,
      padding: const EdgeInsets.symmetric(vertical: 16),
      itemCount: _messages.length + (_isLoading ? 1 : 0),
      itemBuilder: (context, index) {
        if (index == _messages.length) {
          // Typing indicator
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Theme.of(context).brightness == Brightness.dark
                        ? Colors.grey.shade800
                        : Colors.grey.shade200,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: TypingIndicator(
                    dotColor: Theme.of(context).colorScheme.primary,
                  ),
                ),
              ],
            ),
          );
        }

        return MessageBubble(
          message: _messages[index],
          theme: widget.theme,
        );
      },
    );
  }

  Widget _buildErrorBanner() {
    return widget.errorBuilder?.call(_error!, _retry) ??
        Container(
          padding: const EdgeInsets.all(12),
          color: Colors.red.shade100,
          child: Row(
            children: [
              const Icon(Icons.error, color: Colors.red),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  _error.toString(),
                  style: const TextStyle(color: Colors.red),
                ),
              ),
              TextButton(
                onPressed: _retry,
                child: const Text('Retry'),
              ),
            ],
          ),
        );
  }

  Widget _buildInputArea() {
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: Theme.of(context).scaffoldBackgroundColor,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.1),
            blurRadius: 4,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      child: SafeArea(
        child: Row(
          children: [
            Expanded(
              child: TextField(
                controller: _textController,
                focusNode: _focusNode,
                decoration: widget.inputDecoration ??
                    InputDecoration(
                      hintText: 'Type a message...',
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(24),
                        borderSide: BorderSide.none,
                      ),
                      filled: true,
                      fillColor: Theme.of(context).brightness == Brightness.dark
                          ? Colors.grey.shade800
                          : Colors.grey.shade200,
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                    ),
                minLines: 1,
                maxLines: 5,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => _sendMessage(),
              ),
            ),
            const SizedBox(width: 8),
            widget.sendButtonBuilder?.call(
                  _isLoading ? null : _sendMessage,
                  _isLoading,
                ) ??
                IconButton(
                  onPressed: _isLoading ? null : _sendMessage,
                  icon: _isLoading
                      ? const SizedBox(
                          width: 24,
                          height: 24,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.send),
                  style: IconButton.styleFrom(
                    backgroundColor: Theme.of(context).colorScheme.primary,
                    foregroundColor: Colors.white,
                  ),
                ),
          ],
        ),
      ),
    );
  }
}

/// A simplified chat widget for quick implementation.
///
/// ## Example
///
/// ```dart
/// SimpleChatWidget(
///   onSendMessage: (text) async {
///     final response = await aiProxy.chat(
///       messages: [ChatMessage.user(text)],
///     );
///     return response.content ?? '';
///   },
/// )
/// ```
class SimpleChatWidget extends StatefulWidget {
  /// Creates a simple chat widget.
  const SimpleChatWidget({
    super.key,
    required this.onSendMessage,
    this.initialMessages,
    this.theme,
  });

  /// Callback to handle sending messages.
  final Future<String> Function(String text) onSendMessage;

  /// Initial messages to display.
  final List<ChatMessage>? initialMessages;

  /// Theme for message bubbles.
  final MessageBubbleTheme? theme;

  @override
  State<SimpleChatWidget> createState() => _SimpleChatWidgetState();
}

class _SimpleChatWidgetState extends State<SimpleChatWidget> {
  final List<ChatMessage> _messages = [];
  final TextEditingController _textController = TextEditingController();
  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    if (widget.initialMessages != null) {
      _messages.addAll(widget.initialMessages!);
    }
  }

  @override
  void dispose() {
    _textController.dispose();
    super.dispose();
  }

  Future<void> _sendMessage() async {
    final text = _textController.text.trim();
    if (text.isEmpty || _isLoading) return;

    setState(() {
      _messages.add(ChatMessage.user(text));
      _textController.clear();
      _isLoading = true;
    });

    try {
      final response = await widget.onSendMessage(text);
      setState(() {
        _messages.add(ChatMessage.assistant(response));
        _isLoading = false;
      });
    } catch (e) {
      setState(() {
        _isLoading = false;
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Expanded(
          child: ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: _messages.length + (_isLoading ? 1 : 0),
            itemBuilder: (context, index) {
              if (index == _messages.length) {
                return const Padding(
                  padding: EdgeInsets.all(8),
                  child: TypingIndicator(),
                );
              }
              return MessageBubble(
                message: _messages[index],
                theme: widget.theme,
              );
            },
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(8),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _textController,
                  decoration: const InputDecoration(
                    hintText: 'Type a message...',
                    border: OutlineInputBorder(),
                  ),
                  onSubmitted: (_) => _sendMessage(),
                ),
              ),
              const SizedBox(width: 8),
              IconButton(
                onPressed: _isLoading ? null : _sendMessage,
                icon: const Icon(Icons.send),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
