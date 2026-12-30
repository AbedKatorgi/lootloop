import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    {
      // Release builds: remove development-only markup (test-Token buttons). The code paths are already
      // compiled out through import.meta.env.DEV.
      name: 'strip-dev-only',
      apply: 'build',
      transformIndexHtml: (html) => html.replace(/\s*<(p|button)\b[^>]*\bdata-dev-only\b[^>]*>[\s\S]*?<\/\1>/g, ''),
    },
  ],
  // The interface font (40 KB) is inlined so the game stays one self-contained file that works offline.
  build: { assetsInlineLimit: 64 * 1024 },
  test: { include: ['tests/**/*.test.ts'] },
});
