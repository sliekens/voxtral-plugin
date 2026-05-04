import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import type { OpenClawPluginApi } from "openclaw/plugin-sdk/plugin-entry";
import { buildMistralSpeechProvider } from "./src/speech-provider.js";
import { buildMistralTranscriptionProvider } from "./src/transcription-provider.js";

export default definePluginEntry({
  id: "voxtral",
  name: "Voxtral Speech",
  description: "Voxtral TTS and STT integration plugin",
  register(api: OpenClawPluginApi) {
    api.registerSpeechProvider(buildMistralSpeechProvider(api));
    api.registerRealtimeTranscriptionProvider(
      buildMistralTranscriptionProvider(api),
    );
  },
});
