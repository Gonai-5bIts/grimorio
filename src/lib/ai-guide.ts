import { KINDS, KIND_ORDER } from './kinds';
import { EXPORT_FORMAT, EXPORT_VERSION } from '../db/types';

/** Explicação que vai dentro do arquivo exportado e no botão "Guia para IA". Escrita para quem vai
 *  gerar ou editar o JSON sem ver o app. Montada a partir de KINDS para não ficar desatualizada. */
export function aiGuide(): string[] {
  return [
    'Este arquivo é uma campanha de RPG do Grimório. O centro dele é um MAPA MENTAL: ideias ligadas por linhas, com um tema no meio e ramos saindo dele. NÃO é uma planilha nem uma lista separada por tipo.',
    'COMO PENSAR: 1) escolha o tema central (o conflito, lugar ou vilão que move a história); 2) puxe de 4 a 8 ramos principais dele, cada um uma trama, região ou facção; 3) pendure em cada ramo o que pertence àquela história, MISTURANDO tipos: um ramo bom tem o vilão, o covil, o culto, o artefato e a missão juntos.',
    'NÃO FAÇA: ramos "Personagens", "Locais", "Itens"; um elemento com dezenas de filhos diretos; elementos sem ligação; posições em colunas ou grade.',
    'O mapa mental fica em "mapaMental": "centro" é o id do tema central; "ramos" é a árvore, em que cada nó é { "id", "nome", "ligacao", "filhos": [] }; "soltos" são grupos sem ligação com o centro (evite). "nome" é só para leitura: vale o nome do elemento.',
    '"ligacao" é o texto da linha entre o nó e o nó de cima. "→ lidera" lê-se do nó de cima para este; "← mora em" lê-se deste para o de cima. Se os dois ainda não têm ligação no arquivo, a linha é criada na importação. Se um campo da ficha já diz o mesmo (local onde mora, portador, sede, quem ofereceu), vale o campo.',
    'Cada elemento aparece UMA vez na árvore. Ligações a mais, entre ramos diferentes, vão em "relationships": { "id", "sourceId", "targetId", "typeId": id de campaign.relationTypes ou null, "label": texto livre }. Use de 1 a 3 por elemento, só as que importam: linhas demais escondem o mapa.',
    'POSIÇÕES: não calcule coordenadas. Use "posicoes": "automaticas" e deixe "pos" de fora, e o app desenha o mapa a partir da árvore. Use "posicoes": "manter" para preservar o desenho que já existe; elementos novos com "pos": null entram perto do que está ligado a eles.',
    `ELEMENTOS ("entities"): obrigatórios "id" (texto único) e "kind". Úteis: "name", "category", "summary" (uma frase), "content" (texto longo, só em note), "secret" (UM texto que só o mestre vê), "tags" (lista de textos), "parentId" (local dentro de local, ou organização dentro de organização), "fields" (campos do tipo, listados abaixo). O que faltar é preenchido vazio.`,
    'FORMATOS: todo valor em "fields" é TEXTO entre aspas, até idade e etapas ("61"; "1. Entrar no porto\\n2. Achar o sino"). Um campo que o sistema pede e não está na lista (classe, nível) vai em "customFields": [{ "label": "Classe", "value": "Ladino" }]. Ids são textos curtos sem espaço ("capitao-doran"); toda ligação usa o id, não o nome. As categorias são sugestões: pode criar outra. Não há limite de elementos, mas de 25 a 60 dão um mapa legível.',
    'SEGREDOS QUE OS JOGADORES PODEM DESCOBRIR vão em "secrets" do elemento dono: [{ "text": "Doran lidera o culto", "clueIds": ["adaga", "miko", "templo"] }]. "clueIds" são os elementos onde a pista aparece; use pelo menos 3. Já "secret" é para o que só o mestre precisa saber e ninguém vai descobrir com pistas.',
    ...KIND_ORDER.map((k) => {
      const d = KINDS[k];
      const f = d.fields.map((x) => (x.ref ? `${x.key} (${x.label}: id de um ${x.ref})` : `${x.key} (${x.label})`)).join(', ');
      return `kind "${k}" = ${d.label}. Categorias: ${d.categories.join(', ')}.${f ? ` Campos em "fields": ${f}.` : ''}`;
    }),
    'SESSÕES ("sessions"): lista de { "id", "number": número, "title", "date": "AAAA-MM-DD", "status": "planned" ou "done", "items": roteiro, em que cada item é { "kind": "objective" ou "event", "text", "status": "planned", "done" ou "postponed" }, "prep": preparação do mestre, "summary": resumo do que aconteceu (só depois de jogada), "notes", "linkedIds": ids dos personagens, locais e objetos em cena }. Os textos são texto corrido, não listas. Preencha "linkedIds": é o que aparece na mesa durante o jogo. Se a sessão já tem "turns" (a iniciativa em andamento), devolva como está.',
    'MAPAS DE IMAGEM ("maps") são desenhos com marcadores, outra coisa que o mapa mental. Se o arquivo já tem, devolva como estão. Não invente marcadores ("pins"): você não vê a imagem.',
    'Nos textos, [[Nome do elemento]] vira um link para a ficha dele.',
    'Responda com o JSON completo e válido, sem comentários. Mantenha os ids que já existem.',
  ];
}

