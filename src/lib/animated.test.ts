import { expect, it } from 'vitest';
import { animatedType, isAnimated } from './animated';

const frame = [0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x4c, 1, 0];
const gif = (n: number) => new Uint8Array([...'GIF89a'].map((c) => c.charCodeAt(0)).concat([1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255], ...Array(n).fill(frame), [0x3b]));
const webp = (flags: number) => new Uint8Array([...'RIFF    WEBPVP8X'].map((c) => c.charCodeAt(0)).concat([10, 0, 0, 0, flags], Array(20).fill(0)));
const url = (b: Uint8Array, type: string) => `data:${type};base64,${btoa(String.fromCharCode(...b))}`;

it('só conta como animado com mais de um quadro', () => {
  expect(animatedType(gif(1))).toBe('');
  expect(animatedType(gif(2))).toBe('image/gif');
  expect(animatedType(webp(0x10))).toBe('');
  expect(animatedType(webp(0x12))).toBe('image/webp');
});
it('arquivo vazio, cortado ou de outro tipo não trava nem engana', () => {
  for (let i = 0; i < gif(1).length; i++) expect(animatedType(gif(1).slice(0, i))).toBe('');
  expect(animatedType(new TextEncoder().encode('GIF8 não é imagem nenhuma'))).toBe('');
  expect(animatedType(new Uint8Array(5000).fill(0x21))).toBe('');
});
it('reconhece a imagem já guardada', () => {
  expect(isAnimated(url(gif(2), 'image/gif'))).toBe(true);
  expect(isAnimated(url(webp(2), 'image/webp'))).toBe(true);
  expect(isAnimated(url(webp(0), 'image/webp'))).toBe(false);
  expect(isAnimated('data:image/png;base64,AAAA')).toBe(false);
  expect(isAnimated('')).toBe(false);
});
