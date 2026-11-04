# HAVANA CLOUD · Inventario maestro CSS 40/40 — Primer lote de ejecución

**Referencia:** `main` 271f7c599ec6e5b8f0ba74083ea8bf0986478bed. **Producción:** Worker 464 (no modificada).  
**Inicio:** 3 de noviembre de 2026 (CDMX) · Lote CSS 001.

## Inventario y propiedad por archivo

El inventario de **40 CSS** deriva del árbol real de GitHub. El **destino es provisional** para las reglas que cruzan componentes; la reubicación de estas requiere auditoría de cascada y consumidores. No equiparar estilos repetidos con basura.

| Ruta antes del lote | Destino asignado o propuesto | Propietario | Estado |
|---|---|---|---|
| `public/cloud-info.css` | `public/cloud-info.css` | Página pública estática (mantener URL) | Excepción |
| `src/cloudflare-usage.css` | `src/styles/profile/cloudflare-usage.css` | Estadísticas de almacenamiento (validar vista) | Por confirmar |
| `src/havana-nice-app-profile.css` | `src/styles/profile/havana-nice-app-profile.css` | Perfil | Pendiente |
| `src/semantic-search.css` | `src/styles/ai/semantic-search.css` | IA | Pendiente |
| `src/style.css` | `src/styles/base/global.css` | Base | Pendiente |
| `src/styles/ai-center.css` | `src/styles/ai/ai-center.css` | IA | Pendiente |
| `src/styles/ai-review.css` | `src/styles/ai/ai-review.css` | IA | Pendiente |
| `src/styles/ai/module-accordion.css` | `src/styles/ai/module-accordion.css` | IA | Pendiente |
| `src/styles/ai/module-subscreens.css` | `src/styles/ai/module-subscreens.css` | IA | Pendiente |
| `src/styles/ai/quality-and-controls.css` | `src/styles/ai/quality-and-controls.css` | IA | Pendiente |
| `src/styles/ai/review-detail.css` | `src/styles/ai/review-detail.css` | IA | Pendiente |
| `src/styles/ai/review-large-media.css` | `src/styles/media/review-large-media.css` | Media (verificar consumidor real) | Por confirmar |
| `src/styles/drive-setup.css` | `src/styles/drive/setup.css` | Drive | Lote 01 |
| `src/styles/duplicates.css` | `src/styles/duplicates/duplicates.css` | Duplicados | Pendiente |
| `src/styles/duplicates/mobile-layout.css` | `src/styles/duplicates/mobile-layout.css` | Duplicados | Pendiente |
| `src/styles/editorial-palette.css` | `src/styles/base/editorial-palette.css` | Base | Pendiente |
| `src/styles/galaxy-profile.css` | `src/styles/profile/galaxy-profile.css` | Perfil | Pendiente |
| `src/styles/gallery-core.css` | `src/styles/gallery/gallery-core.css` | Galería | Pendiente |
| `src/styles/gallery-drag-drop.css` | `src/styles/gallery/gallery-drag-drop.css` | Galería | Pendiente |
| `src/styles/gallery-folder-actions.css` | `src/styles/gallery/gallery-folder-actions.css` | Galería | Pendiente |
| `src/styles/gallery-interactions.css` | `src/styles/gallery/gallery-interactions.css` | Galería | Pendiente |
| `src/styles/gallery-list-trash.css` | `src/styles/gallery/gallery-list-trash.css` | Galería y papelera compartida | Por confirmar |
| `src/styles/gallery-viewer-polish.css` | `src/styles/media/gallery-viewer-polish.css` | Media (verificar consumidor real) | Por confirmar |
| `src/styles/gallery/core-polish-02.css` | `src/styles/gallery/core-polish-02.css` | Galería | Pendiente |
| `src/styles/gallery/core-polish-03.css` | `src/styles/gallery/core-polish-03.css` | Galería | Pendiente |
| `src/styles/gallery/folder-action-sheet.css` | `src/styles/gallery/folder-action-sheet.css` | Galería | Pendiente |
| `src/styles/gallery/media-delete.css` | `src/styles/media/media-delete.css` | Media (verificar consumidor real) | Por confirmar |
| `src/styles/gallery/multi-select.css` | `src/styles/gallery/multi-select.css` | Galería | Pendiente |
| `src/styles/gallery/video-diagnostics.css` | `src/styles/media/video-diagnostics.css` | Media (verificar consumidor real) | Por confirmar |
| `src/styles/library-browser.css` | `src/styles/gallery/library-browser.css` | Galería | Pendiente |
| `src/styles/media-details.css` | `src/styles/media/media-details.css` | Media (verificar consumidor real) | Por confirmar |
| `src/styles/media/media-thumbnails.css` | `src/styles/media/media-thumbnails.css` | Media (verificar consumidor real) | Por confirmar |
| `src/styles/media/swipe-viewer.css` | `src/styles/media/swipe-viewer.css` | Media (verificar consumidor real) | Por confirmar |
| `src/styles/offline-profile.css` | `src/styles/offline/profile.css` | Offline | Lote 01 |
| `src/styles/one-ui-gallery.css` | `src/styles/gallery/one-ui-gallery.css` | Galería | Pendiente |
| `src/styles/profile-screen.css` | `src/styles/profile/profile-screen.css` | Perfil | Pendiente |
| `src/styles/public-pages.css` | `src/styles/public/pages.css` | Páginas públicas PWA | Lote 01 |
| `src/styles/trash.css` | `src/styles/trash/trash.css` | Papelera | Pendiente |
| `src/styles/trash/gallery-engine.css` | `src/styles/gallery/gallery-engine.css` | Galería | Pendiente |
| `src/styles/unified-library.css` | `src/styles/unified-library.css` | Por investigar | Por confirmar |

