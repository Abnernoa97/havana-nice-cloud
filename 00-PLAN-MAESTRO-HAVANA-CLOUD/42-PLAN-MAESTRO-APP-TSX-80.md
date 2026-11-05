# HAVANA CLOUD · PLAN MAESTRO EXCLUSIVO `src/app/App.tsx` — 80 pasos / 8 publicaciones

**Fecha:** 05-Nov-2026. **Repositorio:** `Abnernoa97/havana-nice-cloud`. **Rama de trabajo y único código de aplicación:** `main`.
**Referencia inicial de código:** `6eb537fb48d3138202b8c33a4fd72017557164be`. **Fuente validada del corte A:** `59aa4651e9371497cf84df9f43182b00e5cc6134`. **Producción actual:** Worker **638** al 100 % (publicado 2026-11-05 07:58:24 UTC), rollback Worker **623**. Fuente ejecutable paquete H `e51d06bfd0f3591d4c31f70011aa46ff46c75256`; CI final [41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) 2/2 SUCCESS (197/197 + 131/131). Android instalado **1.1.13** NO se modifica.

> **Alcance estricto:** este plan es una ejecución técnica dependiente del [tablero de auditoría general](40-TABLERO-AUDITORIA-GENERAL.md) y del [contrato de arquitectura React](../src/ARCHITECTURE.md), **no un segundo proyecto ni una nueva app**. El contador `80/80` es exclusivo de esta nueva etapa: no altera el `24/30` general ni el `50/60` de React previo. No contar planificación como depuración realizada.

## 1. Radiografía comprobada del archivo original

| Indicador de `src/app/App.tsx` | Valor al comenzar |
|---|---:|
| Líneas físicas | **6,098**, no 12,098 |
| Caracteres | 239,368 |
| Importaciones `import` | 77 |
| Funciones declaradas dentro de App (2 espacios, funciones nombradas) | 79 |
| Estados directos `useState` | 40 |
| Refs directas `useRef` | 41 |
| Efectos directos `useEffect` | 47 |
| Memos directos `useMemo` | 10 |
| Callbacks directos `useCallback` | 5 |
| Inicio del render JSX principal | Línea 4,380 |
| JSX hasta cierre del archivo | Aproximadamente 1,719 líneas |
| CI de base | [41967267882](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41967267882), dos trabajos SUCCESS |

**Interpretación:** estas cifras reflejan patrones directos de ese archivo, no todos los hooks o funciones anidadas. Una función larga no es automáticamente código muerto; un bloque repetido puede tener efectos diferentes. No borrar nada por semejanza visual o por bajar una cifra de líneas.

**Diagnóstico:** la base actual es funcional y ya separó GalleryGrid, hooks de IA/Visor/Offline/Drive/Papelera y utilidades. Sin embargo, `App.tsx` sigue coordinando demasiadas áreas, contiene unos 79 handlers/funciones nombrados y render de varias pantallas. La meta es que `App.tsx` sea **orquestador legible y pequeño**, no un archivo vacío con miles de líneas copiadas a una nueva supercarpeta. Objetivo orientativo final de **~800–1,500 líneas si la equivalencia lo permite**; NO es compromiso ni requisito para publicar. Importa más eliminar responsabilidades impropias que ocultar líneas.

## 2. Estructura destino (reutilizar primero; no crear carpetas vacías)

```text
src/
  app/
    main.tsx                       # punto único de arranque EXISTENTE
    App.tsx                        # solo orquestación, vistas y wiring mínimos
  components/
    common/                        # UI compartida EXISTENTE
    navigation/
      history.ts                   # propietario de decisiones de Atrás EXISTENTE
  features/
    gallery/                       # catálogo, álbumes, selección, drag, cálculos y vistas
    viewer/                        # foto, vídeo, controles y ciclo de visor
    profile/                       # perfil, cuotas, acceso, logout e instalación
    trash/                         # estado, restauración, confirmación y limpieza
    media/                         # subidas, descargas y transporte por archivo
    ai/                            # análisis, índice y presentación
    duplicates/                    # grupos y análisis solicitado
    offline/                       # UN único motor/recibos/caché preexistente
    drive/                         # UN coordinador y UN cliente Drive existente
  hooks/                            # únicamente hooks realmente transversales
  services/                         # contratos, API y utilidades compartidas
  styles/                           # mantener CSS y orden One UI existentes
```

**Prohibido:** reconstruir la aplicación, una segunda raíz React, segundo `Service Worker`, nuevos motores de sincronización, archivos `App2.tsx`/`legacy.tsx`, carpetas `old/` o reexports temporales. Un handler vive con **un propietario**. Los componentes visuales no hacen llamadas inesperadas a Google Drive ni tocan el caché. Los datos y las operaciones destructivas quedan protegidos. 

## 3. Mecánica fija: ocho cortes de 10 verificaciones

- **Cada paso:** modificación real o comprobación con evidencia reproducible, archivo/commit, prueba de regresión y estado `PENDIENTE / EN CURSO / CERRADO / BLOQUEADO`. Si no hubo cambio útil, no fabricar avance.
- **Cada décimo paso (10,20,…,80):** compilación TypeScript PWA/Worker, suite completa, auditoría de importaciones/ciclos/propietarios y navegador Chrome sintético. Comprobar que no haya cambios accidentales en Android 1.1.13, Worker/Durable Objects, `public/sw.js`, CSS o claves Offline. Registrar versión candidata, respaldo y diff; promover **una versión completa al 100 %** (sin porcentajes mezclados de assets React) y verificar Cloudflare. Si la compuerta falla, corregir y repetir; no mentir diciendo PUBLICADO. Los pasos se siguen acumulando solo después del corte seguro.
- **Confirmación de uso real:** prueba corta de Galería, foto, vídeo, Atrás, Perfil, Papelera y Offline cuando el usuario pueda; no equivale a certificar retención 72h. No forzar espera de 72 horas como condición automática de cada lote que no toca formato de caché, sin silenciar los riesgos pendientes.
- **Rollback:** conservar siempre versión previa verificada y la posibilidad de volver. No limpiar caches de teléfonos, no reinstalar nativo, no alterar fotos originales, tokens, permisos ni HAVANA NICE V2.
- **Salida de etapa:** inventario de propietarios y diff final, módulos nuevos con importaciones sanas, **ninguna lógica repetida o muerta que esté demostrada por auditoría**, código más legible y suite verde. Prohibido afirmar ausencia absoluta de bugs o de código muerto por el solo tamaño.

## 4. Checklist único de esta etapa

**Estado actualizado:** **80/80 · Paquetes A–H publicados**. Worker **638** al 100 %, rollback **623**. QA física en teléfonos y retención Offline aún separadas y pendientes. La auditoría general sigue en 24/30 y la QA física de Offline 72 horas continúa pendiente.

### Paquete A · 01–10 — A · Mapa exacto y primeras extracciones seguras

**Zona de intervención:** App entero, especialmente contratos, utilidades y derivaciones locales. **Estado:** **10/10 · PUBLICADO Worker 609** (CI 41972524576; rollback 607).

- [x] **01.** Fijar el punto de partida publicado: Worker 607, SHA fuente, pruebas, rollback 568 y Android 1.1.13; prohibir trabajar sobre otra app.
- [x] **02.** Inventariar las 77 importaciones: dueño, módulo, uso real, circularidad y dependencias de alto riesgo; retirar solo las innecesarias demostrables.
- [x] **03.** Registrar las 79 funciones declaradas en App con rango, responsable, efectos secundarios, retornos, clientes y llamadas.
- [x] **04.** Mapear 40 estados directos, 41 refs directas, efectos y relaciones entre ellos; determinar cuáles son realmente de App y cuáles pertenecen a un feature.
- [x] **05.** Mapear los 47 useEffect directos: disparadores, temporizadores, listeners, cancelaciones, limpieza y dependencia de la sesión.
- [x] **06.** Auditar el bloque de render (aprox. líneas 4380–6098) por secciones, props, callbacks y JSX que pertenece a componentes existentes.
- [x] **07.** Extraer la primera utilidad determinista segura a su feature existente, o demostrar en CI que no hay candidata sin duplicar lógica.
- [x] **08.** Unificar una repetición verificable de presentador o regla de selección sin cambiar orden de estados ni eventos.
- [x] **09.** Extraer una segunda responsabilidad pura independiente y añadir pruebas de equivalencia antes/después; evitar nuevos hooks cuando no sean necesarios.
- [x] **10.** CI completa, auditor de importaciones, prueba de pantallas y datos sintéticos, revisión del diff; PUBLICAR CORTE 10/80 al 100 % solo si pasa la compuerta; registrar versión y rollback.

**Compuerta 10 SUPERADA:** [CI 41972524576](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41972524576) **2/2 SUCCESS**, **143/143** tests PWA y **131/131** extendidos; Cloudflare **Worker 609** UUID `39fdfdfd-2d4a-4290-8b7d-a9b545936bc1`, deployment `d4bf07c0-6ca6-46f0-a942-618694f79532` al **100 %**, rollback **607**. Publicado 05-Nov-2026 05:14:42 UTC. Riesgos físicos previos permanecen registrados.

### Paquete B · 11–20 — B · Sesiones, autenticación y datos privados

**Zona de intervención:** App aprox. líneas 85–240, 965–1168, 2102–2139, 4292–4379. **Estado:** **10/10 · PUBLICADO Worker 611**, CI 41974640341 2/2 SUCCESS, rollback Worker 609.

