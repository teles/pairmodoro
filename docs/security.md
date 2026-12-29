# Security and privacy

To report a vulnerability, see [SECURITY.md](../SECURITY.md).

## The link is the key

There are no accounts: whoever has the link gets in. That is why every address ends in a random
6-character code (`/r/calm-otter-k7m2xq`), which gives hundreds of millions of combinations per
name, and room lookups are rate limited per IP. People can pass the link on; removing someone
takes them out of the room but doesn't stop them from coming back through it.

**Each browser keeps its own key**, drawn on the first visit and never shown to other people. It
tells the server who the admin is and gives a person their seat back when the page reloads.

**A room link's preview shows its name and goal.** WhatsApp, Slack and the like build the card
from the page the Worker serves for `/r/{slug}`. It carries the room name and goal, which anyone
with the link already sees in the room preview, and nothing about the people in it. The lookup
counts against the same per-IP limit as the API preview. Whoever creates or runs the room can write
both, so the name and the goal go in escaped, as text, in the card and in the Slack messages.

**The pomodoro history never leaves the device.** How many focuses a person finished each day is
kept in the browser's `localStorage` (`src/room/history.ts`), next to the habits, and is not sent
anywhere. So are the "keep the screen on" and "confirm before leaving" choices.

**The Android app only hears the room address.** The Android app (`android/`) opens this site in
Chrome as a Trusted Web Activity. Once it opens a message channel, the page tells it which room the
person is in and when they leave it (`src/room/twa.ts`): only the address, the same one the link
carries. Chrome only opens that channel for the app that `/.well-known/assetlinks.json` names with
`use_as_origin`, and it stamps each message with the site and the app's package. The page ignores any
other origin. Outside the app, nothing is sent. The app keeps the address on the phone, out of
Android's backups.

**The Android widget only reads the public preview.** It asks `GET /api/rooms/{slug}` for the rooms
it follows, with no account, key or device identifier, under the same per-IP limit as everyone else.
It keeps the last answer on the phone (the room name and the names and colours of the people in it)
to redraw without the network, and forgets a room when no widget follows it any more. The widget's
receiver and its "Which room to follow?" screen are not exported: only the system and the app reach
them.

## OWASP Top 10 (2025)

| Item | In Pairmodoro |
| --- | --- |
| A01 Access control | Room addresses can't be guessed. Admin actions are checked on the server (`shared/room.ts`). Creating a room, opening the WebSocket and the MCP endpoint refuse requests coming from another site. |
| A02 Misconfiguration | Security headers on the site (`public/_headers`) and on the API (`worker/http.ts`): a content policy that only accepts files from the site itself, no iframes, no `Referer`, HTTPS only. No `*.workers.dev`. Errors are generic. |
| A03 Supply chain | Installs locked by `pnpm-lock.yaml`. New versions wait 7 days (`pnpm-workspace.yaml` and Dependabot). Install scripts only for the packages allowed in `package.json`. CI actions pinned by commit. `pnpm audit` on every push. |
| A04 Cryptography | Keys and codes come from `crypto.getRandomValues`. No password is stored. HTTPS is handled by Cloudflare. |
| A05 Injection | React escapes all text and the code uses no raw HTML. Nickname, room name, goal, task and chat arrive with limited length and without invisible or control characters. There is no SQL built from strings, and calls to other servers go to fixed addresses (analytics, Slack) or, for push, only to the known push services. |
| A06 Insecure design | Limits on everything that comes from outside: 8 people per room, 2 KB per message, 20 events every 10 s per connection, 10 rooms and 120 lookups per minute per IP, and 60 requests per minute on the MCP endpoint. An idle room disappears after 7 days. |
| A07 Authentication | No accounts in v1. The browser key has its format and length checked on input and is never sent to other people. |
| A08 Integrity | No script, font or style comes from third parties: everything ships from the build. |
| A09 Logging and alerting | The Worker logs refusals by origin, exceeded limits and connections dropped for abuse, without storing IPs or room addresses. Logs stay in the dashboard (Workers Logs). |
| A10 Error handling | When in doubt, refuse: an invalid body, an address outside the pattern or a limiter failure never become access. |

`pnpm smoke:api` checks these protections against a running Worker; with `--burst`, it also
checks the per-IP limits.

## Usage analytics

The server tells PostHog (EU region) when something relevant happens: a room was created, someone
joined, a focus started, a cycle ended, someone answered "how did your focus go", a chat message
was sent, the session ended, and the session score (1 to 5, with what weighed, picked from fixed
options). The code is in `worker/metrics.ts`.

- **Nothing runs in the browser:** no third-party script, no cookie and no new identifier on the
  device. The content policy stays closed.
- **What is sent:** the event type and numbers (cycle, people present, rhythm, focus minutes,
  session score). At the end of each focus, each `cycle_completed` also carries the person's
  fastest round trip to the room and how far behind the old clock math would have left them
  (`clock_rtt_ms`, `clock_lag_ms`), and the room sends one `clock_checked` with the spread
  between people. The browser reports those two numbers to the room after each clock round. A created room says whether its creator named it (`named`, never the name itself) and where it came from: the site, a habit (`source: habit`),
  `/new` (`source: new`), Slack, or an AI assistant through MCP (`source: mcp`). A room created
  on the site also says which known site the visit came from (`origin`): Product Hunt, LinkedIn,
  TabNews, GitHub, Hacker News, X or a search engine. The browser reads it once, from the link's
  `ref` or `utm_source` or from the referring site, keeps only that name in the tab
  (`sessionStorage`) and removes the tracking marks from the address. The address the person
  came from is never sent (`src/room/origin.ts`).
- **A score belongs to whoever gave it:** it stays on the server, outside the state sent to the
  room, so nobody sees other people's scores, not even through the browser.
- **What is never sent:** room address and name, nicknames, goals, tasks, chat text and IP.
- **People and rooms become codes:** each person shows up as a code derived from the browser key,
  with no way back to the key. That shows who comes back without knowing who they are.
- **On and off:** `pnpm exec wrangler secret put POSTHOG_KEY` turns it on. Without that secret
  (local development, forks) nothing is sent.

## Known limits

- **The Free plan's daily quota.** A slow attack spread over many IPs can spend the day's request
  quota. The home page stays up (static files don't count), but creating and joining rooms stops
  until the quota renews. It doesn't generate charges.
- **Per-IP limits** also catch people who share an IP: a big group behind one network can hit
  them. The limits in the code are approximate and counted per Cloudflare region: in production
  tests, the creation limit fired at twice the configured number and the lookup limit only reacted
  to strong bursts. The WAF rule is what really holds bursts (see [deploy](deploy.md#cloudflare-dashboard)).
- **Removing isn't banning.** Locking a room is out of v1.
