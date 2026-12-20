# Architecture

## Code layout

```
shared/     Room rules, with no browser or server dependency
openapi/    HTTP contract (OpenAPI 3.1)
worker/     Server: a Cloudflare Worker plus one Durable Object per room
  slack/    Slack app, plugged into the room through worker/integrations.ts
  push/     Web Push: room notifications and habit reminders
  mcp*.ts   MCP server for AI assistants (docs/mcp.md)
src/
  api/      HTTP client typed from the OpenAPI file
  demo/     The /demo page, with the room running in the browser
  design/   Design system (tokens in src/index.css)
  i18n/     English, Portuguese and Spanish
  mocks/    Simulated server for development and Storybook
  room/     Connection, clock and derived room state
  screens/  Screens
```

## The rules live in one place

`shared/room.ts` is pure: room state + event + time = new state.

```ts
export function apply(input: RoomRecord, memberId: string, event: RoomEvent, now: number): Result
```

The Durable Object, the simulated server of `pnpm dev` and the `/demo` page run this same code,
so the demo behaves like production and the rules are tested without a network. The room screen
only reads the clock (`shared/timer.ts`), so the site doesn't download the whole rule set.

## The server owns the time

Clients never count seconds on their own: computer clocks differ, browsers slow down timers in
background tabs, and a reload would start over. Instead, every message carries when the phase
ends and the server time.

```mermaid
sequenceDiagram
  participant A as Browser A
  participant Room as Room (Durable Object)
  participant B as Browser B
  A->>Room: start
  Room->>Room: phaseEndsAt = now + 25 min, set alarm
  Room-->>A: state + server time
  Room-->>B: state + server time
  Note over A,B: offset = server time - local time<br/>remaining = phaseEndsAt - (local time + offset)
  Room->>Room: alarm at phaseEndsAt
  Room-->>A: break
  Room-->>B: break
```

Everyone sees the same number, a reload lands on the right second, and phases change on the
Durable Object alarm even with every tab closed.

## HTTP has a contract, real time has a protocol

Creating a room and reading its preview are HTTP calls, described in `openapi/pairmodoro.yaml`;
the client types are generated from it (`pnpm api:types`). Inside a room everything goes through
a WebSocket, with the messages typed in `shared/protocol.ts`.

## The screens don't know about the network

`RoomScreen` receives the state and returns events. That is what lets every room state become a
Storybook story and a component test, built with the real rules (`src/test/scenario.ts`).

## Integrations

The Durable Object doesn't know about Slack or push. It only talks to `worker/integrations.ts`,
which tells each integration when the room record changes, wakes the room when an integration has
a deadline, forwards outside requests (`room.integration(type, request)`) and reports when the
room expires. An error in an integration is logged and never takes the room down.

A new integration (Discord, Teams...) is another folder with the same hooks and one line in
`INTEGRATIONS`.

## The demo

`/demo` runs the room in the browser: `MockRoomHost` (`src/mocks/host.ts`) applies the same rules
as the Durable Object, and a fake socket takes the WebSocket's place in `RoomConnection`. Three
simulated teammates (`src/mocks/bots.ts`) write tasks, check in and chat. Its code only loads for
whoever opens `/demo`.

## Serving the site

The app's files are served as static assets of the Worker. Whatever isn't a file reaches the
Worker (`worker/pages.ts`): room pages get `index.html`, and a missing file under `/assets/`
answers 404 without cache, never the page in its place. Files under `/assets/` have their content
hash in the name and stay in the browser for a year. Right after a deploy, someone who asks for a
style or script that hasn't arrived yet (or belonged to the previous version) reloads the page
once (`src/recover.ts`) instead of seeing it broken.

## Link preview

Pasting the site or a room link in WhatsApp, Slack or Discord shows a card with a title, a
description and `public/og.png`. The tags are in `index.html` and are the same on every route, so
a room's card shows neither its name, its goal nor who is in it. The image is drawn in
`scripts/og-image.html`, which has the command to regenerate it at the top.