- [x] **11.** Revisar y centralizar tipos de autenticación, estado de Google y señales de sesión en archivos ya existentes o contratos de services.
- [x] **12.** Separar del componente el cálculo puro de permisos de lectura local y autorización del catálogo, sin anticipar acceso sin sesión.
- [x] **13.** Consolidar la política de verificación de sesión y su backoff conservando la cadencia, la revocación y el mismo número de peticiones.
- [x] **14.** Aislar las transiciones de sesión/Offline en un único propietario; no limpiar IndexedDB ni Cache Storage al mover estados.
- [x] **15.** Auditar el resultado /api/bootstrap 200/304, catálogos parciales y recuperación únicamente autorizada; pruebas 200/304/401/offline.
- [x] **16.** Extraer, si es seguro, la coordinación de lectura de catálogo verificado sin crear otro cliente de datos ni una segunda caché.
- [x] **17.** Aislar la obtención/actualización de cuotas sin duplicar consultas ni modificar Durable Objects.
- [x] **18.** Limpiar la presentación y manejo de errores de login sin crear contraseñas, usuarios ni pantallas nuevas.
- [x] **19.** Auditar la frontera de cierre de sesión y limpieza de UI; **conservar íntegra la operación destructiva de cierre** si moverla introduce riesgos para fotografías o caché local. Estado: revisado; se mantiene su orden y propietario original, sin simular una extracción.
- [x] **20.** CI+smoke de login/logout/caducidad/reconexión/Offline; PUBLICAR CORTE 20/80 si pasa; registrar respaldo.

**Compuerta 20 SUPERADA:** [CI 41974640341](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41974640341) **2/2 SUCCESS**: **148/148 app** + **131/131 extendidas**; Cloudflare build `1d2e6feb-6870-4646-9b12-9ac0bf6c114d` SUCCESS, fuente exacta `25f4a7402678ebbb5f11448988c2725bfa3fd58d`; Worker **611** UUID `c26d5813-b0aa-4a3f-8fef-ab066228de3e`, deployment `8c805077-6512-43a7-affb-efa1ddc2a5c3` al 100 %, rollback Worker **609**.

### Paquete C · 21–30 — C · Catálogo, álbumes y cálculos de galería

**Zona de intervención:** App aprox. 1904–2099; catálogo/carpetas/miniaturas. **Estado:** **10/10 · PUBLICADO Worker 612**, CI 41975922628 2/2 SUCCESS, rollback Worker 611.

- [x] **21.** Definir el flujo único del catálogo desde loadPrivateData hasta GalleryGrid y sus dependencias de cuenta/carpeta.
- [x] **22.** Separar selectores puros de carpeta actual, carpetas hijas y medios visibles reutilizando features/gallery/catalog.ts.
- [x] **23.** Validar el cálculo de portadas ya extraído en el paquete A (NO volver a contarlo como extracción nueva); conservar máximo de miniaturas, herencia de subcarpetas y propietario único en `features/gallery/catalog.ts`.
- [x] **24.** Auditar rutas y estadísticas previamente extraídas en A; optimizar recorridos de descendientes con índice de hijos O(F) y probar árbol de 3,000 niveles, ciclos y orden BFS sin duplicar funciones.
- [x] **25.** Consolidar ordenación y actualización inmutable de carpetas sin modificar la prioridad que ya utiliza la UI.
- [x] **26.** Centralizar filtrado y búsqueda visual en selector puro sin descargar miniaturas nuevas al buscar.
- [x] **27.** Revisar la virtualización: un único hook para ventanas, medición, scroll y limpieza; conservar la pausa durante arrastre.
- [x] **28.** Eliminar el patrón de búsqueda de carpetas O(F×orden) en drag, reemplazándolo por índice de primera coincidencia, y medir selectores sintéticos sin imponer límites de tiempo frágiles; conservar comportamiento exacto.
- [x] **29.** Probar bibliotecas sintéticas pequeñas/grandes, álbumes anidados, cuatro densidades y cero desbordamiento horizontal.
- [x] **30.** CI+comparación One UI y rendimiento sintético; PUBLICAR CORTE 30/80 tras pruebas y registrar rollback.

**Compuerta 30 SUPERADA:** [CI 41975922628](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41975922628) **2/2 SUCCESS**, **152/152 tests app** + **131/131 extendidos**. Build Cloudflare `00730fb6-4b79-4e02-963b-350470ab9791` SUCCESS del SHA `ab1139d1cd60230cc02aac0bdc3b639c7dacb802`; Worker **612** UUID `34439c6b-fc7f-430b-b8fa-6a9cdd4052ed`, deployment `ad64f7e2-4ba7-4ea6-9967-bf7d722fbacd` al **100 %**, rollback Worker **611**.

### Paquete D · 31–40 — D · Navegación, gestos y carpetas

**Zona de intervención:** App aprox. 1235–1655, 2449–3405, 3851–3956. **Estado:** **10/10 · PUBLICADO Worker 614**, [CI 41977324516](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41977324516) 2/2 SUCCESS, respaldo Worker 612.

- [x] **31.** Inventariar todos los marcadores history.state y asignar un solo generador de transición en components/navigation/history.ts.
- [x] **32.** Consolidar cierre de capas y botón Atrás sin agregar otro popstate ni romper Android WebView.
- [x] **33.** Separar el gesto pinch-to-zoom/densidad de Galería en hook propio solo si puede mantener mismo control y orden de efectos.
- [x] **34.** Auditar selección/pulsación larga; compartir el cálculo puro de desplazamiento y preservar los mismos propietarios de eventos, umbrales, temporizadores y limpieza, sin introducir otro handler paralelo.
- [x] **35.** Verificar el propietario preexistente `renderMediaDragFrame` en Galería y el único rAF de App; sustituir geometría de movimiento duplicada sin mover ni duplicar el flujo de mutaciones.
- [x] **36.** Verificar propietario preexistente `renderFolderDragFrame`, ordenamiento y captura del puntero; trasladar la clonación de cubierta al runtime DOM puro, sin segundo lector de miniaturas ni listeners nuevos.
- [x] **37.** Extraer selectores puros de movimiento, orden y agrupación de carpetas; conservar acciones de servidor, renombrado, confirmaciones y rollback optimista originales como un único propietario en App.
- [x] **38.** Revisar propiedad única de `popstate`, cierre de capas, captura/liberación de puntero, rAF y listeners de arrastre; probar transiciones sintéticas sin introducir nuevos listeners. Validación física Android sigue pendiente.
- [x] **39.** Ejecutar Chromium sintético móvil/escritorio con navegación, modos y gestos; documentar checklist de Android/iPhone **sin afirmar prueba física** (Atrás, visor, pinch, drag, cancelación, iconos y menús).
- [x] **40.** CI+smoke de Atrás, pulsación larga, selección, carpeta y drag; PUBLICAR CORTE 40/80 si pasa.

**Compuerta 40 SUPERADA:** [CI 41977324516](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41977324516) **2/2 SUCCESS**, **158/158 app** + **131/131 extendidas**, Chromium 390/1280 px. Build Cloudflare `4eecb82f-99f4-4f58-a668-8da8c235145f` SUCCESS de código `b0368645ab2fe77b85b558a25fb928408bc86a81`; Worker **614** UUID `0310ba96-488f-4830-a796-c2d0def41bfe`, deployment `4340016f-ce72-42ee-bc7b-24a35b6e09dc` al **100 %**, respaldo **612**.

### Paquete E · 41–50 — E · Subidas, descargas y mutaciones

**Zona de intervención:** App aprox. 2140–2448, 3446–3542 y 3751–3850. **Estado:** **10/10 · PUBLICADO Worker 616**, [CI 41979635855](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41979635855) 2/2 SUCCESS, respaldo 614.

- [x] **41.** Mapear uploadFiles: validaciones, límites, progreso, cancelación, tiempos, reintentos y dependencias de cuentas.
- [x] **42.** Trasladar a `features/media/upload-math.ts` reglas puras de tamaño de bloque y concurrencia; preservar el envío original del nombre, MIME y carpeta sin inventar nuevas restricciones de archivo ni cambiar `media-utilities`.
- [x] **43.** Extraer las cuentas puras de bytes y porcentaje a `upload-math.ts`, dejando en el mismo único coordinador `updateOverallProgress`, sus mensajes, referencias y secuencia de progreso.
- [x] **44.** Trasladar el coordinador completo de subida web por archivo y lote a `features/media/runWebUploadBatch.ts`, dejando en App solo la puerta Offline, control de subida activa, comprobación de cuentas y llamada. **Subida nativa Android no se mueve**.
- [x] **45.** Conservar cuatro intentos de fragmentos, AbortController 60s, reintento lineal, reanudación por offset, registro final y mensajes de error; probar HTTP 401/413, fragmento 503 y registro remoto agotado sin éxito falso. No se introduce una segunda cola ni nuevo AbortController global.
- [x] **46.** Extraer a `features/media/runMediaDownloads.ts` la elección nativa Android / fallback web y el escalonado 180ms; App mantiene acción visual y borrado de selección; sin petición adicional a Drive.
- [x] **47.** Extraer solo `previewMediaMove` y `reconcileMediaRecords` a `features/media/media-move.ts`; App conserva el bloqueo Offline, la autorización, el POST, los mensajes, la navegación y rollback originales. No introducir un coordinador de movimiento paralelo.
- [x] **48.** Verificar y reutilizar `services/mutation-client.ts` existente como único transporte de mover archivos; dejar intactos los controles y políticas propias de papelera, restauración y eliminación definitiva. **Sin nuevo cliente ni endpoints**.
- [x] **49.** Probar límites de fragmentos y concurrencia foto/video, progreso en bytes, errores HTTP 401/413/503, mismo offset tras reintento, registro exhausto y fallback de descarga con datos sintéticos; comprobar que App conserva la guarda de clic/subida en curso. No se hizo subida real ni prueba con cuentas privadas.
- [x] **50.** CI+smoke de subir/descargar/mover/abortos; PUBLICAR CORTE 50/80 tras garantías de Drive/Offline.

