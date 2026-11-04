# HAVANA CLOUD · Fase activa 1 — CSS y diseño (cierre al 100 %)

## ACTUALIZACIÓN · PLAN MAESTRO CSS 2026-11-04 · CORTE 50 EN PREPARACIÓN

El cierre anterior de la fase CSS (434) **se conserva como registro histórico de aceptación operativa**, no como certificación de la nueva limpieza general. Actualmente el Plan Maestro de 60 pasos está en **44/60 pasos técnicos verificados**. La versión **publicada al 100 % sigue siendo Cloudflare 474**, no hay nueva publicación de los cambios de esta etapa.

**Cambios en `main` aún sin publicar:** retirados los antiguos archivos `core-polish-02.css` y `core-polish-03.css`, integrados en `src/styles/gallery/proportions.css`. Se eliminaron **cuatro bloques de reglas redundantes** (1,590 caracteres de declaraciones antiguas), sin reemplazarlos con archivos de parches. Ahora son **41 CSS (40 internos en diez carpetas + `public/cloud-info.css`)**, contra 42 en 474. Los 37 imports CSS PWA mantienen un orden controlado. CSS Vite **139.29 → 137.97 KB**, gzip **24.91 → 24.81 KB**. Los candidatos de selector repetido bajaron **138 → 124**; **no están certificados como 124 duplicaciones inútiles**.

**Pruebas automáticas** [41768851140](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41768851140): **2/2 SUCCESS**, 57 tests PWA, comparación de propiedades computadas a 360/390/414/500/520/521/600/601/820/1280 px y horizontal, modo reducido y diagnóstico sintético estilo/layout (no es benchmark del teléfono). **Pendientes** aceptación Samsung/iPhone, visor/videos reales y retención offline 24/48/72 h. No reinstalar APK 1.1.13 ni borrar cachés.

**Fuente actual:** [Plan Maestro CSS (44/60)](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md) y [corte 50 en preparación](23-CONCLUSIONES-CSS-GALERIA-Y-QA-CORTE-50-EN-PREPARACION.md). **Política:** próxima publicación solo al completar **50/60 pasos verificados**, con CI y rollback; conservar 474 mientras tanto.


## CIERRE OPERATIVO DE FASE CSS · 2026-11-03T18:39Z

**Propietario confirmó otra vez «todo bien» y decidió cerrar la fase de depuración estructural CSS/diseño.** Las oportunidades de afinado del botón de regreso, aparición inicial de todas las fotos, rapidez de apertura y otros pequeños detalles **se transfieren expresamente a la etapa final**. Esta decisión sustituye la exigencia de bloquear la fase siguiente por una matriz visual exhaustiva: **el usuario acepta el resultado funcional actual para seguir avanzando**, pero **no hay evidencia de certificación visual multidispositivo del 100 %**. La matriz sigue como QA para el futuro ajuste. La versión pública aprobada es **434**, sin APK nueva ni más CSS que publicar. [Acta de decisión, arquitectura `main` y backlog](11-CIERRE-CSS-BASE-MAIN-Y-MEJORAS-POSTERGADAS-20261103.md).

## QA Chrome de cascada calculada · 2026-11-03T17:53Z

Se agregó `scripts/css-browser-qa.mjs` al workflow existente `.github/workflows/havana-cloud-main-ci.yml` **sin crear workflows adicionales** y **sin modificar ningún CSS funcional**. Tras corregir exclusivamente un error de sintaxis del comprobador inicial, la ejecución [GitHub Actions 41688502146](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41688502146) terminó **2/2 jobs aprobados**, con **48/48 regresiones** en el job principal.

**Mecanismo:** Chrome carga, en una página HTML sintética completamente aislada, **los 36 imports CSS de `src/main.tsx`**. Usa `getComputedStyle` para confirmar la cascada en ancho **500 px**, **820 px**, **1280 px** y **500 px con `prefers-reduced-motion` activado**. En los cuatro casos leyó **1,063 reglas CSS** en el primer stylesheet sintético. Las medidas y resultados observados fueron:

| Escenario sintético | Ancho menú de vistas | Fondo visor | Animación visor | Fondo perfil | Estado |
|---|---:|---|---|---|---|
| 500 px | 168 px | negro | `hnViewerIn` | `rgb(245,246,248)` | OK |
| 820 px | 174 px | negro | `hnViewerIn` | `rgb(245,246,248)` | OK |
| 1280 px | 174 px | negro | `hnViewerIn` | `rgb(245,246,248)` | OK |
| 500 px, movimiento reducido | 168 px | negro | `none` | `rgb(245,246,248)` | OK |

