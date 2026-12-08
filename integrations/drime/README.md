# Drime — arquitectura y propietarios (Plan Maestro 71, A–C)
 
**Proyecto:** HAVANA CLOUD. **Rama:** main. **Base auditada:** 119b9e84e223733415c83a03c84e4e854242bbfd, CI #1104 SUCCESS. Este documento es un mapa del código existente, no otro motor ni un cambio del objetivo. El [Plan Maestro 71](../../00-PLAN-MAESTRO-HAVANA-CLOUD/71-PLAN-MAESTRO-PARIDAD-DRIME-GOOGLE-DRIVE-40.md) es la única fuente de alcance, orden y cierre.

## 1. Carpetas y responsabilidades

| Ubicación | Dueño y límite |
|---|---|
| `integrations/drime/` | Adaptador privado de proveedor: transporte, autorización, integridad, admisión, ciclo de vida. Nunca UI ni Google. |
| `src/features/drime/` | Preparación de archivos, subida, HD opcional y diagnóstico de Drime. Nunca controla la navegación del visor. |
| `src/features/viewer/` | Visor común, transición, zoom, cancelación, visibilidad; capa HD lazy específica de Drime. No importa módulos internos del proveedor. |
| `src/hooks/` | Hook de lectura Drime y coordinación de la cola web. No otro propietario del catálogo. |
| `src/services/` | Contratos compartidos, pruebas de identidad, métricas y caché temporal. No importa features. |
| `worker/index.ts` | Autenticación, routing y único dueño transaccional del catálogo, reservas y revisión. No otro catálogo para HD. |
| `src/app/App.tsx` | Composición de callbacks entre features, sin importar lógica interna del visor desde Drime. |
| `tests/drime/` | Suites C por responsabilidad y fixture sintético único. Entrypoint CI estable en `tests/drime-display-preview.test.mjs`. |
| `scripts/` | QA Chromium, diagnóstico y verificación; no lógica de producción adicional. |

## 2. A — métricas y límites de rendimiento (01–05)

- `src/services/gallery-parity-metrics.ts`: métricas agregadas por proveedor, sesión, etapa; no credenciales ni fotos.
- `src/services/gallery-resource-telemetry.ts`: telemetría de recursos compartida.
- `integrations/drime/performance.mjs` y `worker.mjs`: observación del adaptador privado.
- `integrations/drime/read-admission.ts` y `src/hooks/useDrimeRemoteImage.ts`: guardas del servidor y planificación del cliente, dos ámbitos diferentes, no duplicar.
- `scripts/react-performance-budget.mjs`: presupuesto fijo del bundle; no elevarlo para ocultar crecimiento.
- QA: `tests/drime-read-admission.test.mjs`, `tests/gallery-resource-telemetry.test.mjs`, `scripts/react-gallery-browser-qa.mjs`.

## 3. B — apertura, transición y miniaturas (06–10)

- `ViewerMediaCarousel.tsx`: ventana y vecino permitido; `carousel-coordination.ts`: coordinación pura.
- `ViewerPhotoSurface.tsx`: estado de la foto, gestos, capas y ciclo de vida de URLs temporales.
- `drime-thumbnail-memory.ts`: caché de sesión de derivados, identidad y límites.
- `useDrimeRemoteImage.ts`: única cola de red Drime en la web; cancelación y priorización.
- `delivery.ts` + `edge-thumbnail.ts`: entrega autenticada y caché edge de miniaturas. El catálogo sigue siendo la fuente de identidad.
- QA: `tests/local-first-phase04-no-black-gap.test.mjs`, `tests/viewer-carousel-coordination.test.mjs`, `scripts/react-gallery-browser-qa.mjs`.

## 4. C — miniatura, HD, original (11–15)

| Archivo | Responsabilidad exclusiva |
|---|---|
| `src/features/drime/thumbnail.ts` | Encoder local de miniatura y HD; helper compartido de decodificación. No red. |
| `display-upload.ts` (feature Drime) | Una preparación/transferencia opcional por webview; no cambia la subida original. |
| `historical-source.ts` (feature Drime) | SHA, tamaño, MIME e identidad de un original ya disponible; no descargas. |
| `historical-display.ts` (feature Drime) | Orquesta capability, reutilización de blob local y encoder existente. |
| `upload.ts` (feature Drime) | Dueño de subida original; inicia HD solo después de confirmar el original. |
| `integrations/drime/display-preview.ts` | Contrato, journal, reserva, verificación, attach, recuperación y plan de eliminación HD. |
| `transport.mjs` | Protocolo Drime, metadatos privados, límites de bytes y operaciones verificadas. |
| `worker.mjs` | RPC privado; no reglas de UI ni segundo journal. |
| `src/services/drime-display-proof.ts` | Prueba de identidad HD para lectura cliente. |
| `src/features/viewer/DrimeDisplayLayer.tsx` | Capa HD lazy, prueba y URL decodificada; reporta visibilidad al visor. |
| `worker/index.ts` | Dueño DO, rutas autenticadas, notificación tras commit y borrado coordinado. |