**Compuerta 50 SUPERADA:** [CI 41979635855](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41979635855), **2/2 SUCCESS**, **171/171 app + 131/131 extendidas**, Chromium 390/1280 px. Cloudflare build `aaab2470-3160-4245-aa1e-e121e18670e4` SUCCESS del código `2cb2c4a78b50017af4ff729bd10c7fd19d4e1ee3`; versión **Worker 616** UUID `c0da90e2-fd5b-4349-a1a9-e73fdece333a` deployment `e062c630-b7c7-4fac-98c9-70e81de6064c`, **100 %**, rollback **614**. Cambios posteriores de GitHub a `2cb2` solo a tests y workflow, comprobados con compare API.

### Paquete F · 51–60 — F · Papelera, duplicados e inteligencia visual

**Zona de intervención:** App aprox. 450–964, 1505–1604, 3503–3750 y JSX asociado. **Estado:** **10/10 · PUBLICADO Worker 619**, [CI 41981408004](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41981408004) 2/2 SUCCESS, respaldo 616.

- [x] **51.** Inventariar mutaciones de Papelera y protección contra borrado irreversible; definir la frontera de cada comando.
- [x] **52.** Extraer a `features/trash/runTrashMutations.ts` el transporte del envío a Papelera sin crear una segunda cola. App conserva sus refs de serialización, bloqueos, confirmación y rollback; no equivale a mover el coordinador de estado completo.
- [x] **53.** Extraer únicamente la solicitud/remapeo de acuses de restauración a `runTrashRestoreWrites`; el estado optimista, la devolución de fallos, relectura y rollback permanecen en App y en `prependMissingTrashItems`.
- [x] **54.** Extraer exclusivamente `runConfirmedTrashDeleteWrites`; confirmación, fotos originales, espera de sincronización, limpieza exclusiva de copias Offline confirmadas y recálculo de cuotas continúan en App. No hay una segunda función destructiva sin confirmación.
- [x] **55.** Auditar y conservar los estados **separados** de Papelera (`useTrashState`) y selección Galería/IA; reutilizar solo el toggle puro existente `toggleSelectedKey` sin mover gestos ni fusionar confirmaciones de borrado.
- [x] **56.** Extraer cálculos puros de grupos de duplicados y copia protegida a `features/duplicates/scan-projections.ts`. Conservar `loadDuplicateGroups` como único coordinador de escaneo manual, sin checksum añadido en arranque o navegación.
- [x] **57.** Extraer selección de huellas pendientes y filtro calidad a `features/ai/review-pure.ts`. **No mover** `runAiVisualScan`, workers, lectura de miniaturas o guardado de huellas para evitar un segundo motor y análisis incidental.
- [x] **58.** Unificar únicamente los selectores puros de mantener copia exacta y conservar una foto similar; dejar independientes los handlers de confirmación, revisión y limpieza de interfaz.
- [x] **59.** Probar en CI 25+2 claves, acuses parciales/malformados, fallo de red, restauración fallida, eliminación definitiva sin falso éxito, listas vacías, protección de copia duplicada y selección de huellas manual. Pruebas sintéticas; no borrar archivos reales.
- [x] **60.** CI+smoke de Papelera/IA/Duplicados; PUBLICAR CORTE 60/80 únicamente tras verificación de operaciones destructivas.

**Compuerta 60 SUPERADA:** [CI 41981408004](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41981408004) **2/2 SUCCESS**, **181/181 PWA** + **131/131 extendidas**; build Cloudflare `94d9f893-cd85-4ed4-9273-182c7489cef7` SUCCESS del código `0146d25cdd1a36964caa87e89e2c1ac83875e052` (comprobado que los tres commits posteriores solo cambian tests/workflow); Worker **619** UUID `2354d260-47e2-48d4-9d88-25abd840d9ac`, deployment `f4884b5c-4eab-475b-af33-150e3b450bd5` al **100 %**, rollback **616**.

### Paquete G · 61–70 — G · Offline, Drive y señales Android

**Zona de intervención:** App aprox. 1654–1903, 3957–4291 y sus pantallas. **Estado:** **10/10 · PUBLICADO Worker 623**, [CI 41983409167](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41983409167) 2/2 SUCCESS, rollback 619.

- [x] **61.** Verificar que runPhotoSync siga siendo un único coordinador y features/offline/engine.ts el único escritor/pruner.
- [x] **62.** Extraer únicamente el estado/presentación residual de Offline en App sin alterar los recibos, revisiones ni claves locales.
- [x] **63.** Unificar actualización de estado Offline/errores de lectura con un solo propietario y limpieza de AbortController.
- [x] **64.** Verificar que runDriveSync siga siendo un único coordinador y fetchSyncPage el único transporte; eliminar llamadas redundantes demostradas.
- [x] **65.** Separar la presentación/control de cuentas Drive, OAuth y sincronización automática sin modificar los tokens ni backend.
- [x] **66.** Revisar listeners de visibility/online/offline y su limpieza; mantener protección contra auto-sync durante IA/subidas.
- [x] **67.** Encapsular estado de subida nativa Android de forma que PWA y WebView usen exactamente las mismas señales originales.
- [x] **68.** Revisar diagnósticos de vídeo nativo y fallback web sin alterar código Android ni abrir reproducción duplicada.
- [x] **69.** Probar recuperación de red, catálogo desactualizado, pausa/reanudación, Wi-Fi, almacenamiento y sesión en QA sintética.
- [x] **70.** CI+smoke de sincronización Offline/Drive/Android-WebView; PUBLICAR CORTE 70/80 si pasa, sin borrar copias locales.

**Compuerta 70 SUPERADA:** [CI 41983409167](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41983409167) **2/2 SUCCESS, 181/181 app + 131/131 extendidas**, pruebas sintéticas Chromium 5/5 y galería 390/1280 px, build Cloudflare `5ed94780-0155-4976-9ff1-9d8fd9d36e63` SUCCESS del código `fbda4b4b8bf4b321b3ee743b87e4ce2c2db15690`. Worker **623** al **100 %**, versión `2f99e256-0751-4d4a-9c9f-df383415f408`, deployment `590e0a88-ecbd-4efc-90c8-4aa4b8ed1512` desde **05-Nov-2026 06:57:48 UTC**, rollback **619**. QA física y retención real 24/48/72h siguen abiertas.

### Paquete H · 71–80 — H · Composición final, legibilidad y cierre de App

**Zona de intervención:** JSX principal, App como coordinador y QA final. **Estado: 10/10 PUBLICADO**. Fuente `e51d06bfd0f3591d4c31f70011aa46ff46c75256`, [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) 2/2 SUCCESS, **197/197 app + 131/131 extendidas**, cero candidatos TS sin usar. Worker **638** al 100 %, respaldo **623**. La QA física se registró explícitamente como **NO PROBADA**, sin confundirla con aceptación real.

- [x] **71.** Separar el render de la pantalla principal de Galería en contenedor legible reutilizando GalleryGrid y componentes existentes.
- [x] **72.** Separar el render de Visor/detalles en componente conectado por props explícitas sin duplicar los estados de visor.
- [x] **73.** Separar el render de Perfil y Drive/Offline a sus componentes ya existentes, con navegación y autorización intactas.
- [x] **74.** Separar render de Papelera y confirmaciones sin mover lógica destructiva al JSX ni perder accesibilidad.
- [x] **75.** Separar render de IA, búsquedas y duplicados en paneles con contratos mínimos de props.
- [x] **76.** Reducir App a composición superior, hooks/coordinadores únicos y handlers indispensables; medir líneas y complejidad sin imponer cuota artificial.
- [x] **77.** Auditar de nuevo todos los archivos alcanzables, imports cruzados, exportaciones, dependencias, listeners, estados y lógica repetida; resolver solo hallazgos demostrados.
- [x] **78.** Ejecutar suites de regresión, Chromium 390/1280, accesibilidad básica, memoria/tiempos sintéticos y comparación con Worker 607.
- [x] **79.** Verificar en dispositivos reales lo que sea accesible: navegación, vídeo, Offline, carga, papelera y estabilidad sin borrar datos; registrar explícitamente cualquier punto no probado.
- [x] **80.** CI final, inventario actualizado, respaldo disponible y PUBLICAR CORTE 80/80 si todo lo exigible pasa; mantener aceptación física separada en tablero general.

**Compuerta 80 SUPERADA:** CI 41990696292 SUCCESS; Worker **638**, versión `a18c2e16-eb4f-4137-91ed-0ef3cddab32c`, deployment `4209c31d-d13f-405a-9d9a-e6e2411a8a2d` 100 % y rollback **623** confirmado. Sin certificación física.

## 5. Registro de cortes de publicación

| Paquete | Pasos | Estado inicial | Versión y rollback al cerrar |
|---|---:|---|---|
| A | 1–10 | **10/10 · PUBLICADO** | Worker **609** al 100 %, deployment `d4bf07c0-6ca6-46f0-a942-618694f79532`, rollback **607**, [CI 41972524576](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41972524576) |
| B | 11–20 | **10/10 · PUBLICADO** | Worker **611** al 100 %, [CI 41974640341](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41974640341) 2/2 SUCCESS · rollback **609** |
| C | 21–30 | **10/10 · PUBLICADO** | Worker **612** al 100 %, [CI 41975922628](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41975922628), 2/2 SUCCESS · rollback **611** |
| D | 31–40 | **10/10 · PUBLICADO** | Worker **614** 100 %, [CI 41977324516](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41977324516) 2/2 SUCCESS · rollback **612** |
| E | 41–50 | **10/10 · PUBLICADO** | Worker **616** 100 %, [CI 41979635855](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41979635855) SUCCESS, rollback **614** |
| F | 51–60 | **10/10 · PUBLICADO** | Worker **619** al 100 %, [CI 41981408004](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41981408004) 2/2 SUCCESS, rollback **616** |
| G | 61–70 | **10/10 · PUBLICADO** | Worker **623** al 100 %, [CI 41983409167](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41983409167) 2/2 SUCCESS, rollback **619** |
| H | 71–80 | **10/10 · PUBLICADO** | Worker **638** 100 %, [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) 2/2 SUCCESS (197/197 + 131/131), rollback **623**. QA real aún pendiente. |

