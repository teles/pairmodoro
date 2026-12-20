# Pairmodoro

Pomodoro em grupo, no mesmo relógio. Alguém cria uma sala, manda o link, e de 2 a 8 pessoas
focam juntas: o foco é silencioso, a pausa abre o chat, e no fim a sala mostra o que cada um fez.
Não precisa de cadastro.

Uma sala tem dois tamanhos de sessão:

- **Sessão curta:** 1 foco de 25 min e 1 pausa de 5 min (30 min).
- **Sessão longa:** 4 focos de 25 min, com pausas de 5 min e a última de 15 min (2 h 10).

A sessão termina quando a última pausa zera, e aí aparece o resumo. As mensagens do chat valem
para a sessão inteira: no foco elas continuam à vista, só para leitura, e se escreve de novo na
pausa. Quem liga os avisos recebe uma notificação do navegador quando o foco e a pausa acabam,
se a aba não estiver à vista. Isso funciona com a aba aberta em segundo plano; com ela fechada,
quem avisa é o servidor, por push (veja abaixo). No iPhone, só com o site adicionado à tela de
início.

O botão "Ajustes" da sala junta o que vale só para quem está olhando: som ambiente (lo-fi, chuva,
café ou ruído marrom, com volume), sinais sonoros nas viradas de fase, avisos do navegador e tema
(claro, escuro ou o do sistema). O som ambiente toca na antessala e no foco, silencia nas pausas
e volta sozinho no foco seguinte. O lo-fi (seis faixas de HoliznaCC0) e a chuva (gravada por
Ylmir) são gravações em domínio público, CC0 1.0, guardadas no próprio site em `public/audio/`.
Café e ruído marrom são gerados no navegador (`src/room/ambient-render.ts`, calculado num worker
para a tela não travar). Nada vem de serviço de fora. Fora da sala, o tema fica num botão ao lado
dos idiomas.

O ícone da aba acompanha o relógio: o tomate vai enchendo de baixo para cima conforme a fase
passa, vermelho no foco, laranja na pausa e cinza com o foco pausado. Dá para ver o tempo sem
voltar para a aba (`src/room/favicon.ts`, desenhado no navegador).

