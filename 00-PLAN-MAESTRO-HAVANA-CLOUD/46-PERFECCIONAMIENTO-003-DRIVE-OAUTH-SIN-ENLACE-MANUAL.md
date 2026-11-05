# HAVANA CLOUD · Perfeccionamiento 003 — OAuth de Google Drive sin enlace manual obsoleto

Solicitud: retirar por completo el antiguo paso **1 · Enlace de autorización** bajo Perfil → Añadir cuenta, incluidos pegar URL, validación de console.cloud.google.com, «Abrir mi enlace», estado, props y estilos sin consumidor. Conservar la tarjeta **2 · Vincular Google Drive** y el OAuth real.

- `DriveAccountsSection.tsx`: se elimina todo el formulario manual. La tarjeta con **2**, el botón «Vincular cuenta», los indicadores de éxito/error y sus callbacks mantienen estructura y comportamiento; solo se actualiza el texto que seguía remitiendo a Google Cloud Console.
- `useDriveSetupState.ts`: eliminado el lector/escritor local del enlace manual y la navegación ajena a OAuth. Se conservan `hn_drive_setup_open`, `hn_drive_link_in_progress`, el estado de retorno `google=connected` y el endpoint `/api/oauth/google/start`.
- `App.tsx`: eliminadas las props y funciones antiguas, sin duplicar estado.
- `styles/drive/setup.css`: quitados selectores de formulario obsoleto y estilos inactivos del primer paso, conservando el diseño y foco del botón activo.
- `tests/`: nuevas regresiones para un solo bloque de vinculación; el historial CSS antiguo se reconstruye **solo en la prueba de hash**, nunca en estilos de producción.

**Fuera de alcance:** no modificar backend Worker, credenciales, sesiones de Google, tokens, cuentas Drive, archivos, almacenamiento Offline ni Android 1.1.13. El viejo valor de localStorage ya no tiene ningún lector/escritor en ejecución; no se vacían cachés ni almacenamiento del usuario.

**Estado:** candidato n.º 003 en `main`; verificar CI y conservar publicación por lote de diez mejoras.
