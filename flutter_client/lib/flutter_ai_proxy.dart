/// A Flutter client SDK for the Firebase AI Proxy.
///
/// This package provides a type-safe interface for calling AI APIs
/// (OpenAI, Anthropic, Google AI) through Firebase Functions.
///
/// ## Quick Start
///
/// ```dart
/// import 'package:flutter_ai_proxy/flutter_ai_proxy.dart';
///
/// // Initialize
/// final aiProxy = AIProxyClient();
///
/// // Make a request
/// final response = await aiProxy.chat(
///   messages: [
///     ChatMessage.user('Hello!'),
///   ],
/// );
///
/// print(response.content);
/// ```
///
/// ## Function Calling
///
/// ```dart
/// final response = await aiProxy.chat(
///   messages: [ChatMessage.user('What is the weather in Paris?')],
///   tools: [
///     ToolDefinition(
///       name: 'get_weather',
///       description: 'Get weather for a location',
///       parameters: {
///         'type': 'object',
///         'properties': {
///           'location': {'type': 'string'},
///         },
///       },
///     ),
///   ],
/// );
///
/// if (response.hasToolCalls) {
///   // Handle tool calls
/// }
/// ```
///
/// ## Vision Support
///
/// ```dart
/// final response = await aiProxy.chat(
///   messages: [
///     ChatMessage.userWithImages(
///       'What is in this image?',
///       [ImageContent.url('https://example.com/image.jpg')],
///     ),
///   ],
///   model: AIModel.gpt4o,
/// );
/// ```
///
/// ## Conversation Persistence
///
/// ```dart
/// // Save conversation
/// final response = await aiProxy.chat(
///   messages: [ChatMessage.user('Hello!')],
///   saveConversation: true,
/// );
///
/// // Continue conversation
/// final response2 = await aiProxy.chat(
///   messages: [ChatMessage.user('What did I just say?')],
///   conversationId: response.conversationId,
///   saveConversation: true,
/// );
///
/// // List conversations
/// final conversations = await aiProxy.listConversations();
/// ```
///
/// ## Retry with Exponential Backoff
///
/// ```dart
/// import 'package:flutter_ai_proxy/flutter_ai_proxy.dart';
///
/// final policy = RetryPolicy(
///   maxRetries: 3,
///   initialDelay: Duration(seconds: 1),
/// );
///
/// final response = await policy.execute(
///   () => aiProxy.chat(messages: [ChatMessage.user('Hello!')]),
/// );
/// ```
library flutter_ai_proxy;

export 'src/client.dart';
export 'src/streaming_client.dart';
export 'src/retry_policy.dart';
export 'src/models/models.dart';
export 'src/exceptions.dart';
export 'src/widgets/widgets.dart';
