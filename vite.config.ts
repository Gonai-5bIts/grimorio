import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build --mode arquivo` gera um único HTML que abre com dois cliques.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'arquivo' ? [react(), viteSingleFile()] : [react()],
  base: './',
  build: mode === 'arquivo' ? { outDir: 'dist-arquivo' } : {},
  test: { environment: 'node' },
}) as any);
