### 1.1.3

- Replace `assets/icon.png` with the official Mistral Voxtral icon (`voxtral-tts-icon.svg`) and display it in `README.md`

### 1.1.2

- Add the official Mistral gradient icon at `assets/icon.png` for ClawHub and OpenClaw listings

### 1.1.1

- Set plugin title to `Mistral Voxtral` and add package description for ClawHub and OpenClaw listings

### 1.1.0

- Add Voxtral 3.1 and 3.0 models for TTS (`voxtral-mini-tts-3-1`, `voxtral-mini-tts-3-0`) and realtime STT (`voxtral-mini-transcribe-realtime-3-1`, `voxtral-mini-transcribe-realtime-3-0`)
- Switch default models to `voxtral-mini-tts-3-1` and `voxtral-mini-transcribe-realtime-3-1`, while keeping legacy `voxtral-mini-tts-2603` and `voxtral-mini-transcribe-realtime-2602` selectable
- Upgrade `@mistralai/mistralai` to `^4.3.0` and update OpenClaw build metadata to `2026.12.21`
- Add `isConfiguredAsync` on both providers and honor `requestedModel` in realtime STT config resolution

### 1.0.3

- Fixes compatibility with newer OpenClaw versions
  - By prebuilding `index.ts` to `dist/index.js` and including it in the ClawHub package.

### 1.0.2

- Fix compatibility with newer OpenClaw versions
  - By adding missing `activation.onStartup` field to `openclaw.plugin.json`

### 1.0.1

- Fixes compatibility with newer OpenClaw versions
  - By replacing deprecated `providerAuthEnvVars` with `setup.providers[].envVars`
- Adds a separate CHANGELOG.md file

### 1.0.0

- Initial release
- Supports Voxtral TTS and real-time STT via the Mistral API
- Supports reusing the same Mistral API key as the core plugin, or specifying separate keys for TTS and STT
- Supports voices and models (currently only one TTS and one STT model, but more may be added in the future)
- Supports directive tokens to override the voice or model on a per-message basis
- Configurable sample rate and silence duration for STT
- Integrates with the OpenClaw messages and voice call plugins
- Integrates with Twilio via voice call plugin for real-time transcription of phone calls
