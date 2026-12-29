<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png">
    <img src="docs/images/logo-light.png" alt="Pairmodoro" width="338">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/teles/pairmodoro/actions/workflows/ci.yml"><img src="https://github.com/teles/pairmodoro/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-D8341F" alt="MIT license"></a>
  <a href="https://pairmodoro.com"><img src="https://img.shields.io/badge/live-pairmodoro.com-F4442E" alt="Live at pairmodoro.com"></a>
  <a href="https://github.com/RichardLitt/standard-readme"><img src="https://img.shields.io/badge/readme%20style-standard-brightgreen" alt="standard-readme compliant"></a>
</p>

<p align="center"><strong>Group pomodoro on one shared clock. Share a link and focus together, no sign-up.</strong></p>

<p align="center">
  <a href="https://pairmodoro.com">Open the app</a> ·
  <a href="https://pairmodoro.com/demo">Try the 3-minute demo</a> ·
  <a href="https://youtu.be/LuWeuuZGGxs">Watch the video</a>
</p>

![A Pairmodoro room during focus: one timer for everyone and the task of each person](docs/images/room-focus.png)

Someone creates a room and shares the link, and 2 to 8 people focus on the same timer. During
focus everyone's task is on screen and the chat is read-only. The break opens the chat and asks
how the focus went. At the end, the room shows what each person did.

- **One clock for everyone.** The server owns the time, so every screen shows the same second, and a reload lands back on it.
- **Tasks in view, chat only on breaks.** Focus stays quiet; the break is for talking.
- **A cooperative harvest.** Each focus done together adds one tomato per person to the room's basket. No leaderboards, no per-person totals.
- **Short or long sessions.** 1 × 25 min focus (30 min), or 4 × 25 min with breaks (2 h 10).
- **Notifications at every phase change**, even with the tab closed (Web Push).
- **Daily habits** with reminders, kept in your browser.
- **Your own pomodoro history:** how many you did each day, alone or in a group. Private, kept in your browser.
- **Ambient sound:** lo-fi, rain, café or brown noise.
- **Light and dark themes**, an installable app (PWA) and a mini timer window in Chrome and Edge.
- **English, Portuguese and Spanish.**
- **Integrations:** a Slack app and an MCP server for AI assistants.
- **No accounts, no ads, no third-party scripts.**

| The break opens the chat | The summary of a long session |
| --- | --- |
| ![Break: check-in, chat and the tomatoes picked by the room](docs/images/room-break.png) | ![Summary: 4 cycles, 16 tomatoes and what everyone did](docs/images/room-summary.png) |

| Dark theme | Phone | Home |
| --- | --- | --- |
| ![Focus in the dark theme](docs/images/room-focus-dark.png) | <img src="docs/images/mobile-focus.png" alt="Focus on a phone" width="220"> | ![Home page with the create room form](docs/images/home.png) |

