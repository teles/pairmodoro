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
ends, and each browser estimates the server clock to draw what is left.

A server time that arrives in a message is already old by the network delay, so on its own it
would leave each person behind by their own latency. The browser measures that delay instead
(Cristian's algorithm): it sends `sync` with its local clock, the room answers `time` with the
server time at once, and the browser takes the server time as `time + round trip / 2`. Out of
four round trips it keeps the fastest, which is off by at most half its round trip. The time
that comes with each state only works as a floor: the server clock is never behind it.

```mermaid
sequenceDiagram
  participant A as Browser A
  participant Room as Room (Durable Object)
  participant B as Browser B
  loop 4 times on connect
    A->>Room: sync (t0 on the local clock)
    Room-->>A: time (server time)
    Note over A: round trip = t1 - t0<br/>server time ≈ time + round trip / 2
  end
  Note over A: keeps the fastest round trip
  A->>Room: start
  Room->>Room: phaseEndsAt = now + 25 min, set alarm
  Room-->>A: state
  Room-->>B: state
  Note over A,B: remaining = phaseEndsAt - server time<br/>both reach 00:00 at the same real instant
  Note over A,B: at phaseEndsAt each one plays the break sound
  Room->>Room: alarm at phaseEndsAt
  Room-->>A: break (confirms, no second sound)
  Room-->>B: break (confirms, no second sound)
```

- The count runs on `performance.now()`, which doesn't jump when the system clock is adjusted.
  It can stop while a laptop sleeps, so the browser measures again on every reconnect, when the
  tab comes back after 2 minutes or more hidden, every 30 minutes, and right away when a state
  shows the estimate fell behind (`src/room/clock.ts`).
- The screen updates on the second boundaries of the countdown, not at a moment of each
  browser's own, so everyone sees the number change together.
- The turn sound plays at `phaseEndsAt` on the corrected clock. The room's state then confirms
  the phase and changes the screen and the notification; the sound doesn't repeat.
- After each round the browser tells the room its fastest round trip and the median delay of
  the states it got since the last round, read on the corrected clock: that is how far behind
  the old math (`message.now − Date.now()`) would have left it. The room keeps it on the
  connection and adds it to the end-of-focus metrics, so PostHog shows how far apart real
  people would hear the turn without the correction (`clock_checked.lag_spread_ms`).
- `ping` is still answered by the runtime without waking the room. `sync` wakes it, but only a
  few times per connection (about 20 messages per person in a 2-hour session), and the answer
  skips storage, so it costs a millisecond or so of Durable Object time.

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

## The Android app

`android/` is a Trusted Web Activity (TWA): a small Kotlin app that opens this site full screen in
Chrome, plus a native home screen widget that follows one room.

The app can't see the site's storage or navigation, so the page tells it which room to follow
through the TWA message channel:

- The app (`RoomChannel.kt`) asks Chrome for a channel on every page load and sends the first
  message, which carries the port. Chrome refuses the channel unless it was warmed up first.
- The page (`src/room/twa.ts`) answers with `{"type":"room","slug":…}` while the person is in a
  room, and `{"type":"left","slug":…}` when they leave for good, are removed, or the room is gone.
  A new channel gets the last note again.
- The app keeps the current room and the last five (`RoomStore.kt`).

### The widget

The widget (`android/app/src/main/kotlin/com/pairmodoro/widget/`) reads the public room preview
(`GET /api/rooms/{slug}`), the same answer the site shows before someone joins. It needs no account
and sends nothing about the phone.

- **What it draws.** `WidgetState.kt` turns the last answer into a state: focus, break, paused
  focus, before the start, session ended, or no room. `Shape` (`WidgetViews.kt`) picks the layout
  from the area the home screen gives it, in dp: ring and room (4x2), ring only (2x2) or a strip
  (one row). A widget follows either the last room opened in the app or a fixed one, chosen on
  "Which room to follow?" (`WidgetConfigActivity.kt`).
- **The clock** is counted by Android (`Chronometer`), with the app asleep. The phase ends at the
  phone's time when the answer arrived plus `remainingMs`, so a wrong phone clock doesn't matter.
- **When it asks the server** (`Schedule.kt`): at the end of each phase; every 2 minutes in
  between, with the clock running or stopped (a stopped room, before the start or paused, for up
  to 2 hours); and whenever the person enters or leaves a room in the app, leaves the app, or taps
  the widget. An ended session or a room that no longer exists is not asked about again.
- **The alarm** is inexact and never wakes the phone, so nothing happens while the phone sleeps.
  Android holds an inexact alarm until the end of its slack, up to 75% of the wait; only a wait
  under 10 s is exact. So each question is reached in hops, sized so that the last one is exact
  (`Schedule.nextWake`): without that, 2 minutes stretched to 3 and a half. Each hop also redraws
  the ring, about once a minute.
- **The limit.** The widget holds no connection to the room and there is no push. When someone
  else pauses, resumes or skips, the widget shows it at its next question, about 2 minutes later
  at most. Until then it keeps counting the phase it knew.
- **No generated client.** The widget reads the answer by hand and tolerantly (`RoomPreview.kt`):
  a field, colour or rhythm added later must not break an app already installed.
  `src/test/previewFixtures.test.ts` writes real previews to `openapi/fixtures/room-preview/` and
  the Android tests read the same files. A change to the preview fails the site test; rewriting the
  examples (`pnpm test -u`) runs the Android CI, which says whether the app still understands them.

How to build, sign and test it is in [the Android app](android.md).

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

Pasting the site link in WhatsApp, Slack or Discord shows a card with a title, a description and
`public/og.png`. The tags are in `index.html`, and the services that build the card read only
them, without running the page's JavaScript.

A room link gets its own card: the Worker serves `/r/{slug}` with the tags swapped
(`worker/room-card.ts`). The title carries the room name, the description its goal and an
invitation, and the image is an invite card (`public/og-room-{locale}.png`). All of it is in the
language the room was created in, which the room keeps next to its state (`RoomRecord.locale`,
never sent to the people in it). Rooms created before that field get the language from their
drawn name ("Lontra Calma" is Portuguese), and Portuguese if someone renamed them. Nothing that
changes by the minute goes in, like the phase or who is in the room, because WhatsApp keeps a
card for days. A room that doesn't exist, a lookup over the limit or any error leaves the site's
card, and the page itself never fails because of it.

The images are drawn in `scripts/og-image.html` and `scripts/og-room.html`, which have the
commands to regenerate them at the top.
