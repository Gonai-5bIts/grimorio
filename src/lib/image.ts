/** O iPhone não grava WebP: devolve PNG sem avisar, várias vezes mais pesado. Sem transparência, JPEG resolve. */
export function encode(c: HTMLCanvasElement, quality: number): string {
  const data = c.toDataURL('image/webp', quality);
  if (!data.startsWith('data:image/png') || seeThrough(c)) return data;
  const jpg = c.toDataURL('image/jpeg', quality);
  return jpg.startsWith('data:image/jpeg') ? jpg : data;
}
/** Confere a transparência numa cópia pequena: ler um mapa de 4096 px inteiro pesaria num celular. */
function seeThrough(c: HTMLCanvasElement): boolean {
  const k = Math.min(1, 512 / Math.max(c.width, c.height));
  const s = document.createElement('canvas');
  s.width = Math.max(1, Math.round(c.width * k)); s.height = Math.max(1, Math.round(c.height * k));
  const g = s.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(c, 0, 0, s.width, s.height);
  const px = g.getImageData(0, 0, s.width, s.height).data;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 250) return true;
  return false;
}

/** Reduz a imagem para no máx. `max` px de lado (webp ou jpg 0.85) e devolve o tamanho final. */
export async function shrinkImage(file: Blob, max: number): Promise<{ data: string; w: number; h: number }> {
  if (file.type && !file.type.startsWith('image/')) throw new Error('O arquivo não é uma imagem.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Não deu para ler essa imagem.')); i.src = url;
    });
    const w0 = img.naturalWidth || Math.min(max, 1024); const h0 = img.naturalHeight || Math.min(max, 1024); // SVG sem tamanho
    const k = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k)); // imagem muito fina não vira 0 px
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const data = encode(c, 0.85);
    if (!data.startsWith('data:image/')) throw new Error('Não deu para converter essa imagem. Tente uma versão menor, em PNG ou JPG.');
    return { data, w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}
