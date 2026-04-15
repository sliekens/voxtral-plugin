import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { buildVoxtralSpeechProvider } from "./src/speech-provider.js";
import { buildVoxtralTranscriptionProvider } from "./src/transcription-provider.js";

export default definePluginEntry({
  id: "voxtral",
  name: "Voxtral Speech",
  description: "Voxtral TTS and STT integration plugin",
  register(api) {
    api.registerSpeechProvider(buildVoxtralSpeechProvider());
    api.registerRealtimeTranscriptionProvider(buildVoxtralTranscriptionProvider());
  },
});
