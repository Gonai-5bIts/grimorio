import type { CustomField, EntityKind, MapPin, SessionItem } from './types';

// Conteúdo da campanha de exemplo. As fichas se citam por chave ("lira"); sample.ts troca pelas ids.
// Sem sistema: nada aqui depende de regra, dado ou atributo.

export interface Draft {
  kind: EntityKind; name: string; category: string; summary: string;
  parent?: string; fields?: Record<string, string>; content?: string; secret?: string;
  /** clues: onde os jogadores podem descobrir. found: sessão em que descobriram. */
  secrets?: { text: string; clues: string[]; found?: string }[];
  custom?: Omit<CustomField, 'id'>[];
  tags?: string[]; favorite?: boolean;
  art?: string; // arquivo em assets/exemplo
}

export const CAMPAIGN = {
  name: 'Exemplo: As Cinzas de Valmora',
  description: 'O farol de uma cidade portuária se apagou. Em trinta dias, no eclipse, um culto quer acordar o vulcão, e a líder dele serve cerveja na taverna.',
  system: 'Qualquer sistema',
};
/** Tipos de ligação só desta campanha, além dos que já vêm prontos. */
export const EXTRA_TYPES = [{ label: 'espiona', color: '#7f8fc4' }, { label: 'deve favor a', color: '#c9a45c' }];
export const PIN_STYLES: { name: string; color: string; look: NonNullable<MapPin['look']> }[] = [
  { name: 'Rastro do culto', color: '#b03a3a', look: { shape: 'losango', icon: 'fogo', size: 'p' } },
  { name: 'Contato', color: '#8a5a83', look: { shape: 'circulo', photo: true, size: 'g' } },
];

