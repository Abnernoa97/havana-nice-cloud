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

## Regla permanente de recuperación de cuota SQL — incidencia cerrada 06 diciembre 2026

20:55 hora México (2026-12-07 02:55 UTC): propietario confirma «Ya quedó» tras publicar 1145; acceso recuperado en su teléfono. El contador oficial ya estaba bajo el límite (26,419/5,000,000 lecturas al consultar). La protección anterior podía persistir `hn-cloud-quota-until` hasta la medianoche UTC siguiente tras un error de cuota atrasado. El valor exacto de localStorage del teléfono no se inspeccionó, por lo que la causa concreta se considera altamente probable, no demostrada de forma aislada.

Contrato obligatorio para futuros cambios: no persistir bloqueos de cuota de un día entero tras una negativa. `src/services/catalog-conditional-version.ts` conserva `nextCloudQuotaResetUtc` (00:00:15 UTC) y `nextCloudQuotaProbeUtc` (mínimo entre siguiente reset y ahora + 15 min). `src/app/App.tsx` descarta plazos heredados fuera de esa ventana al inicializar, limita las nuevas pausas y reutiliza la reconexión foreground existente; no agregar otro polling. El intervalo de recuperación existente es de 15 min: la pausa máxima no garantiza un intento exacto al minuto 15 si la app está en segundo plano o el intervalo no coincide. Solo respuesta autenticada 200 con catálogo certificado o 304 con snapshot verificado puede restaurar el acceso; 401/403 sigue fail-closed. No borrar IndexedDB, originales, caché, cuentas ni credenciales como tratamiento de cuota. No confundir cuota agotada, errores de autorización y fallo de red. Mantener el presupuesto de SQL, no repetir lecturas masivas ni eliminar protección para forzar acceso.

Regresión obligatoria: `tests/catalog-conditional-header-fallback.test.mjs` prueba límites UTC, rechazo de plazo heredado y guarda de recuperación; CI #1115 aprobada. En futuras modificaciones de reconexión comprobar agotamiento antes de las 18:00 MX, respuesta atrasada después de reset, cierre/reapertura con bloqueo antiguo, recuperación online certificada y preservación de datos locales. La confirmación del propietario acredita recuperación en este incidente; no certifica ausencia universal de fallos ni todas las transiciones físicas. Cualquier reincidencia debe contrastar Analytics y estado de catálogo antes de cambiar código. Versiones estables 1145/42, HD OFF, C13 real pendiente. Incidencia cerrada; no se requiere otro despliegue por este registro.
