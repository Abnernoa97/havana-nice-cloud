# HAVANA CLOUD · CSS y Diseño — 46/60 verificados, corte 50 todavía pendiente

**Fecha:** 2026-11-04. **Versión pública verificada:** Worker **474, 100 %** (deployment `d697eab5-0c1a-4175-a110-257863883298`). **Código de este lote:** `main`; **NO publicado**.  
**CI final:** [41771498829](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41771498829), **2/2 SUCCESS**, **61/61 pruebas PWA**, pruebas ampliadas de offline/cache/Drive/cuotas correctas.

## 1. Consolidación de responsabilidades sin parches

### Lote 007 · Perfil ya no administra Papelera

Se reubicaron **906 caracteres de declaraciones** de `profile/galaxy-profile.css` a la hoja existente `trash/core.css`: `.galaxyTrashScreen`, `.galaxyTrashInfo`, diálogo y fondo de eliminación permanente. **Sin añadir archivos, sin cambiar valores y sin lógica de borrado alterada.** La prueba sintética comprueba que el diálogo conserve `position:fixed`, `z-index:151` y radio superior `28px`.

### Lote 008 · Movimiento reducido del Visor pasa a Multimedia

Se retiró `.mediaViewerScreen` del grupo de selectores dentro de `gallery/one-ui.css`, conservando su declaración `animation:none!important` en `media/one-ui-viewer-feedback.css`. Son dos CSS **ya existentes** e importados consecutivamente. `gallery/one-ui.css` queda limitado a navegación/selección de Galería. El encabezado de `galaxy-profile.css` dejó de afirmar que administra Papelera. El test de referencia histórica restaura estas ubicaciones **solo en QA**, nunca en la distribución. El visor continúa con animación normal y sin animación bajo `prefers-reduced-motion:reduce` en Chrome.

### Lote 009 · Acceso y renovación de cuentas salen de los menús de Galería

El CSS `gallery/interactions.css` empezaba con **2,832 caracteres** de estados de conexión/renovación de cuentas. Se movieron *sin alterar ningún carácter* a `profile/account-access.css`, importado inmediatamente antes de `gallery/interactions.css`. La **concatenación de ambos CSS es idéntica** al archivo antiguo. No son copias, es una partición por propietario. Se probaron el contenedor de cuentas `display:flex`, distintivo conectado verde y botón de renovación.

## 2. Organización real al cerrar este lote

- **42 CSS físicos:** **41 internos** repartidos entre `base, gallery, profile, trash, media, ai, duplicates, offline, drive, public`; **1 estático** `public/cloud-info.css`, necesario para las tres páginas HTML públicas.
- **38 imports CSS únicos** en `src/main.tsx` y **tres CSS de componentes** importados localmente; el resto es la hoja HTML pública.
- No hay **dos archivos CSS con contenido exactamente igual**, según el auditor de fuente completo. No existen los archivos retirados `core-polish-02.css`, `core-polish-03.css` ni `gallery/list-trash.css`.
- La división del lote 009 **no modificó el archivo de Vite resultante** respecto al punto anterior: ambos compilados generaron `index-3rs9DMB6.css`, **138.00 KB / 24.81 KB gzip**. El aumento mínimo frente a los **137.97 KB** del bloque 44 proviene de declarar por separado la prioridad de movimiento reducido del visor; no hay un nuevo estilo funcional.
- Inventario de solo lectura: **368 clases distintas, 1,664 ocurrencias de selector, 429 apariciones de `!important`**, **124 selectores compartidos entre archivos** y **72** de estos con valores distintos para alguna propiedad. No confundir esto con 124 errores.

## 3. Clasificación de los 124 candidatos sin borrar a ciegas

El auditor **`scripts/css-audit.mjs`** dispone de una salida exhaustiva reproducible:

```bash
node scripts/css-audit.mjs --triage-md
```

La tabla incluye una fila por selector y ámbito, propietarios, cantidad de propiedades superpuestas, propiedades con valores distintos, **estado** y justificación. Los estados actuales son:

- **`conservar`**: las reglas comparten selector pero aportan propiedades complementarias; no son duplicados directos según el análisis estático.
- **`investigar`**: comparten propiedades, tengan el mismo valor o no. Puede importar la cascada, el estado de selección, `:focus`, `!important`, el breakpoint o un tema. **No se borra nada automáticamente.**

La CI prueba que **cada una de las 124 filas** tiene decisión/justificación, que el CLI devuelve exactamente ese número y que ningún módulo CSS es copia exacta de otro. **La clasificación no demuestra que se hayan resuelto los 124 casos**: los casos `investigar` seguirán abiertos hasta evaluar su comportamiento real.

## 4. Pruebas y limitaciones

- [GitHub Actions 41771498829](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41771498829): 61 pruebas PWA correctas y **2/2 jobs SUCCESS**.
- CSS computado: cuatro casos principales de Chrome y **11 tamaños de iframe**, incluyendo 360, 390, 414, 500, 520, 521, 600, 601, 820, 1280 y horizontal 850×390; movimiento reducido, menús, visor, Galería, Perfil, Papelera, IA, offline y controles de cuenta.
- El runner Chrome tuvo una ejecución intermitente sin marcador DOM. Se añadió **un único reintento limitado más salida diagnóstica**, sin desactivar ninguna aserción. El siguiente workflow final aprobó todo.
- Esta CI **no demuestra** retención 24/48/72 h de fotografías offline en Samsung, ni gestos reales de zoom, ni reproducción nativa de video, ni aceptación visual de PWA iPhone. **No tocar ni borrar Cache Storage, IndexedDB, Google Drive, sesiones ni APK Android 1.1.13.**

## 5. Avance honesto y compuerta de publicación

Se cierran por evidencia del lote los pasos:

- **12:** responsabilidades `gallery/`, `media/` y `profile/` separadas, incluidos visor, cuenta y excepción de perfil/papelera resueltas sin nuevos parches.
- **19:** todos los candidatos compartidos tienen decisión reproducible `conservar`/`investigar` y justificación, sin equiparar clasificación con resolución.

**Plan Maestro actualizado: 44 → 46 de 60.** El **45** (eliminar todas las hojas de sobreescritura innecesarias) continúa **pendiente**, aunque se ha comprobado que no existen archivos CSS completos idénticos. También quedan abiertos los pasos de tokens 21, controles compartidos 23, visor funcional 32 y las pruebas físicas reales.

**Regla aprobada:** publicar solo cuando alcancemos **50/60 pasos verificados**, con build/CI y comparación de bindings/Worker para rollback. **Worker 474 sigue en producción al 100 %.** No se ha desplegado ningún cambio de los lotes 007–009.

**Principio:** una carpeta o un archivo extra por propietario no significa duplicación; una coincidencia de selector no significa código muerto. Cada eliminación debe estar demostrada por origen, cascada y QA.
