import { withoutHistory } from '../lib/history';
import { createCampaign, createEntity, createRelationship, createSession, updateEntity } from './repo';
import { uid } from './repo';

/** Campanha de exemplo, genérica (sem sistema), para explorar o app. */
export const createSample = () => withoutHistory(createSampleRaw);
async function createSampleRaw() {
  const c = await createCampaign('Exemplo: As Cinzas de Valmora', 'Uma cidade portuária esconde um culto que quer reacender um vulcão adormecido.', 'Livre');
  const t = (label: string) => c.relationTypes.find((r) => r.label === label)!.id;
  const E = (kind: Parameters<typeof createEntity>[1], p: Parameters<typeof createEntity>[2]) => createEntity(c.id, kind, p);

  const reino = await E('location', { name: 'Reino de Aster', category: 'Reino', summary: 'Monarquia costeira em declínio.', pos: { x: 0, y: 0 } });
  const valmora = await E('location', { name: 'Valmora', category: 'Cidade', parentId: reino.id, summary: 'Porto movimentado ao pé do Monte Cinza.', pos: { x: 260, y: 120 } });
  const docas = await E('location', { name: 'Distrito das Docas', category: 'Distrito', parentId: valmora.id, pos: { x: 520, y: 240 } });
  const taverna = await E('location', { name: 'O Arpão Quebrado', category: 'Estabelecimento', parentId: docas.id, summary: 'Taverna de marinheiros; ponto de encontro do culto.', pos: { x: 760, y: 360 } });

  const culto = await E('organization', { name: 'Chama Silente', category: 'Culto', summary: 'Seita que venera o vulcão.', fields: { goals: 'Despertar o Monte Cinza no eclipse.', headquartersId: taverna.id }, pos: { x: 560, y: -120 } });
  const lira = await E('character', { name: 'Lira Vensk', category: 'Antagonista', summary: 'Sacerdotisa carismática da Chama Silente.', fields: { age: '41', occupation: 'Taverneira (disfarce)', locationId: taverna.id, motivation: 'Acredita que o fogo purificará a cidade corrupta.' }, secret: 'É irmã do capitão Doran.', tags: ['culto', 'eclipse'], favorite: true, pos: { x: 820, y: 40 } });
  const doran = await E('character', { name: 'Capitão Doran Vensk', category: 'Aliado', summary: 'Chefe da guarda do porto.', fields: { age: '45', occupation: 'Capitão da guarda', locationId: docas.id }, pos: { x: 300, y: 380 } });
  const miko = await E('character', { name: 'Miko', category: 'NPC', summary: 'Menina de rua que vê demais.', fields: { age: '12', occupation: 'Mensageira' }, tags: ['informante'], pos: { x: 60, y: 300 } });
  const eclipse = await E('event', { name: 'O Eclipse Rubro', category: 'Futuro', summary: 'Em 30 dias. Data do ritual.', fields: { when: 'Lua nova do mês 7' }, tags: ['eclipse'], pos: { x: 1060, y: -60 } });
  await E('item', { name: 'Adaga de Obsidiana', category: 'Artefato', summary: 'Chave do ritual.', fields: { ownerId: lira.id }, pos: { x: 1080, y: 200 } });
  await E('quest', { name: 'Impedir o ritual', category: 'Principal', fields: { giverId: doran.id, reward: 'Favor da guarda' }, pos: { x: 40, y: 520 } });
  const nota = await E('note', { name: 'Pistas sobre o culto', category: 'Pista', content: '# O que os jogadores podem descobrir\n- Símbolo de chama em [[O Arpão Quebrado]]\n- [[Miko]] viu encapuzados nas docas\n- **Segredo:** [[Lira Vensk]] guarda a [[Adaga de Obsidiana]]', tags: ['culto'], pos: { x: 540, y: 520 } });

  await createRelationship(c.id, lira.id, culto.id, t('lidera'));
  await createRelationship(c.id, lira.id, doran.id, t('parente de'), 'irmã de (segredo)');
  await createRelationship(c.id, doran.id, miko.id, t('aliado de'));
  await createRelationship(c.id, eclipse.id, valmora.id, t('aconteceu em'), 'acontecerá em');
  await createRelationship(c.id, culto.id, eclipse.id, t('participou de'), 'prepara');
  await createRelationship(c.id, nota.id, culto.id, null, 'sobre');
  await createRelationship(c.id, nota.id, lira.id, null, 'sobre');

  await createSession(c.id, {
    title: 'Chegada a Valmora', date: new Date().toISOString().slice(0, 10), status: 'done',
    summary: 'O grupo desembarcou, conheceu Miko e brigou no Arpão Quebrado.',
    items: [
      { id: uid(), kind: 'objective', text: 'Apresentar Doran', status: 'done' },
      { id: uid(), kind: 'event', text: 'Briga na taverna', status: 'done' },
    ],
    linkedIds: [valmora.id, miko.id, taverna.id],
  });
  await createSession(c.id, {
    title: 'Sombras nas docas', date: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10),
    prep: 'Preparar mapa das docas. Miko some se ninguém a protegeu.',
    items: [
      { id: uid(), kind: 'objective', text: 'Revelar o símbolo da chama', status: 'planned' },
      { id: uid(), kind: 'event', text: 'Emboscada de cultistas', status: 'planned' },
    ],
    linkedIds: [docas.id, miko.id, culto.id],
  });
  await updateEntity(culto.id, {}); // marca atividade
  return c.id;
}