Quem chega sozinho pode ver a sala com gente dentro em `pairmodoro.com/demo` (o botão "Ver
demonstração", na primeira visita à página inicial): uma sessão de uns 3 minutos, com 2 focos de
40 s, ao lado de três colegas simulados que escrevem tarefa, contam como foi e conversam na pausa.
Um cartão explica cada fase, e no fim um convite leva a criar uma sala de verdade. Tudo roda no
navegador de quem visita, com as mesmas regras da sala (`src/demo/`): nada é criado no servidor e
a demonstração não aparece em "Voltar para a sala" nem no PostHog.

Abrir `pairmodoro.com/new` já cria uma sala com o padrão da página inicial (sessão longa) e
entra nela: quem já tem apelido cai direto na sala; quem não tem passa pela antessala. Serve
para favorito ou atalho. Buscadores ficam de fora desse endereço (`robots.txt` e `noindex`).

**Página inicial.** Quem chega pela primeira vez vê a apresentação, o formulário de criar sala,
o campo de colar link e o passo a passo. Quem já usou (criou ou entrou numa sala, ou tem um
hábito, tudo guardado neste navegador) vê uma página de atalhos: saudação com o apelido, "Nova
sala" com o apelido já preenchido, "Voltar pra uma sala" com as salas recentes e o campo de
link, os hábitos e o "Como funciona" recolhido. Nas salas recentes, a que tem gente aparece em
destaque, e a encerrada dá para recriar com o mesmo ritmo e a mesma meta. O "Instalar app"
vai para o cabeçalho.

**Hábitos.** Na página inicial de quem já usou dá para criar até três hábitos, como "Leitura ·
1 pomodoro por dia". Cada cartão mostra se o dia de hoje está feito, quantos dias seguidos e as
duas últimas semanas em quadradinhos. O botão do cartão abre a sala fixa do hábito, com o nome dele como meta; se
ela expirou ou ainda não existe, cria outra (sessão curta, ou a longa quando a meta é de 4). A
sala é uma sala comum: dá para mandar o link para alguém fazer junto. Conta como pomodoro do
hábito o foco colhido pela pessoa (veja a colheita abaixo); pular para a pausa ou encerrar no
meio não conta. A sala conta isso por pessoa (`focusCount` em `shared/room.ts`) e o navegador
soma no hábito daquela sala (`src/room/habits.ts`). Os hábitos ficam só no navegador, sem conta:
somem se ele for limpo e não passam do celular para o computador.

**Colheita da sala.** Cada foco que termina pelo relógio põe na cesta da sala um tomate por
pessoa que fez o foco junto: estava na sala no fim, sem "Volto já", e entrou até a metade do
foco. Quem caiu há menos de 2 minutos ainda guarda o lugar e colhe também. Quem chega na segunda
metade colhe a partir do próximo foco. No foco, a cesta fica discreta embaixo de quem está na
sala, com o tomate do foco amadurecendo conforme o relógio. Na pausa aparece quem colheu, e no
fim da sessão, quantos tomates a rodada colheu. A cesta acumula enquanto a sala existir e não
mostra o total de cada pessoa, para não virar ranking (`harvest`, `roundHarvest` e
`lastHarvest` no estado).

Quem entra na sala fixa do hábito de outra pessoa vê, no fim da sessão, o cartão "Fazer junto
todo dia": um toque cria o mesmo hábito neste navegador, ligado à mesma sala, e o que a pessoa
acabou de focar já conta. A sala sabe que é de um hábito pelo campo `habit` do estado.

**Avisos com a página fechada e lembrete diário.** Com os avisos ligados na sala, o servidor
manda push nas viradas de fase para quem não está com a sala aberta: quem fechou a aba ou teve
o app congelado pelo celular. Quem está com a aba aberta, mesmo escondida, recebe o aviso do
próprio navegador, sem duplicar. O pedido vale até o fim da sessão; sair pelo botão ou ser
tirado da sala cancela na hora. Cada hábito também pode ter um lembrete diário num horário: o
aviso só sai se a meta do dia ainda não foi cumprida (o navegador avisa o servidor quando ela
sai). O envio é feito pelo próprio Worker, só com WebCrypto (`worker/push/webpush.ts`, RFC 8291
e 8292), e só para os serviços de push conhecidos (Google, Mozilla, Apple, Microsoft). O aviso
da sala é uma integração como o Slack (`worker/push/room.ts`); cada lembrete é um Durable Object
pequeno com alarme próprio (`worker/push/reminder.ts`), que se apaga quando a inscrição morre.
Sem as chaves VAPID, tudo isso fica desligado e o site esconde os controles. Para ligar, rode
`node scripts/vapid-keys.mjs`: as duas linhas vão para o `.dev.vars` (local) ou viram segredos
(`wrangler secret put VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`). Trocar o par invalida as
inscrições que já existem. No iPhone, só com o app instalado.

**Mini janela.** No Chrome e no Edge do computador, um botão no cabeçalho da sala abre uma
janelinha que fica por cima das outras, com a fase, o relógio, o ciclo e, para quem mexe no
timer, pausar e retomar (`src/room/pip.ts`). Nos outros navegadores o botão não aparece.

**Privacidade e termos** ficam em `/privacy` e `/terms`, nos três idiomas
(`src/legal/content.ts`), com links no rodapé da página inicial. Mudou o que o app guarda ou
mede? Atualize o texto e a data de lá. Os termos e o rodapé avisam que o Pairmodoro não tem
relação com Francesco Cirillo, dono das marcas Pomodoro® e Pomodoro Technique®.

Dá para instalar como app (PWA): abre pelo ícone, em tela cheia. No Android e no Chrome ou Edge
do computador, o botão "Instalar" da página inicial (e de Ajustes) abre a janela do navegador.
O Chrome só libera essa janela depois de um toque e de 30 segundos no site; até lá, no Android,
o botão mostra o caminho pelo menu do navegador, que funciona a qualquer momento.
No iPhone e no iPad não existe essa janela: o botão mostra os passos do Safari, e a antessala
avisa que lá os avisos só funcionam com o app instalado. O app não funciona sem internet; o
service worker (`public/sw.js`) troca a tela de erro do navegador pela página "Sem conexão", no
idioma e no tema escolhidos no site, com "Tentar de novo". Ela recarrega sozinha quando a rede
volta. O service worker não guarda o site, para ninguém ficar preso numa versão antiga depois
de uma publicação: guarda só as duas fontes do app, para essa página sair com a mesma letra.
Com o app instalado, segurar o ícone (Android) ou clicar nele com o botão direito (computador)
mostra o atalho "Nova sala", que abre o /new.

## Rodando

Precisa de Node 22 ou mais novo e de pnpm 10.

```sh
pnpm install
pnpm dev
```

`pnpm dev` abre o app em modo demonstração: a API e o WebSocket são simulados dentro do
navegador (MSW), e três colegas de mentira entram na sala para dar para ver tudo funcionando
sem servidor. Escolha a "Demonstração" (2 focos de 40 s, pausa de 45 s e pausa final de 1 min)
para ver uma sessão inteira em pouco mais de três minutos. Abrir o link da sala em outra aba mostra a antessala; as abas conversam entre si.

Para rodar contra o servidor de verdade (Worker e Durable Object locais):

```sh
cp .dev.vars.example .dev.vars
pnpm dev:full
```

O Vite só deixa um servidor de desenvolvimento por projeto: feche o `pnpm dev` antes de
abrir o `pnpm dev:full`.

Cada navegador é uma pessoa (a identidade fica no `localStorage`). Para testar com duas
pessoas na mesma máquina, abra uma aba em `localhost` e outra em `127.0.0.1`, ou use uma
janela anônima.

| Comando | O que faz |
| --- | --- |
| `pnpm dev` | App com API simulada (MSW) |
| `pnpm dev:full` | App + Worker local, sem simulação |
| `pnpm dev:slack` | Liga o app do Slack ao Worker local, pelo Socket Mode |
| `pnpm test` | Testes de unidade e de componente (Vitest) |
| `pnpm typecheck` | Tipos do app, das regras e do Worker |
| `pnpm lint` | Oxlint |
| `pnpm storybook` | Design system e telas, estado por estado |
| `pnpm build` | Checa os tipos e gera `dist/` |
| `pnpm api:types` | Regera `src/api/schema.d.ts` a partir do OpenAPI |
| `pnpm smoke:api` | Teste de ponta a ponta da API e das proteções contra um Worker rodando |
| `pnpm run deploy` | Build + `wrangler deploy` (com `run`: `pnpm deploy` sozinho é outro comando do pnpm) |

## Como está organizado

```
shared/     Regras da sala, sem dependência de navegador nem de servidor
openapi/    Contrato HTTP (OpenAPI 3.1)
worker/     Servidor: Cloudflare Worker + um Durable Object por sala
  slack/    App do Slack, ligado à sala por worker/integrations.ts
  mcp.ts    Servidor MCP, para assistentes de IA
src/
  api/      Cliente HTTP tipado pelo OpenAPI
  demo/     A demonstração de /demo, com a sala rodando no navegador
  design/   Design system (tokens em src/index.css)
  i18n/     Português, inglês e espanhol
  mocks/    Servidor simulado para desenvolvimento e Storybook
  room/     Conexão, relógio e estado derivado da sala
  screens/  Telas
```

**As regras moram em um lugar só.** `shared/room.ts` é uma função pura: estado da sala +
evento + hora = novo estado. O Durable Object, o servidor simulado e a página `/demo` rodam esse
mesmo código, então a demonstração se comporta como a produção, e as regras são testadas sem rede.
A tela da sala só lê o relógio (`shared/timer.ts`), para o site não baixar as regras inteiras.

**O servidor é a fonte da verdade do tempo.** O cliente não conta os segundos: ele recebe
quando a fase termina e a diferença entre o relógio dele e o do servidor. Por isso todo mundo
vê o mesmo número, e quem recarrega a página volta no ponto certo.

**HTTP tem contrato, tempo real tem protocolo.** Criar sala e ver a prévia são HTTP, descritos
em `openapi/pairmodoro.yaml` (os tipos do cliente são gerados dele). Dentro da sala tudo passa
por um WebSocket, com as mensagens tipadas em `shared/protocol.ts`.

**As telas não sabem de rede.** `RoomScreen` recebe o estado e devolve eventos. É isso que
deixa cada estado da sala virar uma história no Storybook e um teste de componente, montados
com as regras de verdade (`src/test/scenario.ts`).

## Design system

Tailwind CSS 4 com tokens próprios, sem biblioteca de componentes. O padrão visual:

- O tomate `#F4442E`, sempre chapado, em ícones, bordas, marcas de seleção e destaques. Onde o
  vermelho é fundo de texto branco (botão principal, faixa da página inicial, selos), ele vira o
  tomate-forte `#D8341F`, que passa de 4,5:1 de contraste. A tela de foco continua no tomate.
- Texto pequeno colorido sobre fundo claro usa as cores `-ink` (`tomato-ink`, `break-ink`,
  `go-ink`): a mesma matiz, escurecida até passar de 4,5:1 de contraste. Elas nunca viram fundo.
- O logo é um par de tomates com uma folha em comum, em verde-folha `#2E7D32` (`#3A8F3E` no
  escuro), seguido do nome em Bricolage Grotesque: "Pair" na cor do texto, "modoro" sempre
  tomate. No favicon fica um tomate só. Os ícones do app saem de `scripts/app-icons.html`.
- Manrope no texto corrido. Bricolage Grotesque, reta e em negrito, no logo, nos títulos e nos
  dígitos do timer, que têm todos a mesma largura.
- Avatares são um círculo de cor sólida com a inicial; a cor é fixa por pessoa.
- Seletores retangulares: a escolha fica tomate, as outras cinza claro.
- Sobre o fundo tomate do foco, texto pequeno vai em pílulas ou cartões brancos.
- Modo escuro: segue a preferência do sistema, ou a escolha feita no botão de tema. A escolha
  vira o atributo `data-theme` do `<html>`, aplicado antes da primeira pintura por
  `public/theme.js` para a tela não piscar. O fundo é um marrom quase preto e o
  tomate, o laranja e o verde não mudam. Fundos de cartão, campo e diálogo usam `bg-surface`
  (nunca `bg-white`), para trocarem de cor sozinhos. No escuro, a tela de foco não fica toda
  tomate: o fundo é escuro e o tomate vai só para o anel do relógio (`useTomatoFocus`).

`pnpm storybook` mostra os componentes e todas as telas, com troca de idioma na barra de cima
e checagem de acessibilidade em cada história.

### Prévia do link

Quem cola o link do site ou de uma sala no WhatsApp, Slack ou Discord vê um cartão com título,
descrição e a imagem `public/og.png`. As marcações ficam em `index.html` e são as mesmas em
todas as rotas: o cartão de uma sala não mostra nome, meta nem quem está nela. A imagem é
desenhada em `scripts/og-image.html`, que traz no topo o comando para gerar de novo.

## App do Slack

O comando `/pairmodoro` e o atalho "Nova sala de foco" abrem um formulário com a duração, a
meta da sessão e o canal. O texto depois do comando vira só a meta (`/pairmodoro revisar os
PRs` abre o formulário com ela preenchida).

- **A mensagem da sala se atualiza** a cada fase e quando entra ou sai gente: "Em foco · ciclo
  2 de 4 · ▰▰▱▱▱ · até 15:25", com os nomes de quem está na sala. O Slack mostra a hora no
  fuso de cada um. No fim, vira o resumo, e quando a sala expira perde os botões.
- **A barra de progresso** tem 5 trechos e avança editando a mensagem: num foco de 25 min, a
  cada 5 min. Quem fica no canal vê o tempo passar sem receber aviso. Um GIF não serviria: ele
  começa a tocar quando aparece na tela de cada um e não sabe que horas são.
- **"Me avise aqui"** manda, por mensagem direta, o começo de cada foco e de cada pausa, o
  aviso de que o foco volta em 30 segundos e o fim da sessão. Tocar de novo desliga.
- **Ninguém é dono da sala criada pelo Slack:** quem entrar primeiro vira admin.
- **O que o app guarda:** o canal e a mensagem da sala, e quem pediu aviso. Fica junto da sala,
  fora do estado que vai para o navegador, e some quando ela expira. Para o PostHog vai só a
  origem (`source: slack`), com a pessoa transformada em código, como nas outras métricas.

**A sala não sabe do Slack.** O Durable Object só fala com `worker/integrations.ts`: avisa
quando o registro muda, acorda quando alguma integração tem prazo, repassa os pedidos de fora
(`room.integration(tipo, pedido)`) e avisa quando a sala expira. Erro numa integração fica no
log e não derruba a sala. Tudo que é do Slack mora em `worker/slack/`:

| Arquivo | O que faz |
| --- | --- |
| `routes.ts` | Comando, atalho, envio do formulário e botões, depois de conferir a assinatura |
| `integration.ts` | Os ganchos da sala: editar a mensagem, mensagens diretas, aviso dos 30 s |
| `views.ts` e `text.ts` | Formulário, mensagem e textos, como funções puras do estado da sala |
| `installations.ts` | O token do bot de cada workspace |
| `manifest.json` | Configuração do app no Slack (comandos, atalho, permissões, endereços) |

Uma integração nova (Discord, Teams...) é outra pasta com os mesmos ganchos e uma linha em
`INTEGRATIONS`. O `manifest.json` é a fonte da configuração do app: para criar ou corrigir o
app, cole-o em api.slack.com/apps (um teste confere que ele bate com as rotas do código).

Permissões do app: `commands`, `chat:write`, `chat:write.public` (postar em canais públicos
sem entrar neles) e `users:read` (idioma de quem usa). Num canal privado, alguém precisa
digitar `/invite @Pairmodoro` antes.

**Rodando local.** No app do Slack, ligue o Socket Mode e gere um token de app com
`connections:write`. Preencha as variáveis do Slack no `.dev.vars` (veja o
`.dev.vars.example`) e rode, em dois terminais, `pnpm dev:api` (depois de um `pnpm build`) e
`pnpm dev:slack`. O Slack entrega os comandos pela conexão que o script abre, sem túnel, e o
script repassa às rotas `/api/slack/*` assinando como o Slack assinaria.

**Em produção.** Desligue o Socket Mode e aponte o comando e as interações para
`https://pairmodoro.com/api/slack/commands` e `https://pairmodoro.com/api/slack/interactions`.
Os segredos do Worker são o Signing Secret do app e o token do bot:

```sh
pnpm exec wrangler secret put SLACK_SIGNING_SECRET
pnpm exec wrangler secret put SLACK_BOT_TOKEN
```

Sem o Signing Secret, as rotas do Slack respondem 404. Por enquanto o app vale para um
workspace só, com o token do bot como segredo. A sala já guarda o workspace e pede o token por
ele (`installations.ts`): para outros instalarem, falta o fluxo de instalação ("Adicionar ao
Slack"), gravar um token por workspace (no D1, por exemplo) e apagá-lo quando o app é removido.

## Servidor MCP

Assistentes de IA (Claude, ChatGPT, Cursor e outros que falam MCP) se conectam a
`https://pairmodoro.com/mcp`, sem conta e sem login. São duas ferramentas:

- **`create_room`** cria uma sala (sessão curta ou longa, nome em inglês, português ou
  espanhol, meta opcional) e devolve o link. Ninguém entra na sala pelo MCP: quem abrir o link
  primeiro vira admin, como nas salas do Slack. Com `startOnJoin`, o primeiro foco começa
  sozinho quando essa pessoa entra, sem passar pela antessala; quem chega depois entra no
  relógio que já corre. Vale só para essa primeira vez: "mais uma rodada" volta à antessala.
- **`get_room`** recebe o link ou o código e diz a fase, o tempo que falta, o ciclo, quem está
  na sala e os tomates da cesta. É a mesma prévia de `GET /api/rooms/{slug}`: tarefas e chat
  ficam de fora.

Para conectar:

- **Claude:** em Configurações, Conectores, adicione um conector personalizado com o endereço.
- **Claude Code:** `claude mcp add --transport http pairmodoro https://pairmodoro.com/mcp`
- **Outros apps:** servidor remoto por HTTP (Streamable HTTP), com o mesmo endereço.

Cada pedido monta um servidor novo, sem sessão guardada, com a biblioteca oficial
(`@modelcontextprotocol/server`). Ela atende tanto os clientes da especificação de 2025 quanto
os de 2026-07-28. Os textos das ferramentas ficam em inglês: quem lê é o assistente, que
responde no idioma da pessoa. O código só carrega quando alguém chama `/mcp`, para não pesar
na partida do Worker nem na das salas.

Os limites são próprios: 60 pedidos por minuto por IP no `/mcp`, e criar sala conta à parte da
criação pelo site, porque um assistente que roda num servidor divide o IP com muita gente.
Pedidos de outro site no navegador são recusados (403). `pnpm smoke:api` também confere o MCP.

## Publicando na Cloudflare

Cabe no plano gratuito: os arquivos do app são servidos como assets estáticos do Worker, e
cada sala é um Durable Object com SQLite que hiberna entre as mensagens.

O que não é arquivo chega ao Worker (`worker/pages.ts`): as páginas de sala recebem o
`index.html`, e um arquivo de `/assets/` que não existe responde 404 sem cache, nunca a página
no lugar dele. Os arquivos de `/assets/` têm o conteúdo no nome e ficam um ano no navegador.
Logo depois de uma publicação, quem pedir um estilo ou código que ainda não chegou (ou que
era da versão anterior) recarrega a página uma vez (`src/recover.ts`), em vez de vê-la crua.

1. O endereço é `pairmodoro.com`, na linha `routes` de `wrangler.jsonc`. O domínio precisa
   ser uma zona ativa na sua conta da Cloudflare; o registro de DNS e o certificado são
   criados no deploy.
2. Publique:

   ```sh
   pnpm exec wrangler login
   pnpm run deploy
   ```

3. Passe pela [lista do painel](#no-painel-da-cloudflare) antes de divulgar o endereço.

O endereço `*.workers.dev` fica desligado de propósito: ele não passa pelo WAF nem pelas
regras do seu domínio. O ritmo de segundos também fica desligado em produção
(`ALLOW_DEMO_RHYTHM` em `wrangler.jsonc`).

## Segurança

Para avisar de uma falha, veja [SECURITY.md](SECURITY.md).

**O link é a chave da sala.** Não há contas: quem tem o link entra. Por isso todo endereço
termina com um código sorteado de 6 caracteres (`/r/lontra-calma-k7m2xq`), o que dá centenas
de milhões de combinações por nome, e as consultas a salas são limitadas por IP. Quem recebe o
link pode repassar; expulsar tira a pessoa da sala, mas não impede que ela volte por ele.

**Cada navegador guarda uma chave própria**, sorteada na primeira visita e nunca mostrada às
outras pessoas. É ela que diz ao servidor quem é a admin e devolve o seu lugar quando a página
recarrega.

O que o código faz, pelos itens do OWASP Top 10 de 2025:

| Item | No Pairmodoro |
| --- | --- |
| A01 Controle de acesso | Endereço de sala impossível de adivinhar. As ações de admin são conferidas no servidor (`shared/room.ts`). Criar sala, abrir o WebSocket e o MCP recusam pedidos vindos de outro site. |
| A02 Configuração | Cabeçalhos de segurança no site (`public/_headers`) e na API (`worker/http.ts`): política de conteúdo que só aceita arquivos do próprio endereço, sem iframes, sem `Referer`, HTTPS obrigatório. Sem `*.workers.dev`. Erros saem genéricos. |
| A03 Cadeia de dependências | Instalação travada pelo `pnpm-lock.yaml`. Versões novas esperam 7 dias (`pnpm-workspace.yaml` e Dependabot). Scripts de instalação só dos pacotes liberados em `package.json`. Ações do CI fixadas por commit. `pnpm audit` a cada push. |
| A04 Criptografia | Chaves e códigos vêm de `crypto.getRandomValues`. Nenhuma senha é guardada. O HTTPS fica com a Cloudflare. |
| A05 Injeção | O React escapa todo texto e o código não usa HTML cru. Nome, meta, tarefa e chat chegam com tamanho limitado e sem caracteres invisíveis ou de controle. Não há SQL montado, e as chamadas a outros servidores vão para endereços fixos (medição de uso, Slack) ou, no push, só para os serviços de push conhecidos. |
| A06 Desenho | Limites em tudo que vem de fora: 8 pessoas por sala, 2 KB por mensagem, 20 eventos a cada 10 s por conexão, 10 salas e 120 consultas por minuto por IP, e 60 pedidos por minuto no MCP. Sala parada some em 7 dias. |
| A07 Autenticação | Sem contas na v1. A chave do navegador tem formato e tamanho conferidos na entrada e nunca vai para as outras pessoas. |
| A08 Integridade | Nenhum script, fonte ou estilo vem de terceiros: tudo sai do próprio build. |
| A09 Registro e alerta | O Worker registra recusas por origem, limites estourados e conexões derrubadas por excesso, sem guardar IP nem endereço de sala. Os registros ficam no painel (Workers Logs). |
| A10 Condições de erro | Na dúvida, recusa: corpo inválido, endereço fora do padrão e falha do limitador nunca viram acesso. |

`pnpm smoke:api` confere essas proteções contra um Worker rodando; com `--burst`, também os
limites por IP.

### Medição de uso

O servidor avisa o PostHog (região europeia) quando algo relevante acontece: sala criada,
pessoa entrou, foco começou, ciclo concluído, resposta de "como foi o foco", mensagem no chat,
sessão encerrada e a nota da sessão (de 1 a 5, com o que pesou, escolhido entre opções fixas).
O código está em `worker/metrics.ts`.

- **Nada roda no navegador:** não há script de terceiros, cookie nem identificador novo no
  aparelho. A política de conteúdo continua fechada.
- **O que vai:** o tipo do acontecimento e números (ciclo, pessoas presentes, ritmo, minutos
  de foco, nota da sessão). A sala criada diz de onde veio: do site, do botão de um hábito
  (`source: habit`), do endereço /new (`source: new`), do Slack ou de um assistente de IA, pelo
  MCP (`source: mcp`).
- **A nota é só de quem deu:** ela fica no servidor, fora do estado que vai para a sala, então
  ninguém vê a nota dos outros, nem pelo navegador.
- **O que nunca vai:** endereço e nome da sala, apelidos, metas, tarefas, texto do chat e IP.
- **Pessoas e salas viram códigos:** cada pessoa aparece como um código derivado da chave do
  navegador, sem volta para a chave, o que permite ver quem retorna sem saber quem é.
- **Liga e desliga:** `pnpm exec wrangler secret put POSTHOG_KEY` liga. Sem esse segredo
  (desenvolvimento local, forks), nada é enviado. O teste de ponta a ponta fica de fora.

### No painel da Cloudflare

O que o código não alcança. Tudo abaixo existe no plano Free, menos os alertas, que variam
por conta.

- **SSL/TLS, Edge Certificates:** ligue *Always Use HTTPS* e ponha *Minimum TLS Version* em 1.2.
- **Security, WAF, Managed rules:** confira se o *Cloudflare Free Managed Ruleset* está ligado.
- **Security, WAF, Rate limiting rules:** o plano Free dá uma regra, contada por IP em janelas
  de 10 s. Sugestão: caminho começando com `/api/` ou igual a `/mcp`, 100 pedidos em 10 s, bloqueio de 10 s. Ela
  segura rajadas antes de chegarem ao Worker; os limites por minuto ficam no código.
- **`www`:** um registro de DNS `www` (com proxy) e uma regra em Rules, Redirect Rules mandam
  `www.pairmodoro.com` para `pairmodoro.com`, mantendo caminho e parâmetros.
- **Notificações:** ative o alerta de ataque de negação de serviço e veja quais alertas de
  Workers a conta oferece. A proteção contra esses ataques já é automática em todos os planos.
- **Cuidado com o que injeta script na página** (Bot Fight Mode, Rocket Loader, Web Analytics
  automático): a política de conteúdo bloqueia script embutido no HTML. O Bot Fight Mode
  também pode desafiar chamadas à API e não aceita exceções. Se ligar algum, teste criar e
  entrar numa sala logo depois.

### Limites conhecidos

- **Cota diária do plano Free.** Um ataque lento e espalhado por muitos IPs pode gastar a cota
  de pedidos do dia. A página inicial continua no ar (os arquivos estáticos não contam), mas
  criar e entrar em salas para até a cota renovar. Não gera cobrança.
- **Limites por IP** pegam também quem divide o IP: um grupo grande atrás da mesma rede pode
  esbarrar neles. Os do código são aproximados e contados por região da Cloudflare: nos
  testes em produção, o de criação disparou com o dobro do número configurado e o de
  consultas só reagiu a rajadas fortes. Quem segura rajada de verdade é a regra do WAF.
- **Expulsar não é banir.** Trancar a sala ficou fora da v1.

## O que ficou fora da v1

- Contas e ritmo personalizado. Sala fixa, só a de cada hábito.
- Trancar a sala e pedir para entrar.
- Renovar sozinho a inscrição de push quando o navegador a troca: o aviso da sala se refaz na
  próxima visita, mas o lembrete de um hábito só volta quando a pessoa salva o hábito de novo.

## Licença

[MIT](LICENSE).
