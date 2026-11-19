import { defineConfig } from "vitest/config";

// Firestore security rules tests; run inside the emulator: npm run test:rules (repo root).
export default defineConfig({
  test: { environment: "node", include: ["rules/**/*.test.ts"], testTimeout: 20_000, fileParallelism: false },
});
