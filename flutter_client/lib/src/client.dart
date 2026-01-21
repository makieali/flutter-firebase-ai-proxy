import 'package:cloud_functions/cloud_functions.dart';

import 'models/models.dart';
import 'exceptions.dart';

/// A client for interacting with the Firebase AI Proxy.
///
/// This client provides a type-safe interface for calling AI APIs
/// through Firebase Functions, ensuring your API keys stay secure.
///
/// ## Example
///
/// ```dart
/// final client = AIProxyClient();
///
/// final response = await client.chat(
///   messages: [
///     ChatMessage.system('You are a helpful assistant.'),
///     ChatMessage.user('What is the capital of France?'),
///   ],
///   model: AIModel.gpt4Turbo,
/// );
///
/// print(response.content); // "The capital of France is Paris."
/// ```
///
/// ## Function Calling Example
///
/// ```dart
/// final response = await client.chat(
///   messages: [ChatMessage.user('What is the weather in Paris?')],
///   tools: [
///     ToolDefinition(
///       name: 'get_weather',
///       description: 'Get the current weather in a location',
///       parameters: {
///         'type': 'object',
///         'properties': {
///           'location': {'type': 'string'},
///         },
///         'required': ['location'],
///       },
///     ),
///   ],
/// );
///
/// if (response.hasToolCalls) {
///   for (final call in response.toolCalls!) {
///     print('Function: ${call.name}, Args: ${call.parsedArguments}');
///   }
/// }
/// ```
///
/// ## Vision Example
///
/// ```dart
/// final response = await client.chat(
///   messages: [
///     ChatMessage.userWithImages(
///       'What is in this image?',
///       [ImageContent.url('https://example.com/image.jpg')],
///     ),
///   ],
///   model: AIModel.gpt4o,
/// );
/// ```
class AIProxyClient {
  /// Creates a new AI Proxy client.
  ///
  /// [region] - The Firebase Functions region (default: 'us-central1')
  AIProxyClient({
    String region = 'us-central1',
  }) : _functions = FirebaseFunctions.instanceFor(region: region);

  final FirebaseFunctions _functions;

  /// Sends a chat completion request to the AI.
  ///
  /// [messages] - The conversation messages
  /// [model] - The AI model to use (default: GPT-4 Turbo)
  /// [temperature] - Controls randomness (0.0 to 2.0, default: 0.7)
  /// [maxTokens] - Maximum tokens in the response
  /// [tools] - Tools/functions the AI can call
  /// [toolChoice] - How the AI should choose tools
  /// [conversationId] - ID of an existing conversation to continue
  /// [saveConversation] - Whether to save this exchange to the conversation history
  ///
  /// Returns a [ChatResponse] with the AI's response.
  ///
  /// Throws:
  /// - [AuthenticationException] if the user is not signed in
  /// - [RateLimitException] if rate limits are exceeded
  /// - [ValidationException] if the request is invalid
  /// - [ProviderException] if the AI provider returns an error
  Future<ChatResponse> chat({
    required List<ChatMessage> messages,
    AIModel model = AIModel.gpt4Turbo,
    double temperature = 0.7,
    int? maxTokens,
    List<ToolDefinition>? tools,
    Object? toolChoice,
    String? conversationId,
    bool saveConversation = false,
  }) async {
    try {
      final callable = _functions.httpsCallable('chat');

      final requestData = <String, dynamic>{
        'messages': messages.map((m) => m.toJson()).toList(),
        'model': model.id,
        'temperature': temperature,
        if (maxTokens != null) 'maxTokens': maxTokens,
        'stream': false,
        if (tools != null && tools.isNotEmpty)
          'tools': tools.map((t) => t.toJson()).toList(),
        if (toolChoice != null) 'toolChoice': _encodeToolChoice(toolChoice),
        if (conversationId != null) 'conversationId': conversationId,
        'saveConversation': saveConversation,
      };

      final result = await callable.call<Map<String, dynamic>>(requestData);

      final data = result.data;
      if (data['success'] != true) {
        throw AIProxyException(
          data['error']?.toString() ?? 'Unknown error',
        );
      }

      return ChatResponse.fromJson(data['data'] as Map<String, dynamic>);
    } on FirebaseFunctionsException catch (e) {
      throw _mapException(e);
    }
  }

