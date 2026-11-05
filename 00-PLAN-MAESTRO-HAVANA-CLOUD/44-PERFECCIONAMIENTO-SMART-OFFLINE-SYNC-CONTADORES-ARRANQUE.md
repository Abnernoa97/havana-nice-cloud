# HAVANA CLOUD · Perfeccionamiento 001 — Contadores reales de Smart Offline Sync al abrir

**Solicitud:** al abrir desde cero, Perfil → Smart Offline Sync muestra durante demasiado tiempo `0 / 3054`, `0 B` y «primera sincronización pendiente», aunque hay copias locales; al volver a Perfil o pulsar «Sincronizar ahora», los datos terminan actualizados.

## Causa comprobada en código

En `src/app/App.tsx`, el efecto de lectura local de `refreshOfflineOverview(mediaItems)` dependía únicamente de `auth?.authenticated`, `showStorageInfo` y `refreshOfflineOverview`. El catálogo `mediaItems` puede llegar más tarde (catálogo local o /api/bootstrap), por lo que la primera lectura `offlineProgress([])` queda como 0 y NO se recalcula cuando llegan los 3054 registros. No atribuir este cero a latencia de Google Drive/Cloudflare: las métricas `thumbnailsReady`, `previewsReady` y `storedBytes` proceden de IndexedDB y Cache Storage privados del dispositivo.

## Corrección raíz

1. El efecto reacciona a **`mediaItems`**, de modo que el catálogo local o online recién hidratado dispara inmediatamente una nueva lectura de **recibos verificados + claves existentes en Cache Storage**, sin download ni «Sincronizar ahora».
2. `useOfflineRuntimeState` usa secuencia monotónica para impedir que una lectura vieja de `[]` sobrescriba una nueva lectura del catálogo completo.
3. `offlineProgress` reutiliza las opciones de almacenamiento ya leídas durante el mismo pase y ahorra una apertura de IndexedDB.
4. El panel solo presenta contadores confirmados para **el mismo número de fotos del catálogo actual**; mientras el dispositivo inspecciona las copias locales muestra `—` y «Comprobando copias…», nunca ceros simulados. Una biblioteca realmente vacía o con 0 copias sí muestra 0 después de comprobarse.

**No se alteran:** motor de escritura offline, Cloudflare Worker, sincronización con Google Drive, descargas, OAuth, almacenamiento persistente, cachés existentes, Android 1.1.13 ni datos personales. Ningún contador adicional se persiste ni se inventa.

## Verificación y publicación

- Test de regresión ampliado en `tests/app-offline-drive-contracts.test.mjs` para dependencia de catálogo, lectura local exacta, race guard y ausencia de 0 falso.
- **CI GitHub verificada:** [42097419152](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42097419152), **2/2 SUCCESS**: PWA + Worker types/regresiones/build y suite extendida Offline/Cache/Drive/cuotas. La primera CI señaló una expectativa antigua en `tests/react-architecture.test.mjs`; se ajustó a la llamada eficiente con configuración ya leída y la segunda ejecución pasó completa.
- QA físico pendiente cuando se publique el próximo grupo: cerrar por completo la PWA, abrir de cero, visitar Perfil inmediatamente y verificar que se presentan los contadores reales sin usar «Sincronizar ahora».
- **No desplegar por separado si aún no se cumple el acuerdo de publicar lotes de diez mejoras verificadas.** Código candidato en `main`; Worker público 648 permanece como referencia hasta el siguiente corte autorizado y probado.


---

**PUBLICADO EN PRODUCCIÓN · 05/11/2026 21:07 UTC:** Worker **661** al **100 %** en Cloudflare (deployment `6a38f48f-2f6b-4082-ab7d-866555c908f6`, versión `42b612cd-b64f-4334-b2b7-3663df6381c3`). Paquete de seis mejoras 001–006 aprobado expresamente por el propietario para publicación anticipada, junto con las limpiezas CSS 025–030 ya incorporadas en `main`. Fuente compilada `ccc7a99018654144b3dae7c0494f379b9cdb2d97`; el último commit posterior `a5d82b9` solo cambió documentación. GitHub CI `42107286892` 2/2 aprobada; Cloudflare build `2b5dd09c-ee18-4faf-8627-1d7de5aceed9` exitoso. **QA físico posterior al despliegue pendiente**; no confundir con los tests sintéticos. Rollback preparado: Worker **648**, versión `e197ea1f-200d-4961-9b26-65e3a5f6d1ce`. Acta: [Publicación 50](50-PUBLICACION-PERFECCIONAMIENTOS-001-006-WORKER-661.md).
