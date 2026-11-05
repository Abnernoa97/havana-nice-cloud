> **CIERRE DEL PLAN MAESTRO CSS · 05-Nov-2026, 19:35 UTC · 60/60 PASOS CERRADOS POR ACEPTACIÓN OPERATIVA CON EXCEPCIONES.** El propietario confirmó explícitamente las siete pruebas prácticas satisfactorias de Samsung, iPhone PWA, PC, galería, visor, video, foco/gestos, modo avión con fotos guardadas y reconexión. Se conservan como **evidencia declarativa del usuario**, no como registros instrumentados ni capturas enviadas. GitHub CI [42090059048](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42090059048) **2/2 SUCCESS** aporta regresiones, CSS computado y breakpoints sintéticos. El cierre **no equivale a certificación exhaustiva**: pruebas offline 24/48/72h continuas dispensadas, no se aportaron capturas físicas, no se verificó vídeo guardado sin red, y **69 candidatos de cascada con valores distintos siguen clasificados como investigar/conservar, no como duplicados confirmados**; no se eliminan por intuición. La limpieza CSS 025–030 está en `main` pero no publicada; la aceptación física cubre el **Worker 648** al 100% publicado, no esa fuente aún no desplegada. La fase de desarrollo pasa a perfeccionamiento por incidencias concretas; no volver a abrir este plan por pruebas temporales dispensadas. Ver [acta 43](../../00-PLAN-MAESTRO-HAVANA-CLOUD/43-ACTA-CIERRE-OPERATIVO-CSS-60-CON-EXCEPCIONES.md). El tablero de auditoría global conserva su contador propio **24/30**; no hay cambios en Android 1.1.13, datos Offline ni Google Drive.

> **CORTE PUBLICADO Y CONFIRMADO — 05-Nov-2026 18:28:56 UTC.** HAVANA CLOUD Cloudflare Worker **648 al 100 %** (versión `e197ea1f-200d-4961-9b26-65e3a5f6d1ce`, deployment `ccaddbcc-d14e-44b0-a1a6-d2cab7011886`). Fuente ejecutable `8c5ce7d31cf62d6bec14ab457422c823d0d66628`; el commit `664f722` posterior modifica solo pruebas. Build Cloudflare `f4699784` SUCCESS, GitHub CI [42084089232](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42084089232) SUCCESS. **Rollback inmediato: Worker 638** (`a18c2e16-eb4f-4137-91ed-0ef3cddab32c`). Worker backend ETag, 7 bindings, DO, configuración de assets y fecha de compatibilidad exactamente iguales a 638. Solo consolidación CSS de los lotes 015–024, sin tocar Android, datos offline, Google Drive ni la app HAVANA NICE V2. **CSS 50/60; auditoría general 24/30 sin cambios**. QA física Samsung/iPhone/escritorio y retención Offline 24/48/72h todavía sin certificar; publicación técnica NO significa cierre funcional ni visual al 100 %.

# HAVANA CLOUD · Manual de propiedad CSS

Este directorio es la única estructura **interna** de estilos de HAVANA CLOUD. La excepción `public/cloud-info.css` es una hoja pública vinculada desde `/about.html`, `/privacy.html` y `/terms.html` y **no debe moverse** sin cambiar sus rutas públicas.

## Directorios y responsabilidades

| Carpeta | Responsable |
|---|---|
| `base/` | Reset, reglas globales, tipografía y tema editorial; consolidar tokens solo con QA |
| `gallery/` | Biblioteca, álbumes, navegación, búsqueda, lista, selección, carpetas, drag/drop y One UI |
| `profile/` | Pantalla de perfil, perfil nativo-web e interfaz de estadísticas Cloudflare |
| `trash/` | Papelera, restauración y visualización de elementos borrados |
| `media/` | Detalles de imágenes, miniaturas, visor, swipe, zoom y diagnóstico visual de video |
| `ai/` | Centro de IA, revisiones, módulos y búsqueda semántica |
| `duplicates/` | Duplicados, disposición y adaptación móvil |
| `offline/` | Exclusivamente el CSS del panel Smart Offline Sync; no su motor de datos |
| `drive/` | Formularios y pantallas de configuración de Google Drive |
| `public/` | Páginas públicas React de la PWA; NO confundir con los assets estáticos de `public/` raíz |

## Reglas de mantenimiento obligatorio

