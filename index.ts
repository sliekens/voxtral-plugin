import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import type { OpenClawPluginApi } from "openclaw/plugin-sdk/plugin-entry";
import { buildMistralSpeechProvider } from "./src/speech-provider.js";
import { buildMistralTranscriptionProvider } from "./src/transcription-provider.js";

export default definePluginEntry({
  id: "voxtral",
  name: "Mistral Voxtral",
  description: "Text-to-speech and realtime speech-to-text for OpenClaw using Mistral Voxtral.",
  register(api: OpenClawPluginApi) {
    api.registerSpeechProvider(buildMistralSpeechProvider(api));
    api.registerRealtimeTranscriptionProvider(
      buildMistralTranscriptionProvider(api),
    );
  },
});
