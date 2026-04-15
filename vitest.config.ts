import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "openclaw/plugin-sdk/config-runtime": resolve("./test/openclaw-mocks.ts"),
      "openclaw/plugin-sdk/speech": resolve("./test/openclaw-mocks.ts"),
      "openclaw/plugin-sdk/realtime-transcription": resolve("./test/openclaw-mocks.ts"),
      "openclaw/plugin-sdk/provider-auth-runtime": resolve("./test/openclaw-mocks.ts"),
      "openclaw/plugin-sdk/secret-input": resolve("./test/openclaw-mocks.ts"),
      "openclaw/plugin-sdk/plugin-entry": resolve("./test/openclaw-mocks.ts"),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
  },
});