**Base histórica anterior al plan (NO es un corte de estos 80 pasos):** Worker **607** `75e87fcb-e0d5-43e9-a327-4ea988e1735d`, deployment `486f1c07-1b86-46a9-8671-ac279d8249f1`, rollback histórico **568**. Para **este corte nuevo**, Worker 609 tiene como respaldo 607. Este archivo se actualiza con evidencia por tanda, no mediante documentos nuevos.

## 6. Próximo trabajo autorizado

**Plan estructural APP 80/80 COMPLETO Y PUBLICADO.** Próxima fase independiente: auditoría general 24/30 y pruebas físicas Samsung/iPhone de navegación, vídeo, papelera y retención Offline de 24/48/72 horas. No reconstruir App desde cero ni asegurar que esas pruebas de dispositivo ya pasaron.


## 7. Evidencias reales del paquete A · 10/10 publicado

### A1–A6 · Auditoría del código antes de extraer

- **#01 Base protegida:** primera lectura de `main` `77197ad2`, referencia productiva Worker **607**, rollback **568**. Android 1.1.13 y HAVANA NICE V2 no participaron; después del corte, Worker **609** y respaldo **607**.
- **#02 Imports:** **77 declaraciones de importación** repartidas entre React (2), `features/gallery` (18), `services` (10), IA (8), Perfil (7), Visor (7), Drive (6), Offline (5), Papelera (5), Media (3), navegación (2), Duplicados (2), pública (1) y componente común (1). Se mantuvieron las rutas canónicas, sin crear un barrel ni un segundo App; se revisan con el import-graph automático.
- **#03 Funciones:** **79 funciones nombradas** al empezar; **76 después de extraer 3 funciones nombradas** de la Galería (descendientes, estadísticas, presentación de rutas) y el selector `useMemo` de portadas. Propietarios principales: IA/duplicados, sesiones/lectura verificada, subidas, gestos y arrastre de fotos, carpetas/álbumes, papelera/mutaciones, navegación, sincronización Drive, Offline y diagnóstico Android. Referencias de ubicación original: IA ~723–964, login/carga ~2102–2448, gestos/álbumes ~2449–3407, papelera y navegación ~3503–3956, Drive/Offline ~3962–4292; los rangos cambian al extraer.
- **#04 Estado y refs:** **40 `useState` y 41 `useRef` directos**. Estado de sesión y acceso (`auth`, `offlineMode`, `onlineCatalogVerified`, `awaitingOnlineSession`, `password`), catálogo/vistas (`folders`, `mediaItems`, `currentFolderKey`, `gallerySearch`, selección y menús), acciones de carpeta/medios, cuotas/Drive y puentes Android. Refs de arrastre, punteros y rAF se concentran en gestos; refs de bloqueo/sesión en `privateDataReadVersionRef`, `driveSyncInFlightRef`, `foregroundSyncBaselineReadyRef`, `quotaRefreshInFlightRef` y similares. No se alteró el orden de hooks.
- **#05 Efectos:** **47 `useEffect` directos**. Se identificaron **25 efectos** en el tramo de historial/capas (líneas iniciales ~1389–1652), con un solo listener `popstate` principal y otros efectos `pushState`; su siguiente destino es navegación (paquete D), **NO se consolidaron ahora**. También hay efectos de sesión, arranque, cuota, visor, estado Android, sincronización Drive automática, preparación Offline y reconexión. Donde hay listeners/intervalos/rAF se comprobó la existencia de sus limpiezas; no se añadió ninguno en el paquete A. La equivalencia física Android sigue pendiente de probar.
- **#06 JSX:** render principal empezaba ~línea **4380** (antes) y ahora ~línea **4296**. Propietarios visibles identificados: shell/Galería ~4295–4779; Visor ~4780–5038; Centro IA y búsqueda semántica ~5038–5712; Perfil/Drive/Offline ~5712–5987; Papelera y confirmaciones ~5948–6014. La prioridad de la extracción visual es paquete H: no se movió JSX para la primera publicación.

### A7–A9 · Depuración concreta, no una simulación

- **#07:** `getFolderDescendantKeys` y `getFolderStats` salieron de `App.tsx` hacia el **dueño existente** `src/features/gallery/catalog.ts`. Conservan recorrido, exclusión de carpeta `null`, bytes y conteo de descendientes. Pruebas de catálogo anidado, carpeta ausente y ausencia de mutación.
- **#08:** se detectó que `folderDisplayPath` **sí era utilizado** por `MoveMediaSheet` y `FolderActionSheet` como callback; **NO se borró**. Su recorrido puro de padres pasó a `src/features/gallery/paths.ts`, compartido con `buildFolderPath` y `buildDriveLocation`; `App.tsx` conserva solo un adaptador de una línea. Pruebas de rutas de Drive, álbumes anidados, ausencia de padre y ciclos.
- **#09:** cálculo `albumCoverIndex` movido a `buildAlbumCoverIndex` en `features/gallery/catalog.ts`, con el mismo `useMemo` en App, máximos de **4 portadas** y protección de ciclos; pruebas del orden por fecha, portadas heredadas y cantidades. No se añadieron solicitudes a Drive.
- **Reducción comprobada:** `App.tsx` de **6,098 a 6,014 líneas**, `–84` netas. El nuevo código útil está en los módulos existentes; la cifra por sí sola no implica aceleración ni prueba ausencia absoluta de duplicación.

### A10 · Verificación, incidentes y publicación

- **CI aprobada:** [GitHub Actions 41972524576](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41972524576), commit ejecutable/test **`59aa4651e9371497cf84df9f43182b00e5cc6134`**, **2/2 SUCCESS**, **143/143 pruebas frontend** y **131/131 extendidas**. Incluyó TypeScript PWA/Worker, auditoría de imports, React synthetic Chrome y CSS, contrato Android/Worker/SW y compilación.
- **Incidencias detectadas y corregidas ANTES de publicar:** una primera extracción de portadas dejó un cierre de `useMemo` en el módulo nuevo; el primer CI falló y se corrigió. La segunda ejecución detectó que el callback `folderDisplayPath` se seguía usando en JSX: se conservó con propietario puro y adaptador. Luego una aserción histórica esperaba el helper antiguo en App: se actualizó el test para exigir su propietario correcto. Las ejecuciones fallidas no se presentan como aprobadas; la publicación utiliza únicamente la **última CI verde**.
- **Revisión Cloudflare prepublicación:** Worker **607** activa al 100 %, candidata **609** cargada posteriormente a los cambios de código, mismos bindings, Durable Objects y ajustes de assets/compatibilidad; el `script` de backend no se modificó (ETag igual), mientras que los assets React sí se recompilaron.
- **Publicación verificada:** Worker **609**, version ID `39fdfdfd-2d4a-4290-8b7d-a9b545936bc1`, deployment `d4bf07c0-6ca6-46f0-a942-618694f79532` de **2026-11-05 05:14:42 UTC**, 100 % del tráfico. **Rollback inmediato Worker 607** (`75e87fcb-e0d5-43e9-a327-4ea988e1735d`). Sin publicar APK, sin tocar cachés de usuarios, Google Drive, Durable Object, Worker backend ni Service Worker.
- **Límite de aceptación:** el nuevo plan APP 10/80 cuenta depuración y publicación de su primer corte, **NO** cierra las 6 pruebas físicas pendientes del tablero general (24/30), ni verifica retención Offline 72 horas.


## 8. Evidencias reales del paquete B · 10/10 publicado

**Base:** Worker 609; código aprobado del corte B `25f4a7402678ebbb5f11448988c2725bfa3fd58d`. `App.tsx` de **6,014 a 5,907 líneas** (−107 netas en B, −191 desde 6,098 originales). **Se extrajeron responsabilidades al propietario correcto; no se eliminaron funciones necesarias ni se cambió el sistema de acceso.**

