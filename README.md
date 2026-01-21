# Flutter Firebase AI Proxy

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Firebase](https://img.shields.io/badge/Firebase-Functions-orange)](https://firebase.google.com/docs/functions)
[![Flutter](https://img.shields.io/badge/Flutter-SDK-blue)](https://flutter.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue)](https://www.typescriptlang.org/)

A **production-ready** template for securely proxying AI API calls (OpenAI, Anthropic, Google AI) through Firebase Functions. Never expose your API keys in client apps again!

> 📖 **New to this?** Read the tutorial: [How to Safely Use OpenAI in Your App with Firebase Cloud Functions](https://medium.com/@makiex/how-to-safely-use-openai-in-your-app-with-firebase-cloud-functions-10a55ba95d11)

## Why Use This?

```
     Your Flutter App                    Firebase Functions                   AI Providers
    ┌─────────────────┐                ┌─────────────────────┐            ┌─────────────────┐
    │                 │   Secure Call  │                     │  API Call  │                 │
    │  Mobile/Web App │ ──────────────►│  ✓ Authentication   │ ──────────►│  OpenAI         │
    │                 │                │  ✓ Rate Limiting    │            │  Anthropic      │
    │  NO API KEYS!   │◄────────────── │  ✓ Usage Tracking   │◄────────── │  Google AI      │
    │                 │   Response     │  ✓ Cost Control     │  Response  │                 │
    └─────────────────┘                └─────────────────────┘            └─────────────────┘
```

### Key Features

| Feature | Description |
|---------|-------------|
| **Multi-Provider** | OpenAI, Anthropic (Claude), and Google AI support |
| **Function Calling** | AI can call your custom tools/functions |
| **Vision Support** | Send images for analysis with vision models |
| **Conversation History** | Automatic Firestore persistence |
| **Semantic Caching** | Reduce API costs by 30-50% with intelligent caching |
| **Pre-built UI** | Ready-to-use chat widgets for Flutter |
| **Rate Limiting** | Per-user request and token limits |
| **Cost Monitoring** | Real-time cost tracking and budget alerts |
| **Retry Logic** | Exponential backoff for reliability |

## Quick Start

### 1. Clone and Setup

```bash
# Clone the template
git clone https://github.com/YOUR_USERNAME/flutter-firebase-ai-proxy.git
cd flutter-firebase-ai-proxy

# Install Firebase Functions dependencies
cd functions
npm install

# Install Flutter client dependencies
cd ../flutter_client
flutter pub get
```

### 2. Configure Firebase

```bash
# Login to Firebase
firebase login

# Initialize your project
firebase init functions

# Set your API keys (stored securely in Firebase)
firebase functions:secrets:set OPENAI_API_KEY
firebase functions:secrets:set ANTHROPIC_API_KEY
firebase functions:secrets:set GOOGLE_AI_API_KEY
```

### 3. Deploy

```bash
cd functions
npm run deploy
```

### 4. Use in Flutter

```dart
import 'package:flutter_ai_proxy/flutter_ai_proxy.dart';

// Initialize
final aiProxy = AIProxyClient(region: 'us-central1');

// Chat completion
final response = await aiProxy.chat(
  messages: [
    ChatMessage.user('What is the capital of France?'),
  ],
  model: AIModel.gpt4Turbo,
);

print(response.content); // "The capital of France is Paris."
```

## Features

### Function Calling (Tools)

Let the AI call your custom functions:

```dart
// Define tools
final tools = [
  ToolDefinition(
    name: 'get_weather',
    description: 'Get current weather for a location',
    parameters: {
      'type': 'object',
      'properties': {
        'location': {'type': 'string', 'description': 'City name'},
      },
      'required': ['location'],
    },
  ),
];

// Chat with automatic tool execution
final response = await aiProxy.chatWithToolExecution(
  messages: [ChatMessage.user('What is the weather in Paris?')],
  tools: tools,
  toolExecutor: (call) async {
    if (call.name == 'get_weather') {
      final args = call.parsedArguments;
      return '{"temp": 22, "condition": "sunny"}';
    }
    return 'Unknown function';
  },
);

print(response.content); // "The weather in Paris is 22°C and sunny."
```

### Vision Support

Send images for analysis:

```dart
// With image URL
final response = await aiProxy.chat(
  messages: [
    ChatMessage.userWithImages(
      'What is in this image?',
      [ImageContent.url('https://example.com/image.jpg')],
    ),
  ],
  model: AIModel.gpt4o, // Vision-capable model
);

// With base64 image
final response = await aiProxy.chat(
  messages: [
    ChatMessage.userWithImages(
      'Describe this photo',
      [ImageContent.bytes(
        bytes: imageBytes,
        mimeType: 'image/jpeg',
      )],
    ),
  ],
  model: AIModel.gpt4o,
);
```

### Conversation Persistence

Save and continue conversations:

```dart
// Start a new conversation and save it
final response = await aiProxy.chat(
  messages: [ChatMessage.user('Hello! My name is Alice.')],
  saveConversation: true,
);

final conversationId = response.conversationId;

// Continue the conversation later
final response2 = await aiProxy.chat(
  messages: [ChatMessage.user('What is my name?')],
  conversationId: conversationId,
  saveConversation: true,
);

print(response2.content); // "Your name is Alice."

// List all conversations
final conversations = await aiProxy.listConversations();

// Get full conversation history
final conversation = await aiProxy.getConversation(conversationId);

// Search conversations
final results = await aiProxy.searchConversations('weather');

// Delete a conversation
await aiProxy.deleteConversation(conversationId);
```

### Pre-built Chat UI

Drop-in chat widget for your app:

```dart
// Full-featured chat widget
Scaffold(
  body: AIChatWidget(
    systemPrompt: 'You are a helpful assistant.',
    model: AIModel.gpt4Turbo,
    saveConversation: true,
    onResponseReceived: (response) {
      print('Tokens used: ${response.usage.totalTokens}');
    },
  ),
);

// Simple chat widget for quick implementation
SimpleChatWidget(
  onSendMessage: (text) async {
    final response = await aiProxy.chat(
      messages: [ChatMessage.user(text)],
    );
    return response.content ?? '';
  },
);
```

### Retry with Exponential Backoff

Automatic retry for reliability:

```dart
final policy = RetryPolicy(
  maxRetries: 3,
  initialDelay: Duration(seconds: 1),
  maxDelay: Duration(seconds: 30),
);

final response = await policy.execute(
  () => aiProxy.chat(messages: [ChatMessage.user('Hello!')]),
  onRetry: (error, attempt, delay) {
    print('Retry $attempt after $delay');
  },
);
```

### Streaming Responses

Real-time streaming for chat applications:

```dart
final streamingClient = StreamingAIProxyClient(region: 'us-central1');

// Stream response chunks
await for (final chunk in streamingClient.chatStream(
  messages: messages,
  model: AIModel.gpt4Turbo,
)) {
  stdout.write(chunk.content);
}

// With typing indicator
await streamingClient.chatWithTypingIndicator(
  messages: messages,
  onTypingStart: () => setState(() => _isTyping = true),
  onTypingEnd: () => setState(() => _isTyping = false),
  onChunk: (content) => setState(() => _response += content),
);
```

### Multi-Provider Support

```dart
// OpenAI
await aiProxy.chat(model: AIModel.gpt4);
await aiProxy.chat(model: AIModel.gpt4Turbo);
await aiProxy.chat(model: AIModel.gpt4o);
await aiProxy.chat(model: AIModel.gpt4oMini);

// Anthropic (Claude)
await aiProxy.chat(model: AIModel.claude3Opus);
await aiProxy.chat(model: AIModel.claude3Sonnet);
await aiProxy.chat(model: AIModel.claude35Sonnet);
await aiProxy.chat(model: AIModel.claude3Haiku);

// Google AI (Gemini)
await aiProxy.chat(model: AIModel.geminiPro);
await aiProxy.chat(model: AIModel.gemini15Pro);
await aiProxy.chat(model: AIModel.gemini15Flash);
```

### Usage Tracking & Cost Monitoring

```dart
// Get user's usage stats
final usage = await aiProxy.getUsage();
print('Requests today: ${usage.requestsToday}');
print('Tokens used: ${usage.tokensToday}');
print('Estimated cost: \$${usage.estimatedCostToday}');

// Get usage history
final history = await aiProxy.getUsageHistory(days: 30);
for (final day in history) {
  print('${day.date}: ${day.requests} requests, \$${day.cost}');
}
```

## Project Structure

```
flutter-firebase-ai-proxy/
├── functions/                    # Firebase Functions (TypeScript)
│   └── src/
│       ├── index.ts              # Main entry point
│       ├── config.ts             # Configuration
│       ├── providers/            # AI provider implementations
│       │   ├── openai.ts         # + function calling, vision
│       │   ├── anthropic.ts      # + function calling, vision
│       │   └── google-ai.ts
│       ├── middleware/
│       │   ├── auth.ts           # Authentication
│       │   ├── rate-limiter.ts   # Rate limiting
│       │   ├── usage-tracker.ts  # Usage tracking
│       │   ├── conversation-manager.ts  # Conversation persistence
│       │   ├── semantic-cache.ts # Semantic caching
│       │   └── validator.ts      # Input validation
│       ├── endpoints/
│       │   └── admin.ts          # Admin & cost monitoring
│       └── types/
│           ├── index.ts
│           └── tools.ts          # Tool/function types
│
├── flutter_client/               # Flutter Client SDK
│   └── lib/
│       └── src/
│           ├── client.dart       # Main client
│           ├── streaming_client.dart  # Streaming support
│           ├── retry_policy.dart # Retry logic
│           ├── models/
│           │   ├── chat_message.dart  # + image support
│           │   ├── chat_response.dart # + tool calls
│           │   ├── tool_definition.dart
│           │   └── conversation.dart
│           └── widgets/          # Pre-built UI
│               ├── ai_chat_widget.dart
│               ├── message_bubble.dart
│               └── typing_indicator.dart
│
└── example_app/                  # Example Flutter App
```

## Configuration

### Feature Flags

Edit `functions/src/config.ts`:

```typescript
export const features = {
  enableRateLimiting: true,
  enableUsageTracking: true,
  enableSemanticCache: true,       // Cache similar prompts
  enableConversationHistory: true, // Firestore persistence
  enableFunctionCalling: true,     // Tool/function support
  enableVisionSupport: true,       // Image messages
  enableInputValidation: true,     // Request validation
  enableContentModeration: false,  // Enable for production
  enableAppCheck: false,           // Enable for production
};
```

### Rate Limits

```typescript
export const rateLimits = {
  requestsPerMinute: 20,
  requestsPerHour: 200,
  requestsPerDay: 1000,
  tokensPerDay: 100000,
};
```

### Semantic Cache

```typescript
export const cacheConfig = {
  enabled: true,
  ttlHours: 24,            // Cache TTL
  similarityThreshold: 0.9, // Match threshold (0-1)
  maxEntries: 10000,
};
```

### Pricing Configuration

```typescript
export const pricing = {
  'gpt-4': { input: 0.03, output: 0.06 },
  'gpt-4-turbo': { input: 0.01, output: 0.03 },
  'gpt-4o': { input: 0.005, output: 0.015 },
  'gpt-4o-mini': { input: 0.00015, output: 0.0006 },
  'claude-3-opus-20240229': { input: 0.015, output: 0.075 },
  'claude-3-5-sonnet-20241022': { input: 0.003, output: 0.015 },
  // ... more models
};
```

## Security Best Practices

1. **Never commit API keys** - Use Firebase Secrets
2. **Enable App Check** - Prevent unauthorized access
3. **Enable rate limiting** - Protect against abuse
4. **Use authentication** - Require users to sign in
5. **Validate input** - Enable input validation middleware
6. **Set budget alerts** - Monitor spending

### Enabling App Check

```dart
// In your Flutter app
await FirebaseAppCheck.instance.activate(
  androidProvider: AndroidProvider.playIntegrity,
  appleProvider: AppleProvider.deviceCheck,
);
```

```typescript
// In config.ts
export const features = {
  enableAppCheck: true, // Enable in production
};
```

## Admin API (Cost Monitoring)

For admin users only:

```typescript
// Get cost report (admin endpoint)
const report = await adminClient.getCostReport({
  startDate: '2024-01-01',
  endDate: '2024-01-31',
});

// report.summary: { totalRequests, totalTokens, totalCost }
// report.byModel: Cost breakdown by model
// report.byUser: Cost breakdown by user
// report.byDay: Daily cost breakdown

// Set budget alert
await client.setBudgetAlert({
  threshold: 100.0, // $100
  period: 'monthly',
  notificationEmail: 'admin@example.com',
});

// Cache management
await adminClient.getCacheStats();
await adminClient.invalidateCache();
await adminClient.cleanupCache();
```

## Deployment

### Deploy to Firebase

```bash
cd functions
npm run build
firebase deploy --only functions
```

### Deploy with CI/CD (GitHub Actions)

The template includes `.github/workflows/deploy.yml` for automatic deployment.

## Contributing

Contributions are welcome! Please read our [Contributing Guide](CONTRIBUTING.md) first.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Support

- **Issues**: [GitHub Issues](https://github.com/YOUR_USERNAME/flutter-firebase-ai-proxy/issues)
- **Discussions**: [GitHub Discussions](https://github.com/YOUR_USERNAME/flutter-firebase-ai-proxy/discussions)

---

**Star this repo** if you find it useful! It helps others discover this template.