Flujo: fuente original confirmada → encoder existente → derivado JPEG independiente → reserva/journal → transporte privado → comprobación SHA y metadatos → attach atómico → entrega autorizada → capa HD decodificada. Miniatura y original nunca se sustituyen. La recuperación reutiliza el journal; una búsqueda fallida no autoriza nueva subida ni libera reserva. Histórico usa únicamente bytes que el visor ya obtuvo, no barridos.

## 5. Invariantes y riesgos pendientes

- Los niveles actuales son miniatura hasta 480 px/128 KiB, HD hasta 1600 px/1 MiB y original exacto. El piloto histórico admite hasta 16 MiB. Gate HD sigue OFF.
- No nuevos motores, cachés de originales, SQL, R2, APK, migraciones, ni cambios Google. No mover archivos por letra del plan: un archivo puede servir a A, B y C sin repetirse.
- Los dos encoders comparten helper de decodificación; transporte HD y thumbnail comparten lector acotado; visor y proveedor se comunican mediante callback de composición. Estas responsabilidades son deliberadas.
- Archivos a vigilar por tamaño: transport.mjs (521 líneas), worker.mjs (390), display-preview.ts (267) y ViewerPhotoSurface.tsx (aprox. 650). No fragmentarlos arbitrariamente antes de cerrar C: hay contratos, imports, límites de bundle, pruebas y despliegues enlazados. Una extracción futura exige prueba de invariantes y compilación exacta.
- QA real Drime de recuperación/privacidad, cobertura histórica (incluye archivos sin journal/SHA), prueba Chromium/Samsung de zoom y latencia y activación aún pendientes. CI verde no equivale a certificación física.
- Regla de cierre: un paquete completo y validado → una publicación → siguiente paquete. Sin promover C incompleto.

## 6. Validación de organización

`node --test tests/drime-display-preview.test.mjs` conserva la entrada anterior. Los 25 casos originales se distribuyen por contrato (4), ciclo de vida (10), recuperación (8) y visor/histórico (3). Fixture único: `tests/drime/display-fixture.mjs`. La auditoría React y los límites de rendimiento no se modifican. Este cambio de organización no altera bytes de código runtime.

## 7. Depuración interna de C13

`display-preview.ts` mantiene cuatro secciones explícitas: contratos y proyecciones puras, almacenamiento/admisión, creación/reanudación/recuperación, y plan de borrado. Las tres operaciones leen sus tres claves mediante un único `readDisplayState`, sin cambiar orden, número de lecturas ni límites de transacción. Las transacciones mutantes mantienen sus comprobaciones independientes. `thumbnail.ts` conserva sus dos encoders en un módulo pequeño, con un solo helper de decodificación. Comentarios del encoder y RPC corregidos para reflejar la integración actual gated. No se cambia ninguna API, política, timeout ni tamaño. No mover por estética.

## 8. Evidencia de validación A–C

CI #1105 y #1106 SUCCESS. #1106: auditoría de carpetas/raíces/archivos vacíos/duplicados exactos, grafo React, regresión extendida y presupuesto aprobados. JS gzip Node 141307/141435 bytes (margen 128); no ampliar presupuesto. Chromium encoder real con fixtures 4000×3000 JPEG → 1600×1200/342289 B, 3000×4000 PNG → 1200×1600/344311 B; originales inmutables. Ampliación QA histórica en el mismo script/entrada CI: capability OFF, blob local real, encoder real, identidad, SHA incorrecto, papelera, cancelación y exclusión Google con puertos sintéticos. Pendiente resultado exacto de esta ampliación; no confundir con cuenta real Drime.

## 9. QA C14 y C15