1. Un componente o pantalla tiene un **propietario principal**. Regla compartida que afecte varias pantallas se documenta y se mantiene en el lugar más central aplicable.
2. No agregar archivos `polish-04`, `fix-final` ni sobreescrituras para reparar una regla que deba corregirse desde su origen.
3. No tratar dos reglas con el mismo selector como duplicadas automáticamente: el contexto `@media`, el orden, la prioridad, `!important`, el estado y las variables CSS determinan qué se aplica.
4. Los antiguos `gallery/core-polish-02.css` y `gallery/core-polish-03.css` **ya no existen**: sus proporciones vigentes tienen un único dueño en `gallery/proportions.css`. `gallery/one-ui.css` continúa activo para Galería y `media/one-ui-viewer-feedback.css` para el Visor. No crear nuevos `core-polish-*`.
5. Los estilos de lista pertenecen a `gallery/list.css` y los de claridad de almacenamiento de Papelera a `trash/storage-clarity.css`, importados consecutivamente para conservar la cascada.
6. Todo traslado se hace en **un commit atómico**, conservando SHA de blob de CSS cuando solo cambia la ubicación; los imports se actualizan en la misma operación.
7. Nunca modificar caché de fotos, Service Worker, React funcional, backend, Google Drive ni APK como efecto colateral de una auditoría de CSS.
8. Antes de eliminar CSS debe existir evidencia de comportamiento equivalente: CSS fuente, cascada calculada, pruebas automáticas y prueba real de pantallas sensibles.
9. Toda publicación se agrupa en los cortes 10/20/30/40/50/60 del [Plan Maestro](../../00-PLAN-MAESTRO-HAVANA-CLOUD/15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md) y requiere CI y rollback.
10. **40 CSS internos** distribuidos en 10 subcarpetas, más el **CSS público excepcional** `public/cloud-info.css` = **41 hojas totales**. De los internos, 38 se cargan desde `src/app/main.tsx` y dos pertenecen a componentes (Búsqueda semántica y Cloudflare Usage). El número de archivos no mide por sí mismo limpieza ni velocidad.

## Auditoría reproducible

- `scripts/css-audit.mjs`: 41 CSS totales, clases, reglas, candidatos de selector compartido por ámbito, propiedades con valores diferentes, `!important` e indicio aproximado de especificidad; todo en **solo lectura**.
- `tests/css-source-order.test.mjs`: contrato de orden/cascada de 38 imports desde `src/app/main.tsx`, 2 hojas de componentes y el CSS de páginas públicas. Algunas pruebas también reconstruyen únicamente el historial de consolidaciones anteriores.
- `scripts/css-browser-qa.mjs`: estilos calculados y movimiento reducido en Chromium sintético.
- La comparación visual real Samsung/iPhone/escritorio sigue siendo una compuerta independiente.

**Estado de este manual:** organización física terminada; consolidación funcional de las reglas repetidas todavía pendiente. No confundir ambos avances.

## Estado actual de auditoría 2026-11-04 (corte 23/30)

- Inventario verificado en `main`: **40 hojas CSS internas** (~179 KB de fuente) y **1 hoja pública**. La propiedad por área está separada; archivos `core-polish-*`, `list-trash.css` y `fix-final.css` no aparecen en el árbol actual.
- Inspección estática conservadora de las **40 hojas internas**: no se encontraron bloques completos literalmente iguales en un mismo ámbito entre los grupos revisados; esto **no demuestra** que todos los estilos compartidos sean redundantes o inocuos. Selectores con propiedades complementarias y cascadas por breakpoint se mantienen.
- No se modificaron declaraciones visuales ni órdenes de importación en este paso. **La acción 20 NO se considera cerrada** hasta comparar en navegador y dispositivos reales los estilos calculados y las pantallas One UI más sensibles.

## Lote 004 · Propiedad exclusiva de papelera

- El antiguo `gallery/list-trash.css` se divide exactamente en `gallery/list.css` y `trash/storage-clarity.css`.
- Se conserva **`gallery/list.css + trash/storage-clarity.css === contenido íntegro original`**, carácter por carácter, incluidos espacios y declaraciones; sus dos imports quedan en posiciones consecutivas, en el lugar del import anterior.
- 41 CSS totales: **40 internos** en sus 10 carpetas temáticas y 1 recurso público HTML `public/cloud-info.css`. No es duplicación: la misma hoja se repartió por propietario.
- La prueba histórica mantiene el **mismo hash canónico de todo el CSS concatenado**. No se ha reescrito una regla visual ni añadido un override.
- La regla de propiedad de papelera queda correctamente ubicada en `trash/`, no en `gallery/`.
- CI de fuente, histórico, navegador y Worker obligatoria antes de marcar este lote validado.

## Lote 005 · Control visual del visor One UI

