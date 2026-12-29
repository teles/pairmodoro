# Features

How Pairmodoro behaves, for people working on it. For the overview, see the
[README](../README.md).

## Sessions

A room has two session lengths:

- **Short:** 1 focus of 25 min and 1 break of 5 min (30 min).
- **Long:** 4 focuses of 25 min, with 5 min breaks and a last break of 15 min (2 h 10).

The session ends when the last break reaches zero, and the summary shows up. Chat messages last
the whole session: during focus they stay visible but read-only, and people write again on the
break. The admin can pause focus for everyone, skip to the break, add 5 minutes to a break or end
the session. "One more round" takes the room back to the lobby.

A room gets a drawn name ("Calm Otter") unless its creator writes one on the home page (up to 40
characters). The address comes from the name, plus the random code (`/r/design-team-k7m2xq`).
Whoever runs the room can rename it from the header at any time, and everyone sees the new name
right away; the address never changes, so links already shared keep working. Rooms created from
Slack, MCP or a habit start with a drawn name.

Opening `/new` creates a room with the home page default (long session) and joins it. People who
already have a nickname go straight in; the others pass through the lobby. Search engines are kept
out of that address (`robots.txt` and `noindex`).

## Demo

`/demo` shows a room with people in it to whoever arrives alone. It is a session of about three
minutes (2 focuses of 40 s) with three simulated teammates who write tasks, check in and chat on
the break. A card explains each phase, and the end invites people to create a real room. It all
runs in the visitor's browser with the same room rules (`src/demo/`): nothing is created on the
server, and the demo shows up neither in "Back to a room" nor in the analytics.

## Room harvest

Each focus that ends on the clock adds one tomato per person who did it together to the room's
basket. That means the person was in the room at the end, wasn't on "Be right back" and joined
before the middle of the focus. Someone who dropped less than 2 minutes ago keeps their seat and
also picks. People who join in the second half pick from the next focus on.

A dropped connection is not the same as leaving: a phone that goes to sleep drops it without the
person going anywhere. After 2 minutes the person leaves the people list, but the room keeps
their seat until the next round starts (`seats` in the room record, never sent to browsers).
Coming back with the same browser gives them the same seat: task, picked focuses and, if the same
focus is still running, their place in it, so they are not treated as someone who joined late.
Leaving by the button gives the seat up.

If the focus ends on the clock while they are away, their tomato waits for them. They pick it
when they come back, as long as the next focus has not started: during the break, on the summary
screen after the last focus, or in the lobby if the room went back to it. Someone who never
comes back picks nothing, and someone who was late or on "Be right back" has no tomato waiting.
Once a new focus has started, the rule for someone arriving applies to it.

A focus ends on the clock even with nobody connected, as long as someone can still come back to
it: the break starts and the phase notification goes out. The room never starts a focus for
nobody, though: if the break ends with nobody connected, the room goes back to the lobby.

During focus the basket sits quietly under the people list, with the current tomato ripening with
the clock. The break shows who picked, and the summary shows how many tomatoes the round picked.
The basket adds up while the room exists and never shows per-person totals, so it doesn't turn
into a ranking (`harvest`, `roundHarvest` and `lastHarvest` in the state).

## Habits

On the home page of returning visitors, people can create up to three habits, like "Reading · 1
pomodoro a day". Each card shows whether today is done, the current streak and the last two weeks.
The card's button opens the habit's fixed room with the habit as the goal; if it expired or
doesn't exist yet, it creates another one (short session, or long when the goal is 4).

The habit room is a normal room: people can send the link to someone and do it together. A focus
counts for the habit when the person picked a tomato in it; skipping to the break or ending
midway doesn't count. The room counts this per person (`focusCount` in `shared/room.ts`) and the
browser adds it to the habit (`src/room/habits.ts`). Habits live only in the browser, without an
account: they disappear if it is cleared and don't move between devices.

Someone who joins another person's habit room sees "Do it together every day" at the end. One tap
creates the same habit in their browser, linked to the same room, and the focus they just did
already counts.

## Notifications

With notifications on, the browser shows one at each phase change while the tab is hidden. With
the tab closed or the app frozen by the phone, the server sends a push instead, without
duplicates. The request lasts until the end of the session; leaving or being removed cancels it.

