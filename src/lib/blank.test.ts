import { describe, expect, it } from 'vitest';
import type { Entity } from '../db/types';
import { isBlank } from './blank';

const e = (o: Partial<Entity> = {}) => ({ id: 'a', kind: 'character', name: 'Teco', summary: '', content: '', secret: '', secrets: [], tags: [], fields: {}, customFields: [], ...o }) as unknown as Entity;
describe('ficha vazia abre para preencher', () => {
  it('só com nome, espaços ou campo em branco: vazia', () => {
    expect(isBlank(e())).toBe(true); expect(isBlank(e({ summary: '  ', customFields: [{ id: '1', label: 'Nível', value: ' ' }] }))).toBe(true);
    expect(isBlank(e({ kind: 'event', fields: { order: '10' } }))).toBe(true); // a linha do tempo põe a ordem sozinha
    expect(isBlank(e({ secrets: undefined }))).toBe(true); // ficha antiga
  });
  it('com qualquer coisa para ler: abre para ler', () => {
    expect(isBlank(e({ summary: 'x' }))).toBe(false); expect(isBlank(e({ secret: 'x' }))).toBe(false); expect(isBlank(e({ kind: 'note', content: 'x' }))).toBe(false);
    expect(isBlank(e({ secrets: [{ id: '1', text: 'x', clueIds: [], revealed: false, revealedIn: null }] }))).toBe(false);
  });
});
