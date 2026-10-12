# HAVANA CLOUD 3 — Cloudflare quota monitor (private)

The profile panel **Consumo de Cloudflare** is read-only. It calls `GET /api/admin/cloudflare-usage` only while the profile's panel is expanded, with 5-minute foreground polling. The Worker keeps the GraphQL response in ephemeral memory for 2 minutes, avoiding catalog queries entirely. There are no background jobs, emails, push notifications, extra databases, or Google Drive writes.

## Connect safely (Cloudflare dashboard)

1. Open Cloudflare → **Manage Account / API Tokens** → **Create Token** → **Custom token**.
2. Restrict it to **Account → Account Analytics → Read** and the single Cloudflare account used by HAVANA CLOUD. No Workers Edit, Durable Objects Edit, or Google Drive permissions.
3. Open the existing Worker **havana-nice-cloud** → **Settings → Variables and Secrets** and add:
   - `CF_ANALYTICS_TOKEN` as a **Secret**, never a plain visible variable.
   - `CF_ANALYTICS_ACCOUNT_ID` as an environment variable: your Cloudflare **32 hexadecimal-character Account ID**.
   - `CF_ANALYTICS_NAMESPACE_ID` as an environment variable: the **32 hexadecimal-character namespace ID** from Durable Objects → `havana-nice-cloud_GoogleAccountStore` → namespace details.
4. Do **not** paste the token into ChatGPT, GitHub, the source, an issue, or an on-device form. Save only through Cloudflare's secret editor. `wrangler.jsonc` has `keep_vars: true`, so preserve these settings on future Workers Builds.
5. Open HAVANA CLOUD → **Perfil → Consumo de Cloudflare** → **Monitor de consumo SQL**. On first setup, an eventual Worker deployment/config refresh may be required; do not create new Durable Objects or reauthorize Google accounts.

## What is shown

- Day-by-day SQL rows read and written for the specified namespace, compared with **all** Durable Objects in the account.
- Quota percentages and alerts use **account-wide** totals, because the Workers Free allocation is shared: 5,000,000 SQLite rows read/day and 100,000 rows written/day, resetting at **00:00 UTC**.
- Yesterday and today are **UTC calendar days**, not rolling 24-hour periods.
- Sampled/lagging analytics may be delayed; figures are observational, not real-time enforcement. The monitor cannot stop an already running full sync or guarantee a quota will not be exceeded.
- The limits are **free-tier reference ceilings**; the dashboard cannot verify whether your account is subscribed to Paid.
- No samples and API failures do not display fake zero usage.
- Alerts are displayed **only inside the open screen**. Background alerts/push notifications are not implemented.

## Troubleshooting

- **Pending configuration**: an ID or secret is missing or malformed; never use a personal global API key.
- **GraphQL error**: check Account Analytics Read authorization and IDs; the API may also change its schema.
- **No samples**: Cloudflare returned no metrics in the two UTC days; it does not prove zero usage.
- **HTTP 401**: session expired; return to the application.
- **External GraphQL API**: `https://api.cloudflare.com/client/v4/graphql`; no token or namespace details are ever returned to browser.
- **No automatic requests**: if profile or usage panel is not open, the monitor performs no polling.

References:
- https://developers.cloudflare.com/durable-objects/observability/metrics-and-analytics/
- https://developers.cloudflare.com/analytics/graphql-api/getting-started/authentication/api-token-auth/
- https://developers.cloudflare.com/durable-objects/platform/pricing/