Each habit can also have a reminder at a set time, every day or only on the weekdays picked in
the habit's form. It is only sent if the day's goal isn't met yet (the browser tells the server
when it is). Tapping it opens `/h/{habit}`, which goes straight to the habit's room, or creates a
new one if it expired, like the button on the card. A tab already on the home page is taken
there; a tab in another room is left alone, and the room opens in a new one. Push is sent by the Worker itself, with plain
WebCrypto (`worker/push/webpush.ts`, RFC 8291 and 8292), and only to the known push services
(Google, Mozilla, Apple, Microsoft). On iPhone and iPad, notifications need the installed app.

Without VAPID keys all of this is off and the controls are hidden. See [deploy](deploy.md#secrets).

## Room settings

The "Settings" button in the room holds what only affects the person looking:

- **Ambient sound:** lo-fi, rain, café or brown noise, with volume. It plays in the lobby and
  during focus, goes quiet on breaks and comes back on the next focus. Lo-fi and rain are public
  domain recordings stored in `public/audio/`. Café and brown noise are generated in the browser,
  in a worker (`src/room/ambient-render.ts`). Nothing comes from an outside service.
- **Sound cues** at phase changes.
- **Browser notifications.**
- **Keep the screen on:** while the session runs, focus and breaks, the device doesn't dim or lock
  by itself, so a phone left on the desk keeps its place in the room and plays the cue for the next
  focus (`src/room/wakeLock.ts`, Screen Wake Lock). The browser drops the lock when the page goes
  out of view and the room asks again when it comes back. Browsers without it don't show the switch.
- **Confirm before leaving:** during focus, the "Leave" button and the logo ask first, saying how
  much is left, and the browser asks before closing or reloading the tab (`src/room/unload.ts`).
  The browser's own question can't be reworded and mobile browsers mostly skip it; the back
  button is not intercepted.
- **Theme:** light, dark or the system one. Outside the room, the theme sits next to the languages.

The two switches start off and are remembered per device (`src/room/prefs.ts`), for every room.

## Pomodoro history

Every focus that ends by the clock with the person in the room goes into their own history, alone
or in a group, in any room. It is the harvest rule seen from one person's side
(`member.focusCount`), and the demo doesn't count. The history lives only in the browser
(`src/room/history.ts`): pomodoros and focus time per day for the last 400 days, plus a running
total. Nothing is sent to the server, and clearing the site data erases it.

- **Home page:** returning visitors with at least one pomodoro see "Your pomodoros": today, this
  week and the total, and a map of the last 16 weeks (12 on a phone) that gets redder with each
  pomodoro, up to four in a day.
- **End of session:** "Your day" shows today's and the week's count with the last seven days,
  and links to the card on the home page.

A room the browser sees for the first time only sets the starting point: what the person already
had there is not counted as today's.

## Small things

- **Tab icon:** the tomato fills from the bottom as the phase goes by. Red in focus, orange on
  breaks and grey when focus is paused (`src/room/favicon.ts`).
- **Mini window:** in desktop Chrome and Edge, a button in the room header opens a small window
  that stays on top, with the phase, the timer, the cycle and pause or resume for whoever controls
  the timer (`src/room/pip.ts`). Other browsers don't show the button.
- **Logo:** in the room header it leads to the home page without leaving the room: the connection
  closes, the seat is kept and the room stays under "Back to a room".
- **Home page:** first-time visitors see the introduction, the create room form, the field to
  paste a link and how it works. Returning visitors (they created or joined a room, or have a
  habit) see shortcuts: a greeting, "New room" with the nickname filled in and the optional room
  name, recent rooms, the pomodoro history, the habits and a collapsed "How it works". A recent
  room with people in it is highlighted, and an ended one can be recreated with the same rhythm
  and goal.
- **Privacy and terms** are at `/privacy` and `/terms`, in the three languages
  (`src/legal/content.ts`). If what the app stores or measures changes, update the text and its
  date there.

## Installable app and offline

Pairmodoro can be installed as an app (PWA). On Android and on desktop Chrome or Edge, the
"Install" button opens the browser's dialog. Chrome only allows it after a tap and 30 seconds on
the site; until then, on Android, the button shows the way through the browser menu. iPhone and
iPad have no such dialog: the button shows the Safari steps.

The app doesn't work offline. The service worker (`public/sw.js`) replaces the browser's error
page with a "No connection" page, in the language and theme chosen on the site, that reloads by
itself when the network is back. It doesn't cache the site, so nobody gets stuck on an old
version after a deploy; it only keeps the two fonts so that page looks right. With the app
installed, long-pressing the icon (Android) or right-clicking it (desktop) shows a "New room"
shortcut.