- **11 — Contratos:** `AuthStatus` y `GoogleStatus` se trasladaron sin variación a `src/services/auth-types.ts`; el módulo también concentra una nueva función pura de autorización de miniaturas. Las señales Android siguen conservando sus contratos originales.
- **12 — Acceso local:** `thumbnailReadPermission` vive en `services/auth-types.ts` y conserva las cinco condiciones originales: autenticación, modo Offline, opt-in, sesión online pendiente y catálogo verificado. Prueba de denegación previa a autenticación y de las rutas `online/offline/pending/null`.
- **13 — Revalidación:** `features/profile/useOnlineSessionVerification.ts` es el único propietario de la vigilancia periódica antes alojada en App. Conserva exactamente **5 minutos** entre verificaciones elegibles, intervalo de **60 segundos**, timeout de **9 segundos** y listener de visibilidad con cleanup; mismo endpoint `/api/auth/status`.
- **14 — Revocación segura:** App mantiene la transición de autenticación y catálogo (el estado `liveCatalogRef.current = null`, `setOnlineCatalogVerified(null)`, `clearThumbnailManifest()`, `setAuth(...)`), ahora invocada por los dos resultados negativos del mismo hook. **No se borran fotos del dispositivo por revocar el acceso a miniaturas.**
- **15 — Contrato bootstrap:** se comprobó el código original 200/304/401/403 y recuperación Offline existente; solo se extrajeron las **funciones puras** `describeBootstrapFailure` y `nextCloudQuotaResetUtc` a `services/catalog-conditional-version.ts`. Fecha UTC de pausa se conserva a **00:00:15**. Los tests existentes de catálogo completo, ETag, autorización y respuesta parcial siguen aprobados.
- **16 — Lector privado único:** `loadPrivateData` **permanece como única coordinación de lectura** en App, sin clon ni segundo motor: extraer todo su ciclo de efectos/refs en esta tanda pondría en riesgo la equivalencia de los snapshots. La admisión estricta, la recuperación local autorizada y el guardado Offline **no se cambiaron**; se revisó el diff y CI preserva sus contratos. Esta decisión de no duplicar ni mover innecesariamente es el resultado de la revisión condicional del paso 16.
- **17 — Cuotas:** `features/drive/refreshStorageQuotas.ts` conserva exactamente **un** request in-flight y cooldown **30 segundos** (salvo refresh explícito); mismo POST `/api/google/accounts/refresh`, cookies y manejo de errores. App conserva el `useCallback` que lo invoca y el estado original.
- **18 — Login:** `features/profile/runLogin.ts` mantiene POST `/api/auth/login` `same-origin`, errores de intentos/contraseña, bridge Android trusted-device cuando existe y lectura del catálogo solo después de login aprobado; el formulario sigue en App. Nuevas pruebas de éxito, rechazo y límites.
- **19 — Logout:** tras comparar el código base, se **conservó íntegro** el cierre de sesión original, incluido `clearAllOfflineData` **solo después de logout explícito exitoso**, cancelación/sincronización de tareas pendientes y limpieza del índice IA. No se creó un segundo punto de borrado ni se declaró una extracción inexistente. Se redefinió este paso como **auditoría de frontera y decisión de seguridad**.
- **20 — Compilación, QA y publicación:** [CI 41974640341](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41974640341): 2/2 SUCCESS; **148/148 app** y **131/131 históricas**. Chromium con catálogo sintético a **390/1280 px sin desbordamiento horizontal**. Auditorías: **135 archivos fuente**, **93 módulos TS/TSX (incl. tipos)**, **92 módulos ejecutables alcanzables**, **0 módulos huérfanos, ciclos, imports cruzados ni duplicados exactos**. Cloudflare Builds `1d2e6feb-6870-4646-9b12-9ac0bf6c114d` SUCCESS con SHA exacto `25f4a7402678ebbb5f11448988c2725bfa3fd58d`. Comprobado que Worker 609 y 611 conservan los mismos bindings, Durable Objects, assets y compatibilidad; script backend sin variación (mismo ETag). **Worker 611 publicado al 100 %** el **2026-11-05 05:35:26 UTC**, versión `c26d5813-b0aa-4a3f-8fef-ab066228de3e`, deployment `8c805077-6512-43a7-affb-efa1ddc2a5c3`, respaldo inmediato **609**.
- **Incidencias de la tanda, registradas:** una prueba histórica buscaba la lógica de revocación dos veces dentro de App y fue actualizada al nuevo propietario; se corrigieron cierres sobrantes de módulos extraídos y una regex de la prueba nueva. **Solo se publicó tras CI 2/2 verde y comprobación de SHA del build.** Las ejecuciones fallidas previas no equivalen a regresiones productivas.
- **Límite:** esto no cierra la aceptación de teléfonos, datos reales, retención Offline 72 h o Android 1.1.13 del plan general. Auditoría general sigue en **24/30**, independiente de APP 20/80. No se eliminaron datos del usuario ni se cambió el código Android, `public/sw.js`, backend Worker o las claves de almacenamiento.



## 9. Evidencias reales del paquete C · 10/10 publicado

**Fecha:** 2026-11-05 05:46:38 UTC. **Código del cambio:** `ab1139d1cd60230cc02aac0bdc3b639c7dacb802`. **Última CI de código + tests:** `e2e48556b2e43b2994b4794f7e80e3844b610f70`, [run 41975922628](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41975922628).

- **21 · Flujo único:** `loadPrivateData` (un único lector autorizado en App) → `folders`/`mediaItems` verificados → `useGalleryCatalogView` (read-only, sin I/O) → `useGalleryVirtualWindow` (el único propietario de ventanas) → `GalleryGrid`/`GalleryAlbumList` (solo render). No existe otra solicitud de catálogo, inicializador o permiso de fotos en los selectores.
- **22 · Selectores puros:** `selectCurrentFolder`, `selectChildFolders` y `selectFolderMedia` añadidos a `src/features/gallery/catalog.ts`; `src/features/gallery/useGalleryCatalogView.ts` es el único hook que memoiza y une esas proyecciones. Los originales se retiraron de App, conservando `currentFolderKey`, `gallerySearch` y `folderDragOrder` propiedad de App.
- **23 · Portadas:** `buildAlbumCoverIndex` **ya existía desde paquete A**; se reconectó por el nuevo hook, con mismo `useMemo([folders,mediaItems])`, máximo cuatro, orden de fechas, herencia y protección de ciclos. Este paso valida reutilización, **no es segunda extracción ni segunda función**.
- **24 · Árbol/estadísticas:** `getFolderDescendantKeys` y `getFolderStats` ya eran de `catalog.ts`; la primera sustituyó el escaneo completo en cada nivel por un índice `childrenByParent` construido una vez, manteniendo BFS, ciclos, duplicados y selección exacta. Regresión comparativa con algoritmo anterior sobre árbol malformado y ensayo sintético de **3,000 carpetas**.
- **25 · Orden original:** `selectChildFolders` hace `filter(...).sort(compareFolderDisplayOrder)` sobre una **nueva lista**, no muta `folders`, y reutiliza el comparador original de `sortOrder` más nombre. Test de raíz y subcarpetas.
- **26 · Búsqueda:** `selectGallerySearchResults` centraliza `trim().toLocaleLowerCase()`, filtrado de carpetas y medios y respuesta vacía, sin llamadas de red; conserva la regla de ignorar drag-order durante búsqueda. Test de mayúsculas, acentos, espacio, vacío y sin resultados.
- **27 · Ventana virtual:** el hook **preexistente** `features/gallery/useGalleryVirtualWindow.ts` sigue siendo el único propietario de `scroll`/`resize`, rAF, medición, ventanas y espaciadores. Desactiva temporalmente la virtualización al arrastrar. **No se duplicó ni se cambió el funcionamiento**. Browser QA montó **640 medios sintéticos** para comprobar ventana virtual real.
- **28 · Rendimiento:** el drag de carpetas antes hacía `folderDragOrder.map(key=>childFolders.find(...))`, potencialmente O(F×orden). Ahora usa un índice de primera coincidencia con coste O(F+orden), conservando incluso el primer resultado si hay IDs duplicados. Benchmark exploratorio de CI: **4.74 ms** para descendientes sintéticos de 3,000 carpetas y **5.78 ms** para proyección de 2,000 carpetas + 12,000 archivos (entorno CI, **NO métricas de dispositivos reales ni promesa de rendimiento**).
- **29 · Visual y regresiones:** Chromium verifica cuatro densidades Lista/Grande/Mediana/Pequeña, búsqueda de álbum y medios, visor, navegación y álbum virtualizado, 390/1280 px; **0 px de overflow horizontal** en ambos tamaños. `tests/gallery-catalog-pure.test.mjs` ahora cubre selección, búsqueda, árbol profundo, malformaciones, 2,000 álbumes y 12,000 medios, además de las protecciones previas.
- **30 · Corte final:** [CI 41975922628](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41975922628), **2/2 SUCCESS: 152/152** app y **131/131** extendidas. Auditoría: **136 archivos `src/`**, **94 TS/TSX**, **93 módulos ejecutables alcanzables**, 40 CSS y 2 documentos; **0 huérfanos, ciclos, imports cruzados, archivos fuente exactamente duplicados**. Cloudflare build `00730fb6-4b79-4e02-963b-350470ab9791` SUCCESS vinculado al código `ab1139d1...`; Worker **612** `34439c6b-fc7f-430b-b8fa-6a9cdd4052ed` publicado el 05-Nov-2026 05:46:38 UTC al **100 %**, deployment `ad64f7e2-4ba7-4ea6-9967-bf7d722fbacd`; rollback inmediato **611**. No se cambió el script del Worker, sus bindings, Durable Objects, assets de configuración ni la fecha de compatibilidad.
- **Regresión corregida antes de publicar:** `tests/local-first-phase04.test.mjs` exigía literalmente dos `useMemo` dentro de App. Se actualizó para comprobar su propietario nuevo `useGalleryCatalogView.ts` y que App consume el hook. La primera ejecución quedó cancelada al iniciar la nueva CI; la segunda aprobó **todas** las pruebas. Ninguna versión fallida recibió tráfico.
- **Resultado tangible:** `App.tsx` de **5,907 a 5,880 líneas** durante C (−27); desde el inicio del plan **6,098 → 5,880 (−218)**. La mejora de eficiencia en índices y búsqueda es más importante que esa cifra.
- **Límite:** la auditoría general conserva **24/30** hasta comprobar QA física y retención Offline; esta publicación del plan APP **30/80** no certifica Samsung, iPhone ni 72 h de caché. Android 1.1.13, Cloudflare Worker backend, Service Worker, Google Drive y fotos originales continúan sin cambios.


## 10. Evidencias reales del paquete D · 10/10 publicado