  /// Sends a chat with tools and automatically handles tool execution.
  ///
  /// This method will:
  /// 1. Send the initial request with tools
  /// 2. If the AI requests tool calls, execute them using [toolExecutor]
  /// 3. Send the tool results back to the AI
  /// 4. Repeat until the AI provides a final response
  ///
  /// [toolExecutor] - A function that executes tool calls and returns results
  /// [maxIterations] - Maximum number of tool call iterations (default: 10)
  Future<ChatResponse> chatWithToolExecution({
    required List<ChatMessage> messages,
    required List<ToolDefinition> tools,
    required Future<String> Function(ToolCall call) toolExecutor,
    AIModel model = AIModel.gpt4Turbo,
    double temperature = 0.7,
    int? maxTokens,
    String? conversationId,
    bool saveConversation = false,
    int maxIterations = 10,
  }) async {
    var currentMessages = List<ChatMessage>.from(messages);
    var iterations = 0;

    while (iterations < maxIterations) {
      final response = await chat(
        messages: currentMessages,
        model: model,
        temperature: temperature,
        maxTokens: maxTokens,
        tools: tools,
        conversationId: conversationId,
        saveConversation: saveConversation,
      );

      // If no tool calls, return the response
      if (!response.hasToolCalls) {
        return response;
      }

      // Add the assistant's response with tool calls
      currentMessages.add(ChatMessage.assistant(
        response.content ?? '',
        toolCalls: response.toolCalls,
      ));

      // Execute each tool call and add results
      for (final toolCall in response.toolCalls!) {
        final result = await toolExecutor(toolCall);
        currentMessages.add(ChatMessage.toolResult(
          toolCallId: toolCall.id,
          output: result,
        ));
      }

      // Update conversation ID for subsequent requests
      conversationId = response.conversationId;
      iterations++;
    }

    throw AIProxyException(
      'Maximum tool call iterations ($maxIterations) exceeded',
    );
  }

  // ============================================
  // Conversation Management
  // ============================================

  /// Lists the user's conversations.
  ///
  /// [limit] - Maximum number of conversations to return (default: 20)
  /// [offset] - Number of conversations to skip (for pagination)
  Future<List<ConversationSummary>> listConversations({
    int limit = 20,
    int offset = 0,
  }) async {
    try {
      final callable = _functions.httpsCallable('listConversationsFn');
      final result = await callable.call<Map<String, dynamic>>({
        'limit': limit,
        'offset': offset,
      });

      final data = result.data;
      if (data['success'] != true) {
        throw AIProxyException(
          data['error']?.toString() ?? 'Unknown error',
        );
      }

      final list = data['data'] as List<dynamic>;
      return list
          .map((e) => ConversationSummary.fromJson(e as Map<String, dynamic>))
          .toList();
    } on FirebaseFunctionsException catch (e) {
      throw _mapException(e);
    }
  }

  /// Gets a specific conversation by ID.
  Future<Conversation> getConversation(String conversationId) async {
    try {
      final callable = _functions.httpsCallable('getConversationFn');
      final result = await callable.call<Map<String, dynamic>>({
        'conversationId': conversationId,
      });

      final data = result.data;
      if (data['success'] != true) {
        throw AIProxyException(
          data['error']?.toString() ?? 'Unknown error',
        );
      }

      return Conversation.fromJson(data['data'] as Map<String, dynamic>);
    } on FirebaseFunctionsException catch (e) {
      throw _mapException(e);
    }
  }

  /// Deletes a conversation.
  Future<void> deleteConversation(String conversationId) async {
    try {
      final callable = _functions.httpsCallable('deleteConversationFn');
      final result = await callable.call<Map<String, dynamic>>({
        'conversationId': conversationId,
      });

      final data = result.data;
      if (data['success'] != true) {
        throw AIProxyException(
          data['error']?.toString() ?? 'Unknown error',
        );
      }
    } on FirebaseFunctionsException catch (e) {
      throw _mapException(e);
    }
  }

