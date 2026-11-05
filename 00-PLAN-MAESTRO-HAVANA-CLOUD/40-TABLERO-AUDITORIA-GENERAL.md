# HAVANA CLUB / HAVANA CLOUD — TABLERO VISUAL DE AUDITORÍA Y DEPURACIÓN

**Fecha de apertura:** 2026-11-04 · **Repositorio:** `Abnernoa97/havana-nice-cloud` · **Tronco:** `main`.
**Producción al 04-Nov-2026, 22:45:57 UTC:** Cloudflare Worker **568** (100 %); respaldo inmediato 564. Corte 10/30 fue Worker 564; versión anterior al plan 559. Al abrir era 559 con respaldo 557. Android instalado de referencia 1.1.13. **HAVANA NICE V2 no participa**.

> Este es el ÚNICO tablero de seguimiento de la auditoría general. `00-LEER-PRIMERO.md` es la entrada canónica y enlaza aquí. Los documentos anteriores conservan historia, no crean tableros rivales.

## Progreso verificado

**24/30 acciones cerradas (80.0 %). 6 pendientes.** Esto mide el checklist de esta auditoría, **no** el grado de perfección de toda la aplicación.

| Bloque | Cierre | Progreso |
|---|---:|---|
| A · Base estable | 5/5 | █████ |
| B · Residuos y dependencias | 5/5 | █████ |
| C · Cachés y Offline | 4/5 | ████░ |
| D · React y CSS | 4/5 | ████░ |
| E · Worker y Android | 4/5 | ████░ |
| F · Aceptación final | 2/5 | ██░░░ |

## Cómo se cierra una acción

Cada acción empieza pendiente `[ ]`, cambia a `[x]` **solo al comprobarse con evidencia**, y registra vínculo a archivo, commit o CI y, cuando aplique, prueba física. **No marcar tras un plan, un build aislado o una simulación de dispositivo**. Si una modificación introduce regresiones, se reabre. Cada avance debe actualizar ESTE archivo en `main`, su contador y la fila correspondiente; no crear otro plan paralelo.

**Reglas:** no borrar cachés ni imágenes privadas; no migrar IndexedDB sin necesidad; no modificar Google Drive, la APK 1.1.13 ni HAVANA NICE V2 por una limpieza de código; CI no equivale a despliegue. Toda publicación requiere control de versión y rollback.

## Política de publicación obligatoria — cada 10 acciones

**Cortes productivos:** **10/30**, **20/30** y **30/30**, cada uno con paquete funcional acumulado desde el corte anterior. No acumular cambios ejecutables hasta el final. Los commits de auditoría y documentación en GitHub no equivalen a publicar al tráfico.

- En cada corte se realiza **CI íntegra**, prueba de regresión (galería, visor, offline, sesiones y Google Drive), comparación de los archivos/contratos protegidos y validación de seguridad y reversión. Solo entonces se promociona una versión preparada y se verifica en Cloudflare que sirve el 100 % del tráfico.
- Si una acción detecta un riesgo que impide publicar, **no publicar a ciegas** ni marcar el hito como publicado: registrar motivo, corregirlo y repetir la compuerta. Nunca limpiar la caché privada, reinstalar Android 1.1.13 o alterar las fotos para completar el contador.
- No asociar los cortes de auditoría a versiones de APK: Android nativo se publica solo cuando su propia revisión y compatibilidad estén aprobadas.
- Después de publicar se registran **Worker/version ID, deployment, SHA del código, CI, rollback y evidencia de QA**. El siguiente grupo de diez arranca inmediatamente desde esa base confirmada.
- Al abrir este tablero: **8/30** y siguiente publicación objetivo **10/30**, sin nueva publicación aún.

**Registro de publicaciones de esta auditoría:**

