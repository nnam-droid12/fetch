import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "../tests/**/*.test.ts"],
    // Property-based tests run thousands of cases; coverage instrumentation slows them further.
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/**/*.d.ts"],
      reporter: ["text-summary", "json-summary"],
      // The code that decides what a model may do ("model proposes, code verifies") and where it runs
      // must stay tested. Firebase/browser glue (camera, firebase.ts, UI hooks) is covered by the e2e suites.
      thresholds: {
        "src/{ai/policy,ai/frameCheck,ai/router,ai/coach,ai/debrief,ai/speakBack,ai/receipt,ai/nameObject,ai/transcribe,ai/features,audio/wav,bench/bench,coop/speakCheck,game/vote,game/cadence,game/helpLadder,mission/validate,mission/level,progress/srs,gen/dotprompt,gen/mission,gen/templateVars,replay/replay,replay/metrics,audio/split}.ts": {
          statements: 90,
          branches: 80,
          functions: 90,
          lines: 90,
        },
      },
    },
  },
  server: { fs: { allow: [".."] } },
} as Parameters<typeof defineConfig>[0]);
