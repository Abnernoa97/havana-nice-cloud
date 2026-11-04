# HAVANA CLOUD · Corte CSS 040/060 · Propiedad Galería, Multimedia y Papelera

**Versión pública de referencia:** Worker **470**.  
**Último commit verificado por CI:** `c3b242a53e6abe5343c573d8ba44d90fbee7c66f`.  
**CI:** [GitHub Actions 41766229915](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41766229915), **2/2 jobs SUCCESS**; job PWA **56 pruebas correctas** y pruebas históricas del backend/offline igualmente aprobadas.  
**Estado:** ejecución técnica probada y candidata para publicar el corte 40. Se debe registrar la versión efectiva tras desplegar. QA físico Samsung/iPhone pendiente.

## 1 · Cambios técnicos reales y reversibles

### Lote 004 — Separar el archivo CSS mixto de Galería/Papelera

El antiguo `src/styles/gallery/list-trash.css` de 6,111 caracteres se divide **en el mismo lugar de la cascada**:

- `src/styles/gallery/list.css`: **5,252** caracteres, vistas de lista, metadatos, miniaturas y estados de selección de galería.
- `src/styles/trash/storage-clarity.css`: **859** caracteres, indicadores de almacenaje y espacio liberado de Papelera.

**Invariante de auditoría:** `gallery/list.css + trash/storage-clarity.css === contenido anterior` de forma exacta, incluido todo espacio. Los dos imports son consecutivos donde estaba el único import antiguo. Se elimina el archivo original; **no queda una segunda copia**.

### Lote 005 — Controles One UI del visor bajo Multimedia

El archivo `src/styles/gallery/one-ui.css` de 7,336 caracteres se separa:

- `src/styles/gallery/one-ui.css`: **6,246** caracteres de Galería, navegación, selección, transiciones y accesibilidad.
- `src/styles/media/one-ui-viewer-feedback.css`: **1,090** caracteres de controles del visor, foco y movimiento reducido.

**Invariante:** concatenación idéntica al archivo original y mismo orden de importación. Una regla agrupada previa de `prefers-reduced-motion` mantiene mención al visor desde `gallery/one-ui.css` para preservar el orden original, documentada expresamente; esa excepción requiere una prueba adicional si se consolida en el futuro. No se alteran el motor de zoom, el reproductor, los gestos ni los videos.

## 2 · Antes y después (no confundir modularidad con duplicación)

| Indicador | Worker 470 | Corte CSS 040 | Cambio / explicación |
|---|---:|---:|---|
| Hojas CSS físicas | **40** | **42** | +2 por **dos divisiones**, no por duplicar contenido |
| CSS importados desde `src/main.tsx` | **36** | **38** | +2 imports consecutivos, mismo orden global |
| CSS propios de componentes | 3 | 3 | Sin cambios |
| CSS público estático | 1 | 1 | Usado por About / Privacy / Terms; intacto |
| CSS de Vite compilado | **139.29 KB** | **139.29 KB** | **Mismo hash exacto `index-BstTrmfe.css`** |
| CSS Vite gzip | **24.91 KB** | **24.91 KB** | Sin cambio |
| Clases distintas auditadas | 368 | 368 | Sin pérdida |
| Reglas CSS contabilizadas | 1,683 | 1,683 | Sin pérdida de declaraciones |
| `!important` | 429 | 429 | No se agregaron ni se retiraron aquí |
| Candidatos a selector repetido | 138 | 138 | 77 declaran valores diferentes; no borrar por cifra |

**Nota:** un mayor número de archivos puede ser profesional cuando cada uno tiene propiedad clara. El CSS distribuido, las reglas y su peso **no crecieron**, y el archivo final generado por Vite tiene hash idéntico al de la 470.

## 3 · Nueva cobertura de pruebas de navegador

El script existente `scripts/css-browser-qa.mjs` fue ampliado, sin modificar CSS de producción, con fixtures sintéticos de:

- **Galería:** cuadrícula y lista `display:grid`, menú One UI.
- **Papelera:** panel `display:grid` y radio 16 px del indicador de recuperación de almacenamiento.
- **Smart Offline Sync:** panel `display:grid` y radio 20 px.
- **Centro IA:** tarjeta blanca y radio responsive de **24 px móvil / 26 px tablet/escritorio**.
- **Perfil:** fondo `rgb(245,246,248)` y padding seguro.
- **Visor:** fondo negro, animaciones normales/reducidas y acceso a controles.

**Casos aprobados:** Chrome sintético en **500 px, 820 px, 1280 px** y **500 px con movimiento reducido**. Menú 168 px móvil y 174 px escritorio; animaciones `none` con preferencia reducida. Se guardan capturas de fixtures en el workflow de GitHub.

Una expectativa errónea de la prueba inicial exigía radio 26 px en móvil; se corrigió para respetar los 24 px **que el CSS real ya definía**, sin modificar el diseño. Hubo un workflow de QA fallido [41765928027](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41765928027) y luego el workflow correcto **41766229915 2/2 SUCCESS**. Las fallas anteriores no se ocultan ni atribuyen a la aplicación.

## 4 · Tareas del Plan Maestro cerradas con evidencia

**33** (propiedad Galería/Papelera), **44** (retirar rutas CSS antiguas al sustituir), **46** (medir CSS/gzip e imports), **47** (inventario de overrides y selectores), **49** (comparación cuantitativa documentada), **50** (guía de estilos en `src/styles/README.md`), **51** (pruebas CSS e inventario), **52** (QA Chrome Galería/Perfil/Papelera/IA/Offline), **55** (ambos trabajos CI sin debilitarlos) y **58** (solo tras confirmar publicación, versión y rollback).

Esto sumaría **40/60 pasos técnicos**. No certifica pantallas reales ni completa las tareas de duplicados 18/19/21/23/27/32 ni QA físico 02/25/30/35/53/54/56/57.

## 5 · Restricciones de publicación

1. Confirmar compilación Cloudflare de los archivos de Galería y Visor y que el código de CI no alteró runtime desde la versión candidata.
2. Confirmar **mismo backend Worker, Durable Object y bindings** que 470, con ruta de reversión real.
3. Promover el código del corte 40 en un único despliegue verificado **100 %**, no confundir build subido con publicación.
4. **No tocar** APK Android instalada 1.1.13, Google Drive, IndexedDB, Cache Storage, Service Worker ni fotos privadas.
5. Comprobar físicamente Galería, Papelera, visor, zoom, video, menú Atrás, IA y modo avión; después continuar consolidación real de las capas `core-polish-02/03` únicamente con evidencia.

**La apariencia no fue rediseñada.** El objetivo del corte 40 es propiedad limpia, sin archivos mixtos y con CSS final demostrablemente inalterado.

## Publicación efectiva, comprobada tras el despliegue

- **Worker 474 está activo al 100 %** en Cloudflare; deployment ID `d697eab5-0c1a-4175-a110-257863883298` (2026-11-04T03:21:02Z).
- El build candidato corresponde exactamente al commit `c3b242a53e6abe5343c573d8ba44d90fbee7c66f`, validado por la ejecución CI **41766229915** (2/2 SUCCESS).
- **Sin cambios** de `script.etag`, 7 bindings, Durable Object, fecha de compatibilidad ni rutas de assets comparado con 470.
- **Rollback conservado:** Worker 470 (`2dc55d40-f3d3-44f5-9e4c-345ae727266a`), último deployment anterior.
- El plan ahora refleja **40/60 pasos técnicos**; QA real en Samsung, iPhone PWA y escritorio todavía abierto. Los pasos 02, 25, 30, 35, 53, 54, 56 y 57 no se marcaron como completos.
