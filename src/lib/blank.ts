import type { Entity } from '../db/types';
import { KINDS } from './kinds';
import { secretsOf } from './links';

/** Ficha sem nada para ler: recém-criada, ou só com o nome. Conexões não contam ("Nova nota" já nasce ligada). */
export function isBlank(e: Entity) {
  const has = (t?: string) => !!t?.trim();
  return !has(e.summary) && !has(e.content) && !has(e.secret) && !secretsOf(e).some((x) => has(x.text))
    && !e.customFields.some((f) => has(f.value)) && !KINDS[e.kind].fields.some((f) => has(e.fields[f.key]));
}
