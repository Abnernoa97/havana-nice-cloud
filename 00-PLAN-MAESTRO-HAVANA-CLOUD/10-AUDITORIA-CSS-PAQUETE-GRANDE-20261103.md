# HAVANA CLOUD — Auditoría y paquete grande CSS · 2026-11-03

## ACTUALIZACIÓN · PLAN MAESTRO CSS 2026-11-04 · CORTE 50 EN PREPARACIÓN

El cierre anterior de la fase CSS (434) **se conserva como registro histórico de aceptación operativa**, no como certificación de la nueva limpieza general. Actualmente el Plan Maestro de 60 pasos está en **44/60 pasos técnicos verificados**. La versión **publicada al 100 % sigue siendo Cloudflare 474**, no hay nueva publicación de los cambios de esta etapa.

**Cambios en `main` aún sin publicar:** retirados los antiguos archivos `core-polish-02.css` y `core-polish-03.css`, integrados en `src/styles/gallery/proportions.css`. Se eliminaron **cuatro bloques de reglas redundantes** (1,590 caracteres de declaraciones antiguas), sin reemplazarlos con archivos de parches. Ahora son **41 CSS (40 internos en diez carpetas + `public/cloud-info.css`)**, contra 42 en 474. Los 37 imports CSS PWA mantienen un orden controlado. CSS Vite **139.29 → 137.97 KB**, gzip **24.91 → 24.81 KB**. Los candidatos de selector repetido bajaron **138 → 124**; **no están certificados como 124 duplicaciones inútiles**.

**Pruebas automáticas** [41768851140](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41768851140): **2/2 SUCCESS**, 57 tests PWA, comparación de propiedades computadas a 360/390/414/500/520/521/600/601/820/1280 px y horizontal, modo reducido y diagnóstico sintético estilo/layout (no es benchmark del teléfono). **Pendientes** aceptación Samsung/iPhone, visor/videos reales y retención offline 24/48/72 h. No reinstalar APK 1.1.13 ni borrar cachés.

**Fuente actual:** [Plan Maestro CSS (44/60)](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md) y [corte 50 en preparación](23-CONCLUSIONES-CSS-GALERIA-Y-QA-CORTE-50-EN-PREPARACION.md). **Política:** próxima publicación solo al completar **50/60 pasos verificados**, con CI y rollback; conservar 474 mientras tanto.


## Aceptación de cierre estructural y backlog postergado · 2026-11-03T18:39Z

El propietario volvió a revisar la 434, reportó **«todo bien»** y decidió que botones de regreso, rapidez inicial y visualización de todas las fotos se tratarán **al final, directamente en `main` y sin parches**. Se da por **terminada la reorganización de CSS/diseño como fase de trabajo**; los ítems de QA visual exhaustiva que aparecían abajo **quedan diferidos para el refinamiento final**, en lugar de bloquear offline/caché. **No confundir esta decisión de alcance con evidencia de QA total en cada dispositivo.** [Nueva etapa y reglas](11-CIERRE-CSS-BASE-MAIN-Y-MEJORAS-POSTERGADAS-20261103.md).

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

## Aprobación física posterior · 2026-11-03T11:00Z

**El propietario respondió «Todo bien» después de probar la versión 434**. La verificación de Cloudflare confirma que el deployment `2b4dfdb3-6d50-4f5e-8a3b-bbd1cb1d468a` sigue sirviendo la versión **434 al 100 %**. La referencia física aprobada más reciente pasa de 432 a **434**.

La reorganización estructural y auditoría de fuentes quedaron aprobadas. **Permanece pendiente una matriz explícita de QA físico multidispositivo**, estados especiales, accesibilidad y estilos computados para declarar la fase CSS/diseño terminada al 100 %. No se han modificado archivos ejecutables de la app por esta anotación.
## Estado verificado

**Versión 434 publicada:** Cloudflare deployment `2b4dfdb3-6d50-4f5e-8a3b-bbd1cb1d468a` creado el **2026-11-03T10:49:13.405904Z**. Cloudflare API confirmó **434 al 100 % del tráfico** (UUID `b079a70b-f4e4-4d90-92a2-20533cfb4bc5`). **Versión 432** (`4b44cf42-2aea-4a48-be9b-47a653de3764`) conservada como última versión con **«Todo bien»** del propietario (2026-11-03T10:33Z) y referencia para rollback.

**No confundir:** La publicación y las pruebas automáticas están completas; **la prueba física de 434 todavía no está hecha**. No declarar la fase de diseño completa al 100 % sin QA multidispositivo y comprobaciones visuales. Tampoco afirmar que un 100 % de selectores está libre de duplicación funcional; detectar tal cosa requiere evaluar la cascada computada.

## Trabajo de estructura ejecutado

