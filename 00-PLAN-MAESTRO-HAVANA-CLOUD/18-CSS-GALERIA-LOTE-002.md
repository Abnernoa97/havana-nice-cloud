# HAVANA CLOUD — Lote CSS 002 · Galería modular y mapa de conflictos

**Base main:** `a0d19eebe002abeccbb7eaf59f11289a384c5582` · **Worker de referencia:** 465, sin cambio funcional en la aplicación.  
**Tipo:** traslado físico de archivos con blobs originales idénticos; importaciones y pruebas actualizadas en una sola transacción Git. **No se ha eliminado todavía una regla visual.**

## Archivos reubicados sin alterar una sola declaración CSS

| Origen | Destino | Bytes |
|---|---|---:|
| `src/styles/library-browser.css` | `src/styles/gallery/library-browser.css` | 3224 |
| `src/styles/unified-library.css` | `src/styles/gallery/unified-library.css` | 6428 |
| `src/styles/gallery-core.css` | `src/styles/gallery/core.css` | 6676 |
| `src/styles/gallery-interactions.css` | `src/styles/gallery/interactions.css` | 7207 |
| `src/styles/gallery-folder-actions.css` | `src/styles/gallery/folder-actions.css` | 5572 |
| `src/styles/gallery-drag-drop.css` | `src/styles/gallery/drag-drop.css` | 4605 |
| `src/styles/gallery-list-trash.css` | `src/styles/gallery/list-trash.css` | 6115 |
| `src/styles/one-ui-gallery.css` | `src/styles/gallery/one-ui.css` | 7344 |

**Garantías estructurales:** exactamente ocho rutas viejas eliminadas, ocho nuevas con el **mismo SHA de blob** (contenido byte por byte idéntico), ocho imports de `src/main.tsx` sustituídos **en la misma posición**, referencias renombradas en `tests/css-source-order.test.mjs` y `tests/folder-drag-main407.test.mjs`. La cascada real permanece en el orden anterior; no agregar un segundo import ni reglas de prioridad extra. No tocar `core-polish-02`, `core-polish-03` ni media/cachés.

## Auditoría de superposición: hallazgos vs. basura

En inspección anterior de 16 hojas, **346 `!important`** y **15 selectores presentes en al menos tres archivos**. Esto no equivale a 346 errores ni 15 duplicaciones funcionales. Las reglas comparten nombres por razones diferentes: tema editorial, tamaños de pantalla, visibilidad de elementos y estados. Solo se retirará una declaración después de probar que la sustitución genera la misma propiedad calculada, dentro y fuera de `@media`.

| Selectores a revisar | Hojas con incidencia | Riesgo |
|---|---|---|
| `.gallerySearchBar` | `gallery/core.css`, `gallery/core-polish-02.css`, `gallery/core-polish-03.css` | búsqueda y teclado móvil |
| `.galleryViewMenu` | `gallery/core.css`, `gallery/core-polish-02.css`, `gallery/interactions.css` | overlays, animación, z-index |
| `.galleryHeaderActions button` | `gallery/core.css`, `gallery/core-polish-02.css`, `gallery/core-polish-03.css` | botones de cabecera |
| `.bottomDock` | `gallery/unified-library.css`, `gallery/interactions.css`, `editorial-palette.css` | dock Android, safe-area |
| `.mediaPreview` | `gallery/library-browser.css`, tema, acciones carpetas | miniaturas y estados |

**Decisiones previas de seguridad:** las clases dinámicas y los estados de Samsung no pueden marcarse como huérfanos solo por no aparecer literalmente en un HTML. `gallery/list-trash.css` incluye reglas de papelera y mantiene una propiedad compartida **temporalmente documentada**; su división se hará cuando exista prueba real de paridad para galería y papelera.

## Próxima puerta del plan

- Ejecutar CI 2/2 y `scripts/css-browser-qa.mjs` del lote. Verificar CSS en 500/820/1280 px con modo reducido; el bundle debería mantener la misma hoja final ya que los bytes de CSS no cambian.
- Completar la auditoría en profundidad de `core-polish-02/03`, `one-ui` y estilos del dock antes de eliminar reglas superpuestas.
- **Publicación por cortes 10/20/30/40/50/60**, nunca mientras falten pruebas ni como respuesta automática a un commit. La siguiente publicación se evalúa en 20/60, no por este lote.
- La 465 sigue siendo la referencia física del usuario; pruebas de retención offline 24/48/72h siguen separadas.
