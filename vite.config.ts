import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, URL } from 'node:url';

// Keep new deployments independent from long-lived edge responses that
// may have served the HTML fallback at an asset URL during a cutover.
const revision = process.env.VITE_COMMIT_SHA || '';
const suffix = /^[0-9a-f]{40}$/.test(revision) ? '-' + revision.slice(0, 12) : '';
const assetStem = 'assets/[name]' + suffix + '-[hash]';

export default defineConfig({
  plugins: [react(), {
    name: 'compact-translation-catalog',
    apply: 'build',
    async load(id) {
      if (!id.endsWith('/src/i18n/messages.json')) return null;
      // t() falls back to the source key. Keep all keys, including those
      // whose text is identical in all languages, for reverse translation.
      const messages: Record<string, Record<string, string>> = JSON.parse(await readFile(id, 'utf8'));
      for (const [key, translations] of Object.entries(messages)) {
        for (const locale of Object.keys(translations)) {
          if (translations[locale] === key) delete translations[locale];
        }
      }
      return JSON.stringify(messages);
    },
  }],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
  },
  preview: {
    port: 4173,
    strictPort: true,
    host: '127.0.0.1',
  },
  build: {
    sourcemap: false,
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        entryFileNames: assetStem + '.js',
        chunkFileNames: assetStem + '.js',
        assetFileNames: assetStem + '[extname]',
        // Keep the reusable language catalog out of the application bundle.
        // Switching language stays synchronous and preserves form state.
        manualChunks(id) { if (id.endsWith('/i18n/messages.json')) return 'languages'; },
      },
    },
  },
});