export const ENTITIES: Record<string, Draft> = {
  // ---------- anotação que apresenta o exemplo ----------
  guia: {
    kind: 'note', name: 'Comece por aqui', category: 'Planejamento', summary: 'Um passeio de cinco minutos por tudo que o Grimório faz.', favorite: true, tags: ['guia'],
    content: `# Bem-vindo a Valmora
Esta campanha é sua para fuçar. Mude, apague, estrague: dá para pôr outra igual no lugar pelas Configurações da tela inicial, na aba Ajuda.

## Um passeio rápido
- **Fichas:** abra [[Lira Vensk]]. Ela tem retrato, segredos com pistas e ligações com meia cidade.
- **Links:** todo nome sublinhado abre uma ficha. Para criar um, use o botão Citar ficha, em cima dos campos de texto.
- **Mapa mental:** veja quem se liga a quem. Arraste de uma ficha até outra para criar uma ligação.
- **Mapas:** o da costa abre o da cidade e o da [[Ruína da Chama]]. Os números marcam um caminho.
- **Sessões:** três já foram jogadas, com resumo, e três estão planejadas.
- **Modo mesa:** a tela para usar durante o jogo, já com a próxima sessão montada. Num combate, Montar a ordem cuida da iniciativa.
- **Linha do tempo:** do primeiro fogo do vulcão até o que acontece se ninguém fizer nada.

## O truque das três pistas
Cada segredo aponta onde os jogadores podem descobri-lo. Se um segredo tem menos de três caminhos, a Visão geral avisa. Aqui, um deles está assim de propósito: tente achar e resolver.

> Quando quiser começar a sua história, volte à tela inicial e clique em Nova campanha.`,
  },

  // ---------- personagens dos jogadores ----------
  nara: {
    kind: 'character', name: 'Nara Tovel', category: 'Personagem de jogador', summary: 'Mergulhadora que cresceu no cais e nunca errou uma maré.', art: 'nara', tags: ['grupo'],
    fields: { age: '27', occupation: 'Mergulhadora', locationId: 'docas', appearance: 'Trança comprida, pintura azul no rosto e um dente de tubarão no pescoço.', personality: 'Fala pouco e repara em tudo. Some quando alguém faz drama.', history: 'Aprendeu a ler o mar com [[Ivo Lanterna]], que a tirou da água quando ela tinha seis anos.', goals: 'Encontrar Ivo.', motivation: 'Deve a vida a ele e ainda não agradeceu.' },
    custom: [{ label: 'Jogador(a)', value: 'Ana' }, { label: 'Gancho para o mestre', value: 'Reconhece a letra de Ivo em qualquer papel.', secret: true }],
  },
  bento: {
    kind: 'character', name: 'Bento Quilha', category: 'Personagem de jogador', summary: 'Ex-soldado que largou a farda e ficou com a armadura.', art: 'bento', tags: ['grupo'],
    fields: { age: '38', occupation: 'Guarda-costas', locationId: 'docas', appearance: 'Barba ruiva, ombreira amassada, mãos enormes.', personality: 'Educado até a terceira ofensa.', history: 'Serviu com o [[Capitão Doran Vensk]] e saiu depois de uma ordem que se recusou a cumprir.', goals: 'Juntar dinheiro para comprar um barco.', motivation: 'Quer proteger alguém sem precisar pedir licença.' },
    custom: [{ label: 'Jogador(a)', value: 'Rafa' }],
  },
  isolde: {
    kind: 'character', name: 'Isolde Marr', category: 'Personagem de jogador', summary: 'Estudiosa de estrelas, mandada embora da corte por acertar demais.', art: 'isolde', tags: ['grupo', 'eclipse'],
    fields: { age: '31', occupation: 'Astrônoma', locationId: 'arquivo', appearance: 'Tiara com uma pedra azul e dedos sempre sujos de tinta.', personality: 'Curiosa, teimosa e péssima mentirosa.', history: 'Previu [[O Eclipse Rubro]] e avisou a [[Regente Odila]]. No dia seguinte, estava na rua.', goals: 'Provar que o cálculo estava certo.', motivation: 'Não suporta que a verdade dependa de quem fala.' },
    custom: [{ label: 'Jogador(a)', value: 'Lu' }],
  },
  tico: {
    kind: 'character', name: 'Tico Ferrolho', category: 'Personagem de jogador', summary: 'Abre qualquer porta, menos a de casa.', art: 'tico', tags: ['grupo'],
    fields: { age: '24', occupation: 'Chaveiro, segundo ele', locationId: 'docas', appearance: 'Capuz verde e um palito eternamente no canto da boca.', personality: 'Faz piada quando está com medo. Faz muita piada.', history: 'Cresceu com [[Os Sem-Bandeira]] e saiu devendo dinheiro.', goals: 'Pagar a dívida com [[Yorgo Casco]] antes que ele cobre de outro jeito.', motivation: 'Quer um lugar onde não precise saber onde fica a saída.' },
    custom: [{ label: 'Jogador(a)', value: 'Dani' }],
  },

  // ---------- personagens do mestre ----------
  lira: {
    kind: 'character', name: 'Lira Vensk', category: 'Antagonista', summary: 'Dona da taverna mais querida das docas. À noite, sacerdotisa da Chama Silente.', art: 'lira', favorite: true, tags: ['culto', 'eclipse'],
    fields: {
      age: '41', occupation: 'Taverneira (disfarce)', locationId: 'taverna',
      appearance: 'Cabelo cor de brasa, pingente em forma de gota, cicatriz de queimadura no pulso esquerdo.',
      personality: 'Acolhedora de verdade. Lembra o nome, a bebida e a tristeza de cada cliente.',
      history: 'Dada como morta no [[Incêndio da Rua do Breu]], foi criada por devotos em [[Três Pedras]]. Voltou há seis anos com outro sobrenome e comprou a taverna.',
      goals: 'Levar a [[Adaga de Obsidiana]] e a [[Lente do Farol]] ao altar antes do eclipse.',
      motivation: 'A cidade deixou o bairro dela queimar para salvar os armazéns. Ela acredita que só o fogo limpa isso.',
    },
    secret: 'Não é louca nem cruel: hesita diante de [[Miko]], que lembra quem ela foi. Se os jogadores contarem a [[Capitão Doran Vensk]] quem ela é, a última cena muda inteira.',
    secrets: [
      { text: 'A taverneira e a sacerdotisa são a mesma pessoa.', clues: ['taverna', 'miko', 'teodo'] },
      { text: 'Lira é a irmã que Doran acredita ter perdido no incêndio.', clues: ['incendio', 'doran', 'arquivo'] },
    ],
    custom: [{ label: 'Voz e trejeitos', value: 'Fala baixo. Enxuga o mesmo copo enquanto pensa.' }, { label: 'Frase para usar em jogo', value: '"Senta. Ninguém resolve nada de barriga vazia."' }, { label: 'Se for encurralada', value: 'Apaga as luzes e desce para a adega.', secret: true }],
  },
  doran: {
    kind: 'character', name: 'Capitão Doran Vensk', category: 'Aliado', summary: 'Chefe da guarda do porto. Honesto, cansado e com poucos homens.', art: 'doran', favorite: true, tags: ['guarda'],
    fields: {
      age: '45', occupation: 'Capitão da guarda', locationId: 'quartel', appearance: 'Barba curta e uma cicatriz no olho direito. A farda está sempre limpa; as botas, nunca.',
      personality: 'Direto, justo e incapaz de pedir ajuda sem parecer uma ordem.', history: 'Tinha 23 anos quando tirou nove pessoas do [[Incêndio da Rua do Breu]]. A irmã não estava entre elas.',
      goals: 'Descobrir quem está sumindo com gente nas docas.', motivation: 'Prometeu que ninguém mais se perderia no turno dele.',
    },
    secret: 'Guarda um pingente em forma de gota na gaveta. É igual ao de [[Lira Vensk]].',
    custom: [{ label: 'Voz e trejeitos', value: 'Frases curtas. Esfrega a cicatriz quando mente.' }],
  },
  miko: {
    kind: 'character', name: 'Miko', category: 'NPC', summary: 'Menina de rua que vê demais e cobra por isso em pão doce.', art: 'miko', favorite: true, tags: ['informante', 'docas'],
    fields: { age: '12', occupation: 'Mensageira', locationId: 'docas', appearance: 'Faixa vermelha na cabeça, joelhos ralados, olhos em toda parte.', personality: 'Esperta, desconfiada e leal a quem cumpre o que promete.', history: 'Dorme no telhado de [[O Arpão Quebrado]]. A taverneira finge que não sabe e deixa comida na janela.', goals: 'Não ser levada como os outros.', motivation: 'O amigo dela, Pio, foi o segundo a sumir.' },
    secrets: [{ text: 'Miko viu [[Lira Vensk]] entrar na adega e não sair até de manhã.', clues: ['taverna', 'adega', 'sumicos'] }],
  },
  odila: {
    kind: 'character', name: 'Regente Odila', category: 'Secundário', summary: 'Governa Aster enquanto o herdeiro não tem idade. Prefere uma cidade calma a uma cidade informada.', art: 'odila', tags: ['corte'],
    fields: { age: '63', occupation: 'Regente de Aster', locationId: 'palacio', appearance: 'Coroa pequena, postura enorme.', personality: 'Gentil no tom e dura no conteúdo.', history: 'Mandou abrir as comportas para os armazéns, e não para as casas, na noite do incêndio.', goals: 'Chegar ao [[Festival das Redes]] sem pânico.', motivation: 'Acha que o reino não aguenta mais uma má notícia.' },
    secrets: [{ text: 'A regente sabe do culto e paga para ele ficar longe da Cidade Alta.', clues: ['cofre', 'arquivo', 'yorgo'] }],
  },
  caio: {
    kind: 'character', name: 'Mestre Caio Brandt', category: 'Aliado', summary: 'Arquivista que leu tudo e foi ouvido por ninguém.', art: 'caio', tags: ['arquivo'],
    fields: { age: '70', occupation: 'Guardião do Arquivo das Marés', locationId: 'arquivo', appearance: 'Óculos redondos, cavanhaque branco e uma vela sempre acesa.', personality: 'Começa a responder antes de você terminar a pergunta. Costuma acertar.', goals: 'Recuperar o [[Mapa das Galerias]].', motivation: 'O livro que ele escreveu sobre o vulcão foi proibido.' },
    custom: [{ label: 'O que ele sabe', value: 'A primeira erupção também veio num eclipse.' }],
  },
  sarima: {
    kind: 'character', name: 'Velha Sarima', category: 'NPC', summary: 'Curandeira de Pousio. Cuida de gente, bicho e reputação.', art: 'sarima', tags: ['mata'],
    fields: { age: 'Ela diz que 80, há dez anos', occupation: 'Curandeira', locationId: 'pousio', appearance: 'Flores secas na trança e mãos firmes.', personality: 'Ri de tudo, menos de fumaça.', history: 'Foi devota da chama quando era nova. Foi embora quando pediram a primeira criança.', goals: 'Fechar o caminho do altar de uma vez.', motivation: 'Culpa.' },
    secret: 'Conhece a palavra que faz a ponte do altar descer. Só conta a quem lhe trouxer notícias de [[Irmão Teodo]], que é neto dela.',
  },
  yorgo: {
    kind: 'character', name: 'Yorgo Casco', category: 'NPC', summary: 'Contrabandista simpático. Vende para os dois lados e avisa os dois.', art: 'yorgo', tags: ['docas', 'contrabando'],
    fields: { age: '52', occupation: 'Capitão do Sem Pressa', locationId: 'docas', appearance: 'Tapa-olho, bigode encerado e chapéu de aba larga. O tapa-olho troca de lado.', personality: 'Generoso com histórias, econômico com a verdade.', goals: 'Terminar o contrato das caixas de carvão e sumir por um ano.', motivation: 'Percebeu tarde demais o que estava transportando.' },
    custom: [{ label: 'O que ele quer em troca', value: 'Que alguém suma com o nome dele dos registros da guarda.' }],
  },
  teodo: {
    kind: 'character', name: 'Irmão Teodo', category: 'NPC', summary: 'Cultista jovem que começou a fazer perguntas.', art: 'teodo', tags: ['culto'],
    fields: { age: '19', occupation: 'Noviço da Chama Silente', locationId: 'ruina', appearance: 'Capuz vermelho grande demais para ele.', personality: 'Assustado e sincero. Conta tudo se alguém for gentil primeiro.', goals: 'Sair vivo.', motivation: 'Prometeram paz. Ninguém falou em prisioneiros.' },
    secrets: [{ text: 'Foi Teodo quem roubou o mapa do arquivo, por ordem de cima.', clues: ['roubo', 'caio', 'mapaGal'], found: 's2' }],
  },
  ivo: {
    kind: 'character', name: 'Ivo Lanterna', category: 'NPC', summary: 'Faroleiro há quarenta anos. Sumiu na noite em que a luz se apagou.', art: 'ivo', tags: ['farol'],
    fields: { age: '68', occupation: 'Faroleiro', locationId: 'ruina', appearance: 'Capa amarela de chuva e barba branca de sal.', personality: 'Teimoso como pedra de cais.', history: 'Criou meia dúzia de crianças do porto, entre elas [[Nara Tovel]].', goals: 'Esconder que sabe encaixar a lente no altar.', motivation: 'Enquanto ele não falar, falta uma peça para o ritual.' },
    secrets: [{ text: 'Ivo está vivo, preso na segunda cela da ruína.', clues: ['diario', 'teodo'] }],
  },
  magda: {
    kind: 'character', name: 'Magda Bigorna', category: 'Aliado', summary: 'Ferreira e voz dos estivadores. Conserta portão, briga e casamento.', art: 'magda', tags: ['forjas'],
    fields: { age: '36', occupation: 'Ferreira', locationId: 'forjas', appearance: 'Faixa laranja no cabelo e avental chamuscado.', personality: 'Alta, franca e contagiante.', goals: 'Saber por que os estivadores estão sumindo.', motivation: 'O irmão dela trabalhava no turno da noite.' },
    custom: [{ label: 'Pode ajudar com', value: 'Ferramentas, abrigo e vinte pessoas com martelos.' }],
  },

  // ---------- locais ----------
  aster: { kind: 'location', name: 'Reino de Aster', category: 'Reino', summary: 'Monarquia costeira em declínio, à espera de um herdeiro que tem nove anos.', fields: { history: 'Enriqueceu com sal e vidro. As minas fecharam; o orgulho continuou.', features: 'Moedas com buraco no meio, casas de telha vermelha e respeito enorme pelo mar.' } },
  costa: { kind: 'location', name: 'Costa de Valmora', category: 'Região', parent: 'aster', summary: 'Meio dia de estrada entre o porto e o vulcão.', fields: { features: 'Neblina de manhã, cinza fina à tarde. Desde o farol apagado, os navios esperam a luz do dia.' } },
  valmora: { kind: 'location', name: 'Valmora', category: 'Cidade', parent: 'costa', summary: 'Porto movimentado ao pé do Monte Cinza. Oito mil pessoas e um segredo.', favorite: true, fields: { history: 'Fundada sobre galerias de mina que ninguém mais usa. Quase ninguém.', features: 'Muralha em meia-lua aberta para o mar, cinco cais e um sino para cada tipo de má notícia.' } },
  docas: { kind: 'location', name: 'Distrito das Docas', category: 'Distrito', parent: 'valmora', summary: 'Cais, cordas, peixe e gente que não faz pergunta.', tags: ['docas'], fields: { features: 'Lampiões de óleo de baleia. Três estão sempre apagados, e são sempre os mesmos.' } },
  taverna: { kind: 'location', name: 'O Arpão Quebrado', category: 'Estabelecimento', parent: 'docas', summary: 'Taverna de marinheiros, sopa boa e ponto de encontro do culto.', tags: ['docas', 'culto'], fields: { history: 'O arpão da parede quebrou no dente de uma baleia. A baleia aumenta a cada ano.', features: 'Lareira que nunca apaga. Uma chama pequena entalhada embaixo de cada mesa.' } },
  adega: {
    kind: 'location', name: 'Adega do Arpão', category: 'Sala', parent: 'taverna', summary: 'Barris, teias e uma parede que soa oca.', tags: ['culto'], fields: { features: 'O terceiro barril da esquerda está vazio e gira.' },
    secrets: [{ text: 'Atrás do barril há uma passagem para as galerias. Numa noite de caminhada, ela chega à ruína.', clues: ['mapaGal', 'chave', 'miko'] }],
  },
  quartel: { kind: 'location', name: 'Casa da Guarda', category: 'Construção', parent: 'docas', summary: 'Doze camas, seis guardas e um quadro cheio de nomes.', tags: ['guarda'], fields: { features: 'No quadro, os sumidos do mês. São sete.' } },
  breu: { kind: 'location', name: 'Rua do Breu', category: 'Outro', parent: 'docas', summary: 'O quarteirão que queimou e nunca foi reconstruído.', fields: { features: 'Alguém troca as flores da fonte toda semana.' } },
  mercado: { kind: 'location', name: 'Praça do Mercado', category: 'Distrito', parent: 'valmora', summary: 'Tudo se vende aqui, até silêncio.', fields: { features: 'Oito barracas em volta da fonte. A de tecido azul compra informação.' } },
  forjas: { kind: 'location', name: 'Rua das Forjas', category: 'Distrito', parent: 'valmora', summary: 'Martelos, carvão e a sede dos estivadores.', fields: { features: 'O carvão anda caro: alguém compra tudo.' } },
  alta: { kind: 'location', name: 'Cidade Alta', category: 'Distrito', parent: 'valmora', summary: 'Telhas azuis, vento limpo e portões.', tags: ['corte'] },
  palacio: { kind: 'location', name: 'Palácio da Regente', category: 'Construção', parent: 'alta', summary: 'Quatro torres e uma sala de audiências sempre cheia.', tags: ['corte'], fields: { features: 'As janelas para o vulcão foram cobertas com cortinas.' } },
  arquivo: { kind: 'location', name: 'Arquivo das Marés', category: 'Construção', parent: 'alta', summary: 'Trezentos anos de registros sob uma cúpula verde.', tags: ['arquivo'], fields: { features: 'A ala do vulcão está trancada por ordem da regente.' } },
  farol: {
    kind: 'location', name: 'Ilha do Farol', category: 'Construção', parent: 'costa', summary: 'A luz que guiava os navios. Apagada há cinco noites.', tags: ['farol'], fields: { features: 'Cama feita, sopa fria na mesa e o suporte da lente vazio.' },
    secrets: [{ text: 'O farol não quebrou: levaram a lente.', clues: ['farol', 'diario', 'yorgo'], found: 's3' }],
  },
  mata: { kind: 'location', name: 'Mata do Sal', category: 'Floresta', parent: 'costa', summary: 'Pinheiros brancos de maresia. As trilhas mudam com a neblina.', tags: ['mata'] },
  pousio: { kind: 'location', name: 'Pousio', category: 'Vila', parent: 'mata', summary: 'Seis casas, uma curandeira e o melhor pão da costa.', tags: ['mata'] },
  tresPedras: { kind: 'location', name: 'Três Pedras', category: 'Vila', parent: 'costa', summary: 'Vila de pastores que fecha as janelas quando vê gente de vermelho.', tags: ['culto'] },
  ruina: { kind: 'location', name: 'Ruína da Chama', category: 'Masmorra', parent: 'tresPedras', summary: 'Em cima, três pedras velhas. Embaixo, o templo.', favorite: true, tags: ['culto', 'eclipse'], fields: { history: 'Escavada pelos primeiros devotos depois da [[Primeira Erupção]].', features: 'O ar é quente e as paredes tremem de leve. Cada sala está marcada no mapa.' } },
  altar: { kind: 'location', name: 'Altar de Obsidiana', category: 'Sala', parent: 'ruina', summary: 'Uma ilha de pedra negra cercada de lava.', tags: ['culto', 'eclipse'], fields: { features: 'Dois encaixes vazios: um redondo, do tamanho de uma lente, e um estreito, do tamanho de uma lâmina.' } },
  monte: { kind: 'location', name: 'Monte Cinza', category: 'Outro', parent: 'costa', summary: 'O vulcão adormecido. Ronca há três semanas.', tags: ['eclipse'] },

  // ---------- organizações ----------
  chama: { kind: 'organization', name: 'Chama Silente', category: 'Culto', summary: 'Devotos do vulcão. Acreditam que o próximo fogo vai começar o mundo de novo.', art: 'chama', favorite: true, tags: ['culto'], fields: { goals: 'Despertar o [[Monte Cinza]] no eclipse.', resources: 'Cerca de quarenta devotos, as galerias, dinheiro da taverna e carvão, muito carvão.', headquartersId: 'ruina' } },
  coroa: { kind: 'organization', name: 'Coroa de Aster', category: 'Governo', summary: 'A regente, o conselho e muita cerimônia.', art: 'coroa', tags: ['corte'], fields: { goals: 'Manter a calma até o herdeiro crescer.', resources: 'Impostos, guardas e cartas bem escritas.', headquartersId: 'palacio' } },
  guarda: { kind: 'organization', name: 'Guarda do Porto', category: 'Governo', parent: 'coroa', summary: 'Poucos, mal pagos e do lado certo.', art: 'guarda', tags: ['guarda'], fields: { goals: 'Achar os desaparecidos.', resources: 'Seis guardas, dois botes e a confiança do bairro.', headquartersId: 'quartel' } },
  estivadores: { kind: 'organization', name: 'Guilda dos Estivadores', category: 'Guilda', summary: 'Se a guilda cruza os braços, a cidade não come.', art: 'estivadores', tags: ['forjas'], fields: { goals: 'Turno da noite com escolta, ou greve.', resources: 'Trezentos trabalhadores e um cofre.', headquartersId: 'forjas' } },
  bandeira: { kind: 'organization', name: 'Os Sem-Bandeira', category: 'Bando', summary: 'Contrabandistas com um código de honra escrito a lápis.', art: 'bandeira', tags: ['contrabando'], fields: { goals: 'Lucro sem sangue.', resources: 'Três barcos rápidos e todas as chaves erradas.', headquartersId: 'docas' } },

  // ---------- eventos (nesta ordem na linha do tempo) ----------
  erupcao: { kind: 'event', name: 'Primeira Erupção', category: 'Passado', summary: 'O Monte Cinza acordou durante um eclipse e enterrou a cidade antiga.', fields: { when: 'Há 300 anos', locationId: 'monte', consequences: 'Os sobreviventes fundaram Valmora. Alguns fundaram outra coisa.' } },
  incendio: { kind: 'event', name: 'Incêndio da Rua do Breu', category: 'Passado', summary: 'Um quarteirão inteiro queimou enquanto a água ia para os armazéns.', fields: { when: 'Há 22 anos', locationId: 'breu', consequences: 'Trinta e um mortos no registro. Um dos corpos nunca foi encontrado.' } },
  apagao: { kind: 'event', name: 'O farol se apaga', category: 'Passado', summary: 'Pela primeira vez em um século, a baía ficou escura.', tags: ['farol'], fields: { when: 'Cinco noites atrás', locationId: 'farol', consequences: 'Um navio encalhou e o faroleiro sumiu.' } },
  roubo: { kind: 'event', name: 'Roubo no Arquivo das Marés', category: 'Passado', summary: 'Alguém levou só um mapa e deixou cera vermelha na janela.', tags: ['arquivo'], fields: { when: 'Três noites atrás', locationId: 'arquivo', consequences: 'O culto agora conhece todas as galerias.' } },
  sumicos: { kind: 'event', name: 'Desaparecimentos nas docas', category: 'Em andamento', summary: 'Sete pessoas em um mês, sempre no turno da noite.', tags: ['docas'], fields: { when: 'Agora', locationId: 'docas', consequences: 'A cada sessão sem resposta, some mais alguém.' } },
  festival: { kind: 'event', name: 'Festival das Redes', category: 'Planejado', summary: 'A cidade inteira na praça, com música e pouca guarda.', fields: { when: 'Daqui a 9 dias', locationId: 'mercado', consequences: 'A melhor noite do ano para levar uma lente até as galerias.' } },
  eclipse: { kind: 'event', name: 'O Eclipse Rubro', category: 'Futuro', summary: 'A noite do ritual.', favorite: true, tags: ['eclipse'], fields: { when: 'Daqui a 30 dias', locationId: 'monte', consequences: 'Com a adaga e a lente no altar, o vulcão acorda.' } },
  cinzas: { kind: 'event', name: 'A cidade sob as cinzas', category: 'Futuro', summary: 'O que acontece se ninguém fizer nada.', tags: ['eclipse'], fields: { when: 'Daqui a 31 dias', locationId: 'valmora', consequences: 'Valmora vira lenda. A próxima campanha começa trezentos anos depois.' } },

  // ---------- objetos ----------
  adaga: { kind: 'item', name: 'Adaga de Obsidiana', category: 'Artefato', summary: 'Uma das duas chaves do ritual. Está sempre morna.', art: 'adaga', tags: ['culto', 'eclipse'], fields: { ownerId: 'lira', properties: 'Não perde o fio. Quem a segura sonha com fumaça.' } },
  lente: {
    kind: 'item', name: 'Lente do Farol', category: 'Artefato', summary: 'Um olho de vidro do tamanho de uma roda de carroça.', art: 'lente', tags: ['farol', 'eclipse'], fields: { ownerId: 'yorgo', properties: 'Junta qualquer luz num fio. Quebra se cair, e só existe uma.' },
    secrets: [{ text: 'A lente concentra a luz do eclipse na cratera. Sem ela não há ritual.', clues: ['diario', 'caio', 'altar'] }],
  },
  diario: { kind: 'item', name: 'Diário de Ivo', category: 'Documento', summary: 'As últimas páginas têm pressa.', art: 'diario', tags: ['farol'], fields: { ownerId: 'nara', properties: '"Vieram perguntar da lente outra vez. A moça da taverna veio junto, sem o avental."' } },
  mapaGal: { kind: 'item', name: 'Mapa das Galerias', category: 'Documento', summary: 'As minas velhas sob a cidade, com uma linha nova a tinta vermelha.', tags: ['arquivo', 'culto'], fields: { ownerId: 'teodo', properties: 'A linha vermelha começa numa adega.' } },
  chave: { kind: 'item', name: 'Chave de Ferro Negro', category: 'Chave', summary: 'Pesada demais para a porta que ela diz abrir.', art: 'chave', tags: ['culto'], fields: { ownerId: 'tico', properties: 'Caiu do bolso de um encapuzado na briga da taverna. Abre as celas da ruína.' } },
  cofre: { kind: 'item', name: 'Cofre dos Estivadores', category: 'Tesouro', summary: 'Economias da guilda e um recibo que não devia estar ali.', tags: ['forjas', 'corte'], fields: { ownerId: 'magda', properties: 'O recibo tem o selo da regente e a palavra "carvão".' } },

  // ---------- missões ----------
  ritual: { kind: 'quest', name: 'Impedir o ritual', category: 'Principal', summary: 'O culto precisa de duas chaves e de uma noite. Tirar uma delas já basta.', favorite: true, tags: ['eclipse'], fields: { giverId: 'caio', reward: 'Uma cidade inteira para voltar', steps: '1. Descobrir quem lidera a [[Chama Silente]]\n2. Achar o caminho das galerias\n3. Recuperar a lente ou a adaga\n4. Chegar ao altar antes do eclipse' } },
  faroleiro: { kind: 'quest', name: 'Encontrar o faroleiro', category: 'Pessoal', summary: 'Nara não vai embora sem Ivo.', tags: ['farol'], fields: { giverId: 'nara', reward: 'O farol aceso de novo', steps: '1. Ler o [[Diário de Ivo]] até o fim\n2. Seguir quem pergunta da lente\n3. Abrir a segunda cela' } },
  desaparecidos: { kind: 'quest', name: 'Os sete das docas', category: 'Secundária', summary: 'Doran tem sete nomes no quadro e nenhum guarda sobrando.', tags: ['docas'], fields: { giverId: 'doran', reward: 'Favor da guarda e passe livre no porto', steps: '1. Ouvir [[Miko]]\n2. Vigiar o turno da noite\n3. Descobrir para onde vão as carroças' } },
  divida: { kind: 'quest', name: 'A dívida de Tico', category: 'Pessoal', summary: 'Yorgo aceita um favor no lugar do dinheiro. Isso é pior.', tags: ['contrabando'], fields: { giverId: 'yorgo', reward: 'Dívida perdoada e uma carona de barco', steps: '1. Entrar na [[Casa da Guarda]]\n2. Apagar um nome do registro\n3. Decidir se conta a Doran' } },
  ladrao: { kind: 'quest', name: 'Quem roubou o arquivo?', category: 'Concluída', summary: 'Foi Teodo. O grupo descobriu pela cera e o deixou ir.', tags: ['arquivo'], fields: { giverId: 'caio', reward: 'Acesso à ala proibida' } },
  carga: { kind: 'quest', name: 'Escoltar o carvão', category: 'Falhou', summary: 'A carroça sumiu entre a praça e as forjas.', tags: ['forjas'], fields: { giverId: 'magda', reward: 'Nada, desta vez' } },

  // ---------- anotações ----------
  pistas: {
    kind: 'note', name: 'Pistas sobre o culto', category: 'Pista', summary: 'O que está ao alcance dos jogadores agora.', tags: ['culto'],
    content: `# O que os jogadores podem descobrir
- Símbolo de chama embaixo das mesas de [[O Arpão Quebrado]]
- [[Miko]] viu encapuzados carregando carvão
- [[Yorgo Casco]] transportou uma caixa redonda, "frágil como a minha paciência"
- **Se apertarem:** [[Irmão Teodo]] conta onde fica a ruína

## O que eles já sabem
- O ladrão do arquivo usava cera vermelha
- O farol não quebrou: falta a [[Lente do Farol]]`,
  },
  teorias: {
    kind: 'note', name: 'Teorias da mesa', category: 'Teoria', summary: 'O que os jogadores acham que está acontecendo. Uma delas é melhor que a minha.',
    content: `- **Ana:** a regente mandou apagar o farol.
- **Rafa:** o capitão está escondendo alguma coisa na gaveta. *(Está mesmo.)*
- **Lu:** o eclipse e a primeira erupção caíram no mesmo dia. *(Certíssima.)*
- **Dani:** a dona da taverna é legal demais. *(Socorro.)*

> Se uma teoria for melhor que o plano, use a teoria.`,
  },
  rumores: {
    kind: 'note', name: 'Rumores da taverna', category: 'Mundo', summary: 'Oito frases soltas para jogar na mesa quando faltar assunto.', tags: ['docas'],
    content: `- "O peixe anda vindo cozido." *(verdade)*
- "Tem luz na [[Ruína da Chama]]." *(verdade)*
- "A regente vendeu a lente para pagar o festival." *(mentira)*
- "O farol é assombrado pelo primeiro faroleiro." *(mentira, mas Ivo contava)*
- "Quem dorme na [[Rua do Breu]] acorda com cheiro de fumaça." *(verdade)*
- "O Sem Pressa atracou de noite, sem lanterna." *(verdade)*
- "Sarima tem duzentos anos." *(ninguém sabe)*
- "Estão pagando bem por carvão." *(verdade)*`,
  },
  noite: {
    kind: 'note', name: 'Uma noite nas docas', category: 'Planejamento', summary: 'Role um dado de seis lados ou escolha o que combinar.', tags: ['docas'],
    content: `- **1.** Uma carroça sem lanterna. O cocheiro não responde.
- **2.** [[Miko]] pede ajuda para descer de um telhado.
- **3.** Dois guardas discutem se vale a pena continuar guarda.
- **4.** Um estivador conta passos na frente de um armazém. Faltam nove.
- **5.** Cinza começa a cair, bem fina. Dura um minuto.
- **6.** Alguém de capuz deixa cair uma vela vermelha e corre.`,
  },
  costumes: {
    kind: 'note', name: 'Costumes de Valmora', category: 'Mundo', summary: 'Detalhes pequenos que fazem a cidade parecer viva.',
    content: `- Ninguém assobia no cais: chama vento.
- A primeira moeda do dia vai para o mar.
- Cumprimento comum: "Maré boa." Resposta: "E luz no farol." Desde o apagão, a resposta virou silêncio.
- No [[Festival das Redes]], cada família amarra um nó por quem perdeu no ano.`,
  },
  final: {
    kind: 'note', name: 'Três finais possíveis', category: 'Segredo', summary: 'Para onde a história pode ir.', tags: ['eclipse'],
    content: `# Ninguém chega a tempo
[[A cidade sob as cinzas]]. Vira o prólogo da próxima campanha.

# O grupo quebra a lente
O ritual falha, o farol nunca mais acende e a cidade precisa aprender a viver no escuro.

# Doran fala com a irmã
Se os jogadores juntarem os dois antes do altar, [[Lira Vensk]] hesita. Dê a cena aos jogadores e não role nada.`,
  },
};

