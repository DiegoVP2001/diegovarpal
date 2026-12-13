# Contact mailbox (Cloudflare Worker)

Sends the contact form, and messages from AI agents, to one verified inbox.

- `POST /message`: the form on the site, checked with Turnstile.
- `POST /agent`: agents without the page, no captcha, at most 8 a day. `GET /agent` explains the fields.
- Close the agent mailbox: set `AGENT_ENABLED` to `"false"` in `cloudflare.config.ts` and deploy.
- `POST /visit`: the site's `middleware.js` notes visits from agents and search engines (date, agent name,
  path, country and the Accept header; no IP; kept 12 months). Needs the `VISIT_KEY` secret here and the variable in Vercel.
  Read them (times in UTC):
  `cf d1 query d3db561b-530f-4b76-8440-9fb97d1b6d68 --sql "SELECT at, agent, path, country, accept FROM visits ORDER BY at DESC LIMIT 100"`
- `GET /visits` with `VISIT_READ_KEY`: the log as CSV (Chile time), read only. A workflow in the private repo
  copies it to `visitas/visitas.csv` on Fridays at 23:30 (America/Santiago). Local key: `web/.env.visits` (ignored).
- Tests: `npm test`. Site filter tests: `node --test` inside `web/test/`.
- Deploy (Windows, cf 0.15 cannot start wrangler by itself): `node node_modules/wrangler/bin/cf-wrangler.js build`,
  copy `.cloudflare/output/v1` to `v0`, keep only `buildContext` in `v0/config.json`, then `cf deploy --prebuilt`.
  The Turnstile secret stays on the Worker; it is only passed (`--secrets-file`) when it changes. Never commit it.