#1107 SUCCESS: Chromium histórico capability OFF sin bytes, 3 lecturas de blob (incluye controles negativos), 1 escritura simulada de derivado, 0 solicitudes inesperadas, original inmutable. Presupuesto igual 141307/141435 B. Se amplía QA del visor compilado con fixtures JPEG distintos (marcadores de comentario, no prueba de resolución perceptual), HD activa, vecino preparado, transición, doble toque 2.5x y un único original. Pendiente CI de la ampliación. Cloudflare consultado en lectura: versiones publicadas 1124/37 al 100%, gate HD ausente. Sin invocación privada real de nuevo RPC disponible todavía; no exponer endpoint público, no desplegar intermedio.

## 10. Diagnóstico #1108

Extended SUCCESS. Chromium mobile llegó a HD activa, sin aviso de carga, vecino conservado, swipe, original decodificado tras doble toque y HD debajo; falló aserción de cantidad de entradas ResourceTiming, sin número observado. El buffer finito puede perder registros; no se afirma que sea la causa ni que haya una descarga doble. Se aumenta exclusivamente el buffer de prueba y se cuenta cada HTTP /content en el servidor local por viewport, exigiendo exactamente uno; no se relaja el criterio. Sin cambios runtime, presupuesto ni gate.

## 11. C15 aprobada y comprobación real C13 aislada

#1109 SUCCESS: HTTP de original exactamente 1 por viewport móvil y escritorio; arquitectura 230 archivos/34 carpetas, 0 vacíos/duplicados exactos; gzip 141307/141435 B. Se prepara `scripts/drime-display-live-qa.mjs` exclusivamente para ejecutar desde entorno privado autorizado, con Node 22, `HAVANA_DRIME_LIVE_QA=1` y `DRIME_API_TOKEN` previamente disponible como secreto del entorno (no introducirlo en chat ni repositorio público). Dos archivos JPEG sintéticos, verificación privada, búsqueda dirigida, integridad y eliminación exacta derivado→padre. Si recibo ambiguo, no reintenta ni borra padre, puede requerir limpieza manual del fixture. No usa catálogo ni datos personales, no se ejecuta en CI por defecto. Sus contratos se prueban con puertos sintéticos en entrada CI existente. No prueba real ejecutada; no extraer secret Cloudflare ni habilitar ruta pública. Gate OFF, sin publicación.

## 12. Excepción de diagnóstico controlado aprobada

#1110 SUCCESS. Propietario autorizó continuar mediante diagnóstico autenticado existente. La lógica `runDisplayLiveProbe` y su JPEG sintético pasan al único módulo `integrations/drime/display-probe.mjs`, reutilizado por CLI y fixtures de pruebas. `testStorage()` conserva readiness previo y únicamente tras éxito/limpieza llama HD; registra solo estados booleanos y categorías en logs, devuelve contrato existente. Un diagnóstico simultáneo por isolate (no bloqueo global); no invocación automática. Se hace visible el botón existente también con writeReady. No nueva ruta, credencial, migración, SQL ni activación HD. Pendiente CI y publicación controlada; usuario debe ejecutar manualmente botón autenticado y verificar logs. El diagnóstico añade dos JPEG sintéticos por invocación y los limpia si los recibos son conocidos; una pérdida de recibo puede dejar fixture sintético. No afirmar C completo antes de prueba real.

## 13. Corrección de prueba #1111

Extended SUCCESS; regresión Drime falló en una aserción histórica que exigía ocultar el botón si writeReady. Se sustituye únicamente dicha aserción por contrato más específico: cuenta conectada, acción manual, POST mismo origen, guardas de ejecución simultánea/repetida y ausencia de llamada al montar. Se elimina un par de llaves JSX redundantes. No se cambia diagnóstico, admisión de subida, API, presupuesto ni gate. Pendiente CI exacto y publicación controlada.

## 14. Publicación controlada de diagnóstico C13 — 06 diciembre 2026

