# HAVANA CLOUD — CONTRATO CANÓNICO DE ARQUITECTURA REACT

El único estado operativo, versiones publicadas, prioridades y reversión se consultan en el [Plan Maestro único](../00-PLAN-MAESTRO-HAVANA-CLOUD/00-LEER-PRIMERO.md). Esta carpeta se modulariza sobre la aplicación existente, sin recrearla ni cambiar su apariencia. Los cortes React 50/60 y APP 80/80 de noviembre son históricos, no describen producción actual.

## Estado arquitectónico · referencia verificada M04 (28 diciembre 2026)

- `src/app/main.tsx` es el único arranque React; `src/app/App.tsx` compone las pantallas. Navegación y coordinación viven en `src/app/navigation/` y `src/app/coordination/`.
- [M03 — responsabilidades App](../docs/M03-APP-RESPONSIBILITIES.md) y [M04 — equivalencias](../docs/M04-REDUNDANCY-AUDIT.md) documentan los módulos y límites; los números de cada candidato son históricos.
- Inventario CI [52268861335](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/52268861335): 437 fuentes de producción, cero vacías o idénticas; 230 archivos del grafo React, 653 imports, 40/40 módulos Drime alcanzables sin ciclos ni huérfanos. Son resultados del corte M04, no contadores dinámicos.
- Las 42 importaciones CSS del arranque conservan su orden. Las hojas diferidas y la página pública tienen propietarios propios. M05 exige equivalencia computada para retirar declaraciones; no unifica hojas por compartir un selector.
- La prueba física del S23 Ultra, persistencia bajo presión de espacio y comparativa de proveedores permanecen independientes. El APK y HAVANA NICE V2 no se modifican por limpieza React/CSS.

## Únicos propietarios permitidos

- **`app/main.tsx`**: arranque React y registro Service Worker una vez.
- **`app/App.tsx`**: composición y coordinación superior, sin motores duplicados.
- **`components/common/`**: piezas visuales compartidas. **`components/navigation/`**: navegación visual y decisión de Atrás.
- **`features/gallery/`** álbumes/listas; **`features/viewer/`** visor/zoom; **`features/media/`** video/archivos.
- **`features/profile/`** Perfil; **`features/trash/`** Papelera; **`features/ai/`** IA; **`features/duplicates/`** Duplicados.
- **`features/offline/`** Smart Offline Sync, IndexedDB/Cache Storage; **`features/drive/`** cuentas/Google Drive.
- **`hooks/`** reutilización real de hooks, sin listeners duplicados; **`services/`** API y diagnósticos transversales.
- **`styles/`** CSS Samsung One UI ya ordenado; no se reestructura en esta fase.

## Reglas operativas

1. Una sola rama `main`, commits atómicos y CI 2/2; no nuevas ramas experimentales.
2. No abrir carpetas mediante archivos vacíos ni dejar shims/reexports temporales o rutas `old/`.
3. No importar internals de otro feature; compartir contratos mínimos por `services/` o componentes comunes.
4. Cada módulo tiene propietario de estado, requests, timers, listeners, cache y cleanup. Una operación no vive simultáneamente en dos archivos.
5. Preservar hook order/identidad, overlays y Android Atrás, rutas API, permisos, OAuth y contenido offline.
6. El bootstrap real está en **`src/app/main.tsx`** y la composición única en **`src/app/App.tsx`**; `src/main.tsx` fue eliminado. No crear otra raíz React, un segundo registro Service Worker ni componentes vacíos.
7. Cada ruta movida elimina la antigua dentro del mismo commit; se actualizan imports, fuentes de esbuild, tests de contratos y referencias relativas.
8. `src/styles/` mantiene secuencia de importación idéntica a la aprobada para no variar la cascada One UI.
9. El Worker y APK nativa NO se modifican por organización React; backend se audita por separado.
10. Los avances del Plan Maestro React y CSS se contabilizan independientemente. Nunca afirmar QA física sin resultados del dispositivo.

**Localización de fallos:** la pantalla o función determina el propietario; después se revisa el componente, su hook/servicio, su prueba y finalmente el CSS, en vez de buscar indiscriminadamente por todo `main.tsx`.

## Registros históricos — avances anteriores (no describen el árbol vigente)

### Contrato anterior, noviembre 2026 (archivo de referencia)

