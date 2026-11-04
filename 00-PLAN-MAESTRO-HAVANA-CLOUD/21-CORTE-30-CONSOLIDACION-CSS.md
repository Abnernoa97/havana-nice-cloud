# HAVANA CLOUD · Corte CSS 030/060 — Consolidación inicial desde el origen

**Versión base publicada:** Worker **469**, antes del corte. **Último commit ejecutable verificado:** `4bb33efbe8d939e1aacddfff510c8747590f188d`.  
**CI validada:** [41764722127](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41764722127), **2/2 jobs SUCCESS**, incluye Vite, TypeScript PWA/Worker, regresión offline/Drive y Chrome con 3 anchos + modo reducido.

## Cambios reales de este corte

### Organización definitiva de archivos CSS

- **40 hojas CSS**, **39 bajo diez carpetas temáticas** de `src/styles/`, **1 en `public/cloud-info.css`** porque el HTML público de About/Privacy/Terms la carga directamente.
- **25 traslados atómicos** durante los lotes 001/002/003, conservando exactamente los SHA de blob de cada CSS. No se crearon copias ni `polish-04`.
- **36 imports CSS** desde `src/main.tsx` en el mismo orden anterior y **tres imports** desde componentes propios, todos comprobados por la CI.
- Galería, búsqueda, vistas Lista/Grande/Mediana/Pequeña, selección, carpetas, menús y drag/drop tienen propiedad `gallery/`; multimedia `media/`, perfil `profile/`, panel offline `offline/`.

### Primera eliminación de CSS duplicado demostrada

Se modificó **el archivo original** `src/styles/base/editorial-palette.css`, sin añadir otra capa.

1. Se retiró el bloque independiente `body { background: var(--hn-bg) !important; }`. Ya estaba presente el **mismo valor y prioridad para `body`** en el bloque conjunto `html, body, #root` inmediatamente anterior.
2. Se retiró el bloque independiente `.nativeUploadBar` con `background` y `border-color`. Ambos valores `!important` ya estaban establecidos en el mismo CSS para `.nativeUploadBar` mediante su bloque compartido anterior.

**Resultado medido:**
- Código fuente CSS: **158 caracteres/bytes ASCII menos**, sin alterar variables, selectors activos o valores de apariencia.
- Análisis de las 40 hojas: **1,685 → 1,683 ocurrencias de selector** y **432 → 429 `!important`**.
- CSS del build Vite, comparado en CI anterior [41763351583](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41763351583) vs. actual [41764722127](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41764722127): **139.49 KB → 139.29 KB**; **gzip 24.93 KB → 24.91 KB**.
- **138 candidatos** de selector compartido entre archivos (**77 con declaraciones de distinto valor**): siguen pendientes de clasificación visual; esto **no significa 138 reglas sobrantes**.

La prueba de reconstrucción de huella original preserva el digest histórico únicamente en código de test para demostrar qué fue eliminado. Los bloques redundantes **NO existen en los CSS distribuidos**.

## Auditoría de safe-area, pantallas y temas (paso 24)

- `base/global.css`: `color-scheme: dark` histórico y `100vh` de respaldo; `base/editorial-palette.css` establece `color-scheme:light` después en la cascada. **No se altera** el tema actual.
- `gallery/core.css` y `gallery/core-polish-02.css`: offsets de `safe-area-inset-top` específicos de cabecera y menú; valores diferentes, **no son duplicados intercambiables**.
- `gallery/core-polish-02.css`: `min-height:100dvh` para las pantallas de álbumes; se conserva.
- `gallery/core-polish-03.css`: breakpoints a 600/601 px con proporciones distintas de álbumes e interior, se conservan.
- `gallery/interactions.css`: dock y panel `fabMenu` con `safe-area-inset-bottom`, se conserva.
- `profile/galaxy-profile.css` y `media/gallery-viewer.css`: compensaciones de barra segura y pantalla dinámica, no se reescriben.
- `gallery/one-ui.css`: condiciones `prefers-reduced-motion`; su efecto es intencional y se mantuvo en la CI.

