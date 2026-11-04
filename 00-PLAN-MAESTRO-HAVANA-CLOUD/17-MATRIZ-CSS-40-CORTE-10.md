# HAVANA CLOUD · Matriz CSS 40/40 y cierre del primer corte de 10 pasos

**SHA inicial de referencia:** `9ae8b0dbd28be3d79d32e73ca0a552d39a63f0c2`. **Producción previamente confirmada:** Worker 464.

## Paso 09 — CSS público

`public/cloud-info.css` es un recurso estático en `public/`, servido como `/cloud-info.css` y distinto de los 36 imports principales y las tres hojas de componentes. **Consumidores reales verificados posteriormente:** `public/about.html`, `public/privacy.html` y `public/terms.html`, cada uno con `<link rel="stylesheet" href="/cloud-info.css">`. No está obsoleto ni debe moverse sin actualizar esas páginas. Esta corrección de auditoría sustituye la incertidumbre de la primera versión del informe.

## Paso 10 — Mapa completo por propietario, consumidor y prueba

**Inventario:** 40 CSS. **Consumidores internos conocidos:** 36 imports directos en `main.tsx` y 3 imports locales desde `CloudflareUsage.tsx`, `HavanaNiceAppProfile.tsx` y `SemanticSearch.tsx`. **Excepción:** 1 CSS de `public/` sin referencia interna demostrada.

| CSS actual | Consumidor | Responsable | Destino planeado | Prueba de referencia | Estado |
|---|---|---|---|---|---|
| `public/cloud-info.css` | Recurso público independiente | Página pública estática | `public/cloud-info.css` | Acceso /cloud-info.css; referencias externas por confirmar | Excepción |
| `src/cloudflare-usage.css` | src/CloudflareUsage.tsx | Perfil / estadísticas | `src/styles/profile/cloudflare-usage.css` | Contadores del panel | Propuesto |
| `src/havana-nice-app-profile.css` | src/HavanaNiceAppProfile.tsx | Perfil | `src/styles/profile/havana-nice-app-profile.css` | Pantalla de perfil | Propuesto |
| `src/semantic-search.css` | src/SemanticSearch.tsx | IA | `src/styles/ai/semantic-search.css` | Búsqueda IA | Propuesto |
| `src/style.css` | Import PWA main.tsx | Base | `src/styles/base/global.css` | Pantalla login, estilos globales | Pendiente |
| `src/styles/ai-center.css` | Import PWA main.tsx | IA | `src/styles/ai/ai-center.css` | IA y revisión | Propuesto |
| `src/styles/ai-review.css` | Import PWA main.tsx | IA | `src/styles/ai/ai-review.css` | IA y revisión | Propuesto |
| `src/styles/ai/module-accordion.css` | Import PWA main.tsx | IA | `src/styles/ai/module-accordion.css` | IA y revisión | Propuesto |
| `src/styles/ai/module-subscreens.css` | Import PWA main.tsx | IA | `src/styles/ai/module-subscreens.css` | IA y revisión | Propuesto |
| `src/styles/ai/quality-and-controls.css` | Import PWA main.tsx | IA | `src/styles/ai/quality-and-controls.css` | IA y revisión | Propuesto |
| `src/styles/ai/review-detail.css` | Import PWA main.tsx | IA | `src/styles/ai/review-detail.css` | IA y revisión | Propuesto |
| `src/styles/ai/review-large-media.css` | Import PWA main.tsx | Media | `src/styles/media/review-large-media.css` | Visor, video, miniaturas | Propuesto |
| `src/styles/drive/setup.css` | Import PWA main.tsx | Drive | `src/styles/drive/setup.css` | Formulario Drive | Movido / propuesto |
| `src/styles/duplicates.css` | Import PWA main.tsx | Duplicados | `src/styles/duplicates/duplicates.css` | Comparación de duplicados | Propuesto |
| `src/styles/duplicates/mobile-layout.css` | Import PWA main.tsx | Duplicados | `src/styles/duplicates/mobile-layout.css` | Comparación de duplicados | Propuesto |
| `src/styles/editorial-palette.css` | Import PWA main.tsx | Base | `src/styles/base/editorial-palette.css` | Tema y colores calculados | Propuesto |
| `src/styles/galaxy-profile.css` | Import PWA main.tsx | Perfil | `src/styles/profile/galaxy-profile.css` | Perfil y navegación | Propuesto |
| `src/styles/gallery-core.css` | Import PWA main.tsx | Galería | `src/styles/gallery/gallery-core.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/gallery-drag-drop.css` | Import PWA main.tsx | Galería | `src/styles/gallery/gallery-drag-drop.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/gallery-folder-actions.css` | Import PWA main.tsx | Galería | `src/styles/gallery/gallery-folder-actions.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/gallery-interactions.css` | Import PWA main.tsx | Galería | `src/styles/gallery/gallery-interactions.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/gallery-list-trash.css` | Import PWA main.tsx | Galería / papelera | `src/styles/gallery-list-trash.css` | Lista y papelera (separar tras QA) | Mixto |
| `src/styles/gallery-viewer-polish.css` | Import PWA main.tsx | Media | `src/styles/media/gallery-viewer-polish.css` | Visor y barra | Propuesto |
| `src/styles/gallery/core-polish-02.css` | Import PWA main.tsx | Galería | `src/styles/gallery/core-polish-02.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/gallery/core-polish-03.css` | Import PWA main.tsx | Galería | `src/styles/gallery/core-polish-03.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/gallery/folder-action-sheet.css` | Import PWA main.tsx | Galería | `src/styles/gallery/folder-action-sheet.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/gallery/media-delete.css` | Import PWA main.tsx | Media | `src/styles/media/media-delete.css` | Visor, video, miniaturas | Propuesto |
| `src/styles/gallery/multi-select.css` | Import PWA main.tsx | Galería | `src/styles/gallery/multi-select.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/gallery/video-diagnostics.css` | Import PWA main.tsx | Media | `src/styles/media/video-diagnostics.css` | Visor, video, miniaturas | Propuesto |
| `src/styles/library-browser.css` | Import PWA main.tsx | Galería | `src/styles/gallery/library-browser.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/media-details.css` | Import PWA main.tsx | Media | `src/styles/media/media-details.css` | Visor, video, miniaturas | Propuesto |
| `src/styles/media/media-thumbnails.css` | Import PWA main.tsx | Media | `src/styles/media/media-thumbnails.css` | Visor, video, miniaturas | Propuesto |
| `src/styles/media/swipe-viewer.css` | Import PWA main.tsx | Media | `src/styles/media/swipe-viewer.css` | Visor, video, miniaturas | Propuesto |
| `src/styles/offline/profile.css` | Import PWA main.tsx | Offline | `src/styles/offline/profile.css` | Tarjeta Smart Offline Sync | Movido / propuesto |
| `src/styles/one-ui-gallery.css` | Import PWA main.tsx | Galería | `src/styles/gallery/one-ui-gallery.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/profile-screen.css` | Import PWA main.tsx | Perfil | `src/styles/profile/profile-screen.css` | Perfil y navegación | Propuesto |
| `src/styles/public/pages.css` | Import PWA main.tsx | Páginas públicas | `src/styles/public/pages.css` | About / Privacy / Terms | Movido / propuesto |
| `src/styles/trash.css` | Import PWA main.tsx | Papelera | `src/styles/trash/trash.css` | Selección / restauración | Propuesto |
| `src/styles/trash/gallery-engine.css` | Import PWA main.tsx | Galería | `src/styles/gallery/gallery-engine.css` | Álbum, búsqueda, selección y gestos | Propuesto |
| `src/styles/unified-library.css` | Import PWA main.tsx | Galería | `src/styles/gallery/unified-library.css` | Álbum, búsqueda, selección y gestos | Propuesto |

