import { defineConfig } from 'vite-plus';
import react from '@vitejs/plugin-react';

// Keep fixture tests independent of real archive preparation.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    maxWorkers: 4,
    include: [
      'test/archive/history-*.test.ts',
      'test/ui/archive-history.test.tsx',
      'test/archive/static-files.test.ts',
      'test/archive/download-contract.test.ts',
      'test/archive/download-hosting.test.ts',
    ],
  },
});
