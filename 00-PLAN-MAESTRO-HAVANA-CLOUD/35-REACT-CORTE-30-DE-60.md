# HAVANA CLOUD · Corte React 30 de 60

**Fecha:** 4 de noviembre de 2026  
**Repo:** `Abnernoa97/havana-nice-cloud` · **Rama:** `main`  
**Commit verificado de código:** `4a4bb380bf4977ca51fba04506818dab6961dd16`

## Resumen de avance
- **Inicio de este bloque:** 24 de 60 pasos.
- **Cierre validado:** 30 de 60 pasos (50 %).
- **Seis pasos completados:** 24, 27, 32, 34, 38 y 39.
- **Completados acumulados:** 01–15, 17, 20–24, 26–29, 32–34 y 38–39.
- **No se han marcado los pasos 25 y 30:** requieren QA física real y no se sustituyen por pruebas sintéticas.

## Qué se trasladó de forma real
1. **Drag & drop / ordenamiento, paso 24:** `src/features/gallery/drag-runtime.ts` y `GalleryDragGhosts.tsx` ejecutan ahora frames, hit-test, agrupación, ghost/scroll para álbumes y medios. `drag-order.ts` mantiene el cálculo puro, una sola línea de persistencia en App.
2. **Visor, paso 27:** `src/features/viewer/useViewerState.ts`, `ViewerControls.tsx`, `ViewerScreenFrame.tsx` y `ViewerDetailsSheet.tsx`. No se crea otro reproductor ni listener de historial.
3. **Papelera, paso 32:** `src/features/trash/TrashMediaList.tsx`, `TrashViewer.tsx` y `TrashPermanentSheet.tsx`. Ninguna de estas vistas muta datos directamente; las funciones verificadas siguen en App.
4. **Duplicados, paso 34:** `src/features/duplicates/DuplicatesScreen.tsx` y `types.ts`. Mantiene selección de copia y función original de enviar copias a Papelera.
5. **Componentes comunes, paso 38:** `src/components/common/CloudStatus.tsx` con cinco usos reales.
6. **Navegación, paso 39:** `src/components/navigation/CloudBottomDock.tsx`, el único dock real con callbacks de historial en App.

## Regresiones y métricas
- [GitHub Actions 41793030399](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41793030399): **2/2 SUCCESS; 83/83 tests; 0 fail**.
- Cobertura: TypeScript estricto PWA y Worker, pruebas de galería, visor, navegación, drag, offline/cache, cuota/Drive y CSS computado sintético.
- `src/main.tsx`: **7,942 → 7,512** líneas en este corte (−430), comparado con **9,089** al comenzar React (−1,577).
- CSS build `index-C_0pl5JT.css` **sin cambio** (138.31 kB, 24.95 kB gzip).
- JS build `index-iwpoLZTO.js` (450.67 kB, 133.84 kB gzip). El tamaño JS creció; no atribuir mejora de velocidad.
- Comparación GitHub de todo el lote: **sin cambios** en `worker/`, `android/`, `src/styles/`, `public/` ni `src/offline/`.

## Estado de publicación y aceptación
**Este corte todavía no está publicado en Cloudflare.** Última versión de producción confirmada: Worker **497**. Android instalado **1.1.13** permanece intacto. No hay despliegues automáticos en el gate de CI.

Las tareas que requieren pruebas físicas siguen pendientes: selección múltiple, cambio de vistas, búsqueda, arrastre y agrupación de carpetas, mover fotos y videos, zoom, foto/video, visor Atrás y scroll-snap, envío y restauración en Papelera, revisión de Duplicados y retención offline 24/48/72 horas. Antes de publicar: validar dispositivos y tener reversión a Worker 497 preparada.

**Criterio:** no confundir cambios integrados en `main`, compilados en CI y desplegados en producción. Son tres estados diferentes.