/** [de, tipo de ligação, para, rótulo próprio]. Tipo vazio = só o rótulo. */
export const LINKS: [string, string, string, string?][] = [
  ['lira', 'lidera', 'chama'], ['lira', 'parente de', 'doran', 'irmã de (segredo)'], ['lira', 'amigo de', 'miko', 'protege em segredo'],
  ['doran', 'lidera', 'guarda'], ['doran', 'aliado de', 'miko'], ['doran', 'rival de', 'odila', 'discorda de'], ['doran', 'participou de', 'incendio'],
  ['odila', 'lidera', 'coroa'], ['odila', 'deve favor a', 'yorgo'], ['caio', 'inimigo de', 'chama'], ['caio', 'aliado de', 'isolde'],
  ['sarima', 'parente de', 'teodo', 'avó de'], ['teodo', 'trabalha para', 'chama'], ['teodo', 'participou de', 'roubo'],
  ['yorgo', 'lidera', 'bandeira'], ['yorgo', 'trabalha para', 'chama', 'transporta para'], ['magda', 'lidera', 'estivadores'], ['magda', 'amigo de', 'bento'],
  ['ivo', 'amigo de', 'nara', 'criou'], ['ivo', 'inimigo de', 'chama', 'prisioneiro de'], ['ivo', 'participou de', 'apagao'],
  ['nara', 'aliado de', 'bento'], ['nara', 'aliado de', 'isolde'], ['nara', 'aliado de', 'tico'], ['bento', 'amigo de', 'doran', 'serviu com'],
  ['tico', 'deve favor a', 'yorgo'], ['miko', 'espiona', 'taverna'], ['chama', 'espiona', 'arquivo'], ['chama', 'participou de', 'sumicos', 'está por trás de'],
  ['chama', 'participou de', 'eclipse', 'prepara'], ['estivadores', 'rival de', 'coroa'], ['bandeira', 'rival de', 'guarda'],
  ['eclipse', '', 'cinzas', 'pode causar'], ['erupcao', '', 'eclipse', 'se repete em'],
  ['adaga', '', 'altar', 'encaixa em'], ['lente', '', 'altar', 'encaixa em'], ['ritual', '', 'eclipse', 'antes de'], ['desaparecidos', '', 'sumicos', 'investiga'], ['faroleiro', '', 'ivo', 'procura'],
  ['ladrao', '', 'roubo', 'investiga'], ['carga', '', 'estivadores', 'para'], ['divida', '', 'tico', 'sobre'],
  ['chama', 'citado em', 'pistas'], ['nara', 'citado em', 'teorias'], ['taverna', 'citado em', 'rumores'], ['docas', 'citado em', 'noite'], ['valmora', 'citado em', 'costumes'], ['cinzas', 'citado em', 'final'], ['valmora', 'citado em', 'guia'],
];

