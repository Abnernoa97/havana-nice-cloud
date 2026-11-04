# HAVANA CLOUD — React 51–60 · Resiliencia Offline y retención de caché

**Última auditoría:** 4 de noviembre de 2026. **Repositorio:** `Abnernoa97/havana-nice-cloud`, rama canónica `main`.

## Situación exacta de las versiones

- **PRODUCCIÓN SIN MODIFICAR:** Cloudflare Worker **543**, versión `b0e229a5-79e4-4526-879f-4a1843f191a8`, deployment `d59ef243-9aa6-4d6f-8523-f22df930beb3`, 100 % del tráfico. Confirmado otra vez por Cloudflare después de las pruebas.
- **Rollback disponible:** Worker **523**, versión `95f68d40-4c4a-44b7-8352-0b34d57aafb6`, deployment anterior `43f0f337-713e-4b1b-82f2-c7ff2533774c`.
- **Candidato nuevo validado en GitHub, NO publicado:** cambios hasta el commit `49f5573067e6575374342018a72ab188074fb030`. Cloudflare carga versiones nuevas automáticamente, pero eso no significa desplegar el código al tráfico. No ejecutar una promoción automática de este lote.
- **Android 1.1.13 sin cambios**, sin APK y sin reinstalación; no se tocaron Worker/API, Google Drive, cookies, originales, CSS, manifest ni `public/sw.js`.

## Hallazgos y correcciones reales

**1. Permiso de persistencia del navegador, cuando Offline ya estaba activado.**

Antes, la única llamada a `navigator.storage.persist()` se hacía al encender manualmente la biblioteca. Si el navegador no concedía persistencia entonces y el usuario instalaba la PWA posteriormente, no se volvía a solicitar en aperturas futuras.

- Nuevo propietario `src/features/offline/storage-persistence.ts`: verifica `persisted()` y solicita `persist()` solo si todavía falta permiso.
- Hook único `src/features/offline/useOfflineStoragePersistence.ts`: intento único por sesión con autenticación y biblioteca Offline habilitada; se reutiliza también al encenderla, evitando duplicar peticiones.
- Respuestas `already`, `granted`, `denied`, `unavailable`; todas no bloqueantes, sin cambios de datos, sin red y sin nuevos listeners. Un rechazo del sistema no rompe la app ni se presenta como éxito.
- **Límite:** la concesión depende del navegador y del sistema operativo. **No hay garantía de permanencia física de Cache Storage**, incluso aunque los tests locales funcionen.

**2. Fecha de la última sincronización que podía desaparecer tras un catálogo temporalmente vacío.**

En `src/features/offline/engine.ts`, `runOfflinePhotoSync()` ponía `lastSyncedAt = null` incluso cuando el guard decidía no empezar la sincronización por recibir un catálogo vacío mientras había copias guardadas.

- Se movió la invalidación del sello a **después del guard de catálogo vacío y del abort inicial**, pero **antes del bucle de descarga**.
- Un intento rechazado conserva la fecha de la sincronización anterior; una descarga realmente iniciada sigue invalidándola hasta que el finalizador `pruneOfflineFiles()` confirme la limpieza.
- No se borraron fotos, recibos, claves de IndexedDB ni entradas en Cache Storage. No se alteró el contrato de eliminación definitiva.

**3. Compatibilidad y prevención de regresiones.**

- `tests/offline-retention-72h.test.mjs` ejecuta el motor real sobre IndexedDB y Cache Storage ficticios, reproduce reinicios y avances de 24/48/72 horas, recuperación de expulsión parcial y protección contra catálogo vacío.
- `tests/offline-storage-persistence.test.mjs` verifica permiso ya concedido, permiso nuevo, rechazo, falta de API, una única ruta de solicitud y ausencia de borrados.
- Se actualizó la prueba histórica `tests/local-first-phase05-01.test.mjs` para exigir el orden seguro correcto de invalidación.
- `scripts/chrome-cdp.mjs` reintenta únicamente fallos transitorios de arranque de Chrome, nunca errores DOM.

## CI y métricas

**CI aprobada:** [41908139732](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41908139732), **2/2 SUCCESS**.

- **98/98** pruebas de React/PWA, **128/128** regresiones históricas de Offline, Drive, media, Cloudflare y cuotas.
- **5/5** pruebas Chrome de páginas públicas y login; **56/56** interacciones Chrome de Galería con sesión simulada.
- Arquitectura: **118 archivos `src/`**, **116 fuentes**, **28 carpetas**, cero vacíos y cero duplicados byte idénticos, cero imports cruzados y cero ciclos.
- Presupuesto JavaScript: **452 366 bytes**, **133 912 gzip** (medición Node); **+0.17 %** del baseline en bruto. Hash CSS invariable; hash workers IA invariable; nombres de caché invariables. Ninguna medición de latencia física ha sido certificada.

## Próxima aceptación física — sin falsos cierres

**React permanece en 50/60 oficialmente.** QA 25/30/35/40 y 51–55/60 sigue abierto.

1. No publicar el candidato sin release controlado, verificación de Worker y posibilidad de volver a 543.
2. En Samsung/Android y iPhone instalados, confirmar la protección de almacenamiento si el navegador la permite; comprobar Galería, fotos, zoom, video, Atrás, Offline y reconexión sin borrar caché.
3. Revisar físicamente a las 24, 48 y 72 horas con las fotos ya guardadas. Identificar si falta la copia física (posible expulsión del navegador) o solo cambió un contador/sello (lógica).
4. Solo tras pruebas reales y nueva validación de CI considerar cierre 60/60. La simulación de 72 h **no sustituye** una retención real.

**Separación estricta:** HAVANA CLOUD es este repositorio. No mezclar ni modificar HAVANA NICE V2, HAVANA CLOUD Google Drive ni otra aplicación.

## Publicación verificada — Worker 557 · 04-Nov-2026

Cloudflare confirmó **557 publicado al 100 %**: versión `dfdc84f8-75de-4541-a8b8-b14e04f2f6a0`; deployment `c6af0221-645b-439d-b2db-40bc53f51ebb`; promovido **20:45:07 UTC**. **Rollback inmediato, no ejecutado:** Worker **543**, versión `b0e229a5-79e4-4526-879f-4a1843f191a8`, deployment `d59ef243-9aa6-4d6f-8523-f22df930beb3`. Worker 523 sigue como antecedente secundario.

**Código exacto de la publicación:** `feb11b09d14cd3cbea0ccf469241e0c12b338742`, compilación de Cloudflare `e7d14411-0ed7-4876-ad94-ab46b0f46f53` SUCCESS, idénticos recursos de runtime, las 7 vinculaciones y controlador Worker de 543. Los commits posteriores hasta [49f5573](https://github.com/Abnernoa97/havana-nice-cloud/commit/49f5573067e6575374342018a72ab188074fb030) solo ajustan pruebas y documentos, sin cambios de runtime; GitHub Actions [41908139732](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41908139732) **2/2 SUCCESS** (98 PWA y 128 históricas).

**Novedades en vivo:** reintento único de solicitud de almacenamiento persistente al reabrir una PWA con Offline autorizado; conservar `lastSyncedAt` ante rechazo de un catálogo vacío antes de comenzar la sincronización. Android 1.1.13, Worker backend, Google Drive y SW público sin cambios funcionales. **Sin QA física posterior al despliegue todavía**. Mantener **React 50/60** (pasos QA abiertos; 72 h simuladas no son reales). No borrar caché para probar.
