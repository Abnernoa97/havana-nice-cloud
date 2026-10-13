# LOCAL FIRST — Staging configuration (not deployed)

`wrangler.local-first-staging.jsonc` deliberately defines the separate Worker name `havana-nice-cloud-local-first-staging`. It does not alter the production `wrangler.jsonc`, and no release scripts or automatic deployment workflows are added.

**Warning:** a different Worker name alone is NOT proof of complete isolation. Before a deployment, inspect and confirm the actual Cloudflare account, Durable Object namespace, routes, environment variables, bindings, OAuth callback and Google credentials. Verify that the staging Worker cannot reach production account records or Google Drive originals. Only use synthetic media.

**Current gate:** DO NOT DEPLOY. GitHub does not expose Cloudflare dashboard configuration through the available connector. No credentials should be committed. A separate developer-controlled staging deployment may be approved only after the settings are verified directly in Cloudflare.

## Operator-only Cloudflare verification

Before any publish, in Cloudflare **Workers & Pages → havana-nice-cloud → Settings → Bindings** inspect the `GOOGLE_ACCOUNTS` Durable Object binding and its namespace/class. Also inspect **Settings → Build** to confirm which branch auto-deploys and whether preview branches automatically deploy. Do not edit or reveal secrets.

Then verify staging is a **different Worker project**, with an independently provisioned DO namespace and no service binding to production. The config file is merely a proposal; no such staging resource is known to exist.

If Cloudflare displays only production or failed previews, stop. Do not use the production URL or production Google OAuth callback as a test endpoint. A green GitHub check does not prove DO separation.

## Release checklist — production namespace explicitly identified

Verified visually by operator on 2026-10-13:
- Production Worker: `havana-nice-cloud`.
- Production Durable Object binding: `GOOGLE_ACCOUNTS`.
- Production namespace/class shown in Cloudflare dashboard: `havana-nice-cloud_GoogleAccountStore`.

Before staging is enabled, the new Worker must show `GOOGLE_ACCOUNTS` targeting **`havana-nice-cloud-local-first-staging_GoogleAccountStore`**, or another namespace proven distinct from `havana-nice-cloud_GoogleAccountStore`. This expected name is a verification target, **not proof that Cloudflare created it**.

### Hard stop conditions

- If staging points to `havana-nice-cloud_GoogleAccountStore`, do not deploy or test.
- If staging inherits production OAuth secrets or access credentials, do not open authenticated flows.
- If staging exposes production Drive items or accounts, stop testing immediately.
- If the Cloudflare dashboard's preview bindings cannot be inspected, do not assume a preview is isolated.
- Do not click Deploy on the production binding editor; this would update the production Worker.

### Safe order

1. Confirm source GitHub branch and Cloudflare build/deployment settings, including production branch and preview behavior.
2. Arrange isolated staging environment and staging-only credentials through Cloudflare (not GitHub).
3. Inspect the staging Durable Object **after** it exists, before any account connection or media write.
4. Use synthetic/test data only. Verify anonymous access is blocked and no production accounts appear.
5. Explicit approval is required before any rollout to `main`.
