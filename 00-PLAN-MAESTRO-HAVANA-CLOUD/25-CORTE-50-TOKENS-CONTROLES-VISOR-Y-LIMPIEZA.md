# HAVANA CLOUD · CORTE CSS 050/060 — PUBLICACIÓN 491

**Estado:** publicación confirmada. **Producción:** Cloudflare Worker **491**, **100 % del tráfico**, deployment `0b66adcf-67cb-4cea-8c71-c8e03a781f6a`, **2026-11-04T04:34:28Z**.  
**Código de aplicación compilado:** commit `eb823f56ef6a1c1f731528780426fc0233f0a37f` de `main`. **CI final:** [41773785579](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41773785579) — **2/2 SUCCESS, 64 pruebas PWA aprobadas** y suite extendida offline/cache/Drive/cuotas aprobada.  
**Recuperación:** Worker **474** (`cffaf4eb-f708-4a0a-94f5-2e645392aa97`) sigue disponible.

## Resumen real de ejecución — cuatro pasos verificados

### Paso 21 · Tokens base

Se añadieron **seis tokens** en `src/styles/base/editorial-palette.css`, sin alterar sus valores aprobados:

| Token | Valor conservado | Propósito |
|---|---|---|
| `--hn-oneui-page` | `#f5f6f8` | Fondo One UI de Perfil e IA |
| `--hn-oneui-blue` | `#12639c` | Azul de Perfil e IA |
| `--hn-oneui-card` | `#fff` | Tarjetas blancas |
| `--hn-oneui-card-radius` | `26px` | Radio compartido |
| `--hn-oneui-space-lg` | `18px` | Espaciado común |
| `--hn-gallery-title-blue` | `#174f83` | Azul del encabezado de Galería, **distinto intencionalmente** al de Perfil |

Los consumen `profile/galaxy-profile.css`, `ai/center.css` y `gallery/core.css`. La CI conserva el digest histórico reconstruyendo los literales solamente durante los tests, **sin cargar copias antiguas en producción**. Chrome verificó los valores de tokens y propiedades computadas, sin rediseñar la apariencia.

### Paso 23 · Botones y controles equivalentes

`gallery/interactions.css` agrupa **cinco propiedades realmente idénticas** para botones de menú «+» y menú de vistas: borde cero, fondo transparente, tipografía heredada, peso 500 y letter spacing 0. Desaparecen las repeticiones en sus bloques individuales. Siguen independientes tamaños, radios, estados activo/deshabilitado y animaciones. Chrome comprueba fuente, borde y fondo calculados para ambos controles.

### Paso 32 · Zoom, deslizamiento y overlays de multimedia

`media/gallery-viewer.css` ya no repite los bloques `.photoSurface` y `.photoSurface.is-zoomed`; cursor, `isolation`, `overflow` y `touch-action` viven ahora en un bloque por estado. **El navegador sintético aprobó**: swipe con `scroll-snap-type:x mandatory`, desactivación de snap durante zoom, cursor zoom-in/out, `touch-action` pan-x/none, `object-fit:contain` y el overlay superior fijo en z-index 144. `swipe-viewer.css` sigue siendo dueño del carrusel y `one-ui-viewer-feedback.css` de foco y movimiento reducido. **No se modificó el motor de gestos, videos ni APK nativa**.

### Paso 45 · Ninguna copia CSS antigua u hoja de parche mantenida

`scripts/css-audit.mjs` y los tests verifican **cero hojas CSS idénticas**, **cero hojas sin propietario**, **cero archivos `core-polish-N`, `polish-N`, `list-trash`, `fix-final` o `legacy-override`**, **cero imports rotos** y **cero hojas sin consumidor**. Se mantienen **42 CSS físicos**: 41 bajo las diez carpetas temáticas de `src/styles/` y una excepción necesaria `public/cloud-info.css` importada por About/Privacy/Terms.

**Limitación:** este paso certifica la **limpieza de archivos/capas heredadas**. No certifica que cada selector compartido sea redundante. La auditoría conserva **124 candidatos a selector compartido**, 72 con diferencias de declaración, para su estudio de estados y breakpoints. **No se borraron automáticamente.**

## Métricas antes/después

| Medición | Corte público 40 (Worker 474) | Corte público 50 (Worker 491) |
|---|---:|---:|
| Pasos del Plan Maestro | **40/60** | **50/60** |
| Hojas CSS físicas | 42 | **42** |
| CSS internos / HTML público | 41 / 1 | **41 / 1** |
| Imports CSS PWA / componentes | 38 / 3 | **38 / 3** |
| Reglas de selector auditadas | 1,683 | **1,664** |
| Apariciones `!important` | 429 | **424** |
| Selectores compartidos candidatos | 138 | **124** |
| Candidatos con distinto valor | 77 | **72** |
| CSS Vite sin comprimir | 139.29 KB | **138.31 KB** |
| CSS Vite gzip | 24.91 KB | **24.95 KB** |
| Tests PWA aprobados | 56 | **64** |

**Interpretación correcta:** la fuente compilada es ~0.98 KB más pequeña, pero gzip es ~0.04 KB mayor por centralizar tokens y reglas. **No se ha demostrado una mejora medible de velocidad de carga en dispositivos físicos.** La ganancia principal está en propiedad única, mantenimiento y menos repeticiones.

## Control de publicación y no regresión

- **CI final [41773785579](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41773785579)**: dos jobs aprobados; 64/64 pruebas PWA, compilación Vite, TypeScript, suite offline/cache/Drive/cuotas, Chrome calculado a 360, 390, 414, 500, 520, 521, 600, 601, 820, 1,280 px y horizontal 850×390, más modo de movimiento reducido.
- **Cloudflare Build:** `success` para commit `eb823f56ef6a1c1f731528780426fc0233f0a37f`. Versión **491**, ID `675ed055-994a-40ac-8a72-9d784590f63f`.
- **Backend y almacenamiento sin modificaciones:** `script.etag` idéntico a 474 (`03cd564f6c0451136ccb2081c64f81334f8e5e963f519126f16f0f1d675289e4`); iguales **7 bindings**, namespace Durable Object, fecha de compatibilidad y `/api/*` routing.
- **Despliegue:** `0b66adcf-67cb-4cea-8c71-c8e03a781f6a` confirmado tras POST con **491 al 100 %**; rollback inmediato posible a **474**.
- **Fallos de CI durante el desarrollo** se corrigieron en la herramienta de prueba: lectura de variables CSS personalizadas con `getPropertyValue`, aserciones limitadas a reglas individuales del menú. El último workflow completo aprobó sin desactivar pruebas.

## Últimos diez pasos: no fingir cierre físico

Siguen **abiertos** 02, 18, 25, 30, 34, 35, 54, 56, 57 y 60. Requieren, respectivamente, capturas aprobadas en dispositivos reales, análisis profundo de las coincidencias entre CSS, comprobación integral de Galería y Visor, video/navegación/gestos, iPhone PWA y validación offline prolongada 24/48/72 horas.

**Android instalado 1.1.13 queda intacto**: la actualización es PWA. **No reinstalar, borrar cachés/IndexedDB ni borrar fotos guardadas**. Revisar en Samsung/iPhone/PC el diseño de Galería, Perfil, IA, Papelera, zoom/gestos, video, menú Atrás y Smart Offline Sync. Las pruebas automatizadas **no sustituyen** esta aceptación física.

**Siguiente publicación:** solo si se logra una nueva fase segura y queda QA final validado; no declarar CSS 100 % sin los diez pasos reales que faltan.
