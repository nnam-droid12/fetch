import { defineConfig } from "vitest/config";

// Evaluation scripts in /eval that make real cloud calls. Never part of `npm test`.
export default defineConfig({
  test: { environment: "node", include: ["../eval/**/*.eval.ts"], testTimeout: 3_600_000 },
  server: { fs: { allow: [".."] } },
});