El menú también deja de animarse cuando se reduce el movimiento. El relleno superior del perfil se calculó en 14 px en todos los casos (fallback de `safe-area` en Chrome desktop). Se generaron **cuatro capturas PNG del fixture sintético** y se guardaron temporalmente como artefacto del workflow `havana-cloud-css-browser-qa` (retención 7 días). **No son capturas de la aplicación autenticada ni reemplazan QA visual de iPhone/Samsung.** El fixture combina pantallas que en la app real se muestran por separado; no usar sus scrollbars como diagnóstico de una pantalla real.

**Comparación de bundle:** CI de Worker 434 [41622149809](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41622149809) y CI del comprobador [41688502146](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41688502146) generaron la **misma huella de CSS** `dist/client/assets/index-eT8-FEXL.css`, 139.49 KB / gzip 24.93 KB. Por lo tanto este lote de QA **no cambió las reglas visibles**.

**Producción:** Worker **434 activo al 100 %**, aprobado físicamente mediante «Todo bien» del propietario. Los nuevos commits son **solo pruebas de navegador y workflow**; cualquier versión nueva subida por Workers Builds no se promueve automáticamente. No tocar offline/caché, React, Worker backend ni Android nativo.

**Pendiente antes de 100 % CSS:** navegación real en iPhone PWA, Samsung/Android y escritorio con las pantallas genuinas, foco de teclado, safe areas reales, contraste y los estados críticos superpuestos, más aceptación de resultados. El navegador sintético verifica algunas reglas computadas, **no toda la accesibilidad ni todos los estados reales**.

## QA del propietario · HAVANA CLOUD 434 · 2026-11-03T11:00Z

**Resultado de prueba física reportado por el propietario: «Todo bien».** Se registró después de publicar la versión **434** (UUID `b079a70b-f4e4-4d90-92a2-20533cfb4bc5`) al **100 % del tráfico**. En consulta independiente, Cloudflare confirmó que continúa activa con el deployment `2b4dfdb3-6d50-4f5e-8a3b-bbd1cb1d468a`.

- **Estado del paquete:** código, compilación, CI y aprobación física general del usuario **satisfactorios**. **434 pasa a ser la nueva línea base aceptada**; 432 queda disponible para reversión histórica.
- **Alcance de la aceptación:** el usuario reportó éxito general, pero no especificó resultados individualizados por equipo/escenario. No afirmar QA completo de Samsung, Vivo, iPhone PWA, escritorio, lectores de pantalla u offline en esta ronda.
- **Cierre CSS:** **todavía no certificar 100 % de diseño** por el solo informe general: restan comprobaciones visuales comparativas multidispositivo, accesibilidad y los estilos computados en estados principales. El inventario 40/40 hojas con consumidor y CI verde es suficiente para declarar **completa la reorganización estructural de este paquete**, no para garantizar ausencia de redundancia en toda cascada.
- **Próximo criterio:** conservar 434 como versión funcional y trabajar exclusivamente en controles finales de CSS/diseño antes de empezar offline/caché. React/PWA/backend permanecen para después.

## Gran auditoría estructural y versión 434 · 2026-11-03

**Usuario confirmó «Todo bien» en 432** (2026-11-03T10:33Z); registrarla como base aceptada. A petición de un avance muy grande, se reorganizaron módulos de galería, IA, visor, papelera y duplicados. **Worker 434 publicado al 100 %** (deployment `2b4dfdb3-6d50-4f5e-8a3b-bbd1cb1d468a`); 432 queda como rollback. **15 módulos CSS añadidos y 40/40 archivos con consumidores**, preservando exactamente las declaraciones y orden originales. [GitHub CI 41622149809](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41622149809): 2/2 jobs, 48/48 pruebas del primer job. **Necesario QA físico 434 y matriz multidispositivo para cerrar CSS al 100 %**. Informe detallado en [Acta de auditoría CSS](10-AUDITORIA-CSS-PAQUETE-GRANDE-20261103.md).

## CSS galería — Worker 432 publicado · 2026-11-03T10:27:15Z

