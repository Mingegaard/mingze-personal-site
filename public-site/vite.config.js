import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: './',
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      react: fileURLToPath(new URL('./node_modules/react', import.meta.url)),
      'react-dom': fileURLToPath(new URL('./node_modules/react-dom', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1', port: 4173, strictPort: true,
    fs: { allow: ['.', '../personal-ocean/src', '../personal-ocean/chat-options.mjs'].map(path => fileURLToPath(new URL(path, import.meta.url))) },
  },
  build: { target: ['chrome110', 'safari17'], sourcemap: false },
});
