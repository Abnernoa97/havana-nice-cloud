# HAVANA CLOUD · Fase offline y caché — primera corrección · 2026-11-03

## Quinta corrección: catálogo parcial no autoriza borrar copias ausentes

**Hallazgo verificado:** incluso después del guard contra catálogo vacío, un catálogo autenticado *parcial y no vacío* podía disparar la limpieza final: `pruneOfflineFiles` eliminaba del Cache Storage y de IndexedDB los recibos de fotos ausentes del conjunto recibido, aunque esa ausencia **no prueba** que el archivo fuera borrado remotamente.

**Política conservadora en `src/offline.ts`:** el único reconciliador `pruneOfflineFiles` ya **no considera una ausencia como autorización de borrado**. Solo puede retirar una copia si el **mismo ID aparece positivamente en el catálogo** y su URL o versión ya no coincide, siempre después de sincronización completamente exitosa. Si el ID falta, conserva su copia privada. Se mantiene la protección contra catálogo 0 y todas las validaciones de imagen/cancelación previas. No se crea segunda lógica ni DB. No cambian `public/sw.js`, la APK Android, la autenticación, los archivos de Drive ni las rutas de logout, desactivación de offline o botón **LIBERAR COPIAS**.

**Limitación reconocida:** las fotos realmente eliminadas de forma remota pero no identificadas mediante una confirmación explícita pueden seguir ocupando almacenamiento offline. Los límites de GB existentes siguen incluyendo recibos viejos; el usuario puede liberar copias de forma deliberada. Para purgar solo borrados reales será necesario vincular una confirmación explícita de eliminación (tombstone o acción remota validada), no inferirlo por ausencia. El catálogo local guardado y la UI siguen siendo otro frente de auditoría: proteger bytes de caché **no garantiza** que todas las imágenes aparezcan en pantalla si el catálogo se sustituye por uno incompleto.

**Regresiones nuevas:** cuatro casos sintéticos prueban ausencias en catálogos parciales, entrada igual, versión/URL cambiadas con ID presente y enlace efectivo del motor al predicado. **CI del commit final `65faa787`: [GitHub Actions 41707604308](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41707604308), 2/2 jobs success**, incluyendo validación TypeScript PWA/Worker, regresiones offline/históricas, compilación y CSS sintético. El primer run del commit intermedio fue cancelado por la concurrencia del CI; **la verificación válida es el run final aprobado**. QA físico sigue pendiente. Esta etapa se trabaja directamente en `main`; última versión pública confirmada: Worker 437 sin promocionar estos cambios nuevos. **No se afirma aún haber corregido la desaparición de fotos a los 2–3 días.**

## Cuarta corrección en main · catálogo vacío sin borrado masivo

**Riesgo reproducible por inspección:** `runOfflinePhotoSync` prepara cero tareas si el servidor entrega un catálogo sin imágenes. Con recibos de fotos offline ya guardados, el algoritmo previo marcaba `completed=true` al no existir descargas fallidas. Su llamador `synchronizeOfflinePhotos` interpreta ese resultado como permiso para invocar `pruneOfflineFiles(liveItems)`, lo cual podía eliminar **todas las copias offline guardadas** por una respuesta vacía temporal o incompleta.

**Corrección mínima:** un guard en el **motor canónico** detecta `photos.length === 0 && entries.size > 0`, informa que las copias se conservaron y devuelve `completed:false` antes de completar el recorrido o autorizar la limpieza. Si no existen ni fotos ni recibos, una biblioteca legítimamente vacía sigue funcionando. La limpieza explícita por cierre de sesión o desactivación offline continúa igual. No se añade caché, sondeo, temporizador ni base nueva; no se tocan Google Drive remoto, Android ni el Worker público.

**Cobertura y CI:** cuatro pruebas añadidas a `tests/offline-cache-write-rollback.test.mjs` (catálogo 0 con recibos, biblioteca realmente vacía, catálogo con imágenes y guard ubicado antes del ciclo/cleanup). [GitHub Actions 41706567309](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41706567309) cerró **2/2 jobs success** para el commit `5d063d27`, incluyendo tipos PWA/Worker, regresión offline y QA CSS sintético. **La corrección solo protege específicamente el catálogo con cero fotos; catálogos parciales pero no vacíos permanecen como riesgo pendiente de análisis.** QA real y permanencia 2–3 días siguen pendientes; no equiparar CI con prueba de dispositivo. Producción actual de referencia: Worker 437 sin promoción de estos cambios nuevos.

## Segunda corrección propuesta en main · protección de la copia anterior