| Corte | Estado | Publicación y evidencia |
|---|---|---|
| 10/30 | **PUBLICADO (100 %)** | **Worker 564** · versión `37be32b5-8a19-4809-8a51-3d45e3a8a6a9` · deployment `67edbdfc-c9b7-435f-b443-0fa2725ab2f8` · fuente `359e0d03` · [CI 41924919000](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41924919000) 2/2 · rollback 559 |
| 20/30 | **PUBLICADO (100 %)** | **Worker 568** · versión `0d6a43b0-42d8-4013-a963-e59647051c9b` · deployment `e9ff8ff5-4ca3-4e34-930b-c85f17b12db3` · fuente `b066bf9a2` · build `bb52d71f` SUCCESS · [CI 41927694239](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41927694239) 2/2, 130 tests · rollback Worker 564 |
| 30/30 | PENDIENTE | No desplegado |

## A · BASE ESTABLE Y AISLAMIENTO

- [x] **01. Confirmar repositorio `Abnernoa97/havana-nice-cloud` y `main` como fuente canónica.** ✅ CERRADO — [árbol principal](https://github.com/Abnernoa97/havana-nice-cloud/tree/main)
- [x] **02. Comprobar Worker productivo 559 (100 %) y versión de respaldo 557.** ✅ CERRADO — [registro de estado](00-LEER-PRIMERO.md)
- [x] **03. Comprobar retirada de la antigua integración HAVANA NICE APP sin afectar nube personal.** ✅ CERRADO — [prueba de no regresión](../tests/external-app-removal.test.mjs)
- [x] **04. Actualizar README: política de despliegue controlado y dos workflows activos.** ✅ CERRADO — [README](../README.md)
- [x] **05. Proteger fronteras de Worker, Android, SW y configuración contra cambios accidentales.** ✅ CERRADO — [CI 41921190545](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41921190545); [auditor de frontera](../scripts/production-separation-audit.mjs)

## B · RESIDUOS Y DEPENDENCIAS

- [x] **06. Comprobar módulos TS/TSX alcanzables, imports y ciclos en React.** ✅ CERRADO — [auditor](../scripts/react-import-audit.mjs): 73/73 ejecutables, 0 candidatos huérfanos, 171 referencias, 0 ciclos; [CI](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41921190545)
- [x] **07. Comprobar estructura de `src/`, archivos vacíos y duplicados idénticos.** ✅ CERRADO — [auditor](../scripts/src-layout-audit.mjs): 116 archivos, 28 carpetas, 0 vacíos, 0 duplicados exactos
- [x] **08. Analizar exports/funciones/variables/ramas internas sin consumidores demostrables.** ✅ CERRADO (alcance estático) — grafo completo 73/73 módulos ejecutables, 170 imports locales, sin huérfanos ni ciclos; TypeScript `noUnusedLocals`, `allowUnreachableCode=false` y `allowUnusedLabels=false` reportó 0 declaraciones/ramas muertas en PWA y Worker tras retirar 8 residuos. Consumidores dinámicos quedan protegidos por suites de regresión; ninguna prueba estática garantiza absolutamente todos los caminos físicos. [Auditor](../scripts/react-import-audit.mjs), [CI 41927694239](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41927694239).
- [x] **09. Identificar responsabilidades lógicas repetidas, efectos, listeners, temporizadores y limpieza de recursos.** ✅ CERRADO — 16 pares de listeners en `App.tsx`: 16 altas/16 bajas; 5 intervalos con limpieza; intervalos Drive, Offline y reconexión cumplen fines diferentes. Tres caminos de fallback de miniaturas en Worker comparten lógica a consolidar en acción 22. [App](../src/app/App.tsx), [Worker](../worker/index.ts). Auditoría estática, no prueba de memoria Android.
- [x] **10. Eliminar únicamente código muerto confirmado, con regresiones y equivalencia funcional.** ✅ CERRADO — retirados seis imports/declaraciones sin consumidores y dos hooks `useState` sin setters; en sus usos se conservaron `false` y `null` literalmente, sin cambiar visual ni API. [Commits 46a2935](https://github.com/Abnernoa97/havana-nice-cloud/commit/46a2935964a5c9ee773d6c6771ee5690fcce5465) y [359e0d0](https://github.com/Abnernoa97/havana-nice-cloud/commit/359e0d03b3a785bd4c56aa9bbbd38b95ff640530). [CI 41924919000](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41924919000): 2/2 SUCCESS en reintento tras incidencia de arranque de Chromium.

## C · CACHÉS Y OFFLINE

- [x] **11. Inventariar sistemas y propietarios de shell, fotos Offline, borde Cloudflare, IA, Drive y video Android.** ✅ CERRADO — [inventario validado](00-LEER-PRIMERO.md): siete categorías, no siete cachés intercambiables
- [x] **12. Auditar actualización y conservación del shell del Service Worker sin romper sesiones.** ✅ CERRADO — corregida instalación incompleta: ahora falla antes de `skipWaiting`, conserva SW anterior, shell y caché privada. Dos regresiones específicas, incluido shell de distinta versión. [Código](../public/sw.js), [pruebas](../tests/service-worker-offline-phase-e.test.mjs), [CI 41926681374](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41926681374) 2/2, 129 históricos. **Sin deploy hasta 20/30**.
- [x] **13. Auditar recibos, versiones, expulsión, limpieza y sincronización de IndexedDB/Cache Storage.** ✅ CERRADO (auditoría técnica) — escrituras bajo `engine.ts` por pareja `Cache Storage + IndexedDB`, rollback ante fallo, recibos/versiones comprobados en `cache.ts`; reconciliación solo tras pase completado, nunca por catálogo vacío; borrado confirmado o acción explícita. Se verificaron pruebas sintéticas de expulsión parcial y 72 horas; **física queda exclusivamente en #15**, sin certificación de persistencia real. [Motor](../src/features/offline/engine.ts), [pruebas](../tests/offline-retention-72h.test.mjs) y [CI](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41926681374).
- [x] **14. Auditar caducidad/limpieza de IA, caché temporal Drive, borde Cloudflare y Media3.** ✅ CERRADO (inventario y riesgo) — IA usa IndexedDB semántico con borrado explícito y huellas en localStorage con escritura agrupada; Drive cache RAM por `runId` con TTL 20 min e invalidación; Cloudflare miniaturas `caches.default` 24 h navegador/7 días borde, clave por media; Media3 Android LRU 512 MiB. **Riesgo transferido a #23:** comprobar invalidación de miniatura de borde ante actualización del mismo mediaKey; no borrar datos ni fusionar cachés. [Worker](../worker/index.ts), [Drive RAM](../worker/drive-run-cache.ts), [IA](../src/features/ai/fingerprint-cache.ts), [Android](../android/app/src/main/java/com/havananice/cloud/NativeVideoActivity.kt).
- [ ] **15. Certificar retención REAL de 24/48/72 horas en Samsung e iPhone sin borrar datos.** ⬜ PENDIENTE — Pendiente: pruebas físicas; la simulación no equivale a certificación

## D · REACT Y CSS

- [x] **16. Inventariar dueños de estado, hooks, efectos, red y navegación dentro de `App.tsx`.** ✅ CERRADO (mapa, sin migración) — raíz de estados y sesiones `App.tsx`; `app/main.tsx` inicia React y SW; navegación `components/navigation`; Galería/Visor/Perfil/Papelera/IA/Duplicados/Drive/Offline en `features`; lectura de fotos `hooks/useLocalPhotoReadAccess`; servicios de llamadas/diagnósticos en `services`. En `App.tsx` siguen coordinación y efectos de sesión, arrastre, subidas, historial, Drive/Offline. Los movimientos efectivos están pendientes #17–#19. [App](../src/app/App.tsx), [contrato](../src/ARCHITECTURE.md), [auditor de imports](../scripts/react-import-audit.mjs).
- [x] **17. Separar coordinación de Galería, Visor y navegación en propietarios definitivos.** ✅ CERRADO (separación estructural, no QA física) — Galería: `GalleryGrid`, `useGalleryVirtualWindow` con medición y limpieza de listeners; Visor: `useViewerState`, `useViewerAutoHideControls` (1700 ms), `ViewerPhotoSurface`; navegación: `components/navigation/history.ts` único generador puro de estados, el `popstate` permanece únicamente en App para coordinar pantallas. Se verificó la equivalencia de marcadores, incl. `hnAiReview: false` y rollback. [CI 41932277459](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41932277459) 2/2, 106 pruebas de React/regresión, 131 extendidas, todas aprobadas. Sin cambio visual intencional; QA física pendiente #29.
- [x] **18. Separar coordinación de Perfil, Papelera, Duplicados e IA sin JSX repetido.** ✅ CERRADO (propietarios estructurales) — Perfil: `ProfileScreenFrame`, paneles y `useInstallHelp`; Papelera: `TrashMediaList`, `TrashViewer`, `TrashPermanentSheet`, `useTrashState`; Duplicados: `DuplicatesScreen`, `useDuplicatesState`; IA: `SemanticSearch`, módulos y `useAiState`. Un solo estado por función, sin solicitudes ni motores en hooks de UI; App conserva la coordinación compartida de mutaciones para no duplicarla. [Pruebas de arquitectura](../tests/react-architecture.test.mjs), [CI 41932277459](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41932277459) 2/2; no se borraron datos ni se creó segunda raíz React.
- [x] **19. Separar coordinación de Offline, Google Drive y solicitudes sin segundo motor.** ✅ CERRADO (separación estructural probada) — `features/drive/runDriveSync.ts` conserva el recorrido de cuentas/páginas manual y automático, y usa el único cliente `features/drive/fetchSyncPage.ts` con mismo endpoint/timeout 30 s/reintento 700 ms. `features/offline/runPhotoSync.ts` conserva la autorización de catálogo, bloqueos Drive/IA, cancelación, recibos, descarga por `engine.ts` y limpieza únicamente con versión actual y pase completado. `App.tsx` mantiene dos llamadas de interfaz; **ningún motor de escritura o caché paralelo**. [CI 41939502137](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41939502137): 2/2 SUCCESS; 107 pruebas de aplicación + 131 extendidas, 0 huérfanos/ciclos. Sin nueva publicación; QA física sigue #15/#29.
- [ ] **20. Consolidar CSS verdaderamente redundante y certificar visual One UI sin alterar resultados.** ⬜ PARCIAL — 40 CSS internos auditados de manera conservadora; no se detectaron bloques completos de mismo selector, contenido y ámbito inequívocamente idénticos dentro de los grupos revisados. Los compartidos con diferentes propiedades/breakpoints **se mantienen** para no alterar la cascada. Corregido manual [`src/styles/README.md`](../src/styles/README.md), sin tocar estilos. [CI 41939502137](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41939502137): CSS calculado en Chromium 500/820/1280 px y movimiento reducido aprobados. **Falta QA visual real Samsung/iPhone/escritorio; no se cierra aún.**

## E · WORKER Y ANDROID

- [x] **21. Mapear responsabilidades y rutas del `worker/index.ts` (API, auth, Google Drive, multimedia).** ✅ CERRADO (mapa, sin mover API) — `GoogleAccountStore` Durable Object aprox. líneas 161–800; sesión y OAuth aprox. 803–1120; rutas `/api/auth`,`/api/bootstrap` y carpetas aprox. 1126–1670; Papelera/duplicados aprox. 1670–2230; descargas/miniaturas aprox. 2238–2520; sincronización/subida Drive aprox. 2526–3150; OAuth callback aprox. 3152–3276. Tres fallbacks de miniatura repetidos pasan a #22 y clave/invalidación al #23. [Worker](../worker/index.ts).
- [x] **22. Consolidar los dos bloques repetidos de recuperación de miniaturas solo tras pruebas.** ✅ CERRADO — realmente eran **tres ramas de fallback idénticas**, ahora delegan a una sola función `legacyTrashedImageFallback` en el mismo endpoint y preservan tipo MIME, estado 200, cabecera `LEGACY-ORIGINAL` y `cache-control: private, max-age=3600`. [Commit 3841cc9](https://github.com/Abnernoa97/havana-nice-cloud/commit/3841cc9f94684d553a605180d248a45f8016ca8d), [prueba contractual](../tests/cloudflare-core-contracts.test.mjs), [CI 41927694239](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41927694239) 2/2, 130 pruebas históricas.
- [x] **23. Auditar y simplificar lecturas, invalidación y cuotas sin variar credenciales ni API.** ✅ CERRADO (capa de miniaturas) — la galería añade `?v=` con `driveModifiedAt/uploadedAt`; `worker/index.ts` separa la miniatura en `caches.default` por versión válida (máx. 128 caracteres), ignora `retry` y mantiene la clave original para Android/enlaces antiguos. El Service Worker sigue resolviendo offline por ruta canónica y no se modificaron originales, cuotas ni credenciales. [Galería](../src/features/gallery/GalleryThumbnail.tsx), [Worker](../worker/index.ts), [prueba de claves](../tests/cloudflare-core-contracts.test.mjs), [CI 41929478386](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41929478386) 2/2. **Limitación:** la actualización en otros clientes sin parámetro v depende aún de caducidad/invalidación existente.
- [x] **24. Evaluar experimento temporal HEVC y recuperación del caché Media3 sin romper el visor.** ✅ CERRADO (evaluación, no retiro) — `video-web-probe.ts` restringe WebView al único archivo `20260726_125627.mp4`; `native-video-cache-recovery.ts` solo crea una URL estable de recuperación para aperturas previas offline, sin borrar bytes ni cambiar origen, máximo 32 claves locales. Se mantienen ambos porque existen consumidores; verificación sintética en [single-web-video-probe](../tests/single-web-video-probe.test.mjs) y [native-video-cache-recovery](../tests/native-video-cache-recovery.test.mjs). **QA real Android y decisión de retirar excepción se mantienen pendientes #25.**
- [ ] **25. Revisar Android 1.1.13 de referencia frente a configuración 1.1.15, subida/descarga y compatibilidad.** ⬜ PENDIENTE — Pendiente: QA nativa independiente, sin reinstalar

## F · LIMPIEZA FINAL Y ACEPTACIÓN

- [x] **26. Auditar siete ramas existentes, tres PR abiertos y ambos workflows activos.** ✅ CERRADO (clasificación, no borrado) — seis ramas secundarias: `ai-picker-indexing-performance` (+3/−338), `android-duplicate-safe` (+5/−784), `experimental-android-video-reconnect-20261012` (+18/−470; PR #14), `feature/android-native-gallery-engine-01-20261020` (+237/−413; PR #39), `fix-native-upload-recovery-20261016` (+1/−413; PR #36), `gen2-havana-cloud-home-plan-20261013` (+4/−413). Los tres PR son borradores; mantener experimentos nativos apartados de main hasta prueba. Dos workflows reales: `havana-cloud-main-ci.yml` y `android-apk.yml`. **Sin fusiones, cierres o borrados**. [Ramas](https://github.com/Abnernoa97/havana-nice-cloud/branches), [PR](https://github.com/Abnernoa97/havana-nice-cloud/pulls).
- [x] **27. Dejar un solo punto documental vigente y separar registros históricos.** ✅ CERRADO (entrada de auditoría) — punto canónico [00-LEER-PRIMERO](00-LEER-PRIMERO.md), tablero único 40; estado actual alineado en [README](../README.md) y cabecera [src/ARCHITECTURE](../src/ARCHITECTURE.md) con Worker 564 y rollback 559. Los cortes históricos quedan como registros, no instrucciones. **No se borró historial**.
- [ ] **28. Medir inicio, galería, scroll, miniaturas, video, red y uso de memoria reales.** ⬜ PENDIENTE — Pendiente: establecer métricas antes/después
- [ ] **29. Ejecutar QA completa en Samsung, iPhone, escritorio, offline, Drive, Papelera y navegación.** ⬜ PENDIENTE — Pendiente: pruebas físicas + regresiones
- [ ] **30. Validar publicación controlada, rollback y cierre final del proyecto sin mezclas con V2.** ⬜ PENDIENTE — Pendiente: autorizar solo con evidencias y versión protegida

## Auditoría técnica de este tramo · bloque 11–17

**CI para modificación SW y tests:** [41926681374](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41926681374), 2/2 SUCCESS, 129 regresiones sintéticas. Commit SW [8cab558](https://github.com/Abnernoa97/havana-nice-cloud/commit/8cab558a1f285956fc13874f35ec897e506c1984), prueba [1259ef5](https://github.com/Abnernoa97/havana-nice-cloud/commit/1259ef5b08d75628c2e15b7d2a8cbdc93ff18092) y protección del blob [b5822ec](https://github.com/Abnernoa97/havana-nice-cloud/commit/b5822ec3df39e056c944b8a7de602bd917379d37). La publicación sigue limitada al corte **20/30**, no por cada commit.

**Matriz de propiedad de cachés:**

| Capa | Almacenamiento / vida | Quién invalida / riesgo |
|---|---|---|
| PWA shell | Cache Storage `hn-cloud-shell-v1` | SW instala assets antes de HTML y rechaza instalación incompleta; no toca caché privada |
| Fotos offline | Cache Storage + IndexedDB `hn-cloud-private-offline-v1` | Motor único, recibos + versiones, reconciliación positiva; no vaciar catálogos transitorios |
| IA semántica | IndexedDB `hn_semantic_visual_search_v1` | índice borrable bajo acción explícita; no elimina fotos |
| Huellas IA | localStorage `hn_ai_visual_fingerprints_v1` | escrituras diferidas, versiones de análisis; no es caché de bytes de imagen |
| Drive sincronización | memoria `DriveRunSnapshotCache`, 20 min | `runId`, clear/generation en modificaciones; no persistente |
| Borde Cloudflare | `caches.default` thumbnail, 1 d/7 d | **Verificar invalidación en actualizaciones de contenido existentes (#23)** |
| Android video | SimpleCache Media3, LRU 512 MiB | expulsión por tamaño; QA física y compatibilidad Android en #25 |

**Pendientes que NO se deben dar por cerrados:** #08 ramas/dinámicos, #15 almacenamiento físico por días, #17–#19 migración, #22 repetición de recuperación de miniaturas, #23 invalidez/ETag borde, #25 nativo y #29 QA multiplataforma.

## Última actividad

- **2026-11-04 · 24/30, sin deploy:** #19 cerrada. El recorrido completo Drive se movió a [runDriveSync](../src/features/drive/runDriveSync.ts), y la preparación segura Offline a [runPhotoSync](../src/features/offline/runPhotoSync.ts); llamadas de la UI quedan en `App.tsx`, sin segundo motor. Actualizadas las pruebas para leer los nuevos propietarios, manteniendo condiciones de catálogo/revisión/cancelación. [CI 41939502137](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41939502137) 2/2 SUCCESS, 107 pruebas de aplicación, 131 extendidas, CSS Chromium 4 vistas sintéticas. CSS #20 parcial, sin modificaciones visuales. Cloudflare verificado: Worker **568 al 100 %**, rollback **564**. Faltan dispositivos físicos, rendimiento real y certificación final.

- **2026-11-04 · 23/30, cambios en main sin deploy:** #17 y #18 cerradas con propietarios de estado y presentación únicos y pruebas de historia y scrolling. #19 avanzó al mover lectura Offline y solicitud Drive a sus propietarios, pero los coordinadores compartidos aún no se migraron. [CI 41932277459](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41932277459): 2/2 SUCCESS, 106 pruebas de regresión y 131 extendidas sin fallos. **Worker 568 permanece como producción, 564 rollback; Android 1.1.13 intacto.**

- **2026-11-04 · 21/30, solo GitHub:** #23 corregida miniatura antigua tras cambio de Drive con clave de caché versionada. También se extrajo la ventana virtual de Galería a `features/gallery/useGalleryVirtualWindow.ts` y el timeout del Visor a `features/viewer/useViewerAutoHideControls.ts` (**#17 parcial, no cerrada todavía**). [CI 41929478386](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41929478386) 2/2 SUCCESS, 131 pruebas extendidas. **Sin nuevo despliegue; producción permanece Worker 568.**

- **2026-11-04 · SEGUNDO CORTE PUBLICADO, 22:45:57 UTC:** Worker 568 al 100 % verificado en Cloudflare, versión `0d6a43b0-42d8-4013-a963-e59647051c9b`, deployment `e9ff8ff5-4ca3-4e34-930b-c85f17b12db3`; código exacto [b066bf9](https://github.com/Abnernoa97/havana-nice-cloud/commit/b066bf9a2dead9b12f7211bdb08142a8cd078ce0) + documentación de avance posterior sin cambio de runtime. Build Cloudflare `bb52d71f-013f-4d5c-9d0c-44937d34f155` SUCCESS. [CI 41927694239](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41927694239) 2/2 y 130/130 pruebas sintéticas. Secretos/bindings y configuración iguales a 564; Worker sí cambia por helper de miniaturas. **Rollback Worker 564** versión `37be32b5-8a19-4809-8a51-3d45e3a8a6a9`, deployment `67edbdfc-c9b7-435f-b443-0fa2725ab2f8`. QA física de 24/48/72 horas continúa pendiente.

- **2026-11-04 · corte 20/30 VALIDADO (aún sin promoción):** #08 alcance estático sin huérfanos/ramas inalcanzables; #22 tres fallbacks de miniatura consolidados; #24 diagnóstico de video evaluado sin retirar excepción. [CI 41927694239](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41927694239) 2/2 SUCCESS, 130 históricos/0 fallos. SW de actualización segura también incluido. Código base `b066bf9a2`; no declarar despliegue hasta consultar tráfico real.

- **2026-11-04 · avance 17/30:** siete auditorías/documentaciones verificadas (12,13,14,16,21,26,27); SW corregido con pruebas, cachés inventariadas, rutas y ramas clasificadas. Sin nuevo deploy. 
- **2026-11-04 · Corte 10/30 PUBLICADO, 22:28:08 UTC:** Worker 564 al 100 %, versión `37be32b5-8a19-4809-8a51-3d45e3a8a6a9`, deployment `67edbdfc-c9b7-435f-b443-0fa2725ab2f8`. Código publicado [359e0d0](https://github.com/Abnernoa97/havana-nice-cloud/commit/359e0d03b3a785bd4c56aa9bbbd38b95ff640530), Cloudflare Build `01918682-0cf8-40fd-94fb-5f325dbaf48a` SUCCESS, [CI 41924919000](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41924919000) 2/2 SUCCESS (reintento de Chromium por problema de arranque del runner). Backend `script.etag`, configuración de ejecución y siete bindings idénticos al Worker 559. CSS hash idéntico `index-Cs0P8GRE.css`; JS React nuevo `index-J_iY28kC.js`, con dos hooks inertes retirados. **Rollback inmediato: Worker 559**, versión `c575047d-b1cf-4af5-b3b7-ff6bdbb86365`, deployment `9e7ce7b7-f90f-4ec4-b0ca-1a91bdc3bf2b`. QA física de teléfonos pendiente, sin instalar APK ni limpiar cachés. Las acciones 09 y 10 cerraron; la 08 sigue abierta para ramas condicionales y consumidores dinámicos.
- **2026-11-04:** auditor de imports ampliado para alcance estático. [Commit cdcf9a7](https://github.com/Abnernoa97/havana-nice-cloud/commit/cdcf9a714425d2c42e016ec3b14af1480991b144). [CI 41921190545](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41921190545): 2/2 SUCCESS, sin deploy. Resultado: 73 módulos ejecutables alcanzables y 0 huérfanos.
- **2026-11-04:** inventario de siete capas de caché agregado al [documento de entrada](00-LEER-PRIMERO.md).

**Siguiente acción operativa: #20 (QA visual One UI), #15 (retención de copias en teléfonos), #25 (nativo Android 1.1.13), #28 (métricas reales), #29 (QA completa), #30 (cierre y publicación). Avance 24/30 (80 %). Producción VERIFICADA Worker 568, rollback 564. Ningún corte 30/30 debe publicarse sin las pruebas reales pendientes.**
