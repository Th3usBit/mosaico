import { defineConfig } from 'vitest/config';

// Testes unitários do frontend: funções puras de `frontend/src` (cores, layout, busca, formatação, URL).
export default defineConfig({
  test: { include: ['unit/**/*.test.ts'] },
});
