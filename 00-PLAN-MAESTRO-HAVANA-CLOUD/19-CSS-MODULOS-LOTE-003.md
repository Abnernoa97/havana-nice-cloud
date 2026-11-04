# HAVANA CLOUD — Lote CSS 003 · Reorganización por propietarios

**Base `main`:** `efa2fb39221fc47b113d88cee1b27441d32a5c9e` · **Lote previo:** `efa2fb39221fc47b113d88cee1b27441d32a5c9e` (CI 2/2 SUCCESS).  
**No se han modificado las declaraciones CSS ni los motores de la aplicación.**

## Movimientos atómicos de este lote

| Archivo de origen | Ubicación por responsabilidad | Bytes |
|---|---|---:|
| `src/style.css` | `src/styles/base/global.css` | 3144 |
| `src/styles/editorial-palette.css` | `src/styles/base/editorial-palette.css` | 3378 |
| `src/styles/profile-screen.css` | `src/styles/profile/screen.css` | 926 |
| `src/styles/galaxy-profile.css` | `src/styles/profile/galaxy-profile.css` | 7386 |
| `src/havana-nice-app-profile.css` | `src/styles/profile/havana-nice-app-profile.css` | 2898 |
| `src/cloudflare-usage.css` | `src/styles/profile/cloudflare-usage.css` | 5019 |
| `src/styles/media-details.css` | `src/styles/media/details.css` | 2598 |
| `src/styles/gallery-viewer-polish.css` | `src/styles/media/gallery-viewer.css` | 7110 |
| `src/styles/gallery/video-diagnostics.css` | `src/styles/media/video-diagnostics.css` | 2747 |
| `src/styles/trash.css` | `src/styles/trash/core.css` | 2303 |
| `src/styles/duplicates.css` | `src/styles/duplicates/core.css` | 6104 |
| `src/styles/ai-center.css` | `src/styles/ai/center.css` | 7192 |
| `src/styles/ai-review.css` | `src/styles/ai/review.css` | 3320 |
| `src/semantic-search.css` | `src/styles/ai/semantic-search.css` | 7963 |

Los catorce nuevos archivos reutilizan los **mismos SHA de blob** que sus catorce archivos originales. Se eliminan rutas originales, se sustituyen imports de `src/main.tsx` **sin cambiar posiciones** y los tres componentes independientes `CloudflareUsage`, `HavanaNiceAppProfile`, `SemanticSearch` conservan sus importaciones locales apuntando a la nueva sección. `tests/css-source-order.test.mjs` comprueba la concatenación por orden y las referencias históricas ya actualizadas.

## Alcance y excepciones importantes

- `src/styles/base/global.css` contiene reglas generales sin cambio de contenido. `editorial-palette.css` sigue siendo un estilo de tema con prioridades globales: trasladarlo a `base/` **no significa que estén unificadas todas sus reglas**.
- `src/styles/profile/` agrupa perfil y estadísticas; se requiere probar pantallas reales antes de declarar la integración concluida.
- `src/styles/media/` incluye visor, miniaturas, detalles y diagnóstico de video. Este traslado es **solo visual**, no toca API de videos.
- `src/styles/trash/`, `duplicates/`, `ai/` agrupan ahora sus CSS raíz y submódulos existentes.
- **Excepción:** `public/cloud-info.css` se mantiene separado con ruta pública. **Cruce:** `gallery/list-trash.css` se conserva dentro de galería hasta separar visualmente las reglas de papelera con regresiones.
- No se crearon carpetas, motores o versiones `polish-04`; se reutilizan las carpetas por propietario.

## Verificación y puerta de calidad

1. Recontar 40 CSS totales y comprobar igualdad de SHA en cada uno de los 14 movimientos.
2. Comprobar importaciones de los 36 CSS del flujo principal y los 3 CSS de componentes, más el activo público.
3. Ejecutar CI de TypeScript, bundles, inspección CSS y pruebas offline/Drive/quotas; dos jobs aprobados.
4. Comparar CSS generado por Vite y los estilos calculados con versiones previas; no afirmar igualdad de capturas físicas hasta ensayarlas.
5. Mantener Worker 465 publicado hasta cumplir el próximo corte **20/60** y QA; no borrar cachés en Samsung ni iPhone.

**Pendiente de fase siguiente:** consolidar reglas superpuestas del tema editorial, galería One UI y visor; retirar exclusivamente reglas que se demuestren sin efecto.
