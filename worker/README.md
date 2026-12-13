# Contact mailbox (Cloudflare Worker)

Sends the contact form, and messages from AI agents, to one verified inbox.

- `POST /message`: the form on the site, checked with Turnstile.
- `POST /agent`: agents without the page, no captcha, at most 8 a day. `GET /agent` explains the fields.
- Close the agent mailbox: set `AGENT_ENABLED` to `"false"` in `cloudflare.config.ts` and deploy.
- Tests: `npm test`.
- Deploy (Windows, cf 0.15 cannot start wrangler by itself): `node node_modules/wrangler/bin/cf-wrangler.js build`,
  copy `.cloudflare/output/v1` to `v0`, keep only `buildContext` in `v0/config.json`, then `cf deploy --prebuilt`.
  The Turnstile secret stays on the Worker; it is only passed (`--secrets-file`) when it changes. Never commit it.
