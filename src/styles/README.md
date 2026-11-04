# HAVANA CLOUD · Manual de propiedad CSS

Este directorio es la única estructura **interna** de estilos de HAVANA CLOUD. La excepción `public/cloud-info.css` es una hoja pública vinculada desde `/about.html`, `/privacy.html` y `/terms.html` y **no debe moverse** sin cambiar sus rutas públicas.

## Directorios y responsabilidades

| Carpeta | Responsable |
|---|---|
| `base/` | Reset, reglas globales, tipografía y tema editorial; consolidar tokens solo con QA |
| `gallery/` | Biblioteca, álbumes, navegación, búsqueda, lista, selección, carpetas, drag/drop y One UI |
| `profile/` | Pantalla de perfil, perfil nativo-web e interfaz de estadísticas Cloudflare |
| `trash/` | Papelera, restauración y visualización de elementos borrados |
| `media/` | Detalles de imágenes, miniaturas, visor, swipe, zoom y diagnóstico visual de video |
| `ai/` | Centro de IA, revisiones, módulos y búsqueda semántica |
| `duplicates/` | Duplicados, disposición y adaptación móvil |
| `offline/` | Exclusivamente el CSS del panel Smart Offline Sync; no su motor de datos |
| `drive/` | Formularios y pantallas de configuración de Google Drive |
| `public/` | Páginas públicas React de la PWA; NO confundir con los assets estáticos de `public/` raíz |

## Reglas de mantenimiento obligatorio

1. Un componente o pantalla tiene un **propietario principal**. Regla compartida que afecte varias pantallas se documenta y se mantiene en el lugar más central aplicable.
2. No agregar archivos `polish-04`, `fix-final` ni sobreescrituras para reparar una regla que deba corregirse desde su origen.
3. No tratar dos reglas con el mismo selector como duplicadas automáticamente: el contexto `@media`, el orden, la prioridad, `!important`, el estado y las variables CSS determinan qué se aplica.
4. Los archivos `gallery/core-polish-02.css`, `gallery/core-polish-03.css` y `gallery/one-ui.css` siguen operativos **provisionalmente** hasta completar la consolidación comprobada de la cascada.
5. `gallery/list-trash.css` todavía mezcla algunos estilos de galería y papelera: se separará únicamente cuando ambos usos estén comprobados.
6. Todo traslado se hace en **un commit atómico**, conservando SHA de blob de CSS cuando solo cambia la ubicación; los imports se actualizan en la misma operación.
7. Nunca modificar caché de fotos, Service Worker, React funcional, backend, Google Drive ni APK como efecto colateral de una auditoría de CSS.
8. Antes de eliminar CSS debe existir evidencia de comportamiento equivalente: CSS fuente, cascada calculada, pruebas automáticas y prueba real de pantallas sensibles.
9. Toda publicación se agrupa en los cortes 10/20/30/40/50/60 del [Plan Maestro](../../00-PLAN-MAESTRO-HAVANA-CLOUD/15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md) y requiere CI y rollback.
10. **39 CSS internos** en estas 10 subcarpetas más el **CSS público excepcional** = 40. El número de archivos no mide por sí mismo limpieza ni velocidad.

## Auditoría reproducible

- `scripts/css-audit.mjs`: 40 CSS, clases, reglas, candidatos de selector compartido por ámbito, propiedades con valores diferentes, `!important` e indicio aproximado de especificidad; todo en **solo lectura**.
- `tests/css-source-order.test.mjs`: orden de 36 imports desde `src/main.tsx`, 3 CSS de componentes y el CSS de páginas públicas.
- `scripts/css-browser-qa.mjs`: estilos calculados y movimiento reducido en Chromium sintético.
- La comparación visual real Samsung/iPhone/escritorio sigue siendo una compuerta independiente.

**Estado de este manual:** organización física terminada; consolidación funcional de las reglas repetidas todavía pendiente. No confundir ambos avances.