La estructura de destino está fijada en [Plan Maestro React (60 pasos)](https://github.com/Abnernoa97/havana-nice-cloud/blob/7f93d123d1597cd827a8b79370308323b4ecbc9d/00-PLAN-MAESTRO-HAVANA-CLOUD/27-PLAN-MAESTRO-REACT-ARQUITECTURA-60.md). Esta carpeta `src/` se modulariza **in situ** sobre la aplicación real, sin recrearla, duplicarla o cambiar su apariencia.

**Estado histórico (05-Nov-2026): React 50/60 histórico, Plan APP **80/80 PUBLICADO**, Cloudflare Worker **638 PUBLICADO (100 %)**, rollback inmediato Worker **623**. QA física general aún abierta.** El punto único de seguimiento es el [Tablero de auditoría general (30 acciones)](https://github.com/Abnernoa97/havana-nice-cloud/blob/bf3078d2a52df79c07e81dcca12f8c45a7a56d79/00-PLAN-MAESTRO-HAVANA-CLOUD/40-TABLERO-AUDITORIA-GENERAL.md); no utilizar como actual ninguno de los cortes históricos inferiores. `src/app/main.tsx → src/app/App.tsx` mantiene una raíz React y un Service Worker; los 38 CSS originales conservan su orden. En ese corte la lectura autorizada de caché privada seguía centralizada en `hooks/useLocalPhotoReadAccess.ts`. Inventario histórico de CI 41981408004 confirmado: **143 archivos en `src/` (101 TS/TSX, incluidos tipos ambientales, 40 CSS y 2 documentos), 100 módulos ejecutables alcanzables, cero huérfanos, cero archivos fuente idénticos, cero imports cruzados y cero ciclos**. [CI 41964110795](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41964110795): 2/2 SUCCESS; 139 pruebas de aplicación y 131 extendidas, incluida instalación fallida del SW sin reemplazar la versión anterior. **QA física 24/48/72 h en Samsung/iPhone permanece pendiente**. Android 1.1.13 continúa como referencia protegida; HAVANA NICE V2 es independiente.

## Estado del corte 20–30 (publicado anticipadamente como Worker 607; QA física pendiente)

- Galería: `features/gallery/useGalleryVirtualWindow.ts` es dueño de medida, ventana y listeners. Visor: `features/viewer/useViewerAutoHideControls.ts` conserva el timeout anterior.
- Papelera, Duplicados, IA y configuración Drive tienen hooks de estado únicos; `app/App.tsx` coordina la interfaz sin otro estado paralelo.
- Drive: `features/drive/runDriveSync.ts` es el único recorrido de sincronización manual/automática, que usa `features/drive/fetchSyncPage.ts` para conservar el mismo HTTP, sesión, timeout y un reintento.
- Offline: `features/offline/runPhotoSync.ts` coordina el catálogo verificado, cancelaciones, recibos y limpieza solo tras completar; `features/offline/engine.ts` continúa como **único motor de escritura/borrado de copias**. No hay segundo caché ni cambios de esquema.
- CSS: 40 hojas internas, 38 imports en arranque y 2 importadas desde componentes; no se han modificado reglas visuales en esta ronda. QA física y medidas de memoria pendientes. **Tras el séptimo corte APP, producción Worker 623 al 100 % y rollback 619 desde 05-Nov-2026 06:57:48 UTC.**

### Etapa específica histórica: App.tsx (posterior a Worker 607)

[Plan Maestro App.tsx de 80 pasos, 8 publicaciones](https://github.com/Abnernoa97/havana-nice-cloud/blob/eed07e7a7183b82b60477aa4bffcabe29095e543/00-PLAN-MAESTRO-HAVANA-CLOUD/42-PLAN-MAESTRO-APP-TSX-80.md). Base al arrancar: 6,098 líneas; tras A: 6,014; B: 5,907; C: 5,880; D: 5,753; E: 5,446; F: 5,289; G: **5,155 líneas y 70/80 pasos**, CI 41983409167, Worker **623** desplegado al 100 %, rollback **619**. Se trabaja sobre los propietarios ya creados en `features/`, `components/`, `hooks/` y `services/`; no hacer un segundo App. El contador es independiente del plan React 50/60 y del tablero 24/30.



## Primer traslado físico registrado

- `src/gallery-paths.ts` → `src/features/gallery/paths.ts` (**mismo blob SHA de contenido**).
- `src/navigation-history.ts` → `src/components/navigation/history.ts` (**mismo blob SHA de contenido**).
- Los antiguos archivos desaparecen. `src/main.tsx`, las pruebas Node y la compilación explícita de GitHub importan exclusivamente la nueva ruta.
- `tests/react-architecture.test.mjs` protege un único bootstrap, único Service Worker, único `popstate`, 38 CSS en orden y los workers de IA relativos.
- No se ha movido `src/main.tsx` ni creado archivos `app/` ficticios; esos pasos se ejecutarán con extracción real más adelante.

## Componentes reales extraídos: Galería y Visor (corte 22/60)

- `features/gallery/GalleryThumbnail.tsx`: dueño único de la miniatura React, lazy/IntersectionObserver, lectura cache-first autorizada, reintentos de miniaturas de video, limpieza de Blob URL y timeout.
- `features/viewer/ViewerPhotoSurface.tsx`: dueño único de la superficie de foto, recepción de props, lectura cache-first de vista previa/thumbnail, zoom/pan/pinch, limpieza de listeners/timers/frames y carga del original bajo zoom explícito.
- `features/media/types.ts`: único contrato `MediaRecord` y `LocalThumbnailPermission` para los dos componentes y `main.tsx`.
- `main.tsx` mantiene estado global, slide seleccionado, callbacks, navegación y la única raíz React. Solo **importa** esos componentes; los cuerpos originales ya no viven ahí. Ningún nuevo hook global ni segundo observador de caché.
- Los tests `local-first-phase01`, `phase04`, `phase04-no-black-gap`, `css-source-order` y `react-architecture` inspeccionan los nuevos propietarios. CI [41784447303](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41784447303) **2/2 aprobada; 71/71 pruebas PWA**. El corte 22/60 no se publica antes del 30/60.

## Galería modularizada · cierre del paso React 22 (23/60)

- `features/gallery/GallerySearchBar.tsx`: búsqueda visual controlada, sin duplicar filtrado.
- `features/gallery/GalleryViewMenu.tsx`: las cuatro densidades Samsung One UI, con estado e historial de cierre en App.
- `features/gallery/GalleryAlbumTile.tsx` y `GalleryMediaTile.tsx`: tarjetas JSX reales, portadas, metadatos y marcadores, sin tocar reproducción nativa, contratos de caché ni servidores.
- `features/gallery/GalleryAlbumList.tsx`: orden y cubiertas ya calculadas en memoria por el propietario App; un solo montaje por carpeta.
- `features/gallery/GalleryGrid.tsx`: sección DOM única, con clases aprobadas, gesto original de escala y empty state; el observador de virtualización mantiene el mismo ref desde App.
- `features/gallery/types.ts`: `FolderRecord` único. `src/main.tsx` conserva estado y coordinación hasta la extracción final de App.
- CI [41788614218](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41788614218) 2/2 SUCCESS, 75/75. **No hay desplegue React intermedio**; Worker 497 permanece activo hasta el corte 30/60.

## Galería · paneles y sheets modulares (cierre del paso 23 · 24/60)

- `features/gallery/MoveMediaSheet.tsx`: mover archivos seleccionados a raíz u otro álbum; sin duplicar selección ni peticiones.
- `features/gallery/FolderActionSheet.tsx`: única implementación de vista Detalles, Renombrar, Mover, Borrar, validación de destinos y resumen de archivos/subálbumes.
- `features/gallery/GalleryPlusMenu.tsx`: menú (+) original de subir multimedia o crear álbum; la selección nativa de Android continúa en App.
- `features/gallery/CreateFolderSheet.tsx`: único formulario de creación y cierre por fondo, mantiene autoFocus.
- `features/gallery/DeleteMediaSheet.tsx`: confirmación de borrado a Papelera, sin mover callbacks de API fuera de App.
- Pruebas de propietarios, CSS, offline/Drive y render sintético: CI [41790427801](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41790427801) 2/2 SUCCESS y 77/77 pruebas PWA. **Worker 497, APK y datos permanecen sin despliegue ni migraciones.**

## React · Corte 30/60 (2026-11-04): seis módulos más comprobados

- `components/navigation/CloudBottomDock.tsx`: menú inferior real con una sola lógica de historial en App (paso 39).
- `components/common/CloudStatus.tsx`: cinco avisos existentes comparten un mismo componente DOM; sin shells vacíos (paso 38).
- `features/viewer/useViewerState.ts`, `ViewerControls.tsx`, `ViewerScreenFrame.tsx` y `ViewerDetailsSheet.tsx`: único estado de índice, zoom, duración, visibilidad, refs video y carrusel; callbacks sensibles en App (paso 27).
- `features/trash/TrashMediaList.tsx`, `TrashViewer.tsx`, `TrashPermanentSheet.tsx`: lista, vista y borrado definitivo con endpoints originales; mutaciones en App (paso 32).
- `features/duplicates/DuplicatesScreen.tsx` y `types.ts`: un solo centro de duplicados exactos, elección de copia conservada y DTOs únicos (paso 34).
- `features/gallery/drag-runtime.ts` y `GalleryDragGhosts.tsx`: frames reales de arrastre y previews con mismo algoritmo, RAF y umbrales de agrupación; persistencia en App (paso 24).
- Audit CI [41793030399](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41793030399): 83/83 pruebas, 2/2 jobs, CSS hash igual. `src/main.tsx` 7,512 líneas; las 38 importaciones CSS permanecen en orden. Worker 497 activo, cambios solo preparados en GitHub hasta QA física.

## Corte 33/60 React · Perfil, Offline y Google Drive (2026-11-04)

- Perfil con una pantalla y componentes reales: `features/profile/ProfileScreenFrame.tsx`, `ProfileHeader.tsx`, `ProfileStorageCard.tsx`, `ProfileAdminPanel.tsx`, `ProfileLogoutCard.tsx`. Ninguno realiza login/logout ni peticiones directamente.
- `features/offline/OfflineProfileSection.tsx` tiene los controles visuales Smart Offline Sync completos, conserva operaciones de motor/progreso/abort/almacenamiento en App (sin cambiar cachés).
- `features/drive/DriveAccountsSection.tsx` aloja las cuentas/permisos/renovación y setup OAuth; `features/drive/DriveSyncRow.tsx` posee el botón manual de sincronización; `features/drive/types.ts` contiene el único `GoogleAccount`.
- QA automático verificado en [41794900875](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41794900875): 87/87 PWA, 2/2 jobs. CSS hash sin cambios, ni backend ni APK. Se mantienen los tests de sincronización manual cuando la acción pasó a un componente real.

## React · Corte 35/60 (2026-11-04) · HTTP y offline

- `services/mutation-client.ts`: cliente autorizado compartido para ocho POST JSON repetidos, preservando byte a byte método, endpoint, credenciales, headers y shape de payload. Respuestas y rollback siguen en App, ninguna nueva suscripción/estado.
- `features/offline/engine.ts`: único motor IndexedDB/Cache Storage, renombrado desde `src/offline.ts` sin cambios ni shim, mismo SHA `2e8111c6e8a5fe93cfedf4a2af3e838964b310e5`. Referencias desde App, SemanticSearch, caché, guard y ajustes offline actualizadas; root viejo eliminado.
- CI [41797436036](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41797436036): 89/89 pruebas PWA, 2/2 trabajos, tests extendidos offline/Drive/cuotas, CSS sin cambio y binario JS con hash igual al anterior. Producción Worker 497 sigue sin actualizar.

## React · Corte 40/60 (2026-11-04): una sola composición y arranque

- Entrada real: `index.html → src/app/main.tsx → src/app/App.tsx`. **Una** llamada `createRoot`, **un** `StrictMode`, **un** registro de SW `/sw.js`, **un** `popstate` en App.
- El bootstrap importa los **38 CSS originales en orden**; App no importa esos CSS otra vez. Hay dos Web Workers de análisis que siguen usando la misma fuente `src/features/ai/ai-similarity.worker.ts` con ruta relativa correcta desde `src/app/`.
- Root antiguo `src/main.tsx` eliminado. Composición principal App mantiene sus estados y refs sin duplicarse en otro Context. Los paneles tienen propietarios reales en `features/*`.
- Se trasladaron con imports adaptados y sin cambios lógicos el coordinador/guard de Offline, el monitor Cloudflare, diagnósticos y páginas públicas. Sin archivos puente ni JSX duplicado.
- CI final [41801940786](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41801940786): 91/91 PWA, 2/2 jobs, mismo JS/CSS que en el corte 35. **En el momento de la CI no había publicación; posteriormente se activó Worker 523 al 100 % con rollback 497 disponible.** Android 1.1.13 sin cambios. QA física abierta.

## Registro de publicación React 40/60 · Cloudflare

- Publicación autorizada y ejecutada: **04-Nov-2026 09:01:10 UTC**, **Worker 523 al 100 %**. Deployment `43f0f337-713e-4b1b-82f2-c7ff2533774c` / versión `95f68d40-4c4a-44b7-8352-0b34d57aafb6`.
- Antes: **Worker 497** versión `26cf7042-41b7-4455-bcd8-58a25e8bc852`; disponible para reversión sin nueva compilación. No se creó una modificación del Worker backend ni del Durable Object.
- Cloudflare confirmó el despliegue 523 como último, 100 % del tráfico; comprobación de estado del proveedor, **no prueba de ejecución en Samsung/iPhone**. Se debe probar PWA y conectividad real; si falla, desplegar de nuevo la versión 497.

## Referencia histórica — corte React 50/60

- [Informe técnico React 50](https://github.com/Abnernoa97/havana-nice-cloud/blob/7f93d123d1597cd827a8b79370308323b4ecbc9d/00-PLAN-MAESTRO-HAVANA-CLOUD/37-REACT-CORTE-50-CANDIDATO-VALIDADO-SIN-DEPLOY.md).
- Auditorías obligatorias: `node scripts/react-import-audit.mjs`, `node scripts/src-layout-audit.mjs`, `node scripts/production-separation-audit.mjs` y, **después de build**, `node scripts/react-performance-budget.mjs`.
- La frontera `hooks/useLocalPhotoReadAccess.ts` es compartida por `GalleryThumbnail` y `ViewerPhotoSurface`. El motor escritor y los mismos datos siguen en `features/offline/`.
- Cualquier instrucción histórica que diga que `src/main.tsx` todavía existe o que hay cuatro importaciones cruzadas ya no describe el estado actual.

### Publicación posterior: Worker 557 (04-Nov-2026)

Se publicaron las dos correcciones Offline del [informe 39](https://github.com/Abnernoa97/havana-nice-cloud/blob/bf3078d2a52df79c07e81dcca12f8c45a7a56d79/00-PLAN-MAESTRO-HAVANA-CLOUD/39-OFFLINE-RETENCION-72H-CANDIDATO-VALIDADO-SIN-DEPLOY.md) sobre el **Worker 557** a las **20:45:07 UTC**, con rollback **543** disponible. El nombre del informe 39 corresponde a su fase histórica previa a la publicación; su sección final registra la situación actual. Cambios solo en `src/features/offline/engine.ts`, `src/features/offline/storage-persistence.ts`, `src/features/offline/useOfflineStoragePersistence.ts` y su único punto de integración en `src/app/App.tsx`; las demás incorporaciones son QA y documentación. No equivale a aprobación de retención física durante 72 h.

## Limpieza del enlace externo abandonado (04-Nov-2026)

El panel reservado, la ruta de estado y el lector correspondiente del Durable Object se retiraron de la PWA y el Worker. La prueba `tests/external-app-removal.test.mjs` impide reintroducirlos, sin modificar Drive personal, Offline, Android, SQLite, autenticación ni el Service Worker.


## Tanda APP B publicada · 20/80

`App.tsx` 6,014 → **5,907 líneas**. Propietarios nuevos y únicos: `services/auth-types.ts` (contratos+guard de miniaturas), `features/profile/useOnlineSessionVerification.ts` (revisión periódica de sesión), `features/profile/runLogin.ts` (login), `features/drive/refreshStorageQuotas.ts` (cuotas); mensajes puros y fecha de cuota en el servicio existente `catalog-conditional-version.ts`. `loadPrivateData` y `logout` siguen deliberadamente intactos en su único propietario de App para proteger el orden y los datos; no se creó nueva caché. [CI 41974640341](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41974640341) 2/2 SUCCESS; Worker 611 al 100 %, respaldo Worker 609. Ver [evidencia detallada, pasos 11–20](https://github.com/Abnernoa97/havana-nice-cloud/blob/eed07e7a7183b82b60477aa4bffcabe29095e543/00-PLAN-MAESTRO-HAVANA-CLOUD/42-PLAN-MAESTRO-APP-TSX-80.md).


## Tanda APP C publicada · 30/80

`App.tsx` 5,907 → **5,880 líneas**, desde el inicio 6,098 → 5,880. Los selectores puros de carpeta, medios visibles, búsqueda y drag reordenado viven en `features/gallery/catalog.ts`, con un único hook memoizado `features/gallery/useGalleryCatalogView.ts`; el hook preexistente `useGalleryVirtualWindow.ts` sigue siendo dueño de ventanas/scroll, sin listeners duplicados. Optimización O(F) de descendientes y O(F+orden) de drag frente a escaneos repetidos. [CI 41975922628](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41975922628) 2/2 SUCCESS (152/152 frontend, 131/131 extendidas); Worker **612** 100 %, rollback **611**. Ver [evidencia 21–30](https://github.com/Abnernoa97/havana-nice-cloud/blob/eed07e7a7183b82b60477aa4bffcabe29095e543/00-PLAN-MAESTRO-HAVANA-CLOUD/42-PLAN-MAESTRO-APP-TSX-80.md).


## Tanda APP D publicada · 40/80

`App.tsx` 5,880 → **5,753 líneas**. Reglas puras de historia en `components/navigation/history.ts`, único `popstate`; pinch de densidad en `features/gallery/useGalleryPinchDensity.ts`; un umbral compartido en `features/gallery/drag-runtime.ts`; clonación del ghost sin nuevas miniaturas. `features/gallery/catalog.ts` centraliza cálculos optimistas de mover/ordenar/conciliar carpetas; llamadas remotas y rollback quedan en App. [CI 41977324516](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41977324516) 2/2 SUCCESS (158/158 + 131/131); Worker **614** 100 %, respaldo **612**. Check físico Android/iPhone sigue pendiente, así como retención Offline 72h.


## Tanda APP E publicada · 50/80

`App.tsx` 5,753 → **5,446 líneas**. `features/media/runWebUploadBatch.ts` reúne el único flujo web de sesión/chunks/reintentos/registro/progreso/cuota, y `features/media/upload-math.ts` cálculos puros de concurrencia y fragmentos. `features/media/runMediaDownloads.ts` conserva puente Android + fallback web; `features/media/media-move.ts` centraliza proyección y reconciliación de movimiento, dejando en App bloqueo Offline, mutaciones, rollback y navegación. [CI 41979635855](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41979635855) 2/2 SUCCESS (171/171 + 131/131). Cloudflare Worker **616** al 100 %, respaldo **614**, sin tocar Android, backend, SW ni almacenamiento del usuario. QA real pendiente.


## Tanda APP F publicada · 60/80

`App.tsx` **5,446 → 5,289 líneas** (inicio 6,098). `features/trash/runTrashMutations.ts` contiene un solo transporte de envío a Papelera, restauración y eliminación definitiva; App sigue siendo dueño exclusivo del estado optimista, una sola cola, confirmaciones, rollback, autorizaciones y borrado de copias locales **solo con claves confirmadas**. `features/duplicates/scan-projections.ts` concentra cálculos puros y protección de mantener una copia; `features/ai/review-pure.ts` selecciona huellas pendientes sin lanzar análisis nuevo. [CI 41981408004](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41981408004) 2/2 SUCCESS (181/181 + 131/131). Worker **619** al 100 %, respaldo **616**. No se tocaron Android, Worker backend, Service Worker, archivos Drive ni caché Offline. QA física continúa pendiente.


## Tanda APP G publicada · 70/80

`App.tsx` **5,289 → 5,155 líneas** (inicio 6,098). El observador de `HavanaNativeUploads` y sus listeners/intervalo de 1 segundo residen en `features/media/useNativeUploadStatus.ts`; `NativeUploadBanner.tsx`, `NativeVideoDiagnosticDialog.tsx` y `features/offline/OfflineConnectionBanner.tsx` solo muestran el estado entregado por el único App. `features/drive/useDriveSetupState.ts` tiene los cinco callbacks de UI/OAuth, sin duplicar sync. `App.tsx` conserva el único estado de conexión, la sesión y la orquestación; aborta su sondeo de reconexión al limpiar el efecto, manteniendo las fotografías locales. Pruebas `tests/native-app-ui-boundaries.test.mjs`, `tests/app-offline-drive-contracts.test.mjs` y suites históricas. [CI 41983409167](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41983409167) **2/2 SUCCESS (181/181 + 131/131)**; Cloudflare Worker **623** 100 %, rollback **619**, build `5ed94780-0155-4976-9ff1-9d8fd9d36e63`. Sin tocar Android, Worker backend, Service Worker o almacenamiento privado. **QA física Samsung/iPhone 24/48/72 h pendiente**.


## Histórico: precorte APP H en `main` · 72/80 en código, sin deploy (SUPERADO)

Fuente `7c18849116c2829e00f47dd140cf80b68806a1c7`; [CI 41987220864](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41987220864) 2/2 SUCCESS (193/193+131/131), módulos sin dependencias cruzadas. `App.tsx` 4,918 líneas. Propietarios nuevos: `features/gallery/GalleryToolbar.tsx`, `features/viewer/ViewerPlaybackActions.tsx`, `app/ProfileOverview.tsx` (composición multi-feature en app, **no** dentro de `features/profile`), `features/trash/TrashGalleryHeader.tsx` y `TrashGalleryScreen.tsx`, `features/ai/AiOverviewCard.tsx`. Ocho archivos de tests nuevos ahora ejecutados por CI oficial; nunca afirmar que un test creado pero no listado en workflow se ejecutó. **Solo 73 y 74 se cierran del paquete H; 71,72,75 son parciales, 76–80 abiertos.** Producción Worker **623** al 100 %, respaldo **619**; no desplegar H incompleto. Ningún cambio de backend, Android 1.1.13, SW, datos Drive o cachés privadas; QA física pendiente.


## Final APP H · **80/80 PUBLICADO**, Worker 638

Fuente `e51d06bfd0f3591d4c31f70011aa46ff46c75256`, [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) **2/2 SUCCESS: 197/197 PWA + 131/131 extendidas**, cero candidatos sin uso o alcanzabilidad, auditoría de imports y ciclos superada. Worker **638** 100 % desde 2026-11-05 07:58:24 UTC; versión `a18c2e16-eb4f-4137-91ed-0ef3cddab32c`, deployment `4209c31d-d13f-405a-9d9a-e6e2411a8a2d`, rollback inmediato **623**. `App.tsx` **6,098 → 4,299 líneas**. Propietarios nuevos: `features/gallery/GalleryCollection.tsx`, `features/viewer/ViewerMediaCarousel.tsx`, `app/ProfileOverview.tsx`, `features/trash/TrashGalleryScreen.tsx`, `features/ai/AiModulesPanel.tsx` y `AiReviewScreen.tsx`, más sus cabeceras previas. Interacciones conservadas en coordinadores existentes y sin importar módulos internos de otras features. Android 1.1.13, SW, Google Drive y datos Offline privados intocados. **Pruebas en Samsung/iPhone y retención real 24/48/72 h NO realizadas**, tablero general sigue 24/30, React histórico 50/60 separado.

## AUDIO · estado histórico y auditoría de cierre (2026-11-10 UTC)

La funcionalidad actual incluye carpetas y subcarpetas virtuales, subida MP3
desde Chrome/PWA, reproducción privada con un único HTML5 `<audio>`,
arrastre a carpetas visibles y confirmación transaccional del movimiento.
Esta sección describe el corte de noviembre; las fases inferiores conservan su
cronología, no indican limitaciones actuales.

**Responsabilidades verificadas:**
- `App.tsx`: un solo historial `popstate`, acceso a AUDIO y estados de navegación.
- `CloudBottomDock.tsx` + `styles/gallery/unified-library.css`: barra inferior
  compartida y disposición de sus cuatro celdas. No importan el CSS interno de AUDIO.
- `AudioLibraryScreen.tsx`: pantalla, estados de carga, reproducción y
  coordinación de movimientos/subida. Carga `styles/audio/library.css`
  únicamente al abrir el módulo diferido.
- `AudioFoldersSection.tsx`: presentación de carpetas, sin llamadas de red.
- `useAudioFolderDrag.ts`: único dueño de gesto largo, ghost, hit-test,
  autoscroll y limpieza de captura/eventos. Un segundo dedo no cancela el primero.
- `mp3-upload.ts`, `audio-folders.ts`, `audio-move.ts` y `mp3-playback.ts`:
  transporte y rutas privados por función; ningún `fetch()` directo en la vista.
- `worker/audio-upload-policy.ts` y `worker/audio-folder-policy.ts`: políticas
  puras; `worker/index.ts` mantiene autenticación, rutas y toda persistencia DO.

**Resultado de la revisión estática:** siete archivos de implementación
en `src/features/audio/`, una hoja `styles/audio/library.css`,
32 clases `hnAudio*` con uso comprobado, sin selectores idénticos repetidos
dentro de esa hoja, un reproductor y un controlador de arrastre.
Las dos declaraciones `!important` del menú AUDIO se conservan: prevalecen
sobre reglas globales de Álbumes y no se deben quitar sin verificar la cascada.
No se han encontrado módulos AUDIO duplicados para sustituir o borrar.

**Sesiones de subida:** al completar un MP3, el servidor devuelve su registro
autoritativo, sin nueva lectura completa del catálogo. El Worker puede
revisar como máximo semanalmente metadatos de sesiones AUDIO incompletas con
más de 30 días. No elimina archivos, registros AUDIO completados, sesiones
recuperables con `remoteId` ni claves de galería/OPFS.

**Límites de verificación:** CI ejecuta compilación, auditorías y regresiones
sintéticas, no una prueba física completa de WebView/Chrome con MP3 reales.
La APK sigue sin selector nativo para MP3; se suben desde Chrome/PWA.
No se han modificado Service Worker, datos privados, cachés ni OPFS.
Los cambios en `main` no implican despliegue de Cloudflare.
Antes de aprobar producción: comprobar subida, reproducción, arrastre,
subcarpetas y Atrás en Chrome/PWA y reproducción/navegación en Android.

## AUDIO · primera fase (2026-11-09)

La sección AUDIO se añadió como pantalla de presentación independiente
(`src/features/audio/AudioLibraryScreen.tsx` y
`src/styles/audio/library.css`). El acceso aparece en la barra principal
`CloudBottomDock` sin duplicar ese navegador y utiliza el único `popstate`
de `App.tsx`. El indicador `hnAudio` del historial permite volver desde
Android/PWA; abrir otra carpeta lo cierra con las demás vistas transitorias.

**Nota histórica de esta primera fase:** todavía no habilitaba subida,
indexación ni reproducción; estas funciones se añadieron en las fases
siguientes. No modificó Worker, Android, datos Drive, OPFS, Service Worker,
fotografías, videos ni caché offline.

## AUDIO · fase 2: archivo MP3 vía Chrome/PWA (2026-11-09)

Primera operación real: subir **un MP3** usando el selector HTML de Chrome/PWA.
`features/audio/mp3-upload.ts` es el único transportador de audio del navegador.
No utiliza `runWebUploadBatch`, la galería, caché privada ni OPFS.

El Worker acepta `/api/audio/upload/session` y `/api/audio/upload/chunk`,
usando las sesiones reanudables originales de Drive y una etiqueta persistida
`category: 'audio'`. Se rechaza el cruce de claves de sesiones entre
`/api/google/upload/chunk` y AUDIO. La metadata MP3 se almacena en claves
`audio:` y `remote-audio:` en el Durable Object original, con transacción
idempotente; `GET /api/audio` lista solo esas claves. La galería
`/api/bootstrap`, `/api/media`, el barrido Google Drive y OPFS no consumen
estos registros. Un archivo no se transcodifica ni comprime.

La APK nativa actual sigue byte a byte intacta: muestra los audios archivados
pero para seleccionar un MP3 se debe usar Chrome/PWA. En esta segunda fase
todavía no se había implementado el reproductor (se añadió en la tercera);
audio offline, edición y eliminación siguen fuera del alcance.

Protección: GitHub CI principal y extendida, `tests/audio-pwa-upload.test.mjs`,
`tests/worker-audio-isolation.test.mjs`, validación de 7 bindings y
métodos de Durable Object, auditoría de hashes de `worker/index.ts`.

**Rendimiento:** el código React de AUDIO se carga de forma diferida al entrar en
AUDIO (`React.lazy` + `Suspense`), sin sumarlo al paquete JS inicial de
Álbumes. Los estilos de la barra inferior siguen disponibles desde el
arranque en `styles/gallery/unified-library.css`. Desde la separación del
10-Nov-2026, el CSS interno de AUDIO se importa únicamente al montar la
pantalla diferida `AudioLibraryScreen.tsx`.

## AUDIO · fase 3: reproducción privada y avance de MP3 (2026-11-09)

`src/features/audio/AudioLibraryScreen.tsx` utiliza **un único**
`<audio controls>` con `preload="none"`; tocar un registro ejecuta
`play()` dentro del gesto de usuario, al tocar de nuevo pausa, y los
controles HTML5 originales permiten avanzar/retroceder la posición.
Cambiar de canción pausa el sonido anterior, y VOLVER pausa el reproductor.

`worker/index.ts` expone solamente bajo sesión autenticada
`GET /api/audio/:audioKey/content`: lee la clave `audio:` del
Durable Object, busca su cuenta Drive asociada, solicita el original
a Google Drive con Authorization interna y reenvía el cuerpo por streaming.
Soporta rangos de un solo segmento (`Range: bytes=...`), respuesta 206,
`content-range`, 416 y detección de cuota de DO. Responde
`audio/mpeg`, `private, no-store, no-transform`, `nosniff` y
`Vary: Cookie`, sin usar `caches.default` ni OPFS.
No expone enlaces o tokens de Drive, ni altera `/api/media`.

La APK actual, selector de archivos, offline, OPFS, SW, fotos y videos siguen
intactos. La interfaz de AUDIO permanece lazy-loaded. Las nuevas
pruebas puras/de contrato están en `tests/audio-playback.test.mjs`.
La reproducción en Android WebView y Chrome requiere comprobación manual
con el MP3 real ya guardado por el usuario; las pruebas CI no validan codecs
o políticas de audio propias del dispositivo.

## AUDIO · carpetas y subcarpetas (fase 4, UX unificada)

En AUDIO se reutilizan los componentes comunes **CloudPlusMenu** y
**CloudCreateFolderSheet** (con entradas de compatibilidad para Álbumes): un solo botón flotante `+` permite crear una carpeta en
la ruta actual o seleccionar un MP3 en Chrome/PWA. No quedan barras ni
botones separados para añadir carpetas o subir audio. El reproductor
HTML5 sigue siendo único y exclusivamente para AUDIO.

`AudioFoldersSection.tsx` es un visor ligero de carpetas, sin
formularios ni peticiones propias. `AudioLibraryScreen.tsx` maneja
solo la lista y la reproducción, delegando las acciones al menú común.
Los cambios en `App.tsx` usan su único `popstate` para Atrás:
`hnAudioFolderKey`, `hnAudioPlus` y `hnAudioCreate` son estados
secundarios dentro de `hnAudio`. Abrir una carpeta y volver recupera
la ruta anterior; el álbum principal y su estado permanecen separados.

Carpetas y subcarpetas son **registros virtuales dentro de AUDIO**,
no carpetas físicas nuevas en Drive: `parentKey` es opcional para
mantener los registros anteriores. El índice transaccional
`audio-folder-name:` es único por carpeta padre; las antiguas claves
de nivel raíz continúan funcionando sin migraciones.
La subida de audio transmite `folderKey` al crear la sesión y verifica
que la carpeta exista en el espacio AUDIO, nunca en el catálogo de
fotos/videos. Los MP3 existentes permanecieron inicialmente en la raíz y los nuevos se
archivan en la carpeta donde se suben. El movimiento lógico llegó después
en la fase 5; no hay borrado ni sincronización masiva de MP3.

La selección de audio dentro de la APK nativa **sigue pendiente de
una actualización de Android**; la carga se realiza en Chrome/PWA.
Las carpetas y reproducción sí se muestran en ambas interfaces.
Se conserva intacto el Service Worker, cachés, OPFS, Android y toda
la galería. Las pruebas de AUDIO y la auditoría del Worker son
obligatorias antes de producción.

## AUDIO · gesto de arrastre a carpetas (fase 5)

La pantalla AUDIO reconoce **mantener pulsado un MP3 340 ms y
arrastrarlo sobre una carpeta**, igual que los archivos de Álbumes.
`src/features/audio/useAudioFolderDrag.ts` es el único dueño del gesto:
tap corto reproduce, desplazamiento mayor a 20 px antes de sostener
deja que el dedo haga scroll, y el arrastre real muestra un archivo
flotante, carpeta destacada, desplazamiento de borde y limpieza
de timers/listeners/captura al terminar o desmontarse.

El cliente `audio-move.ts` solo envía `POST /api/audio/move`
con credenciales de la sesión y `no-store`. El Worker requiere
autenticación y confirma AUDIO y destino `audio-folder:` en una
transacción. Solo cambia `folderKey`: no mueve ni duplica el archivo
físico en Drive, no altera identidad ni vinculación remota, y se
puede repetir de modo seguro. La UI aplica cambio inmediato y
revierte en caso de fallo. Jamás utiliza `/api/media/move` ni OPFS.

Android, SW, cachés, fotos y videos permanecen intactos. Este paso
no implementa movimientos de carpetas, audio offline ni subida
nativa. Se valida con `tests/audio-drag.test.mjs` y posteriormente
con la prueba manual del gesto real en Samsung.
