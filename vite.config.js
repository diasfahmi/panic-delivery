import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { publicConfig } from './scripts/env.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root,
  // Only the PUBLIC Supabase values are embedded (validated in scripts/env.mjs).
  define: { __PD_CONFIG__: JSON.stringify(publicConfig(root)) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
    chunkSizeWarningLimit: 900,
  },
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true },
});
