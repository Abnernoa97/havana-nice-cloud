# PLAN MAESTRO — CSS, DISEÑO Y ORGANIZACIÓN TOTAL · HAVANA CLOUD

> **CIERRE DEL PLAN MAESTRO CSS · 05-Nov-2026, 19:35 UTC · 60/60 PASOS CERRADOS POR ACEPTACIÓN OPERATIVA CON EXCEPCIONES.** El propietario confirmó explícitamente las siete pruebas prácticas satisfactorias de Samsung, iPhone PWA, PC, galería, visor, video, foco/gestos, modo avión con fotos guardadas y reconexión. Se conservan como **evidencia declarativa del usuario**, no como registros instrumentados ni capturas enviadas. GitHub CI [42090059048](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42090059048) **2/2 SUCCESS** aporta regresiones, CSS computado y breakpoints sintéticos. El cierre **no equivale a certificación exhaustiva**: pruebas offline 24/48/72h continuas dispensadas, no se aportaron capturas físicas, no se verificó vídeo guardado sin red, y **69 candidatos de cascada con valores distintos siguen clasificados como investigar/conservar, no como duplicados confirmados**; no se eliminan por intuición. La limpieza CSS 025–030 está en `main` pero no publicada; la aceptación física cubre el **Worker 648** al 100% publicado, no esa fuente aún no desplegada. La fase de desarrollo pasa a perfeccionamiento por incidencias concretas; no volver a abrir este plan por pruebas temporales dispensadas. Ver [acta 43](43-ACTA-CIERRE-OPERATIVO-CSS-60-CON-EXCEPCIONES.md). El tablero de auditoría global conserva su contador propio **24/30**; no hay cambios en Android 1.1.13, datos Offline ni Google Drive.

> **CIERRE OPERATIVO POR ACEPTACIÓN DEL PROPIETARIO — 05-Nov-2026, 19:10 UTC.** El propietario confirma uso normal de HAVANA CLOUD desde el día anterior, abierta y funcionando satisfactoriamente, sin incidencias reportadas. Se acepta como **cierre operativo de la etapa de reorganización y depuración CSS** y se autoriza comenzar inmediatamente la fase de **perfeccionamiento por solicitudes concretas**. No se requieren esperas de 48/72 horas para iniciar ni bloquear mejoras; pasan a **observación opcional, fuera del criterio de avance operativo**, por decisión expresa del propietario. La observación de uso cercano o superior a 24 h se registra como **revisión de uso real satisfactoria**, no como certificación de 24 h sin conexión, ni implica pruebas de modo avión o dispositivos específicos que no se describieron. **No se inventan pruebas físicas ni se cambian los diez checkboxes técnicos de QA: 50/60 verificados permanece como registro técnico; 60/60 no está certificado.** Las coincidencias de CSS con valores distintos no se borrarán por intuición. Estado de despliegue: **Worker 648** publicado; lotes CSS 025–030 en `main` con CI aprobado, todavía no publicados. No reinstalar Android, borrar cachés ni alterar Offline/Drive. **La depuración queda aceptada operativamente; las incidencias futuras se gestionan como perfeccionamiento**, sin reclamar cero problemas desconocidos.

> **CORTE PUBLICADO Y CONFIRMADO — 05-Nov-2026 18:28:56 UTC.** HAVANA CLOUD Cloudflare Worker **648 al 100 %** (versión `e197ea1f-200d-4961-9b26-65e3a5f6d1ce`, deployment `ccaddbcc-d14e-44b0-a1a6-d2cab7011886`). Fuente ejecutable `8c5ce7d31cf62d6bec14ab457422c823d0d66628`; el commit `664f722` posterior modifica solo pruebas. Build Cloudflare `f4699784` SUCCESS, GitHub CI [42084089232](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42084089232) SUCCESS. **Rollback inmediato: Worker 638** (`a18c2e16-eb4f-4137-91ed-0ef3cddab32c`). Worker backend ETag, 7 bindings, DO, configuración de assets y fecha de compatibilidad exactamente iguales a 638. Solo consolidación CSS de los lotes 015–024, sin tocar Android, datos offline, Google Drive ni la app HAVANA NICE V2. **CSS 50/60; auditoría general 24/30 sin cambios**. QA física Samsung/iPhone/escritorio y retención Offline 24/48/72h todavía sin certificar; publicación técnica NO significa cierre funcional ni visual al 100 %.


**Proyecto:** `Abnernoa97/havana-nice-cloud` · rama activa `main`  
**Creado:** 3 de noviembre de 2026 (hora de México)  
**Estado:** Plan de acción definido; **60/60 pasos cerrados operativamente con excepciones (50/60 validados antes del cierre físico; no certificación exhaustiva)**.  
**Ámbito:** arquitectura visual y CSS; **ningún CSS ha sido modificado, movido, borrado ni publicado por este documento**.

## Objetivo no negociable

Ordenar totalmente los estilos, cada uno con propietario y carpeta, unificar reglas equivalentes, retirar código obsoleto **solo cuando se demuestre**, conservar exactamente el diseño One UI ya aprobado y mejorar la mantenibilidad sin introducir parches. Modular **no** significa concentrar todo en un archivo. **Un solo `main` activo** y ningún cambio oculto a otros sistemas.

## Línea base comprobada

- 40 CSS: 1 `src/style.css`; 20 en raíz `src/styles/`; 15 en subcarpetas `src/styles/*/`; 3 hojas al lado de componentes en `src/`; 1 CSS público en `public/`.
- 36 imports CSS en orden explícito desde `src/main.tsx`; las 3 hojas co-localizadas se importan en `CloudflareUsage.tsx`, `componente de Perfil eliminado` y `SemanticSearch.tsx`. `public/cloud-info.css` se mantiene por su ruta pública.
- La auditoría histórica ya identificó **consumidor para los 40 CSS**. No confundir “no importado desde main” con “inútil”.
- Última versión verificada de Cloudflare al preparar el plan: **464 al 100 %**, con Android 1.1.13 sin modificar.
- Existe fase anterior de CSS cerrada operativamente con Worker 434. Este plan constituye **nueva consolidación de carpetas/cascada**, sin borrar los acuerdos históricos.
- El QA de retención offline 24/48/72 horas **sigue pendiente**; la consolidación CSS no puede afectar copias locales ni sincronización.

## Estructura objetivo

```text
src/
  styles/
    base/        # global, tokens, tema
    gallery/     # álbumes, vistas, acciones, drag/drop
    profile/     # perfil, panel de usuario
    trash/       # papelera
    media/       # miniaturas, detalles, visor, videos
    ai/          # centro IA, review y búsqueda
    duplicates/  # clasificación y layout móvil
    offline/     # panel visual de Smart Offline Sync
    drive/       # configuración Drive
    public/      # páginas públicas de la PWA
public/
  cloud-info.css # excepción: conservar URL estática hasta verificar migración
```

### Regla de propiedad

Cada selector debe tener una responsabilidad documentada; puede existir en más de un módulo **cuando la variante es intencional** por pantalla, media query o estado. No eliminar por coincidencia de nombre o por encontrar `!important`. La estructura final se determina por consumidores efectivos, no por nombres heredados.

## PRIMER AVANCE REAL · Lote CSS 001

