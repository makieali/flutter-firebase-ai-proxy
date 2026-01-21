/// Represents an AI model that can be used for chat completions.
enum AIModel {
  // ============================================
  // OpenAI Models
  // ============================================

  /// GPT-4 - Most capable OpenAI model
  gpt4('gpt-4', AIProvider.openai, 'GPT-4'),

  /// GPT-4 Turbo - Faster and cheaper than GPT-4
  gpt4Turbo('gpt-4-turbo', AIProvider.openai, 'GPT-4 Turbo'),

  /// GPT-4 Turbo Preview
  gpt4TurboPreview('gpt-4-turbo-preview', AIProvider.openai, 'GPT-4 Turbo Preview'),

  /// GPT-4o - Optimized version
  gpt4o('gpt-4o', AIProvider.openai, 'GPT-4o'),

  /// GPT-4o Mini - Smaller, faster version
  gpt4oMini('gpt-4o-mini', AIProvider.openai, 'GPT-4o Mini'),

  /// GPT-3.5 Turbo - Fast and cost-effective
  gpt35Turbo('gpt-3.5-turbo', AIProvider.openai, 'GPT-3.5 Turbo'),

  // ============================================
  // Anthropic Models (Claude)
  // ============================================

  /// Claude 3 Opus - Most capable Claude model
  claude3Opus('claude-3-opus-20240229', AIProvider.anthropic, 'Claude 3 Opus'),

  /// Claude 3 Sonnet - Balanced performance and speed
  claude3Sonnet('claude-3-sonnet-20240229', AIProvider.anthropic, 'Claude 3 Sonnet'),

  /// Claude 3 Haiku - Fastest Claude model
  claude3Haiku('claude-3-haiku-20240307', AIProvider.anthropic, 'Claude 3 Haiku'),

  /// Claude 3.5 Sonnet - Latest Sonnet version
  claude35Sonnet('claude-3-5-sonnet-20241022', AIProvider.anthropic, 'Claude 3.5 Sonnet'),

  // ============================================
  // Google AI Models (Gemini)
  // ============================================

  /// Gemini Pro - Google's most capable model
  geminiPro('gemini-pro', AIProvider.google, 'Gemini Pro'),

  /// Gemini Pro Vision - With image understanding
  geminiProVision('gemini-pro-vision', AIProvider.google, 'Gemini Pro Vision'),

  /// Gemini 1.5 Pro - Latest pro version
  gemini15Pro('gemini-1.5-pro', AIProvider.google, 'Gemini 1.5 Pro'),

  /// Gemini 1.5 Flash - Fast and efficient
  gemini15Flash('gemini-1.5-flash', AIProvider.google, 'Gemini 1.5 Flash');

  const AIModel(this.id, this.provider, this.displayName);

  /// The model ID used in API calls.
  final String id;

  /// The AI provider for this model.
  final AIProvider provider;

  /// Human-readable display name.
  final String displayName;

  /// Creates an AIModel from its string ID.
  static AIModel fromString(String id) {
    return AIModel.values.firstWhere(
      (model) => model.id == id,
      orElse: () => AIModel.gpt4Turbo,
    );
  }

  /// Returns all models from a specific provider.
  static List<AIModel> byProvider(AIProvider provider) {
    return AIModel.values.where((model) => model.provider == provider).toList();
  }

  /// Returns all OpenAI models.
  static List<AIModel> get openaiModels => byProvider(AIProvider.openai);

  /// Returns all Anthropic models.
  static List<AIModel> get anthropicModels => byProvider(AIProvider.anthropic);

  /// Returns all Google AI models.
  static List<AIModel> get googleModels => byProvider(AIProvider.google);
}

/// AI providers supported by the proxy.
enum AIProvider {
  /// OpenAI (GPT models)
  openai('OpenAI'),

  /// Anthropic (Claude models)
  anthropic('Anthropic'),

  /// Google AI (Gemini models)
  google('Google AI');

  const AIProvider(this.displayName);

  /// Human-readable display name.
  final String displayName;
}
