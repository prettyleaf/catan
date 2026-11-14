import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// base: './' makes the build work from any GitHub Pages sub-path (user.github.io/<repo>/)
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist' },
  test: { include: ['test/**/*.test.ts'] },
});
