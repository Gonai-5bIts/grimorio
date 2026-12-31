# Grimório

**Testar online:** https://gonai-5bits.github.io/grimorio/

Gerenciador de campanhas de RPG para mestres, independente de sistema. Roda inteiro no navegador, sem servidor nem login.

## Rodar

```
npm install
npm run dev      # desenvolvimento
npm run build    # gera dist/ (abre de qualquer pasta, base relativa)
npm test         # testes da camada de dados
```

## O que tem

- **Tela inicial**: continua da última campanha aberta, com a constelação dela (cada ponto é um elemento, cada linha uma ligação; clicar abre a ficha), busca pelo nome em todas as campanhas, capa de cada cartão à escolha (imagem própria ou GIF animado de até 6 MB, mapa ou constelação, com enquadramento) e Configurações: tema (claro, escuro, do sistema), animações (completas, discretas, desligadas), cópias de segurança e ajuda.
- **Campanhas** independentes, com um exemplo completo que já vem na primeira visita ("As Cinzas de Valmora"); excluído, volta por Configurações › Ajuda.
- **Elementos**: personagens, locais, organizações, eventos, objetos, missões e anotações. Cada um tem ficha com imagem, categoria, campos do tipo, campos personalizados (com opção de segredo), segredos do mestre, tags, favoritos e conexões.
- **Mapa mental** (React Flow): criar, arrastar, conectar, nomear o tipo da relação, renomear no próprio nó, filtrar por tipo/tag, destacar, reorganizar, zoom e minimapa. Clicar num nó abre a ficha ao lado sem sair do mapa.
- **Relacionamentos** com tipos personalizados por campanha (cor, rótulo). Campos de referência (ex.: localização atual) e hierarquia aparecem como ligações tracejadas.
- **Locais e organizações** com hierarquia (sem ciclos).
- **Anotações** em markdown simples com links `[[Nome do elemento]]`.
- **Sessões**: objetivos e eventos planejados (planejado/realizado/adiado), preparação, vínculos, resumo, destaques e "trazer pendências" da sessão anterior.
- **Linha do tempo** dos eventos, em ordem manual (setas), com filtro por categoria.
- **Modo mesa**: roteiro da sessão com status, registro ao vivo com hora, elementos em cena e consulta rápida. Os segredos ficam cobertos até um toque, com botão Revelar ao lado. A ficha abre para leitura (só o preenchido, segredos no topo) e Encerrar leva ao resumo, que pode começar pelo registro ao vivo.
- **Iniciativa** (no Modo mesa, sem regra de sistema): monta a ordem com os personagens em cena ou com nomes soltos, arruma pelo número (maior ou menor primeiro), conta as rodadas e mostra de quem é a vez. Cada um tem uma anotação livre (vida, condição) e pode ficar fora sem sair da lista. Fica guardada na sessão e vai junto no arquivo da campanha. No celular, a vez e o botão Próximo ficam presos no alto, em qualquer aba.
- **Desfazer/refazer** (Ctrl+Z / Ctrl+Y ou botões no topo), incluindo exclusões com tudo que elas levaram junto. Dentro de um campo de texto vale o desfazer do próprio campo.
- **Imprimir / PDF** da ficha pelo botão de impressora (em tablet, dentro dos três pontos).
- **Lembrete de exportação** quando a campanha mudou e a última cópia tem mais de 7 dias.
- **Links `[[Nome]]`** em qualquer texto (digite `[[` para escolher o elemento). Cada ficha mostra onde ela é **citada**, e renomear um elemento atualiza os links.
- **Segredos a descobrir**: cada segredo liga a pistas (regra das 3 pistas: aviso quando tem menos de 3) e é marcado como revelado na sessão em que saiu. A sessão e o modo mesa mostram os segredos do que está em cena, com botão Revelar; a visão geral mostra quantos já foram revelados.
- **Levar para outro aparelho**: no celular, Enviar abre o compartilhar (WhatsApp, Drive, e-mail) com a campanha dentro. Ao importar uma que já existe, o app diz qual é a mais nova e pergunta: usar a do arquivo (com backup da atual e volta em um toque), ficar com as duas ou não trazer. Não junta duas versões mudadas ao mesmo tempo.
- **No celular**: barra embaixo com Visão geral, Mesa, Sessões, Mapas e Menu. O Voltar do aparelho fecha o que está na frente (ficha, menu, janela, ferramenta do mapa) antes de trocar de tela, e cada tela volta no ponto em que estava. O Modo mesa vira quatro abas (Roteiro, Registro, Em cena, Consulta) e pode manter a tela acesa; a ficha preenchida abre para ler, com os segredos cobertos; as bibliotecas mostram uma linha por ficha, com os filtros num botão; e a Visão geral começa pela próxima sessão. Nos mapas: segure um marcador para mudá-lo de lugar (com Desfazer), tocar onde há dois juntos aproxima sozinho, Medir fica numa faixa com o total e, com o aparelho deitado, as ferramentas vão para a lateral. O mapa mental abre legível, onde a pessoa parou, e Ligar conecta duas fichas com dois toques.
- **Mapas**: guarde links de onde o mapa mora (Inkarnate, Drive, wiki…) e/ou envie a imagem (arrastar, colar ou escolher; até 4096 px). Na imagem: zoom, arrastar, tela cheia, marcadores que abrem a ficha, mostram o elemento no mapa mental (com volta ao mesmo ponto) ou levam a outro mapa (reino › cidade › taverna), aparência própria (6 formatos, 51 ícones, texto, foto da ficha, cor livre, 3 tamanhos e modelos salvos), colocação em sequência, "Como usar" dentro da tela, lista de marcadores com busca, lista de quem ainda está fora do mapa (um a um ou em sequência), filtro por tipo, etiqueta e pelo que o grupo sabe, "O grupo está aqui" (um por campanha, com atalho no Modo mesa), régua com escala própria. Links só `http(s)`; prévias de imagem externa só carregam ao clicar.
- **Viagem nos mapas**: em Medir, marque um caminho com quantas paradas quiser e veja a distância e o tempo por ritmo (a pé, a cavalo, os seus), ou o alcance: tudo que fica até certa distância de um ponto.
- **Busca global** (Ctrl+K) por nome, texto, campos e `#tag`, com filtros por tipo e favoritos.
- **Dados**: IndexedDB com salvamento automático, backups internos (ao abrir a campanha, a cada 10 min, ao sair e antes de exclusões e trocas; últimos 10, até 40 MB por campanha), cópia automática numa pasta do computador (navegadores com File System Access; um arquivo por dia, os 7 últimos de cada campanha), exportação/importação JSON de uma ou todas as campanhas. Importar cria IDs novos e confere cada campo do arquivo. Arquivos feitos por uma IA são aceitos em formatos parecidos (nomes no lugar de ids, campos em inglês, segredo em texto, vírgula sobrando), e um relatório mostra o que foi ajustado e o que ficou de fora.
- **Instalável e offline**: o site publicado vira app (menu do navegador › Instalar) e abre sem internet. Falta de espaço no navegador gera aviso claro em vez de falhar calado.

