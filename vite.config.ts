import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Gera o sw.js com a lista exata de arquivos do build (app abre offline). */
function serviceWorker(): Plugin {
  return {
    name: 'grimorio-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const extra = ['./', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html');
      const files = [...extra, ...built.map((f) => `./${f}`)];
      const version = createHash('sha1').update(built.sort().join('|')).digest('hex').slice(0, 10);
      const source = readFileSync('pwa/sw-template.js', 'utf8')
        .replace('__VERSION__', version)
        .replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** No arquivo único não há manifesto nem ícones ao lado: embute o ícone e tira os links. */
function singleFileHead(): Plugin {
  const icon = `data:image/svg+xml;base64,${readFileSync('public/icon.svg').toString('base64')}`;
  return {
    name: 'grimorio-arquivo-head',
    transformIndexHtml: (html) => html
      .replace(/\s*<link rel="(manifest|apple-touch-icon)"[^>]*>/g, '')
      .replace('href="./icon.svg"', `href="${icon}"`),
  };
}

// `vite build --mode arquivo` gera um único HTML que abre com dois cliques.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'arquivo' ? [react(), viteSingleFile(), singleFileHead()] : [react(), serviceWorker()],
  base: './',
  build: mode === 'arquivo' ? { outDir: 'dist-arquivo', copyPublicDir: false } : {},
  test: { environment: 'node' },
}) as any);
