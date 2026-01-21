/// Usage statistics for the current user.
class UsageStats {
  /// Creates usage statistics.
  const UsageStats({
    required this.requestsToday,
    required this.requestsThisMinute,
    required this.tokensToday,
    required this.totalRequests,
    required this.totalTokens,
    required this.estimatedCostToday,
    required this.estimatedCostTotal,
    required this.rateLimits,
  });

  /// Creates UsageStats from a JSON map.
  factory UsageStats.fromJson(Map<String, dynamic> json) {
    return UsageStats(
      requestsToday: json['requestsToday'] as int,
      requestsThisMinute: json['requestsThisMinute'] as int,
      tokensToday: json['tokensToday'] as int,
      totalRequests: json['totalRequests'] as int,
      totalTokens: json['totalTokens'] as int,
      estimatedCostToday: (json['estimatedCostToday'] as num).toDouble(),
      estimatedCostTotal: (json['estimatedCostTotal'] as num).toDouble(),
      rateLimits: RateLimitStatus.fromJson(
        json['rateLimits'] as Map<String, dynamic>,
      ),
    );
  }

  /// Number of requests made today.
  final int requestsToday;

  /// Number of requests made in the last minute.
  final int requestsThisMinute;

  /// Number of tokens used today.
  final int tokensToday;

  /// Total number of requests ever made.
  final int totalRequests;

  /// Total number of tokens ever used.
  final int totalTokens;

  /// Estimated cost in USD for today.
  final double estimatedCostToday;

  /// Estimated total cost in USD.
  final double estimatedCostTotal;

  /// Current rate limit status.
  final RateLimitStatus rateLimits;

  /// Converts to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'requestsToday': requestsToday,
      'requestsThisMinute': requestsThisMinute,
      'tokensToday': tokensToday,
      'totalRequests': totalRequests,
      'totalTokens': totalTokens,
      'estimatedCostToday': estimatedCostToday,
      'estimatedCostTotal': estimatedCostTotal,
      'rateLimits': rateLimits.toJson(),
    };
  }

  @override
  String toString() =>
      'UsageStats(requestsToday: $requestsToday, tokensToday: $tokensToday)';
}

/// Rate limit status for the current user.
class RateLimitStatus {
  /// Creates rate limit status.
  const RateLimitStatus({
    required this.requestsRemaining,
    required this.tokensRemaining,
    required this.resetsAt,
  });

  /// Creates RateLimitStatus from a JSON map.
  factory RateLimitStatus.fromJson(Map<String, dynamic> json) {
    return RateLimitStatus(
      requestsRemaining: json['requestsRemaining'] as int,
      tokensRemaining: json['tokensRemaining'] as int,
      resetsAt: DateTime.parse(json['resetsAt'] as String),
    );
  }

  /// Number of requests remaining today.
  final int requestsRemaining;

  /// Number of tokens remaining today.
  final int tokensRemaining;

  /// When the limits reset.
  final DateTime resetsAt;

  /// Whether the user has exceeded their rate limits.
  bool get isLimited => requestsRemaining <= 0 || tokensRemaining <= 0;

  /// Converts to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'requestsRemaining': requestsRemaining,
      'tokensRemaining': tokensRemaining,
      'resetsAt': resetsAt.toIso8601String(),
    };
  }

  @override
  String toString() =>
      'RateLimitStatus(requests: $requestsRemaining, tokens: $tokensRemaining)';
}

/// Usage history entry for a single day.
class UsageHistoryEntry {
  /// Creates a usage history entry.
  const UsageHistoryEntry({
    required this.date,
    required this.requests,
    required this.tokens,
    required this.cost,
  });

  /// Creates from a JSON map.
  factory UsageHistoryEntry.fromJson(Map<String, dynamic> json) {
    return UsageHistoryEntry(
      date: DateTime.parse(json['date'] as String),
      requests: json['requests'] as int,
      tokens: json['tokens'] as int,
      cost: (json['cost'] as num).toDouble(),
    );
  }

  /// The date of this entry.
  final DateTime date;

  /// Number of requests on this day.
  final int requests;

  /// Number of tokens used on this day.
  final int tokens;

  /// Estimated cost in USD for this day.
  final double cost;

  /// Converts to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'date': date.toIso8601String().split('T')[0],
      'requests': requests,
      'tokens': tokens,
      'cost': cost,
    };
  }
}