[![Watch the 43-second demo on YouTube](docs/images/video-thumb.png)](https://youtu.be/LuWeuuZGGxs)

## Table of Contents

- [Security](#security)
- [Background](#background)
- [Install](#install)
- [Usage](#usage)
- [API](#api)
- [Documentation](#documentation)
- [Maintainers](#maintainers)
- [Thanks](#thanks)
- [Contributing](#contributing)
- [License](#license)

## Security

There are no accounts: the room link is the key. Every address ends in a random code
(`/r/calm-otter-k7m2xq`), admin actions are checked on the server and everything coming from
outside has limits. The full checklist, organized by the OWASP Top 10, is in
[docs/security.md](docs/security.md).

To report a vulnerability, follow [SECURITY.md](SECURITY.md). Please don't open a public issue.

## Background

Pomodoro timers are personal, but focusing next to other people helps. Pairmodoro is a shared
pomodoro: the whole group is on the same timer, sees what the others are working on and only
talks on breaks.

### How it works

```mermaid
flowchart LR
  subgraph Clients
    web["Browser or installed app"]
    ai["AI assistant (MCP)"]
    slack["Slack"]
  end
  subgraph Cloudflare
    worker["Worker: static files, HTTP API, /mcp, Slack routes"]
    room[("Room: one Durable Object per room, SQLite + alarm")]
    reminder[("Habit reminder: Durable Object + alarm")]
  end
  push["Web Push services"]
  posthog["PostHog: anonymous counts"]

  web -->|"POST /api/rooms, GET /api/rooms/:slug"| worker
  web <-->|"WebSocket /api/rooms/:slug/ws"| room
  ai -->|"create_room, get_room"| worker
  slack -->|"/pairmodoro"| worker
  worker --> room
  room -->|"room message updates"| slack
  room -->|"phase changes"| push
  reminder -->|"daily reminder"| push
  Cloudflare -.-> posthog
```

- **The server owns the time.** Clients never count seconds. With every message they get when
  the phase ends, and each browser measures the server clock by round trip, so the network
  delay doesn't leave anyone behind. They only draw what is left. Phases change on a Durable
  Object alarm, even if every tab is closed.
- **The rules live in one pure function.** `shared/room.ts` turns state + event + time into the
  next state. The Durable Object, the in-browser demo and the tests run the same code.
- **The screens don't know about the network.** `RoomScreen` takes a state and returns events,
  so every room state is also a Storybook story and a component test.

A session goes through these phases:

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Lobby: room created
  Lobby --> Focus: admin starts
  Focus --> Break: timer ends or skip
  Break --> Focus: timer ends or skip
  Break --> Ended: last break ends or end session
  Focus --> Ended: end session
  Ended --> Lobby: one more round
```

Rooms created by an AI assistant can skip the lobby: the first focus starts when the first
person joins. A room expires after 7 days without use. More in
[docs/architecture.md](docs/architecture.md).

## Install

You need Node 22 or newer and pnpm 10.

```sh
git clone https://github.com/teles/pairmodoro.git
cd pairmodoro
pnpm install
```

## Usage

### Online

- [pairmodoro.com](https://pairmodoro.com) to create a room.
- [pairmodoro.com/new](https://pairmodoro.com/new) creates a long-session room right away, handy as a bookmark.
- [pairmodoro.com/demo](https://pairmodoro.com/demo) runs a 3-minute session with three simulated teammates, entirely in your browser.

### Local development

```sh
pnpm dev
```

`pnpm dev` runs the app with the API and the WebSocket simulated in the browser (MSW), and three
simulated teammates join your room. Pick the "Demo" rhythm to see a whole session in about three
minutes.

To run against the real server (a local Worker and Durable Object):

```sh
cp .dev.vars.example .dev.vars
pnpm dev:full
```

Each browser is one person. To test with two people on one machine, open one tab on `localhost`
and another on `127.0.0.1`, or use a private window.

| Command | What it does |
| --- | --- |
| `pnpm dev` | App with the simulated API (MSW) |
| `pnpm dev:full` | App + local Worker, no simulation |
| `pnpm dev:slack` | Connects the Slack app to the local Worker (Socket Mode) |
| `pnpm test` | Unit and component tests (Vitest) |
| `pnpm typecheck` | Types for the app, the rules and the Worker |
| `pnpm lint` | Oxlint |
| `pnpm storybook` | Design system and every screen, state by state |
| `pnpm build` | Type-checks and builds `dist/` |
| `pnpm api:types` | Regenerates `src/api/schema.d.ts` from the OpenAPI file |
| `pnpm smoke:api` | End-to-end test of the API and its protections against a running Worker |
| `pnpm run deploy` | Builds and runs `wrangler deploy` |

Deploying your own copy is covered in [docs/deploy.md](docs/deploy.md).

### AI assistants

Pairmodoro has a public MCP server at `https://pairmodoro.com/mcp`, with no login.

```sh
claude mcp add --transport http pairmodoro https://pairmodoro.com/mcp
```

In Claude, add it as a custom connector. Other apps can use it as a remote server over
Streamable HTTP. Then ask something like "open a short Pairmodoro room that starts when I join".

## API

- **HTTP:** create a room (`POST /api/rooms`) and read its preview (`GET /api/rooms/{slug}`).
  The contract is [openapi/pairmodoro.yaml](openapi/pairmodoro.yaml), and the client types are
  generated from it.
- **WebSocket:** everything inside a room goes through `GET /api/rooms/{slug}/ws`. The messages
  are typed in [shared/protocol.ts](shared/protocol.ts).
- **MCP:** `create_room` and `get_room`, described in [docs/mcp.md](docs/mcp.md).

## Documentation

| Document | What's in it |
| --- | --- |
| [Features](docs/features.md) | How sessions, the harvest, habits, notifications and the app behave |
| [Architecture](docs/architecture.md) | Code layout, the time model and how integrations plug into a room |
| [Design system](docs/design-system.md) | Colors, type, logo and the dark theme |
| [Security and privacy](docs/security.md) | Threat model, OWASP checklist and what is measured |
| [Deploy](docs/deploy.md) | Publishing on Cloudflare, secrets and dashboard settings |
| [Android app](docs/android.md) | Building, signing and testing the app that opens the site full screen, and its widget |
| [Slack app](docs/slack.md) | The `/pairmodoro` command and how to run it |
| [MCP server](docs/mcp.md) | Tools, limits and how to connect |

## Maintainers

[José Teles](https://github.com/teles)

## Thanks

- Lo-fi tracks: the *Chill Beats* collection by [HoliznaCC0](https://opengameart.org/content/chill-beats-collection), public domain (CC0 1.0).
- Rain: [Rain loopable](https://opengameart.org/content/rain-loopable) by Ylmir, public domain (CC0 1.0).
- Fonts: [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) and [Manrope](https://fonts.google.com/specimen/Manrope), under the SIL Open Font License.

## Contributing

Issues and pull requests are welcome. Before opening a pull request, run `pnpm lint`,
`pnpm typecheck` and `pnpm test`. A few things to know:

- Code comments are in Brazilian Portuguese. The interface has English, Portuguese and Spanish copy in `src/i18n/`.
- Commit messages are in English and follow Conventional Commits, with a descriptive body. Versions and release notes are generated from them: the rules are in [CONTRIBUTING.md](CONTRIBUTING.md).
- New dependency versions wait 7 days before they can be installed (`pnpm-workspace.yaml`).
- Every room state can be checked in Storybook (`pnpm storybook`).

## License

[MIT](LICENSE) © José Teles

Pomodoro® and Pomodoro Technique® are trademarks of Francesco Cirillo. Pairmodoro is not
affiliated with him.
