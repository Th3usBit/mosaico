import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Site estático: os dados ficam em public/data e public/logos (gerados pelo exportador Java).
// `base: './'` deixa os caminhos relativos, para o site funcionar em github.io/mosaico/.
export default defineConfig({
  base: './',
  plugins: [react()],
});
