import 'package:flutter/material.dart';

/// A customizable typing indicator widget.
///
/// Shows an animated indicator when the AI is generating a response.
///
/// ## Example
///
/// ```dart
/// TypingIndicator(
///   isTyping: true,
///   dotColor: Colors.blue,
/// )
/// ```
class TypingIndicator extends StatefulWidget {
  /// Creates a typing indicator.
  const TypingIndicator({
    super.key,
    this.isTyping = true,
    this.dotColor,
    this.dotSize = 8.0,
    this.spacing = 4.0,
    this.animationDuration = const Duration(milliseconds: 300),
  });

  /// Whether the indicator is active.
  final bool isTyping;

  /// The color of the dots.
  final Color? dotColor;

  /// The size of each dot.
  final double dotSize;

  /// The spacing between dots.
  final double spacing;

  /// The duration of the bounce animation.
  final Duration animationDuration;

  @override
  State<TypingIndicator> createState() => _TypingIndicatorState();
}

class _TypingIndicatorState extends State<TypingIndicator>
    with TickerProviderStateMixin {
  late List<AnimationController> _controllers;
  late List<Animation<double>> _animations;

  @override
  void initState() {
    super.initState();
    _initAnimations();
  }

  void _initAnimations() {
    _controllers = List.generate(
      3,
      (index) => AnimationController(
        duration: widget.animationDuration,
        vsync: this,
      ),
    );

    _animations = _controllers.map((controller) {
      return Tween<double>(begin: 0.0, end: 1.0).animate(
        CurvedAnimation(
          parent: controller,
          curve: Curves.easeInOut,
        ),
      );
    }).toList();

    if (widget.isTyping) {
      _startAnimation();
    }
  }

  void _startAnimation() async {
    for (var i = 0; i < _controllers.length; i++) {
      await Future.delayed(Duration(milliseconds: i * 150));
      if (mounted && widget.isTyping) {
        _controllers[i].repeat(reverse: true);
      }
    }
  }

  void _stopAnimation() {
    for (final controller in _controllers) {
      controller.stop();
      controller.reset();
    }
  }

  @override
  void didUpdateWidget(TypingIndicator oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isTyping != oldWidget.isTyping) {
      if (widget.isTyping) {
        _startAnimation();
      } else {
        _stopAnimation();
      }
    }
  }

  @override
  void dispose() {
    for (final controller in _controllers) {
      controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.isTyping) {
      return const SizedBox.shrink();
    }

    final color = widget.dotColor ?? Theme.of(context).colorScheme.primary;

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: List.generate(3, (index) {
        return AnimatedBuilder(
          animation: _animations[index],
          builder: (context, child) {
            return Container(
              margin: EdgeInsets.symmetric(horizontal: widget.spacing / 2),
              child: Transform.translate(
                offset: Offset(0, -4 * _animations[index].value),
                child: Container(
                  width: widget.dotSize,
                  height: widget.dotSize,
                  decoration: BoxDecoration(
                    color: color.withOpacity(0.6 + 0.4 * _animations[index].value),
                    shape: BoxShape.circle,
                  ),
                ),
              ),
            );
          },
        );
      }),
    );
  }
}

/// A simple animated builder that rebuilds on animation changes.
class AnimatedBuilder extends StatelessWidget {
  const AnimatedBuilder({
    super.key,
    required this.animation,
    required this.builder,
  });

  final Animation<double> animation;
  final Widget Function(BuildContext context, Widget? child) builder;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: animation,
      builder: builder,
    );
  }
}