**Fuente ejecutable:** `b0368645ab2fe77b85b558a25fb928408bc86a81`; test de navegación ajustado `f2ba71f30231f6b8891e725c65b77f1a2a1193b8`. **CI 41977324516**, 2/2 SUCCESS. El navegador de prueba usa cuentas y medios sintéticos; NO certifica teléfonos físicos.

- **31 · Inventario y estado inicial:** `components/navigation/history.ts` conserva `buildFolderNavigationState`, ahora con `buildInitialCloudHistoryState` que reutiliza sus mismas banderas y añade `hnCloud: true`; `buildFolderNavigationChain` reconstruye antecesores en orden padre→hijo, protegiendo ciclos. App solo llama a esas funciones, no mantiene otra enumeración del estado raíz.
- **32 · Un único Atrás:** `shouldSkipStaleHistoryEntry`, `shouldNavigateBackForLayer`, `clearHistoryFlagState`, `activeHistoryLayerCount`, `resetHistoryLayersState` trasladan las decisiones puras; **App conserva un único listener popstate y las mismas operaciones history.back/go/push/replace**. Nueva prueba de entradas invisibles, pantalla IA, visor persistente, banderas verdaderas/falsas y claves nulas. Browser Android no se ha probado físicamente.
- **33 · Pellizco:** `features/gallery/useGalleryPinchDensity.ts` posee la referencia temporal y handlers `touchstart/move/end` del pellizco, los mismos umbrales exactos `1.18`/`0.84` y los cuatro niveles `0..3`; **sin nuevo evento global ni segundo motor**.
- **34 · Pulsación larga y selección:** `pointerMovedBeyond` en `features/gallery/drag-runtime.ts` es la única geometría de desplazamiento compartida: umbral estricto `>20` px (antes de drag medios/carpetas), `>12` px Papelera, `>6` px marca de arrastre activo. No se movieron timers de 340/360 ms, click suppression ni reglas de selección a otra copia.
- **35 · Drag de medios:** mantiene el motor ya existente `renderMediaDragFrame` y un rAF/ghost del evento; no altera mover/agrupar medios, endpoints, reintentos ni el sistema Offline.
- **36 · Drag de carpetas:** mantiene `renderFolderDragFrame`, `nextFolderDragOrder`, rAF, captura/liberación de pointer y hit-testing. Extraída `copyFolderCoverToGhost` al runtime compartido, **clonando DOM existente** sin montar `GalleryThumbnail` ni disparar nuevas descargas.
- **37 · Operaciones y rollback:** `features/gallery/catalog.ts` centraliza `buildOptimisticFolderMove` utilizado por mover desde hoja de acciones y desde drop, `updateFolderSortOrder` y `mergeGroupedFolderRecords`. App conserva **una única** operación de red por acción y las mismas ramas de success/rollback; renombrar y borrar no se trasladaron por implicar efectos destructivos. Pruebas de listado inmutable, IDs duplicados, posición final y conciliación server.
- **38 · Limpieza/simultaneidad:** CI `react-import-audit` comprueba `historyCleanup`, importaciones y propietarios sin ciclos; pruebas nuevas cubren `popstate`, puntero WebView capturable/no capturable, gesto cancelado, clonación única y banderas de capas, sin listeners extra. No se representa como QA real de Android.
- **39 · Chromium y checklist real:** [CI 41977324516](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41977324516) ejecutó navegador compilado a **390 × 844 y 1280 × 900**, búsqueda, navegación, selección, apertura/cierre de visor, cuatro densidades y catálogo grande de 640 medios sintéticos; **0 px de overflow horizontal**. Checklist físico pendiente para Samsung/iPhone: Atrás dentro y fuera de álbum/visor, pinch a cuatro densidades, selección y pulsación larga, arrastrar/reordenar y agrupar, cancelar gesto y Papelera.
- **40 · Release real:** CI **158/158** aplicación + **131/131** históricas; auditó `137` archivos en `src/`, `95` TS/TSX (incluidos tipos), `94` módulos ejecutables alcanzables, `0` huérfanos, ciclos, imports cruzados, duplicados exactos; misma raíz React, mismo CSS y único listener `popstate`. Cloudflare build `4eecb82f-99f4-4f58-a668-8da8c235145f` SUCCESS de `b0368645...`; el único commit posterior `f2ba71f3...` modifica únicamente el test histórico. Worker **614** versión `0310ba96-488f-4830-a796-c2d0def41bfe` publicado **2026-11-05 06:00:07 UTC**, deployment `4340016f-ce72-42ee-bc7b-24a35b6e09dc` al 100 %, rollback inmediato **612**, mismos bindings/DO/backend ETag y compatibilidad.
- **Incidencias, sin ocultarlas:** una primera ejecución tuvo fallo de arranque de Chrome (sin CDP target) en el runner; otra encontró que una prueba nueva esperaba erróneamente `null` cuando un indicador history era `false`, pese a que el código original sí reemplazaba el estado. Se corrigió la expectativa; la **última** CI 41977324516 aprobó ambas tareas. Ninguna versión de CI fallida fue promocionada al tráfico.
- **Reducción:** `App.tsx` **5,880 → 5,753 líneas** en D (−127). **6,098 → 5,753** desde el inicio APP (−345). Trabajo modular reutilizado, no carpetas duplicadas.
- **Aprobación de ámbito:** NO altera Android 1.1.13, HAVANA NICE V2, Service Worker, Drive, cachés privadas ni el motor de datos Offline. El checklist de auditoría general se mantiene **24/30** hasta pruebas físicas.


## 11. Evidencias reales del paquete E · 10/10 publicado

**Publicación:** Worker **616** 100 %, 2026-11-05 **06:18:07 UTC**, version `c0da90e2-fd5b-4349-a1a9-e73fdece333a`, deployment `e062c630-b7c7-4fac-98c9-70e81de6064c`, rollback Worker **614**. **Fuente compilada:** `2cb2c4a78b50017af4ff729bd10c7fd19d4e1ee3`; build Cloudflare `aaab2470-3160-4245-aa1e-e121e18670e4` SUCCESS; últimas pruebas de código y test `6e5d1d9354c71a847ec3d65a5e4755cfa36b67e9`. La comparación de commits después de `2cb2c4a` muestra solo `.github/workflows` y pruebas, **sin cambiar fuentes productivas**.

- **41 · Inventario:** la función original `uploadFiles` tenía **~270 líneas** de responsabilidades: guarda Offline y de sesión/cuentas, solicitud de sesión de carga, adaptación de bloques de 1–8 MiB, reintentos de fragmentos hasta cuatro veces, un AbortController de 60 s por intento, consolidación de bytes de todos los archivos, registro de metadatos con reintentos y actualización del catálogo/cuotas. Concurrencia 3 para solo imágenes y 2 si aparece otro tipo de archivo; se mantiene. El bridge Android tenía flujo separado y no se movió.
- **42 · Validaciones sin cambio funcional:** `src/features/media/upload-math.ts` contiene `clampUploadChunkSize` (1–8 MiB, sugerencia nula→4 MiB), `selectUploadConcurrency` (imágenes→hasta 3; mezcla/video→hasta 2), `nextUploadChunkSize` y cómputo numérico del progreso. Los nombres, tipos, carpeta y permisos de subida siguen tomándose de los mismos `File` y contexto original; no se inventó un límite que pudiera bloquear archivos de usuario.
- **43 · Progreso:** `calculateUploadNumbers` lee el `Map` de progreso sin escribirlo; `runWebUploadBatch` mantiene el único `Map` y los textos `Subiendo…`/`Reintentando…`/`archivo subido`, redondeo y bytes. No se añadieron timers de actualización.
- **44 · Subida:** `src/features/media/runWebUploadBatch.ts` es el único ejecutor web: `/api/google/upload/session`→`/api/google/upload/chunk`→`/api/media/register` cuando el chunk no proporciona ya `item`→refresh de cuota→catálogo. `App.tsx` conserva **un wrapper de 14 líneas** con `denyOfflineWrite()`, `files.length`, `uploading` y existencia de cuentas; no hay otro motor y no se modificó `android/`.
- **45 · Cancelaciones/errores:** la estructura `for attempt<4`, AbortController local y timeout **60,000ms**, secuencia de retardos original [500,1000,1500,2000] ms, ajuste por tiempo y el mensaje de archivo guardado pero registro no finalizado permanecen iguales. Pruebas sintéticas de sesión HTTP 401, falta de espacio HTTP 413, fragmento temporal HTTP 503 con retry del mismo offset y fallo de los cuatro registros sin falso éxito. No se realizó ningún upload real.
- **46 · Descargas:** `src/features/media/runMediaDownloads.ts` concentra la misma llamada `HavanaNativeDownloads.downloadItems` cuando está disponible; si no funciona, descarga navegador con enlaces `/api/media/:key/content?download=1` codificados y escalonamiento **180ms**. `App.tsx` conserva cerrar menú de acción y limpiar selección. Prueba de escape de claves y fallback sin llamadas extra a API/Drive.
- **47 · Mover fotos/vídeos:** `src/features/media/media-move.ts` concentra `previewMediaMove` y `reconcileMediaRecords` (resultado y rollback), sin tocar red ni almacenamiento. `moveSelectedMedia` en App mantiene `denyOfflineWrite()`, guardas, cierre inmediato de capas y `postCloudMutation('/api/media/move',…)`. Test de inmutabilidad, identidad referencial y restauración de originales.
- **48 · Transporte:** el servicio existente `services/mutation-client.ts` sigue siendo el único cliente JSON autenticado para mover, agrupar, restaurar y borrar. La eliminación permanente y Papelera conservan **validación de acuses y sus propias barreras**; no se añadió otro transportador.
- **49 · QA de casos extremos:** `tests/web-upload-batch.test.mjs` cubre límites, aceleración/reducción de tamaño de chunk, 0/varios archivos, mezcla de tipos, progreso de distinto peso, sesión aprobada, fallo 401/413, retry HTTP503 con offset preservado, éxito de registro tras intento fallido y 4 fallos de registro sin mostrar éxito. `tests/media-move-download-ownership.test.mjs` verifica descargas nativas/fallback y movimiento reversible. `tests/upload-retry-ownership.test.mjs` exige un solo propietario. La protección de doble click `if (!files.length || uploading) return` se mantiene explícitamente en App y se comprueba estructuralmente; no se presenta como prueba física simultánea de taps.
- **50 · QA/publish:** [CI 41979635855](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41979635855) **2/2 SUCCESS**, **171/171 pruebas frontend** y **131/131 extendidas**. Auditoría: `141` archivos `src/`, `99` TS/TSX con tipos, `98` módulos ejecutables alcanzables, **0 huérfanos, importaciones cruzadas indebidas, ciclos ni archivos fuente exactamente duplicados**; Chromium 390×844 y 1280×900 sin overflow horizontal y con catálogo sintético. Cloudflare Worker **616** 100 % confirmado dos veces por API, respaldo **614**, mismos bindings, Durable Objects, recursos de static assets, compatibilidad y ETag de script backend.
- **Incidencias antes del cierre:** primer test añadido de upload esperaba identidad referencial tras `response.json()`, que devuelve un objeto nuevo; otra aserción incluía el marcador UI `closePlus` como llamada de red. Ambos falsos supuestos de test se corrigieron. La CI verde posterior pasó los 168/168 y después se añadieron 3 escenarios (401, retry chunk, fallo de registro), llegando a 171/171. Ningún cambio fallido se promovió a producción.
- **Resultado cuantificable:** `App.tsx` **5,753 → 5,446 líneas** durante E (−307); **6,098 → 5,446** desde el arranque del plan (−652). La lógica funcional no se borró: pasó a módulos con responsables únicos.
- **Límite de aceptación:** pruebas CI/Chromium son sintéticas, no usan archivos privados, no demuestran tiempo de subida físico ni retención Offline. La auditoría general independiente sigue **24/30**; Android 1.1.13, HAVANA NICE V2, `public/sw.js`, backend Worker y cachés de fotos no se tocaron.


