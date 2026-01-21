import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_ai_proxy/flutter_ai_proxy.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp();
  runApp(const MyApp());
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'AI Proxy Demo',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.deepPurple),
        useMaterial3: true,
      ),
      home: const ChatScreen(),
    );
  }
}

class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key});

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _client = AIProxyClient();
  final _controller = TextEditingController();
  final _messages = <ChatMessage>[];
  final _scrollController = ScrollController();

  bool _isLoading = false;
  String? _error;
  AIModel _selectedModel = AIModel.gpt4Turbo;

  @override
  void initState() {
    super.initState();
    _signInAnonymously();
  }

  Future<void> _signInAnonymously() async {
    try {
      await FirebaseAuth.instance.signInAnonymously();
    } catch (e) {
      setState(() => _error = 'Failed to sign in: $e');
    }
  }

  Future<void> _sendMessage() async {
    final text = _controller.text.trim();
    if (text.isEmpty || _isLoading) return;

    _controller.clear();

    setState(() {
      _messages.add(ChatMessage.user(text));
      _isLoading = true;
      _error = null;
    });

    _scrollToBottom();

    try {
      final response = await _client.chat(
        messages: [
          ChatMessage.system(
            'You are a helpful AI assistant. Be concise and friendly.',
          ),
          ..._messages,
        ],
        model: _selectedModel,
        temperature: 0.7,
      );

      setState(() {
        _messages.add(ChatMessage.assistant(response.content));
        _isLoading = false;
      });

      _scrollToBottom();
    } on RateLimitException catch (e) {
      setState(() {
        _error = 'Rate limit exceeded. Try again in ${e.timeUntilReset.inSeconds}s';
        _isLoading = false;
      });
    } on AuthenticationException catch (e) {
      setState(() {
        _error = 'Authentication error: ${e.message}';
        _isLoading = false;
      });
    } catch (e) {
      setState(() {
        _error = 'Error: $e';
        _isLoading = false;
      });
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

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('AI Chat Demo'),
        actions: [
          PopupMenuButton<AIModel>(
            icon: const Icon(Icons.smart_toy),
            tooltip: 'Select Model',
            onSelected: (model) => setState(() => _selectedModel = model),
            itemBuilder: (context) => [
              const PopupMenuItem(
                enabled: false,
                child: Text(
                  'OpenAI',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
              ),
              ...AIModel.openaiModels.map(
                (model) => PopupMenuItem(
                  value: model,
                  child: Row(
                    children: [
                      if (model == _selectedModel)
                        const Icon(Icons.check, size: 18),
                      if (model != _selectedModel) const SizedBox(width: 18),
                      const SizedBox(width: 8),
                      Text(model.displayName),
                    ],
                  ),
                ),
              ),
              const PopupMenuDivider(),
              const PopupMenuItem(
                enabled: false,
                child: Text(
                  'Anthropic',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
              ),
              ...AIModel.anthropicModels.map(
                (model) => PopupMenuItem(
                  value: model,
                  child: Row(
                    children: [
                      if (model == _selectedModel)
                        const Icon(Icons.check, size: 18),
                      if (model != _selectedModel) const SizedBox(width: 18),
                      const SizedBox(width: 8),
                      Text(model.displayName),
                    ],
                  ),
                ),
              ),
              const PopupMenuDivider(),
              const PopupMenuItem(
                enabled: false,
                child: Text(
                  'Google AI',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
              ),
              ...AIModel.googleModels.map(
                (model) => PopupMenuItem(
                  value: model,
                  child: Row(
                    children: [
                      if (model == _selectedModel)
                        const Icon(Icons.check, size: 18),
                      if (model != _selectedModel) const SizedBox(width: 18),
                      const SizedBox(width: 8),
                      Text(model.displayName),
                    ],
                  ),
                ),
              ),
            ],
          ),
          IconButton(
            icon: const Icon(Icons.analytics),
            tooltip: 'Usage Stats',
            onPressed: _showUsageStats,
          ),
        ],
      ),
      body: Column(
        children: [
          // Model indicator
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            child: Row(
              children: [
                const Icon(Icons.smart_toy, size: 16),
                const SizedBox(width: 8),
                Text(
                  'Model: ${_selectedModel.displayName}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
            ),
          ),

          // Error banner
          if (_error != null)
            MaterialBanner(
              content: Text(_error!),
              backgroundColor: Theme.of(context).colorScheme.errorContainer,
              actions: [
                TextButton(
                  onPressed: () => setState(() => _error = null),
                  child: const Text('Dismiss'),
                ),
              ],
            ),

          // Messages
          Expanded(
            child: _messages.isEmpty
                ? Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.chat_bubble_outline,
                          size: 64,
                          color: Theme.of(context).colorScheme.outline,
                        ),
                        const SizedBox(height: 16),
                        Text(
                          'Start a conversation',
                          style: Theme.of(context).textTheme.titleMedium?.copyWith(
                                color: Theme.of(context).colorScheme.outline,
                              ),
                        ),
                      ],
                    ),
                  )
                : ListView.builder(
                    controller: _scrollController,
                    padding: const EdgeInsets.all(16),
                    itemCount: _messages.length + (_isLoading ? 1 : 0),
                    itemBuilder: (context, index) {
                      if (index == _messages.length) {
                        return const _LoadingBubble();
                      }
                      return _MessageBubble(message: _messages[index]);
                    },
                  ),
          ),

          // Input
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surface,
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
                      controller: _controller,
                      decoration: InputDecoration(
                        hintText: 'Type a message...',
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(24),
                        ),
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 12,
                        ),
                      ),
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _sendMessage(),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _isLoading ? null : _sendMessage,
                    icon: _isLoading
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.send),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _showUsageStats() async {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Loading...'),
        content: const SizedBox(
          height: 100,
          child: Center(child: CircularProgressIndicator()),
        ),
      ),
    );

    try {
      final stats = await _client.getUsage();
      if (!mounted) return;

      Navigator.of(context).pop();

      showDialog(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Usage Statistics'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _StatRow('Requests today', stats.requestsToday.toString()),
              _StatRow('Tokens today', stats.tokensToday.toString()),
              _StatRow(
                'Cost today',
                '\$${stats.estimatedCostToday.toStringAsFixed(4)}',
              ),
              const Divider(),
              _StatRow('Total requests', stats.totalRequests.toString()),
              _StatRow('Total tokens', stats.totalTokens.toString()),
              _StatRow(
                'Total cost',
                '\$${stats.estimatedCostTotal.toStringAsFixed(4)}',
              ),
              const Divider(),
              _StatRow(
                'Requests remaining',
                stats.rateLimits.requestsRemaining.toString(),
              ),
              _StatRow(
                'Tokens remaining',
                stats.rateLimits.tokensRemaining.toString(),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Close'),
            ),
          ],
        ),
      );
    } catch (e) {
      if (!mounted) return;
      Navigator.of(context).pop();

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to load stats: $e')),
      );
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    _scrollController.dispose();
    super.dispose();
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({required this.message});

  final ChatMessage message;

  @override
  Widget build(BuildContext context) {
    final isUser = message.role == MessageRole.user;
    final colorScheme = Theme.of(context).colorScheme;

    return Align(
      alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        constraints: BoxConstraints(
          maxWidth: MediaQuery.of(context).size.width * 0.75,
        ),
        decoration: BoxDecoration(
          color: isUser ? colorScheme.primary : colorScheme.surfaceContainerHighest,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Text(
          message.content,
          style: TextStyle(
            color: isUser ? colorScheme.onPrimary : colorScheme.onSurface,
          ),
        ),
      ),
    );
  }
}

class _LoadingBubble extends StatelessWidget {
  const _LoadingBubble();

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.surfaceContainerHighest,
          borderRadius: BorderRadius.circular(16),
        ),
        child: const Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(
              width: 16,
              height: 16,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
            SizedBox(width: 8),
            Text('Thinking...'),
          ],
        ),
      ),
    );
  }
}

class _StatRow extends StatelessWidget {
  const _StatRow(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label),
          Text(
            value,
            style: const TextStyle(fontWeight: FontWeight.bold),
          ),
        ],
      ),
    );
  }
}