CI #1112 (47715294440) SUCCESS exacto 17ba1b54c413a9d316e62f0e0436ca3091bb73e3. Artefacto 16015475727 SHA256 7d4c0c0a115ec8b5cf0a7a1b269f8f87d3e0ca6bc5966fdda1302d4930b8f4ab verificado. Worker público 1144 index.js SHA256 b08f1726488066f1dd9c01b2a822f4eb2d4735c76baf3f25b57ea3b850f67ab1 coincide byte por byte con artefacto CI. Privado 42: sourcesContent de worker.mjs, performance.mjs, transport.mjs, thumbnail-probe.mjs, display-probe.mjs coincide exactamente con main; módulo compilado SHA256 6a829e9f4e8acb316523b623cb571fb783a552d8ba37226b0758814d24bd8d21. Configuración runtime y bindings iguales a versiones productivas anteriores. Gate DRIME_DISPLAY_PREVIEW_ENABLED ausente. Publicado por excepción autorizada: havana-drime 42 8e219243-18cf-42d0-97f9-588e1dabfc8e deployment 62b9af00-cf03-43ca-a0ef-2287f6ffd6ca 23:23:38.087688 UTC; havana-nice-cloud 1144 3b0c96fe-1908-47b0-adec-1873835f349c deployment dea1ffa3-79eb-4f35-9544-af8e1465817c 23:23:38.541652 UTC. GET deployments confirma ambos 100%. Rollback 1124/37, IDs 011991c9-6226-4863-8c00-d402f8505401 y 94967c5f-4932-4db5-a997-25d0239e7449. Sin forzar deployment, migraciones, APK, cambios de credenciales, auto-deploy ni gate. No se afirma prueba real ni verificación de assets en dispositivo. Siguiente paso: propietario actualiza PWA, Perfil → Drime Cloud → PROBAR ALMACENAMIENTO, una sola vez. Revisar DRIME_C13_LIVE_QA y DRIME_STORAGE_TEST en Cloudflare; si fallo, registrar categoría y limpieza, no repetir mutación ambigua. C sigue abierto hasta verificación real, cobertura histórica/native y QA física aplicable. No D.

### Ownership of gallery reads

- `read-catalog-memory.ts`: authenticated catalog descriptors, concurrent lookup sharing, mutation barriers and the single catalog-unavailable response contract.
- `read-admission.ts`: account-wide rate limit and bounded verified thumbnail/HD memory. Both derivatives share the same admission owner in `worker/index.ts`; originals retain their existing independent path.
- `edge-thumbnail.ts`: private derivative identity, integrity verification and edge cache. No public access to private derivative URLs.
- `delivery.ts`: provider response validation and original/thumbnail/HD delivery.
- Browser scheduling is owned by `src/hooks/useDrimeRemoteImage.ts`; session derivative bytes by `src/services/drime-thumbnail-memory.ts`; visual layers by `src/features/viewer/ViewerPhotoSurface.tsx` and `DrimeDisplayLayer.tsx`. No separate persistent cache is introduced.

### Continuous source cleanup gate

The existing `scripts/react-import-audit.mjs` follows tracked relative imports from the PWA, primary Worker and private Drime Worker entry points, reporting every Drime module, unresolved imports, orphan candidates and Drime-local dependency cycles. The existing `scripts/src-layout-audit.mjs` includes the Drime adapter in its blank-file and byte-identical-file checks. These read-only CI checks add no production runtime, dependency or service. Dynamic uses outside the static graph and exported public APIs still require explicit review before deletion; provider caches are separate by execution scope, not duplicate persistent systems.

### Paridad de lectura PWA — cierre 8 de diciembre de 2026

Producción 1248 (version c14fa7bb-d4ae-41ab-a2a5-c8bb83e3ee86, deployment 47eda53e-16ab-48a8-98f7-fdf989f3030f al 100% desde 07:18:27 UTC). Runtime a736671134bb135d8e598626458c1c47e3de1458; CI 48009283640 SUCCESS sobre 08a5c5ef7fe7b1661d6b54299a5ec9f1ebb44d3e (solo ajuste de prueba respecto al runtime). Rollback 1247: 058e5b39-c249-4bee-aac0-c6ede94cfa15.

Ruta común de UI: GalleryThumbnail / ViewerPhotoSurface / ViewerMediaCarousel. Ruta Drime autorizada: memoria de sesión (32 MiB, hasta 1024 entradas, 60 min), recibo local (gracia online 250 ms), cola priorizada (hasta 6), catálogo en memoria del servidor (4096, 2 h; ausencia definitiva 5 s), HTTP 304 por ETag privado o edge existente (7 días), admisión y proveedor únicamente ante miss. Miniatura y preview verificadas usan la misma URL versionada. HD usa el mismo ciclo de vida temporal, identidad separada y original a demanda. Google Drive conserva sus rutas y política de caché. No se crea caché persistente adicional: HTTP privado exige revalidación, las copias Smart Offline conservan consentimiento y recibo. No copiar cache-control public de Google ni omitir la resolución de catálogo. Límites de proveedor y formatos de subida siguen siendo distintos; no son duplicaciones a borrar.

