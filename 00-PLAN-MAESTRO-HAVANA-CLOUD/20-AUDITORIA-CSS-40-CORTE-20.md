# HAVANA CLOUD · Corte CSS 20/60 — Organización física y auditoría de cascada

**Referencia de edición:** `main` `583f57e474869711eb67ea177f4bb7c9a500dc7c`; Worker anterior publicada **465**. **Código de migración CSS:** `40fc517`, `efa2fb3`, `78908f9`; auditoría diagnóstica `9a02208` y `583f57e`.

## Resultado estructural comprobado

- **40 CSS** presentes en GitHub. **39 CSS internos** bajo `src/styles/{base,gallery,profile,trash,media,ai,duplicates,offline,drive,public}/` y **1 archivo estático excepcional** `public/cloud-info.css`.
- **25 CSS** trasladados durante los tres lotes, cada uno con **el mismo SHA de blob y los mismos bytes** que su archivo original: no se reescribieron declaraciones CSS, se actualizaron importaciones en la misma posición y desaparecieron las rutas antiguas.
- **36 imports de CSS** en `src/main.tsx` y **tres CSS importados por componentes** `CloudflareUsage.tsx`, `componente de Perfil eliminado`, `SemanticSearch.tsx`.
- **Excepción documentada con consumidor demostrado:** `/cloud-info.css` está enlazado directamente por `public/about.html`, `public/privacy.html` y `public/terms.html`. Se conserva intacto. Esto corrige la incertidumbre indicada en el informe 17.
- Manual para futuros cambios: [`src/styles/README.md`](../src/styles/README.md).

## Inventario de reglas de los 40 CSS

Resultados de la auditoría de solo lectura `scripts/css-audit.mjs`, confirmados en el CI [41763116576](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41763116576):

| Indicador | Resultado | Interpretación |
|---|---:|---|
| CSS físicos | 40 | 39 internos + 1 estático |
| Fuentes de ejecución inspeccionadas | 61 | React, backend, Android y HTML |
| Clases diferentes encontradas | 368 | Inventario estático de clases |
| Reglas/ocurrencias de selector | **1,685** | Incluye reglas por ámbito y listas de selectores |
| Selector + ámbito repetido en varios CSS | **138** | **Candidatos** a revisar, no redundancias certificadas |
| Apariciones de `!important` | **432** | No necesariamente son errores |
| Clases huérfanas detectadas por análisis estático | **0** | No garantiza ausencia de CSS muerto por estados dinámicos |

El informe separa ámbito `@media` de la regla y etiqueta **propiedades iguales/diferentes**. La nueva pista de especificidad es **aproximada** y no reemplaza `getComputedStyle` real, por ejemplo con `:is()`, `:not()` o estilos dinámicos. No se autoriza borrar automáticamente reglas con base solo en estas estadísticas.

## Inspección detallada de capas antiguas de galería (fase 17)

Se analizaron `gallery/core.css`, `gallery/core-polish-02.css`, `gallery/core-polish-03.css`, `gallery/one-ui.css`, `gallery/interactions.css` y `base/editorial-palette.css`: **35 selectores compartidos en el mismo ámbito**, **20 con propiedades de distinto valor** en esta muestra.

| Selector | Ejemplo de valores concurrentes | Decisión ahora |
|---|---|---|
| `.gallerySearchBar` | `min-height:48px` → `46px`; `margin-top:16px` → `13px`; padding `0 12px` → `0 14px` | Mantener hasta confirmar CSS calculado en móvil |
| `.galleryHeaderActions button` | `width/height:42px` → `40px` | Revisar espaciado/tamaño antes de retirar |
| `.galleryViewMenu` | `top` con safe-area diferente; `interactions.css` añade ancho, z-index, fondo y sombra | No eliminar. Son capas distintas de menú/overlay |
| `.galleryTitleRow h1` | Color fijo `#174f83` vs. `var(--galaxy-blue)`, ambos `!important` | Validar variable efectiva antes de consolidar |
| `.minimalCloud` | `background:#f7f8fb !important` vs. tema `var(--hn-bg) !important` | Preservar tema editorial hasta QA |
| `.galleryAlbumsRoot .albumCover-2/3/4` | `gap:1.5px` → `1px` | Clases de composición dinámica, NO huérfanas |
| `.fabMenu` | Sombras y fondos distintos en interacciones y tema | Mantener menú y tema actuales |

**Conclusión:** las capas `core-polish-02/03` son históricas pero todavía modifican el resultado final. `one-ui.css` aporta animación, transiciones, foco y accesibilidad; no es una mera copia. **Eliminar los archivos enteros sería una regresión no justificada**. La próxima fase consolidará propiedades comprobadas desde su fuente única, y retirará reglas sustituidas después de comparar CSS calculado y pantallas físicas.

## Puertas de calidad y publicación

- Lote 002 [41762337647](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41762337647): 2/2 **SUCCESS**.
- Lote 003 [41762661546](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41762661546): 2/2 **SUCCESS**.
- Auditoría de 40 CSS [41763116576](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41763116576): 2/2 **SUCCESS**.
- Prueba de pista de especificidad: GitHub Actions **41763351583, 2/2 SUCCESS**, compromiso exacto `583f57e`.
- No se ha ejecutado borrado de código CSS antiguo, ni migración de archivos offline, ni cambios a Worker backend o Android APK.
- **Corte de publicación previsto: 20/60**, condicionado a CI del último cambio, build Cloudflare, verificación de bindings/script y conservación de Worker **465** para rollback.
- QA físico del nuevo corte en Samsung, iPhone PWA y computadora **pendiente**; sin ello no hay certificación de diseño al 100 %.

## PUBLICACIÓN CSS 20/60 · HAVANA CLOUD 469

- **Worker 469 activo al 100 %**, deployment Cloudflare `34ff4efe-b41a-406f-8b9f-354ca091ef52` (2026-11-04T02:53:50Z). Revisado nuevamente tras publicar.
- Versión fuente compilada **`583f57e474869711eb67ea177f4bb7c9a500dc7c`**, GitHub Actions [41763351583](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41763351583) **2/2 aprobado**, Cloudflare build `success`.
- **Backend script.etag, siete bindings, DO, versión de compatibilidad y enrutamiento de assets** idénticos a Worker 465. **Rollback: Worker 465** `66d02923-7339-40a1-b86c-a9759310c458`.
- CSS: 39 hojas internas en 10 carpetas + recurso público estático `/cloud-info.css`, usado en About / Privacy / Terms; 40 CSS en total. Los 25 movimientos conservan exactamente los blobs originales, sin eliminar declaraciones ni rediseñar.
- **QA real en Samsung, iPhone PWA y escritorio aún pendiente**: comprobar sesiones, álbumes, fotos, videos, perfil, papelera, IA, Drive, Smart Offline Sync y modo avión/reconexión. No borrar datos o caché ni instalar APK.
- **Siguiente corte: 30/60 pasos**. La verdadera consolidación de declaraciones repetidas aún falta; no atribuir eliminación de CSS obsoleto al traslado.