- Se separó exactamente la sección final de controles de visor de `gallery/one-ui.css` hacia `media/one-ui-viewer-feedback.css`.
- Concatenación **bit por bit idéntica** en el mismo orden; se mantienen animaciones, foco y sensibilidad de movimiento.
- La excepción antigua se resolvió: `.mediaViewerScreen` tiene su `prefers-reduced-motion` en `media/one-ui-viewer-feedback.css`; `gallery/one-ui.css` ya solo declara elementos de Galería.
- **42 CSS físicos:** 41 módulos internos y el CSS público. El aumento es una división por propietario, no duplicación de reglas.

## Lote 006 · Galería sin generaciones de proporciones

- Se sustituyeron `gallery/core-polish-02.css` y `gallery/core-polish-03.css` por un solo archivo `gallery/proportions.css`. Los antiguos desaparecen de `main`, sin alterar el orden relativo de los módulos restantes.
- Se retiró un bloque móvil **@media(max-width:520px)** con 14 selectores, previamente redefinidos bajo **@media(max-width:600px)** en la misma cascada y con igual o mayor prioridad. La copia histórica vive únicamente en una reconstrucción de checksum dentro de las pruebas, **no en CSS de producción**.
- Los estilos móviles <=600px y de escritorio >=601px deben compararse en Chrome y físicamente antes de dar por concluidas otras capas de galería.
- **41 hojas CSS** (40 internas y una estática pública), sin CSS nuevo superpuesto.

## Lote 007 · Eliminación de mezcla Perfil/Papelera sin agregar hojas

- `profile/galaxy-profile.css` ya no contiene estilos de pantallas de Papelera ni diálogo de eliminación definitiva.
- Los bloques de `.galaxyTrashScreen`, `.galaxyTrashInfo` y `.trashPermanentBackdrop/Sheet` pasaron a la hoja **existente** `trash/core.css`. Son 906 caracteres reubicados, sin añadir ni retirar declaraciones.
- La importación de `trash/core.css` ya era inmediatamente posterior a la de `profile/galaxy-profile.css`. Las únicas reglas atravesadas por el movimiento afectan exclusivamente a componentes `.galaxyProfile...`, sin solapamiento con los selectores de papelera.
- El test de fuente histórica reconstruye la ubicación anterior únicamente para verificar el digest original; el navegador recibe exclusivamente la estructura nueva.
- La validación Chrome mide z-index, posición y radio del diálogo de borrado en los cuatro escenarios, sin manipular fotos ni los datos eliminados.

## Lote 008 · Dueños de estilo sin referencias a pantallas ajenas

- Se retiró la referencia a `.mediaViewerScreen` del selector agrupado de `gallery/one-ui.css`; el mismo `animation:none!important` se conserva en `media/one-ui-viewer-feedback.css`, que ya se importa inmediatamente después de One UI de galería.
- El comentario principal de `profile/galaxy-profile.css` ahora describe solo Perfil, no Papelera; los estilos de Papelera se habían trasladado a `trash/core.css` en el lote 007.
- Las pruebas reconstruyen el CSS histórico en memoria exclusivamente para verificar el checksum previo y comprueban la propiedad final y movimiento reducido del visor. Sin nuevas hojas, sin nuevos motores, sin CSS de parches.

## Clasificación exhaustiva de selectores compartidos (corte CSS 50 en preparación)

- `node scripts/css-audit.mjs --triage-md` genera **en solo lectura** una tabla Markdown actualizada con **cada candidato** que aparece en varios CSS en el mismo ámbito; incluye selector, archivos, valores diferentes, decisión y justificación.
- `conservar` significa que las hojas comparten selector, pero aportan propiedades distintas en la auditoría estática; `investigar` significa que comparten propiedades y hay que comprobar prioridad y estados.
- **Ningún estado elimina CSS automáticamente**: las reglas confirmadas sobrantes se retiran con commit, prueba de cascada y registro explícito.
- La prueba de CI comprueba que **todos** los candidatos están etiquetados y conservan una justificación; la clasificación puede actualizarse cuando cambie el CSS.

## Lote 009 · Acceso y renovación de cuentas devueltos a Perfil