**Gran commit:** [`5e8c6de`](https://github.com/Abnernoa97/havana-nice-cloud/commit/5e8c6de97f87d52fc6fb3631acd0da4de9a9516f)

- Galería principal `gallery-core.css`, antes **2,014 líneas**: base; Galaxy polish 02 y 03; multiselección; panel de carpetas; diagnóstico de vídeo; eliminación de archivos. **7 secciones coherentes**; 6 archivos nuevos en `src/styles/gallery/`.
- IA `ai-center.css`, antes **1,721 líneas**: centro base; calidad/controles; acordeón; detalle; subpantallas; revisión multimedia. **6 secciones**; 5 archivos nuevos en `src/styles/ai/`.
- Detalles multimedia `media-details.css`, antes **423 líneas**: detalle/ubicación; miniaturas; visor de desplazamiento y rendimiento. **3 secciones**; 2 archivos nuevos en `src/styles/media/`.
- Papelera `trash.css`, antes **423 líneas**: visor de papelera; motor visual de galería de reciclaje. **2 secciones**; un archivo nuevo en `src/styles/trash/`.
- Duplicados `duplicates.css`, antes **501 líneas**: base y correcciones móviles. **2 secciones**; un archivo nuevo en `src/styles/duplicates/`.
- **15 módulos CSS nuevos**, **36 imports CSS explícitos** en el orden original de React/PWA (más estilos de componentes y páginas públicas). No se movieron cambios al backend ni código Android.
- Los cinco archivos fuente se reconstruyen **idénticos carácter por carácter** concatenando sus módulos en orden (digest FNV64 fijado en las pruebas). La prueba global de CSS conserva también el digest de la hoja histórica anterior a las depuraciones. **Ninguna declaración CSS, media query, selector, prioridad u orden se cambió en este lote**.

**Cambios posteriores de pruebas sin modificar comportamiento:** [`881844f`](https://github.com/Abnernoa97/havana-nice-cloud/commit/881844f16ff35f8896bd96fd057d57f7c96f5bd8) adapta la reconstrucción del CSS de IA a seis módulos y conserva el test del contenido histórico.

## Auditoría de propiedad y alcance

**Herramienta añadida:** [`scripts/css-audit.mjs`](https://github.com/Abnernoa97/havana-nice-cloud/blob/main/scripts/css-audit.mjs), mediante commit [`5102aa1`](https://github.com/Abnernoa97/havana-nice-cloud/commit/5102aa1172c3ed0ed75b227f0ddb6b652f4c7449). **Solo lectura**: recorre CSS y código cliente/backend/páginas públicas/Android, resuelve imports y enlaces de estilos, conserva clases de nombre dinámico (por ejemplo `albumCover-`), y señala posibles huérfanos **sin eliminarlos**.

**Resultado CI reproducible** ([GitHub Actions 41622149809](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41622149809), job PWA + Worker):

| Concepto | Resultado |
|---|---:|
| Hojas CSS inspeccionadas | 40 |
| Fuentes de ejecución inspeccionadas en CI | 59 |
| Clases CSS distintas reconocidas | 368 |
| Referencias de CSS / hojas alcanzables | 40 / 40 |
| Hojas sin referencia | 0 |
| Hojas referenciadas pero inexistentes | 0 |
| Selectores estáticamente sin consumidor evidente | 0 |
| Apariciones de `!important` | 432 |
| Pruebas de regresión ejecutadas en el primer job | 48 |
| Pruebas de regresión aprobadas en ese job | 48 |

**Limitación explícita:** el inventario de clases identifica nombres en código fuente, no ejecuta el navegador ni calcula estilos efectivos. Un selector presente puede ser redundante según especificidad o estado, y algunos nombres generados indirectamente pueden requerir consideración especial. **El dato «0 huérfanos evidentes» no es una garantía de «0 duplicados visuales».** Los `!important` permanecen donde su retirada podría alterar la apariencia. Es preferible mantener una anulación justificada a crear una regresión.

**CI definitiva:** [41622149809](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41622149809), **2/2 jobs success** (48/48 subpruebas del primer job). Cloudflare Workers Build `6966f8ae-0edc-4e60-aa56-11231c18f78b` **success**, Worker **434** subido y después **promovido manualmente**. Se comprobó que `script.etag`, vínculos, Durable Object, compatibilidad y ajustes de rutas eran equivalentes a 432 antes de promocionarlo. Se conserva `npx wrangler versions upload` en el build: ninguna futura compilación se publica sola.

## Pendiente antes del cierre 100 % y de iniciar offline/caché

- [ ] **QA físico 434 por el propietario**: inicio/sesión, galería y cuatro vistas, miniaturas, menús de tres puntos, ampliar fotografía, zoom, vídeo/pantalla completa, controles, arrastrar carpeta/medios, crear/mover/eliminar carpeta, perfil, papelera y regresar, y datos offline previamente guardados sin borrarlos.
- [ ] Comprobación de **PWA iPhone y escritorio**, no solo Android; tamaños de pantalla, `safe-area`, zoom, foco teclado, lectores de pantalla y movimiento reducido.
- [ ] Comparar visualmente capturas reales de 432 y 434 donde sea posible; investigar toda diferencia, aunque no existan cambios semánticos de CSS.
- [ ] Revisar superposiciones importantes con estilos computados en estados reales (especialmente galería, selección y visor). Mantener cambios sólo si pasa la comparación funcional y visual.
- [ ] Registrar aceptación final de la fase CSS. **Después** comenzar offline/caché; React/PWA y backend al final.

**Decisión de seguridad:** no eliminar más CSS basándose solo en búsquedas: **todas las hojas están referenciadas**, y no hay selector claramente huérfano en el inventario. Ninguna limpieza debe borrar lo que sigue funcionando. Para regresiones se puede restablecer Worker 432 mediante un deployment de esa versión. Android 1.1.13 y HAVANA NICE V2 permanecen intocados.
