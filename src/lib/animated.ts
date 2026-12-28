import { shrinkImage } from './image';

// Capa animada. Redesenhar num canvas guarda só o primeiro quadro, então GIF e WebP animados ficam como vieram:
// por isso o limite de peso e de tamanho.
export const MAX_ANIMATED = 6 * 1024 * 1024;
export const MAX_ANIMATED_SIDE = 1920;

const tag = (b: Uint8Array, at: number, s: string) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));

/** Tem mais de um quadro? Olha o conteúdo, não o nome: GIF baixado da internet muitas vezes é um WebP. */
export function animatedType(b: Uint8Array): 'image/gif' | 'image/webp' | '' {
  if (tag(b, 0, 'RIFF') && tag(b, 8, 'WEBP')) return tag(b, 12, 'VP8X') && (b[20] & 2) ? 'image/webp' : '';
  if (!tag(b, 0, 'GIF8')) return '';
  const table = (flags: number) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
  let at = 13 + table(b[10]); let frames = 0;
  while (at < b.length) {
    if (b[at] === 0x2c) {
      if (++frames > 1) return 'image/gif';
      at += 11 + table(b[at + 9]);
    } else if (b[at] === 0x21) at += 2;
    else break; // fim do arquivo ou dado estragado
    while (b[at]) at += b[at] + 1; // blocos de dados: tamanho e conteúdo, até um de tamanho zero
    at++;
  }
  return '';
}

/** O mesmo, para a imagem já guardada: basta o começo dela. */
export function isAnimated(data: string): boolean {
  if (data.startsWith('data:image/gif;')) return true; // GIF de um quadro só vira WebP ao entrar
  const head = /^data:image\/webp;base64,([A-Za-z0-9+/]{40})/.exec(data)?.[1];
  return !!head && !!animatedType(Uint8Array.from(atob(head), (c) => c.charCodeAt(0)));
}

const mb = (n: number) => (n / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Lê a capa enviada: animada fica inteira; o resto é reduzido como qualquer imagem. */
export async function readCover(file: Blob): Promise<string> {
  const type = animatedType(new Uint8Array(await file.arrayBuffer()));
  if (!type) return (await shrinkImage(file, 1280)).data;
  if (file.size > MAX_ANIMATED) throw new Error(`Esta animação tem ${mb(file.size)} MB e o limite é ${mb(MAX_ANIMATED)} MB, porque ela vai inteira em cada backup. Use uma mais curta ou menor.`);
  const data = await new Promise<string>((res, rej) => {
    const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(new Error('Não deu para ler esse arquivo.'));
    r.readAsDataURL(new Blob([file], { type }));
  });
  const img = new Image(); img.src = data;
  await img.decode().catch(() => { throw new Error('Não deu para ler essa imagem.'); });
  if (Math.max(img.naturalWidth, img.naturalHeight) > MAX_ANIMATED_SIDE) {
    throw new Error(`Esta animação tem ${img.naturalWidth} × ${img.naturalHeight} pixels e o limite é ${MAX_ANIMATED_SIDE} de lado. Use uma menor.`);
  }
  return data;
}
