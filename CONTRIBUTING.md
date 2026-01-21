# Contributing to Flutter Firebase AI Proxy

Thank you for your interest in contributing! This document provides guidelines and steps for contributing.

## Code of Conduct

Please be respectful and constructive in all interactions. We're all here to learn and build something useful.

## How to Contribute

### Reporting Bugs

1. Check if the issue already exists in [GitHub Issues](https://github.com/YOUR_USERNAME/flutter-firebase-ai-proxy/issues)
2. If not, create a new issue with:
   - Clear, descriptive title
   - Steps to reproduce
   - Expected vs actual behavior
   - Environment details (Flutter version, Firebase Functions version, etc.)

### Suggesting Features

1. Open a [GitHub Discussion](https://github.com/YOUR_USERNAME/flutter-firebase-ai-proxy/discussions) first
2. Describe the feature and its use case
3. Wait for community feedback before implementing

### Pull Requests

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/amazing-feature`
3. Make your changes
4. Write/update tests if applicable
5. Ensure code passes linting:
   ```bash
   # Functions
   cd functions && npm run lint

   # Flutter client
   cd flutter_client && flutter analyze
   ```
6. Commit with a clear message: `git commit -m 'Add amazing feature'`
7. Push to your fork: `git push origin feature/amazing-feature`
8. Open a Pull Request

### Commit Message Guidelines

Follow conventional commits:

- `feat:` New features
- `fix:` Bug fixes
- `docs:` Documentation changes
- `style:` Code style changes (formatting, etc.)
- `refactor:` Code refactoring
- `test:` Adding or updating tests
- `chore:` Maintenance tasks

Examples:
```
feat: add support for Claude 3.5 Sonnet model
fix: handle rate limit errors gracefully
docs: add streaming example to README
```

## Development Setup

### Firebase Functions

```bash
cd functions
npm install
npm run build
npm run serve  # Start local emulator
```

### Flutter Client

```bash
cd flutter_client
flutter pub get
flutter analyze
flutter test
```

### Example App

```bash
cd example_app
flutter pub get
flutter run
```

## Project Structure

```
flutter-firebase-ai-proxy/
├── functions/           # Firebase Functions (TypeScript)
│   ├── src/
│   │   ├── index.ts    # Main entry point
│   │   ├── providers/  # AI provider implementations
│   │   ├── middleware/ # Auth, rate limiting, usage tracking
│   │   └── types/      # TypeScript types
│   └── package.json
├── flutter_client/      # Flutter client SDK
│   └── lib/
└── example_app/         # Example Flutter app
```

## Testing

### Functions

```bash
cd functions
npm test
```

### Flutter

```bash
cd flutter_client
flutter test
```

## Questions?

Open a [Discussion](https://github.com/YOUR_USERNAME/flutter-firebase-ai-proxy/discussions) for any questions!
