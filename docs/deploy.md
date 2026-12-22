# Deploy

Pairmodoro fits in Cloudflare's free plan: the app's files are served as static assets of the
Worker, and each room is a Durable Object with SQLite that hibernates between messages.

## Publishing

1. The address is `pairmodoro.com`, in the `routes` line of `wrangler.jsonc`. The domain must be
   an active zone in your Cloudflare account; the DNS record and the certificate are created on
   deploy.
2. Publish:

   ```sh
   pnpm exec wrangler login
   pnpm run deploy
   ```

   Use `pnpm run deploy`: `pnpm deploy` alone is a different pnpm command.
3. Go through the [dashboard checklist](#cloudflare-dashboard) before sharing the address.
4. Check the live site with `pnpm smoke:api https://your-domain`.

Publishing is not tied to a version. Tags and release notes are created when commits reach `main`
(see [CONTRIBUTING.md](../CONTRIBUTING.md#releases)), so production can be behind the latest one.

The `*.workers.dev` address is off on purpose: it skips the WAF and your domain's rules. The
seconds-long demo rhythm is also off in production (`ALLOW_DEMO_RHYTHM` in `wrangler.jsonc`).

## Secrets

Everything optional stays off without its secret. Locally, the same names go in `.dev.vars` (see
`.dev.vars.example`).

| Secret | Turns on |
| --- | --- |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Push notifications and habit reminders. Generate the pair with `node scripts/vapid-keys.mjs`. Changing the pair invalidates existing subscriptions. |
| `POSTHOG_KEY` | Usage analytics (see [security and privacy](security.md#usage-analytics)). |
| `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN` | The Slack app (see [Slack](slack.md)). |

```sh
pnpm exec wrangler secret put VAPID_PUBLIC_KEY
```

## Cloudflare dashboard

What the code can't reach. Everything below exists on the Free plan, except alerts, which vary per
account.

- **SSL/TLS, Edge Certificates:** turn on *Always Use HTTPS* and set *Minimum TLS Version* to 1.2.
- **Security, WAF, Managed rules:** check that the *Cloudflare Free Managed Ruleset* is on.
- **Security, WAF, Rate limiting rules:** the Free plan gives one rule, counted per IP in 10 s
  windows. Suggestion: path starting with `/api/` or equal to `/mcp`, 100 requests in 10 s, 10 s
  block. It stops bursts before they reach the Worker; the per-minute limits live in the code.
- **`www`:** a `www` DNS record (proxied) and a rule in Rules, Redirect Rules send
  `www.pairmodoro.com` to `pairmodoro.com`, keeping path and query.
- **Notifications:** turn on the denial-of-service attack alert and see which Workers alerts the
  account offers. Protection against those attacks is automatic on every plan.
- **Careful with anything that injects scripts** (Bot Fight Mode, Rocket Loader, automatic Web
  Analytics): the content policy blocks inline scripts. Bot Fight Mode can also challenge API calls
  and accepts no exceptions. If you turn any of them on, test creating and joining a room right
  after.
