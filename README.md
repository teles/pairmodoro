# Pairmodoro

Pomodoro em grupo, no mesmo relógio. Alguém cria uma sala, manda o link, e de 2 a 8 pessoas
focam juntas: o foco é silencioso, a pausa abre o chat, e no fim a sala mostra o que cada um fez.
Não precisa de cadastro.

## Rodando

Precisa de Node 22 ou mais novo e de pnpm 10.

```sh
pnpm install
pnpm dev
```

`pnpm dev` abre o app em modo demonstração: a API e o WebSocket são simulados dentro do
navegador (MSW), e três colegas de mentira entram na sala para dar para ver tudo funcionando
sem servidor. Escolha o ritmo "40 s de foco, 45 s de pausa" para ver uma sessão inteira em
dois minutos. Abrir o link da sala em outra aba mostra a antessala; as abas conversam entre si.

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
| `pnpm test` | Testes de unidade e de componente (Vitest) |
| `pnpm typecheck` | Tipos do app, das regras e do Worker |
| `pnpm lint` | Oxlint |
| `pnpm storybook` | Design system e telas, estado por estado |
| `pnpm build` | Checa os tipos e gera `dist/` |
| `pnpm api:types` | Regera `src/api/schema.d.ts` a partir do OpenAPI |
| `pnpm smoke:api` | Teste de ponta a ponta da API contra um Worker rodando |
| `pnpm deploy` | Build + `wrangler deploy` |

## Como está organizado

```
shared/     Regras da sala, sem dependência de navegador nem de servidor
openapi/    Contrato HTTP (OpenAPI 3.1)
worker/     Servidor: Cloudflare Worker + um Durable Object por sala
src/
  api/      Cliente HTTP tipado pelo OpenAPI
  design/   Design system (tokens em src/index.css)
  i18n/     Português, inglês e espanhol
  mocks/    Servidor simulado para desenvolvimento e Storybook
  room/     Conexão, relógio e estado derivado da sala
  screens/  Telas
```

**As regras moram em um lugar só.** `shared/room.ts` é uma função pura: estado da sala +
evento + hora = novo estado. O Durable Object e o servidor simulado rodam esse mesmo código,
então o modo demonstração se comporta como a produção, e as regras são testadas sem rede.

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

- Um único vermelho, o tomate `#F4442E`, sempre chapado.
- Manrope. Títulos e dígitos do timer em negrito itálico.
- Avatares são um círculo de cor sólida com a inicial; a cor é fixa por pessoa.
- Seletores retangulares: a escolha fica tomate, as outras cinza claro.
- Sobre o fundo tomate do foco, texto pequeno vai em pílulas ou cartões brancos.

`pnpm storybook` mostra os componentes e todas as telas, com troca de idioma na barra de cima
e checagem de acessibilidade em cada história.

## Publicando na Cloudflare

Cabe no plano gratuito: os arquivos do app são servidos como assets estáticos do Worker, e
cada sala é um Durable Object com SQLite que hiberna entre as mensagens.

```sh
pnpm exec wrangler login
pnpm deploy
```

Depois é só apontar o domínio para o Worker no painel da Cloudflare. O ritmo de segundos fica
desligado em produção (`ALLOW_DEMO_RHYTHM` em `wrangler.jsonc`).

## O que ficou fora da v1

- Contas, salas fixas e ritmo personalizado.
- Trancar a sala e pedir para entrar.
- Mini-janela flutuante do timer. Por enquanto a contagem aparece no título da aba e há sons
  nas viradas de fase.
- Páginas de privacidade, termos e contato.
