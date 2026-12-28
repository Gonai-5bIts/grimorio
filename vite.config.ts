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
      const fixed = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html');
      // fontes antigas (.woff) e de outros alfabetos: quase ninguém usa, e o navegador as baixa se precisar
      const rare = (f: string) => /\.woff$/.test(f) || /-(cyrillic|greek|vietnamese)(-ext)?-[^/]*\.woff2$/.test(f);
      const extra = (f: string) => /\.(webp|png|jpe?g)$/.test(f);
      const files = [...fixed, ...built.filter((f) => !rare(f) && !extra(f))].map((f) => `./${f}`);
      const extras = built.filter(extra).map((f) => `./${f}`);
      const template = readFileSync('pwa/sw-template.js', 'utf8');
      // os nomes em `built` já trazem hash; o resto entra pelo conteúdo, senão trocar só o ícone não chegaria a quem instalou
      const hash = createHash('sha1').update(built.sort().join('|')).update(template).update(readFileSync('index.html'));
      for (const f of fixed) hash.update(readFileSync(`public/${f}`));
      const version = hash.digest('hex').slice(0, 10);
      const source = template
        .replace('__VERSION__', version)
        .replace('__FILES__', JSON.stringify(files))
        .replace('__EXTRAS__', JSON.stringify(extras));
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