- `gallery/interactions.css` comenzaba con los estilos `.galaxyAccountAccess`, `.galaxyRenew...` y el estado de sincronización de Perfil, que no son estilos de menú de Galería.
- Esos estilos se extrajeron **carácter por carácter** a `profile/account-access.css` y se importan inmediatamente antes de `gallery/interactions.css`, sin cambiar la concatenación total ni el orden de la cascada.
- El archivo original `gallery/interactions.css` ya contiene únicamente menús y acciones interactivas del explorador; la nueva hoja tiene propiedad exclusiva de Perfil/Drive.
- Chrome verifica los estilos de las insignias de cuenta conectada y del botón de renovación en los escenarios aprobados, sin acceso a cuentas reales.
- **42 CSS** resultantes: 41 internos, uno estático público. Es una separación física, no una duplicación de código.

## Lote 010 · Tokens canónicos sin rediseñar valores

- `base/editorial-palette.css` define **seis tokens compartidos** para página One UI, azul Perfil/IA, blanco de tarjetas, radio de 26 px, separación de 18 px y azul distinto de encabezado de Galería. No se altera ninguno de los colores, radios o espacios aprobados.
- `profile/galaxy-profile.css`, `ai/center.css` y `gallery/core.css` consumen estos tokens en lugar de repetir los literales.
- El checksum histórico se comprueba reconstruyendo solo en test los valores originales, nunca con copias CSS en runtime. QA de navegador verifica valores exactos de tokens y colores computados.
- No se utiliza el token azul de Perfil para el azul de Galería: son deliberadamente distintos.

## Lote 011 · Controles realmente equivalentes de menús

- `gallery/interactions.css` agrupa **solo cinco declaraciones idénticas** entre los botones del menú «+» y del menú de vistas: borde cero, fondo transparente, fuente heredada, peso 500 y espaciado de letras cero.
- Se mantuvieron independientes los tamaños, radios, márgenes, estados activos, deshabilitados y animaciones de cada control. Se eliminan las repeticiones desde los bloques originales, sin añadir un archivo de parches.
- La prueba histórica reconstruye únicamente en memoria los dos bloques anteriores; Chrome verifica estilos calculados de ambos botones en móvil/tableta/escritorio.

## Lote 012 · Consolidación de superficie de zoom y controles de visor

- `media/gallery-viewer.css` dejó de declarar dos veces `.photoSurface` y `.photoSurface.is-zoomed`. Las propiedades cursor, aislamiento, desbordamiento y `touch-action` ahora se definen juntas en el único bloque de cada estado.
- `media/swipe-viewer.css` continúa como fuente del carrusel, scroll-snap y representación de video; `media/one-ui-viewer-feedback.css` conserva foco, controles y movimiento reducido. No se fusionan motores de video ni se cambia la lógica de gestos.
- Chrome comprueba el CSS calculado de swipe normal y zoom activo, cursor, `touch-action`, ajuste de imagen y overlay. La aceptación física de gestos y reproducción todavía es una prueba distinta.

## Lote 013 · Control permanente contra hojas duplicadas u obsoletas

- El auditor de solo lectura inspecciona **cada CSS físico** y reporta `exactDuplicateCssGroups`, `unownedCssFiles` y `obsoletePatchCssFiles`.
- Las pruebas exigen **cero copias idénticas**, **cero archivos fuera de propietarios**, **cero hojas `polish-0N` / `core-polish-N` / `fix-final` / `legacy-override`** y **cero imports huérfanos**. La excepción `public/cloud-info.css` está vinculada a páginas HTML públicas reales.
- Este control certifica la **limpieza estructural de archivos**, no que los selectores compartidos restantes deban borrarse; los candidatos con prioridad/valores distintos permanecen marcados como investigar.

## Lote 014 · CSS — repetición real frente a responsabilidades complementarias (05-Nov-2026)

Se amplió el auditor **existente** `scripts/css-audit.mjs`, sin crear otra lógica de CSS ni alterar hojas productivas. Ahora identifica también selectores repetidos **dentro de una misma hoja y ámbito**, separados en `complementary`, `same-values` y `different-values`, y registra coincidencias exactas de regla por selector/ámbito/declaraciones. **Una coincidencia no autoriza borrar CSS:** sigue haciendo falta comparar orden de cascada, estados, breakpoints y consumidores.

Revisión manual inicial de 12 hojas críticas (Galería, Visor, Perfil, Papelera y base): 441 bloques analizados, **0 bloques selector+declaraciones idénticos** y **0 propiedades repetidas dentro de un mismo bloque** con el analizador conservador. Revisión específica de siete hojas confirmó **6 selectores reutilizados** en `gallery/proportions.css`, todos con propiedades complementarias; no se eliminan porque no son duplicados. No extrapolar estas cifras a todas las hojas: el CI nuevo clasifica automáticamente el inventario completo de 41 CSS.

