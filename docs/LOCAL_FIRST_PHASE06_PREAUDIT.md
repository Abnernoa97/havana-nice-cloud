# HAVANA CLOUD 3 — Fase 06, auditoría previa (sin cambios de backend)

## Evidencia del código actual

- `src/offline.ts` conserva un solo snapshot en IndexedDB (`hn-cloud-private-offline-v1`, registro `meta/catalog`). La lectura y escritura del snapshot dependen del opt-in `offlineSettings().enabled`.
- `src/main.tsx` ya presenta el catálogo previamente guardado antes de la verificación de red y luego intenta `/api/bootstrap` con `If-None-Match` y ETag.
- Un HTTP 304 aprovecha el snapshot sin reconstruir la cuadrícula; HTTP 200 guarda un snapshot nuevo.
- Las imágenes ya usan Cache Storage `hn-cloud-private-photos-v1`, y los recibos asociados verifican versiones.
- Existen contadores locales de bootstrap 200/304/error. **No** representan por sí mismos lecturas SQL facturadas.

## Pendientes de fase 06

1. Distinguir conscientemente cache de catálogo **no multimedia** de opt-in de descargas offline, sin hacer legibles álbumes privados a cuentas ajenas ni ampliar exposición tras cerrar sesión. No crear un segundo catálogo ni habilitarlo antes de diseñar invalidación y acceso autorizado.
2. Medir rutas y frecuencia reales de llamadas a `loadPrivateData()`, foreground y reconexiones. Evitar solicitar bootstrap cuando el estado remoto ya se verificó y nada ha cambiado, respetando los casos de cambios de Drive.
3. Auditar Worker/DO SQLite antes de elegir cursores/versiones incrementales. Un ETag ahorra ancho de banda pero no garantiza menos lecturas SQL.
4. Establecer contadores comparables de operaciones SQL, HTTP y tiempos de primera cuadrícula; medir en condiciones equivalentes antes/después.
5. Validar aislamiento de usuarios, 401/403, cierre de sesión, dispositivos offline y datos borrados antes de activar cualquier modificación de catálogo.

## Puerta de seguridad

PR #19 (fase 05.3) sigue experimental. Los tres contratos del código pasaron verificación estática directa. No se observaron ejecuciones de GitHub Actions para el commit del workflow; no dar CI por aprobado. No fusionar, desplegar ni comenzar migraciones de catálogo sin completar esta puerta.

## Exclusiones explícitas

Google Drive originales, `worker/`, credenciales, Smart Offline Sync, Service Worker, visor, Media3, Android, diseño y ramas de respaldo permanecen intactos.
