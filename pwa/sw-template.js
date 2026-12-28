// Service worker do Grimório (gerado no build: as listas são preenchidas pelo vite.config.ts).
// Guarda o app inteiro no aparelho para abrir sem internet. Os DADOS ficam no IndexedDB, não aqui.
//
// Regra: página e arquivos andam juntos. A página de uma versão só entra no cache com TODOS os arquivos dela;
// se a internet cair no meio de uma atualização, a versão anterior continua inteira.
const CACHE = 'grimorio-__VERSION__';
const FILES = __FILES__; // sem eles o app não abre
const EXTRAS = __EXTRAS__; // imagens do exemplo: se falharem, o resto funciona
const HOME = new URL('./', self.location.href).pathname;
const WAIT = 2000; // com sinal fraco a rede não falha, só demora: depois disto, abre a cópia do aparelho
const LOOSE = { ignoreSearch: true, ignoreVary: true };

const saved = () => caches.open(CACHE).then((c) => c.match('./', LOOSE));

/** Os arquivos que uma página usa logo ao abrir. */
const usedBy = async (page) => ((await page.clone().text()).match(/assets\/[\w.-]+/g) || []).map((f) => `./${f}`);

async function install() {
  const cache = await caches.open(CACHE);
  // página, manifesto e ícones não têm hash no nome: busca de novo, sem aproveitar a cópia antiga do navegador
  const page = await fetch(new Request('./', { cache: 'reload' }));
  if (!page.ok) throw new Error('página fora do ar');
  // no meio de uma publicação o servidor pode entregar a página de outra versão: tenta na próxima visita
  if ((await usedBy(page)).some((f) => !FILES.includes(f))) throw new Error('página de outra versão');
  await cache.addAll(FILES.map((f) => (f.includes('assets/') ? f : new Request(f, { cache: 'reload' }))));
  await Promise.all(EXTRAS.map((f) => cache.add(f).catch(() => {})));
  await cache.put('./', page); // por último: só existe página guardada se tudo que ela usa está guardado
}

self.addEventListener('install', (e) => {
  // instalação incompleta não fica guardada: o navegador tenta de novo na próxima visita
  e.waitUntil(install().then(() => self.skipWaiting(), (err) => caches.delete(CACHE).then(() => { throw err; })));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      // a versão anterior fica: uma aba aberta nela ainda pode pedir os arquivos dela
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('grimorio-') && k !== CACHE).slice(0, -1).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** A página que está no ar, só depois que os arquivos dela também chegaram: página nova sem eles é tela em branco. */
async function online(req) {
  // sem 'no-cache', o navegador entregaria sem internet a página que ele mesmo guardou por 10 minutos
  const page = await fetch(req.url, { cache: 'no-cache' });
  if (!page.ok) return page;
  await Promise.all((await usedBy(page)).map(async (f) => {
    if (await caches.match(f, { ignoreVary: true })) return;
    const r = await fetch(f); // fica no cache comum do navegador; o deste arquivo só recebe versões completas
    if (!r.ok) throw new Error('arquivo fora do ar');
    await r.arrayBuffer();
  }));
  return page;
}

/** Página inicial: a da rede, se vier inteira em 2 segundos (traz a versão nova); senão, a cópia do aparelho. */
async function openHome(req) {
  const net = online(req);
  let timer;
  const slow = new Promise((r) => { timer = setTimeout(r, WAIT); });
  try {
    const first = await Promise.race([net, slow]);
    if (first) return first;
  } catch {
    return (await saved()) || fetch(req);
  } finally { clearTimeout(timer); }
  const copy = await saved();
  if (!copy) return net;
  net.catch(() => {}); // ninguém mais espera por ela
  return copy;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    const home = url.pathname === HOME || url.pathname === `${HOME}index.html`;
    e.respondWith(home ? openHome(req) : fetch(req).catch(saved)); // um ícone aberto numa aba não é a tela inicial
    return;
  }
  // arquivos com hash no nome nunca mudam: cache primeiro.
  // ignoreVary: scripts de módulo vão com cabeçalho Origin e o servidor responde "Vary: Origin";
  // sem isso a cópia guardada na instalação não casaria e o app não abriria offline.
  // primeiro nesta versão (o ícone não tem hash), depois na anterior.
  const opt = { ignoreVary: true };
  e.respondWith(caches.open(CACHE).then((c) => c.match(req, opt)).then((hit) => hit || caches.match(req, opt)).then((hit) => hit || fetch(req)));
});
