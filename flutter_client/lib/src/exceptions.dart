/// Base exception for AI Proxy errors.
class AIProxyException implements Exception {
  /// Creates an AI Proxy exception.
  const AIProxyException(this.message, {this.code, this.details});

  /// The error message.
  final String message;

  /// The error code.
  final String? code;

  /// Additional error details.
  final Map<String, dynamic>? details;

  @override
  String toString() => 'AIProxyException: $message (code: $code)';
}

/// Exception thrown when authentication fails.
class AuthenticationException extends AIProxyException {
  /// Creates an authentication exception.
  const AuthenticationException([String message = 'Authentication required'])
      : super(message, code: 'UNAUTHENTICATED');
}

/// Exception thrown when rate limits are exceeded.
class RateLimitException extends AIProxyException {
  /// Creates a rate limit exception.
  const RateLimitException({
    required this.resetsAt,
    String message = 'Rate limit exceeded',
  }) : super(message, code: 'RATE_LIMIT_EXCEEDED');

  /// When the rate limit resets.
  final DateTime resetsAt;

  /// Time until the rate limit resets.
  Duration get timeUntilReset => resetsAt.difference(DateTime.now());

  @override
  String toString() =>
      'RateLimitException: $message (resets at: $resetsAt)';
}

/// Exception thrown when the request is invalid.
class ValidationException extends AIProxyException {
  /// Creates a validation exception.
  const ValidationException(super.message, {super.details})
      : super(code: 'INVALID_ARGUMENT');
}

/// Exception thrown when an AI provider returns an error.
class ProviderException extends AIProxyException {
  /// Creates a provider exception.
  const ProviderException(super.message, {this.provider, super.details})
      : super(code: 'PROVIDER_ERROR');

  /// The AI provider that returned the error.
  final String? provider;

  @override
  String toString() =>
      'ProviderException: $message (provider: $provider)';
}

/// Exception thrown when the network request fails.
class NetworkException extends AIProxyException {
  /// Creates a network exception.
  const NetworkException([String message = 'Network error'])
      : super(message, code: 'NETWORK_ERROR');
}