## Paso 14 — Carpetas Offline, Drive y Public

`src/styles/offline/profile.css`, `src/styles/drive/setup.css` y `src/styles/public/pages.css` ya existen tras el lote 001 y conservan sus bytes originales. `public/cloud-info.css` se deja como excepción por URL pública. La migración no altera motores, datos ni sincronización.

## Galería pendiente de limpieza

En una muestra de 16 hojas CSS se contaron 346 usos de `!important` y 15 selectores presentes en tres o más archivos. Estas cifras detectan conflictos potenciales, **no prueban basura**. Las capas `gallery-core`, `core-polish-02`, `core-polish-03` y `one-ui-gallery` requieren comparación de cascada antes de retirar declaraciones.

## Publicación real del primer corte · Worker 465

- **Despliegue confirmado**: Worker **465 al 100 %** (Cloudflare deployment `0ff806c4-aa6d-49c1-9cd0-5b3219554e39`, creado 2026-11-04T02:36:12Z).
- **Fuente de código compilado**: commit `40fc51714a0e678f100ec66e2c2b0d29c17b9327`; CI [41761014713](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41761014713) **2/2 SUCCESS** y Cloudflare Builds `success`.
- **Mismo código backend** (etag del Worker idéntico), mismos 7 bindings y misma compatibilidad que 464; solamente se reorganizaron los 3 CSS y sus rutas, sin modificar sus bytes.
- **Rollback**: Worker **464** (`d8162a48-346a-4cc8-85b0-e31a5a3738b2`) disponible como recuperación.
- **QA físico pendiente**: verificar Samsung/Android 1.1.13, iPhone PWA y escritorio, incluido modo avión y reconexión. No borrar datos ni caché.
- **Política de publicación**: siguiente corte previsto al completar **20/60** pasos verificados (no basta sumar commits).

## Corte 10/60

El corte aplica el código del lote `40fc517` (tres CSS reubicados sin cambiar contenido ni orden; 40 CSS antes y después), siempre que su CI 41761014713 siga aprobada y el build de Cloudflare corresponda exactamente a ese código. El deploy debe conservar bindings y punto de rollback 464. El test físico posterior de Samsung/iPhone no se sustituye por tests sintéticos.