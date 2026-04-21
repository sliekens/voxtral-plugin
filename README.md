# @sliekens/voxtral

OpenClaw plugin that adds Voxtral text-to-speech and real-time speech-to-text
via the [Mistral API](https://mistral.ai).

| Capability | Provider ID | Default model |
|---|---|---|
| Speech (TTS) | `voxtral` | `voxtral-mini-tts-2603` |
| Realtime transcription (STT) | `voxtral` | `voxtral-mini-transcribe-realtime-2602` |

## Installation

```bash
openclaw plugins install @sliekens/voxtral
```

## API key

The plugin uses your Mistral API key. There are three ways to provide it,
in order of priority:

### 1. Already have the Mistral core plugin configured?

Nothing to do. The Voxtral plugin will automatically pick up the Mistral
credentials you already have configured.

### 2. Environment variable

```bash
export MISTRAL_API_KEY=your-key-here
```

### 3. Explicit per-provider key in `openclaw.json`

```json
{
  "messages": {
    "tts": {
      "providers": {
        "voxtral": {
          "apiKey": "your-key-here"
        }
      }
    }
  },
  "realtimeTranscription": {
    "providers": {
      "voxtral": {
        "apiKey": "your-key-here"
      }
    }
  }
}
```

## Configuration

### Enable Voxtral TTS

```json
{
  "messages": {
    "tts": {
      "provider": "voxtral"
    }
  }
}
```

Set a default voice:

```json
{
  "messages": {
    "tts": {
      "provider": "voxtral",
      "providers": {
        "voxtral": {
          "voice": "your-voice-id"
        }
      }
    }
  }
}
```

### Enable Voxtral STT

```json
{
  "realtimeTranscription": {
    "provider": "voxtral"
  }
}
```

Specify a language hint for better accuracy:

```json
{
  "realtimeTranscription": {
    "provider": "voxtral",
    "providers": {
      "voxtral": {
        "language": "en"
      }
    }
  }
}
```

### Full example

```json
{
  "messages": {
    "tts": {
      "provider": "voxtral",
      "providers": {
        "voxtral": {
          "apiKey": "your-key-here",
          "voice": "your-voice-id",
          "model": "voxtral-mini-tts-2603"
        }
      }
    }
  },
  "realtimeTranscription": {
    "provider": "voxtral",
    "providers": {
      "voxtral": {
        "apiKey": "your-key-here",
        "model": "voxtral-mini-stt-2603",
        "language": "en"
      }
    }
  }
}
```

## Directive tokens

Override the voice or model for a specific message using inline directive
tokens:

```
[voxtral_voice: your-voice-id] Hello, this uses a specific voice.
[voxtral_model: voxtral-mini-tts-2603] Hello, this uses a specific model.
```

## Advanced options

| Option | Where | Default | Description |
|---|---|---|---|
| `apiKey` | TTS + STT provider config | — | Mistral API key |
| `baseUrl` | TTS + STT provider config | `https://api.mistral.ai/v1` | Custom API endpoint |
| `model` | TTS + STT provider config | see above | Override the default model |
| `voice` | TTS provider config | — | Default voice ID |
| `language` | STT provider config | — | BCP-47 language code hint (e.g. `en`, `fr`) |

You can also set the base URL via environment variable:

```bash
export MISTRAL_TTS_BASE_URL=https://your-endpoint/v1
export MISTRAL_STT_BASE_URL=https://your-endpoint/v1
```