  /// Searches conversations by content.
  Future<List<ConversationSummary>> searchConversations(
    String query, {
    int limit = 10,
  }) async {
    try {
      final callable = _functions.httpsCallable('searchConversationsFn');
      final result = await callable.call<Map<String, dynamic>>({
        'query': query,
        'limit': limit,
      });

      final data = result.data;
      if (data['success'] != true) {
        throw AIProxyException(
          data['error']?.toString() ?? 'Unknown error',
        );
      }

      final list = data['data'] as List<dynamic>;
      return list
          .map((e) => ConversationSummary.fromJson(e as Map<String, dynamic>))
          .toList();
    } on FirebaseFunctionsException catch (e) {
      throw _mapException(e);
    }
  }

  /// Updates a conversation's title.
  Future<void> updateConversationTitle(
    String conversationId,
    String title,
  ) async {
    try {
      final callable = _functions.httpsCallable('updateConversationFn');
      final result = await callable.call<Map<String, dynamic>>({
        'conversationId': conversationId,
        'title': title,
      });

      final data = result.data;
      if (data['success'] != true) {
        throw AIProxyException(
          data['error']?.toString() ?? 'Unknown error',
        );
      }
    } on FirebaseFunctionsException catch (e) {
      throw _mapException(e);
    }
  }

  // ============================================
  // Usage & Statistics
  // ============================================

  /// Gets the current user's usage statistics.
  ///
  /// Returns [UsageStats] with information about:
  /// - Requests and tokens used today
  /// - Total usage
  /// - Estimated costs
  /// - Rate limit status
  ///
  /// Throws [AuthenticationException] if the user is not signed in.
  Future<UsageStats> getUsage() async {
    try {
      final callable = _functions.httpsCallable('getUsage');
      final result = await callable.call<Map<String, dynamic>>();

      final data = result.data;
      if (data['success'] != true) {
        throw AIProxyException(
          data['error']?.toString() ?? 'Unknown error',
        );
      }

      return UsageStats.fromJson(data['data'] as Map<String, dynamic>);
    } on FirebaseFunctionsException catch (e) {
      throw _mapException(e);
    }
  }

  /// Gets the user's usage history for the past N days.
  ///
  /// [days] - Number of days of history to retrieve (1-365, default: 30)
  ///
  /// Returns a list of [UsageHistoryEntry] sorted by date.
  Future<List<UsageHistoryEntry>> getUsageHistory({int days = 30}) async {
    try {
      final callable = _functions.httpsCallable('getUsageHistoryFn');
      final result = await callable.call<Map<String, dynamic>>({
        'days': days,
      });

      final data = result.data;
      if (data['success'] != true) {
        throw AIProxyException(
          data['error']?.toString() ?? 'Unknown error',
        );
      }

      final historyList = data['data'] as List<dynamic>;
      return historyList
          .map((e) => UsageHistoryEntry.fromJson(e as Map<String, dynamic>))
          .toList();
    } on FirebaseFunctionsException catch (e) {
      throw _mapException(e);
    }
  }

  /// Checks if the proxy service is healthy.
  ///
  /// Returns `true` if the service is available.
  Future<bool> healthCheck() async {
    try {
      final callable = _functions.httpsCallable('health');
      final result = await callable.call<Map<String, dynamic>>();
      return result.data['success'] == true;
    } catch (_) {
      return false;
    }
  }

  // ============================================
  // Private Helpers
  // ============================================

  Object _encodeToolChoice(Object toolChoice) {
    if (toolChoice is ToolChoice) {
      return toolChoice.name;
    }
    if (toolChoice is SpecificToolChoice) {
      return toolChoice.toJson();
    }
    if (toolChoice is String) {
      return toolChoice;
    }
    return toolChoice;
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