**Hallazgo de código:** `runOfflinePhotoSync` reutiliza la misma URL para miniaturas de diferentes versiones. Cuando `cache.put(url, stable)` sobrescribe una copia ya verificada, la ruta anterior borraba `url` al cancelar la tarea o fallar la escritura del recibo IndexedDB. Eso podía eliminar una copia válida previa o dejar su recibo sin contenido. Es una posibilidad de pérdida, **no una confirmación de que explique por sí sola los reseteos cada 2–3 días**.

**Cambio mínimo en la fuente `src/offline.ts`:** antes de sustituir una miniatura con el mismo URL se conserva una `Response` de la entrada existente; si no queda confirmada la escritura de cache+recibo o la operación es cancelada antes de persistir el recibo, se restaura esa respuesta en vez de borrar la miniatura anterior. Una foto nueva o un preview versionado sin copia previa solo elimina su nueva entrada fallida. Se preserva el comportamiento normal de sincronización, cuotas, autorización, modo avión, catálogo y limpieza explícita por logout. No se añade caché, base de datos ni esquema adicional.

**Resultado de CI del commit `838c49a9`:** [GitHub Actions 41704846522](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41704846522) finalizó **2/2 jobs `success`**, incluidos tests de rollback, validación TypeScript PWA/Worker, build y QA CSS sintético. La validación es automatizada; no reemplaza la prueba en dispositivo. El commit afectó exclusivamente `src/offline.ts`, CI central, un test y esta acta. **No se ha promovido ninguna nueva versión de Worker**, y la última producción confirmada permanece en **437**.

**Validación diseñada:** cinco casos sintéticos en `tests/offline-cache-write-rollback.test.mjs` cubren sustitución exitosa, aborto justo después de `cache.put`, error del recibo, preview de nueva versión fallido y cancelación previa. Integrado en el workflow central de dos jobs sin despliegue. **La corrección aún no se considera aprobada físicamente ni publicada**: verificar CI del commit final y, si se autoriza su promoción, realizar QA de modo avión y persistencia a 2–3 días. La versión 437 queda como base en producción mientras tanto.

## Tercera corrección de integridad: respuestas de imagen vacías

**Hallazgo confirmado en código:** `limitedImageBlob` aceptaba una respuesta HTTP exitosa con `Content-Type: image/*` pero con un cuerpo de **0 bytes**. El motor podía guardarla en el caché, sustituir un recurso preparado y contabilizarlo como foto válida, sin que esa respuesta contuviera imagen alguna. Esto es un caso de riesgo comprobado en la lógica; **no demuestra por sí solo la causa de pérdida cada 2–3 días**.

**Corrección aplicada en `main`:** rechazar explícitamente los cuerpos de tamaño cero (`offline_empty_image`) antes de cualquier `cache.put` o cambio de recibo IndexedDB. Se conserva la copia anterior y el sincronizador registra la descarga fallida para repetirla en una próxima sincronización. No se alteran la lógica de autenticación, rutas, cuentas, Service Worker, video, Android, copias existentes ni datos de Drive.

**Tres regresiones sintéticas añadidas al test central existente:** respuesta vacía rechazada, contenido no vacío preservado y cuerpo mayor al límite rechazado. No se crea workflow, caché ni motor adicional. **CI aprobada:** [GitHub Actions 41705787768](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41705787768) finalizó **2/2 jobs success** para el commit `928f58ad`, incluidas regresiones offline, tipos PWA/Worker, build y QA CSS sintético. **Estado de publicación:** todavía no se ha promocionado esta corrección ni se ha efectuado QA físico; la producción verificada continúa en Worker 437.

## Antecedentes

La versión pública anterior **436** fue confirmada «Ya quedó perfecto» por el propietario para el regreso y navegación. La revisión offline/cache inicia después de ese cierre, con el objetivo de investigar la pérdida eventual de disponibilidad offline de fotografías/miniaturas a los 2–3 días observada previamente. **No afirmar que la causa raíz completa esté resuelta** sin pruebas prolongadas en un teléfono real.

## Descubrimiento técnico comprobable

En `src/main.tsx` había **dos rutas de limpieza** para `pruneOfflineFiles`:

