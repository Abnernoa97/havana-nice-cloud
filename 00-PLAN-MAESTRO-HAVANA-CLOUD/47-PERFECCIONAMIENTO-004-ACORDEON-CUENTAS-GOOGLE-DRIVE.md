# HAVANA CLOUD · Perfeccionamiento 004 — Acordeón de almacenamiento por cuenta

**Solicitud:** sustituir el Perfil excesivamente largo con 14 cuentas Google Drive por un solo recuadro desplegable «N de N autorizaciones registradas». Dentro, mantener cada cuenta, cuota, sincronización, renovación, añadir cuenta y OAuth exactamente como ya funcionan.

## Implementación

- `src/features/drive/DriveAccountsSection.tsx`: el resumen real existente pasa de `div` estático a `<summary>` dentro de un único `<details>`. La lista completa `googleAccounts.map`, estados, acciones, «Añadir cuenta» y vinculación OAuth siguen sin modificaciones funcionales dentro del desplegable.
- **Cerrado por defecto** cuando entras al Perfil normalmente: no se muestran las 14 fichas hasta pulsar el resumen. Al volver del OAuth, el estado `showAddDriveSetup` ya existente abre el acordeón para exponer el éxito/error o botón «Listo». No se requiere un `useState`, fetch, temporizador ni motor adicional.
- `src/styles/profile/account-access.css`: nuevos estilos locales del acordeón, recuadro único, flecha, foco accesible, animación respetando movimiento reducido; todos los estilos anteriores de cada cuenta se mantienen.
- El texto anterior sobre fechas de autorizaciones previas pasa al interior de la lista. El encabezado solo indica los conteos reales y permite desplegar.
- `tests/`: regresiones del DOM, anidamiento de 14 cuentas, estado de OAuth, cuentas/renovaciones y estilos. El digest histórico CSS se reconstruye en las pruebas excluyendo únicamente los estilos nuevos; el CSS real sí se entrega.

**No se alteran:** Google OAuth, sincronización, cuentas almacenadas, tokens, cuotas, Worker, offline cachés, Android, permisos ni datos de usuarios.

**Verificación:** [GitHub Actions 42103290318](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42103290318), **2/2 SUCCESS**: TypeScript, pruebas de regresión, historial CSS, build PWA, navegador Chrome y suite extendida Offline/Cache/Google Drive/cuotas. Verificación física de abrir/cerrar con cuentas reales pendiente después de publicar.

**Publicación:** mejora **004/010**, verificada técnicamente en `main`, **sin desplegar** (acuerdo de publicar cada diez mejoras verificadas). La versión pública sigue siendo **Worker 648** hasta el próximo corte. Ninguna cuenta vinculada ni dato se modificó.


---

**PUBLICADO EN PRODUCCIÓN · 05/11/2026 21:07 UTC:** Worker **661** al **100 %** en Cloudflare (deployment `6a38f48f-2f6b-4082-ab7d-866555c908f6`, versión `42b612cd-b64f-4334-b2b7-3663df6381c3`). Paquete de seis mejoras 001–006 aprobado expresamente por el propietario para publicación anticipada, junto con las limpiezas CSS 025–030 ya incorporadas en `main`. Fuente compilada `ccc7a99018654144b3dae7c0494f379b9cdb2d97`; el último commit posterior `a5d82b9` solo cambió documentación. GitHub CI `42107286892` 2/2 aprobada; Cloudflare build `2b5dd09c-ee18-4faf-8627-1d7de5aceed9` exitoso. **QA físico posterior al despliegue pendiente**; no confundir con los tests sintéticos. Rollback preparado: Worker **648**, versión `e197ea1f-200d-4961-9b26-65e3a5f6d1ce`. Acta: [Publicación 50](50-PUBLICACION-PERFECCIONAMIENTOS-001-006-WORKER-661.md).