No se añadieron offsets nuevos ni se reordenó la cascada. **Revisión estática + sintética positiva; compatibilidad real Samsung/iPhone sigue pendiente**.

## Paridad de navegador y pruebas

GitHub Actions [41764722127](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41764722127) aprobó las 54 pruebas del job PWA y la suite histórica de backend/almacenamiento.

En Chrome sintético, todos los escenarios conservaron:
- **500 px:** menú 168 px, blanco, animación One UI; visor negro, perfil con fondo `rgb(245,246,248)`, padding superior 14 px.
- **820/1280 px:** menú 174 px, visor y perfil sin cambio observado.
- **500 px / movimiento reducido:** las animaciones de menú y visor continúan desactivadas.

**Limitación de alcance:** estos fixtures cubren elementos críticos, no prueban todos los estados físicos de la PWA ni fotografías reales. La prueba móvil Samsung/iPhone y la persistencia offline 24/48/72 horas siguen pendientes, y no se debe declarar completa la depuración de galería hasta verificarlas.

## CORTE CSS 030 PUBLICADO · HAVANA CLOUD 470

- **Producción confirmada:** Worker **470 al 100 %** (Cloudflare deployment `eb393ad1-2202-40a9-83fc-785e9703ae38`, 2026-11-04T03:07:32Z).
- **Build Cloudflare** `success` compilado desde commit `6ecf0a24c1f3591d66e8c15f6eee47245fece914`. **GitHub CI de aprobación** [41764722127](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41764722127) en `4bb33efbe8d939e1aacddfff510c8747590f188d` **2/2 SUCCESS**. La comparación entre ambos commits confirma que solo cambió `tests/css-source-order.test.mjs`; el código ejecutable y CSS es idéntico.
- **Backend/DO intactos:** mismo `script.etag`, bindings y compatibilidad que Worker **469**. **Rollback preparado: 469** (`e8d40643-ac43-46ec-9400-a43ed5937c3d`).
- **Resultado material:** se retiraron dos bloques CSS redundantemente declarados dentro del tema base; reducción medida de 139.49 a 139.29 KB del CSS compilado (gzip 24.93 a 24.91 KB). No se elimina el CSS One UI ni las reglas específicas de galerías.
- **Pruebas físicas pendientes:** confirmar galería, visor, Android Atrás, perfil, papelera, IA, Drive, Smart Offline Sync, modo avión y regreso de conexión en Samsung, iPhone PWA y computadora. Sin borrar cachés, fotos ni APK.
- **Siguiente corte 040/060:** abordar consolidación de selectores cruzados y capas de galería solo con equivalencia computada y física. **No declarar resuelta la retención offline de 24/48/72 horas**.

## Qué sigue sin eliminarse y por qué

- `gallery/core-polish-02.css`, `gallery/core-polish-03.css` y `gallery/one-ui.css`: contienen reglas activas y diferencias de tamaño, prioridad, transiciones, foco y accesibilidad.
- `gallery/list-trash.css`: mezcla visual de galería y papelera; separar requiere comprobar su cascada relativa y los estados reales.
- 138 candidatos a repetir selector: no hay garantía de redundancia funcional hasta comparar propiedad calculada por estado, selector y breakpoint.

## Pasos del plan que se cierran con esta evidencia

**15, 20, 22, 24, 28, 29, 37, 41, 42 y 43.** Con los 20 ya certificados, el total es **30/60**.

**Compuerta de publicación:** únicamente tras validar Cloudflare Build para commit exacto, comparación de script, bindings y compatibilidad con Worker 469 y rollback conservado; confirmar 100% del tráfico. La certificación física se registra separadamente.

**Siguiente corte previsto 40/60:** consolidación más profunda del tema y galería, con pruebas de especificidad/estados y retirada controlada de reglas equivalentes. No volver a crear capas correctivas.