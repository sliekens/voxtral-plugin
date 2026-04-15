# Voxtral Plugin Implementation Plan

## Overview
This document outlines the complete plan for implementing the Voxtral OpenClaw plugin with TTS and STT capabilities using the Mistral TypeScript SDK and pnpm package manager.

## Current Status
- ✅ Repository structure planned
- ✅ Package configuration designed
- ✅ Provider implementations outlined
- ✅ Testing strategy defined
- ⏳ Ready for implementation

## Repository Structure

```
voxtral-plugin/
├── openclaw.plugin.json          # Plugin manifest
├── index.ts                      # Plugin entry point
├── package.json                 # pnpm configuration
├── pnpm-lock.yaml               # pnpm lock file
├── tsconfig.json                 # TypeScript config
├── src/
│   ├── speech-provider.ts        # TTS implementation
│   ├── transcription-provider.ts # STT implementation
│   └── utils/                    # Helper utilities
└── test/                        # Test files
```

## Implementation Phases

### Phase 1: Project Setup (Current)
- [ ] Initialize pnpm workspace
- [ ] Install dependencies (@mistralai/mistralai, typescript, vitest)
- [ ] Set up TypeScript configuration
- [ ] Create basic file structure

### Phase 2: Core Implementation
- [ ] Implement TTS provider using Mistral SDK
- [ ] Implement STT provider using Mistral SDK
- [ ] Add error handling and validation
- [ ] Implement configuration management

### Phase 3: Testing
- [ ] Create TTS test suite
- [ ] Create STT test suite
- [ ] Implement mock API testing
- [ ] Add integration tests

### Phase 4: Validation
- [ ] Test OpenClaw plugin integration
- [ ] Validate configuration handling
- [ ] Verify error scenarios
- [ ] Performance testing

## Technical Details

### Package Configuration (package.json)
```json
{
  "name": "@voxtral/openclaw-voxtral-plugin",
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "build": "pnpm tsc",
    "test": "pnpm vitest",
    "lint": "pnpm eslint ."
  },
  "dependencies": {
    "openclaw/plugin-sdk": "^2026.3.24-beta.2",
    "@mistralai/mistralai": "^0.0.11"
  },
  "devDependencies": {
    "typescript": "^5.0.0",
    "vitest": "^0.34.0"
  }
}
```

### Plugin Manifest (openclaw.plugin.json)
```json
{
  "id": "voxtral",
  "name": "Voxtral Speech",
  "description": "Voxtral TTS and STT integration",
  "contracts": {
    "speechProviders": ["voxtral"],
    "realtimeTranscriptionProviders": ["voxtral"]
  },
  "providerAuthEnvVars": {
    "voxtral": ["VOXTRAL_API_KEY"]
  }
}
```

### TTS Provider Implementation
```typescript
import { MistralClient } from "@mistralai/mistralai";
import type { SpeechProviderPlugin } from "openclaw/plugin-sdk";

export function buildVoxtralSpeechProvider(): SpeechProviderPlugin {
  return {
    id: "voxtral",
    label: "Voxtral TTS",
    isConfigured: (ctx) => !!ctx.config.apiKey,
    
    synthesize: async (req) => {
      const client = new MistralClient({
        apiKey: req.config.apiKey,
        endpoint: "https://api.mistral.ai/v1"
      });
      
      const response = await client.tts({
        model: "voxtral-tts",
        input: req.text,
        voice: req.voice || "default"
      });
      
      return {
        audioData: response.data,
        mimeType: "audio/wav",
        sampleRate: 24000
      };
    }
  };
}
```

### STT Provider Implementation
```typescript
import { MistralClient } from "@mistralai/mistralai";
import type { RealtimeTranscriptionProviderPlugin } from "openclaw/plugin-sdk";

export function buildVoxtralTranscriptionProvider(): RealtimeTranscriptionProviderPlugin {
  return {
    id: "voxtral",
    label: "Voxtral STT",
    isConfigured: (ctx) => !!ctx.config.apiKey,
    
    createSession: (req) => {
      const client = new MistralClient({
        apiKey: req.config.apiKey
      });
      
      return {
        connect: async () => { /* WebSocket setup */ },
        send: (audioData) => { /* Send audio */ },
        close: () => { /* Cleanup */ },
        isConnected: () => true,
        onTranscript: (callback) => { /* Handle transcripts */ },
        onError: (callback) => { /* Handle errors */ }
      };
    }
  };
}
```

## Implementation Notes

### Mistral SDK Integration
- Use official @mistralai/mistralai package
- Follow Mistral API documentation for TTS/STT endpoints
- Implement proper error handling for API responses
- Handle authentication and rate limiting

### Error Handling Strategy
```typescript
try {
  const response = await client.tts({ /* params */ });
  // Process response
} catch (error) {
  if (error instanceof MistralClientError) {
    // Handle specific Mistral errors
  }
  throw new Error(`Voxtral operation failed: ${error.message}`);
}
```

### Testing Approach
```typescript
// test/tts.test.ts
import { describe, it, expect } from "vitest";
import { buildVoxtralSpeechProvider } from "../src/speech-provider";

describe("Voxtral TTS", () => {
  it("should synthesize speech", async () => {
    const provider = buildVoxtralSpeechProvider();
    // Test implementation
  });
});
```

## Next Steps

1. **Initialize project**: Run `pnpm init` and install dependencies
2. **Implement providers**: Complete TTS and STT implementations
3. **Add tests**: Create comprehensive test suites
4. **Validate**: Test integration with OpenClaw
5. **Document**: Add usage documentation

## Questions

1. Should we prioritize TTS or STT implementation first?
2. Are there specific voice models we should support?
3. What error handling requirements are there?
4. Should we implement any additional features beyond basic TTS/STT?

## Ready for Implementation

The plan is complete and ready for execution. All technical decisions have been made and the implementation approach is clearly defined.