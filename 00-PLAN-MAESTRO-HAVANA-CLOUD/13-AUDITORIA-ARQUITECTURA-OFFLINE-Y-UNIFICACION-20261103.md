# HAVANA CLOUD · Auditoría de arquitectura offline/caché y unificación · 2026-11-03

## Alcance verificado y decisiones
Repositorio `Abnernoa97/havana-nice-cloud`; base auditada de `main`: `195190aa756b4d720f333ca0bdca7af8f9f4bcf2`. Se inspeccionaron `src/offline.ts`, `src/local-first-cache.ts`, `src/local-first-thumbnails.ts`, `src/offline-sync-guard.ts`, `src/offline-sync-coordination.ts`, `public/sw.js`, su integración en `src/main.tsx` y pruebas de fases 02–05 y de regresión reciente. No mezclar HAVANA NICE V2 ni Android nativo. Cloudflare Worker 437 es la última publicación verificada previa a esta auditoría; la APK oficial 1.1.13 permanece intacta.

**Objetivo:** una sola *autoridad lógica* por responsabilidad y almacenamiento actual; no necesariamente un solo archivo. Tampoco usar la reducción de líneas como sustituto de corrección, velocidad, seguridad y comportamiento probado.

## Mapa real del sistema
1. `src/main.tsx`: recibe el catálogo autenticado, actualiza estado visual, guarda snapshot offline, agenda sincronización y permite logout/limpieza explícita. Es el coordinador de UI; no debe decidir por sí mismo qué bytes borrar.
2. `src/offline.ts`: **motor único de escritura y sincronización**. IndexedDB `hn-cloud-private-offline-v1` almacena catálogo, configuración y recibos; Cache Storage `hn-cloud-private-photos-v1` almacena miniaturas y previews, no originales ni videos.
3. `src/local-first-cache.ts`: **lector validado** de esos mismos recibos/bytes que exige opt-in, catálogo guardado, cuenta y versión, sin nueva base. Mantiene adaptador de lectura IDB que evita crear una DB al consultar; no debe duplicar el cálculo de identidad.
4. `src/local-first-thumbnails.ts`: adaptación de respuesta validada a `blob:` para la galería, caché de manifiesto durante 12 s y liberación de URLs en UI. No es otro motor de almacenamiento.
5. `public/sw.js`: otro contexto de ejecución, controla shell/navegación y fallback de imágenes con red fallida. **No debe mezclarse como si fuera una función TypeScript de la página**. Utiliza la misma Cache Storage, pero su lectura por URL no verifica el recibo ni la pertenencia de cuenta del lector local.
6. `src/offline-sync-guard.ts` y `src/offline-sync-coordination.ts`: decisiones puras para evitar descargas automáticas redundantes y para esperar inactividad; son controles de planificación, no motores de fotos.

## Duplicaciones reales detectadas
- **D1 · Identidad repetida:** fórmula para versión, ID `thumbnail:key/preview:key` y URL versionada escrita por separado en `src/offline.ts` y `src/local-first-cache.ts`. Si una cambia y otra no, una copia válida se hace ilegible. **Primera unificación en esta misma etapa:** lector reutiliza funciones exportadas del motor y mantiene nombres públicos compatibles, sin volver a implementarlas.
- **D2 · Parámetros repetidos:** nombre de IndexedDB, nombre de caché y límite de imagen 15 MiB repetidos como literales entre escritor, lector y visor. **Primera unificación:** lector/visor usan valores canónicos del motor. El SW clásico mantiene constantes de runtime separadas hasta diseñar su distribución; no se introduce bundler nuevo a ciegas.
- **D3 · Lectura de IndexedDB fragmentada:** el escritor dispone de `openDb/getRecord`; el lector de `fromExistingOfflineDb`, que evita crear accidentalmente la base. **Parecidas, pero no intercambiables sin un contrato `createIfMissing` explícito**. Conservar ambas de momento evita cambiar seguridad en la primera fase.
- **D4 · Reglas añadidas por casos:** `shouldHoldOfflineCopiesForEmptyCatalog`, `shouldPruneOfflineReceipt` y el `completed/errors` del sincronizador expresan partes de la política de limpieza. No son tres motores ni idénticas, pero necesitan un contrato único de reconciliación y una prueba de principio a fin.
- **D5 · Validación de presencia:** `offlineProgress`, `runOfflinePhotoSync`, `readVerifiedLocalPhoto` y `offlinePhotoMatch` revisan caché de formas diferentes. La comprobación estadística, la lectura autorizada y el fallback de red pueden tener motivos distintos; deben compartir identidad/versión, no reemplazarse indiscriminadamente.