Las siete intervenciones están publicadas; no se afirma velocidad real idéntica ni equivalencia completa de API. Último ajuste posterior a 1248: descartar respuestas y trabajos de una generación de sesión invalidada; pendiente CI y publicación de ese ajuste. No borrar cachés ni archivos de usuario, no tocar Google Drive. Punto de reanudación: verificar CI del último ajuste y publicar solo si pasa; después evitar cambios sin defecto concreto.

### 8 diciembre 2026 — retirada R2 y recuperación de miniaturas existentes

Se revierte íntegramente el experimento de índice R2 no activado; producción 1250 restaurada. Se conserva el catálogo autorizado y la caché de Cloudflare existente. Una recuperación explícita de biblioteca local puede encontrar el JPEG exacto de la última copia si el catálogo confirma cuota SQL agotada. No se usa ante 401/403, ausencia 404, mutación en curso o fallo genérico; sin originales, sin carga al proveedor por el indicio del navegador, sin nuevos objetos persistentes. La clave se deriva de la misma identidad de la caché del servidor y se valida el SHA-256 y tamaño. Es una vista histórica durante cuota, no prueba de vigencia actual; una miniatura previamente guardada puede quedar desactualizada como en la biblioteca local. Caché fría sigue necesitando catálogo. No cambiar Google ni ocultar el banner. Pendiente CI y publicación.

### Apertura de originales en recuperación de catálogo

1258 publicado al 100%, CI 48019439892. El usuario confirma que ya aparecen las miniaturas, pero no los archivos completos. La ruta de originales y rangos Drime usa ahora el mismo descriptor autorizado en memoria que las miniaturas, sin repetir SQL por cada rango si existe un registro vigente. El visor permite pedir solo el original activo cuando hay Internet aunque esté en recuperación de catálogo, manteniendo el rechazo de permisos y sin usar indicios históricos para autorizar originales. Google y papelera conservan su ruta. No R2. Si el descriptor vigente no existe y SQL sigue agotado, el original no puede autorizarse; no afirmar que esa situación está resuelta. Validar antes de publicar.

### Cuota SQL confirmada en producción — 8 diciembre 2026

Versión 1259 publicada, CI 48174648812. Analytics GraphQL confirma 5.022.031 filas leídas y 4.607 escritas el 8 de diciembre UTC; consumo se concentra entre 00:00 y 07:59 UTC. No se puede reabrir el acceso SQL agotado mediante un cambio de interfaz. El nuevo paquete conserva una única copia del catálogo completo ya certificada en memoria durante cinco minutos, máximo 4 MiB de JSON en unidades de texto, identificada por revisión + generación + sello Drime. La revisión persistente se comprueba antes y después, y mutaciones y errores nunca permiten certificar datos anteriores. Evita repetir escaneos completos de la misma revisión; no cambia Google API ni almacenamiento, no agrega R2 ni relaja autorización. Aún pendiente CI y publicación; no se ha atribuido toda la cuota consumida a esta operación. La recuperación de archivos no cacheados depende del restablecimiento de cuota. No contratar servicios ni modificar facturación sin autorización.

### Lectura original directa de Drime — prioridad del propietario

Se retira el cambio de retención de snapshots 21e050bd (no publicado), por petición explícita de concentrarse en abrir archivos, no en otras optimizaciones SQL. Nueva ruta directa en el endpoint existente /api/media/<key>/content con localizador Drime exacto (id/hash/size), exclusivamente tras autenticación de la sesión privada. El modelo del proveedor confirma identidad, espacio 0, privacidad, ausencia de marca explícita de borrado y tipo/metadata del original; las miniaturas y archivos de prueba no se aceptan como originales. La cuenta enlazada es de propietario único y el acceso directo consulta sus archivos del proveedor, no pretende certificar la pertenencia actual a un álbum de HAVANA; la papelera de HAVANA es catálogo local y ya tiene lectura de originales autorizada. No se usa SQL ni R2, no se cambia la ruta Google. El adaptador conserva el token y los redirects firmados del lado servidor. Web, visor de fotos y Media3 utilizan el mismo localizador y conservan el rango y autenticación. No se modifica APK. Las descargas nativas explícitas (DownloadManager) conservan ruta antigua porque su política exige query exacta download=1; esta fase es visualización/reproducción. La ruta de miniaturas de 1258 sigue disponible. Validar dos builds (havana-drime primero y havana-nice-cloud después) y CI antes de publicar. No afirmar recuperación real hasta prueba con cuenta auténtica.
