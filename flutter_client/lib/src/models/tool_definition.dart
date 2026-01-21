/// Represents a function/tool that can be called by the AI.
class ToolDefinition {
  /// Creates a new tool definition.
  const ToolDefinition({
    required this.name,
    this.description,
    this.parameters,
  });

  /// Creates a ToolDefinition from a JSON map.
  factory ToolDefinition.fromJson(Map<String, dynamic> json) {
    final function = json['function'] as Map<String, dynamic>;
    return ToolDefinition(
      name: function['name'] as String,
      description: function['description'] as String?,
      parameters: function['parameters'] as Map<String, dynamic>?,
    );
  }

  /// The name of the function.
  final String name;

  /// A description of what the function does.
  final String? description;

  /// JSON Schema describing the function's parameters.
  final Map<String, dynamic>? parameters;

  /// Converts this definition to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'type': 'function',
      'function': {
        'name': name,
        if (description != null) 'description': description,
        if (parameters != null) 'parameters': parameters,
      },
    };
  }

  @override
  String toString() =>
      'ToolDefinition(name: $name, description: $description)';
}

/// Represents a tool call made by the AI.
class ToolCall {
  /// Creates a new tool call.
  const ToolCall({
    required this.id,
    required this.name,
    required this.arguments,
  });

  /// Creates a ToolCall from a JSON map.
  factory ToolCall.fromJson(Map<String, dynamic> json) {
    final function = json['function'] as Map<String, dynamic>;
    return ToolCall(
      id: json['id'] as String,
      name: function['name'] as String,
      arguments: function['arguments'] as String,
    );
  }

  /// The unique ID of the tool call.
  final String id;

  /// The name of the function to call.
  final String name;

  /// The arguments to pass to the function (as a JSON string).
  final String arguments;

  /// Parses the arguments as a JSON map.
  Map<String, dynamic> get parsedArguments {
    try {
      // ignore: avoid_dynamic_calls
      return Map<String, dynamic>.from(
        (arguments.isEmpty ? {} : _parseJson(arguments)) as Map,
      );
    } catch (_) {
      return {};
    }
  }

  /// Converts this tool call to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'type': 'function',
      'function': {
        'name': name,
        'arguments': arguments,
      },
    };
  }

  @override
  String toString() => 'ToolCall(id: $id, name: $name)';
}

/// Represents a tool result to send back to the AI.
class ToolResult {
  /// Creates a new tool result.
  const ToolResult({
    required this.toolCallId,
    required this.output,
  });

  /// The ID of the tool call this is a response to.
  final String toolCallId;

  /// The output of the tool call.
  final String output;

  /// Creates a ToolResult from a JSON map.
  factory ToolResult.fromJson(Map<String, dynamic> json) {
    return ToolResult(
      toolCallId: json['toolCallId'] as String,
      output: json['output'] as String,
    );
  }

  /// Converts this tool result to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'toolCallId': toolCallId,
      'output': output,
    };
  }

  @override
  String toString() => 'ToolResult(toolCallId: $toolCallId)';
}

/// How the AI should choose which tool to use.
enum ToolChoice {
  /// Let the AI decide whether to use tools.
  auto,

  /// Don't use any tools.
  none,

  /// Force the AI to use a tool.
  required,
}

/// Specifies a specific tool the AI must use.
class SpecificToolChoice {
  /// Creates a specific tool choice.
  const SpecificToolChoice(this.functionName);

  /// The name of the function to call.
  final String functionName;

  /// Converts this to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'type': 'function',
      'function': {'name': functionName},
    };
  }
}

// Simple JSON parser for tool arguments
dynamic _parseJson(String json) {
  // This is a simple implementation - in production, use dart:convert
  // ignore: depend_on_referenced_packages
  return json.isNotEmpty
      ? Uri.decodeComponent(json).replaceAll(r'\"', '"')
      : {};
}
