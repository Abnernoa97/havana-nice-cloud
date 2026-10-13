# LOCAL FIRST — Staging configuration (not deployed)

`wrangler.local-first-staging.jsonc` deliberately defines the separate Worker name `havana-nice-cloud-local-first-staging`. It does not alter the production `wrangler.jsonc`, and no release scripts or automatic deployment workflows are added.

**Warning:** a different Worker name alone is NOT proof of complete isolation. Before a deployment, inspect and confirm the actual Cloudflare account, Durable Object namespace, routes, environment variables, bindings, OAuth callback and Google credentials. Verify that the staging Worker cannot reach production account records or Google Drive originals. Only use synthetic media.

**Current gate:** DO NOT DEPLOY. GitHub does not expose Cloudflare dashboard configuration through the available connector. No credentials should be committed. A separate developer-controlled staging deployment may be approved only after the settings are verified directly in Cloudflare.

## Operator-only Cloudflare verification

Before any publish, in Cloudflare **Workers & Pages → havana-nice-cloud → Settings → Bindings** inspect the `GOOGLE_ACCOUNTS` Durable Object binding and its namespace/class. Also inspect **Settings → Build** to confirm which branch auto-deploys and whether preview branches automatically deploy. Do not edit or reveal secrets.

Then verify staging is a **different Worker project**, with an independently provisioned DO namespace and no service binding to production. The config file is merely a proposal; no such staging resource is known to exist.

If Cloudflare displays only production or failed previews, stop. Do not use the production URL or production Google OAuth callback as a test endpoint. A green GitHub check does not prove DO separation.