## Lote 001 — Reubicación atómica de estilos independientes

- `src/styles/public-pages.css` → `src/styles/public/pages.css` (mismo contenido).
- `src/styles/drive-setup.css` → `src/styles/drive/setup.css` (mismo contenido).
- `src/styles/offline-profile.css` → `src/styles/offline/profile.css` (mismo contenido).
- Cambio de **exactamente tres importaciones** en `src/main.tsx`, cada una en la **misma posición relativa**.
- Actualizar exclusivamente los nombres de rutas en `tests/css-source-order.test.mjs`. Conservar las verificaciones de digest del CSS concatenado y todas las pruebas existentes.
- Ninguno de los tres CSS contiene `url(...)` ni `@import` que pudieran resolverse incorrectamente al moverlos.
- **Cero modificaciones de las declaraciones CSS**: el SHA de blob original se reutiliza en Git para cada destino, de forma que el contenido es byte por byte idéntico.
- Cambio agrupado en **un solo commit atómico de Git**: nunca queda `main` con imports a rutas inexistentes.
- **No publicar automáticamente**. Verificar TypeScript, pruebas CSS, compilación, CI, CSS bundle y visualización real antes de promover un Worker nuevo.

## Análisis preliminar de cascada — áreas de prioridad

En una inspección de 16 archivos CSS activos se detectaron **346 apariciones de `!important`**, sin que ello implique 346 errores. Se encontraron 15 selectores repetidos entre **tres o más** de esos archivos; ejemplos: `.gallerySearchBar`, `.galleryViewMenu`, `.galleryHeaderActions button`, `.bottomDock`, `.mediaPreview`. Comparar los estados visuales y el origen de cada declaración antes de eliminar.

Se conservan `gallery-core`, `core-polish-02`, `core-polish-03`, `one-ui-gallery` y otros archivos de galería hasta establecer qué reglas son funcionales. Las páginas públicas, el panel offline y Drive no se mezclan con el propio CSS de la galería.

## Resultado real del lote 001 — comprobado

- Commit `40fc51714a0e678f100ec66e2c2b0d29c17b9327` en `main`: **tres traslados + rutas de imports + pruebas**, todo en una operación atómica de Git.
- GitHub después del commit: **40 archivos CSS**; exactamente los tres destinos nuevos están presentes y exactamente las tres rutas originales dejaron de existir. Los SHA de blob CSS son **idénticos** a los originales.
- [GitHub Actions 41761014713](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41761014713): **2/2 trabajos aprobados**, incluyendo pruebas de orden/fuentes CSS, types, compilación y QA calculado con Chrome.
- Cloudflare Builds: `success` para `40fc517`. **No hubo promoción**; la versión pública verificada al cerrar este lote sigue siendo la **464 al 100 %**.
- QA físico en Samsung/iPhone/escritorio del **nuevo lote** aún no aprobado. Ninguna reducción ni eliminación de declaraciones CSS se atribuye a este movimiento.

## Criterios para siguiente lote

1. CI CSS y compilación completa aprobadas para el commit exacto; reconstrucción del CSS concatenado intacta.
2. Inspección de los archivos del lote en su nueva ubicación; sin duplicados físicos ni imports rotos.
3. Producción 464 preservada hasta validación y autorización de promoción.
4. Fase de limpieza de reglas duplicadas en galería solo después de mapa de propiedad y auditoría de cascada real.
5. Mantener el QA offline A–F 24/48/72 horas independiente y sin modificar cachés del teléfono.
