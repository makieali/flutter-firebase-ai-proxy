import 'dart:async';
import 'dart:math';

import 'exceptions.dart';

/// Configuration for retry behavior with exponential backoff.
class RetryPolicy {
  /// Creates a retry policy with the given configuration.
  const RetryPolicy({
    this.maxRetries = 3,
    this.initialDelay = const Duration(milliseconds: 1000),
    this.maxDelay = const Duration(seconds: 30),
    this.multiplier = 2.0,
    this.jitterFactor = 0.1,
    this.retryableExceptions = const [
      NetworkException,
      RateLimitException,
    ],
  });

  /// Default retry policy with sensible defaults.
  static const RetryPolicy defaultPolicy = RetryPolicy();

  /// No retry policy - fails immediately on error.
  static const RetryPolicy noRetry = RetryPolicy(maxRetries: 0);

  /// Aggressive retry policy for critical operations.
  static const RetryPolicy aggressive = RetryPolicy(
    maxRetries: 5,
    initialDelay: Duration(milliseconds: 500),
    maxDelay: Duration(minutes: 1),
  );

  /// Maximum number of retry attempts.
  final int maxRetries;

  /// Initial delay before the first retry.
  final Duration initialDelay;

  /// Maximum delay between retries.
  final Duration maxDelay;

  /// Multiplier applied to delay after each retry.
  final double multiplier;

  /// Random jitter factor (0.0 to 1.0) to add variation to delays.
  final double jitterFactor;

  /// Exception types that should trigger a retry.
  final List<Type> retryableExceptions;

  /// Calculates the delay for a given retry attempt.
  Duration getDelay(int attempt) {
    // Calculate exponential backoff
    final exponentialDelay = initialDelay.inMilliseconds *
        pow(multiplier, attempt).toInt();

    // Cap at maximum delay
    final cappedDelay = min(exponentialDelay, maxDelay.inMilliseconds);

    // Add jitter
    final random = Random();
    final jitter = (random.nextDouble() - 0.5) * 2 * jitterFactor;
    final jitteredDelay = cappedDelay * (1 + jitter);

    return Duration(milliseconds: jitteredDelay.toInt());
  }

  /// Determines if an exception should trigger a retry.
  bool shouldRetry(Object exception, int attempt) {
    if (attempt >= maxRetries) {
      return false;
    }

    // Special handling for RateLimitException
    if (exception is RateLimitException) {
      // Don't retry if we're too far from the reset time
      if (exception.timeUntilReset > maxDelay) {
        return false;
      }
      return true;
    }

    // Check if the exception type is retryable
    return retryableExceptions.any(
      (type) => exception.runtimeType == type,
    );
  }

  /// Executes a function with retry logic.
  ///
  /// [operation] - The async operation to execute
  /// [onRetry] - Optional callback called before each retry
  Future<T> execute<T>(
    Future<T> Function() operation, {
    void Function(Object error, int attempt, Duration delay)? onRetry,
  }) async {
    var attempt = 0;

    while (true) {
      try {
        return await operation();
      } catch (e) {
        if (!shouldRetry(e, attempt)) {
          rethrow;
        }

        final delay = _getRetryDelay(e, attempt);
        onRetry?.call(e, attempt, delay);

        await Future<void>.delayed(delay);
        attempt++;
      }
    }
  }

  Duration _getRetryDelay(Object exception, int attempt) {
    // For rate limit exceptions, use the reset time if available
    if (exception is RateLimitException) {
      final resetDelay = exception.timeUntilReset;
      if (resetDelay.inMilliseconds > 0 && resetDelay <= maxDelay) {
        return resetDelay;
      }
    }

    return getDelay(attempt);
  }

  /// Creates a copy of this policy with the given fields replaced.
  RetryPolicy copyWith({
    int? maxRetries,
    Duration? initialDelay,
    Duration? maxDelay,
    double? multiplier,
    double? jitterFactor,
    List<Type>? retryableExceptions,
  }) {
    return RetryPolicy(
      maxRetries: maxRetries ?? this.maxRetries,
      initialDelay: initialDelay ?? this.initialDelay,
      maxDelay: maxDelay ?? this.maxDelay,
      multiplier: multiplier ?? this.multiplier,
      jitterFactor: jitterFactor ?? this.jitterFactor,
      retryableExceptions: retryableExceptions ?? this.retryableExceptions,
    );
  }

  @override
  String toString() =>
      'RetryPolicy(maxRetries: $maxRetries, initialDelay: $initialDelay, maxDelay: $maxDelay)';
}

/// Extension to add retry capability to AIProxyClient operations.
extension RetryExtension<T> on Future<T> Function() {
  /// Executes this operation with retry logic.
  Future<T> withRetry({
    RetryPolicy policy = const RetryPolicy(),
    void Function(Object error, int attempt, Duration delay)? onRetry,
  }) {
    return policy.execute(this, onRetry: onRetry);
  }
}

/// A wrapper that adds retry logic to any async operation.
class RetryExecutor {
  /// Creates a retry executor with the given policy.
  const RetryExecutor({
    this.policy = const RetryPolicy(),
    this.onRetry,
  });

  /// The retry policy to use.
  final RetryPolicy policy;

  /// Callback called before each retry attempt.
  final void Function(Object error, int attempt, Duration delay)? onRetry;

  /// Executes an operation with retry logic.
  Future<T> execute<T>(Future<T> Function() operation) {
    return policy.execute(operation, onRetry: onRetry);
  }

  /// Creates a wrapped function that automatically retries.
  Future<T> Function() wrap<T>(Future<T> Function() operation) {
    return () => execute(operation);
  }
}
