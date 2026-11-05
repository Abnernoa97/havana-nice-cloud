# HAVANA CLOUD · Perfeccionamiento 003 — OAuth de Google Drive sin enlace manual obsoleto

Solicitud: retirar por completo el antiguo paso **1 · Enlace de autorización** bajo Perfil → Añadir cuenta, incluidos pegar URL, validación de console.cloud.google.com, «Abrir mi enlace», estado, props y estilos sin consumidor. Conservar la tarjeta **2 · Vincular Google Drive** y el OAuth real.

- `DriveAccountsSection.tsx`: se elimina todo el formulario manual. La tarjeta con **2**, el botón «Vincular cuenta», los indicadores de éxito/error y sus callbacks mantienen estructura y comportamiento; solo se actualiza el texto que seguía remitiendo a Google Cloud Console.
- `useDriveSetupState.ts`: eliminado el lector/escritor local del enlace manual y la navegación ajena a OAuth. Se conservan `hn_drive_setup_open`, `hn_drive_link_in_progress`, el estado de retorno `google=connected` y el endpoint `/api/oauth/google/start`.
- `App.tsx`: eliminadas las props y funciones antiguas, sin duplicar estado.
- `styles/drive/setup.css`: quitados selectores de formulario obsoleto y estilos inactivos del primer paso, conservando el diseño y foco del botón activo.
- `tests/`: nuevas regresiones para un solo bloque de vinculación; el historial CSS antiguo se reconstruye **solo en la prueba de hash**, nunca en estilos de producción.

**Fuera de alcance:** no modificar backend Worker, credenciales, sesiones de Google, tokens, cuentas Drive, archivos, almacenamiento Offline ni Android 1.1.13. El viejo valor de localStorage ya no tiene ningún lector/escritor en ejecución; no se vacían cachés ni almacenamiento del usuario.

**Validación técnica:** [GitHub Actions 42102070612](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42102070612) **2/2 SUCCESS**: TypeScript, tests de contratos OAuth/Drive, hash histórico CSS, build PWA y navegador Chrome; suite extendida Offline/Cache/Drive/cuotas. La primera ejecución pasó 208/209 pruebas principales, con una prueba de CSS que esperaba una secuencia de escape obsoleta; se corrigió el propio test y la repetición aprobó íntegramente.

**Estado:** perfeccionamiento **003/010** registrado en `main`, técnicamente verificado. **No publicado** hasta completar el bloque acordado; la versión pública sigue siendo Worker 648 y la validación física de este cambio queda pendiente del despliegue. Mantener intactos usuarios, sesiones, cuentas y datos.


---

**PUBLICADO EN PRODUCCIÓN · 05/11/2026 21:07 UTC:** Worker **661** al **100 %** en Cloudflare (deployment `6a38f48f-2f6b-4082-ab7d-866555c908f6`, versión `42b612cd-b64f-4334-b2b7-3663df6381c3`). Paquete de seis mejoras 001–006 aprobado expresamente por el propietario para publicación anticipada, junto con las limpiezas CSS 025–030 ya incorporadas en `main`. Fuente compilada `ccc7a99018654144b3dae7c0494f379b9cdb2d97`; el último commit posterior `a5d82b9` solo cambió documentación. GitHub CI `42107286892` 2/2 aprobada; Cloudflare build `2b5dd09c-ee18-4faf-8627-1d7de5aceed9` exitoso. **QA físico posterior al despliegue pendiente**; no confundir con los tests sintéticos. Rollback preparado: Worker **648**, versión `e197ea1f-200d-4961-9b26-65e3a5f6d1ce`. Acta: [Publicación 50](50-PUBLICACION-PERFECCIONAMIENTOS-001-006-WORKER-661.md).
