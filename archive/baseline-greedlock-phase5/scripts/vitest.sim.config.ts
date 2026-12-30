import { defineConfig } from 'vitest/config';

// `npm run sim`: headless balance simulation (not part of `npm test`).
export default defineConfig({
  test: { include: ['scripts/**/*.sim.ts'], testTimeout: 300_000 },
});