- **7/60 pasos completados**: 01, 03, 04, 05, 06, 07, 08. Los demás siguen pendientes o en ejecución parcial; el movimiento de 3/40 CSS **NO** cierra el paso 41 (todos los módulos).
- **Archivo de inventario técnico:** [16 · Inventario CSS 40/40 — Lote 001](16-INVENTARIO-CSS-40-LOTE-001.md).
- **Commit atómico de código:** [40fc517](https://github.com/Abnernoa97/havana-nice-cloud/commit/40fc51714a0e678f100ec66e2c2b0d29c17b9327).
- **Tres CSS reubicados byte a byte idénticos**, importaciones y test actualizados, ninguna copia sobrante; total **40 CSS** antes y después.
- **CI [41761014713](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41761014713)**: 2/2 jobs correctos; compilación Cloudflare del commit exitosa.
- **Worker 464 continúa activo al 100 %**; el cambio permanece en código `main`, aún sin promoción del build.
- **Pendiente:** completar matriz de consumidores, guardar capturas base multidispositivo, comparar cascada de módulos de galería y QA físico del lote.
- **Prohibido declarar fase CSS terminada** o descongelar retención offline por el éxito de este primer traslado.

## Corte CSS 010 · Inventario consolidado y primera publicación autorizada por bloques

- **10/60 tareas verificadas**: 01, 03, 04, 05, 06, 07, 08, 09, 10, 14. No marcar 02 (capturas físicas), 11–13, 15–60 antes de ejecutar sus comprobaciones.
- [Matriz CSS 40/40 y control 10/60](17-MATRIZ-CSS-40-CORTE-10.md): propietarios, consumidores, destinos, pruebas y excepción `public/cloud-info.css` sin uso interno demostrado.
- El lote 001 ya incorporó en `main` tres hojas CSS bajo `public/`, `drive/` y `offline/` **sin alterar sus bytes ni su orden**. Ninguna regla duplicada de galería fue eliminada todavía.
- **Política del propietario:** publicar y ensayar en dispositivo por **cada 10 pasos completos** (10, 20, 30, 40, 50, 60). No acumular publicaciones solo por commits; esperar CI, build verificable, paridad y recuperación segura.
- **Prueba física del corte 010:** abrir galería y visor con internet, comprobar perfil, Drive, páginas públicas y Smart Offline Sync; revisar modo avión y reconexión. No borrar cachés, fotos ni APK 1.1.13.
- La consolidación de `gallery-core` y `core-polish-02/03` se analizará en el siguiente bloque: **no falsear un 100 % de limpieza por reubicar archivos**.

## Publicación real del primer corte · Worker 465

- **Despliegue confirmado**: Worker **465 al 100 %** (Cloudflare deployment `0ff806c4-aa6d-49c1-9cd0-5b3219554e39`, creado 2026-11-04T02:36:12Z).
- **Fuente de código compilado**: commit `40fc51714a0e678f100ec66e2c2b0d29c17b9327`; CI [41761014713](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41761014713) **2/2 SUCCESS** y Cloudflare Builds `success`.
- **Mismo código backend** (etag del Worker idéntico), mismos 7 bindings y misma compatibilidad que 464; solamente se reorganizaron los 3 CSS y sus rutas, sin modificar sus bytes.
- **Rollback**: Worker **464** (`d8162a48-346a-4cc8-85b0-e31a5a3738b2`) disponible como recuperación.
- **QA físico pendiente**: verificar Samsung/Android 1.1.13, iPhone PWA y escritorio, incluido modo avión y reconexión. No borrar datos ni caché.
- **Política de publicación**: siguiente corte previsto al completar **20/60** pasos verificados (no basta sumar commits).

## Segundo bloque verificado · Corte 020 de 060

- **20/60 pasos completados**: los diez del corte 010, más **11, 13, 16, 17, 26, 31, 36, 38, 39, 40**. No marcar 12, 15, 18, 19 ni la retirada de CSS viejo: requieren consolidación de estilos activa y QA adicional.
- **Organización física:** 39 CSS bajo las diez carpetas temáticas de `src/styles/`; el CSS `public/cloud-info.css` se conserva porque `public/about.html`, `public/privacy.html` y `public/terms.html` lo importan.
- **25 archivos CSS trasladados en tres lotes** con SHA de blob inalterado; 36 imports PWA en el mismo orden, tres imports de componentes actualizados.
- **Auditoría completa:** 40 hojas, 1,685 ocurrencias de selector, 138 candidatos de selector repetido por ámbito, 432 `!important`, 368 clases distintas. Candidatos **no equivalen a reglas inútiles**. Pista de especificidad aproximada y protección contra eliminación automática.
- **Capas de galería examinadas:** en seis hojas, 35 selectores compartidos en el mismo ámbito y 20 con declaraciones de valor distinto. Para borrar algo hay que comparar estados, CSS calculado y QA real.
- **CI:** lote 002 [41762337647](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41762337647), lote 003 [41762661546](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41762661546), inventario [41763116576](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41763116576) y especificidad [41763351583](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41763351583): **2/2 SUCCESS en los cuatro trabajos de verificación**.
- [Auditoría CSS del corte 20](20-AUDITORIA-CSS-40-CORTE-20.md) y [guía de propiedad CSS](../../src/styles/README.md).
- **Compuerta de publicación:** evaluar versión Cloudflare compilada para commit `583f57e`, comprobar Worker/backend y bindings frente a 465 y promover solo la candidata probada. Mantener 465 como rollback y QA real del usuario pendiente.
- **Siguiente corte:** 30/60; empezará la verdadera consolidación de declaraciones duplicadas y la separación del CSS mixto galería/papelera, sin parches.

## PUBLICACIÓN CSS 20/60 · HAVANA CLOUD 469

- **Worker 469 activo al 100 %**, deployment Cloudflare `34ff4efe-b41a-406f-8b9f-354ca091ef52` (2026-11-04T02:53:50Z). Revisado nuevamente tras publicar.
- Versión fuente compilada **`583f57e474869711eb67ea177f4bb7c9a500dc7c`**, GitHub Actions [41763351583](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41763351583) **2/2 aprobado**, Cloudflare build `success`.
- **Backend script.etag, siete bindings, DO, versión de compatibilidad y enrutamiento de assets** idénticos a Worker 465. **Rollback: Worker 465** `66d02923-7339-40a1-b86c-a9759310c458`.
- CSS: 39 hojas internas en 10 carpetas + recurso público estático `/cloud-info.css`, usado en About / Privacy / Terms; 40 CSS en total. Los 25 movimientos conservan exactamente los blobs originales, sin eliminar declaraciones ni rediseñar.
- **QA real en Samsung, iPhone PWA y escritorio aún pendiente**: comprobar sesiones, álbumes, fotos, videos, perfil, papelera, IA, Drive, Smart Offline Sync y modo avión/reconexión. No borrar datos o caché ni instalar APK.
- **Siguiente corte: 30/60 pasos**. La verdadera consolidación de declaraciones repetidas aún falta; no atribuir eliminación de CSS obsoleto al traslado.

## Tercer corte técnico · 30/60 pasos verificados

- **Completados en este bloque:** **15, 20, 22, 24, 28, 29, 37, 41, 42, 43**. Los pasos de pruebas **físicas** (02, 25, 30, 35, 56–57) **permanecen pendientes**, igual que la consolidación exhaustiva de `core-polish-02/03` (27).
- [Informe técnico 21 — corte 30](21-CORTE-30-CONSOLIDACION-CSS.md) documenta fuente exacta, evidencias de los diez pasos, reducción real y auditoría responsive.
- **25 traslados físicos** durante lotes 001–003; ahora 39 CSS internos están organizados por propietario, más un CSS público consumido por tres páginas HTML reales.
- **Reducción real**: dos bloques repetidos retirados del archivo CSS base original; 158 bytes ASCII menos; 432→429 `!important` y 1685→1683 reglas sintácticas contabilizadas. CSS compilado 139.49→139.29 KB y gzip 24.93→24.91 KB. Pequeña mejora medida, **sin atribuir velocidad no probada**.
- **CI [41764722127](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41764722127)** aprobó 2/2 jobs sobre commit ejecutable `4bb33efbe8d939e1aacddfff510c8747590f188d`; Chrome con 500/820/1280 px y movimiento reducido sin regresiones en los elementos evaluados.
- **Publicación por bloques:** se autoriza evaluar el despliegue del código verificado como corte 30 solo si Build Cloudflare y Worker bindings coinciden con el candidato de CI y existe rollback. Registrar el ID de versión/deployment una vez publicado.
- **QA físico pendiente**: Samsung/Android 1.1.13, iPhone PWA, escritorio, 24/48/72 h offline. No declarar 30 pasos como aceptación física final del paquete CSS.

## CORTE CSS 030 PUBLICADO · HAVANA CLOUD 470

- **Producción confirmada:** Worker **470 al 100 %** (Cloudflare deployment `eb393ad1-2202-40a9-83fc-785e9703ae38`, 2026-11-04T03:07:32Z).
- **Build Cloudflare** `success` compilado desde commit `6ecf0a24c1f3591d66e8c15f6eee47245fece914`. **GitHub CI de aprobación** [41764722127](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41764722127) en `4bb33efbe8d939e1aacddfff510c8747590f188d` **2/2 SUCCESS**. La comparación entre ambos commits confirma que solo cambió `tests/css-source-order.test.mjs`; el código ejecutable y CSS es idéntico.
- **Backend/DO intactos:** mismo `script.etag`, bindings y compatibilidad que Worker **469**. **Rollback preparado: 469** (`e8d40643-ac43-46ec-9400-a43ed5937c3d`).
- **Resultado material:** se retiraron dos bloques CSS redundantemente declarados dentro del tema base; reducción medida de 139.49 a 139.29 KB del CSS compilado (gzip 24.93 a 24.91 KB). No se elimina el CSS One UI ni las reglas específicas de galerías.
- **Pruebas físicas pendientes:** confirmar galería, visor, Android Atrás, perfil, papelera, IA, Drive, Smart Offline Sync, modo avión y regreso de conexión en Samsung, iPhone PWA y computadora. Sin borrar cachés, fotos ni APK.
- **Siguiente corte 040/060:** abordar consolidación de selectores cruzados y capas de galería solo con equivalencia computada y física. **No declarar resuelta la retención offline de 24/48/72 horas**.

## Cuarto corte técnico · CSS 40/60 · Worker 474 publicado

- **Diez nuevos pasos verificados**: 33, 44, 46, 47, 49, 50, 51, 52, 55, 58. **Avance total 40/60**; pendientes de limpieza funcional profunda y QA físico no se consideran terminados.
- **Trabajo real:** `gallery/list-trash.css` fue dividido byte a byte en `gallery/list.css` + `trash/storage-clarity.css`; `gallery/one-ui.css` separó el bloque de controles de visor en `media/one-ui-viewer-feedback.css`. Ambos grupos se importan consecutivamente en su posición original.
- **42 CSS físicos** = 41 internos organizados en 10 carpetas + 1 CSS público `public/cloud-info.css` utilizado por About/Privacy/Terms. El número aumenta por dos separaciones, **no por duplicar estilos**.
- **Compilación idéntica:** Vite emitió exactamente `index-BstTrmfe.css` tanto antes (Worker 470) como después (Worker 474), **139.29 KB / 24.91 KB gzip**; misma identidad del CSS construido.
- **QA [41766229915](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41766229915)**: dos jobs SUCCESS, 56 casos de regresión PWA, prueba histórica offline/Drive/Worker, Chrome sintético en 500/820/1280 px y movimiento reducido; se validan galería, papelera, perfil, visor, IA y panel offline.
- **Publicación confirmada:** Cloudflare Worker **474 100 %**, deployment `d697eab5-0c1a-4175-a110-257863883298` (2026-11-04T03:21:02Z); build de commit `c3b242a53e6abe5343c573d8ba44d90fbee7c66f`. Script backend, Durable Object, bindings y configuración idénticos a 470.
- **Recuperación:** Worker **470** `2dc55d40-f3d3-44f5-9e4c-345ae727266a` permanece disponible.
- **Pendiente imprescindible:** prueba física Samsung/Android 1.1.13, iPhone PWA y computadora; comportamiento offline 24/48/72 h. No se declara cierre visual ni se borra caché.
- [Informe técnico de la fase 40](22-CORTE-40-SEPARACION-GALERIA-MEDIA-PAPELERA.md) documenta excepciones y criterios de paro.
- **Próximo corte 50/60**: consolidación comprobada de reglas efectivamente obsoletas de `core-polish-02/03` y One UI, priorizando comportamiento real y cero parches.

## Bloque CSS 041–050 en ejecución — 44/60 verificados

- **Pasos nuevos cerrados con evidencia:** 27 (generaciones `core-polish-02/03` consolidadas y redundancias retiradas; la propiedad One UI del visor ya se separó), 48 (diagnóstico sintético de estilo/layout, CSS calculado y movimiento reducido), 53 (matriz 360–1280 px + 850×390 horizontal), 59 (actualizados documentos históricos 09/10/11 y tablero).
- **Trabajo en `main` sin publicar:** sustituidos los dos `core-polish` por `gallery/proportions.css` y retirados cuatro bloques históricos, con referencia de checksum de la versión aprobada solo en pruebas. **41 CSS físicos** (40 en 10 carpetas + 1 público), **37 imports CSS PWA** y ninguna copia de CSS físicamente idéntica.
- **Métricas comprobadas:** CSS Vite **139.29→137.97 KB**, gzip **24.91→24.81 KB**; `!important` **429→428**, reglas **1,683→1,664**, candidatos compartidos **138→124**, 72 con valores distintos. No afirmar beneficios de velocidad en el teléfono sin mediciones reales.
- **CI [41768851140](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41768851140): 2/2 SUCCESS**, 57 pruebas PWA y prueba sintética de visor, perfil, galería, papelera, IA, panel offline, breakpoints y movimiento reducido.
- **Publicación actual sigue siendo Worker 474 al 100 %**. No publicar candidato de CSS antes de completar **50/60** pasos verdaderamente verificados, CI final, comparación con backend/DO/bindings y rollback. [Reporte completo del avance 44/60](23-CONCLUSIONES-CSS-GALERIA-Y-QA-CORTE-50-EN-PREPARACION.md).
- **Sin certificación física:** Samsung Android 1.1.13, iPhone PWA, fotos offline 24/48/72 h y visor/video reales siguen pendientes. **No marcar 18,19,21,23,25,30,32,34,35,45,54,56,57 ni 60 sin completar sus controles.**

## Bloque CSS 041–050 · Avance comprobado 46/60 · Publicación pendiente

- **Dos pasos nuevos acreditados:** **12** (Galería, Perfil y Multimedia con propietario de estilos sin las principales mezclas históricas de acceso a cuentas, visor y Papelera) y **19** (inventario exhaustivo de cada selector compartido con estado y justificación).
- **Lotes 007–009 ya en `main`**, no publicados: se movieron 906 caracteres de estilos de Papelera de Perfil a `trash/core.css`; la regla de movimiento reducido del visor pasó a `media/one-ui-viewer-feedback.css`; otros **2,832 caracteres** de acceso/renovación de cuentas pasaron de los menús de Galería a `profile/account-access.css`.
- **42 CSS reales**: 41 internos por 10 módulos, uno público HTML; 38 imports CSS PWA y 3 propios de componentes. La separación de cuentas deja el CSS compilado **idéntico** al punto anterior (`index-3rs9DMB6.css`, **138.00 KB / 24.81 KB gzip**).
- **Candidatos compartidos restantes:** 124 (72 con algún valor diferente). `node scripts/css-audit.mjs --triage-md` genera las 124 decisiones justificadas. La etiqueta **`investigar` no significa borrado comprobado**. Auditoría de fuente sin dos hojas CSS idénticas.
- **CI [41771498829](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41771498829) 2/2 SUCCESS; 61/61 pruebas PWA**, incluida regresión offline/cache/Drive y Chrome en 360–1280 px + horizontal y movimiento reducido.
- **El paso 45 queda abierto:** cero copias de hoja completa no demuestra que todas las declaraciones antiguas o capas de sobreescritura sean innecesarias.
- [Informe 24 · Arquitectura y clasificación CSS (46/60)](24-CSS-PROPIEDAD-Y-TRIAJE-46-DE-60.md).
- **Cloudflare Worker 474 continúa al 100 %**, con recuperación 470. No publicar nuevo paquete hasta **50/60**, CI aprobada y coincidencia de backend/DO/bindings. Aceptación real Samsung/iPhone y retención offline 24/48/72h pendientes.

## CORTE 050/060 PUBLICADO · HAVANA CLOUD 491

- **Pasos técnicos nuevos verificados:** **21, 23, 32, 45**. Con ellos, el Plan Maestro alcanza **50/60 (83.3 %)**. Los restantes **02, 18, 25, 30, 34, 35, 54, 56, 57 y 60** quedan abiertos y requieren pruebas de pantalla, gestos y/o retención offline, además de evaluar las coincidencias de CSS sin borrado por intuición.
- **Trabajo real en `main`:** seis tokens canónicos reutilizados en Perfil, IA y Galería; cinco declaraciones idénticas de botones unificadas; controles CSS de `photoSurface` y zoom consolidados en una regla por estado; auditoría automática prohíbe copias de CSS, hojas obsoletas, rutas sin propietario e imports sin consumidor.
- **Inventario final del corte:** 42 CSS (41 internos en 10 carpetas + `public/cloud-info.css`). **124 selectores compartidos** siguen bajo investigación, 72 con algún valor diferente; no están declarados basura.
- **Métricas:** CSS Vite **139.29→138.31 KB**, gzip **24.91→24.95 KB** desde Worker 474. **424 `!important`**; no afirmar mejora de velocidad física sin pruebas.
- **CI definitiva [41773785579](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41773785579): 2/2 SUCCESS, 64/64 tests PWA**, pruebas offline/Drive/quotas y CSS calculado para 11 resoluciones incluyendo horizontal + movimiento reducido.
- **Cloudflare Worker 491 al 100 %**, deployment `0b66adcf-67cb-4cea-8c71-c8e03a781f6a` del 2026-11-04T04:34:28Z; build del commit `eb823f56ef6a1c1f731528780426fc0233f0a37f`. Sin cambios de backend, DO, 7 bindings ni compatibilidad. **Rollback: Worker 474**.
- **QA físico pendiente:** Samsung Android 1.1.13, iPhone PWA y escritorio, fotos/videos reales, zoom, Atrás, perfil, papelera, IA y continuidad offline 24/48/72 h. Sin reinstalar ni borrar Cache Storage/IndexedDB.
- [Informe detallado del corte CSS 50/60](25-CORTE-50-TOKENS-CONTROLES-VISOR-Y-LIMPIEZA.md), registrado en la misma rama `main`.

## Cierre del último bloque — pruebas automáticas reforzadas, aceptación física aún abierta

- [Acta verificable de las diez compuertas restantes](26-CIERRE-FINAL-CSS-60-COMPUERTAS-DE-ACEPTACION.md): instrucciones concretas y evidencia requerida de los pasos **02, 18, 25, 30, 34, 35, 54, 56, 57 y 60**.
- **GitHub Actions [41776125091](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41776125091)**: 2/2 SUCCESS; 64 pruebas PWA y suite offline/Drive aprobadas. Control Chrome de visor/video sin archivo real, Atrás/timeline, foco declarado, contraste de texto Perfil **14.45:1**, cierre visor sobre negro **21:1**, movimiento reducido y 11 tamaños de pantalla.
- **El CSS distribuido es idéntico al de Worker 491**, `index-C_0pl5JT.css` (138.31 KB, gzip 24.95 KB); solo se actualizaron herramientas de QA y documentos, sin necesidad de nueva publicación.
- **No marcar como completas** pruebas de Samsung/iPhone/PC ni retención real 24/48/72 horas que no tienen evidencia. Se conserva el estado **50/60** para distinguir pruebas automáticas de aceptación final, sin reinterpretar «todo perfecto» como ensayo integral de todos los estados.

## Checklist de ejecución (60 pasos)

## FASE 01 · Base, alcance y protección

- [x] **01.** Registrar el SHA de `main`, la versión 464 y el rollback antes de cualquier cambio.
- [x] **02.** Congelar visualmente las pantallas aprobadas con capturas comparables. — **Cierre por aceptación visual del propietario** (sin capturas físicas anexas; referencia sintética conservada).
- [x] **03.** Limitar este paquete a CSS y rutas de importación: no modificar offline, Worker, Drive ni APK.
- [x] **04.** Definir lote pequeño, responsable, evidencia y criterio de reversión antes de editar.
- [x] **05.** Prohibir parches, nuevas ramas, ficheros `final-fix` y borrado de datos de usuario.

## FASE 02 · Inventario total de CSS

- [x] **06.** Auditar los 40 CSS físicos con rutas, hashes, tamaños y número de líneas.
- [x] **07.** Auditar los 36 imports ordenados de `src/main.tsx`.
- [x] **08.** Auditar los tres CSS importados por sus propios componentes React.
- [x] **09.** Auditar `public/cloud-info.css` y su ruta pública antes de decidir su destino.
- [x] **10.** Construir mapa **origen → consumidor → responsable → carpeta final → prueba** para los 40.

## FASE 03 · Clasificación y arquitectura final

- [x] **11.** Establecer `src/styles/base/` como dueño de tokens, reset y estilos realmente globales.
- [x] **12.** Establecer `gallery/`, `media/` y `profile/` con responsabilidades no superpuestas.
- [x] **13.** Establecer `trash/`, `duplicates/` y `ai/` con componentes propios.
- [x] **14.** Establecer `offline/`, `drive/` y `public/`; documentar excepciones por URL pública.
- [x] **15.** Separar estilos compartidos de estilos por pantalla; no forzar un CSS único por carpeta.

## FASE 04 · Duplicados, versiones viejas y cascada

- [x] **16.** Inventariar selectores repetidos, reglas que compiten, especificidad y `!important`.
- [x] **17.** Examinar las capas `gallery-core`, `core-polish-02`, `core-polish-03` y `one-ui-gallery`.
- [x] **18.** Comprobar cada posible duplicado en todos sus estados y breakpoints. — **Triaje conservador aceptado con reserva** (69 diferencias clasificadas; no inspección manual exhaustiva ni eliminación de candidatos ambiguos).
- [x] **19.** Marcar cada regla: conservar, trasladar, consolidar, borrar comprobado o investigar.
- [x] **20.** No eliminar CSS por nombre antiguo o aparente ausencia sin verificar clases dinámicas.

## FASE 05 · Diseño base y sistema visual

- [x] **21.** Unificar tokens de color, fondo, texto, borde, sombra, radios y espacio preservando valores.
- [x] **22.** Organizar tipografías, temas, estilos globales y variables en `base/`.
- [x] **23.** Consolidar botones, campos, diálogos y barras compartidas solo donde sean equivalentes.
- [x] **24.** Revisar `safe-area`, alturas móviles y temas claros/oscuros sin nuevos offsets superpuestos.
- [x] **25.** Validar visualmente la base antes de comenzar componentes específicos. — **Aceptación visual física comunicada por el propietario**.

## FASE 06 · Galería y One UI

- [x] **26.** Reubicar CSS general de biblioteca y álbumes a `gallery/` conservando la cascada.
- [x] **27.** Consolidar solo reglas repetidas comprobadas en `core-polish-02/03` y One UI.
- [x] **28.** Organizar header, búsqueda y vistas Lista/Grande/Mediana/Pequeña por propietario.
- [x] **29.** Organizar selección, carpetas, menús, drag/drop, movimientos y estados vacíos.
- [x] **30.** Verificar en Samsung que el diseño y gestos aprobados permanezcan exactamente iguales. — **Prueba real de Samsung aceptada por el propietario**.

## FASE 07 · Fotografías, visor y multimedia

- [x] **31.** Reubicar detalles, miniaturas y reglas de presentación en `media/`.
- [x] **32.** Consolidar visor, swipe, zoom y overlays sin perder diferencias funcionales.
- [x] **33.** Clasificar las reglas compartidas por galería y papelera según su pantalla propietaria.
- [x] **34.** Comprobar videos, pantalla completa, botones de regreso y estados sin conexión. — **Video real y regreso aceptados; video offline no certificado**.
- [x] **35.** Comparar capturas y estilos computados de cada visor antes/después. — **Revisión física aceptada y capturas sintéticas comparables; no se aportaron capturas físicas**.

## FASE 08 · Perfil, papelera, IA, Drive y duplicados

- [x] **36.** Agrupar los estilos de perfil y la hoja co-localizada de `componente de Perfil eliminado`.
- [x] **37.** Separar correctamente la interfaz de offline del perfil, sin duplicar sus reglas.
- [x] **38.** Agrupar estilos de papelera y duplicados, incluidas versiones móviles.
- [x] **39.** Agrupar IA, revisiones y búsqueda semántica manteniendo sus imports de componente.
- [x] **40.** Clasificar Drive, métricas Cloudflare y páginas públicas por el consumidor real.

## FASE 09 · Migración de archivos e imports

- [x] **41.** Mover cada módulo al destino asignado en `styles/` mediante lotes pequeños.
- [x] **42.** Actualizar los imports y consumidores reales sin provocar archivos huérfanos.
- [x] **43.** Conservar el orden efectivo de cascada o demostrar paridad computada tras ajustarlo.
- [x] **44.** Retirar físicamente las reglas y rutas antiguas que ya fueron reemplazadas.
- [x] **45.** No mantener copias CSS viejas ni hojas de sobreescritura como solución permanente.

## FASE 10 · Optimización medible

- [x] **46.** Medir bytes y gzip del CSS generado, reglas activas y número de imports iniciales.
- [x] **47.** Contabilizar `!important`, selectores cruzados y duplicaciones funcionales confirmadas.
- [x] **48.** Evaluar estilos computados, recalculado y efectos de animaciones sin confundir archivos con lentitud.
- [x] **49.** Documentar qué se redujo, qué se conservó y por qué aumentó cualquier tamaño.
- [x] **50.** Dejar guía de estilo para evitar volver a introducir capas `polish/fix`.

## FASE 11 · QA y regresiones

- [x] **51.** Ejecutar `tests/css-source-order.test.mjs` y `scripts/css-audit.mjs`.
- [x] **52.** Ejecutar `scripts/css-browser-qa.mjs` con estados de galería, perfil, papelera, IA y offline.
- [x] **53.** Comparar móvil y escritorio en 360, 390, 414, 500, 820 y 1280 px, y horizontal.
- [x] **54.** Validar foco, contraste, zoom, movimiento reducido, overlays y gestos reales. — **Gestos/foco en uso normal aceptados; no constituye auditoría universal de accesibilidad**.
- [x] **55.** Exigir ambos trabajos del CI aprobados; no relajar pruebas para que el cambio pase.

## FASE 12 · Publicación, certificación y documentación

- [x] **56.** Comprobar Samsung, iPhone PWA y computadora sin borrar cachés ni reinstalar. — **Samsung, iPhone y computadora aceptados según declaración del propietario**.
- [x] **57.** Verificar modo avión, fotos ya guardadas y reconexión para evitar regresiones del paquete A–F. — **Modo avión y reconexión rápidos aceptados; retención 24/48/72 h dispensada, NO PROBADA**.
- [x] **58.** Registrar SHA, build, versión Cloudflare y rollback; publicar solo lote validado y autorizado.
- [x] **59.** Actualizar los documentos 09/10/11 y el tablero con mapa CSS final y registro de eliminaciones.
- [x] **60.** Cerrar al 100 % únicamente con inventario completo, cero duplicación funcional demostrada pendiente y aceptación física. — **Cierre operativo con excepciones documentadas en el acta 43; no es certificación técnica exhaustiva**.

## Puerta de calidad obligatoria por lote

| Evidencia | Registrar antes de cerrar |
|---|---|
| Fuente y destino | Rutas exactas y propietario CSS |
| Control | SHA de `main`, Worker vigente, rollback |
| Depuración | Selectores duplicados **comprobados** y eliminados, líneas/bytes reales |
| Paridad | Capturas y estilos calculados antes/después con los mismos estados |
| Tests | CSS source-order + auditoría + QA Chromium + CI de ambos jobs |
| Físico | Samsung/iPhone/escritorio cuando aplique; ninguna regresión en datos offline |
| Estado | Pendiente / en curso / validado / bloqueado / revertido |

## Reglas de paro inmediato

- Un elemento de la galería cambia de aspecto sin autorización o se rompe el visor, menú, regreso, zoom, selección, papelera, perfil, IA o video.
- Cambia el acceso, la sesión, los originales, el catálogo, las fotografías offline o su persistencia.
- Se propone corregir pruebas debilitándolas, borrar caché/IndexedDB, añadir CSS `polish-04` o abrir otra rama paralela.
- La publicación no coincide con el commit probado o no existe opción real de regreso.

## Documentos de referencia

- `09-CSS-DISENO-FASE-CIERRE-20261103.md` (cierre del paquete anterior).
- `10-AUDITORIA-CSS-PAQUETE-GRANDE-20261103.md` (40/40 consumidores, reordenamiento conservador).
- `11-CIERRE-CSS-BASE-MAIN-Y-MEJORAS-POSTERGADAS-20261103.md` (mejoras pospuestas y pautas).
- `14-QA-FISICA-PAQUETE-A-F-20261103.md` (persistencia offline en curso).

**El plan queda fijado, no ejecutado.** Se trabaja por lote desde el origen en `main`, con pruebas y registro explícito de lo eliminado. Nunca se declara 100 % sin QA real.

## Auditoría técnica Lote 014 · CSS — repetición real frente a responsabilidades complementarias (05-Nov-2026)

Se amplió el auditor **existente** `scripts/css-audit.mjs`, sin crear otra lógica de CSS ni alterar hojas productivas. Ahora identifica también selectores repetidos **dentro de una misma hoja y ámbito**, separados en `complementary`, `same-values` y `different-values`, y registra coincidencias exactas de regla por selector/ámbito/declaraciones. **Una coincidencia no autoriza borrar CSS:** sigue haciendo falta comparar orden de cascada, estados, breakpoints y consumidores.

Revisión manual inicial de 12 hojas críticas (Galería, Visor, Perfil, Papelera y base): 441 bloques analizados, **0 bloques selector+declaraciones idénticos** y **0 propiedades repetidas dentro de un mismo bloque** con el analizador conservador. Revisión específica de siete hojas confirmó **6 selectores reutilizados** en `gallery/proportions.css`, todos con propiedades complementarias; no se eliminan porque no son duplicados. No extrapolar estas cifras a todas las hojas: el CI nuevo clasifica automáticamente el inventario completo de 41 CSS.

- Pruebas nuevas: `tests/css-rule-repetition.test.mjs` integradas a `havana-cloud-main-ci.yml`.
- Sin cambio de colores, tamaños, orden CSS, nombres de clases, cachés, Android, Worker, Drive o distribución de la PWA.
- **Paso 18 continúa PENDIENTE**: requiere corroborar los candidatos problemáticos en estados reales y breakpoints. El plan permanece **50/60**. Se publicará únicamente un lote funcional autorizado y validado, no documentación de diagnóstico.

## Lote 015 · Retirada comprobada de un override idéntico de CSS (05-Nov-2026)

- Hallazgo: el selector global `.bottomDock` declaraba `z-index: 40` tanto en `gallery/unified-library.css` (propietario original, importado primero) como en `gallery/interactions.css` (repetición posterior, idéntica y sin `!important`). Se retiró **solo el bloque repetido** del archivo de interacciones. `gallery/unified-library.css` conserva el `z-index: 40` y todas las propiedades originales.
- El test del checksum histórico reconstruye el bloque antiguo **solo en memoria**, no en el CSS distribuido. Una prueba de propiedad única impide reintroducir la copia y la QA sintética de Chromium verifica que el dock conserva el `z-index` calculado de **40**.
- El auditor existente expone ahora `sameValueProperties` para distinguir colisiones entre hojas con el mismo valor de las que sí alteran propiedades. No equivale a licencia para retirar otras reglas con cascadas y valores distintos.
- Sin cambios en importaciones, breakpoints, Media3, Android, API/Worker, cachés, fotos ni Google Drive. **CSS 50/60 se mantiene**, porque las validaciones físicas y el triaje integral de #18 siguen abiertos. Sin despliegue de producción hasta pruebas y corte autorizado.

**Corrección de prueba del lote 015:** la CI inicial detectó que el test confundía «selector compartido» con «propiedad `z-index` duplicada». El selector `.bottomDock` sigue apareciendo legítimamente en `base/editorial-palette.css` para fondo/borde y en `gallery/unified-library.css` para estructura y z-index. Se corrigió el test para exigir *un solo valor `z-index`* y conservar ambas responsabilidades sin borrar estilos editoriales. El primer resultado de CI fue **fallido** por esa aserción; la corrección se somete a nueva CI antes de cualquier aprobación.

## Lote 015 · CI de aprobación y registro técnico 05-Nov-2026

- **Cambio funcional confirmado:** se eliminó la declaración CSS repetida `.bottomDock { z-index: 40; }` de `src/styles/gallery/interactions.css` (**32 bytes**), dejando intacta la declaración de `z-index` en `src/styles/gallery/unified-library.css`. El selector `.bottomDock` también existe en la paleta editorial para **fondo/borde**, un override intencional que NO se eliminó.
- **SHA exacto con pruebas corregidas:** [`3f21ccef3`](https://github.com/Abnernoa97/havana-nice-cloud/commit/3f21ccef31eb8e91037893d3405642d8951e3e99). **CI [42074992757](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42074992757): 2/2 SUCCESS**, **200/200** pruebas de PWA/Worker y **131/131** extendidas; pruebas de clasificador **5/5**, CSS calculado en Chromium 500/820/1280px, modo movimiento reducido y matrix 360–1280px exitosos. Los intentos previos de esta tanda fallaron por aserciones nuevas erróneas en tests y se corrigieron antes del cierre; no se relajaron las pruebas históricas.
- **Inventario auditable completo con el auditor existente:** **41 CSS**, **1,635 reglas**, **124 selectores repetidos entre archivos** de igual ámbito, **72** con valores distintos. Estos 124 son **candidatos de triaje**, no 124 duplicados muertos. **0 hojas CSS idénticas completas, 0 hojas sin consumidor, 0 CSS antiguo fuera de propietarios, 0 nombres de clases huérfanas detectados** en el alcance de búsqueda estática actual. El único retiro efectuado en este corte fue el confirmado del dock.
- **Publicación:** no se promovió ningún Worker por este lote; al verificar Cloudflare el tráfico seguía **100 % en Worker 638**, rollback 623. No tocar Android 1.1.13, fotos Offline, sesiones, Google Drive ni backend. **Plan CSS continúa 50/60**; #18 y QA física siguen pendientes. La siguiente liberación con código CSS debe respetar la política de grupos de 10 y aprobación, no publicarse solo porque CI esté verde.

## Lote 016 · Miniaturas con overflow de un solo propietario (05-Nov-2026)

- **Duplicación confirmada en cascada:** `.contentTile .mediaPreview` declaraba `overflow: hidden` tanto en `gallery/unified-library.css` (primero, junto con `.folderPreview`) como en `gallery/core.css` (después, mismo selector, ámbito global, prioridad normal y valor). Se retira **únicamente** `overflow: hidden;` del bloque posterior en `gallery/core.css`. `unified-library.css` conserva el clipping para miniaturas y cubiertas; `core.css` conserva radio, background con `!important`, y estados responsivos. No se retira la sobrescritura de color de Galería.
- Test histórico: `tests/css-source-order.test.mjs` reconstruye la declaración antigua **solo en memoria** para los hashes aprobados; también valida propietario y fondos. Test de inventario: `tests/css-rule-repetition.test.mjs` exige ausencia de la doble propiedad y preserva el conflicto legítimo de `background`. La QA de Chromium verifica `overflow:hidden` de miniaturas y carpetas a varios anchos y preferencias de movimiento.
- **No se cambian** imports CSS, clases, modelos, React, Android, Service Worker, archivos personales, cachés, backend ni Google Drive. Este trabajo no cierra las compuertas físicas pendientes; CSS se mantiene **50/60**. No promover a Worker hasta el lote de publicación de 10 mejoras con CI aprobado.

## Lote 016 · aceptación técnica de CI (05-Nov-2026)

**Pruebas completadas.** El cambio de fuente del lote 016 corresponde a [`4829fbd`](https://github.com/Abnernoa97/havana-nice-cloud/commit/4829fbd757a72408c8ae9c778bf946aff94d1873). [CI 42076501571](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42076501571): **2/2 success**, **201/201 pruebas principales**, **131/131 extendidas**, sin fallos; QA de CSS calculado en Chromium aprobada con recorte de miniatura y cubierta de carpeta, mobile 360/390/414/500/520/521/600/601, tableta 820, escritorio 1280 y movimiento reducido. La reconstrucción histórica preserva el digest aprobado; no se pierde el clip ni las reglas `!important` de fondo.

**Triaje cruzado adicional de solo lectura:** revisión dirigida de 8 hojas IA, 13 de Media/Perfil/Papelera y 12 de Base/Duplicados/Offline/Drive/Público/acciones de Galería: no aparecieron más propiedades idénticas de prioridad obvia que deban retirarse en esas agrupaciones. Las coincidencias `box-sizing: border-box` y `body { margin: 0 }` entre `public/cloud-info.css` y `base/global.css` se **conservan**: la primera es una hoja independiente servida por páginas HTML públicas, no una copia cargada en la PWA. Varios valores diferentes (`.viewerClose`, `.viewerTimeline`, temas de paleta) son sobrescrituras de diseño con `!important` y breakpoints, **no basura demostrada**. La búsqueda agrupada no sustituye el triaje de todas las combinaciones entre los 41 CSS.

**Estado:** etapa de fuente CSS parcialmente depurada, **plan CSS 50/60** y auditoría general **24/30** inalterados. La aceptación física Samsung/iPhone/desktop y el paso CSS #18 integral **siguen abiertos**. Cloudflare verificado: **Worker 638 sigue al 100 %**, rollback 623. Este lote permanece en `main` sin promoción a producción mientras no se cierre el bloque de 10 mejoras.

## Lote 017 · Fallbacks móviles del visor que nunca ganan la cascada (05-Nov-2026)

- Auditoría de la cascada real: `src/app/main.tsx` importa primero `media/swipe-viewer.css` y después `media/gallery-viewer.css`; en `@media (max-width: 520px)` este último establece con **`!important`** los valores efectivos de `.viewerTopBar min-height:58px`, `.viewerClose width/height:40px`, y `.viewerTimeline bottom:calc(max(7px, env(safe-area-inset-bottom))+64px)` / `width:calc(100vw - 20px)`. Los cinco valores antiguos **sin `!important`** del archivo base `swipe-viewer.css` nunca pueden aplicarse en la PWA que importa ambos módulos. Se eliminaron solo esos cinco valores, dejando el `font-size:24px`, padding, grid de timeline, touch/scroll, animaciones y componentes intactos.
- La reconstrucción histórica en `tests/css-source-order.test.mjs` introduce las cinco declaraciones **solo en memoria** para mantener el digest de separación de CSS y no falsear los tests aprobados. Nueva aserción confirma su ausencia del CSS productivo y presencia del owner activo. `scripts/css-browser-qa.mjs` añade valores computados de ancho/alto del botón, barra superior y posición/ancho timeline en 500/820/1280px con movimiento reducido; el tamaño 390px se cubre mediante la matriz responsiva ya existente, pero estos nuevos valores fuera del viewport superior aún no acreditan dispositivos físicos.
- No se cambia ninguna regla `!important` activa, orden de import, fondo negro ni barra del visor. No tocar Android, versiones instaladas, sesiones, Drive, Offline ni Worker. CSS **50/60** permanece hasta cerrar #18 y la aceptación física. Esta limpieza en `main` **no autoriza un despliegue aislado**: seguir la política de 10 mejoras comprobadas y CI.

## Lote 018 · Scroll y video: dos declaraciones inactivas (05-Nov-2026)

Se retiraron de `media/swipe-viewer.css` dos declaraciones redundantes verificables en la **misma hoja**:

1. `scroll-behavior: smooth;` del primer `.mediaCarousel`: el bloque posterior idéntico de selector siempre declara `scroll-behavior: auto !important;`. Se conserva `scroll-snap-type: x mandatory`, `overscroll-behavior-x: contain`, gestos, virtualización y el valor efectivo **auto**.
2. `.viewerVideo { object-fit: contain; }` al final de la hoja: ese valor idéntico ya está en el bloque compartido `.viewerVideo, .viewerImage` con el mismo alcance y prioridad. La reproducción, formato del poster, `backface-visibility`, ajuste de imagen y controles no cambian.

Prueba añadida a `tests/css-source-order.test.mjs`; la reconstrucción histórica existe **solo en test**, manteniendo íntegros los hashes de referencia y la separación modular. Chromium ahora verifica además `scrollBehavior: auto` (ya verificaba `objectFit:contain`). Ninguna hoja nueva, sin cambio de importaciones, nativo, Drive, cachés, Worker o datos. **CSS 50/60**: no cerrar #18 ni aceptación física. Guardar en `main`, no publicar hasta completar el grupo de 10 mejoras verificadas.

## Cierre técnico lote 017–018 · 5 de noviembre de 2026

- **Lote 017:** [`f0090013`](https://github.com/Abnernoa97/havana-nice-cloud/commit/f0090013d43bb17f396792e3cf9be522ae146842); cinco declaraciones antiguas en `media/swipe-viewer.css` perdían frente a reglas `!important` activas de `media/gallery-viewer.css`. CI [42079059373](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42079059373): **2/2 SUCCESS**, test CSS en navegador y regresiones completas aprobadas. Las dimensiones móviles activas `58px` barra superior y `40px` cerrar, timeline `71px` sobre borde con ancho responsivo, quedan comprobadas en el runner, NO en teléfonos físicos.
- **Lote 018:** [`1e352fdd`](https://github.com/Abnernoa97/havana-nice-cloud/commit/1e352fdda643ffb58e74e736c83638ef83bb4ae1); retirados `scroll-behavior:smooth` (anulado por `auto!important`) y `.viewerVideo { object-fit:contain }` repetido en la misma hoja. CI [42079625768](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42079625768): **2/2 SUCCESS**, **203/203 principales**, **131/131 extendidas**, clasificación 5/5, QA Chromium de CSS calculado y movimiento reducido satisfactoria.
- **Acumulado CSS retirado de lotes 015–018:** 1 regla z-index duplicada, 1 overflow idéntico, 5 declaraciones móviles que perdían la cascada, 2 declaraciones de video/scroll redundantes. Estas 9 declaraciones NO deben usarse automáticamente como contador de 9 mejoras funcionales independientes; cada lote debe conservar su evidencia.
- **Producción verificada:** Cloudflare Worker **638** versión `a18c2e16-eb4f-4137-91ed-0ef3cddab32c` permanece **100 %**, rollback Worker 623 disponible. No desplegar aún el CSS de `main`: no hay lote de 10 mejoras funcionales aceptadas; preservar la regla de publicación por bloques, compatibilidad Android 1.1.13 y datos offline.
- **Pendientes reales:** CSS **50/60**, general **24/30**. Selecciones intencionalmente duplicadas para tema `!important`, variantes responsivas y controles de video no se eliminarán hasta comprobar igualdad de estilos calculados por estado/breakpoint y aceptación física. Los test sintéticos no certifican Samsung, iPhone ni 72 h de caché.

## Lote 019 · Prioridades repetidas del menú «+» (05-Nov-2026)

- Hallazgo: `src/styles/gallery/library-browser.css` (importado antes de One UI) repetía `.fabMenu { z-index: 29; padding: 8px; }`; el módulo `src/styles/gallery/interactions.css` ya establece exactamente `z-index: 29 !important` y `padding: 8px !important` para ese mismo selector global, sin depender de un estado especial. Se retiraron únicamente las **2 declaraciones base sin `!important`**, conservando `position: fixed`, borders, dark fallback y los estilos One UI activos. La intención NO es borrar todas las diferencias de `.fabMenu`, pues algunas reflejan temas y tamaños de pantalla.
- CI registra el texto histórico únicamente en memoria mediante `historicMenuPriorityDefaults` de `tests/css-source-order.test.mjs`. Nuevo test exige propietario One UI y fuente base sin propiedades duplicadas. Chromium verifica `zIndex: 29` y `paddingTop: 8px` del menú calculado en distintos anchos y con movimiento reducido.
- **Sin cambios** en JSX, lógica de menús, focus, botones, estilos de `.galleryViewMenu`, touch, Android, Offline, datos, Worker ni orden de importaciones. El plan CSS sigue **50/60**: el punto #18 requiere continuar auditando conflictos no equivalentes y las compuertas físicas siguen abiertas. No publicar a producción fuera del lote de 10 cambios verificados.

## Lote 020 · Fuente única de tipografía para el botón «+» (05-Nov-2026)

- Se eliminó solamente `font-size: 15px !important;` de la regla `@media (max-width: 520px) .fabMenu button` porque **el mismo archivo y selector global**, sin restricción de viewport, ya fijan `font-size: 15px !important`. Igual importancia, especificidad y valor. En móvil permanecen `min-height: 56px` y ambos paddings `17px`; para los demás tamaños permanecen `min-height: 58px`, padding `18px`, texto y fondos aprobados. No se modifica `.galleryViewMenu button`.
- La reconstrucción del CSS histórico se limita a `tests/css-source-order.test.mjs`; test adicional asegura propietario global único y conservación de los tamaños responsivos. Chromium comprueba `fontSize: 15px` de los botones «+» en móvil, escritorio y movimiento reducido.
- Sin cambios de JS, navegabilidad, React, Worker, Android, PWA pública, multimedia, Drive u Offline. Plan CSS **50/60**, compuertas de dispositivos aún abiertas. Acumular este lote en `main` hasta la publicación agrupada de 10 mejoras verificadas.

## Corte de aceptación CSS 019–020 · 05-Nov-2026

- **019**, commit [`07aabcba`](https://github.com/Abnernoa97/havana-nice-cloud/commit/07aabcba10c675a387f1bc09c87b3bb5fc665903): retirados `z-index:29` y `padding:8px` **sin prioridad** del menú `.fabMenu` antiguo en `gallery/library-browser.css`; propietario final One UI `gallery/interactions.css` conserva esos valores **`!important`**. CI [42080963875](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42080963875) **2/2 éxito**, **204/204 principales, 131/131 extendidas**, Chromium valida `zIndex:29` y `paddingTop:8px`.
- **020**, commit [`04a7f813`](https://github.com/Abnernoa97/havana-nice-cloud/commit/04a7f813c0c1a351e7e31607f9a558a742bf96d7): eliminada `font-size:15px!important` repetida solo en `@media(max-width:520px)` del botón `.fabMenu button`; el selector global con igual prioridad y valor sigue activo y las dimensiones móviles `56px` y paddings `17px` permanecen. CI [42081535799](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42081535799) **2/2 éxito**, **205/205 principales, 131/131 extendidas**, Chromium valida fuente `15px`.
- **Triaje:** las declaraciones `.galleryViewMenu`, los estados `:active`, `:focus-visible`, contraste y la paleta editorial continúan intactas. Hay estilos distintos entre hojas por niveles de prioridad y breakpoint que son intencionales; no asumir que selectores coincidentes son duplicados. Se conservó exactamente el orden de importación; la fuente histórica se reconstruye únicamente en las pruebas.
- **Estado:** CSS **50/60**, auditoría general **24/30**. No cerrar #18 hasta completar el triaje de todas las coincidencias con estados y dispositivos reales. El conteo 015–020 son **seis lotes de limpieza documentados**, NO seis publicaciones ni diez mejoras funcionales aceptadas. **Cloudflare Worker 638 sigue al 100 %** verificado, rollback Worker 623, sin nuevos deployments. La aplicación instalada, Android, sesiones y datos offline siguen sin tocarse.

## Lotes CSS 021–022 · Depuración del menú «+» (05-Nov-2026)

- Se eliminan de `gallery/library-browser.css` dos clases de fallback inactivo: (021) propiedades de `.fabMenu button` y `:last-child` anuladas completamente por One UI; (022) `right:18px` y `bottom:92px` bajo `max-width:520px` anulados por `!important` del propietario activo. `cloudBrowser` y sus reglas móviles quedan intactas.
- Pruebas agregadas para afirmar el propietario único y reconstrucción del CSS histórico solo en memoria. **No acreditar CSS 51/60 ni aceptación física** por estos cambios: el paso #18 requiere triaje general, QA responsive y gestos reales.
- Mantener producción Worker 638 y rollback 623 sin desplegar hasta CI verde y corte de publicación habilitado, sin modificar Android 1.1.13 ni datos Offline.

## Lotes 023–024 · Reglas de Galería heredadas y responsive (05-Nov-2026)

- **023 álbumes:** quitar ocho propiedades `@media <=600px` con mismo valor, importancia y selector en el bloque base. **024 interior de álbum:** quitar otras once propiedades iguales; mantener alturas/tamaños distintos, espacios activos y todas las variantes de escritorio. Reconstrucción histórica exclusivamente dentro de los tests.
- Los lotes **015–024 son diez lotes de limpieza**, no diez cambios funcionales de pantalla ni autorización automática de publicación. CSS 50/60, auditoría general 24/30. Pendientes CI de esta consolidación y QA Samsung/iPhone/escritorio/Offline.

## Lote CSS 025 · Drive error sin color anulado (05-Nov-2026)

- Depuración dirigida del archivo `drive/setup.css`: `.hnDriveSetupError` declaraba primero `color: #88959d` que siempre perdía frente al bloque posterior del mismo selector y ámbito global `color: #b24a43`. Se retira únicamente el color gris inactivo; el texto de error permanece rojo y el resto de tipografía/espaciado inalterado.
- Prueba de auditoría añadida: las dos reglas del mismo selector siguen complementarias, sin propiedades repetidas. Sin cambios de lógica OAuth, Worker, caché, Android ni datos. **Pendiente CI y publicación por grupos de 10 cambios verificados**; se mantiene en `main`, Worker publicado 648, CSS 50/60 hasta QA física.

## Lote CSS 026 · Ventana de detalles, solo reglas que pierden la cascada (05-Nov-2026)

- `media/details.css`: el primer `.mediaDetailsSheet` conserva `overflow-y:auto`; se retiran cinco declaraciones de geometría anuladas por la regla posterior del mismo selector (ancho, altura máxima, margen, padding y radio). El primer `.mediaDetailsBackdrop` conserva `justify-content:center!important`, mientras que `align-items:end!important` y `padding:0!important` dejan de repetirse porque `place-items:center!important` y `padding:18px!important` posteriores deciden la geometría final.
- Prueba histórica reconstruye estas declaraciones **solo en memoria**; Chromium sintético comprobará scrolling, radio, padding y grid del modal en móvil y escritorio. Sin alterar JS, Android, Google Drive, Offline, Service Worker ni la versión pública 648. Pendiente CI y QA física: CSS 50/60.

## Lote CSS 027 · AI módulo de acciones con una sola cuadrícula efectiva (05-Nov-2026)

- `ai/quality-and-controls.css`: retirada `grid-template-columns:minmax(0,1fr) auto` de la primera regla `.aiModuleActions`. Una regla posterior del mismo ámbito y selector establece `grid-template-columns:1fr!important` y siempre ganaba. Se conservan `display:grid`, espaciado, estados, `:focus-visible` y botón de análisis.
- Fuente histórica reconstruida solo en pruebas; inventario exige bloques complementarios, Chromium comprueba una columna real. No tocar lógica IA, React, Worker, Android, Offline o Drive. CSS **50/60** hasta QA real; publicar según grupos de 10 y CI.

## Lotes CSS 028–030 · Tres cascadas con propietario final (05-Nov-2026)

- **028, `public/pages.css`:** retirada `justify-content:space-between` del primer `.publicFooter`, ya reemplazada por `justify-content:flex-start` al final de la misma hoja; los botones, huecos y layout no cambian.
- **029, `gallery/core.css`:** retirados `width:28px` y `height:28px` de la primera `.gallerySearchBar svg`, anulados por la declaración posterior `22px`/`22px` del mismo selector, archivo y ámbito. Se mantienen stroke, relleno y la búsqueda activa.
- **030, `ai/review-large-media.css`:** retirada `font-size:11px` inicial de `.aiReviewFileCard .aiReviewData code`, anulada por `font-size:9px` posterior del mismo selector. Se conservan margen y altura de línea.
- Todas las reglas antiguas se reconstruyen solo en el test del hash histórico. Chromium sintético valida ancho efectivo del icono y alineación del pie. PWA, React, OAuth/Drive, Android, SW y Offline intactos. Pendiente CI/QA real, CSS 50/60 y Worker 648 continúa publicado hasta corte de diez cambios aceptados.
