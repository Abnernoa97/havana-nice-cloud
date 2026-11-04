# HAVANA CLOUD — INVENTARIO REACT Y MATRIZ DE MIGRACIÓN

**Línea base observada:** rama `main`, commit `72372558f2cccbd34f2837dcbafd8d40215a93aa` (documentación CSS); Worker de producción **491**, Android instalada **1.1.13**. El Worker/backend **no** es parte de esta fase.

## Diagnóstico que justifica la nueva arquitectura

| Punto comprobado | Línea base | Riesgo / decisión |
|---|---:|---|
| `src/main.tsx` | **9,089 líneas**, **367,755 bytes** en GitHub | Mezcla estado, vista, fetch, historial y carga; fragmentar por negocio sin alterar efectos |
| `App()` | Empieza alrededor de línea **1347** y continúa hasta el final del archivo | No mover parcialmente hooks; primero extraer funciones puras y componentes |
| `GalleryThumbnail` | ~línea **629** | Componente con propia gestión de recursos, dueño Galería |
| `ViewerPhotoSurface` | ~línea **782** | Componentes visor y gestos, no confundir con reproductor media |
| IA/fingerprints | ~líneas **230–620** | Worker dinámico usa `new URL('./ai-similarity.worker.ts', import.meta.url)`; preservar ruta exacta |
| Marcadores de API | ~53 referencias `/api/` | Revalidar request/response; no centralizar a ciegas |
| Uso de hooks React | ~160 llamadas | Riesgo de alterar identidad/orden, listeners y memoria |
| Referencias a historial | ~132 patrones | Proteger dueño único de `popstate` y Atrás Android |
| CSS principales | **38 imports** dentro de `main.tsx` | Orden aprobado inamovible mientras se migra bootstrap |
| Código Worker backend | `worker/index.ts` ~**117,793 bytes** | Congelado durante toda la etapa React; auditoría separada después |
| CI principal | 2 jobs en `.github/workflows/havana-cloud-main-ci.yml` | TypeScript PWA/Worker, npm build, tests Node, Chrome sintético, offline/Drive |
| CI base reciente | Run **41776125091**: 2/2 SUCCESS | Referencia verificable; no equivale a QA física completa |
| Ramas/PRs existentes | `main` + 6 ramas y 3 PR Android abiertos | No borrarlos como parte de React; preservar trabajo nativo |

## Archivo de origen → destino único propuesto

| Hoy | Destino final previsto | Condición de movimiento |
|---|---|---|
| `src/main.tsx` (bootstrap) | `src/app/main.tsx` | Solo al final, un root/SW y `index.html` actualizado atómicamente |
| `src/main.tsx` (`App`) | `src/app/App.tsx` | Composición y hooks estabilizados, sin wrappers ni copia del root |
| `src/main.tsx` (`GalleryThumbnail`) | `src/features/gallery/GalleryThumbnail.tsx` | Paridad de imágenes, cleanup y errores de recursos |
| `src/main.tsx` (`ViewerPhotoSurface`) | `src/features/viewer/ViewerPhotoSurface.tsx` | Zoom/gestos/scroll-snap iguales y listeners únicos |
| `src/gallery-paths.ts` | `src/features/gallery/paths.ts` | Funciones puras, actualización de imports/tests/workflow |
| `src/gallery-catalog-pure.ts` | `src/features/gallery/catalog.ts` | Misma identidad de referencias y orden |
| `src/folder-drag-order.ts` | `src/features/gallery/drag-order.ts` | Mantener primer preview instantáneo y drop final |
| `src/navigation-history.ts` | `src/components/navigation/history.ts` | Decisión pura; un solo `popstate` sigue en dueño principal |
| `src/media-utilities.ts` | `src/features/media/utilities.ts` | Mismos formatos, confirmaciones de borrado por lote |
| `src/offline.ts` | `src/features/offline/engine.ts` | Congelar esquema, cache keys y datos; migración al final de pruebas |
| `src/local-first-cache.ts` | `src/features/offline/cache.ts` | Preservar misma versión de foto, recibos y comportamiento |
| `src/local-first-thumbnails.ts` | `src/features/offline/thumbnails.ts` | Mismas rutas y previews offline, no migración de caché |
| `src/offline-sync-{guard,coordination}.ts` | `src/features/offline/` | Preservar condiciones de sync, cero polling extra |
| `src/SemanticSearch.tsx`, `src/ai-similarity.worker.ts`, `src/semantic-search.worker.ts` | `src/features/ai/` | Ajustar todas las rutas de workers y CSS, comprobar carga runtime |
| `src/ai-review-pure.ts`, `src/ai-fingerprint-cache.ts` | `src/features/ai/` | Fingerprints, checksums y cache sin cambios |
| `src/video-web-probe.ts`, `src/native-video-cache-recovery.ts` | `src/features/media/` | Mantener video web y WebView existentes |
| `src/HavanaNiceAppProfile.tsx`, `src/CloudflareUsage.tsx` | `src/features/profile/` | CSS imports ajustados, perfil y cuotas con UI igual |
| `src/PublicInfoPage.tsx` | `src/components/common/` | Mantener páginas públicas y SEO/URL visible |
| `src/UnifiedCloudDiagnostics.tsx`, `src/cloud-diagnostics.ts` | `src/services/` | No alterar logs, consumo ni endpoints |
| `src/cloud-activity.ts`, `src/gallery-resource-telemetry.ts` | `src/services/` + adaptador Galería si se necesita | Una medición por acción, sin observadores dobles |
| `src/auto-drive-sync-schedule.ts`, `src/catalog-conditional-version.ts` | `src/features/drive/` o `services/` según consumidores reales | No alterar OAuth, ETag ni periodicidad |
| `src/styles/**` | `src/styles/**` | **Sin reorganización CSS en esta etapa** |

