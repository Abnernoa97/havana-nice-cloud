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
- [ ] **Fase C — catálogo recuperable:** proteger snapshot, lista visible e índice de fotos ante respuestas temporales incompletas, sin mezclar permisos ni recuperar una eliminación legítima.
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

## Política fija
- Un solo `main`, sin ramas nuevas, sin parche temporal guardado fuera de la fuente.
- Sin migración ni cambio de nombres de caché/IndexedDB de los teléfonos ya instalados.
- Nada de borrado masivo por catálogo incompleto, sin tocar originales de Drive.
- Conservar las pruebas sintéticas que demuestran errores reales; borrar helpers y códigos redundantes **solo cuando sus responsabilidades se sustituyan** y las pruebas sigan pasando.
- No publicar automáticamente. El cumplimiento en producción y la retención real requieren QA independiente.
