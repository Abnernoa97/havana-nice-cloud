# 07 · LOS CINCO PR EN RESERVA — HAVANA CLOUD 407

**Decisión del propietario · 2026-11-02 (México) / 2026-11-03 (UTC).** Esta es la ficha permanente y única para identificar los **cinco trabajos aplazados**. NO se unifican, no se fusionan, no se despliegan, no se instala APK, no se cambia la versión 407. No se trabaja en caché ni offline. El objetivo activo vuelve a ser **depuración de código innecesario comprobado en la aplicación existente**, no acumulación de características.

**Base publicada protegida:** HAVANA CLOUD 407, prueba real Samsung **5/5 OK** (sesión y álbumes; cuatro vistas y búsqueda; foto/zoom/detalles; videos/controles; fotos ya guardadas abren en modo avión). GitHub `main` al establecer este registro: `25a8e0c00d8c151d58cc514eaf1e2123e332de03` (documentación posterior puede mover este SHA sin afectar código). Cloudflare Worker 407: versión `926b0b17-abcc-4233-9744-86602ef96520`, aprobada anteriormente y **sin nuevo deploy por esta decisión**. Estos PR están **fuera de main**.

## PR #67 — Fluidez al arrastrar álbumes

- [PR #67](https://github.com/Abnernoa97/havana-nice-cloud/pull/67) · **ABIERTO DRAFT, NO DEPLOY**.
- Rama: `feature/drag-qa-main407-20261103` · revisión: `930e66049f30c763984c075f68b8c7356b8610c5`.
- Qué aporta: clonar la portada de álbum ya presente para el fantasma de arrastre; suavizar animación con GPU; limitar previsualizaciones visuales a 120 ms sin demorar la primera ni perder destino final al soltar; helper puro de orden.
- Componentes: `src/main.tsx`, `src/style.css`, `src/folder-drag-order.ts`, `tests/folder-drag-main407.test.mjs` y pruebas de CI no-deploy.
- Comprobado: [CI 41554834335](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41554834335) verde, 12 pruebas principales de esa rama. **No equivale a QA físico**.
- Falta: Samsung real moviendo carpetas llenas/vacías, soltado rápido, cancelación, portada cargando, fotografía cacheada y modo avión, sin tocar almacenamiento.
- **No resuelve** que Smart Offline Sync reaparezca en 0 tras días.

## PR #35 — Audio en Google Drive

- [PR #35](https://github.com/Abnernoa97/havana-nice-cloud/pull/35) · **ABIERTO DRAFT, NO DEPLOY**.
- Rama: `audio-google-drive-complete-20261016` · revisión: `38075d404094180e0da68c0253e15854c6310af3`.
- Qué aporta: reconocer MP3/WAV/M4A y otros audios, selector web/Android, MIME corregido si proveedor da `octet-stream`, contenido y catálogo en Google Drive, visor HTML5, carátula, información y Papelera.
- Componentes: `src/main.tsx`, `src/style.css`, `src/audio-support.ts`, `worker/index.ts`, `android/.../MainActivity.kt`, `UploadStore.kt`, pruebas/docs de audio.
- Falta: decisión de necesidad y pruebas de audio real en teléfonos, compilación Android y regresiones foto/video/Drive; no asumir compatibilidad de todos los codecs.
- **No resuelve** persistencia de la biblioteca offline de fotos.

## PR #36 — Recuperación y estado de subidas Android

- [PR #36](https://github.com/Abnernoa97/havana-nice-cloud/pull/36) · **ABIERTO DRAFT, NO DEPLOY**.
- Rama: `fix-native-upload-recovery-20261016` · revisión: `5ce7d76a38b78f9fb6fd4e9c7d804d0cac107d07`.
- Qué aporta: lectura real de estados WorkManager, aviso cuando está en espera o sin avance, reanudación respetando bytes confirmados por Google, menos persistencia repetitiva de progreso y menos recargas de catálogo al avanzar lotes.
- Componentes: `android/app/src/main/java/com/havananice/cloud/{MainActivity,NativeUploadBridge,UploadScheduler,UploadStore,UploadWorker}.kt`, `src/main.tsx`, `src/style.css`, propuesta histórica de `android/app/build.gradle`, pruebas/docs.
- Falta: pruebas físicas de una cola grande/interrumpida, reinicio y recuperación sin duplicados; evaluación de actualización de catálogo y compilación APK.
- **Relación indirecta** con la frecuencia de refresco del catálogo; **no arregla** la pérdida de conteo offline tras días.

## PR #14 — Reconexión de video Android y HEVC

- [PR #14](https://github.com/Abnernoa97/havana-nice-cloud/pull/14) · **ABIERTO DRAFT, NO DEPLOY**.
- Rama: `experimental-android-video-reconnect-20261012` · revisión: `e614fe30e6e0ea1cb8ba82cb814e24e20f66f838`.
- Qué aporta: diagnóstico diferenciado de red y decodificador, reintento acotado del mismo video tras reconexión, control de carga detenida, y tests del reproductor Android.
- Componentes: `android/.../NativeVideoActivity.kt`, `VideoPlaybackRecovery.kt`, configuración de compilación Android y pruebas.
- Precaución: un original HEVC Main10/HDR que el hardware no admite **no queda mágicamente soportado**; requiere evaluar compatibilidad o una variante reproducible.
- **No resuelve** sincronización offline de fotografías.

## PR #39 — Motor de galería nativo Android, NATIVO LAB

- [PR #39](https://github.com/Abnernoa97/havana-nice-cloud/pull/39) · **ABIERTO DRAFT, PILOTO SIN DEPLOY Y ÚLTIMA PRIORIDAD**.
- Rama: `feature/android-native-gallery-engine-01-20261020` · revisión: `b7971ecdc6484b40c730b21f9bc827b8aee478b2`.
- Qué aporta en laboratorio: nuevo motor Kotlin de miniaturas/previews autenticados, visor/gestos/fotografía nativos, streaming, políticas de sesión, Media3, mediciones de rendimiento y un **caché privado limitado de miniaturas del piloto**.
- Componentes: varios módulos `android/.../NativeGallery*`, `NativePhoto*`, `NativeVideo*`, variante `nativePilot` y pruebas Kotlin/contratos.
- Muy importante: el caché nativo de miniaturas del piloto **es otro sistema**, distinto de Smart Offline Sync basado en IndexedDB y Cache Storage de la PWA. Riesgo de integración considerable. Históricamente el piloto no igualó el rendimiento visual de la app oficial.
- Falta: QA completo de performance, seguridad de sesión, fluidez/zoom/fotos, video, offline preservado y equivalencia visual. **No integrar salvo una necesidad demostrada y una aceptación expresa**.

## Solapamientos y prohibiciones

- **#67 con #35/#36:** comparten `src/main.tsx` y `src/style.css` y pueden entrar en conflicto con la interfaz vigente.
- **#35 con #36:** comparten además `android/.../MainActivity.kt` y `UploadStore.kt` (cola de subidas), **no fusionarlos íntegros ni en automático**.
- **#14 con #39:** comparten `NativeVideoActivity.kt` y `android/app/build.gradle`; el motor nativo #39 también cruza con partes de Android de los otros PR.
- Mantener fotos, Drive, cuentas, sesión, caché, `src/offline.ts`, `src/offline-sync-*`, `src/local-first-*`, Service Worker y Android oficial sin cambios. No introducir nuevos procesos de sincronización para solucionar un problema todavía no diagnosticado.
- **Un PR no es una aplicación instalada ni una capa de código dentro de main.** No reducir el conteo de PR a costa de sobrescribir código que hoy funciona. Los cinco quedan **clasificados y congelados** hasta necesidad/orden posterior.

## Experimento de unificación descartado

- [PR #69](https://github.com/Abnernoa97/havana-nice-cloud/pull/69) intentaba unificar #67 + #35 + #36. **CERRADO SIN MERGE por instrucción expresa del propietario. No reutilizarlo, no publicarlo, no retomarlo como proyecto.** El cierre en GitHub deja registro histórico del PR.
- **PENDIENTE DE BORRADO FÍSICO DE REFERENCIA (NO DECLARAR COMPLETADO):** `integration/hn-cloud-ui-audio-upload-407-20261103` HEAD `490896b1609a717d17a687de2ce65be90c461615`. Hubo un dry-run de retirada de rama aprobado, pero los controles de seguridad bloquearon la operación destructiva posterior.
- Otra rama histórica cerrada y sustituida, **también pendiente de poda segura**: `fix-folder-into-folder-android-drag-20261013` HEAD `98b214cdcf41228607b28530bd641ed0890cc49f`, PR #34 cerrado sin merge, reemplazado por #67. No pertenece a los cinco abiertos.
- **Inventario auditado después de cerrar #69:** **5 PR abiertos y draft** (#67, #35, #36, #14, #39); **44 ramas aún existentes**, incluidas esas dos pendientes; **8 workflows en main**. La meta de **42 ramas** requiere retirar ambas referencias. NO afirmar que ya son 42. Las restricciones de borrado deben resolverse por vía autorizada; no eludir bloqueos.
- El usuario **no autoriza** borrar ni fusionar ninguna de las cinco ramas en reserva. Conservar sus SHAs, propósito, historial y enlace.

## Próxima etapa independiente — depuración conservadora del código 407

1. Auditar en lectura `main` real (no sumar hojas/ramos como si fueran código ejecutado): reglas CSS redundantes, selectores realmente sin consumidores, componentes TSX/React duplicados, helpers repetidos, restos de funciones y workflows desusados.
2. Distinguir **duplicación textual** de **duplicación funcional real**. CSS tiene cascada y reglas por breakpoint: un selector repetido puede ser intencional. Buscar clases construidas dinámicamente antes de declarar muerto un estilo.
3. Quitar solo lo comprobablemente huérfano, aislado del comportamiento de foto/video/sesión/caché/offline/Drive. Cambios pequeños y verificables, pruebas sin deploy y QA antes de publicar.
4. No borrar archivos, ramas o registros de la lista de cinco; no realizar cambios en el motor de Smart Offline Sync ni restablecimientos de datos.
5. Objetivo: un **`main` único, limpio y funcional**, sin migrar código experimental por el mero hecho de que exista.