type Item = [SessionItem['kind'], string, SessionItem['status']];
export interface DraftSession { key: string; title: string; day: number; done?: boolean; items: Item[]; prep?: string; notes?: string; summary?: string; highlights?: string; scene: string[] }
/** day: dias a partir de hoje. */
export const SESSIONS: DraftSession[] = [
  {
    key: 's1', title: 'Chegada a Valmora', day: -21, done: true,
    items: [['objective', 'Reunir o grupo no cais', 'done'], ['event', 'O navio quase bate nas pedras: não há farol', 'done'], ['objective', 'Apresentar Doran e Miko', 'done'], ['event', 'Briga na taverna', 'done']],
    prep: 'Começar no escuro, com o barulho das ondas. Só depois descrever a cidade.',
    notes: '- [20:14] Rafa quis carregar a bagagem de todo mundo\n- [20:52] Tico achou a chave no chão e não contou a ninguém\n- [21:40] A taverneira separou a briga com uma frase. Eles a adoraram.',
    summary: 'O grupo desembarcou às cegas, com o farol apagado. [[Miko]] os levou até [[O Arpão Quebrado]], onde três encapuzados puxaram briga e fugiram. O [[Capitão Doran Vensk]] chegou tarde, pediu desculpas e ofereceu trabalho.',
    highlights: '- Tico ficou com a [[Chave de Ferro Negro]]\n- Nara soube que [[Ivo Lanterna]] sumiu', scene: ['nara', 'bento', 'isolde', 'tico', 'miko', 'taverna', 'doran', 'chave'],
  },
  {
    key: 's2', title: 'Cera na janela', day: -14, done: true,
    items: [['objective', 'Investigar o arquivo', 'done'], ['event', 'Perseguição pelos telhados', 'done'], ['event', 'Audiência com a regente', 'postponed']],
    summary: 'O [[Mestre Caio Brandt]] contratou o grupo para achar o ladrão do [[Mapa das Galerias]]. A cera na janela levou a [[Irmão Teodo]], que chorou, contou que recebia ordens e implorou para ir embora. Deixaram.',
    notes: '- [20:30] Isolde achou o próprio cálculo na ala proibida, com a letra de outra pessoa\n- [21:55] Votação: soltar Teodo. 3 a 1',
    highlights: '- Teodo está solto e deve uma ao grupo\n- A regente mandou trancar a ala do vulcão', scene: ['caio', 'teodo', 'arquivo', 'mapaGal', 'roubo'],
  },
  {
    key: 's3', title: 'A ilha sem luz', day: -7, done: true,
    items: [['objective', 'Ir até o farol', 'done'], ['event', 'Tempestade na travessia', 'done'], ['objective', 'Achar o diário', 'done'], ['event', 'Escoltar a carroça de carvão', 'postponed']],
    summary: 'De bote até a [[Ilha do Farol]]. Mesa posta, sopa fria e nenhum sinal de luta. O suporte da lente estava vazio, com marcas de corda. Nara achou o [[Diário de Ivo]] dentro do colchão.',
    notes: '- [21:10] Todo mundo em silêncio quando li a última página\n- [21:48] Dani desconfia da taverneira. Disfarcei.',
    highlights: '- A lente foi roubada, não quebrada\n- Enquanto isso, a carroça de Magda sumiu', scene: ['farol', 'diario', 'nara', 'lente', 'apagao'],
  },
  {
    key: 's4', title: 'Sombras nas docas', day: 7,
    items: [['objective', 'Mostrar o símbolo da chama embaixo da mesa', 'planned'], ['event', 'Miko chega correndo: sumiu mais um', 'planned'], ['event', 'Seguir a carroça de carvão até a taverna', 'planned'], ['objective', 'Achar a passagem na adega', 'planned'], ['event', 'Emboscada de cultistas, se fizerem barulho', 'planned']],
    prep: '# Antes de jogar\n- Abrir o mapa da cidade com o grupo nas docas\n- Separar a tabela [[Uma noite nas docas]]\n\n# Se travarem\n- [[Miko]] sabe qual barril gira. Cobra dois pães doces.\n\n# Lembrar\n- [[Lira Vensk]] é gentil a noite toda. Que doa depois.',
    scene: ['docas', 'taverna', 'adega', 'miko', 'lira', 'yorgo', 'sumicos', 'chama'],
  },
  {
    key: 's5', title: 'O que há debaixo das pedras', day: 14,
    items: [['objective', 'Atravessar as galerias', 'planned'], ['objective', 'Encontrar Ivo na segunda cela', 'planned'], ['event', 'Teodo escolhe um lado', 'planned']],
    prep: 'Usar o mapa da ruína. A chave de Tico abre as celas: esperar alguém lembrar.', scene: ['ruina', 'ivo', 'teodo', 'chave', 'altar'],
  },
  { key: 's6', title: 'Festival das Redes', day: 21, items: [['event', 'A praça lotada', 'planned'], ['objective', 'Impedir que a lente saia da cidade', 'planned']], prep: 'Convite para a [[Regente Odila]] aparecer em pessoa.', scene: ['mercado', 'festival', 'odila', 'lente'] },
];

