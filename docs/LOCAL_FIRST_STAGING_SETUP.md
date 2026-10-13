# LOCAL FIRST — Staging configuration (not deployed)

`wrangler.local-first-staging.jsonc` deliberately defines the separate Worker name `havana-nice-cloud-local-first-staging`. It does not alter the production `wrangler.jsonc`, and no release scripts or automatic deployment workflows are added.

**Warning:** a different Worker name alone is NOT proof of complete isolation. Before a deployment, inspect and confirm the actual Cloudflare account, Durable Object namespace, routes, environment variables, bindings, OAuth callback and Google credentials. Verify that the staging Worker cannot reach production account records or Google Drive originals. Only use synthetic media.

**Current gate:** DO NOT DEPLOY. GitHub does not expose Cloudflare dashboard configuration through the available connector. No credentials should be committed. A separate developer-controlled staging deployment may be approved only after the settings are verified directly in Cloudflare.