## Arquitetura

| Pasta | Conteúdo |
|---|---|
| `src/db` | Tipos, Dexie (IndexedDB), repositório com regras (exclusão em cascata, ciclos), importação/exportação/backup, exemplo |
| `src/lib` | Configuração dos tipos, roteador por hash, estado de interface (zustand), autosave, contexto da campanha, busca, markdown |
| `src/components` | Shell, ficha (gaveta com pilha de navegação), seletores, diálogos, componentes base |
| `src/pages` | Campanhas, Visão geral, Biblioteca, Mapa mental, Mapas, Sessões, Busca, Configurações |

As telas leem o banco com consultas reativas (`useLiveQuery`): editar algo em um lugar atualiza todos os outros.

## Decisões e premissas

- Todos os tipos de elemento ficam numa tabela só (`entities`, com `kind`); anotações se ligam a elementos por relacionamento ("sobre").
- Tags são texto livre por elemento.
- Os dados ficam só neste navegador. Limpar os dados do site apaga tudo: exporte o JSON com frequência.
- Imagens são reduzidas (até 640 px, WebP) e guardadas numa tabela própria (`images`), para que editar um texto não releia todas as imagens. No arquivo exportado elas continuam dentro de cada elemento. A importação só aceita imagens embutidas (`data:image/…`), nunca links externos.
- Banco com migrações versionadas (`src/db/db.ts`); o service worker é gerado no build com a lista exata dos arquivos (`pwa/sw-template.js`).
- O mapa mental é desenhado a partir das ligações (`src/lib/mindmap.ts`): o elemento mais ligado no centro e os ramos em volta. Elementos novos entram perto do que está ligado a eles.
- A importação passa por três passos: leitura tolerante (`src/lib/loose-json.ts`), conserto com anotações (`src/db/repair.ts`) e validação (`validateExport`). Campo novo no banco precisa entrar nos dois últimos.
- No mapa mental, as ligações mais curtas que mantêm tudo conectado ficam fortes; as outras ficam claras até passar o mouse ou selecionar um elemento.
- **Completar com uma IA** (Configurações da campanha): Exportar para IA baixa um `.txt` só com os textos, sem imagens, mapas nem posições. A IA devolve só o que mudou, como arquivo ou colado, e o app mostra o antes e o depois de cada ficha antes de aplicar. O que não veio continua como está, vazio não apaga, e o que você mudou aqui depois de exportar é preservado se ela não mexeu no mesmo campo. Só junta no navegador de onde o arquivo saiu.
- O arquivo exportado abre com `guiaParaIA` (instruções) e `mapaMental` (a árvore: `centro`, `ramos`, `ligacao`). Na importação, um arquivo sem posições, com `"posicoes": "automaticas"` ou com um tipo por coluna tem o mapa montado na hora. Restaurar um backup interno nunca muda posições.