**Pendiente de confirmar por dependencias:** componentes/funciones internas de `src/main.tsx` y funciones concretas a separar en `hooks/` y `services/`. Los destinos anteriores son asignaciones de responsabilidad, **no archivos ya movidos**.

## Contratos de migración que rompemos únicamente si están verificados

1. `index.html` importa **ahora** `/src/main.tsx`; no modificarlo antes de tener `src/app/main.tsx` funcional real.
2. `src/main.tsx` registra SW y crea React root al final; no duplicar esos efectos durante transición.
3. El test `tests/css-source-order.test.mjs` lee `src/main.tsx` y valida el orden CSS; al mover bootstrap habrá que transferir también la prueba sin debilitarla.
4. Los tests `gallery-paths`, `gallery-catalog-pure`, `navigation-history`, `folder-drag-main407` y `media-utilities` apuntan hoy a rutas originales; mover archivo **y** tests/compilación en el mismo commit.
5. `.github/workflows/havana-cloud-main-ci.yml` compila rutas fuente explícitas con esbuild; reescribirlas cuando cada fuente cambie de dueño.
6. `tsconfig.app.json` incluye `src` y usa `moduleResolution:Bundler`; conservar TypeScript estricto y sinEmit.
7. `src/SemanticSearch.tsx` importa la hoja AI y el módulo offline de forma relativa; el cambio de ubicación debe ajustar CSS y servicios.
8. `new URL('./ai-similarity.worker.ts', import.meta.url)` se usa al menos dos veces; no romperlo por mover IA.
9. Native Android escucha mismo historial y botones Atrás: no duplicar `popstate` ni su lógica.
10. Ningún worker, foto, cache, clave de sesión o dato privado debe eliminarse durante refactor React.

## Estado del primer lote

Los pasos 01–06 de auditoría están acreditados. La migración de código comienza únicamente con archivos puros y tests de salida idéntica. Al completar 10/60 se entrega commit, CI y mediciones sin desplegar el cambio por sorpresa.

## Primera migración atómica — ejecutada en `main`

- `src/gallery-paths.ts` pasó a `src/features/gallery/paths.ts` sin modificar un carácter del módulo puro.
- `src/navigation-history.ts` pasó a `src/components/navigation/history.ts` sin modificar un carácter de la decisión canónica Atrás.
- Se sustituyeron los dos imports correspondientes en `src/main.tsx` y los orígenes de compilación esbuild en el workflow CI. Sus nombres de artefactos de prueba se conservaron para no modificar el contrato de los tests.
- Las dos rutas originales fueron borradas del árbol Git; no son shims, no hay archivos antiguos duplicados. El test arquitectónico refuerza estos requisitos.
- El inventario inicial anterior describe las rutas **antes** de esta primera migración y sirve como línea base de comparación.