## 12. Evidencias reales del paquete F · 10/10 publicado

**Fuente productiva:** `0146d25cdd1a36964caa87e89e2c1ac83875e052`. **CI final:** `1da51e8165ffec8ad232f472a9f63b036f6c7cce` — [41981408004](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41981408004), **2/2 SUCCESS (181/181 PWA + 131/131 extendidas)**. La comparación de GitHub después de la fuente ejecutable contiene **solo** workflow y archivos `tests/`, no cambios de código productivo.

- **51 · Mapa de protección:** separadas tres rutas existentes: **mover a Papelera** `/api/media/delete`, **restaurar** `/api/trash/restore` y **borrar definitivamente** `/api/trash/delete`. La primera es reversible; la tercera libera copias locales solo tras acuse explícito `deletedKeys`, no en una eliminación optimista. Este contrato se verificó con tests nuevos y los históricos Offline.
- **52 · Transporte único de cola:** `features/trash/runTrashMutations.ts` contiene `runQueuedMediaTrashWrites` (lotes de 25, mismo endpoint/credenciales, AbortController de 30s, acuses estrictos `trashedKeys`, errores por clave). En App permanecen **una sola** cola `mediaTrashQueueRef`, los bloqueos de claves, la invalidación de lecturas y la reconciliación al terminar todos los trabajos. No se añadió otra cola.
- **53 · Restauración:** `runTrashRestoreWrites` es el único bucle de solicitudes de restauración y validación de acuses (no admite claves ajenas, faltantes ni malformadas). App conserva las transiciones UI-first, `prependMissingTrashItems` y relectura del catálogo tras resultados parciales. Restaurar no toca eliminación definitiva de fotos locales.
- **54 · Destrucción confirmada:** `runConfirmedTrashDeleteWrites` produce únicamente `deletedKeys` y fallos; App conserva el control de confirmación por usuario, `offlineAbortRef.current?.abort()`, espera de `offlineSyncTaskRef` y `offlineCatalogSaveRef`, construcción de `confirmedPhotos` desde originales y **única** llamada `removeConfirmedDeletedOfflineCopies(confirmedPhotos)`. La función extraída **no importa** ni invoca el motor Offline.
- **55 · Selecciones separadas:** `useTrashState` continúa con `trashSelectedKeys`, `trashDeleteKeys` y visor de Papelera; Galería/IA usan otros estados. El helper puro `toggleSelectedKey` ya existente evita duplicación sin mezclar contextos, cancelación ni pantalla de confirmación.
- **56 · Duplicados:** `features/duplicates/scan-projections.ts` contiene `projectScannedDuplicateGroups`, `excludeQueuedDuplicateItems` y `keepDuplicateGroupSelections`. Los grupos que quedan con menos de 2 copias desaparecen de la lista; la reducción de espacio descontable usa la copia más grande, sin alterar la lista original. No se iniciaron nuevas descargas, checksums ni lecturas de Drive en este módulo.
- **57 · IA visual:** `selectPendingVisualScan` en `features/ai/review-pure.ts` conserva versión de huella **2**, comparación de tamaño/MIME, selección `quality` solo imágenes y límite del análisis. `runAiVisualScan`, `runAiFullAnalysis`, trabajadores y caché de huellas siguen bajo su control original, sin escaneo nuevo al abrir carpetas.
- **58 · Mantener una copia:** `protectedDuplicateReviewKey`, `disposableExactDuplicateKeys` y `wouldRemoveAllSimilarReviewItems` retienen el comportamiento conservador. Pruebas de copia elegida, preferencia ausente, archivos pendientes y grupo visual entero prohibido. **No se fusionaron funciones con efectos diferentes**.
- **59 · Pruebas críticas:** `tests/trash-remote-guard.test.mjs` comprueba 25+2 claves, 30s de timeout configurado, `trashedKeys` parciales, respuestas malformadas, red caída, restauración de resultados inválidos, `deletedKeys` confirmados y listas vacías. `tests/duplicate-safety-projections.test.mjs` comprueba grupos, selección protegida e inmutabilidad; `tests/ai-review-pure.test.mjs` cubre candidatos de análisis manual y veto a vaciar grupo similar.
- **60 · QA + publicación:** [CI 41981408004](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41981408004) **2/2 SUCCESS**, **181/181 tests frontend** y **131/131 extendidos**. Auditoría de código: `143` archivos en `src/`, `101` TS/TSX, `100` módulos ejecutables alcanzables, **cero módulos huérfanos, ciclos, referencias cruzadas indebidas o duplicados exactos**. Chromium 390/1280 px: 0 overflow horizontal con fotos/cuentas sintéticas. Cloudflare build `94d9f893-cd85-4ed4-9273-182c7489cef7` SUCCESS del código exacto `0146d25c...`; versión **619**, id `2354d260-47e2-48d4-9d88-25abd840d9ac`, deployment `f4884b5c-4eab-475b-af33-150e3b450bd5`, **100 %** desde **2026-11-05 06:37:55 UTC**. Rollback inmediato Worker **616**.
- **Correcciones verificadas:** dos tests históricos esperaban diez llamadas de mutación y un validador destructivo **dentro de App**; ahora verifican total 8 en App y 2 en su propietario de Papelera, incluido el vínculo obligatorio con copia Offline confirmada. Otro test sintético esperaba que se mostrara un grupo con una sola copia, contradiciendo la regla de mínimo 2; corregido antes de la CI verde. Ninguna versión de CI fallida se promovió a producción.
- **Reducción:** `App.tsx` de **5,446 a 5,289 líneas** en F (−157), y **6,098 → 5,289** desde el inicio (−809). La lógica funcional está en su feature, no eliminada artificialmente.
- **Fronteras intactas:** no se modificaron datos de Google Drive, Worker backend/DO, APK Android 1.1.13, `public/sw.js`, claves IndexedDB/Cache Storage ni fotos del usuario. Auditoría general independiente sigue en **24/30**; pruebas físicas de Samsung/iPhone y retención Offline 72h **no están certificadas**.


## 13. Evidencias reales del paquete G · 10/10 publicado

