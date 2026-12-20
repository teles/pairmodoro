# Slack app

The `/pairmodoro` command and the "Nova sala de foco" shortcut (its name in `manifest.json`) open a form with the session length,
the session goal and the channel. Text after the command becomes the goal (`/pairmodoro review the
PRs` opens the form with it filled in).

- **The room message updates itself** at every phase and when people join or leave: "🍅 Focusing ·
  cycle 2 of 4 · ▰▰▱▱▱ · until 15:25", with the names of who is in the room. Slack shows the time
  in each person's time zone. At the end it becomes the summary, and when the room expires it loses
  its buttons.
- **The progress bar** has 5 steps and moves by editing the message: in a 25 min focus, every
  5 min. People in the channel see time pass without getting notified. A GIF wouldn't work: it
  starts playing when it shows up on each screen and doesn't know what time it is.
- **"Notify me here"** sends, by direct message, the start of each focus and each break, the
  warning that focus comes back in 30 seconds and the end of the session. Tapping again turns it
  off.
- **Nobody owns a room created from Slack:** whoever joins first becomes the admin.
- **What the app stores:** the channel and the room message, and who asked to be notified. It sits
  with the room, outside the state sent to the browser, and disappears when the room expires.
  Analytics only get the origin (`source: slack`), with the person turned into a code.

## Code

Everything Slack lives in `worker/slack/`, plugged into the room through
[integrations](architecture.md#integrations):

| File | What it does |
| --- | --- |
| `routes.ts` | Command, shortcut, form submission and buttons, after checking the signature |
| `integration.ts` | The room hooks: editing the message, direct messages, the 30 s warning |
| `views.ts` and `text.ts` | Form, message and copy, as pure functions of the room state |
| `installations.ts` | The bot token of each workspace |
| `manifest.json` | The app configuration in Slack (commands, shortcut, scopes, URLs) |

`manifest.json` is the source of the app configuration: to create or fix the app, paste it in
api.slack.com/apps (a test checks that it matches the routes in the code).

Scopes: `commands`, `chat:write`, `chat:write.public` (post in public channels without joining
them) and `users:read` (the user's language). In a private channel, someone needs to type
`/invite @Pairmodoro` first.

## Running locally

In the Slack app, turn on Socket Mode and create an app token with `connections:write`. Fill the
Slack variables in `.dev.vars` (see `.dev.vars.example`) and run, in two terminals, `pnpm dev:api`
(after a `pnpm build`) and `pnpm dev:slack`. Slack delivers the commands through the connection
the script opens, without a tunnel, and the script forwards them to the `/api/slack/*` routes,
signed as Slack would sign them.

## Production

Turn off Socket Mode and point the command and the interactions to
`https://pairmodoro.com/api/slack/commands` and `https://pairmodoro.com/api/slack/interactions`.
The Worker secrets are the app's Signing Secret and the bot token:

```sh
pnpm exec wrangler secret put SLACK_SIGNING_SECRET
pnpm exec wrangler secret put SLACK_BOT_TOKEN
```

Without the Signing Secret, the Slack routes answer 404.

For now the app works for a single workspace, with the bot token as a secret. The room already
stores the workspace and asks for the token by it (`installations.ts`). For others to install it,
what's missing is the installation flow ("Add to Slack"), storing one token per workspace (in D1,
for example) and deleting it when the app is removed.