- Pruebas nuevas: `tests/css-rule-repetition.test.mjs` integradas a `havana-cloud-main-ci.yml`.
- Sin cambio de colores, tamaños, orden CSS, nombres de clases, cachés, Android, Worker, Drive o distribución de la PWA.
- **Paso 18 continúa PENDIENTE**: requiere corroborar los candidatos problemáticos en estados reales y breakpoints. El plan permanece **50/60**. Se publicará únicamente un lote funcional autorizado y validado, no documentación de diagnóstico.

## Lote 015 · Retirada comprobada de un override idéntico de CSS (05-Nov-2026)

- Hallazgo: el selector global `.bottomDock` declaraba `z-index: 40` tanto en `gallery/unified-library.css` (propietario original, importado primero) como en `gallery/interactions.css` (repetición posterior, idéntica y sin `!important`). Se retiró **solo el bloque repetido** del archivo de interacciones. `gallery/unified-library.css` conserva el `z-index: 40` y todas las propiedades originales.
- El test del checksum histórico reconstruye el bloque antiguo **solo en memoria**, no en el CSS distribuido. Una prueba de propiedad única impide reintroducir la copia y la QA sintética de Chromium verifica que el dock conserva el `z-index` calculado de **40**.
- El auditor existente expone ahora `sameValueProperties` para distinguir colisiones entre hojas con el mismo valor de las que sí alteran propiedades. No equivale a licencia para retirar otras reglas con cascadas y valores distintos.
- Sin cambios en importaciones, breakpoints, Media3, Android, API/Worker, cachés, fotos ni Google Drive. **CSS 50/60 se mantiene**, porque las validaciones físicas y el triaje integral de #18 siguen abiertos. Sin despliegue de producción hasta pruebas y corte autorizado.

## Lote 016 · Miniaturas con overflow de un solo propietario (05-Nov-2026)

- **Duplicación confirmada en cascada:** `.contentTile .mediaPreview` declaraba `overflow: hidden` tanto en `gallery/unified-library.css` (primero, junto con `.folderPreview`) como en `gallery/core.css` (después, mismo selector, ámbito global, prioridad normal y valor). Se retira **únicamente** `overflow: hidden;` del bloque posterior en `gallery/core.css`. `unified-library.css` conserva el clipping para miniaturas y cubiertas; `core.css` conserva radio, background con `!important`, y estados responsivos. No se retira la sobrescritura de color de Galería.
- Test histórico: `tests/css-source-order.test.mjs` reconstruye la declaración antigua **solo en memoria** para los hashes aprobados; también valida propietario y fondos. Test de inventario: `tests/css-rule-repetition.test.mjs` exige ausencia de la doble propiedad y preserva el conflicto legítimo de `background`. La QA de Chromium verifica `overflow:hidden` de miniaturas y carpetas a varios anchos y preferencias de movimiento.
- **No se cambian** imports CSS, clases, modelos, React, Android, Service Worker, archivos personales, cachés, backend ni Google Drive. Este trabajo no cierra las compuertas físicas pendientes; CSS se mantiene **50/60**. No promover a Worker hasta el lote de publicación de 10 mejoras con CI aprobado.

## Lote 016 · aceptación técnica de CI (05-Nov-2026)