## Riesgos de arquitectura que NO se resuelven simplemente quitando líneas
- **R1 · Catálogo visual:** `loadPrivateData` guarda en IndexedDB un snapshot `/api/bootstrap` de forma inmediata y actualiza `mediaItems`. Un catálogo incompleto pero HTTP 200 puede sustituir el índice de navegación del dispositivo aun si `pruneOfflineFiles` ya conserva los bytes. Solución planeada: **validación/reconciliación de catálogo autenticado** con estado previo y mutaciones confirmadas, antes de promocionar snapshot e índice visible. Evitar revivir archivos borrados intencionalmente.
- **R2 · Borrado remoto:** la ausencia de un ID no prueba eliminación; su conservación evita pérdida de bytes pero puede mantener ocupación local de archivos verdaderamente eliminados. Solución planeada: purga acotada a confirmación remota/mutación verificada y cuenta/versión, con opción de liberar copias manualmente. Sin heurísticas basadas en número o porcentaje de fotos.
- **R3 · Dos almacenes no transaccionales entre sí:** un `cache.put` y un recibo IndexedDB no pueden confirmar en la misma transacción; una sustitución requiere secuencia y recuperación. Mantener rollback como **parte del único protocolo de escritura**, no otro motor que vigile al primero. Probar cancelación antes/durante/después de la escritura y errores de cuota/IDB.
- **R4 · Service Worker distinto del lector validado:** bajo error de red, `offlinePhotoMatch` solo busca URL. Falta verificar política de opt-in, recibo/versión y vínculo de cuenta en el fallback. Esto merece un diseño de control de acceso que funcione también sin red y no replique incorrectamente el de React.
- **R5 · Retención física:** Cache Storage e IndexedDB pueden ser expulsados por Android/iOS si no se concede persistencia. No prometer que ninguna implementación impide la política del sistema operativo.

## Plan técnico de unificación, por fases cerrables
- [x] **Fase A — inventario, diagnóstico y contrato de identidad único:** localizar fuentes de verdad, retirar cálculos de versión/ID/URL duplicados y valores de caché duplicados en el contexto TypeScript. Verificar CI.
- [ ] **Fase B — política central de vida útil de una copia (en curso: reglas de reconciliación unificadas, pendiente integrar eliminación remota confirmada):** decidir claramente `conservar`, `actualizar`, `invalidar confirmado`, `pendiente de verificación` en base a prueba de catálogo completo y mutación confirmada. Sustituir los guards fragmentarios por decisiones de esa misma política; no crear capa adicional permanente.
- [ ] **Fase C — catálogo recuperable (contrato de admisión implementado; pendiente de QA y evaluación del snapshot histórico):** proteger snapshot, lista visible e índice de fotos ante respuestas temporales incompletas, sin mezclar permisos ni recuperar una eliminación legítima.
- [ ] **Fase D — protocolo único de commit físico:** auditar descarga, tamaño/imagen, Cache Storage, recibo IDB, cancelación, rollback, contadores/bytes y cuota como una sola operación idempotente.
- [ ] **Fase E — Service Worker y visores:** auditar coincidencia URL+recibo+cuenta, seguridad de falla 401/403/404, shell con hash, cache invalidation sin borrar privados; mantener SW separado por runtime.
- [ ] **Fase F — aceptación:** pruebas integrales y de regresión con catálogos íntegros/vacíos/parciales, varias cuentas, 304/401, offline/online, interrupción, cuota, borrado confirmado y reconexión; compilación y QA visual, y después QA físico Samsung/iPhone y persistencia 2–3 días. Solo entonces publicación controlada.

## Primera fase completada y comprobación real

