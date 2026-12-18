import { defineConfig } from 'vite-plus/test/config';
import react from '@vitejs/plugin-react';

// Keep component tests separate from Vike's build plugins.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
  },
});
