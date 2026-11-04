# HAVANA CLOUD — React · Galería y Visor · Corte 22/60

**Repositorio:** `Abnernoa97/havana-nice-cloud` · rama `main`  
**Último código aprobado por CI:** `4ea57662e206052838fae75048a3f459aad644a3`  
**Worker público:** 497 (conservado, sin publicar cambios intermedios)  
**CI:** [41784447303](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41784447303) · dos jobs correctos · **71/71 tests PWA**.

## Lo que se hizo realmente

**Extracción, no movimiento simbólico.** Se trasladaron completos dos componentes React desde el único `src/main.tsx`:

| Antes en `main.tsx` | Dueño ahora | Responsabilidad |
|---|---|---|
| `GalleryThumbnail` | `src/features/gallery/GalleryThumbnail.tsx` | Miniatura, IntersectionObserver, versión autorizada, fallback/reintento, cleanup |
| `ViewerPhotoSurface` | `src/features/viewer/ViewerPhotoSurface.tsx` | Visor de foto, cache-first, swipe-preload local, zoom y gestos, limpieza |
| `MediaRecord`, `LocalThumbnailPermission` | `src/features/media/types.ts` | Contrato único de tipos para `main`, Galería y Visor |

**Resultado medido:** `main.tsx` **9089 → 8345 líneas** (−744), manteniendo una sola raíz React, los mismos elementos JSX y la misma secuencia de hojas CSS. Se eliminaron los cuerpos anteriores; no se crearon proxies o copias.

## Protecciones que no se tocaron

- `GalleryThumbnail`: no abre miniaturas locales online sin verificación de versión/catálogo. Comprueba recibos locales antes de iniciar red, preserva fallback de foto y reintentos de video, y cierra temporizadores/Blob URLs.
- `ViewerPhotoSurface`: mantiene `prepareLocal` limitado a la diapositiva activa y vecina, no precarga originales por temporizador, no abre red al preparar un vecino offline, y carga originales solamente con zoom explícito ≥2.25x.
- Zoom y gestos: se preservan `touchstart/move/end/cancel`, puntero y doble toque, valores originales, medición de geometría y limpieza de `requestAnimationFrame` y timeouts.
- Datos y red: no se cambiaron endpoints, autenticación, Service Worker, catálogos, IndexedDB, Cache Storage, Google Drive, Durable Objects ni Android nativo.

## QA automático y diferencias de build

- `tests/react-architecture.test.mjs` verifica dueños únicos y ausencia de cuerpos duplicados, además de la limpieza de recursos sensibles.
- `tests/local-first-phase01`, `phase04` y `phase04-no-black-gap` buscan ahora la implementación real del visor. `css-source-order` también incluye los nuevos consumidores.
- La primera compilación señaló una declaración local duplicada de `LocalThumbnailPermission` y una nueva prueba indicó cinco miniaturas cuando el árbol contiene cuatro. Se corrigieron ambos puntos sin alterar lógica visual.
- **CI final aprobada:** 71/71 pruebas frontend; el trabajo ampliado offline/Drive/cuotas también terminó correctamente.
- **Bundle:** CSS conserva el hash `index-C_0pl5JT.css`; ambos workers de IA conservan sus hashes. JavaScript principal pasa de `index-C0mRYTXI.js` (~444.86 KB) a `index-DnIrXepz.js` (~444.85 KB). No declarar mejora de velocidad por una diferencia de empaquetado tan pequeña.
- Chrome sintético aprobó los estilos calculados y el modo movimiento reducido. **No sustituye prueba física Samsung/iPhone**.

## Contabilidad y publicación

- Pasos **21** y **26** cerrados; React **22/60**.
- Pasos 22–25 (listados, menús, drag/drop y prueba física) y 27, 30 continúan pendientes.
- **No se ha publicado este cambio:** Worker **497** sigue estable. Próximo lanzamiento exigible al alcanzar **30/60 verificados**, tras CI, Cloudflare build, rollback y comprobación de despliegue.
- No borrar caché, fotos ni reinstalar Android 1.1.13 como parte del refactor.