- Refactor de fuente en `main`: [commit `cf3edf0`](https://github.com/Abnernoa97/havana-nice-cloud/commit/cf3edf0dee1843fe00a39558a4a2b5d43d66d2a7). Archivos: `src/offline.ts` (exporta valores/identificadores canónicos), `src/local-first-cache.ts` (elimina las fórmulas duplicadas y reutiliza los originales), `src/local-first-thumbnails.ts` (límite canónico), pruebas y esta auditoría.
- [GitHub Actions `41710976028`](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41710976028): **2/2 jobs success**, incluidas pruebas extendidas de offline/cache, TypeScript PWA/Worker, compilación y QA sintético. No se ha hecho QA físico de esta refactorización.
- Verificación de Cloudflare: última versión pública **Worker 437, 100 % del tráfico**; este commit NO se ha desplegado. APK oficial 1.1.13 no afectada.
- Resultado medido: `src/offline.ts` conserva **450 líneas**; `src/local-first-cache.ts` **226 → 220**; `src/local-first-thumbnails.ts` **97 → 98**. El valor del cambio es retirar seis fuentes de duplicación (tres cálculos de identidad y tres valores de configuración), no una reducción significativa de líneas.

## Fase B · una política de reconciliación, no dos guards

**Se sustituyeron, no se conservaron como capas:** `shouldHoldOfflineCopiesForEmptyCatalog` y `shouldPruneOfflineReceipt` desaparecieron del motor. En su lugar, `planOfflineReconciliation(items, receipts)` calcula una vez las correspondencias con las versiones esperadas, devuelve `hold` cuando hay recibos pero ninguna fotografía y selecciona únicamente `superseded` para versiones positivamente identificadas como cambiadas. El sincronizador consulta `hold`; `pruneOfflineFiles`, tras sincronización totalmente exitosa, consume `superseded`. No hay borrado cuando el archivo está ausente de un catálogo posiblemente parcial. Los recorridos siguen siendo O(fotos + recibos); sin nuevas bases, cachés ni intervalos.

**Protección no sustituida por reglas ad hoc:** el commit físico `storeOfflineCacheCopyWithRollback` sigue siendo parte de la escritura porque Cache Storage e IndexedDB no comparten transacción. La confirmación de borrados remotos todavía no está integrada: las copias ausentes se conservan y la liberación explícita mantiene su mecanismo original. El Service Worker y la validación del catálogo visible se tratarán en las fases C/E; su seguridad no queda demostrada por este refactor.

**Pruebas que se sustituyen con la política:** seis escenarios en el archivo sintético existente, cubriendo catálogo vacío/no vacío, ausencia de IDs, versión igual, cambio positivo y uso compartido por sincronizador y limpieza. Las pruebas antiguas de los dos helpers fueron eliminadas junto a sus implementaciones. **GitHub Actions [41712072085](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41712072085) finalizó 2/2 jobs success** para el commit `a4b87b87`, incluyendo pruebas offline/históricas, compilación TypeScript PWA/Worker y QA CSS sintético. **Fase B no se considera cerrada**: falta enlazar el borrado confirmado remoto sin reintroducir inferencias por ausencia, verificar mutaciones de cuenta/versión y pruebas de integración. QA físico y promoción siguen pendientes. Cloudflare continúa en Worker 437 (100 % del tráfico).

## Fase B · eliminación remota confirmada, cuenta y versión

Se identificó la única operación pública de borrado definitivo: `permanentlyDeleteTrashItems` en `src/main.tsx`, que recibe una lista `deletedKeys` individualmente validada con `validateMediaMutationBatch` sobre `/api/trash/delete`. En contraste, `queueMediaTrash` mueve a Papelera (`trashedKeys`) y **no debe purgar copias**; las restauraciones también conservan sus recibos.

**Implementación:** se amplió la política existente `planOfflineReconciliation`, en vez de crear un segundo decisor: además de `hold` y `superseded`, puede devolver `confirmedDeleted` para un conjunto de claves *positivamente confirmado*. Este conjunto exige simultáneamente coincidencia del archivo en el snapshot privado previamente autorizado en el dispositivo, misma `accountId`, `mimeType`, versión, URL e ID de recibo. Si alguno no coincide, se conserva el recurso. No se infiere borrado por ausencias del catálogo.

La eliminación física `removePlannedOfflineReceipts` es **una sola rutina** compartida por la limpieza de versiones tras sincronización completa y por `removeConfirmedDeletedOfflineCopies` al recibir confirmación del servidor. El flujo de borrado definitivo cancela/espera cualquier sincronización offline activa y cualquier guardado de catálogo pendiente **antes** de tocar los recibos; solo se usa el subconjunto de `deletedKeys` realmente confirmado por el servidor. Los errores de limpieza del dispositivo no se confunden con un fallo del borrado remoto. Las rutas explícitas de cerrar sesión, desactivar offline y liberar copias permanecen intactas.

**Límite de seguridad deliberado:** un archivo que ya no esté representado en el snapshot offline anterior (p. ej., tras una actualización de catálogo al enviarlo a Papelera) no autoriza una limpieza dirigida, aunque la operación remota se confirme; su copia puede quedar localmente hasta una liberación manual. Esto evita borrar datos de otra cuenta o una versión incorrecta sin prueba suficiente. Se abordará con el catálogo recuperable de la fase C, sin migraciones improvisadas.

**Pruebas añadidas al archivo sintético existente:** cuenta válida/cuenta distinta, versión distinta, snapshot ausente, otras fotos sin borrar, catálogo vacío y trazabilidad de la confirmación en el flujo real. Mantener la política de no publicar automáticamente ni tocar Android 1.1.13.

## Depuración de prototipo de invalidación no utilizado

La auditoría de referencias sobre los 30 archivos principales de código de la PWA confirmó que `planLocalPhotoInvalidation` (tipos `CatalogMutation` y `LocalPhotoInvalidationPlan`) existía únicamente en `src/local-first-cache.ts` y en su prueba de fase 02. No estaba conectado a `src/main.tsx` ni gestionaba ningún archivo real. Su texto remitía a una futura «Phase 07» y duplicaba conceptualmente la autoridad de invalidación que hoy pertenece al motor `src/offline.ts`.

**Retirado desde su origen:** se eliminaron ese plan especulativo, sus dos tipos y sus pruebas exclusivas de comportamiento no conectado. La prueba conserva comprobaciones del lector local de cuenta, versión, caché y ausencia de escrituras. No se borraron archivos de usuarios, almacenamiento, esquemas ni rutas activas.

## Verificación de la integración y limpieza de fase B

- [Integración `ac4ca554`](https://github.com/Abnernoa97/havana-nice-cloud/commit/ac4ca55413d38b045d90a9859e4ad199a0f19f72) conecta `deletedKeys` confirmados del borrado definitivo al plan canónico de offline, y comparte la rutina física de eliminación con la reconciliación de versiones.
- La primera pasada de CI descubrió **una prueba estática desactualizada** que todavía esperaba el bucle de borrado antiguo dentro de `pruneOfflineFiles`. El motor/refactor TypeScript y build del primer commit pasaron; se corrigió la prueba para verificar la rutina única `removePlannedOfflineReceipts`. [CI tras corrección `41713708499`](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41713708499): 2/2 jobs success.
- [Depuración `3964ff21`](https://github.com/Abnernoa97/havana-nice-cloud/commit/3964ff21bda33a4d98d97e55fe2e0bd4779815ac) retiró 27 líneas de prototipo de invalidación sin uso productivo en `src/local-first-cache.ts` y sustituyó la prueba asociada. [CI final `41714107619`](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41714107619): **2/2 jobs success**, PWA/Worker/types/regresiones/offline/CSS sintético.
- **No se ha desplegado:** Cloudflare Worker 437 continúa en el 100 % del tráfico; la APK instalada 1.1.13 no se tocó. QA real de borrado/restauración/offline en Samsung y permanencia 2–3 días sigue pendiente.
- **Límite concreto de fase B:** si una actualización de catálogo ya retiró del snapshot privado la foto antes de eliminarla definitivamente en el servidor, el motor no tendrá prueba local suficiente para purgar esa copia automáticamente y deberá conservarla. Eliminar ese límite sin debilitar privacidad requiere la fase C de catálogo recuperable y confirmaciones de mutación.

## Fase C · contrato único de admisión de catálogo autenticado

**Problema verificado:** una respuesta HTTP 200 a `/api/bootstrap` entraba directamente en `setOnlineCatalogVerified`, `setMediaItems` y `saveOfflineCatalog`; así una lista incompleta o corrupta podía sustituir el índice visual y el snapshot privado, aunque los bytes de Cache Storage siguieran intactos. La revisión inicial del Worker se calculaba antes de leer cuentas, carpetas y medios; si otra operación cambiaba el catálogo durante esas lecturas no se comprobaba la revisión final.

**Diseño único, no una capa de parches:** `src/catalog-conditional-version.ts` es la autoridad del contrato de versión y admisión del catálogo. Su nueva función `hasVerifiedBootstrapCatalog` comprueba estructura, identidad, unicidad y correspondencia exacta de ETag/revisión/conteos con `catalogIntegrity`. El Worker solo emite `catalogIntegrity.consistent=true` después de leer todas las listas y verificar que el número de revisión no cambió. Si hubo movimiento entre lecturas, responde HTTP 503 en lugar de publicar una mezcla como si fuera coherente. No agrega rutas, cachés ni sondeos nuevos.

**Aplicación:** `src/main.tsx` valida el mismo contrato **antes de actualizar la galería o escribir IndexedDB**. Una respuesta inválida devuelve `null` para impedir también que Smart Offline Sync prepare/prune una biblioteca no verificada. Conserva la lista ya cargada y, si hace falta, usa el último snapshot local con aviso de catálogo incompleto. El ETag de un snapshot antiguo sin esa prueba no habilita 304; el siguiente acceso online solicita un catálogo completo, conservando el snapshot viejo para modo avión hasta tener reemplazo válido. Los borrados reales, confirmados por el servidor, siguen siendo mutaciones independientes y no se infieren por decremento de cantidad.

**Alcance técnico honesto:** revisión estable y listas estructuralmente válidas no son una prueba matemática de que un bug interno de almacenamiento no pueda omitir registros; tampoco detecta de forma inequívoca una eliminación remota legítima frente a una ausencia remota errónea. Garantiza que respuestas sin contrato, revisión cambiante, duplicaciones y campos inconsistentes **no se adoptan como catálogo verificado**. Es un nuevo contrato **para despliegue coordinado de PWA+Worker**, no compatible automáticamente con un Worker antiguo que no envía la prueba. La versión pública 437 se mantiene hasta promoción controlada y QA físico.

**Regresión:** escenarios sintéticos de catálogo válido/vacío genuino, sin prueba, cantidad discordante, ETag diferente, cuenta sin identidad, duplicados, orden de validación antes de guardar/mostrar y comprobación de doble lectura de revisión. Nunca inspeccionar archivos privados ni cambiar Google Drive, APK ni nombres de almacenamiento.

## Fase C · verificación automatizada del contrato de catálogo

- [Refactor fuente `139d5bc2`](https://github.com/Abnernoa97/havana-nice-cloud/commit/139d5bc2e551ef068b2d27fdd912828047da9791): el servidor compara revisión inicial/final y solo incluye `catalogIntegrity` tras lectura estable; la PWA verifica esa prueba, estructura y unicidad antes de actualizar `mediaItems` o `saveOfflineCatalog`. El nuevo cliente no usa ETag de un snapshot histórico sin esa prueba para solicitar 304.
- La primera validación encontró **dos aserciones estáticas históricas** en `tests/etag-response-observability.test.mjs` que todavía buscaban el identificador `localCatalog?.etag` en vez de la nueva fuente comprobada `verifiedLocalCatalog?.etag`. Se actualizaron para exigir la versión verificada, sin deshacer el diseño; [commit `85784516`](https://github.com/Abnernoa97/havana-nice-cloud/commit/8578451656bed9b246b674693a381be9e069fff6).
- [GitHub Actions `41715905134`](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41715905134): **2 de 2 jobs aprobados**, pruebas sintéticas/retrocompatibilidad, TypeScript PWA/Worker, compilación y QA CSS sintético. No pruebas físicas.
- Verificación de Cloudflare posterior: **Worker público 437 al 100 %**, sin desplegar el nuevo contrato. No se tocó Android 1.1.13, Drive remoto ni las bases/cachés privadas.
- **Pendiente antes de cerrar C:** revisar la compatibilidad del camino legacy de cuatro endpoints, 304 de snapshots antiguos, mutaciones concurrentes de otros dispositivos y ausencia legítima de registros. Para publicar el nuevo protocolo deben promocionarse **PWA y Worker juntos** con capacidad de rollback y QA Samsung/iPhone. La presencia de `catalogIntegrity` prueba revisión estable del proceso de lectura, pero no una ausencia imposible de errores internos de almacenamiento.

## Fase C · retirada de la reconstrucción por cuatro endpoints (una sola entrada online)

**Hallazgo confirmado:** si `/api/bootstrap` devolvía `404`, `304` sin snapshot verificado o fallaba sin una copia local reutilizable, `loadPrivateData` podía ejecutar `/api/oauth/google/status`, `/api/google/accounts`, `/api/folders` y `/api/media` por separado. Las respuestas no compartían una revisión atómica, por lo que `setMediaItems` podía promover un catálogo sin `catalogIntegrity`, contradiciendo la validación del flujo principal.

**Refactorización:** se eliminó por completo esa reconstrucción de catálogo online; ahora `/api/bootstrap` es la **única fuente** para aceptar un catálogo remoto. Los escenarios de red interrumpida, cuotas, error 5xx, respuesta no verificable y `304` sin snapshot válido confluyen en `restoreOfflineView`, **un único recuperador de solo lectura** de `loadOfflineCatalog` ya habilitado por consentimiento. No se reescribe IndexedDB ni se lanzan consultas de medios independientes al fallar el servidor. Conserva la galería visible existente si ya se encuentra cargada y utiliza el último catálogo guardado solo si la vista necesita recuperarse.

**Seguridad:** las respuestas `401/403` cortan antes de cualquier recuperación offline, revocan la autorización de lectura online, limpian galerías/cuentas visibles y no borran arbitrariamente el almacenamiento físico; el usuario necesita recuperar la sesión. `304` solo se admite con un snapshot que supere `hasVerifiedBootstrapCatalog`; si el servidor devuelve `304` sin prueba local, es un error y la aplicación no adopta datos remotos.

**Compatibilidad deliberada:** se retira la compatibilidad online con Workers anteriores que no emitan el contrato `catalogIntegrity`; esto **requiere** publicar PWA y Worker coordinadamente y no promover una PWA nueva sobre un Worker antiguo. Las copias opt-in de teléfonos antiguos se mantienen accesibles como recuperación de solo lectura. No se introducen esquemas, cachés, sincronizadores ni branches.

**Pruebas previstas en el CI central:** ausencia de cuatro rutas legacy dentro de `loadPrivateData`, única escritura de catálogo, recuperador sin efectos destructivos, ruta fail-closed 401/403, aceptación 304 solo con snapshot verificado, además de las regresiones previas de ETag, cuotas, galería, offline y CSS. QA físico y prueba multisesión permanecen pendientes.

## Fase C · CI aprobado y publicación retenida (última revisión)

- [Refactor real `1bc5beaf`](https://github.com/Abnernoa97/havana-nice-cloud/commit/1bc5beaf115ff0ba22f5160ae6be5e88734c6bbb): `src/main.tsx` **100 líneas retiradas / 41 incorporadas (neto −59)**. Se eliminó el camino de cuatro consultas legacy a Google/Accounts/Folders/Media que podía poblar la galería sin `catalogIntegrity`. Un solo recuperador privado y de solo lectura sustituye las rutas de recuperación repetidas. Se agregaron pruebas a los suites centrales ya existentes, sin crear otro motor ni nueva base.
- [GitHub Actions `41721298370`](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41721298370): **2/2 jobs success**, incluidas pruebas de rutas de fallback, rechazo de respuestas 401/403, `304` no verificado, compilaciones TypeScript PWA/Worker, regresiones del catálogo/offline y QA CSS sintético.
- Cloudflare, verificación posterior: **Worker 437 sigue en producción al 100 %**, sin publicar cambios; la APK 1.1.13 no se modificó y no se creó ninguna rama nueva (7 ramas GitHub en total). La depuración solo afecta la base `main`.
- Riesgo residual: flujo de Worker antiguo y cliente nuevo **no deben publicarse por separado**; el nuevo contrato se debe desplegar conjuntamente. Además, una `200` estable con prueba correcta no distingue por sí sola una omisión silenciosa interna de almacenamiento de un borrado remoto legítimo. Para cerrar la fase C faltan pruebas integrales del orden de mutaciones concurrentes, migración/reapertura de snapshots antiguos y QA Samsung/iPhone en offline y reconexión.

## Fase C · concurrencia de dos lecturas remotas

**Defecto observado en la fuente:** `loadPrivateData` compara `readVersion` con `privateDataReadVersionRef.current` y evita que una respuesta HTTP 304 obsoleta cambie el estado React, pero *seguía devolviendo* `verifiedLocalCatalog.data.items` al llamador. La rama de HTTP 200 tenía un problema equivalente: `if (!isLatestRead()) return visibleRecords(data.items)`. Ese resultado podía llegar a `synchronizeOfflinePhotos`, que utiliza `liveItems` para descargas y reconciliación de recibos.

**Corrección del punto existente:** en **ambas rutas**, una respuesta cuyo `readVersion` dejó de ser actual devuelve `null`. En 304 la condición se comprueba **antes** de modificar UI o devolver el catálogo; en 200 tras la lectura asíncrona del JSON y antes de adoptarlo. No se crea un helper nuevo, otro motor ni una ruta de limpieza. `synchronizeOfflinePhotos` ya rechaza `null` antes de descargar y `runOfflinePhotoSync` no recibe listas obsoletas.

**Alcance:** prueba de regresión estática en el suite existente que verifica ambas ramas y el rechazo por sincronizador. No afirma que el Worker prevenga todas las carreras multi-dispositivo ni sustituye QA de red con latencias reales. Se conservan 304 válidos y respuestas 200 recientes.

## Verificación de la carrera entre respuestas HTTP 200/304 · 2026-11-03

- [Cambio de código `d9c7ce21`](https://github.com/Abnernoa97/havana-nice-cloud/commit/d9c7ce21c63a8c8620cd7f83f2d7c96e2aa5c05b): el motor existente `loadPrivateData` ya no devuelve `verifiedLocalCatalog.data.items` desde un 304 obsoleto ni `visibleRecords(data.items)` desde un 200 obsoleto. Ambos devuelven `null` cuando `readVersion` ya no es actual; en 304 se eliminó el condicional redundante de la UI. El llamador `synchronizeOfflinePhotos` rechaza `null` antes de iniciar descargas o `pruneOfflineFiles`. Ninguna nueva función de caché ni motor alternativo.
- [GitHub Actions `41722443531`](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41722443531): **2/2 jobs success**; pruebas ampliadas de concurrencia fuente, regresión de catálogo y offline, TypeScript PWA/Worker, compilación y QA visual sintético. Esta comprobación no sustituye pruebas de latencia real en Samsung/iPhone.
- Revisión posterior de Cloudflare: **Worker 437 al 100 %**, mismo despliegue del 2026-11-03 19:08 UTC. No se promocionó este commit ni se modificó APK 1.1.13; para publicar fase C sigue siendo necesario el despliegue coordinado PWA+Worker y QA físico.

## Fase C · lectura de snapshots antiguos y cambios de sesión

**Problema comprobado:** al iniciar, `loadOfflineCatalogVersion` se consideraba apto para mostrar `cached.items` sin verificar que la estructura de IndexedDB fuera legible; la recuperación offline de errores de red repetía esa confianza. `liveCatalogRef`, que guarda el ETag y catálogo en memoria, tampoco se limpiaba en todos los rechazos de autenticación o después del cierre de sesión.

**Refactorización sobre el contrato original:** se extrajo la validación de estructura y unicidad existente a `hasReadableCatalogShape` dentro de **`src/catalog-conditional-version.ts`**, y `hasVerifiedBootstrapCatalog` la reutiliza; solo el segundo contrato concede admisión online mediante `catalogIntegrity`+ETag. Es una sola definición de estructura, no dos validadores independientes. Las fotos antiguas opt-in con snapshot legible **siguen pudiendo abrirse offline** aunque aún no tengan la nueva prueba del servidor; no autorizan `304`. Las copias físicamente guardadas no se eliminan por catálogo inválido.

**Autorización:** las confirmaciones `401/403`, `authenticated:false` y el logout invalidan `liveCatalogRef.current`, evitando reusar un ETag privado en una sesión posterior. Las reglas de autorización/opt-in existentes siguen controlando el acceso offline, que no equivale a una sesión en línea.

**Regresiones sintéticas:** legado legible pero no verificado para online; catálogo dañado/duplicado; arranque/recuperación con la misma validación; revocación de ETag al denegar sesión y al salir. Se debe revisar CI final y QA real en Samsung/iPhone antes de cerrar fase C y publicar PWA/Worker coordinadamente.

## Fase C · comprobación de reapertura y autorización (última validación)

- [Refactor `e602b390`](https://github.com/Abnernoa97/havana-nice-cloud/commit/e602b390ac0e074e45e65e7e7a93667c767ecc5b): validación estructural de snapshots legacy reutilizada por el contrato online; limpieza de `liveCatalogRef` tras rechazo de sesión, 401/403 y logout. No se borran datos privados por fallo de forma.
- La primera comprobación detectó un **error TS18046** al acceder a los contadores tras extraer la validación; se corrigió el tipo de los arrays una vez comprobada la forma, **sin duplicar las comprobaciones**. [Commit `74a6e567`](https://github.com/Abnernoa97/havana-nice-cloud/commit/74a6e567c87517dfb5c10f3d310862d91e6eb93f).
- [GitHub Actions `41723808530`](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41723808530): **2/2 jobs success**, incluidas regresiones históricas, tests de legados/forma/sesión, TypeScript PWA/Worker, build y CSS sintético. Este resultado valida el código, **no** la retención real durante 2–3 días ni pruebas de reconexión en Samsung/iPhone.
- Estado de producción verificado después: Cloudflare Worker **437, 100 %**, sin desplegar estos cambios; APK Android **1.1.13** sin actualización. Fase C continúa abierta hasta QA de dispositivos y compatibilidad del despliegue coordinado.

## Fase D · unificar definición física de copia preparada

**Duplicidad confirmada:** `offlineProgress`, el contador inicial de `runOfflinePhotoSync` y su decisión de reutilizar archivos comprobaban los recibos de manera separada. Todas consideraban suficiente que URL/versión coincidieran y Cache Storage tuviera la clave. Un recibo de legado con `bytes=0` podía quedar en falso «preparado» incluso después de prohibir nuevas descargas de cuerpo vacío; nunca se reintentaba descargar. También podía elevar los contadores y activar el atajo automático `canSkipPreparedAutoPhotoSync`.

**Refactor en fuente, sin parche adicional:** se eliminan tres validaciones ad hoc y se usa **una sola función** `isPreparedOfflineReceipt` dentro del motor actual `src/offline.ts`. Exige coincidencia de ID, URL, versión, recibo con bytes enteros entre 1 y 15 MiB y presencia exacta en el índice Cache Storage, sin descargar nada en la verificación. `offlineProgress`, los contadores de sincronización y el atajo del motor comparten ese mismo criterio. Las fotos válidas no se vuelven a descargar; las que tienen recibos vacíos o inválidos se marcan como pendientes de recuperar. No cambia el visor autorizado, que conserva sus comprobaciones adicionales de cuenta/imagen.

**Límites:** la existencia de una clave no es prueba de que el cuerpo almacenado nunca fuera truncado por el navegador. Los casos de cuerpo corrupto o política de expulsión del sistema necesitan pruebas adicionales. El protocolo Cache Storage + IndexedDB sigue usando `storeOfflineCacheCopyWithRollback`; no se crea otro almacén ni motor. La fase D no se considera cerrada con este refactor parcial.

**Regresión:** entradas 0 bytes; límite máximo y valores no numéricos; versiones y URLs erróneas; vista previa versionada; único validador en progreso+sincronización. CI debe pasar antes de cerrar. Publicación permanece retenida en Worker 437.

## Fase D · CI del validador único de recibos y copias

- [Refactor `92f75e6a`](https://github.com/Abnernoa97/havana-nice-cloud/commit/92f75e6a5e21ca4d89467f4837e68ba89ef79037) sustituye tres comprobaciones ad hoc por `isPreparedOfflineReceipt`. Los recibos legacy con cero bytes, números malformados, URL/versión diferente o copia ausente **ya no cuentan como preparados ni activan la omisión automática de sincronización**.
- El primer CI detectó un error TypeScript al consumir `receipt.bytes` sin comprobar primero que el registro existiera y una prueba demasiado estricta que consideraba el `cache.match` de respaldo como otra regla de validación. Se corrigieron ambos sin alterar el protocolo de rollback: [ajuste de prueba `d3e63f4a`](https://github.com/Abnernoa97/havana-nice-cloud/commit/d3e63f4a254ea61d000ca19c2839ddf399ab02b3) y [corrección TypeScript `3ec7c71c`](https://github.com/Abnernoa97/havana-nice-cloud/commit/3ec7c71cae729ad26982b7ec039451689f587239).
- [GitHub Actions `41725089325`](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41725089325): **2/2 jobs success**, incluidas pruebas offline, catálogo, Drive, TypeScript PWA/Worker, compilación y QA CSS sintético.
- Worker público confirmado **437, 100 % del tráfico**; **sin desplegar la fase D**, sin reemplazo de APK 1.1.13 y sin tocar el contenido de Google Drive. Continúan pendientes auditoría de cuerpo/recibo y operaciones de cuota/error del protocolo físico, así como pruebas reales en Samsung/iPhone y 2–3 días de retención.

## Fase D · integridad de cuerpo descargado y recuperación de escritura

**Auditoría física:** `storeOfflineCacheCopyWithRollback` ya centraliza el paso Cache Storage → lectura de existencia → commit del recibo IndexedDB, y restaura una miniatura previa si la escritura del recibo falla o se cancela. Se conserva esa única operación, porque los dos almacenes del navegador no ofrecen una transacción atómica compartida; eliminar su recuperación supondría perder copias válidas ante errores. No se agregan procesos, DB ni Cache Storage.

**Defecto en la recepción:** `limitedImageBlob` rechazaba cuerpos de 0 bytes y mayores a 15 MiB, pero no detectaba un 200 con `Content-Length` válido mayor o menor que los bytes efectivamente entregados. Se hizo la comprobación **al terminar la lectura ya existente**, antes de entrar en el commit físico; sin releer el caché ni alterar formatos. Respuestas codificadas (`Content-Encoding`) se excluyen de la comparación porque el navegador puede entregar bytes descomprimidos; respuestas sin longitud declarada siguen admitidas. No es posible detectar silenciosamente todas las truncaciones cuando el servidor no entrega tamaño y tampoco se garantiza inmunidad a expulsión de almacenamiento del sistema operativo.

**Pruebas agregadas en la suite existente:** descarga incompleta con longitud declarada, descarga completa válida, respuesta codificada, respuesta sin longitud y cancelación durante `cache.put` verificando restauración del cuerpo anterior y cero recibos nuevos. No cambia `main.tsx`, nombres de caché ni Android nativo. Esta fase continúa en auditoría de cuotas y consistencia tras interrupción del proceso.

## Fase D · comprobación final de la longitud y rollback de imágenes

- [Commit fuente `67c8ad17`](https://github.com/Abnernoa97/havana-nice-cloud/commit/67c8ad17e8b5cbc602730fc0bd533bc9bf5af075). **8 líneas** incorporadas al motor existente `limitedImageBlob`, sin crear otro validador. Compara tamaño entregado con `Content-Length` solo cuando hay longitud positiva fiable y el cuerpo no tiene `Content-Encoding`. Rechaza diferencias antes de cualquier `cache.put` o recibo IndexedDB. Conserva el camino sin tamaño declarado.
- Se añadieron **cinco casos** en el conjunto de pruebas existente: cuerpo truncado con `Content-Length`, tamaño correcto, `Content-Encoding` distinto, ausencia de longitud y aborto durante `cache.put` restaurando una copia anterior. No se modificó el protocolo físico de confirmación/rollback previo.
- [CI `41728144801`](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41728144801): **2/2 jobs success**, incluyendo regresiones offline/Drive, TypeScript PWA y Worker, compilación y QA CSS sintético. Esto no es evidencia de retención física de 2–3 días.
- Se verificó Cloudflare posteriormente: Worker público **437, 100 %**, sin publicación de los refactors. APK Android instalada 1.1.13 intacta. GitHub mantiene siete ramas físicas (una `main` + seis legadas); no se creó ninguna.

**Pendiente para cerrar fase D:** verificar coherencia de cuota cuando existen recibos/caché huérfanos, interrupciones del proceso entre confirmaciones en dos almacenes diferentes y pruebas reales de cancelación/almacenamiento lleno en dispositivos. Cache Storage e IndexedDB no proporcionan transacción compartida ni garantía absoluta de retención ante expulsión del sistema operativo.

## Fase D · contabilidad de cuotas tras expulsión de caché

**Fallo identificado:** `runOfflinePhotoSync` reservaba capacidad sumando `receipt.bytes` de *todos* los recibos de IndexedDB, incluso cuando el navegador ya había expulsado las imágenes de Cache Storage. El cálculo podía informar falsamente un límite completo e impedir recuperar las fotos ausentes. Además, al sustituir un recibo cuyo cuerpo había desaparecido, las dos comprobaciones de presupuesto restaban sus bytes aunque ya no ocuparan espacio. Recibos malformados podían contaminar la suma con valores negativos o NaN.

**Corrección de una única responsabilidad:** el presupuesto reutiliza el índice de `cache.keys()` que el sincronizador **ya lee** y usa una sola función pura `accountedOfflineReceiptBytes` en `src/offline.ts`, compartida con la regla existente `isPreparedOfflineReceipt`. Solo suma bytes enteros positivos, dentro del máximo permitido, cuando la URL está físicamente presente. Se utiliza el mismo valor `previouslyAccounted` en prevalidación, verificación del tamaño real y actualización tras commit. Un recibo con cuerpo expulsado cuenta cero hasta que se recupere; versiones anteriores todavía presentes continúan contando. **No se borran fotos ni recibos y no se crean almacenes ni motor alternativo.**

**Limitación:** la contabilidad es de **recibos válidos con cuerpo identificado**, no un censo exacto del consumo del navegador: imágenes huérfanas sin recibo siguen sujetas a la cuota real de Cache Storage/IndexedDB del sistema operativo. Tampoco se prometen garantías de persistencia de 2–3 días sin QA real. Cualquier excepción de cuota física conserva el comportamiento de sincronización parcial.

## Protocolo de publicación acordado · fases A–F

**Límite de acumulación:** concluir D (escrituras, cuota, recibos), auditar/corregir E (Service Worker) y realizar F (integración). Después **congelar alcance**: no incorporar mejoras ajenas al problema offline, CSS ni funciones nuevas a la candidata. Mantener `main` como única línea; usar commit de referencia y versión etiquetada, no otra rama paralela ni un paquete mezclado de cambios opacos.

**Publicación controlada:** (1) CI completo del commit exacto, revisión de migración y compatibilidad con snapshots 1.1.13, plan de reversión hacia Worker 437 y respaldo de su configuración; (2) despliegue **coordinado** de frontend PWA y Worker que comparten `catalogIntegrity`, porque desplegarlos por separado rompe la ruta de catálogo; (3) prueba limitada en dispositivo y sesión real con listado, visualización, cuenta, offline, reconexión y borrado explícito; (4) comprobaciones de estabilidad y retención **durante 2–3 días** antes de declarar incidencia resuelta; (5) autorización de ampliación y cierre. Si una compuerta falla, detener el avance, identificar el commit/regresión y revertir con el plan probado. No confundir la prueba sintética de GitHub con una prueba real en teléfonos.

**Regla de publicación:** ninguna publicación pública ni actualización del APK 1.1.13 está autorizada por el simple hecho de aprobar CI. El avance entre compuertas y la reversión se verifican de forma explícita. La versión 437 sigue publicada mientras se desarrolla.

## Política fija
- Un solo `main`, sin ramas nuevas, sin parche temporal guardado fuera de la fuente.
- Sin migración ni cambio de nombres de caché/IndexedDB de los teléfonos ya instalados.
- Nada de borrado masivo por catálogo incompleto, sin tocar originales de Drive.
- Conservar las pruebas sintéticas que demuestran errores reales; borrar helpers y códigos redundantes **solo cuando sus responsabilidades se sustituyan** y las pruebas sigan pasando.
- No publicar automáticamente. El cumplimiento en producción y la retención real requieren QA independiente.
