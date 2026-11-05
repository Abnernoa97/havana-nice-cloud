# HAVANA CLOUD · Perfeccionamiento 005 — Perfil Offline más compacto

**Solicitud:** eliminar visualmente el párrafo largo de instrucciones en el pie de Smart Offline Sync, señalado en captura («Solo se guardan copias optimizadas...»), que obliga a desplazarse innecesariamente en Perfil.

## Trabajo

- `src/features/offline/OfflineProfileSection.tsx`: eliminado el elemento `small.hnOfflineDisclaimer` completo, con todo el texto de advertencias. La tarjeta se contrae automáticamente por su diseño `display: grid`; **no** se dejan espacios falsos, ocultaciones CSS ni parches.
- `src/styles/offline/profile.css`: retirados de raíz tanto el selector compartido `.hnOfflineDisclaimer` como su regla individual, ya sin usuario. Ninguna otra regla de Smart Offline Sync cambia.
- `tests/offline-profile-compact.test.mjs`: regresión dedicada para el pie ausente, controles de sincronización, pausa, límites, Wi-Fi, notas reales y datos sin tocar. El histórico CSS anterior se recompone únicamente en el test de checksum, sin estilos antiguos en la aplicación.
- **Permanecen:** título, contador de miniaturas/fotografías, barra, espacio ocupado, fecha de última sincronización, configuración de 10 GB, Wi-Fi, sincronizar, liberar, desactivar, progreso, mensajes de error y ayudas necesarias cuando está desactivado.
- **No modifica:** IndexedDB, Cache Storage, Service Worker, datos locales, archivos de Google Drive, autorizaciones, Cloudflare ni Android 1.1.13.

**Verificación técnica:** [GitHub Actions 42104908468](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42104908468), **2/2 SUCCESS**: PWA, TypeScript, suite React/Offline/Drive, reconstrucción CSS histórica, Chrome sintético y pruebas extendidas de caché/cuotas. Primera ejecución: 208/209 pruebas de regresión aprobadas y un error de escape en la reconstrucción de CSS histórico; se corrigió únicamente el test y la segunda ejecución aprobó. Falta comprobación visual real una vez publicado.

**Estado:** perfeccionamiento **005/010**, aprobado técnicamente en `main`, **no publicado** hasta completar las diez mejoras verificadas. La versión pública sigue siendo Worker 648; el texto retirado no está en la fuente de la PWA.


---

**PUBLICADO EN PRODUCCIÓN · 05/11/2026 21:07 UTC:** Worker **661** al **100 %** en Cloudflare (deployment `6a38f48f-2f6b-4082-ab7d-866555c908f6`, versión `42b612cd-b64f-4334-b2b7-3663df6381c3`). Paquete de seis mejoras 001–006 aprobado expresamente por el propietario para publicación anticipada, junto con las limpiezas CSS 025–030 ya incorporadas en `main`. Fuente compilada `ccc7a99018654144b3dae7c0494f379b9cdb2d97`; el último commit posterior `a5d82b9` solo cambió documentación. GitHub CI `42107286892` 2/2 aprobada; Cloudflare build `2b5dd09c-ee18-4faf-8627-1d7de5aceed9` exitoso. **QA físico posterior al despliegue pendiente**; no confundir con los tests sintéticos. Rollback preparado: Worker **648**, versión `e197ea1f-200d-4961-9b26-65e3a5f6d1ce`. Acta: [Publicación 50](50-PUBLICACION-PERFECCIONAMIENTOS-001-006-WORKER-661.md).