- **Código:** commit [`784eb32`](https://github.com/Abnernoa97/havana-nice-cloud/commit/784eb32b8cc379c1e023fe9fd2662e4619385db2); división byte a byte idéntica de 1,366 líneas de `gallery-interactions.css` en cinco módulos por responsabilidad. `main.tsx` solo cambia imports CSS y las pruebas sus rutas de archivos; no se modificó lógica React ni backend, ni declaraciones CSS.
- **Pruebas:** GitHub Actions [41619123545](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41619123545) **2/2 success**. Cloudflare Worker Build `268f3e35-ab02-42e0-bb92-1f1536cc1d84`: **success**, versión subida **432** (`4b44cf42-2aea-4a48-be9b-47a653de3764`).
- **Despliegue CONFIRMADO:** Cloudflare deployment `37eb8ccf-ccdc-4475-8a6d-4600425a1b7b`, 2026-11-03T10:27:15.718922Z, **Worker 432 → 100 % del tráfico**. Se leyó nuevamente la API después de promover; Worker 431 (`fefdbb2d-6a29-4a9f-ab6b-900211b543f2`) conservado como **rollback inmediato** y **última base visual aprobada**.
- **Control de seguridad:** Worker 431 y 432 presentan el mismo `script.etag`, bindings, DO, compatibilidad y rutas estáticas del servidor según API. No se publicaron APKs ni se tocaron datos, token, offline/caché o backend.
- **QA físico:** pendiente del usuario en la 432. Comprobar galería en Lista/Grande/Mediana/Pequeña, abrir foto/vídeo, zoom, gestos de álbumes, tres puntos, crear carpeta, perfil y papelera; no borrar datos ni caché. Registrar «Todo bien» o problemas antes de comenzar otro lote.
- **Estado:** publicación real efectuada, **NO** marcar cierre CSS al 100 % sin QA 432 ni matriz final multidispositivo.

## Galería refactorizada por dominios (2026-11-03T10:25Z)

**Base visual aceptada:** Worker 431; propietario comunicó «Todo bien» el 2026-11-03T10:13Z.

**Cambio de código:** [commit `784eb32`](https://github.com/Abnernoa97/havana-nice-cloud/commit/784eb32b8cc379c1e023fe9fd2662e4619385db2) — se separó `gallery-interactions.css` (originalmente 1,366 líneas / 30,573 caracteres) en **cinco módulos contiguos**: `gallery-interactions.css` (menús y cuenta/Drive), `gallery-viewer-polish.css` (visor web, zoom y transición), `gallery-folder-actions.css` (carpetas/miniaturas), `gallery-drag-drop.css` (álbumes y media drag/drop), y `gallery-list-trash.css` (lista y metadatos de papelera). **Se verificó `parts.join('')===CSS original`, byte por byte**. No se cambiaron declaraciones ni orden de cascada; solo imports y referencias de las pruebas.

**Validación:** [GitHub Actions 41619123545](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41619123545): **2/2 jobs success**; se actualizó `tests/css-source-order.test.mjs` para preservar el digest del CSS original y `tests/folder-drag-main407.test.mjs` para buscar los controles de arrastre en el nuevo módulo.

**Proceso de publicación solicitado:** subir versión al entorno de Workers Builds sin promoción automática, comparar bindings y código backend con 431, **promover solo cuando build de Cloudflare finalice `success`**, confirmar 100 % tráfico nuevo, y solicitar prueba física del propietario. No borrar caché/offline ni modificar Android 1.1.13. Cierre CSS sigue pendiente de QA integral.

## QA propietario 431 · 2026-11-03T10:13Z

- Tras publicar Worker **431** al 100 %, el propietario respondió **«Todo bien»** al pedido de comprobar la aplicación físicamente. **Resultado: aprobado por el propietario**, sin incidencias comunicadas.
- No se dispone de un registro independiente por dispositivo o paso; no afirmar que Samsung, iPhone, escritorio y offline fueron probados individualmente en esta ronda. Se mantiene pendiente la matriz completa de QA para el cierre al 100 % de CSS.
- **Punto de referencia validado:** Worker 431; conservar el 427 como recuperación histórica, y usar el 431 como última base visual aceptada.
- **Siguiente lote:** analizar con precaución las superposiciones `gallery-interactions.css` y `one-ui-gallery.css`. Auditoría estática actual: 1,366 líneas y 243 usos de `!important` en el primero, 223 líneas y 7 usos en el segundo; estos conteos no significan que las reglas sean redundantes. Exigir comprobación de cascada, estados, breakpoints y gestos antes de eliminar o fusionar.
- **Cadencia:** no promover otro Worker hasta que el lote CSS tenga pruebas aprobadas; publicar entonces y pedir «Todo bien» o incidencia antes de seguir.

## PUBLICACIÓN REAL · 2026-11-03T10:08:49Z — CSS hasta Worker 431

**Aprobación expresa del propietario:** publicar las versiones de avance para observarlas físicamente, evitando acumular muchos cambios invisibles.

- **Promoción ejecutada** por Cloudflare Workers Deployments API: ID `573155bd-ad88-4152-8d5f-8266d05d6833`, fecha `2026-11-03T10:08:49.053226Z`, versión **431**, UUID `fefdbb2d-6a29-4a9f-ab6b-900211b543f2`, **100 % del tráfico**.
- **Versión anterior de recuperación:** 427, UUID `de1250b7-22c4-45c3-97b7-6ae9f971ac45`, último deployment `0954d5bb-762b-4332-aec6-d343578e2858`; se conserva para revertir por despliegue de una versión anterior.
- **Verificación previa:** Build Cloudflare del commit CSS `5cb08cb` exitoso, GitHub Actions [41615716337](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41615716337) **2/2 success** después de corregir solo la prueba de reconstrucción. Versiones 428–431 incorporaban cambios CSS y organización antes no promovidos; la 431 es el último paquete disponible.
- **Compatibilidad constatada por API:** comparadas las versiones Worker 427 y 431; `script.etag`, tipos/nombres de bindings, DO SQLite, configuración de rutas y fecha de compatibilidad iguales. Los bundles de frontend son distintos por CSS. No se realizaron migraciones ni cambios de secretos o almacenamiento.
- **Alcance:** CSS y archivos frontend. **No se instaló nueva APK**; Android original instalada 1.1.13 intacta, aunque su contenido WebView puede actualizarse al consultar el Worker publicado.
- **Pendiente explícito:** QA físico del propietario en Samsung, Vivo, iPhone PWA y escritorio: abrir, comprobar sesión, carpetas, vistas Lista/Grande/Mediana/Pequeña, visor foto/vídeo, zoom, perfil, papelera y navegación, más offline previamente guardado sin eliminar cachés. El API confirma tráfico, **no acredita QA visual o funcional real**.
- **Nuevo ciclo de trabajo solicitado:** corregir/depurar **un lote CSS pequeño**, CI verde, construir versión, publicar conscientemente, observarla físicamente antes de continuar; si falla, corregir o regresar a la versión anterior. No reactivar `wrangler deploy` en automático. Cloudflare Builds permanece en `npx wrangler versions upload`; las promociones siguen como actos separados.
- **Importante:** un cambio de estructura CSS sin cambios de declaración puede no presentar diferencias visibles, y eso es deseable. No confundir ausencia de cambios visuales con falta de publicación.

**Estado:** versión 431 **publicada y pendiente de QA físico**, por lo que **fase CSS no está cerrada al 100 %** y no se inicia offline/React/backend.

## Auditoría CSS conservadora — 2026-11-03, segundo lote

**Resultado verificable en GitHub:** [commit `5cb08cb`](https://github.com/Abnernoa97/havana-nice-cloud/commit/5cb08cb10981e6b1e93dee43dcf263aa6731e4c4) retiró **13 líneas** y **232 caracteres** de selectores huérfanos en `src/styles/ai-center.css` y `src/styles/drive-setup.css` (cinco modificaciones de reglas; clases `aiSimilarSection`, `aiQualityEmpty`, `hnDriveSetupHint` y `hnDriveSetupConfirm`). Antes de retirarlas se inspeccionaron **52 fuentes de ejecución** de PWA, Worker, HTML público y Android; ninguna contenía referencias. Las reglas compartidas que todavía tienen consumidor se conservaron.

**Excepción que evita regresiones:** `.albumCover-1` a `.albumCover-4` **sí son activas**, aunque no figuren como literales completos en TypeScript; `src/main.tsx` las construye mediante `'albumCover-' + Math.max(1, previewMedia.length)` y expresiones análogas para las portadas. Se añadió una prueba que comprueba tanto esos selectores CSS como su generación dinámica. **Nunca retirar estilos por una simple búsqueda de cadenas.**

**Calidad automatizada:** la prueba histórica de reconstrucción CSS requirió ajustar sus anclas por los desplazamientos de la limpieza, sin alterar otra vez código funcional. Correcciones test-only: [`6412596`](https://github.com/Abnernoa97/havana-nice-cloud/commit/6412596c3a9ebb089b7085d5a1fff730e7e86258) y [`feb22d9`](https://github.com/Abnernoa97/havana-nice-cloud/commit/feb22d9db4b9eb9d3a7f719b7a9cba88ce16e08c). La ejecución definitiva [GitHub Actions 41615716337](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41615716337) terminó con **2/2 jobs aprobados**. Las dos ejecuciones previas fallidas fueron de la prueba de reconstrucción, **no acreditan un error de producción**.

**Aislamiento de publicación:** Cloudflare creó versión **431** (`fefdbb2d-6a29-4a9f-ab6b-900211b543f2`) al procesar el commit CSS con `npx wrangler versions upload`. En la última comprobación, **427** (`de1250b7-22c4-45c3-97b7-6ae9f971ac45`) seguía atendiendo el **100 % del tráfico**. No se promovió la 431 ni se modificó Android.

### Mapa de prioridad de la cascada (no confundir superposición con basura)

| Archivo o conjunto | Evidencia estática | Decisión |
|---|---|---|
| `gallery-interactions.css` + `one-ui-gallery.css` | Comparten clases `galleryViewMenu`, `mediaViewerScreen`, `viewerTimeline` y otras. `gallery-interactions.css` contiene **243** usos de `!important` y 8 bloques `@media`. | **Prioridad siguiente**: comprobar ganador de cascada, medios y estados; no borrar overrides a ciegas |
| `gallery-core.css` + `media-details.css` + `trash.css` | Comparten `mediaTile`, `mediaPreview`, `trashCollection`; `gallery-core.css` tiene **53** usos de `!important`, `media-details.css` **24** | Analizar selectores completos y contextos antes de consolidar |
| `editorial-palette.css` + base/páginas públicas | **43** usos de `!important`; sus variables y sobreescrituras se aplican **después** de reglas base | Mantener el orden original hasta una prueba de estilo computado y capturas |
| `ai-center.css` + `ai-review.css` | Comparten selectores de la pantalla de IA y tarjeta de acciones | Comprobar si son variantes intencionales; no fusionar por coincidencia textual |
| `galaxy-profile.css` + `profile-screen.css` + `trash.css` | Responsabilidades separadas; hay superposiciones funcionales entre visores y controles generales | Conservar modularidad hasta QA visual en dispositivos |

**Importante:** los conteos son coincidencias estáticas de los CSS reales y sirven para localizar riesgo, **no son números de reglas obsoletas ni mediciones de rendimiento**. En el barrido conservador no aparecieron duplicaciones triviales de una misma propiedad declarada dos veces dentro del mismo bloque; la auditoría de estilos equivalentes en contextos distintos sigue pendiente.

**Estado formal de fase CSS: EN PROGRESO.** Quedan abiertos pruebas visuales móvil/tableta/escritorio, gestos, accesibilidad, contraste de computed styles, y QA Samsung/PWA. No activar la fase offline/caché todavía.

**Corte inicial:** 2026-11-03. **Autoridad:** Plan Maestro `00-LEER-PRIMERO.md` y orden explícito del propietario.

## Objetivo

Dejar los estilos de HAVANA CLOUD **comprensibles, no duplicados sin justificación y fáciles de mantener**, con responsabilidades claras (galería, perfil, papelera, visor, menús, páginas públicas). **No cambiar la experiencia real** como efecto colateral de mover archivos. Las reglas CSS pueden superponerse intencionalmente: eliminar duplicados solo si la cascada computada es equivalente.

## Distribución de módulos CSS actual

**Entrada:** `src/main.tsx` carga los estilos **en orden fijo**, mediante imports explícitos. No reorganizar imports sin prueba de cascada.

**Fundación y UI heredada recién separadas:**
1. `src/style.css` — base global, login, formularios, modales genéricos (238 líneas de contenido).
2. `src/styles/public-pages.css` — páginas legales y pública.
3. `src/styles/library-browser.css` — navegación de carpetas, previsualizaciones, menús flotantes, aviso de subida.
4. `src/styles/unified-library.css` — cuadrícula/lista de fotos y carpetas, responsive y barra inferior.
5. `src/styles/editorial-palette.css` — variables y ajustes de paleta, **su ubicación conserva la cascada antigua**.
6. `src/styles/profile-screen.css` — pantalla general de perfil.
7. `src/styles/media-details.css` — detalles de archivos y visor multimedia.

**Módulos previamente separados que permanecen:** `gallery-core.css`, `galaxy-profile.css`, `trash.css`, `gallery-interactions.css`, `duplicates.css`, `ai-center.css`, `drive-setup.css`, `offline-profile.css`, `one-ui-gallery.css` y `ai-review.css`. Otros CSS de componentes especializados (`cloudflare-usage.css`, `semantic-search.css`, `havana-nice-app-profile.css`) permanecen independientes.

**Prueba estructural:** [commit `dcfc248`](https://github.com/Abnernoa97/havana-nice-cloud/commit/dcfc248899ad8dd6c67056e0050d2a92500caa18), con concatenación **exactamente igual a `src/style.css` antes de separarlo**. `tests/css-source-order.test.mjs` verifica orden de imports y digest del CSS histórico, considerando eliminaciones de reglas huérfanas anteriores.

## Trabajo pendiente de esta fase

**VALIDACIÓN ACTUAL DE REORGANIZACIÓN CSS · 2026-11-03:** [GitHub Actions 41613594629](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41613594629) terminó con **2/2 jobs success**. Cloudflare Build `25aff2f5-3387-4581-a218-9d44e8870ac2` terminó **success** el 2026-11-03T09:46:22.195Z, ejecutando `npx wrangler versions upload` del commit `dcfc248`. Se generó la versión **430** (`dc85be31-6b42-41d2-a639-8b0e2dff8821`) **sin publicar**, y la versión **427** (`de1250b7-22c4-45c3-97b7-6ae9f971ac45`) conserva el **100 % del tráfico**. La posterior actualización del plan fue solo documental y no lanzó otra compilación. **No equivale a QA visual ni autoriza promover la 430.**

- [x] Auditar selectores **por consumidores reales** (TSX/HTML/PWA, Android bridges y clases dinámicas); clasificar usados, obsoletos e inciertos. No eliminar por nombre.
- [ ] Detectar reglas semánticamente duplicadas y determinar qué sobrescrituras CSS son necesarias según `@media`, especificidad, `!important` y orden de import.
- [x] Confirmar organización definitiva de galería, perfil y papelera: archivos de una sola responsabilidad sin sobrefragmentar y sin alterar la cascada.
- [ ] Evaluar estilos y overlays de menús, visor, detalles, búsqueda, filtros, subida y páginas públicas.
- [x] CI: TypeScript, build Vite y tests de regresión, incluida comprobación byte a byte del código movido.
- [x] Verificar responsable de cada stylesheet y que todo import se usa (no CSS huérfano).
- [ ] Probar responsive y accesibilidad: anchos móvil/tableta/escritorio, safe-area, zoom, foco, gestos, movimiento reducido.
- [ ] Comparar capturas **reales** de Samsung, PWA iPhone y escritorio con la referencia visual anterior para galería (Lista/Grande/Mediana/Pequeña), perfil, papelera, visor, modales y offline visual, **sin modificar la lógica offline**.
- [ ] Documentar cualquier diferencia y corregir antes de aceptar; comprobar carga CSS/JS sin regresión perceptible. Medir lo que sea medible, sin inventar porcentajes de velocidad.
- [ ] Registrar evidencia final y aceptación explícita del conjunto visual. **No publicar/promover Worker nuevo automáticamente**.

## Puerta para iniciar fase 2: offline y caché

La fase CSS llega a **100 % solo con todas las casillas anteriores verificadas** y sin regresión visual o funcional pendiente. Mover archivos sin modificar estilos satisface una parte, no la aceptación física. Una vez cerrada esta fase, se inicia la auditoría offline/caché sin purgar datos guardados del usuario.

**Posteriormente** se trabajará React/PWA y **al final** backend. Los hallazgos urgentes de seguridad/producción pueden requerir revisión transversal sin cambiar este orden de prioridades.
