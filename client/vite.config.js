import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // The browser calls /api/* on the Vite dev server; Vite forwards it to Express.
    // No CORS issues in development and no hard-coded API URL in the code.
    // API_URL overrides the target, e.g. when port 5000 is taken.
    proxy: { '/api': process.env.API_URL || 'http://localhost:5000' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/setupTests.js',
  },
});
