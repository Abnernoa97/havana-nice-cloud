# HAVANA CLOUD · Perfeccionamiento 007 — Lectura real más rápida de Smart Offline Sync

**Fecha:** 5 de noviembre de 2026. **Origen:** prueba física del usuario tras publicar Worker 661. En Perfil se ven temporalmente `— / 3217`, `Comprobando espacio local` y `Comprobando copias`; luego aparecen los números reales. El arreglo 001 eliminó ceros ficticios, pero no la espera.

## Análisis del origen

- Los números no proceden de Google Drive ni Cloudflare: derivan de recibos físicos en **IndexedDB** verificados contra claves presentes en **Cache Storage**, que en la biblioteca actual pueden superar los 6.000 elementos.
- Antes se recorría el almacenamiento varias veces mientras se hidrataba el catálogo o se abría Perfil.
- La lectura de IndexedDB y Cache Storage se podía serializar; buscar simultáneamente las fuentes independientes reduce trabajo innecesario.

## Cambios realizados en main

1. `src/features/offline/engine.ts` mantiene la única definición de recibos verificados, ahora con `readOfflineCopyInventory` (lectura paralela de IDB y Cache Storage) y `offlineProgressFromInventory` (reutilización sin volver a leer las claves).
2. `src/features/offline/useOfflineRuntimeState.ts` comparte el **inventario físico ya verificado de esta sesión** al hidratar el catálogo o entrar en Perfil, con reevaluación física cuando tiene más de 60 s o se solicita explícitamente. Los resultados antiguos no sobrescriben un catálogo nuevo.
3. `src/features/offline/runPhotoSync.ts` y `src/app/App.tsx` obligan a nueva inspección física después de sincronizar fotos, liberar copias, cambiar el modo Offline, limpiar datos de sesión o borrar copias confirmadas. **Nunca reutilizar las claves anteriores a una escritura real**.
4. `tests/offline-cold-start-inventory.test.mjs` y pruebas existentes cubren lectura paralela, validación de versión/bytes/clave física, coordinación, barrera de resultados viejos y refrescos tras mutaciones.

## Estado y límites

**CI:** [GitHub Actions 42113507867](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42113507867), **2/2 SUCCESS**: PWA, TypeScript, tests, navegador Chrome, Offline/Cache/Drive/cuotas. Fuente `9936db2be11290b22f2bcc9945573f1f74533486`.

**No publicado:** la versión pública permanece en Worker **661**. Esta es la primera mejora preparada **después** de ese despliegue.

**Garantías mantenidas:** sin caché nueva de datos persistidos, sin números inventados, sin descargas automáticas, sin escritura de Google Drive, sin borrar fotos/recibos/cachés ni alterar Android 1.1.13.

**Limitación honesta:** el **primer** arranque frío requiere que el navegador enumere sus claves físicas; no se puede garantizar visualización instantánea absoluta sin aceptar una cifra histórica aún no revalidada. El objetivo es evitar recorridos duplicados. La mejora se verificará físicamente después de una publicación autorizada, comparando tiempo desde abrir hasta mostrar conteos tras cierre completo de la PWA; no se ha medido todavía en Samsung/iPhone.


**PUBLICADO · 05/11/2026 21:45 UTC:** Worker **666**, versión `231d92a1-2b78-4c0c-966e-784897bdbe0a` al **100 %** confirmada mediante segunda lectura de Cloudflare; deployment `c2efba73-e715-4714-b85b-0f0d14644a6a`. Código fuente `e9938a228922508b4d2804e104890481c8856df4`, build Cloudflare `71b52b6f-0d6a-43f1-968c-6d5b26b492a8` exitoso, [GitHub CI 42114650793](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42114650793) 2/2 SUCCESS. La 661 (`42b612cd-b64f-4334-b2b7-3663df6381c3`) sigue disponible para revertir. **Validación física del tiempo de aparición de contadores pendiente**; no hay evidencia todavía de mejora medida en Samsung. Ver [acta 53](53-PUBLICACION-007-008-SMART-OFFLINE-WORKER-666.md).