**Pruebas completadas.** El cambio de fuente del lote 016 corresponde a [`4829fbd`](https://github.com/Abnernoa97/havana-nice-cloud/commit/4829fbd757a72408c8ae9c778bf946aff94d1873). [CI 42076501571](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42076501571): **2/2 success**, **201/201 pruebas principales**, **131/131 extendidas**, sin fallos; QA de CSS calculado en Chromium aprobada con recorte de miniatura y cubierta de carpeta, mobile 360/390/414/500/520/521/600/601, tableta 820, escritorio 1280 y movimiento reducido. La reconstrucción histórica preserva el digest aprobado; no se pierde el clip ni las reglas `!important` de fondo.

**Triaje cruzado adicional de solo lectura:** revisión dirigida de 8 hojas IA, 13 de Media/Perfil/Papelera y 12 de Base/Duplicados/Offline/Drive/Público/acciones de Galería: no aparecieron más propiedades idénticas de prioridad obvia que deban retirarse en esas agrupaciones. Las coincidencias `box-sizing: border-box` y `body { margin: 0 }` entre `public/cloud-info.css` y `base/global.css` se **conservan**: la primera es una hoja independiente servida por páginas HTML públicas, no una copia cargada en la PWA. Varios valores diferentes (`.viewerClose`, `.viewerTimeline`, temas de paleta) son sobrescrituras de diseño con `!important` y breakpoints, **no basura demostrada**. La búsqueda agrupada no sustituye el triaje de todas las combinaciones entre los 41 CSS.

**Estado:** etapa de fuente CSS parcialmente depurada, **plan CSS 50/60** y auditoría general **24/30** inalterados. La aceptación física Samsung/iPhone/desktop y el paso CSS #18 integral **siguen abiertos**. Cloudflare verificado: **Worker 638 sigue al 100 %**, rollback 623. Este lote permanece en `main` sin promoción a producción mientras no se cierre el bloque de 10 mejoras.

## Lote 017 · Fallbacks móviles del visor que nunca ganan la cascada (05-Nov-2026)

- Auditoría de la cascada real: `src/app/main.tsx` importa primero `media/swipe-viewer.css` y después `media/gallery-viewer.css`; en `@media (max-width: 520px)` este último establece con **`!important`** los valores efectivos de `.viewerTopBar min-height:58px`, `.viewerClose width/height:40px`, y `.viewerTimeline bottom:calc(max(7px, env(safe-area-inset-bottom))+64px)` / `width:calc(100vw - 20px)`. Los cinco valores antiguos **sin `!important`** del archivo base `swipe-viewer.css` nunca pueden aplicarse en la PWA que importa ambos módulos. Se eliminaron solo esos cinco valores, dejando el `font-size:24px`, padding, grid de timeline, touch/scroll, animaciones y componentes intactos.
- La reconstrucción histórica en `tests/css-source-order.test.mjs` introduce las cinco declaraciones **solo en memoria** para mantener el digest de separación de CSS y no falsear los tests aprobados. Nueva aserción confirma su ausencia del CSS productivo y presencia del owner activo. `scripts/css-browser-qa.mjs` añade valores computados de ancho/alto del botón, barra superior y posición/ancho timeline en 500/820/1280px con movimiento reducido; el tamaño 390px se cubre mediante la matriz responsiva ya existente, pero estos nuevos valores fuera del viewport superior aún no acreditan dispositivos físicos.
- No se cambia ninguna regla `!important` activa, orden de import, fondo negro ni barra del visor. No tocar Android, versiones instaladas, sesiones, Drive, Offline ni Worker. CSS **50/60** permanece hasta cerrar #18 y la aceptación física. Esta limpieza en `main` **no autoriza un despliegue aislado**: seguir la política de 10 mejoras comprobadas y CI.

## Lote 018 · Scroll y video: dos declaraciones inactivas (05-Nov-2026)

Se retiraron de `media/swipe-viewer.css` dos declaraciones redundantes verificables en la **misma hoja**:

1. `scroll-behavior: smooth;` del primer `.mediaCarousel`: el bloque posterior idéntico de selector siempre declara `scroll-behavior: auto !important;`. Se conserva `scroll-snap-type: x mandatory`, `overscroll-behavior-x: contain`, gestos, virtualización y el valor efectivo **auto**.
2. `.viewerVideo { object-fit: contain; }` al final de la hoja: ese valor idéntico ya está en el bloque compartido `.viewerVideo, .viewerImage` con el mismo alcance y prioridad. La reproducción, formato del poster, `backface-visibility`, ajuste de imagen y controles no cambian.

Prueba añadida a `tests/css-source-order.test.mjs`; la reconstrucción histórica existe **solo en test**, manteniendo íntegros los hashes de referencia y la separación modular. Chromium ahora verifica además `scrollBehavior: auto` (ya verificaba `objectFit:contain`). Ninguna hoja nueva, sin cambio de importaciones, nativo, Drive, cachés, Worker o datos. **CSS 50/60**: no cerrar #18 ni aceptación física. Guardar en `main`, no publicar hasta completar el grupo de 10 mejoras verificadas.

## Lote 019 · Prioridades repetidas del menú «+» (05-Nov-2026)

- Hallazgo: `src/styles/gallery/library-browser.css` (importado antes de One UI) repetía `.fabMenu { z-index: 29; padding: 8px; }`; el módulo `src/styles/gallery/interactions.css` ya establece exactamente `z-index: 29 !important` y `padding: 8px !important` para ese mismo selector global, sin depender de un estado especial. Se retiraron únicamente las **2 declaraciones base sin `!important`**, conservando `position: fixed`, borders, dark fallback y los estilos One UI activos. La intención NO es borrar todas las diferencias de `.fabMenu`, pues algunas reflejan temas y tamaños de pantalla.
- CI registra el texto histórico únicamente en memoria mediante `historicMenuPriorityDefaults` de `tests/css-source-order.test.mjs`. Nuevo test exige propietario One UI y fuente base sin propiedades duplicadas. Chromium verifica `zIndex: 29` y `paddingTop: 8px` del menú calculado en distintos anchos y con movimiento reducido.
- **Sin cambios** en JSX, lógica de menús, focus, botones, estilos de `.galleryViewMenu`, touch, Android, Offline, datos, Worker ni orden de importaciones. El plan CSS sigue **50/60**: el punto #18 requiere continuar auditando conflictos no equivalentes y las compuertas físicas siguen abiertas. No publicar a producción fuera del lote de 10 cambios verificados.

## Lote 020 · Fuente única de tipografía para el botón «+» (05-Nov-2026)

- Se eliminó solamente `font-size: 15px !important;` de la regla `@media (max-width: 520px) .fabMenu button` porque **el mismo archivo y selector global**, sin restricción de viewport, ya fijan `font-size: 15px !important`. Igual importancia, especificidad y valor. En móvil permanecen `min-height: 56px` y ambos paddings `17px`; para los demás tamaños permanecen `min-height: 58px`, padding `18px`, texto y fondos aprobados. No se modifica `.galleryViewMenu button`.
- La reconstrucción del CSS histórico se limita a `tests/css-source-order.test.mjs`; test adicional asegura propietario global único y conservación de los tamaños responsivos. Chromium comprueba `fontSize: 15px` de los botones «+» en móvil, escritorio y movimiento reducido.
- Sin cambios de JS, navegabilidad, React, Worker, Android, PWA pública, multimedia, Drive u Offline. Plan CSS **50/60**, compuertas de dispositivos aún abiertas. Acumular este lote en `main` hasta la publicación agrupada de 10 mejoras verificadas.

## Lotes 021–022 · Retirada de fallbacks inactivos del menú «+» (05-Nov-2026)

- **021:** se retiran de `gallery/library-browser.css` los bloques de `.fabMenu button` y `.fabMenu button:last-child`: todas sus propiedades estaban anuladas por el módulo One UI importado más tarde mediante `!important` (`gallery/interactions.css`). No se altera el propietario activo, ni los botones de otros menús.
- **022:** se retiran los dos offsets móviles antiguos de `.fabMenu` (`right:18px` y `bottom:92px`) que nunca ganaban frente a los offsets globales y móviles `!important` de One UI. Se conserva íntegra la regla responsive de `.cloudBrowser`.
- `tests/css-source-order.test.mjs` reconstruye los textos históricos *solo en memoria* para el digest aprobado y añade prueba de exclusión de declaraciones muertas y presencia de la cascada activa.
- **Pendiente validar CI y QA real.** Mantener CSS 50/60; no promover a Worker ni alterar Android, cachés, Offline o Drive; estos dos lotes no son por sí solos dos mejoras funcionales aceptadas.

## Lotes 023–024 · Proporciones responsive sin valores heredados repetidos (05-Nov-2026)

- **023, álbumes:** en `gallery/proportions.css`, se retiraron ocho declaraciones bajo `@media (max-width: 600px)` que repetían exactamente su valor base para título, pesos, columnas o separación. Se conservan las diferencias reales de altura, tipografía, márgenes y filas.
- **024, interior de álbum:** se retiraron once declaraciones responsive de alineación, pesos, altura, columnas o separación que coincidían exactamente con las bases del mismo selector. Se conservan reglas de 27px, espaciado, filas, contenedores y columnas de escritorio.
- Para proteger los hashes históricos, `tests/css-source-order.test.mjs` reconstruye solo en memoria los valores eliminados; prueba que el CSS real ya no los repite. No cambian imports, componentes, Android, Offline ni Worker.
- **Pendiente verificación CI y QA física.** Este corte alcanza nominalmente 10 lotes 015–024, pero no equivale a 10 mejoras funcionales aceptadas: no desplegar hasta cerrar compuerta y confirmar consistencia visual.

## Lote CSS 025 · Drive error sin color anulado (05-Nov-2026)

- Depuración dirigida del archivo `drive/setup.css`: `.hnDriveSetupError` declaraba primero `color: #88959d` que siempre perdía frente al bloque posterior del mismo selector y ámbito global `color: #b24a43`. Se retira únicamente el color gris inactivo; el texto de error permanece rojo y el resto de tipografía/espaciado inalterado.
- Prueba de auditoría añadida: las dos reglas del mismo selector siguen complementarias, sin propiedades repetidas. Sin cambios de lógica OAuth, Worker, caché, Android ni datos. **Pendiente CI y publicación por grupos de 10 cambios verificados**; se mantiene en `main`, Worker publicado 648, CSS 50/60 hasta QA física.

## Lote CSS 026 · Ventana de detalles, solo reglas que pierden la cascada (05-Nov-2026)

- `media/details.css`: el primer `.mediaDetailsSheet` conserva `overflow-y:auto`; se retiran cinco declaraciones de geometría anuladas por la regla posterior del mismo selector (ancho, altura máxima, margen, padding y radio). El primer `.mediaDetailsBackdrop` conserva `justify-content:center!important`, mientras que `align-items:end!important` y `padding:0!important` dejan de repetirse porque `place-items:center!important` y `padding:18px!important` posteriores deciden la geometría final.
- Prueba histórica reconstruye estas declaraciones **solo en memoria**; Chromium sintético comprobará scrolling, radio, padding y grid del modal en móvil y escritorio. Sin alterar JS, Android, Google Drive, Offline, Service Worker ni la versión pública 648. Pendiente CI y QA física: CSS 50/60.

## Lote CSS 027 · AI módulo de acciones con una sola cuadrícula efectiva (05-Nov-2026)

- `ai/quality-and-controls.css`: retirada `grid-template-columns:minmax(0,1fr) auto` de la primera regla `.aiModuleActions`. Una regla posterior del mismo ámbito y selector establece `grid-template-columns:1fr!important` y siempre ganaba. Se conservan `display:grid`, espaciado, estados, `:focus-visible` y botón de análisis.
- Fuente histórica reconstruida solo en pruebas; inventario exige bloques complementarios, Chromium comprueba una columna real. No tocar lógica IA, React, Worker, Android, Offline o Drive. CSS **50/60** hasta QA real; publicar según grupos de 10 y CI.

## Lotes CSS 028–030 · Tres cascadas con propietario final (05-Nov-2026)

- **028, `public/pages.css`:** retirada `justify-content:space-between` del primer `.publicFooter`, ya reemplazada por `justify-content:flex-start` al final de la misma hoja; los botones, huecos y layout no cambian.
- **029, `gallery/core.css`:** retirados `width:28px` y `height:28px` de la primera `.gallerySearchBar svg`, anulados por la declaración posterior `22px`/`22px` del mismo selector, archivo y ámbito. Se mantienen stroke, relleno y la búsqueda activa.
- **030, `ai/review-large-media.css`:** retirada `font-size:11px` inicial de `.aiReviewFileCard .aiReviewData code`, anulada por `font-size:9px` posterior del mismo selector. Se conservan margen y altura de línea.
- Todas las reglas antiguas se reconstruyen solo en el test del hash histórico. Chromium sintético valida ancho efectivo del icono y alineación del pie. PWA, React, OAuth/Drive, Android, SW y Offline intactos. Pendiente CI/QA real, CSS 50/60 y Worker 648 continúa publicado hasta corte de diez cambios aceptados.

## Auditoría CSS 025–030 y clasificación final automatizada (05-Nov-2026)

- CI de código [42089280271](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42089280271) **2/2 SUCCESS** para el commit `6159a274057b434d5f76ec3ad5ac2e763940f52a`. Lotes 025–030 en `main`, sin promoción de Worker; **648 sigue público** hasta otro corte verificable.
- Inventario posterior a las seis limpiezas: **41 CSS físicos**, **122 selectores compartidos**, **53 sin propiedades en conflicto**, **69 por investigar** (incluye diferencias de tema), **16 solapamientos de propiedades dentro de un archivo** (antes 23), **2 candidatos con valor igual entre hojas** y **1 regla literal igual entre hojas**; este último es el reset `* { box-sizing: border-box }` en la PWA versus `public/cloud-info.css`, hoja independiente enlazada desde páginas HTML, NO CSS duplicado en el mismo bundle. **0 clases huérfanas detectadas, 0 imports faltantes y 0 hojas idénticas.**
- El informe `css-selector-triage.md` que adjunta GitHub Actions ahora abarca candidatos cruzados, propiedades repetidas dentro de hoja y reglas textualmente iguales. Su estado `investigar` no autoriza eliminar ni declarar cerrada la compuerta #18 sin estados reales.
- Comparación de capturas compiladas de Galería en 390 y 1280 px frente al Worker 648: composición estable; pequeñas variaciones de píxeles en Chromium sintético, sin aceptación física. No se certifican gestos, vídeo real ni 72 horas offline.
- **Plan CSS sigue 50/60**, con 02,18,25,30,34,35,54,56,57,60 pendientes. Estado físico sin pruebas inventadas. Ningún cambio a Android, SW, Drive o datos.
