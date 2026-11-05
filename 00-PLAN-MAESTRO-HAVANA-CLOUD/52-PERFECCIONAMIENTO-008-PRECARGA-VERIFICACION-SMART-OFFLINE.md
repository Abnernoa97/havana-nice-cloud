# HAVANA CLOUD · Perfeccionamiento 008 — Precargar comprobación física offline durante autenticación

**Solicitud de continuación (5 de noviembre de 2026):** la vista de Smart Offline Sync todavía debe esperar a que se verifiquen miles de copias locales después de un arranque frío. La mejora 007 ya consolidó las lecturas de IndexedDB y Cache Storage y evitó escaneos repetidos.

## Causa de la espera y mejora

- El dispositivo tiene miles de recibos y claves físicas. Su lectura real exige operaciones asincrónicas de IndexedDB/Cache Storage; un contador inmediato sin esa revisión sería una simulación no aceptada.
- Al iniciar con un catálogo offline previamente guardado y verificado estructuralmente, `src/app/App.tsx` ya recupera la copia local y comprueba la autenticación con el servidor antes de mostrar datos privados. Ese tiempo de autenticación se puede aprovechar para **empezar** la lectura física sin esperar a abrir Perfil.
- `src/features/offline/useOfflineRuntimeState.ts` concentra esa preparación en `prewarmOfflineCopyInventory()`. La función únicamente lee el inventario real mediante el motor existente `readOfflineCopyInventory()`; **no coloca contadores en pantalla, no guarda estimaciones, no descarga y no realiza llamadas Cloudflare/Drive**.
- La misma promesa de lectura se comparte con el siguiente `refreshOfflineOverview`: si la lectura continúa, no dispara otra exploración; si ya terminó, se proyectan los recibos reales sobre el catálogo actual.
- El flujo de cierre de sesión, liberación de copias y sincronización sigue invalidando el inventario como en la mejora 007; tras una mutación se realiza una nueva revisión física obligatoria.
- `App.tsx` preserva el orden de inicio `liveCatalogRef.current = previous` y la barrera de comprobación de autenticación previa al render. Los tests de integración incluyen esta exigencia.

## Verificación

- [GitHub Actions 42114650793](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42114650793) **2/2 SUCCESS**: TypeScript, regresiones de React y catálogo, construcción PWA, prueba sintética del navegador Chrome, suite Offline/Cache/Drive/cuotas.
- Nueva comprobación `tests/offline-cold-start-inventory.test.mjs`: la precarga solo lee copias reales, no puede publicar contadores antes del permiso autenticado; evita lecturas redundantes y conserva la invalidación ante cambios.
- La primera ejecución detectó una expectativa exacta antigua de `catalog-conditional-header-fallback.test.mjs`; se conservó el orden de inicialización sin debilitar el contrato y la ejecución posterior aprobó.

## Límites y publicación

**Estado:** segunda mejora tras Worker **661**, implementada en `main` y técnicamente aprobada. **No publicada** todavía; se respeta el esquema habitual por lotes salvo nueva instrucción expresa.

No se modifican las fotos ni el contenido de Google Drive, Worker backend, tokens, Service Worker, cachés privadas, claves IndexedDB, formatos de recibos, archivos en Android 1.1.13 ni instalación del usuario.

**QA físico pendiente:** cerrar por completo la PWA en el Samsung, abrir, entrar a Perfil de inmediato y comparar cuánto tarda en mostrar los conteos reales con Worker 661. Repetir sin borrar datos y con fotos offline reales. Se espera reducir la espera visible aprovechando el inicio en paralelo, **pero no se promete latencia cero**: la velocidad real depende del navegador y del almacenamiento del teléfono.


**PUBLICADO · 05/11/2026 21:45 UTC:** Worker **666**, versión `231d92a1-2b78-4c0c-966e-784897bdbe0a` al **100 %** confirmada mediante segunda lectura de Cloudflare; deployment `c2efba73-e715-4714-b85b-0f0d14644a6a`. Código fuente `e9938a228922508b4d2804e104890481c8856df4`, build Cloudflare `71b52b6f-0d6a-43f1-968c-6d5b26b492a8` exitoso, [GitHub CI 42114650793](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42114650793) 2/2 SUCCESS. La 661 (`42b612cd-b64f-4334-b2b7-3663df6381c3`) sigue disponible para revertir. **Validación física del tiempo de aparición de contadores pendiente**; no hay evidencia todavía de mejora medida en Samsung. Ver [acta 53](53-PUBLICACION-007-008-SMART-OFFLINE-WORKER-666.md).
