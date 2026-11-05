<!-- CORTE DE CONCILIACION 2026-11-05 -->
> **CORTE ACTUAL VERIFICADO · 5 de noviembre de 2026 · NO MODIFICA LA APLICACIÓN.** Esta nota prevalece sobre los estados históricos que figuran debajo. El código productivo continúa en **Cloudflare Worker 638**, rollback **623**; los cambios de esta conciliación son exclusivamente documentación de GitHub.

## INVENTARIO GITHUB ACTUAL REVISADO · 2026-11-05

**Fuente:** API GitHub, rama `main` `5697a3834c4e819d2117bfb71297ec9da6e6e64b`. **7 ramas totales: 1 principal + 6 secundarias; 3 PR abiertos en draft [#14](https://github.com/Abnernoa97/havana-nice-cloud/pull/14), [#36](https://github.com/Abnernoa97/havana-nice-cloud/pull/36) y [#39](https://github.com/Abnernoa97/havana-nice-cloud/pull/39); 2 workflows dentro de `main`** (`havana-cloud-main-ci.yml`, `android-apk.yml`). El [issue #71](https://github.com/Abnernoa97/havana-nice-cloud/issues/71) contiene las decisiones nativas. Este inventario sustituye los cortes anteriores de 81, 54, 43 o 7 ramas con referencias obsoletas de versiones.

| Rama restante | Comparación GitHub contra main actual (ahead / behind) | Decisión segura por ahora |
| --- | ---: | --- |
| `ai-picker-indexing-performance` | **3 / 524**, 10 archivos diferentes | **REVISAR**: aunque se había etiquetado como «nativo solamente», la comparación actual también muestra `src/*`, pruebas PWA y `worker/*`. No asumir que el branch está depurado para fusionar ni importar código de HAVANA NICE V2. |
| `android-duplicate-safe` | **5 / 970**, 5 archivos | Mantener aislada; contrastar deduplicación/subidas con Android 1.1.13 y main antes de decidir. |
| `experimental-android-video-reconnect-20261012` | **18 / 656**, 9 archivos | PR #14: mantener hasta evaluación de errores video/HEVC/red real. |
| `feature/android-native-gallery-engine-01-20261020` | **237 / 599**, 62 archivos | PR #39, piloto nativo: decidir producto, firma/release/QA antes de mover o descartar. |
| `fix-native-upload-recovery-20261016` | **1 / 599**, 11 archivos | PR #36, subidas nativas: comparar UI y lógica Kotlin, no fusionar `src/main.tsx` antiguo. |
| `gen2-havana-cloud-home-plan-20261013` | **4 / 599**, 13 archivos | Proyecto Home Android USB independiente: conservar separado o archivar tras decisión explícita. |

**Importante sobre `ahead/behind`:** son divergencias históricas respecto al `main` más reciente, no una medida de «código inútil». No implican que todos esos commits deban integrarse. El cuadro demuestra que **ninguna de las seis ramas está validada hoy para borrado automático**. Conservamos PR/release/historial y no creamos otra rama.

**Riesgo pendiente:** GitHub reporta `main.protected=false`; esta conexión no dispone de una acción administrativa para activar protection/rulesets. El workflow Android **sigue compilando en push a `main`**, pero ahora la acción `Publish latest APK` está protegida con `if: github.event_name == 'workflow_dispatch'`: **ningún push reemplaza `android-latest`**. La CI principal incluye un test de esta compuerta. No cambian el APK, la rama de código Android ni el Worker. Abrir una evaluación específica antes de modificar automatización Android o su firma.

---

# 02 · INVENTARIO EXACTO DE RAMAS, PR Y WORKFLOWS

## 2026-11-02/03 · SUSTITUCIÓN SEGURA DE PR #34 POR PR #67

**Consulta exacta a GitHub:** main base `08f5ed82f1de5270290efc4174e627caadd492e1`, PR #34 anterior `98b214cdcf41228607b28530bd641ed0890cc49f` (57–59 commits detrás según el corte), nuevo PR #67 `930e66049f30c763984c075f68b8c7356b8610c5` derivado de main. Se evitó fusionar el diff anterior entero. La adaptación introdujo cinco archivos cambiados: `src/main.tsx` (solo arrastre y portada), `src/style.css` (animación visual), `src/folder-drag-order.ts` (helper puro), `tests/folder-drag-main407.test.mjs` (casos positivos, orden, throttle, drop y guardas de rutas) y `.github/workflows/havana-cloud-main-ci.yml` (incluye esas pruebas sin deploy); **no Worker/Android/API/Drive/cache/service worker**.

**Prueba real CI:** [run 41554834335](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41554834335) **success**, jobs PWA+Worker/builder y suite extendida offline/cache/Drive/cuotas OK. El job principal corrió **12 tests, 12 pasaron, 0 fallaron**. Un error previo de tipado de `tile` nulo se corrigió dentro del PR aislado y la segunda ejecución aprobó. **Nada nuevo se publicó**.

**Inventario de PR actual:** [#67](https://github.com/Abnernoa97/havana-nice-cloud/pull/67) **DRAFT** (reemplaza #34), #39 NATIVO LAB, #36 subidas Android, #35 audio Drive y #14 reconexión video, todos **DRAFT**. [#34](https://github.com/Abnernoa97/havana-nice-cloud/pull/34) **CERRADO sin merge**, con comentario de sustitución y preservación de rama/commits. **43 ramas** operativas sin contar rama temporal documental; **8 workflows en main**. La rama nueva permanece porque guarda la mejora con QA pendiente; la rama vieja permanece porque puede aportar evidencia y no se poda hasta que QA #67 confirme toda la función.

**BLOQUEO:** No hay prueba física de #67, solo de la app 407 anterior. Falta evaluar foto original en portada mientras termina de cargar, animación/gestos, dejar caer durante throttling y funcionamiento de carpetas vacías y con fotos, reproducción, sesión, operaciones offline. La clonación de DOM no garantiza por sí sola cero fetches de recursos ni una mejora cuantificada. No aceptar un merge automático ni activar un preview con secretos/Drive productivos.

---

## AUDITORÍA FUNCIONAL DE LOS 8 PR RESTANTES · 2026-11-02 · 5 ABIERTOS

**Condición:** la revisión comparó parches del PR, código actual `main` y presencia de funcionalidades. No hizo merge ni retiró ramas. Los tres PR cerrados se conservan en GitHub, con comentario razonado y `merged=false`.

| PR | Prueba contra `main` | Decisión |
|---|---|---|
| [#17](https://github.com/Abnernoa97/havana-nice-cloud/pull/17) diagnóstico web de video HEVC | `main` ya usa `shouldProbeWithExistingWebViewer` para **el mismo video `20260726_125627.mp4`**, registra `describeWebVideoError(code, networkState, readyState)` y tiene `tests/single-web-video-probe.test.mjs`; la propuesta anterior duplicaba flujo | **CERRADO**, histórico, sin merge; **no soluciona** video HEVC real |
| [#27](https://github.com/Abnernoa97/havana-nice-cloud/pull/27) integración Local First | `src/offline.ts` **byte a byte idéntico** entre main y rama; mismo `errors === 0`, mismo debounce 2 s y las mismas **8 invalidaciones** de `privateDataReadVersionRef`, controladas por `tests/local-first-minimal-release.test.mjs` en CI principal. `catalog-request-coalescer.ts` solo en rama y **no importado** por PWA de ninguna versión | **CERRADO**, sin integrar código inactivo |
| [#28](https://github.com/Abnernoa97/havana-nice-cloud/pull/28) staging Local First | Wrangler separado propuesto, **sin entorno independiente DO/OAuth verificado**, según sus propias instrucciones de seguridad. Dependía de #27, ya superado por `main` funcional en las guardas presentes | **CERRADO**, **staging nunca desplegado** |
| [#34](https://github.com/Abnernoa97/havana-nice-cloud/pull/34) arrastre de álbumes | No están en main `cloneFolderDragCover`, el límite de 120 ms ni el movimiento de portada con transform único. Cambia PWA CSS y gestos | **ABIERTO DRAFT**; QA visual ocupado→ocupado, orden final, agrupación y offline |
| [#35](https://github.com/Abnernoa97/havana-nice-cloud/pull/35) audio Drive | `src/audio-support.ts` no existe en main; el picker nativo actual sigue solo imagen/video, sin reproductor/audio nativo | **ABIERTO DRAFT**; decidir requisito, validar audio MP3/WAV/M4A, MIME, APIs, permisos y archivos reales |
| [#36](https://github.com/Abnernoa97/havana-nice-cloud/pull/36) recuperación subida Android | Main no tiene `UploadScheduler.observe`, `workerState`, `lastProgressAt` ni la política propuesta de persistencia del progreso | **ABIERTO DRAFT**; QA lote grande, WorkManager, reinicio WebView, integridad y continuidad Drive |
| [#14](https://github.com/Abnernoa97/havana-nice-cloud/pull/14) reconexión video Android | Main todavía conserva fallback limitado de software, pero no contiene `VideoPlaybackRecovery`, `ConnectivityManager` de PR14, watchdog 60 s ni clasificación UI de los errores | **ABIERTO DRAFT**; QA real de pérdida/recuperación de red, sin prometer decodificar HEVC no soportado |
| [#39](https://github.com/Abnernoa97/havana-nice-cloud/pull/39) NATIVO LAB | 62 archivos en integración piloto nativa, media, visor y caché; ramas y releases privadas relacionadas | **ABIERTO DRAFT**, revisar al final, sin publicar ni fusionar |

**Total confirmado:** 5 PR abiertos `[39,36,35,34,14]`, todos draft; 42 ramas pre-documentación y 8 workflows. No se borró ninguna rama en esta auditoría. #19–26 ya se archivaron en el corte previo. La rama temporal de este registro se cerrará tras fusionar el PR exclusivamente documental.

**Precaución de integración:** evitar fusionar el diff antiguo de `src/main.tsx`, `worker/index.ts` o `NativeVideoActivity.kt` completo sobre `main`; aislar cambios mínimos, repetir pruebas automáticas y físicas y conservar capacidad de rollback. La última versión de Worker 407 sigue pendiente de QA Samsung; no confundir CI verde con test en teléfono.


## AUDITORÍA INDIVIDUAL DE 16 PR DRAFT · 2026-11-02 · OCHO ABIERTOS

**Fuente:** consultas directas de los 16 PR, de sus archivos cambiados, comparaciones de SHA/head/base, y nueva lectura de PR abiertos después del cierre. **Se cerraron solamente propuestas de revisión, no ramas ni commits.** Ningún cambio de aplicación se incorporó a `main`. Las ramas originales #19–25 siguen presentes.

| PR | Cambio real y dependencia | Resultado |
|---|---|---|
| [#39](https://github.com/Abnernoa97/havana-nice-cloud/pull/39) | **62 archivos** Android NATIVO LAB: visor, caché y decodificación Media3, hooks, tests, piloto privado | **ABIERTO DRAFT**, aislar hasta el final; pendiente QA físico |
| [#36](https://github.com/Abnernoa97/havana-nice-cloud/pull/36) | **11 archivos**: WorkManager subidas, estados/reintentos, progreso Android y UI, sin actualizar audio | **ABIERTO DRAFT**, revisar contra versión oficial y QA real antes de merge |
| [#35](https://github.com/Abnernoa97/havana-nice-cloud/pull/35) | **9 archivos**: audio desde Drive, PWA, Worker, Android, reproducción y pruebas | **ABIERTO DRAFT**, falta validar MP3/WAV/M4A en dispositivos |
| [#34](https://github.com/Abnernoa97/havana-nice-cloud/pull/34) | **4 archivos**: arrastre fluido carpeta ocupada → ocupada; clone DOM y reglas /api/folders | **ABIERTO DRAFT**, requiere prueba funcional real y comparar CSS actual |
| [#28](https://github.com/Abnernoa97/havana-nice-cloud/pull/28) | **5 archivos**: staging Local First aislado y config Worker distinta; base = rama de #27 | **ABIERTO DRAFT**, jamás desplegar sin prueba de aislamiento y permisos |
| [#27](https://github.com/Abnernoa97/havana-nice-cloud/pull/27) | **20 archivos**: integración experimental Local First, caché parcial, visibilidad, invalidación de catálogos, pruebas; coalescedor existe pero no está conectado al runtime | **ABIERTO DRAFT**, punto único de revisión de integración de #19–26 |
| [#17](https://github.com/Abnernoa97/havana-nice-cloud/pull/17) | **6 archivos**: diagnóstico del video HEVC, visor web de prueba, sin transcodificación | **ABIERTO DRAFT**, no asumir que HEVC queda resuelto, requiere video real |
| [#14](https://github.com/Abnernoa97/havana-nice-cloud/pull/14) | **9 archivos**: recuperación de conexión y fallback de video nativo, cambios Kotlin y tests | **ABIERTO DRAFT**, pendiente QA y compatibilidad APK |

### Etapas locales archivadas administrativamente (no fusionadas)

| PR cerrado | Prueba de redundancia como revisión separada | Conservación |
|---|---|---|
| [#19](https://github.com/Abnernoa97/havana-nice-cloud/pull/19) fase 05.3 | head ancestro de #27, `behind_by=0` | Rama, commits y tests preservados en revisión #27 |
| [#20](https://github.com/Abnernoa97/havana-nice-cloud/pull/20) fase 06.1 | head ancestro de #27, `behind_by=0` | Igual |
| [#21](https://github.com/Abnernoa97/havana-nice-cloud/pull/21) fase 06.2 | head ancestro de #27, `behind_by=0` | Igual |
| [#22](https://github.com/Abnernoa97/havana-nice-cloud/pull/22) fase 06.3 | head ancestro de #27, `behind_by=0` | Igual |
| [#23](https://github.com/Abnernoa97/havana-nice-cloud/pull/23) fase 06.4 | head ancestro de #27, `behind_by=0` | Igual |
| [#24](https://github.com/Abnernoa97/havana-nice-cloud/pull/24) fase 06.5 | head ancestro de #27, `behind_by=0` | Igual |
| [#25](https://github.com/Abnernoa97/havana-nice-cloud/pull/25) fase 06.6 | toda la funcionalidad y los tests están en #27; **una excepción**: commit `70234de9f96b46ea42c05b466d490cb5f85f59bb` exclusivo, solo añade `fetch-depth: 0` al CI YAML de la fase | Rama + commit preservados; alerta de portabilidad publicada en #27; no afirmar que todo el código es bit a bit idéntico |
| [#26](https://github.com/Abnernoa97/havana-nice-cloud/pull/26) validación integrada | **head idéntico a #27:** `2a52870133df42078bbb9100fc02e50049102680`; solo cambia la base de comparación | Rama común preservada, #27 abierto y PR histórico consultable |

**Por qué los cierres son seguros:** solo cambiaron metadatos de PR de `open` a `closed`, con comentarios individuales de trazabilidad; cada PR admite reapertura. Las ocho ramas de fase #19–26 no se eliminan ni se fusionan a `main`. Se confirmó por API el inventario final **8 PR abiertos**, todos `draft=true`, con head de #27 y base del #28 intactos. Las 42 ramas siguen presentes.

**Aviso para integración futura #27:** revisar el bug de checkout superficial (el `fetch-depth: 0` faltante) antes de ejecutar el YAML de 06.6; no considerar el `catalog-request-coalescer.ts` conectado a la PWA. La auditoría/documentación no sustituye QA real. Las seis propuestas no Local First se conservan separadas porque **no son duplicados verificados**. Conservar NATIVO LAB al final.

**Esta rama documental nueva se crea temporalmente y debe retirarse después del merge. El corte anterior que menciona 16 PR es un registro histórico.**

---


## INFORME DE AUDITORÍA: 9 RAMAS CON COMMITS EXCLUSIVOS · 2026-11-02

**Punto de comparación:** `main` SHA `a35733fc427861581be6f37eb09e358a64fd101e`, GitHub `compare/main...head` por cada rama. Nueve referencias no mantenían relación directa con los PR abiertos ni eran disparadores de los 8 workflows actuales. **No basta el nombre para concluir que una rama es innecesaria**: se compararon archivos, versión del runtime y contratos existentes.

| Rama | Diferencia real vs `main` | Decisión |
|---|---|---|
| `create-folder-oneui-20261007` | 3 commits exclusivos; **solo `wrangler.jsonc`** difiere. Antigua fecha `2026-04-26`, vs actual `2026-10-05` con binding SQLite y secret requerido. **Sin CSS ni React One UI extra.** | **ELIMINADA** después de dry-run + verificación de SHA, comparativa única y dependencias |
| `ai-picker-indexing-performance` | 8 commits exclusivos; 6 archivos, principalmente SemanticSearch, worker visual y `MainActivity.kt` | **CONSERVAR**: probar efecto de selector/indexación Android y semántica con búsqueda actual |
| `android-duplicate-safe` | 5 commits exclusivos; 5 archivos: upload Android, `MainActivity`, `UploadStore`, build y workflow; versión 1.1.14-safe vs oficial 1.1.15 | **CONSERVAR**: no retroceder APK; comparar su deduplicación con código oficial |
| `audit/plan-maestro-unico-20261029` | 78 commits exclusivos; 16 archivos: cambios One UI CSS/React, pruebas SW y QA, plan antiguo | **CONSERVAR**: separar pruebas útiles de cambios visuales sin QA y de documentos ya consolidados |
| `cloudflare-modern-runtime-20261007` | 6 commits exclusivos; 3 archivos `.node-version`, `package.json`, `wrangler.jsonc`. Versiones npm fijadas/Node 22 vs dependencias más recientes en `main` | **CONSERVAR para estudio**: revisar reproducibilidad sin sustituir runtime moderno |
| `drive-master-folder-20261007` | 2 commits exclusivos; worker Drive con jerarquía `gdrive-master` + YAML específico que no están en `main` | **CONSERVAR**: cambio de estructura de carpetas puede afectar catálogo y Drive; requiere análisis funcional |
| `experimental-web-compatible-video-01` | 10 commits exclusivos; 8 archivos; enlazar manualmente copia `_compatible.mp4` codificada H.264 al original, manteniendo el original en Drive | **CONSERVAR**: alternativa HEVC útil en casos reales, pero depende de copia previamente creada; no hace conversión ni debe desplegarse sin QA |
| `feature/hybrid-pwa-fluidity-01-20261020` | 10 commits exclusivos; 6 archivos; `gallery-navigation-index.ts`, caché y tests de navegación sobre miles de registros | **CONSERVAR**: candidato de rendimiento, pero comprobar cache/offline, orden y sincronización antes de adoptar |
| `semantic-visual-search-prototype` | 50 commits exclusivos; 12 archivos; CLIP/ONNX e indexación visual. `main` ya tiene SemanticSearch y worker CLIP más recientes, sin equivalencia probada de todos los cambios | **CONSERVAR** hasta auditoría de diferencias útiles; no reemplazar implementación vigente por prototipo antiguo |

### Evidencia de eliminación única

- Rama: `create-folder-oneui-20261007`, SHA exacto `6b6d83d43b49f593fb1ddf6f98d82959168d06a7`.
- `main` congelado para la ejecución en SHA `a35733fc427861581be6f37eb09e358a64fd101e`.
- La comprobación validó: mismo producto/Worker, configuración `main` de fecha posterior, diferenciación exclusiva en `wrangler.jsonc`, ninguna dependencia en PR, releases o workflows; sin cambios de aplicación.
- Simulación [#41543819408](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41543819408): `VERIFIED_SAFE`, `DRY_RUN_OK`.
- Borrado [#41543910513](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41543910513): `DELETE_CONFIRMED: create-folder-oneui-20261007`. Recuento GitHub **42** sin rama, `main` igual.
- Solo se borró la referencia de rama, no el catálogo, cuentas, backend, PWA, Android, Google Drive ni objetos de la aplicación.

**Distribución del árbol después de la poda:** 1 `main` + 41 secundarias. Secundarias: 15 ramas vinculadas a 16 PR draft; 6 ramas de workflows especializados; 5 backups; 2 con releases; 4 hitos históricos; 1 mantenimiento aislado; **8 divergentes independientes preservadas**. El total es verificable por GitHub. La rama temporal usada para este documento aparece únicamente durante su revisión y debe borrarse después del merge. NATIVO LAB #39 permanece aislado al final.

---


## NUEVO CORTE AUDITADO · 2026-11-02 · 43 RAMAS DESPUÉS DE 11 ELIMINACIONES

**Confirmación:** las 11 ramas enumeradas más abajo tenían `ahead_by=0` respecto a `main` y sus SHA exactos no eran cabezas ni bases de los 16 PR abiertos, no eran objetivos de los releases y no figuraban en ninguno de los 8 workflows existentes. GitHub confirmó cada eliminación y reconsulta. `main` fijo: `39d3eeed509ecd402b260f0ae2696f1bb4313aad`. No se eliminó ningún commit del tronco ni se modificó runtime. Las ramas de otras funcionalidades con commits exclusivos fueron excluidas.

| Referencia antigua retirada, íntegramente incorporada al tronco | SHA verificada |
|---|---|
| `experimental-cloudflare-usage-monitor` | `b42c8fcd69c8249dad77f7b886475b1f1f03e5ea` |
| `experimental-idempotent-google-quota-refresh` | `5c5d2c38dccb9ba1349d0e28c531543fa5424b7e` |
| `experimental-local-first-phase-01` | `05bff47e2508c2d9c2e709f06530e8077784a303` |
| `experimental-local-first-phase-02` | `68c77572f1339e0e1d10e621583bac62632183fe` |
| `experimental-local-first-phase-03` | `11f3e6729e780bb16fc723f19d5970058c67b6fb` |
| `experimental-local-first-phase-04` | `db850fdd806dab108c603abe3b0354b9549531cb` |
| `experimental-local-first-phase-05-01` | `7ec2ffaa1b3aca103c60e59d437e09512a67f916` |
| `experimental-local-first-phase-05-02` | `faad72935da877cd928ef39a603c17d667a22c32` |
| `experimental-video-cache-one-file-recovery` | `7b308d28b01d09002a40c97bbedaab4c54ada3bf` |
| `experimental-vivo-specific-web-video-probe-20261012` | `37a34302bc97a8a35cbc368620cddc15927fa583` |
| `experimental-local-first-viewer-no-black-gap` | `0bba4c729955490cdfc6eaeb5e89e7af5349bc37` |

**Evidencia de ejecución:** [Dry run #41542283401](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41542283401) = 11 `VERIFIED_SAFE`, `DRY_RUN_OK`. [Eliminación #41542390583](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41542390583) = 11 `DELETE_CONFIRMED`. Recuento posterior: **43 ramas**, `main` SHA sin cambios, **16 PR abiertos**. La rama temporal del presente PR documental puede elevar transitoriamente a 44 y deberá eliminarse después.

**Clasificación de las 42 ramas secundarias restantes:**
- **15** ramas involucradas en 16 PR draft (incluye NATIVO LAB #39 y cadena Local First), **mantener** hasta revisión particular.
- **6** ramas referidas en los seis workflows experimentales vigentes, **mantener** hasta portar verificaciones y revisar dependencias.
- **5** backups `backup-main-before-*`, **mantener** mientras exista riesgo de rollback histórico.
- **2** ramas señaladas por releases draft de prueba, **mantener** hasta revisar firmas/artefactos.
- **4** hitos antiguos (`HAVANA-CLOUD-1`, `havana-cloud-2`, `havana-cloud-3`, `havana-nice-v2-cloud-bridge-lab`), **evaluar** antes de borrar aunque alguno sea ancestro.
- **1** rama de mantenimiento que alberga la poda de referencias, **no integrar a producción**.
- **9** ramas divergentes sin vínculos actuales a PR, workflows o releases; **auditar el código exclusivo** antes de cualquier decisión.

**Regla:** `ahead_by=0` es requisito técnico necesario pero no prueba suficiente de prescindibilidad si hay release, respaldo, workflow, PR o dependencia externa. Las nueve divergentes deben examinarse semánticamente. Ninguna rama se considera una segunda PWA oficial.

---


## CORTE OPERATIVO · 2026-11-02 · PR #60 Y PODA SEGURA COMPLETADOS

**Fuente directa:** `main` `b78e2cde9b034be0a5b9dc13fdffa7f25c7742ba` anterior a esta actualización; 54 ramas tras seis refs eliminadas, 16 PR draft aún abiertos y 8 workflows. El conteo temporal podrá ser 55 hasta que se borre la rama del presente PR tras fusionarlo.

| Workflows presentes en `.github/workflows/` | Clasificación |
|---|---|
| `havana-cloud-main-ci.yml` | **Central obligatorio por política de trabajo** (no enforced branch protection): dos jobs y 20 archivos de suites de pruebas; sin deploy |
| `android-apk.yml` | **Oficial Android**: builds/publicación de APK; conservar separado y controlar permisos |
| `ai-sql-isolation-ci.yml` | Histórico; faltan aserciones específicas de aislamiento/telemetría |
| `cloudflare-quota-guard-ci.yml` | Histórico; cuota, índice y ONNX, revisar tests exclusivos |
| `drive-run-cache-ci.yml` | Histórico; seguridad de sincronización/cambios de carpetas, no retirar sin portar |
| `manual-ai-gallery-telemetry-ci.yml` | Histórico; guardas de IA manual y telemetría |
| `unified-cloud-diagnostics-ci.yml` | Histórico; validaciones de diagnóstico aún por portar |
| `vivo-surface-ci.yml` | Histórico Android; compila y revisa compatibilidad Media3; revisar destino en gate nativo |

**Consolidación adicional:** PR [#60](https://github.com/Abnernoa97/havana-nice-cloud/pull/60) trasladó los controles no redundantes de `account-quota-etag-ci.yml` y `cloudflare-monitor-ci.yml` a `tests/cloudflare-core-contracts.test.mjs`. El control ETag ahora usa `clientHasCurrentCatalogVersion` en lugar de la antigua comparación literal. CI [#41539260279](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41539260279) pasó ambos jobs; commit en `main` `b78e2cde9b034be0a5b9dc13fdffa7f25c7742ba`. **Dos YAML antiguos retirados, el gate central conserva sus comprobaciones esenciales.** Ninguna modificación del código de aplicación.

**Validación real del filtro Cloudflare:** PR [#59](https://github.com/Abnernoa97/havana-nice-cloud/pull/59) cambió solo un comentario en `tests/native-video-cache-recovery.test.mjs`; CI [#41538814007](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41538814007) aprobada. Tras el merge a main no apareció nuevo build ni despliegue Cloudflare, confirmando el comportamiento `path_excludes=["00-PLAN-MAESTRO-HAVANA-CLOUD/*",".github/*","*.md","tests/*"]`. Workers 407 sigue al 100 % con último build `878e0b85-9da2-47fe-a21c-aae0fba81dde`. **Pendiente: QA Samsung 407**; no afirmar 407 aprobada físicamente.

**Poda de ramas:** simulación [#41539724811](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41539724811) y borrado real [#41539812668](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41539812668). Se validaron SHAs fijos, seis PR fusionados (#55, #56, #57, #58, #59, #60), ningún PR abierto dependiente ni release enlazado; seis `DELETE_CONFIRMED` y ausencia posterior de refs en API. Total ramas **60 → 54**, `main` intacto. La rama de mantenimiento `maintenance/prune-havana-cloud-merged-20261102` permanece aislada y no forma parte de producción.

**Pendientes de alto valor:** resolver seis workflows históricos sin perder cobertura; cerrar solo ramas y PR no necesitados, proteger `main` con la mejor opción disponible en privado/gratuito, verificar QA de 407 y mantener NATIVO LAB #39 aislado hasta el final.

---
## CORTE HISTÓRICO · 2026-11-02 · Auditoría previa de los 21 workflows, 4 retirados, 17 conservados

**Resultado confirmado:** 21 workflows históricos auditados individualmente (además de **1 CI principal PWA+Worker** y **2 workflows Android**). Se eliminaron **4 workflows históricos rigurosamente duplicados**, no sus pruebas. Quedan **17 históricos** con al menos una regla adicional, dependencia histórica o compilación Android aún no portada. **Total del repositorio: 20 workflows**, antes 24. No equivale a 20 publicaciones ni a 20 aplicaciones.

**CI principal unificado** `.github/workflows/havana-cloud-main-ci.yml`: ahora tiene **dos jobs**, el gate PWA+Worker original (tipos estrictos, compilación y 3 suites) y un gate ampliado de **15 suites sintéticas** para caché, Local First, Google Drive, cuotas, diagnósticos, sincronización y vídeo web. Todas las pruebas están dentro del mismo archivo CI. [PR #53](https://github.com/Abnernoa97/havana-nice-cloud/pull/53) integrado en `main`, resultado [#41531067375](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41531067375) **2/2 jobs verdes**. El primer ensayo ampliado [#41530536528](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41530536528) obtuvo 34 tests correctos y 1 fallo en `native-video-cache-recovery.test.mjs` porque valida una ancla antigua del handler en `src/main.tsx` ausente en `main` actual. **No se tocó el código ejecutable**: esa prueba se excluyó del CI central, su workflow se retuvo para revisión y el segundo ensayo pasó. Nunca se debe interpretar un test histórico basado en estructura antigua como motivo para restaurar código de reproducción sin QA físico.

**PR [#54](https://github.com/Abnernoa97/havana-nice-cloud/pull/54)**: eliminó únicamente los cuatro workflows cuyas pruebas ya se ejecutan íntegramente con éxito en el CI principal (sin aserciones adicionales ni checks git exclusivos). [CI #41531478123](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41531478123) **2/2 jobs aprobados**. **108 líneas YAML retiradas, ningún archivo de pruebas eliminado, ningún cambio a `src/`, `worker/`, `android/` ni `public/`**.

| Workflow histórico auditado | Decisión comprobada | Justificación |
|---|---|---|
| `account-quota-etag-ci.yml` | **Conservar** | Validación específica de cuota Google, idempotencia y ETag |
| `ai-sql-isolation-ci.yml` | **Conservar** | Controles de aislamiento AI/SQL, sincronización, telemetría y seguridad |
| `cloudflare-monitor-ci.yml` | **Conservar** | Autenticación de API administrativa y separación de secretos |
| `cloudflare-quota-guard-ci.yml` | **Conservar** | Guardas de indexación visual, WASM y cuotas |
| `drive-run-cache-ci.yml` | **Conservar** | Protección de catálogo, movimiento de carpetas y reconciliación de borrados |
| `local-first-catalog-etag-fallback-06-10-ci.yml` | **RETIRADO** | Sus cinco tests, build y TypeScript están en el CI central |
| `local-first-drive-idle-06-08-ci.yml` | **RETIRADO** | Tres tests, build y TypeScript ya cubiertos en el CI central |
| `local-first-etag-response-06-09-ci.yml` | **RETIRADO** | Cuatro tests, build y TypeScript ya cubiertos en el CI central |
| `local-first-native-upload-baseline-ci.yml` | **RETIRADO** | Test de subida nativa y Local First mínimo, build y TypeScript ya cubiertos |
| `local-first-phase01-ci.yml` | **Conservar** | Prueba del snapshot original y diff de fase histórica; NO aplicarla directamente a main sin adaptar |
| `local-first-phase02-ci.yml` | **Conservar** | Pruebas y aserciones de caché local y aislamiento histórico aún no migradas completas |
| `local-first-phase03-ci.yml` | **Conservar** | Contrato de miniaturas verificadas y guardas de autenticación/versiones |
| `local-first-phase04-ci.yml` | **Conservar** | Vista previa cacheada, originales bajo demanda y separación Android/Worker |
| `local-first-phase04-no-black-gap-ci.yml` | **Conservar** | Transición sin espacios negros y pruebas de cambios históricos |
| `local-first-phase05-01-ci.yml` | **Conservar** | Reglas de sincronización automática y límites de modificaciones por fase |
| `local-first-phase05-02-ci.yml` | **Conservar** | Coordinación de sincronización y pruebas de separación con sistema original |
| `manual-ai-gallery-telemetry-ci.yml` | **Conservar** | IA manual únicamente, telemetría sin escaneo automático |
| `native-video-cache-recovery-ci.yml` | **Conservar / REPARAR** | La prueba antigua falla en main por buscar un handler eliminado o reestructurado; no modificar app para satisfacerla |
| `single-web-video-probe-ci.yml` | **Conservar** | Diagnóstico de reproducción web de un archivo específico y controles de no regresión |
| `unified-cloud-diagnostics-ci.yml` | **Conservar** | Diagnósticos privados, contadores, errores y aislamiento de API |
| `vivo-surface-ci.yml` | **Conservar** | Compilación Android de diagnóstico y recuperación específica de Media3/Vivo |

**Poda de referencias de ramas tras CI green:** simulación [#41531910882](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41531910882) **6/6 correcta** y eliminación real [#41532054906](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41532054906) **6/6 `DELETE_CONFIRMED`**. Cuatro ramas antiguas, todas `ahead_by=0`, sin workflow tras PR54 y dos ramas temporales con PR53/54 fusionados. Nombres y SHAs exactos:

1. `local-first-catalog-etag-fallback-06-10` · `191ff230339584110d0874a21f1a00f52c58f9e9`
2. `local-first-drive-idle-freshness-06-08` · `6d86ce1182491a90473aa6b5d489d0615ee81f25`
3. `local-first-etag-response-diagnostics-06-09` · `d8cdf01c7412d966f4e65e16a3fee39908f238ff`
4. `experimental-local-first-etag-save-06-07` · `4b0e90c2974e163ab5aad38659c5f8ef2fbfc358`
5. `cleanup/havana-cloud-centralize-legacy-regressions-20261102` · `51915bb890f823a68c40520ce3b85181cb629692`
6. `cleanup/havana-cloud-retire-four-duplicate-localfirst-workflows-20261102` · `a2ca9ea656983ea65223df369889453720e46709`

**Inventario final recontado:** **54 ramas en GitHub** (inicial 81, **27 eliminadas físicamente**), **20 workflows**, 16 PR abiertos conservados y con sus heads existentes. Composición de ramas: 1 `main` + **17 ancestros ligados a workflows históricos** + 8 respaldos/hitos antiguos no eliminados + 15 heads de PR abierto + 12 divergentes sin PR abierto + 1 mantenimiento temporal = 54. GitHub y Cloudflare verificados después de los cambios: `main` funcional base antes de agregar este documento `6757c3ceedb77bfa94610f3379535c77cb90441b`; Worker HAVANA CLOUD **406** `27594ccd-f5e4-4f03-9f69-72ea100a81c7` 100 %; build productivo original `b16d85e3f5e1392eadc1f5b4a80703f11c110eb0` sin nueva publicación funcional.

**Criterio para futuras etapas:** No existe argumento técnico para imponer un **único workflow para CI+compilación+publicación Android** indiscriminadamente: el CI principal **sí es único para PWA+Worker**; los dos workflows Android tienen firma, compilación y publicación distintas y deben mantenerse aislados hasta una revisión separada. Cada uno de los 17 workflows restantes requiere migrar sus *assertions* exclusivas a pruebas estables en el CI principal o demostrar caducidad; ensayar en rama, CI 2/2 green, luego eliminar su YAML/ref y verificar contador/Cloudflare. Ninguna eliminación adicional está autorizada únicamente por antigüedad.

**Cortes anteriores de 81/70/59/58 ramas y 25/24 workflows** que figuran más abajo son históricos, no el estado vigente.

---

## RESULTADO REAL 2026-11-02 · Workflow redundante 05.06 retirado, 58 ramas y 24 workflows

**Corte operativo:** se han retirado **23 referencias de ramas** respecto de las 81 iniciales: **58 ramas actualmente**, incluyendo `main`. También se retiró **un workflow redundante de main** (25 a **24 workflows**). No se cambió ningún archivo de aplicación (`src/`, `worker/`, `public/`, `android/`), fotos, vídeos, sesiones, caché ni APK.

**PR [#52](https://github.com/Abnernoa97/havana-nice-cloud/pull/52):** fusión *squash* a `main`, commit `44bbcd3476e12572c3272b7c2f9c54308f4301a1`. Único archivo eliminado: `.github/workflows/local-first-minimal-release-ci.yml` (**19 líneas menos**). Prueba del antiguo workflow `tests/local-first-minimal-release.test.mjs`, `npm run build` y `npx tsc --noEmit -p tsconfig.worker.json` **siguen presentes en** `.github/workflows/havana-cloud-main-ci.yml`; los archivos de pruebas continúan. CI [#41528132304](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41528132304) **completed/success** antes de fusionar, con TypeScript estricto PWA y Worker y build.

**Ramas retiradas tras PR #52:** `release-local-first-minimal-05-06` (SHA `df656be24f64aced74ae5c86eedb389ed33fc836`, `ahead_by=0` con respecto a `main`) y `cleanup/havana-cloud-retire-redundant-localfirst-05-06-ci-20261102` (SHA `afea36acccc28a8061bea4d581758d275174c6c5`, PR #52 integrado). Revisadas ausencia de referencias en los 16 PR abiertos y 17 releases y SHA fijo. Ensayo sin borrado [#41528509387](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41528509387) exitosa y eliminación real [#41528625758](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41528625758) exitosa con **2 `DELETE_CONFIRMED`**. Recuento API posterior: **58 ramas**, ninguna de las dos sigue presente.

**Análisis del resto:** se mantienen **21 workflows históricos referidos a ramas ancestrales**. Auditoría de los 25 archivos originales muestra que varios preservan pruebas únicas de cuota, Cloudflare, AI, Drive, caché y vídeo que **no ejecuta todavía** la CI principal; por eso NO se eliminan por lote. También se conservan los dos workflows Android de compilación y el único CI principal. Las referencias históricas siguen sometidas a su inventario; algunas ramas carecen de commits exclusivos, pero están nombradas en triggers de pruebas. No romperlas hasta consolidar la cobertura útil.

**Conteo actual por grupos:** 1 `main`, 21 ancestrales con triggers YAML, 8 ancestros históricos/respaldos conservados, 15 heads de 16 PR abiertos, 12 divergentes sin PR abierto y 1 rama temporal de mantenimiento = **58**. La rama temporal de mantenimiento sigue existiendo para controles y podas autorizadas posteriores; no fusionar sus workflows al producto oficial.

**Producción estable:** Cloudflare Worker HAVANA CLOUD **406** (`27594ccd-f5e4-4f03-9f69-72ea100a81c7`), 100 % del tráfico y build previo satisfactorio después del PR #52. La fusión fue solo YAML y no generó una nueva versión funcional.

Los inventarios antiguos de 81, 70 y 59 ramas que figuran más abajo representan cortes históricos, no el estado vigente.

---

## RESULTADO REAL 2026-11-02 · Segunda poda de 11 ramas históricas; quedan 59 ramas

**Estado actual validado por GitHub:** **59 ramas en total**, incluido `main`. Desde el inicio del proyecto de limpieza real se han borrado **22 ramas físicas** (11 de PR fusionados y 11 ancestrales), partiendo de 81 ramas. **No se han eliminado los 16 PR abiertos** ni alterado su base o sus cabezas.

**Auditoría de las 41 ramas ancestrales del corte anterior:** las 41 se compararon nuevamente con `main` mediante API `compare_commits`; **41/41 `ahead_by=0`** (sus commits se encuentran en la historia de `main`). De ellas, **22 siguen mencionadas como ramas de disparo en los 25 workflows presentes en `main`**; se reservaron hasta auditar/retirar la lógica obsoleta de esos workflows. **8 más** se reservaron por prudencia por su papel de backups/historia de versiones/puente anterior a otro proyecto: `HAVANA-CLOUD-1`, `havana-cloud-3`, `backup-main-before-local-first-release-20261012`, `backup-main-before-pr30-20261013`, `backup-main-before-pr31-20261013`, `backup-main-before-pr32-20261013`, `backup-main-before-pr33-20261013`, `havana-nice-v2-cloud-bridge-lab`. No se tocó el proyecto HAVANA NICE V2.

**11 refs históricas sin uso conservadas en main y retiradas con SHA lock:**

| Rama eliminada | SHA que se comprobó antes del borrado |
|---|---|
| `android-hevc-fallback-20261007` | `619c98b7bd6e040228c72c8a4fa16790e0376116` |
| `downloads-20261007` | `48173aad78c6877db86eaa09062a5dcec040ef03` |
| `drive-auto-sync-20261007` | `6ab2a88b3a16d5cedc46379878f55837ee7ac0e1` |
| `drive-full-sync-20261007` | `4cede14f8da1a2d8cf57c172fc730bc82866b5bf` |
| `drive-sync-fast-blocks-20261007` | `950855dffa3291c4d9f5effc73138905bf414aa4` |
| `drive-sync-list-fix-20261007` | `c5e1bd520b740f294a334d5d79ac81ef14dfbb8e` |
| `profile-trash-20261007` | `3ca0614e71e841cd9d4db5d054a505e728893b73` |
| `trash-gallery-parity-20261007` | `660087b1e5a62a322aad5784f6364fdf09a2730e` |
| `trash-viewer-speed-20261007` | `3f95ccd78d295ef4faa3897e40eaa4fbf1d24629` |
| `video-diagnostics-20261007` | `8ecbebdbd285584b45171c83069b0d605455ca69` |
| `viewer-oneui-polish-20261007` | `7bbe37ae4e3ab5ce7a627b7ad5517503b29e26c9` |

**Pruebas y ejecución:** [simulación #41526408297](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41526408297) `completed/success`, **11/11** validaciones de SHA, ancestry `ahead_by=0`, ramas no protegidas, no PR abierto dependiente y releases sin referencia a rama ni SHA. [Lote real #41526544174](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41526544174) `completed/success`, **11 entradas `DELETE_CONFIRMED`**; API posterior mostró 59 ramas y ninguna de las 11 referencias existentes. Token automático de GitHub Actions con `contents: write` y `pull-requests: read`; sin token personal.

**Ramas actuales por grupos:** `main` (1), **30 ramas ancestrales reservadas** (= 22 workflows + 8 referencias históricas), 15 ramas con cabezas de 16 PR abiertos, 12 divergentes sin PR abierto y 1 rama de mantenimiento temporal. **1+30+15+12+1 = 59**.

**Producción:** código `main` sin cambios funcionales durante la poda; Cloudflare Worker **406**, versión `27594ccd-f5e4-4f03-9f69-72ea100a81c7` 100 % y build de código aprobado. Sin modificaciones de PWA/APK, cuentas, fotos, videos, sesiones, caché, Worker o datos. El documento Markdown se actualiza sin despliegue productivo.

**Siguiente etapa:** estudiar 22 workflows aún vinculados a ramas históricas (sin eliminar workflows útiles), revisar ocho referencias históricas y finalmente auditar 12 divergentes sin PR. No eliminar por lote las 15 ramas de PR abiertos. La rama temporal de mantenimiento permanece por ahora y se retira al final de las podas; no fusionarla a producción.

Este es el **estado vigente**; los anteriores inventarios con 81 y 70 ramas se conservan únicamente como evidencia de auditoría histórica.

---

## RESULTADO REAL 2026-11-02 — 11 ramas fusionadas eliminadas, 70 ramas restantes

**Estado posterior comprobado:** **70 ramas en GitHub, contando `main`**. Se eliminaron **11 ramas reales** (grupo B del inventario anterior, PR #41 a #51). En cada caso se verificó PR fusionado, SHA exacto de rama, rama desprotegida, ausencia de PR abiertos dependientes y ausencia de releases con `target_commitish` igual a la rama. También se comprobaron previamente los 25 workflows actuales, sin referencias literales a estas 11 ramas.

- **Primer borrado piloto:** `cleanup/havana-cloud-retired-folder-header-css-20261102` (PR #51), SHA `8b650c253eb8aad81bf9e7d120924617bc5487a3`. Simulación [#41523495311](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41523495311) satisfactoria; eliminación [#41523612476](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41523612476) con `DELETE_CONFIRMED`.
- **Segundo lote, otras 10 ramas:** simulación [#41523943231](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41523943231) satisfactoria; eliminación [#41524049933](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41524049933) `completed/success`, diez confirmaciones `DELETE_CONFIRMED`.
- **Segunda verificación independiente:** inventario GitHub API = 70 ramas, **0 de las 11 refs eliminadas siguen presentes**; se mantienen los **16 PR abiertos**. `main` antes de documentar = `306a6c11c08b0e7ad945e8181989940435902305`, sin modificaciones ejecutables; HAVANA CLOUD Worker **406** = id `27594ccd-f5e4-4f03-9f69-72ea100a81c7`, 100 % del tráfico y build original aprobado.
- **Acceso restaurado con método AbnerOS:** GitHub Actions de mantenimiento utiliza exclusivamente `GITHUB_TOKEN` automático y permisos explícitos `contents: write`, `pull-requests: read`. Prueba de lectura [#41523223825](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41523223825) aprobada 4/4; **ningún token personal ni integración privada adicional creada**. El 403 anterior no se reproduce en la nueva configuración, aunque no se ha demostrado su causa histórica exacta.
- **Inventario posterior:** quedan **41 ramas ancestrales** (`ahead_by=0` verificadas anteriormente; la rama temporal de mantenimiento se convirtió en divergente al añadir los workflows), **15 ramas de 16 PR abiertos**, **12 divergentes con trabajo exclusivo y sin PR abierto**, y **1 rama temporal de mantenimiento** para futuras podas = **69 ramas adicionales + `main`**. Antes de cualquier otro lote revalidar esta clasificación frente al nuevo `main`.
- **Protección:** no fusionar estos workflows al `main`; no tocar APK, backend, Worker, PWA, fotografías, videos, sesiones ni caché. El siguiente lote de 41 ramas históricas requiere comprobaciones independientes de referencias externas y estrategia de recuperación; **no eliminar por cantidad solamente**.

El bloque **CORTE ACTUAL 2026-11-02 — AUDITORÍA COMPARATIVA DE 80 RAMAS** que sigue a continuación describe el **estado anterior a la poda** y se conserva como evidencia histórica; no representa el conteo actual.

---

## CORTE ACTUAL 2026-11-02 · AUDITORÍA COMPARATIVA DE 80 RAMAS

**Fecha y fuente:** GitHub REST + comparación `main...<rama>` verificada individualmente en las 80 ramas adicionales. Línea base `main` `60f985d05c15536cd834d549c111864b4476c4bc`, producción Cloudflare HAVANA CLOUD **406**, QA Samsung **5/5** aceptada. **Este corte es de solo lectura de refs; no se ha eliminado ni movido rama alguna.**

| Estado verificado | Nº | Interpretación / acción |
|---|---:|---|
| `main` productivo | 1 | **Protegido operacionalmente: no cambiar por depuración de ramas** |
| Ramas `ahead_by=0`, ancestros de main | **42** | Sus commits ya son alcanzables desde main. **Candidatas de primera prioridad**, pero comprobar tags, backups y referencias externas antes de borrar. |
| Ramas `ahead_by>0` asociadas a PR ya fusionados vía squash | **11** | Su SHA no está en la historia como commit idéntico, **pero la propuesta ya fue fusionada**. Confirmar los diffs y las referencias de cada PR antes de borrar. |
| Ramas `ahead_by>0` con un PR abierto | **15** | **Conservar**: constituyen los heads de **16 PR abiertos**, uno de ellos con el mismo head que otro. No fusionar ni eliminar por lote. |
| Ramas `ahead_by>0` sin PR abierto | **12** | **Cuarentena lógica, NO mover ni borrar**. Contienen commits propios, algunos pilotos o prototipos; auditoría individual pendiente. |
| **TOTAL referencias** | **81** | 1 main + 80 ramas adicionales. **0 ramas eliminadas en este corte**. |

### Grupo A — 42 ancestros sin commits exclusivos (prioridad para verificación final)

1. `HAVANA-CLOUD-1` — `ahead_by=0`, rama actualmente detrás de `main`
2. `android-hevc-fallback-20261007` — `ahead_by=0`, rama actualmente detrás de `main`
3. `backup-main-before-local-first-release-20261012` — `ahead_by=0`, rama actualmente detrás de `main`
4. `backup-main-before-pr30-20261013` — `ahead_by=0`, rama actualmente detrás de `main`
5. `backup-main-before-pr31-20261013` — `ahead_by=0`, rama actualmente detrás de `main`
6. `backup-main-before-pr32-20261013` — `ahead_by=0`, rama actualmente detrás de `main`
7. `backup-main-before-pr33-20261013` — `ahead_by=0`, rama actualmente detrás de `main`
8. `downloads-20261007` — `ahead_by=0`, rama actualmente detrás de `main`
9. `drive-auto-sync-20261007` — `ahead_by=0`, rama actualmente detrás de `main`
10. `drive-full-sync-20261007` — `ahead_by=0`, rama actualmente detrás de `main`
11. `drive-sync-fast-blocks-20261007` — `ahead_by=0`, rama actualmente detrás de `main`
12. `drive-sync-list-fix-20261007` — `ahead_by=0`, rama actualmente detrás de `main`
13. `experimental-ai-sql-read-isolation` — `ahead_by=0`, rama actualmente detrás de `main`
14. `experimental-cloudflare-usage-monitor` — `ahead_by=0`, rama actualmente detrás de `main`
15. `experimental-drive-sync-catalog-snapshot` — `ahead_by=0`, rama actualmente detrás de `main`
16. `experimental-idempotent-google-quota-refresh` — `ahead_by=0`, rama actualmente detrás de `main`
17. `experimental-local-first-etag-save-06-07` — `ahead_by=0`, rama actualmente detrás de `main`
18. `experimental-local-first-phase-01` — `ahead_by=0`, rama actualmente detrás de `main`
19. `experimental-local-first-phase-02` — `ahead_by=0`, rama actualmente detrás de `main`
20. `experimental-local-first-phase-03` — `ahead_by=0`, rama actualmente detrás de `main`
21. `experimental-local-first-phase-04` — `ahead_by=0`, rama actualmente detrás de `main`
22. `experimental-local-first-phase-05-01` — `ahead_by=0`, rama actualmente detrás de `main`
23. `experimental-local-first-phase-05-02` — `ahead_by=0`, rama actualmente detrás de `main`
24. `experimental-local-first-viewer-no-black-gap` — `ahead_by=0`, rama actualmente detrás de `main`
25. `experimental-manual-ai-gallery-telemetry` — `ahead_by=0`, rama actualmente detrás de `main`
26. `experimental-unified-cloud-diagnostics` — `ahead_by=0`, rama actualmente detrás de `main`
27. `experimental-video-cache-one-file-recovery` — `ahead_by=0`, rama actualmente detrás de `main`
28. `experimental-visual-index-quota-fix` — `ahead_by=0`, rama actualmente detrás de `main`
29. `experimental-vivo-media3-surface-recovery` — `ahead_by=0`, rama actualmente detrás de `main`
30. `experimental-vivo-specific-web-video-probe-20261012` — `ahead_by=0`, rama actualmente detrás de `main`
31. `havana-cloud-3` — `ahead_by=0`, rama actualmente detrás de `main`
32. `havana-nice-v2-cloud-bridge-lab` — `ahead_by=0`, rama actualmente detrás de `main`
33. `local-first-catalog-etag-fallback-06-10` — `ahead_by=0`, rama actualmente detrás de `main`
34. `local-first-drive-idle-freshness-06-08` — `ahead_by=0`, rama actualmente detrás de `main`
35. `local-first-etag-response-diagnostics-06-09` — `ahead_by=0`, rama actualmente detrás de `main`
36. `maintenance/prune-havana-cloud-merged-20261102` — `ahead_by=0`, rama actualmente detrás de `main`
37. `profile-trash-20261007` — `ahead_by=0`, rama actualmente detrás de `main`
38. `release-local-first-minimal-05-06` — `ahead_by=0`, rama actualmente detrás de `main`
39. `trash-gallery-parity-20261007` — `ahead_by=0`, rama actualmente detrás de `main`
40. `trash-viewer-speed-20261007` — `ahead_by=0`, rama actualmente detrás de `main`
41. `video-diagnostics-20261007` — `ahead_by=0`, rama actualmente detrás de `main`
42. `viewer-oneui-polish-20261007` — `ahead_by=0`, rama actualmente detrás de `main`

### Grupo B — 11 ramas de propuestas ya fusionadas mediante squash

1. `ci/havana-cloud-main-gate-20261102` — PR [#43](https://github.com/Abnernoa97/havana-nice-cloud/pull/43) fusionado; conserva historia original de la rama
2. `cleanup/havana-cloud-dead-profile-styles-20261102` — PR [#50](https://github.com/Abnernoa97/havana-nice-cloud/pull/50) fusionado; conserva historia original de la rama
3. `cleanup/havana-cloud-legacy-upload-home-css-20261102` — PR [#49](https://github.com/Abnernoa97/havana-nice-cloud/pull/49) fusionado; conserva historia original de la rama
4. `cleanup/havana-cloud-obsolete-home-upload-css-20261102` — PR [#46](https://github.com/Abnernoa97/havana-nice-cloud/pull/46) fusionado; conserva historia original de la rama
5. `cleanup/havana-cloud-obsolete-video-modal-css-20261102` — PR [#48](https://github.com/Abnernoa97/havana-nice-cloud/pull/48) fusionado; conserva historia original de la rama
6. `cleanup/havana-cloud-old-upload-review-css-20261102` — PR [#45](https://github.com/Abnernoa97/havana-nice-cloud/pull/45) fusionado; conserva historia original de la rama
7. `cleanup/havana-cloud-retired-folder-header-css-20261102` — PR [#51](https://github.com/Abnernoa97/havana-nice-cloud/pull/51) fusionado; conserva historia original de la rama
8. `cleanup/havana-cloud-retired-recent-files-css-20261102` — PR [#47](https://github.com/Abnernoa97/havana-nice-cloud/pull/47) fusionado; conserva historia original de la rama
9. `cleanup/havana-cloud-unused-profile-css-20261102` — PR [#44](https://github.com/Abnernoa97/havana-nice-cloud/pull/44) fusionado; conserva historia original de la rama
10. `release/havana-cloud-css-qa-20261102` — PR [#41](https://github.com/Abnernoa97/havana-nice-cloud/pull/41) fusionado; conserva historia original de la rama
11. `release/havana-cloud-types-qa-20261102` — PR [#42](https://github.com/Abnernoa97/havana-nice-cloud/pull/42) fusionado; conserva historia original de la rama

### Fase B1 — Lote de 11 ramas de PR fusionados: dependencias verificadas, borrado aún bloqueado

**Corte verificado 2026-11-02:** las 11 ramas se comprobaron contra metadatos individuales de PR, 16 PR actualmente abiertos, 17 releases y **25 archivos YAML de workflows** de `main`. Los 11 PR están **fusionados** y sus heads coinciden con las ramas indicadas. Para cada rama se verificó **0 referencias como head/base de PR abierto**, **0 referencias como target_commitish de release** y **0 menciones literales en workflows actuales**. Esto no garantiza ausencia de referencias externas fuera de GitHub (clones locales o enlaces de terceros); por eso la supresión sigue sujeta a control final. No contiene branches de experimentos Android/Local First con PR abierto.

| Rama que puede estudiarse para eliminación | PR integrado |
|---|---:|
| `release/havana-cloud-css-qa-20261102` | [#41](https://github.com/Abnernoa97/havana-nice-cloud/pull/41) |
| `release/havana-cloud-types-qa-20261102` | [#42](https://github.com/Abnernoa97/havana-nice-cloud/pull/42) |
| `ci/havana-cloud-main-gate-20261102` | [#43](https://github.com/Abnernoa97/havana-nice-cloud/pull/43) |
| `cleanup/havana-cloud-unused-profile-css-20261102` | [#44](https://github.com/Abnernoa97/havana-nice-cloud/pull/44) |
| `cleanup/havana-cloud-old-upload-review-css-20261102` | [#45](https://github.com/Abnernoa97/havana-nice-cloud/pull/45) |
| `cleanup/havana-cloud-obsolete-home-upload-css-20261102` | [#46](https://github.com/Abnernoa97/havana-nice-cloud/pull/46) |
| `cleanup/havana-cloud-retired-recent-files-css-20261102` | [#47](https://github.com/Abnernoa97/havana-nice-cloud/pull/47) |
| `cleanup/havana-cloud-obsolete-video-modal-css-20261102` | [#48](https://github.com/Abnernoa97/havana-nice-cloud/pull/48) |
| `cleanup/havana-cloud-legacy-upload-home-css-20261102` | [#49](https://github.com/Abnernoa97/havana-nice-cloud/pull/49) |
| `cleanup/havana-cloud-dead-profile-styles-20261102` | [#50](https://github.com/Abnernoa97/havana-nice-cloud/pull/50) |
| `cleanup/havana-cloud-retired-folder-header-css-20261102` | [#51](https://github.com/Abnernoa97/havana-nice-cloud/pull/51) |

**Bloqueo operativo comprobado:** la conexión GitHub disponible no ofrece acción `delete_ref` ni borrar rama. Intento anterior de [Actions #41495528549](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41495528549) solicitó `contents: write` pero terminó `HTTP 403 Resource not accessible by integration` **al primer `GET /repos/.../branches/main`**, antes de comprobar o eliminar refs. No es prueba de que una rama individual esté protegida; es fallo de acceso del token de ese workflow. No repetir un job de borrado sin corregir la credencial y aplicar lista de exclusión/confirmaciones.

**Siguiente operación autorizable fuera de este conector:** abrir los PR #41–#51 ya fusionados en GitHub y utilizar **Delete branch** desde cada PR (o realizarlo mediante un navegador autenticado en Work); verificar después la ausencia de las 11 refs y el nuevo conteo GitHub. Antes de cada borrado, comprobar de nuevo el PR fusionado, la rama HEAD y las referencias. **No usar `update_ref`: mover no es eliminar.** Para prevenir futuras ramas de PR fusionados, GitHub Settings → General → Pull Requests → `Automatically delete head branches` (requiere operación con privilegios de administrador). Esta preferencia no elimina por sí sola todo el inventario histórico.

**Estado a este corte:** **11 ramas revisadas para primera retirada; 0 ramas borradas**; `main` / Cloudflare Worker 406 y APK/caché/multimedia sin cambios funcionales.


### Grupo C — 15 ramas que sostienen 16 PR abiertos (NO eliminar)

1. `feature/android-native-gallery-engine-01-20261020` — PR #39
2. `fix-native-upload-recovery-20261016` — PR #36
3. `audio-google-drive-complete-20261016` — PR #35
4. `fix-folder-into-folder-android-drag-20261013` — PR #34
5. `experimental-local-first-staging-preparation` — PR #28
6. `experimental-local-first-integrated-validation` — PR #27, #26
7. `experimental-local-first-phase-06-06` — PR #25
8. `experimental-local-first-phase-06-05` — PR #24
9. `experimental-local-first-phase-06-04` — PR #23
10. `experimental-local-first-phase-06-03` — PR #22
11. `experimental-local-first-phase-06-02` — PR #21
12. `experimental-local-first-phase-06-01` — PR #20
13. `experimental-local-first-phase-05-03` — PR #19
14. `experimental-video-decoder-audit-one-file` — PR #17
15. `experimental-android-video-reconnect-20261012` — PR #14

### Grupo D — 12 divergentes sin PR abierto (NO eliminar sin revisión de código)

1. `ai-picker-indexing-performance` — tiene commits exclusivos; pendiente análisis de su utilidad
2. `android-duplicate-safe` — tiene commits exclusivos; pendiente análisis de su utilidad
3. `audit/plan-maestro-unico-20261029` — tiene commits exclusivos; pendiente análisis de su utilidad
4. `cloudflare-modern-runtime-20261007` — tiene commits exclusivos; pendiente análisis de su utilidad
5. `create-folder-oneui-20261007` — tiene commits exclusivos; pendiente análisis de su utilidad
6. `drive-master-folder-20261007` — tiene commits exclusivos; pendiente análisis de su utilidad
7. `experimental-web-compatible-video-01` — tiene commits exclusivos; pendiente análisis de su utilidad
8. `feature/hybrid-pwa-fluidity-01-20261020` — tiene commits exclusivos; pendiente análisis de su utilidad
9. `feature/native-gallery-01-isolated-20261020` — tiene commits exclusivos; pendiente análisis de su utilidad
10. `gen2-havana-cloud-home-plan-20261013` — tiene commits exclusivos; pendiente análisis de su utilidad
11. `havana-cloud-2` — tiene commits exclusivos; pendiente análisis de su utilidad
12. `semantic-visual-search-prototype` — tiene commits exclusivos; pendiente análisis de su utilidad

### Bloqueadores reales y protocolo de retirada

1. La conexión GitHub actual **no expone operación para borrar una referencia de rama**. `update_ref` solo mueve punteros y **NO equivale a eliminar**. No ejecutarlo para simular limpieza.
2. Hubo un intento anterior de eliminación mediante GitHub Actions ([run 41495528549](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41495528549)), rechazado **403 antes de borrar refs**. No repetir la solución fallida sin corregir permisos y examinar auditoría de seguridad.
3. Antes de eliminar del grupo A/B, verificar que no son referencias de release, workflow, deploy, respaldo o dependencia de PR base; preservar SHA y una recuperación verificable. Mantener los grupos C/D hasta decisión explícita de proyecto.
4. **No utilizar `git reset`, mover refs a main, fusionar código viejo ni borrar archivos en `main` para “reducir” la cifra.** Esos procedimientos no eliminan ramas y pueden poner en riesgo el producto.
5. Una limpieza real se considerará completada **solo** cuando GitHub confirme ausencia de las refs y se vuelva a contar el repositorio; la cantidad actual sigue siendo **81**.
6. Revisar Cloudflare tras cualquier cambio documental: los archivos Markdown del Plan Maestro están excluidos del build; no tocar fotos, videos, sesiones, caché, Worker, PWA ni APK.

**El inventario histórico de 2026-10-29 que sigue abajo se conserva como referencia temporal y NO reemplaza este corte.**

---

**NOTA DE VIGENCIA · 2026-11-02:** este inventario refleja el corte de 2026-10-29, NO una cantidad actual de ramas. Tres ramas de PR #41–#43 están fusionadas pero aún existen por `delete_branch_on_merge=false`. La ejecución GitHub Actions de eliminación automática 41495528549 fracasó con 403 ANTES de borrar refs; la rama temporal de mantenimiento fue restablecida al SHA de `main` para retirar el código privilegiado. Ninguna rama fue eliminada. Las 13 históricas del grupo 1 conservan `ahead_by=0` frente a `main` 398, pero no se retirarán a ciegas.

**Origen:** API de GitHub, comparación de cada rama contra `main` `9e22460751a4de7e3b85aca8096752e1372eb14d`, 2026-10-29. Este archivo es inventario de **corte**, no lectura en tiempo real. Actualizarlo tras toda limpieza y conservar la comparación original.

**Totales al inicio de la auditoría:** 68 ramas contando `main`; 26 divergentes, 40 antecesoras, 1 idéntica a `main`; 16 PR abiertos (draft); 24 workflows; 17 releases (15 drafts). **Después** se creó la rama temporal `audit/plan-maestro-unico-20261029` exclusivamente para estos documentos (total visible posterior: 69); no altera la clasificación inicial.

## Regla esencial de clasificación

- **ANTECESORA** = `ahead_by=0` frente a `main`; su historia es alcanzable desde `main`, **no está demostrada su eliminación segura**.
- **IDÉNTICA** = mismo HEAD que `main`; aun así comprobar referencias externas.
- **DIVERGENTE** = `ahead_by>0`: commits exclusivos que requieren comparar/decidir; no equivale a contenido útil garantizado.
- **Archivar seguro AHORA:** **0** refs sin comprobación adicional. **Candidatas prioritarias a verificación:** `40 + 1 = 41`. No borrar ni fusionar.
- **No crear otra rama de inventario por fase.** Mantener este plan único y actualizar sus checks.

## A. 40 ramas antecesoras: candidatas a verificar para archivar

| Nº | Rama | Estado / decisión |
|---:|---|---|
| 1 | `HAVANA-CLOUD-1` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 2 | `android-hevc-fallback-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 3 | `backup-main-before-local-first-release-20261012` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 4 | `backup-main-before-pr30-20261013` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 5 | `backup-main-before-pr31-20261013` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 6 | `backup-main-before-pr32-20261013` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 7 | `backup-main-before-pr33-20261013` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 8 | `downloads-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 9 | `drive-auto-sync-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 10 | `drive-full-sync-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 11 | `drive-sync-fast-blocks-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 12 | `drive-sync-list-fix-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 13 | `experimental-ai-sql-read-isolation` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 14 | `experimental-cloudflare-usage-monitor` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 15 | `experimental-drive-sync-catalog-snapshot` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 16 | `experimental-idempotent-google-quota-refresh` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 17 | `experimental-local-first-etag-save-06-07` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 18 | `experimental-local-first-phase-01` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 19 | `experimental-local-first-phase-02` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 20 | `experimental-local-first-phase-03` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 21 | `experimental-local-first-phase-04` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 22 | `experimental-local-first-phase-05-01` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 23 | `experimental-local-first-phase-05-02` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 24 | `experimental-local-first-viewer-no-black-gap` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 25 | `experimental-manual-ai-gallery-telemetry` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 26 | `experimental-unified-cloud-diagnostics` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 27 | `experimental-video-cache-one-file-recovery` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 28 | `experimental-visual-index-quota-fix` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 29 | `experimental-vivo-media3-surface-recovery` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 30 | `experimental-vivo-specific-web-video-probe-20261012` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 31 | `havana-cloud-3` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 32 | `local-first-catalog-etag-fallback-06-10` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 33 | `local-first-drive-idle-freshness-06-08` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 34 | `local-first-etag-response-diagnostics-06-09` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 35 | `profile-trash-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 36 | `release-local-first-minimal-05-06` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 37 | `trash-gallery-parity-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 38 | `trash-viewer-speed-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 39 | `video-diagnostics-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 40 | `viewer-oneui-polish-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |

## B. Rama idéntica

| Rama | Estado |
|---|---|
| `havana-nice-v2-cloud-bridge-lab` | `IDÉNTICA A MAIN` en corte 2026-10-29 · **no eliminar todavía**, verificar conexión y dependencias con HAVANA NICE APP V2. |

## C. 26 ramas divergentes: necesitan decisión individual

| Nº | Rama | Decisión pendiente |
|---:|---|---|
| 1 | `ai-picker-indexing-performance` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 2 | `android-duplicate-safe` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 3 | `audio-google-drive-complete-20261016` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 4 | `cloudflare-modern-runtime-20261007` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 5 | `create-folder-oneui-20261007` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 6 | `drive-master-folder-20261007` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 7 | `experimental-android-video-reconnect-20261012` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 8 | `experimental-local-first-integrated-validation` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 9 | `experimental-local-first-phase-05-03` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 10 | `experimental-local-first-phase-06-01` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 11 | `experimental-local-first-phase-06-02` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 12 | `experimental-local-first-phase-06-03` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 13 | `experimental-local-first-phase-06-04` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 14 | `experimental-local-first-phase-06-05` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 15 | `experimental-local-first-phase-06-06` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 16 | `experimental-local-first-staging-preparation` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 17 | `experimental-video-decoder-audit-one-file` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 18 | `experimental-web-compatible-video-01` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 19 | `feature/android-native-gallery-engine-01-20261020` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 20 | `feature/hybrid-pwa-fluidity-01-20261020` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 21 | `feature/native-gallery-01-isolated-20261020` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 22 | `fix-folder-into-folder-android-drag-20261013` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 23 | `fix-native-upload-recovery-20261016` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 24 | `gen2-havana-cloud-home-plan-20261013` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 25 | `havana-cloud-2` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 26 | `semantic-visual-search-prototype` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |

### Divergencias clave que NO se deben fusionar automáticamente

- `feature/android-native-gallery-engine-01-20261020`: **237 commits adelantada, 2 detrás de main, 62 archivos de diff** al corte; además modifica `android/app/build.gradle` y varios archivos compartidos. Revisar historial y scope del piloto antes de integrar.
- `experimental-local-first-integrated-validation`: **28 adelantada / 38 detrás**; cadena Local First con 05.3 y 06.1–06.6 y staging.
- `experimental-local-first-staging-preparation`: **43 adelantada / 38 detrás**.
- `semantic-visual-search-prototype`: **50 adelantada / 205 detrás**; no fusionar índice/IA viejo por accidente.
- `havana-cloud-2`: **1 adelantada / 255 detrás**; branch con baseline histórica, no una nueva producción.
- `audio-google-drive-complete-20261016`: **3 adelantada / 2 detrás**; cambios en Worker/Android/React; revisar límites de acceso.
- `fix-native-upload-recovery-20261016`: **1 adelantada / 2 detrás**; cruza cola Android y UI.
- Los contadores ahead/behind cambian con nuevos commits: reconsultar antes de cualquier operación.

## D. 16 PR drafts abiertos (no cerrar en masa)

| PR | Función | HEAD → BASE | Acción obligatoria antes de cierre |
|---:|---|---|---|
| [#39](https://github.com/Abnernoa97/havana-nice-cloud/pull/39) | Android nativo galería/visor y Media3 | `feature/android-native-gallery-engine-01-20261020` → `main` | [ ] proteger; aún no fusionar |
| [#36](https://github.com/Abnernoa97/havana-nice-cloud/pull/36) | Recuperación subidas Android | `fix-native-upload-recovery-20261016` → `main` | [ ] auditar colas y URI |
| [#35](https://github.com/Abnernoa97/havana-nice-cloud/pull/35) | Audio Google Drive | `audio-google-drive-complete-20261016` → `main` | [ ] validar integración y permisos |
| [#34](https://github.com/Abnernoa97/havana-nice-cloud/pull/34) | Arrastre álbumes Android | `fix-folder-into-folder-android-drag-20261013` → `main` | [ ] benchmark y visual parity |
| [#28](https://github.com/Abnernoa97/havana-nice-cloud/pull/28) | Staging de Local First | `experimental-local-first-staging-preparation` → `experimental-local-first-integrated-validation` | [ ] validar dependencias en cadena |
| [#27](https://github.com/Abnernoa97/havana-nice-cloud/pull/27) | Local First integración vs main | `experimental-local-first-integrated-validation` → `main` | [ ] revisar diff y arquitectura |
| [#26](https://github.com/Abnernoa97/havana-nice-cloud/pull/26) | Integración Local First 05.3–06.6 | `experimental-local-first-integrated-validation` → `experimental-local-first-phase-06-06` | [ ] revisar PR encadenados |
| [#25](https://github.com/Abnernoa97/havana-nice-cloud/pull/25) | Local First 06.6 invalidaciones | `experimental-local-first-phase-06-06` → `experimental-local-first-phase-06-05` | [ ] revisar compatibilidad |
| [#24](https://github.com/Abnernoa97/havana-nice-cloud/pull/24) | Local First 06.5 inventario invalidaciones | `experimental-local-first-phase-06-05` → `experimental-local-first-phase-06-04` | [ ] revisar compatibilidad |
| [#23](https://github.com/Abnernoa97/havana-nice-cloud/pull/23) | Local First 06.4 catálogos obsoletos | `experimental-local-first-phase-06-04` → `experimental-local-first-phase-06-03` | [ ] revisar compatibilidad |
| [#22](https://github.com/Abnernoa97/havana-nice-cloud/pull/22) | Local First 06.3 consultas simultáneas | `experimental-local-first-phase-06-03` → `experimental-local-first-phase-06-02` | [ ] revisar consultas SQL |
| [#21](https://github.com/Abnernoa97/havana-nice-cloud/pull/21) | Local First 06.2 bootstrap | `experimental-local-first-phase-06-02` → `experimental-local-first-phase-06-01` | [ ] medir latencia y coste |
| [#20](https://github.com/Abnernoa97/havana-nice-cloud/pull/20) | Local First 06.1 foreground | `experimental-local-first-phase-06-01` → `experimental-local-first-phase-05-03` | [ ] revisar timers |
| [#19](https://github.com/Abnernoa97/havana-nice-cloud/pull/19) | Local First 05.3 sync parcial | `experimental-local-first-phase-05-03` → `main` | [ ] verificar catálogo |
| [#17](https://github.com/Abnernoa97/havana-nice-cloud/pull/17) | Auditoría HEVC | `experimental-video-decoder-audit-one-file` → `main` | [ ] conservar pruebas útiles |
| [#14](https://github.com/Abnernoa97/havana-nice-cloud/pull/14) | Video reconexión/HEVC | `experimental-android-video-reconnect-20261012` → `main` | [ ] evaluar dispositivo real |

**Advertencia:** Los PR #19–#28 poseen BASES ENCADENADAS, no todos apuntan a `main`; cerrar uno puede alterar decisiones de otros, aunque Git no borre los commits.

## E. 24 workflows heredados en `main` (todos requieren matriz de triggers)

| Nº | Archivo | Clasificación inicial |
|---:|---|---|
| 1 | `.github/workflows/account-quota-etag-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 2 | `.github/workflows/ai-sql-isolation-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 3 | `.github/workflows/android-apk.yml` | `PUBLICA APK` · revisar permisos write / push a main |
| 4 | `.github/workflows/android-diagnostic-apk.yml` | `PUBLICA DIAGNÓSTICO` · versión referida antigua |
| 5 | `.github/workflows/cloudflare-monitor-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 6 | `.github/workflows/cloudflare-quota-guard-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 7 | `.github/workflows/drive-run-cache-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 8 | `.github/workflows/local-first-catalog-etag-fallback-06-10-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 9 | `.github/workflows/local-first-drive-idle-06-08-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 10 | `.github/workflows/local-first-etag-response-06-09-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 11 | `.github/workflows/local-first-minimal-release-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 12 | `.github/workflows/local-first-native-upload-baseline-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 13 | `.github/workflows/local-first-phase01-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 14 | `.github/workflows/local-first-phase02-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 15 | `.github/workflows/local-first-phase03-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 16 | `.github/workflows/local-first-phase04-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 17 | `.github/workflows/local-first-phase04-no-black-gap-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 18 | `.github/workflows/local-first-phase05-01-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 19 | `.github/workflows/local-first-phase05-02-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 20 | `.github/workflows/manual-ai-gallery-telemetry-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 21 | `.github/workflows/native-video-cache-recovery-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 22 | `.github/workflows/single-web-video-probe-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 23 | `.github/workflows/unified-cloud-diagnostics-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 24 | `.github/workflows/vivo-surface-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |

### Hallazgos puntuales, reproducibles

1. `android-apk.yml` escucha cambios `main/android/**` y publica `HAVANA-NICE-CLOUD-latest.apk` en release `android-latest`; utiliza `contents:write`. No iniciar por accidente.
2. `android-diagnostic-apk.yml` modifica el `applicationId` in situ durante CI y copia nombre `HAVANA-NICE-CLOUD-Media3-v1.1.10-debug.apk`; el script de compilación genera `...v1.1.15-debug.apk`. Contradicción real.
3. Las fases Local First en `main` apuntan a nombres de ramas históricas. La presencia del workflow no significa ejecución continua.
4. **No hay validación general de frontend ligada a todo push en `main` demostrada por estos 24 archivos.** Corroborar las reglas de protección y checks externos antes de afirmar cobertura nula.
5. `README.md` afirma que no existen GitHub Actions; quedó desactualizado.
6. **No eliminar workflows de inmediato:** primero redirigir/priorizar pruebas vigentes y confirmar que no se pierdan regresiones.

## F. Releases, tags y firmas

- **17** releases en el corte, **15 drafts**; múltiples son pruebas Android/diagnóstico. No son 17 APK instaladas.
- [ ] Mapear `tag`, `targetCommitish`, draft/prerelease, assets, `applicationId`, `versionCode`, certificado, fuente de clave y SHA256 de cada APK.
- [ ] Verificar cuál corresponde al APK oficial instalada y cuáles a NATIVO LAB/diagnóstico.
- [ ] Identificar firma conflictiva del piloto y resolver **sin desinstalar** antes de autorizar nueva actualización.
- [ ] Verificar que ningún enlace utilizado dependa de un draft/asset que se pretenda retirar.
- [ ] Establecer retención y limpieza de artefactos para evitar cuota, sin perder trazabilidad ni claves.

## G. Decisión de limpieza: ficha obligatoria por rama/PR/workflow

| Campo | Qué debe constar |
|---|---|
| Identificador | Nombre de rama / PR / workflow / release |
| Clase | Activo / histórico / candidato / incierto / prohibido |
| Consumidores | Importación, workflow, PR-base, tag, APK, herramienta externa |
| Comparación | ahead/behind, diff, test, equivalente en main |
| Riesgo | Datos, caché, autenticación, versión, firma, UI, despliegue |
| Punto de retorno | Commit/tag/artefacto y procedimiento probado |
| Decisión | conservar / integrar selectivamente / archivar / eliminar |
| Autorización | Referencia a aprobación concreta |
| Evidencia | SHA, resultados CI, prueba de dispositivo si aplica |
| Estado final | verificado y actualizado en tablero + bitácora |

**Nada de la lista anterior ha sido borrado, fusionado, cerrado o publicado por esta auditoría.**

## H. Verificación de dependencias CI — ola A, 2026-10-29

**Resultado comprobado leyendo los 24 archivos YAML de `main`:** 22 workflows tienen un disparador `push` sobre **una rama histórica cada uno**, y también `workflow_dispatch`; los únicos dos con `push` a `main` son `android-apk.yml` y `android-diagnostic-apk.yml` (ambos con permisos `contents:write` y publicación de releases). **No existe en estos YAML un flujo central de validación React/Worker automático por cada push/PR a `main`.** Cloudflare Builds sí compila `main` y publica Worker, pero no sustituye una suite pre-merge.

### Las 22 ramas históricas con un workflow que las menciona

1. `experimental-idempotent-google-quota-refresh`
2. `experimental-ai-sql-read-isolation`
3. `experimental-cloudflare-usage-monitor`
4. `experimental-visual-index-quota-fix`
5. `experimental-drive-sync-catalog-snapshot`
6. `local-first-catalog-etag-fallback-06-10`
7. `local-first-drive-idle-freshness-06-08`
8. `local-first-etag-response-diagnostics-06-09`
9. `release-local-first-minimal-05-06`
10. `experimental-local-first-etag-save-06-07`
11. `experimental-local-first-phase-01`
12. `experimental-local-first-phase-02`
13. `experimental-local-first-phase-03`
14. `experimental-local-first-phase-04`
15. `experimental-local-first-viewer-no-black-gap`
16. `experimental-local-first-phase-05-01`
17. `experimental-local-first-phase-05-02`
18. `experimental-manual-ai-gallery-telemetry`
19. `experimental-video-cache-one-file-recovery`
20. `experimental-vivo-specific-web-video-probe-20261012`
21. `experimental-unified-cloud-diagnostics`
22. `experimental-vivo-media3-surface-recovery`

**Clasificación correcta de las 41 candidatas históricas:**

- **22/40** antecesoras **referenciadas por workflow** de `main`: NO archivarlas antes de consolidar, reorientar y comprobar que las pruebas equivalentes pasan en CI.
- **18/40** antecesoras sin disparador específico en estos 24 YAML: siguen siendo candidatas **NO aprobadas**, comprobar tags, backups, PR cerrados, enlaces y referencias externas.
- **1** rama idéntica `havana-nice-v2-cloud-bridge-lab`: no se detectó workflow específico, pero su vínculo conceptual con V2 exige comprobación adicional.

**Prueba de seguridad:** quitar un branch con workflow de `push` inhabilita ese trigger aunque las pruebas del archivo YAML sigan presentes en GitHub. Reordenar CI **antes** de archivar refs.

### Estado de releases y referencias externas

La consulta de los **17 releases** halló **15 borradores** y **2 prereleases publicados** (`android-latest`, `android-diagnostic`). Un draft `nativepilot-pr39-20261021-private-test` apunta por nombre a la rama del piloto, **por tanto no archivar ese branch**. Los demás drafts suelen apuntar a commit SHA específico y no a una rama histórica por nombre; esto **no demuestra** que sus commits sean prescindibles. La API de tags no se obtuvo en esta conexión, así que no hay verificación exhaustiva de referencias por tags.

**Importante:** ningún branch ni workflow fue retirado. La clasificación de este apartado reduce incertidumbre pero no autoriza borrado.


## I. PRIMERA LOTE DE LIMPIEZA — 18 ramas antecesoras sin referencias directas conocidas (2026-10-29)

**Resultado verificable:** se compararon nuevamente estas 18 referencias contra `main` actual y todas devolvieron `ahead_by=0`. Se consultaron los **40 PR del historial disponible** (`state=all`, hasta 100), los **24 workflows rastreados en main** y los **17 releases registrados**. Ninguno tiene `head/base` abierto o cerrado, disparador de CI ni `target_commitish` directo **por nombre de estas 18 ramas**.

**NO significa que se hayan eliminado:** faltan comprobación de tags, scripts externos, marcadores en dispositivos, backups usados como puntos de recuperación y autorización de la eliminación del grupo enumerado. Tampoco se dispone en esta integración de GitHub de una acción para borrar referencias de rama: no falsificar ejecución.

### Grupo 1 — 13 ramas funcionales históricas a retirar tras comprobaciones pendientes

| Rama exacta | Commits únicos vs `main` | Commits detrás de `main` | PR/YAML/release nominal | Estado |
|---|---:|---:|---|---|
| `HAVANA-CLOUD-1` | **0** | 337 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `android-hevc-fallback-20261007` | **0** | 414 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `downloads-20261007` | **0** | 510 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `drive-auto-sync-20261007` | **0** | 461 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `drive-full-sync-20261007` | **0** | 467 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `drive-sync-fast-blocks-20261007` | **0** | 456 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `drive-sync-list-fix-20261007` | **0** | 452 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `havana-cloud-3` | **0** | 217 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `profile-trash-20261007` | **0** | 481 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `trash-gallery-parity-20261007` | **0** | 474 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `trash-viewer-speed-20261007` | **0** | 477 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `video-diagnostics-20261007` | **0** | 500 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `viewer-oneui-polish-20261007` | **0** | 420 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |

### Grupo 2 — 5 ramas de copia histórica: conservar hasta confirmar que NO son necesarias para reversión

| Rama exacta | Commits únicos vs `main` | Commits detrás de `main` | Estado |
|---|---:|---:|---|
| `backup-main-before-local-first-release-20261012` | **0** | 38 | [ ] anotar SHA de punto de recuperación; [ ] comprobar tags/backup; [ ] autorización; [ ] ELIMINADA |
| `backup-main-before-pr30-20261013` | **0** | 33 | [ ] anotar SHA de punto de recuperación; [ ] comprobar tags/backup; [ ] autorización; [ ] ELIMINADA |
| `backup-main-before-pr31-20261013` | **0** | 23 | [ ] anotar SHA de punto de recuperación; [ ] comprobar tags/backup; [ ] autorización; [ ] ELIMINADA |
| `backup-main-before-pr32-20261013` | **0** | 15 | [ ] anotar SHA de punto de recuperación; [ ] comprobar tags/backup; [ ] autorización; [ ] ELIMINADA |
| `backup-main-before-pr33-20261013` | **0** | 9 | [ ] anotar SHA de punto de recuperación; [ ] comprobar tags/backup; [ ] autorización; [ ] ELIMINADA |

**Regla de simplificación:** no crear otra rama o versión para conservar estos mismos commits; ya son ancestros de `main`. Una etiqueta temporal de recuperación puede mantenerse por seguridad si se demuestra necesaria, sin transformarse en segundo `main`. Eliminar refs después de cerrar dependencias, no solo ocultarlas.

**Acciones completadas:** lectura GitHub, comparación de ancestros, mapa de consumidores PR/YAML/release y lista de 18; **0 borrados.** Próxima acción: resolver la última comprobación de tags/referencias y ejecutar retiro del primer lote autorizado con herramienta de eliminación efectiva, no `update_ref` que solo movería el nombre de rama.


## Corte de verificación — 2026-11-01: objetivo de tronco único

**Objetivo del propietario:** un solo tronco oficial (`main`) al terminar; las ramas de ensayo deben ser temporales y no convertirse en apps paralelas. Esto **no** autoriza a borrar ahora las ramas históricas/divergentes ni a desplegar cambios.

### Datos GitHub verificados en este corte

- Rama por defecto: `main`. Referencia oficial observada: `9e22460751a4de7e3b85aca8096752e1372eb14d`.
- **69 ramas totales = 1 `main` + 68 ramas adicionales.** Incluye `audit/plan-maestro-unico-20261029`; esta NO es otra producción.
- Rama de auditoría, al inspeccionarla: **38 commits delante / 0 detrás** de `main`, PR #40 **abierto en Draft**, sin fusionar.
- Comparación GitHub del PR: **8 archivos** difieren de `main`: **7 archivos de documentación** de este plan y `src/style.css`. La depuración One UI **NO está en `main`**, solo en esa rama.
- GitHub Actions: la consulta de ejecuciones asociadas a la rama de auditoría muestra **0 ejecuciones**. NO afirmar compilación/QA de esa rama como completadas.
- Cloudflare Workers Builds del Worker productivo `havana-nice-cloud`: **auto_build_enabled=true**, previews deshabilitadas, trigger de despliegue **solo rama `main`, paths `*`**, con `npm run build` y `npx wrangler deploy`. Cualquier merge hacia `main` puede provocar publicación automática, incluso si solo se modifica Markdown.

### Qué significa «una sola línea» para la entrega

1. `main` debe representar la **única versión oficial**; no confundir rama de ensayo con copia oficial operativa.
2. Antes de integrar el refactor CSS, habilitar/validar protección del despliegue, comprobaciones obligatorias, build reproducible, comparativa visual real, reversión y aprobación independiente de publicación. **NO MERGE** mientras falte algo.
3. Revisar por nombre la dependencia de cada una de las 68 ramas adicionales con PR, workflows, tags, releases y sistemas externos. Marcar las antecesoras como candidatas, **no** como descartables confirmadas.
4. Solo después de pruebas y autorización específica, integrar lo útil y eliminar/archivar únicamente referencias enumeradas y comprobadas, hasta quedar con el tronco deseado; sin `force-push`, cambios de firmas APK ni borrado de datos/cache.
5. El PR #40 y esta rama son **temporales**: no deben permanecer indefinidamente después del cierre seguro, pero tampoco se borrarán antes de tener respaldo y validación.

**Cierre del corte:** existe un solo `main` oficial, pero **el repositorio aún NO es de una sola rama** ni la limpieza CSS está integrada. La estrategia de tronco único es un objetivo pendiente, protegido frente a publicación accidental.