1. **A cada renovación exitosa del catálogo remoto** (`loadPrivateData` y respuesta de `/api/bootstrap`) se invocaba `pruneOfflineFiles(data.items)` después de guardar el catálogo offline. `pruneOfflineFiles` compara cada recibo con la lista remota e **invalida de Cache Storage e IndexedDB** cualquier copia no presente o cuya versión cambió. Una respuesta de catálogo temporalmente incompleta podía por tanto suprimir copias físicas que seguían siendo útiles. Esta **vía de eliminación era prematura** para el objetivo de preservar copias sin conexión.
2. **Después de sincronizar la biblioteca entera con éxito**, ya existía otra llamada `if (result.completed && result.errors === 0) await pruneOfflineFiles(liveItems)`. Ésta es la única limpieza automática que conservamos: el motor de sincronización mantiene la marca `completed` en falso si hay errores de archivos, falta de espacio o cancelación.

**Corrección en la fuente:** [commit `25e1f4e`](https://github.com/Abnernoa97/havana-nice-cloud/commit/25e1f4e9593b76cafbc0f2aa2261a58d9d06574f). Se quitó directamente el bloque que limpiaba copias tras `/api/bootstrap`, y se **conservó el guardado normal del catálogo** y la ruta de limpieza tras sincronización totalmente exitosa. `pruneOfflineFiles` pasa de **2 invocaciones a 1** en `main.tsx`. Sin crear un segundo motor de caché ni añadir parches que compitan.

**Garantías del alcance:** No se cambiaron `src/offline.ts`, `public/sw.js`, IndexedDB `hn-cloud-private-offline-v1`, Cache Storage `hn-cloud-private-photos-v1`, la lógica de descarga, Android ni el backend. La **desactivación explícita** de offline y **el cierre de sesión explícito** mantienen su limpieza por seguridad. El catálogo autentificado sigue verificándose antes de iniciar sincronización.

## Verificación y publicación

- Prueba nueva: un refresco exitoso de catálogo no llama a `pruneOfflineFiles` ni a funciones de borrado local; se preserva `saveOfflineCatalog`.
- Prueba nueva: la **única** llamada a `pruneOfflineFiles` queda bajo `result.completed && result.errors === 0`; las sincronizaciones abortadas, parciales o sin espacio no se declaran completas.
- [GitHub CI 41700082471](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41700082471): **2/2 jobs success**, **53/53 pruebas del primer job**, Chrome CSS QA y compilación aprobados.
- Cloudflare Build `a54a1ad3-e4ba-46f2-99a3-e9c63b6a36fe`: **success** para `25e1f4e`, versión Worker **437** `5c985d9f-1e24-46b6-9a66-a109d3b68fca`.
- Deployment confirmado `9de90c21-a8e1-4931-a4b5-66177ef0974f` a las **2026-11-03T19:08:01.625917Z**: versión **437 recibe 100 % de tráfico**. Se comparó con la versión 436 el **mismo script Worker, bindings, Durable Object, compatibilidad y recursos del backend**, antes de promover. **436** sigue disponible como versión de recuperación.
- **QA físico de 437 aún pendiente**; no presentarlo como «Todo bien» antes de obtener respuesta del propietario.

## Siguientes verificaciones offline

- [ ] Validar en Samsung con Smart Offline Sync activado: fotos ya guardadas abren en modo avión sin reseteos, incluso después de varias reaperturas.
- [ ] Validar que refrescar el catálogo en línea **no hace caer el conteo de fotos offline preparadas**. El servidor puede actualizar versiones de medios; en ese caso las copias antiguas deben permanecer sin borrado prematuro y la nueva sincronización completar versiones nuevas.
- [ ] Confirmar nuevamente tras 2–3 días (si se reproduce), separando **expulsión de almacenamiento por el sistema operativo**, limpieza voluntaria, cambios de versión de una foto, sincronización parcial, fallos de cuota y cambio de cuenta. No prometer retención si Android/iOS rechaza `navigator.storage.persist()`.
- [ ] Auditar el ciclo de vida de `public/sw.js`: shell cache, refresco de recursos con hash, actualización del Service Worker, y política de respuestas en línea / fallback sin conexión. **No borrar caches privadas desde install/activate.**
- [ ] Auditar la escritura de miniaturas/recibos, fallos durante `cache.put`, aborto de transferencia y sustitución de URLs sin perder copias verificadas.
- [ ] Eliminar cualquier otra lógica de caché realmente obsoleta solo con prueba, sin borrar fotografías del usuario ni migrar su base por capricho.

## Reglas operativas

**Una sola rama activa `main`**. Cambios desde la lógica de origen, CI y Cloudflare Build, posterior promoción manual y prueba real; no APK salvo que sea estrictamente necesaria y autorizada. **No tocar HAVANA NICE V2 ni modificar Google Drive remoto**. No afirmar que este cambio garantiza eliminar la pérdida a los 2–3 días: es una **mitigación comprobable de una ruta de borrado prematuro**.