export interface DraftPin { x: number; y: number; color: string; look: MapPin['look']; entity?: string; map?: string; label?: string; note?: string; known?: MapPin['known'] }
export interface DraftMap { key: string; art: string; name: string; description: string; location: string; scale: { units: number; label: string; px: number }; pins: DraftPin[] }
const BLUE = '#2f6ea8', GOLD = '#d9a648', RED = '#b03a3a', PLUM = '#8a5a83', SEA = '#2f8f8b', GREEN = '#4a8347', COAL = '#33373d', BONE = '#ece4d6', LEATHER = '#7a5a3c', PURPLE = '#6d5bb0';
const step = (x: number, y: number, n: number, note: string): DraftPin => ({ x, y, color: COAL, look: { shape: 'circulo', text: String(n), size: 'p' }, note });
const room = (x: number, y: number, t: string, label: string, note: string, more: Partial<DraftPin> = {}): DraftPin => ({ x, y, color: LEATHER, look: { shape: 'circulo', text: t }, label, note, known: 'mestre', ...more });

export const MAPS: DraftMap[] = [
  {
    key: 'costa', art: 'mapa-exemplo', name: 'Costa de Valmora', location: 'costa', scale: { units: 10, label: 'km', px: 250 },
    description: 'A região em volta de [[Valmora]]. O marcador da cidade e o da ruína abrem outros mapas. Os números seguem o rastro das carroças de carvão.',
    pins: [
      { x: 0.448, y: 0.6, color: BLUE, look: { shape: 'escudo', icon: 'castelo', size: 'g' }, entity: 'valmora', map: 'cidade', known: 'foi', note: 'Abra o mapa da cidade por aqui.' },
      { x: 0.162, y: 0.575, color: BONE, look: { shape: 'icone', icon: 'misterio', size: 'g' }, entity: 'farol', known: 'foi', note: 'Sem luz há cinco noites.' },
      { x: 0.79, y: 0.15, color: RED, look: { shape: 'losango', icon: 'fogo', size: 'g' }, entity: 'eclipse', known: 'ouviu', note: 'O ritual aponta para cá.' },
      { x: 0.755, y: 0.6, color: PLUM, look: { shape: 'bandeira', icon: 'ruina' }, entity: 'ruina', map: 'galerias', known: 'mestre', note: 'Por fora, três pedras. Este marcador abre o mapa de baixo.' },
      { x: 0.463, y: 0.365, color: GREEN, look: { shape: 'alfinete', icon: 'curandeiro' }, entity: 'pousio', known: 'ouviu' },
      { x: 0.545, y: 0.215, color: GREEN, look: { shape: 'icone', icon: 'floresta' }, entity: 'mata' },
      { x: 0.662, y: 0.585, color: GOLD, look: { shape: 'alfinete', icon: 'casa' }, entity: 'tresPedras', known: 'ouviu' },
      { x: 0.336, y: 0.6, color: SEA, look: { shape: 'icone', icon: 'navio' }, entity: 'yorgo', label: 'O Sem Pressa', note: 'O barco de [[Yorgo Casco]] espera a noite.' },
      { x: 0.647, y: 0.93, color: BONE, look: { shape: 'icone', icon: 'caveira' }, label: 'Ilhota dos Afogados', known: 'ouviu', note: 'Marcador sem ficha: serve para anotar uma ideia antes de virar alguma coisa.' },
      step(0.535, 0.637, 1, 'Rodas fundas na estrada: carroça pesada, indo para longe da cidade.'), step(0.6, 0.612, 2, 'Pó de carvão, ainda fresco.'), step(0.712, 0.54, 3, 'Aqui o rastro entra no mato, na direção das pedras.'),
    ],
  },
  {
    key: 'cidade', art: 'mapa-valmora', name: 'Cidade de Valmora', location: 'valmora', scale: { units: 200, label: 'm', px: 200 },
    description: 'Da água para dentro: docas, mercado, forjas ao sul e a [[Cidade Alta]] ao norte.',
    pins: [
      { x: 0.35, y: 0.7, color: GOLD, look: { shape: 'alfinete', icon: 'taverna', size: 'g' }, entity: 'taverna', known: 'foi', note: 'A adega fica embaixo. [[Lira Vensk]] atende até tarde.' },
      { x: 0.341, y: 0.47, color: BLUE, look: { shape: 'escudo', icon: 'guarda' }, entity: 'quartel', known: 'foi' },
      { x: 0.5375, y: 0.553, color: GOLD, look: { shape: 'circulo', icon: 'loja' }, entity: 'mercado', known: 'foi' },
      { x: 0.744, y: 0.387, color: PURPLE, look: { shape: 'escudo', icon: 'coroa', size: 'g' }, entity: 'palacio', known: 'ouviu' },
      { x: 0.619, y: 0.324, color: SEA, look: { shape: 'alfinete', icon: 'livro' }, entity: 'arquivo', known: 'foi', note: 'Cera vermelha na terceira janela.' },
      { x: 0.706, y: 0.722, color: '#c8613c', look: { shape: 'alfinete', icon: 'oficina' }, entity: 'forjas', known: 'ouviu' },
      { x: 0.41, y: 0.8, color: COAL, look: { shape: 'icone', icon: 'fantasma' }, entity: 'breu', note: 'Alguém troca as flores toda semana.' },
      { x: 0.466, y: 0.394, color: BONE, look: { shape: 'circulo', icon: 'agua' }, label: 'Santuário da Maré', note: 'Bom lugar para um encontro discreto.' },
      { x: 0.291, y: 0.6, color: PLUM, look: { shape: 'circulo', photo: true, size: 'g' }, entity: 'miko', known: 'foi', note: 'Costuma ficar por aqui no fim da tarde.' },
      { x: 0.141, y: 0.56, color: PLUM, look: { shape: 'circulo', photo: true, size: 'g' }, entity: 'yorgo', known: 'ouviu', note: 'A bordo do Sem Pressa.' },
      { x: 0.302, y: 0.785, color: RED, look: { shape: 'losango', icon: 'alerta', size: 'p' }, entity: 'sumicos', note: 'Onde o último foi visto.' },
    ],
  },
  {
    key: 'galerias', art: 'mapa-ruina', name: 'Ruína da Chama', location: 'ruina', scale: { units: 1.5, label: 'm', px: 40 },
    description: 'O templo sob as três pedras. Cada letra é uma sala: clique para ler o que há nela.',
    pins: [
      room(0.165, 0.77, 'A', 'Escadaria', 'Trinta degraus. O décimo segundo range e avisa quem está embaixo.'),
      room(0.425, 0.71, 'B', 'Salão dos Ecos', 'Qualquer palavra volta três vezes. Sussurrar é pior.'),
      room(0.345, 0.385, 'C', 'Celas', 'Três celas, seis prisioneiros. A [[Chave de Ferro Negro]] serve nas três.'),
      { x: 0.397, y: 0.245, color: PLUM, look: { shape: 'circulo', photo: true, size: 'g' }, entity: 'ivo', known: 'mestre', note: 'Segunda cela.' },
      room(0.675, 0.69, 'D', 'O Poço', 'Sem fundo à vista. Uma corda nova desce até uma prateleira com comida.'),
      room(0.655, 0.5, 'E', 'Câmara das Runas', 'Pisar no círculo acende as tochas da sala ao lado.'),
      { x: 0.8675, y: 0.413, color: RED, look: { shape: 'losango', icon: 'fogo', size: 'g' }, entity: 'altar', known: 'mestre', note: 'A ponte só desce com a palavra certa. [[Velha Sarima]] sabe qual é.' },
      { x: 0.375, y: 0.86, color: GOLD, look: { shape: 'bandeira', icon: 'porta' }, entity: 'adega', known: 'mestre', label: 'Passagem para a adega', note: 'Uma noite de caminhada pelas minas velhas.' },
    ],
  },
];
/** Onde o grupo parou: no cais, ao lado da taverna. */
export const PARTY = { map: 'cidade', x: 0.262, y: 0.69 };
