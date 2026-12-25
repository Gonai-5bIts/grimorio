// Service worker do Grimório (gerado no build: a lista de arquivos é preenchida pelo vite.config.ts).
// Guarda o app inteiro no aparelho para abrir sem internet. Os DADOS ficam no IndexedDB, não aqui.
const CACHE = 'grimorio-__VERSION__';
const FILES = __FILES__;
const HOME = new URL('./', self.location.href).pathname;

self.addEventListener('install', (e) => {
  // página, manifesto e ícones não têm hash no nome: busca de novo, sem aproveitar a cópia antiga do navegador
  const list = FILES.map((f) => (f.includes('assets/') ? f : new Request(f, { cache: 'reload' })));
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(list)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('grimorio-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // só a página inicial, e só se veio certa, vira a cópia offline (um 404 ou um ícone aberto não)
    const home = url.pathname === HOME || url.pathname === `${HOME}index.html`;
    // página: tenta a rede (pega versão nova) e cai no cache se estiver offline
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (home && res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put('./', copy))); }
          return res;
        })
        .catch(() => caches.match('./', { ignoreSearch: true, ignoreVary: true })),
    );
    return;
  }
  // arquivos com hash no nome nunca mudam: cache primeiro.
  // ignoreVary: scripts de módulo vão com cabeçalho Origin e o servidor responde "Vary: Origin";
  // sem isso a cópia guardada na instalação não casaria e o app não abriria offline.
  e.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req)));
});
