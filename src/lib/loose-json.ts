// Leitura tolerante de JSON, para arquivos escritos por uma IA ou à mão. Só entra em cena quando o
// JSON.parse recusa: aceita texto em volta, crases, vírgula sobrando, comentários e quebra de linha
// dentro de um texto. Quando não dá, diz a linha do problema.

const ESC: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '"': '"', '\\': '\\', '/': '/' };

/** Tudo o que houver de JSON no texto. Do segundo em diante, só o que claramente é um: `{ "` ou `[ {`. */
export function parseLoose(src: string): unknown[] {
  // começo de verdade: a primeira chave, ou um colchete que abra uma lista de objetos
  const start = src.search(/\{|\[\s*\{/);
  if (start < 0) throw new Error('O arquivo não é um JSON válido: não achei nenhum { nele.');
  let i = start;
  const fail = (what: string): never => {
    if (i >= src.length) throw new Error('O arquivo está cortado: acaba antes de fechar tudo. Peça à IA para mandar o JSON completo de novo.');
    const line = src.slice(0, i).split('\n').length;
    const near = src.slice(Math.max(0, i - 25), i + 25).replace(/\s+/g, ' ').trim();
    throw new Error(`O arquivo não é um JSON válido: ${what} na linha ${line}, perto de: ${near}`);
  };
  const skip = () => {
    for (;;) {
      while (i < src.length && /\s/.test(src[i])) i++;
      if (src.startsWith('//', i)) { const n = src.indexOf('\n', i); i = n < 0 ? src.length : n; }
      else if (src.startsWith('/*', i)) { const n = src.indexOf('*/', i); i = n < 0 ? src.length : n + 2; }
      else return;
    }
  };
  const text = (): string => {
    let out = ''; i++;
    while (i < src.length && src[i] !== '"') {
      if (src[i] !== '\\') { out += src[i++]; continue; }
      const c = src[i + 1];
      if (c === 'u' && /^[0-9a-f]{4}$/i.test(src.slice(i + 2, i + 6))) { out += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16)); i += 6; }
      else { out += ESC[c] ?? c ?? ''; i += 2; }
    }
    if (i >= src.length) fail('texto sem fechar aspas');
    i++;
    return out;
  };
  const value = (depth: number): unknown => {
    skip();
    if (depth > 500) fail('coisas demais uma dentro da outra');
    const c = src[i];
    if (c === '"') return text();
    if (c === '{') {
      const o: Record<string, unknown> = {}; i++;
      for (;;) {
        skip();
        if (src[i] === '}') { i++; return o; }
        if (src[i] !== '"') fail('esperava um nome entre aspas');
        const k = text();
        skip(); if (src[i] !== ':') fail(`faltam dois-pontos depois de "${k}"`); i++;
        const v = value(depth + 1);
        // defineProperty: um nome como "__proto__" vira dado comum
        Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true, writable: true });
        skip(); if (src[i] === ',') i++; else if (src[i] !== '}') fail('falta uma vírgula ou }');
      }
    }
    if (c === '[') {
      const a: unknown[] = []; i++;
      for (;;) {
        skip();
        if (src[i] === ']') { i++; return a; }
        a.push(value(depth + 1));
        skip(); if (src[i] === ',') i++; else if (src[i] !== ']') fail('falta uma vírgula ou ]');
      }
    }
    const m = /^(true|false|null|-?\d+(\.\d+)?([eE][+-]?\d+)?)/.exec(src.slice(i, i + 40));
    if (!m) return fail('valor que não dá para ler');
    i += m[0].length;
    return JSON.parse(m[0]);
  };
  const all = [value(0)];
  for (;;) {
    const next = src.slice(i).search(/\{\s*"[^"\n]*"\s*:|\[\s*\{\s*"/);
    if (next < 0) return all;
    i += next; const at = i;
    try { all.push(value(0)); } catch (err) {
      // um exemplo solto no meio da conversa não derruba o que já foi lido; um pedaço da campanha com defeito, sim
      if (/"(entities|elementos|sessions|relationships|edicaoPorIA|format)"|[0-9a-f]{8}-[0-9a-f]{4}-/i.test(src.slice(at, at + 3000))) throw err;
      i = Math.max(i, at + 1);
    }
  }
}