const el = (id: string, kind: string, name: string, category: string, summary: string, extra = {}) => ({ id, kind, name, category, summary, ...extra });

/** Modelo mínimo que importa de verdade (há um teste para isso). */
export function aiExample() {
  return {
    format: EXPORT_FORMAT, version: EXPORT_VERSION,
    mapaMental: {
      posicoes: 'automaticas', centro: 'eclipse',
      ramos: [
        { id: 'culto', nome: 'Chama Silente', ligacao: '← prepara', filhos: [
          { id: 'doran', nome: 'Doran', ligacao: '← lidera', filhos: [] },
          { id: 'templo', nome: 'Templo Afundado', ligacao: '→ sede', filhos: [{ id: 'adaga', nome: 'Adaga de Obsidiana', ligacao: '← está em', filhos: [] }] },
        ] },
        { id: 'valmora', nome: 'Valmora', ligacao: '→ ameaça', filhos: [{ id: 'miko', nome: 'Miko', ligacao: '← mora em', filhos: [{ id: 'resgate', nome: 'Achar o irmão de Miko', ligacao: '→ oferece', filhos: [] }] }] },
      ],
      soltos: [],
    },
    campaign: { name: 'Exemplo', description: 'Um culto quer acordar o vulcão no eclipse.', system: '', relationTypes: [{ id: 'inimigo', label: 'inimigo de', color: '#d9705f' }] },
    entities: [
      el('eclipse', 'event', 'O Eclipse', 'Futuro', 'Em sete dias o vulcão desperta.'),
      el('culto', 'organization', 'Chama Silente', 'Culto', 'Seita que venera o vulcão.', { fields: { headquartersId: 'templo' } }),
      el('doran', 'character', 'Doran', 'Antagonista', 'Capitão da guarda do porto.', { fields: { age: '45', occupation: 'Capitão da guarda' }, secrets: [{ text: 'Doran é o líder do culto.', clueIds: ['adaga', 'miko', 'templo'] }] }),
      el('templo', 'location', 'Templo Afundado', 'Masmorra', 'Ruína sob o porto.', { parentId: 'valmora' }),
      el('adaga', 'item', 'Adaga de Obsidiana', 'Artefato', 'Chave do ritual.'),
      el('valmora', 'location', 'Valmora', 'Cidade', 'Porto ao pé do vulcão.'),
      el('miko', 'character', 'Miko', 'NPC', 'Órfã que viu o ritual.', { fields: { locationId: 'valmora' } }),
      el('resgate', 'quest', 'Achar o irmão de Miko', 'Principal', 'Ele foi levado pelo culto.', { fields: { giverId: 'miko' } }),
    ],
    relationships: [{ id: 'r1', sourceId: 'miko', targetId: 'doran', typeId: 'inimigo', label: '' }],
    sessions: [{
      id: 's1', number: 1, title: 'Chegada a Valmora', date: '', status: 'planned', prep: 'Miko some se ninguém a proteger.', linkedIds: ['valmora', 'miko', 'doran'],
      items: [{ kind: 'objective', text: 'Apresentar Doran como aliado', status: 'planned' }, { kind: 'event', text: 'Encapuzados levam o irmão de Miko', status: 'planned' }],
    }],
  };
}

export const aiGuideText = () => `${aiGuide().join('\n\n')}\n\nMODELO:\n${JSON.stringify(aiExample(), null, 1)}\n`;