- **61 · Offline único:** revisión de `features/offline/runPhotoSync.ts` y `features/offline/engine.ts`; `runPhotoSync` es el único coordinador, el motor conserva `runOfflinePhotoSync` y el único `pruneOfflineFiles` después de descarga completa, 0 errores y versión autenticada vigente. `tests/app-offline-drive-contracts.test.mjs` y pruebas anteriores lo protegen. Sin segunda caché ni escritor.
- **62 · Presentación Offline:** `features/offline/OfflineConnectionBanner.tsx` muestra el estado de biblioteca local desde las señales existentes en `App.tsx`. `features/offline/useOfflineRuntimeState.ts` conserva las preferencias, progreso, mensajes y refs. No se cambiaron recibos, permisos de acceso, claves locales ni listas privadas.
- **63 · Propietario y cancelación:** el modo desconectado y el diagnóstico de conexión continúan con único propietario de estado en `App.tsx`; el sondeo `/api/auth/status` guarda ahora `activeReconnectController` y hace `abort` al desmontarse el efecto, liberando timers/listeners. La cancelación no toca el motor Offline ni la galería local; se prueban por separado.
- **64 · Drive único:** `features/drive/runDriveSync.ts` mantiene el recorrido manual/automático y `features/drive/fetchSyncPage.ts` la petición paginada. Guardas de exclusión Drive/Offline y protección contra IA/subidas verificadas; **no se encontraron solicitudes redundantes que justificaran cambiar la cadencia**. Ningún token se mueve al frontend.
- **65 · OAuth y cuentas:** se trasladaron a `features/drive/useDriveSetupState.ts` cinco callbacks de configuración (abrir/cerrar asistente, URL de consola, abrir consola, iniciar OAuth y finalizar). Conservan exactamente las mismas claves de sesión y las rutas existentes. `DriveAccountsSection.tsx` sigue siendo la única pantalla; el auto-sync permanece en el coordinador establecido, sin un segundo temporizador.
- **66 · Eventos:** `useNativeUploadStatus.ts` registra y limpia el listener de Android, `visibilitychange` y su sondeo de 1 segundo; la reconexión Offline limpia `online`, `focus`, `pageshow`, `visibilitychange`, timeout y sus reintentos. Las guardas de auto-sync de Drive y Offline contra IA, subida, sesión y Wi-Fi mantienen su comportamiento.
- **67 · Señales Android:** el observador de `HavanaNativeUploads` pasó a `features/media/useNativeUploadStatus.ts` sin alterar el primer sondeo, deduplicación de 2 s, refresco después de cada archivo o finalización ni los eventos originales. `App.tsx` retiene el estado/ref de integración consumido por sus controles (no duplicado); `NativeUploadBanner.tsx` es solo UI. No se publicó APK.
- **68 · Vídeo nativo:** `NativeVideoDiagnosticDialog.tsx` es el único diálogo de diagnóstico con idénticos botones; copia/borrado del reporte sigue en App. El fallback excepcional `video-web-probe.ts` y las claves de `native-video-cache-recovery.ts` no cambiaron; no hay otro reproductor.
- **69 · QA sintética:** `tests/native-app-ui-boundaries.test.mjs`, `tests/app-offline-drive-contracts.test.mjs`, pruebas de recepción Android, Local First 05.1/05.2 y regresión anterior comprueban guardas, errores, cola, cancelación y acceso. Chromium PWA **5/5**, Galería/PWA a 390/1280 px y CSS responsivo; pruebas con datos ficticios, no con fotos o cuentas reales.
- **70 · Publicación:** [CI 41983409167](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41983409167) **2/2 SUCCESS**, **181/181 PWA + 131/131 extendidas**, TypeScript frontend/Worker, auditor de imports y de separación de producción, **cero candidatos TS no usados**. Build Cloudflare `5ed94780-0155-4976-9ff1-9d8fd9d36e63` SUCCESS del SHA exacto `fbda4b4b8bf4b321b3ee743b87e4ce2c2db15690`. Worker **623** al **100 %**, versión `2f99e256-0751-4d4a-9c9f-df383415f408`, deployment `590e0a88-ecbd-4efc-90c8-4aa4b8ed1512` desde **05-Nov-2026 06:57:48 UTC**, rollback **619**. `App.tsx` **5,289 → 5,155 líneas** en G (−134), **6,098 → 5,155** desde el inicio (−943). Rollback conservado y QA física pendiente.

**Incidencias de la tanda:** tras mover JSX/listener, tests históricos buscaban expresiones en `App.tsx` en lugar de su propietario; se actualizaron sin reducir cobertura. Otro intento de CI falló por carrera `ENOTEMPTY` al eliminar el perfil Chromium de un runner; se habilitaron reintentos del borrado temporal. **Solo la última CI verde se desplegó**. No se modificaron Android 1.1.13, Worker backend, `public/sw.js`, Google Drive, Durable Objects, IndexedDB ni fotografías. La auditoría general continúa en **24/30**, con 6 comprobaciones físicas abiertas.


## 14. Histórico: precorte H · 2/10 en código, ya SUPERADO

**Estado real al 05-Nov-2026:** fuente actual en `main` `7c18849116c2829e00f47dd140cf80b68806a1c7`; [CI 41987220864](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41987220864) **2/2 SUCCESS**, **193/193 pruebas de app + 131/131 extendidas**, auditor de importaciones sin dependencias cruzadas, ningún candidato TS sin usar, Chromium **5/5** y galería sintética. `App.tsx` de **5,155 a 4,918 líneas** (−237 durante H; −1,180 desde 6,098 iniciales). **No confundir este código en GitHub/versión candidata con un despliegue**: producción permanece en Worker **623** al 100 %, rollback **619**. No se publica antes de completar los diez puntos.

- **71 · PARCIAL, abierto:** `features/gallery/GalleryToolbar.tsx` concentra cabecera, selección, búsqueda y densidad. `GalleryGrid` y los tiles siguen gobernados desde App; falta extraer la composición principal legible sin cambiar gestos y lista virtualizada.
- **72 · PARCIAL, abierto:** `features/viewer/ViewerPlaybackActions.tsx` agrupa la línea de tiempo y acciones inferiores. El carrusel y sus refs siguen en App; falta separar la superficie de visor con callbacks y controles de navegación explícitos. `ViewerDetailsSheet` ya era dueño único de detalles, no contar otra extracción.
- **73 · CERRADO en código y CI:** `app/ProfileOverview.tsx` compone Perfil, almacenamiento, Offline, Cloudflare, administración, Drive, OAuth visual y logout desde props tipadas. Se movió de `features/profile` a `app` para impedir imports cruzados entre features; los propietarios internos de Drive/Offline y el controlador de sesión permanecen intactos. Eliminado el archivo previo en el mismo commit.
- **74 · CERRADO en código y CI:** `features/trash/TrashGalleryScreen.tsx` contiene la pantalla completa, `TrashGalleryHeader.tsx` su cabecera y `TrashMediaList.tsx` la lista; `GalleryThumbnail` se inyecta desde App (sin dependencias cruzadas). Confirmación irreversible, cola, restauración, protección de foto local y rollback siguen fuera del JSX y sin segundo motor. El modal de confirmación ya estaba aislado y no se duplicó.
- **75 · PARCIAL, abierto:** `features/ai/AiOverviewCard.tsx` contiene el resumen y el botón de análisis manual. Faltan los paneles extensos de Duplicados, Similares, Calidad y búsqueda; no ejecutar escaneos automáticos.
- **76–80 · ABIERTOS:** App todavía contiene coordinación/JSX que debe separarse de forma segura; después corresponden auditoría global, comparativas de calidad, aceptar explícitamente qué no puede verificarse en dispositivos, y la compuerta final con CI, Worker y rollback. No marcar 80/80 por tener verde el CI de un precorte.

**Cobertura real de pruebas:** se agregaron al workflow existente los ocho archivos de regresión de propietarios Native/Offline/Drive y los nuevos componentes H; antes existían sin ejecutarse en CI. Tras incluirlos: **193/193 app** en lugar de 181/181, más las mismas **131/131 extendidas**. No hay CI nueva para Android; no se modificaron su APK 1.1.13, Worker backend, Google Drive, Service Worker ni copias offline. La **QA física Samsung/iPhone y retención 24/48/72 h** siguen pendientes. Auditoría general 24/30 y React histórico 50/60 independientes.


## 15. Cierre final H · **80/80 PUBLICADO**

**05-Nov-2026 07:58:24 UTC:** Worker **638** al **100 %**, versión `a18c2e16-eb4f-4137-91ed-0ef3cddab32c`, deployment `4209c31d-d13f-405a-9d9a-e6e2411a8a2d`. Rollback inmediato: Worker **623**, versión `2f99e256-0751-4d4a-9c9f-df383415f408`. Fuente compilada y publicada `e51d06bfd0f3591d4c31f70011aa46ff46c75256`; [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) **2/2 SUCCESS: 197/197 PWA + 131/131 extendidas**. Chromium sintético PWA **5/5**, galería sintética 390/1280 px, CSS y tipos, auditoría de grafo React sin cruces, 0 candidatos TS sin usar o no alcanzables. Auditoría de separación mantuvo los blobs productivos protegidos (Android, backend y archivos públicos); sin cambio de APK 1.1.13, Worker backend, SW, Drive ni copias privadas.

`App.tsx` original **6,098** líneas → **4,299** (−1,799, aprox. 29.5 %). Paquete H: **5,155 → 4,299** (−856). Extracciones: `features/gallery/GalleryToolbar.tsx`, `GalleryCollection.tsx`; `features/viewer/ViewerPlaybackActions.tsx`, `ViewerMediaCarousel.tsx`; `app/ProfileOverview.tsx`; `features/trash/TrashGalleryHeader.tsx`, `TrashGalleryScreen.tsx`; `features/ai/AiOverviewCard.tsx`, `AiModulesPanel.tsx`, `AiReviewScreen.tsx`. Los handlers de sesión, apertura de video nativo, historial, reproducción, mutaciones de papelera, políticas de conservar una copia y motores de IA/Drive/Offline siguen coordinados desde los propietarios existentes; no se crearon motores duplicados. Pruebas nuevas incorporadas al workflow de CI y verificadas.

**Paso 79, evidencia de limitación real:** No se dispone en este entorno de Samsung/iPhone autenticados ni fotografías privadas. Por tanto, **NO ESTÁ VERIFICADA** físicamente la navegación, pantalla de video, descargas, papelera, estabilidad de sesión, la velocidad perceptiva real ni la permanencia Offline a 24/48/72 horas. Tampoco se ejecutó benchmark real de Worker 607 contra Worker 638; solo se hicieron comparaciones de invariantes del código y regresiones sintéticas. El paso 79 se cierra como **registro fiel de pruebas no accesibles**, no como certificación de esos dispositivos. Auditoría general **24/30** y React histórico **50/60** permanecen abiertos e independientes. Este cierre 80/80 corresponde exclusivamente al plan de refactor de `App.tsx`.
