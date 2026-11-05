<!-- CORTE DE CONCILIACION 2026-11-05 -->
> **CORTE ACTUAL VERIFICADO · 5 de noviembre de 2026 · NO MODIFICA LA APLICACIÓN.** Esta nota prevalece sobre los estados históricos que figuran debajo. El código productivo continúa en **Cloudflare Worker 638**, rollback **623**; los cambios de esta conciliación son exclusivamente documentación de GitHub.

## CLASIFICACIÓN VIGENTE DEL TABLERO ORIGINAL G00–G14

**REGISTRO HISTÓRICO / NO EJECUTAR COMO CHECKLIST NUEVO.** Este archivo comenzó como plan exhaustivo antes de los planes específicos. Conserva **234 casillas: 31 marcadas y 203 sin marcar**, distribuidas en 15 grupos (G00 a G14). No representa el estado actual de la PWA ni un backlog de 203 errores. **No marcar automáticamente casillas antiguas** por suponerlas completadas: algunos criterios no coinciden con los planes posteriores y otros incluyen Android/seguridad no certificados.

| Familia del plan histórico | Conciliación con la situación actual |
| --- | --- |
| G00, G02, G11, G14 — gobierno, CI, seguridad, publicación | CI central NO DEPLOY y rollback documentados. **Sigue abierta** la protección de `main` (`protected=false`) y el control de la release Android disparada por `push`. |
| G01 — ramas, PR y experimentos | Seguimiento vigente en [02](02-RAMAS-PRS-Y-WORKFLOWS.md): **7 ramas**, **3 PR draft**, **2 workflows**. Seis ramas no deben eliminarse sin decidir su código exclusivo y dependencias. |
| G03 — Android nativo | **Aplazado como proyecto nativo**: instalada 1.1.13; código en repo 1.1.15. Firma, reemplazo in-place, recuperación de subidas, HEVC y piloto nativo pendientes. |
| G04, G08 — PWA, CSS, interfaz y rendimiento | Reorganización [App 80/80](42-PLAN-MAESTRO-APP-TSX-80.md) finalizada; [CSS 50/60](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md), [React 50/60](27-PLAN-MAESTRO-REACT-ARQUITECTURA-60.md) y métricas físicas todavía pendientes. |
| G05, G06, G09, G10 — backend, proveedores, subida, IA | Auditorías y pruebas automáticas superadas en los planes recientes, **sin certificar todas las acciones históricas**; no reintroducir enlace a HAVANA NICE V2 ni alterar Google Drive. |
| G07 — caché y Offline | Auditoría de motor completada; **persistencia REAL 24/48/72 h sigue pendiente** en [40](40-TABLERO-AUDITORIA-GENERAL.md) #15. |
| G12 — aislamiento de proyectos | El enlace anterior con HAVANA NICE APP/V2 se retiró; no reabrirlo. |
| G13 — control de limpieza / código muerto | Auditorías de código y módulos sin huérfanos/duplicados exactos detectados; no equivale a garantía absoluta de ausencia de redundancia semántica. |

**Fuente de verdad a partir de ahora:** [00](00-LEER-PRIMERO.md) para el estado global, [40](40-TABLERO-AUDITORIA-GENERAL.md) para aceptar la PWA, [02](02-RAMAS-PRS-Y-WORKFLOWS.md) para ramas/Android; [15], [27] y [42] son los checklists específicos. Mantener el resto de este archivo como **bitácora histórica**, sin plan de trabajo duplicado. Los contadores del archivo histórico NO se agregan a los de planes vigentes.

---

# 01 · TABLERO ÚNICO DE EJECUCIÓN

## REACT · Corte 020/060 PUBLICADO — HAVANA CLOUD 497

- **Despliegue Cloudflare verificado al 100 %:** Worker **497**, deployment `43289906-9f58-49aa-bf00-6d261f04129f` (`2026-11-04T06:02:16Z`).
- **Código de la versión compilada:** `634d35808d481f6f43ddeb1d28384522fe2a07e3`. **CI de aprobación** [41782539065](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41782539065), commit `4f3e4a334c5a93f099472c2fb451339bed343cba`, **2/2 SUCCESS, 70/70 PWA**. Entre compilación y CI sólo cambiaron archivos de prueba.
- **Paridad de assets Vite:** JS `index-C0mRYTXI.js`, CSS `index-C_0pl5JT.css`, workers `ai-similarity.worker-B7-tW2b8.js`, `semantic-search.worker-C24Axn1h.js`: hashes originales conservados.
- **Backend sin cambios:** `script.etag`, siete bindings, Durable Object, compatibilidad y rutas `/api/*` iguales a Worker 491.
- **Rollback explícito:** Worker **491** (`675ed055-994a-40ac-8a72-9d784590f63f`), deployment anterior `0b66adcf-67cb-4cea-8c71-c8e03a781f6a`.
- **Pruebas físicas pendientes:** Samsung, iPhone PWA, computadora, videos, controles Atrás, IA y fotos offline/retención 24–48–72 horas. No borrar caché ni reinstalar Android 1.1.13.
- **Próximo corte obligatorio:** React **30/60**. No anunciar publicación por CI o build únicamente; confirmar deployment como aquí.



## NUEVO PLAN MAESTRO REACT — CORTE 010/060 VERIFICADO (12/60 DE AVANCE)

- [Plan Maestro React de 60 pasos](27-PLAN-MAESTRO-REACT-ARQUITECTURA-60.md) y [mapa real de dependencias](28-INVENTARIO-REACT-DEPENDENCIAS-Y-MAPA.md). La estructura destino `app / components / features / hooks / services / styles` queda **establecida**, no se fingen carpetas aún sin código.
- **Primera migración real en `main`**: `src/gallery-paths.ts` → `src/features/gallery/paths.ts` y `src/navigation-history.ts` → `src/components/navigation/history.ts`. Se eliminaron orígenes, se conservaron blobs originales y se actualizaron imports/CI/tests sin proxies.
- [CI 41779141564](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41779141564) **2/2 SUCCESS, 67 pruebas PWA**, JS/CSS/worker AI compilados con **hash idéntico** al baseline.
- [Reporte React 10](29-CORTE-10-REACT-PRIMERA-MIGRACION.md). **Estado 12/60** (diez pasos de auditoría más dos pasos de módulos puros). `src/main.tsx` todavía se migrará en fases posteriores; no se ha declarado organizado al 100 %.
- **Producción Cloudflare Worker 491 sigue al 100 %**; sin nuevo despliegue, sin tocar API/Worker, Google Drive, SW, caché, APK Android instalada 1.1.13 ni datos. El plan CSS permanece independiente en 50/60.

## CORTE 050/060 — CSS Y DISEÑO — HAVANA CLOUD 491

- **Plan Maestro CSS: 50/60 pasos técnicos acreditados**. Los diez restantes requieren QA física y análisis de coincidencias de reglas antes del cierre. [Checklist actualizado](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md) e [informe del corte 50](25-CORTE-50-TOKENS-CONTROLES-VISOR-Y-LIMPIEZA.md).
- **Producción Cloudflare:** Worker **491, 100 %**, deployment `0b66adcf-67cb-4cea-8c71-c8e03a781f6a`; base ejecutable `eb823f56ef6a1c1f731528780426fc0233f0a37f`; **474 disponible para rollback**. Backend/DO y las siete conexiones no variaron.
- **Actualizaciones:** seis tokens reutilizados por Perfil/IA/Galería, cinco declaraciones de botones fusionadas, CSS de zoom/visor consolidado por estado y controles estructurales para impedir hojas idénticas, obsoletas o sin importar. **42 CSS** (41 internos en diez carpetas y uno público necesario).
- **Pruebas:** [41773785579](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41773785579) **2/2 SUCCESS, 64 pruebas PWA**, suite offline/Drive/quotas y QA sintética Chrome 360–1280px más horizontal/reduced-motion. CSS generado 138.31 KB, gzip 24.95 KB; **sin mejora de rendimiento físico afirmada**.
- **Pendiente:** validación Samsung (Android instalada 1.1.13), iPhone PWA y computadora, fotos/videos, controles, gestos, modo avión y retención 24/48/72 h. **No reinstalar, purgar cachés ni borrar datos**. Permanecen 124 candidatos de selector compartido bajo investigación, no eliminados por intuición.


## CSS / DISEÑO — AVANCE DEL CORTE 050: 46/60, TODAVÍA SIN PUBLICAR

- **Versión pública comprobada:** Cloudflare Worker **474 al 100 %**. Los lotes posteriores 007–009 están en GitHub `main`, pero **no se han desplegado**.
- **46/60 pasos técnicos del Plan Maestro** (se completaron 12 y 19 desde el hito anterior 44/60). [Checklist canónico](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md) y [auditoría 46/60](24-CSS-PROPIEDAD-Y-TRIAJE-46-DE-60.md).
- **Galería, Visor, Perfil y Papelera:** CSS de pantallas ajenas se trasladó a propietarios reales. Se conservan **42 hojas** (41 internas en diez carpetas + 1 recurso público), sin copias de hoja completas. El CSS construido en el lote de separación de cuentas mantiene hash `index-3rs9DMB6.css`, mismo resultado que antes de separarlo.
- **Auditoría reproducible de 124 selectores compartidos:** `node scripts/css-audit.mjs --triage-md`; estados `conservar`/`investigar`, nunca eliminación sin prueba. **72 con valores distintos**, no 72 errores confirmados.
- **Pruebas [41771498829](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41771498829)**: 2/2 SUCCESS, 61/61 pruebas PWA, Chrome 11 viewports y movimiento reducido, pruebas de offline/cache/Drive/cuotas aprobadas.
- **Próxima publicación en 50/60, no antes.** No se eliminó ni reinicializó caché, IndexedDB, fotografías guardadas, sesiones, Google Drive ni APK Android 1.1.13; QA física Samsung/iPhone y retención 24/48/72h pendiente.


## ACTUALIZACIÓN · PLAN MAESTRO CSS 2026-11-04 · CORTE 50 EN PREPARACIÓN

El cierre anterior de la fase CSS (434) **se conserva como registro histórico de aceptación operativa**, no como certificación de la nueva limpieza general. Actualmente el Plan Maestro de 60 pasos está en **44/60 pasos técnicos verificados**. La versión **publicada al 100 % sigue siendo Cloudflare 474**, no hay nueva publicación de los cambios de esta etapa.

**Cambios en `main` aún sin publicar:** retirados los antiguos archivos `core-polish-02.css` y `core-polish-03.css`, integrados en `src/styles/gallery/proportions.css`. Se eliminaron **cuatro bloques de reglas redundantes** (1,590 caracteres de declaraciones antiguas), sin reemplazarlos con archivos de parches. Ahora son **41 CSS (40 internos en diez carpetas + `public/cloud-info.css`)**, contra 42 en 474. Los 37 imports CSS PWA mantienen un orden controlado. CSS Vite **139.29 → 137.97 KB**, gzip **24.91 → 24.81 KB**. Los candidatos de selector repetido bajaron **138 → 124**; **no están certificados como 124 duplicaciones inútiles**.

**Pruebas automáticas** [41768851140](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41768851140): **2/2 SUCCESS**, 57 tests PWA, comparación de propiedades computadas a 360/390/414/500/520/521/600/601/820/1280 px y horizontal, modo reducido y diagnóstico sintético estilo/layout (no es benchmark del teléfono). **Pendientes** aceptación Samsung/iPhone, visor/videos reales y retención offline 24/48/72 h. No reinstalar APK 1.1.13 ni borrar cachés.

**Fuente actual:** [Plan Maestro CSS (44/60)](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md) y [corte 50 en preparación](23-CONCLUSIONES-CSS-GALERIA-Y-QA-CORTE-50-EN-PREPARACION.md). **Política:** próxima publicación solo al completar **50/60 pasos verificados**, con CI y rollback; conservar 474 mientras tanto.


## CORTE 040/060 — CSS / DISEÑO — PRODUCCIÓN 474

- **Plan Maestro CSS: 40/60 pasos técnicos completados**. [Checklist actualizado](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md) y [auditoría del corte 40](22-CORTE-40-SEPARACION-GALERIA-MEDIA-PAPELERA.md).
- **42 CSS**: 41 módulos organizados en `src/styles/` y 1 hoja pública HTML consumida por About/Privacy/Terms. Las dos divisiones eliminan archivos mixtos; el CSS compilado tiene exactamente el mismo hash `index-BstTrmfe.css` que la versión 470. No se añadió un parche ni otro motor.
- **Verificación:** GitHub Actions [41766229915](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41766229915) 2/2 SUCCESS; Chrome calculó galería, papelera, visor, perfil, IA y panel offline en 500/820/1280 px y movimiento reducido.
- **Cloudflare:** Worker **474 publicado al 100 %**, deployment `d697eab5-0c1a-4175-a110-257863883298`; mismo backend/DO/bindings; **470 disponible para rollback**.
- **Importante:** el paquete A–F de persistencia offline sigue con QA real 24/48/72h pendiente; verificar visualmente Samsung/iPhone/PC antes de declarar el diseño 100%. Ninguna reinstalación ni limpieza de caché.


## CORTE CSS 030 PUBLICADO · HAVANA CLOUD 470

- **Producción confirmada:** Worker **470 al 100 %** (Cloudflare deployment `eb393ad1-2202-40a9-83fc-785e9703ae38`, 2026-11-04T03:07:32Z).
- **Build Cloudflare** `success` compilado desde commit `6ecf0a24c1f3591d66e8c15f6eee47245fece914`. **GitHub CI de aprobación** [41764722127](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41764722127) en `4bb33efbe8d939e1aacddfff510c8747590f188d` **2/2 SUCCESS**. La comparación entre ambos commits confirma que solo cambió `tests/css-source-order.test.mjs`; el código ejecutable y CSS es idéntico.
- **Backend/DO intactos:** mismo `script.etag`, bindings y compatibilidad que Worker **469**. **Rollback preparado: 469** (`e8d40643-ac43-46ec-9400-a43ed5937c3d`).
- **Resultado material:** se retiraron dos bloques CSS redundantemente declarados dentro del tema base; reducción medida de 139.49 a 139.29 KB del CSS compilado (gzip 24.93 a 24.91 KB). No se elimina el CSS One UI ni las reglas específicas de galerías.
- **Pruebas físicas pendientes:** confirmar galería, visor, Android Atrás, perfil, papelera, IA, Drive, Smart Offline Sync, modo avión y regreso de conexión en Samsung, iPhone PWA y computadora. Sin borrar cachés, fotos ni APK.
- **Siguiente corte 040/060:** abordar consolidación de selectores cruzados y capas de galería solo con equivalencia computada y física. **No declarar resuelta la retención offline de 24/48/72 horas**.


## PUBLICACIÓN CSS 20/60 · HAVANA CLOUD 469

- **Worker 469 activo al 100 %**, deployment Cloudflare `34ff4efe-b41a-406f-8b9f-354ca091ef52` (2026-11-04T02:53:50Z). Revisado nuevamente tras publicar.
- Versión fuente compilada **`583f57e474869711eb67ea177f4bb7c9a500dc7c`**, GitHub Actions [41763351583](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41763351583) **2/2 aprobado**, Cloudflare build `success`.
- **Backend script.etag, siete bindings, DO, versión de compatibilidad y enrutamiento de assets** idénticos a Worker 465. **Rollback: Worker 465** `66d02923-7339-40a1-b86c-a9759310c458`.
- CSS: 39 hojas internas en 10 carpetas + recurso público estático `/cloud-info.css`, usado en About / Privacy / Terms; 40 CSS en total. Los 25 movimientos conservan exactamente los blobs originales, sin eliminar declaraciones ni rediseñar.
- **QA real en Samsung, iPhone PWA y escritorio aún pendiente**: comprobar sesiones, álbumes, fotos, videos, perfil, papelera, IA, Drive, Smart Offline Sync y modo avión/reconexión. No borrar datos o caché ni instalar APK.
- **Siguiente corte: 30/60 pasos**. La verdadera consolidación de declaraciones repetidas aún falta; no atribuir eliminación de CSS obsoleto al traslado.


## NUEVO PLAN DE CONSOLIDACIÓN CSS · 60 PASOS · 2026-11-03 (México)

El propietario autorizó **planificar** una organización definitiva de los 40 CSS, por carpetas `base/gallery/profile/trash/media/ai/duplicates/offline/drive/public`, eliminación de duplicaciones solo demostradas y paridad visual. El registro ejecutable y checklist se encuentra en **[15 · Plan Maestro CSS/Diseño — 60 pasos](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md)**. **0/60 pasos de implementación cerrados al crear el plan; no se modificaron CSS ni producción.** La versión de referencia es Worker 464; mantener separada la validación de retención offline 24/48/72 horas. Las entradas históricas siguientes reflejan el estado de sus fechas, no el estado productivo actual.


## OFFLINE/CACHÉ · Worker 437 LIVE · 2026-11-03T19:08Z

Se detectaron **dos llamadas automáticas** a `pruneOfflineFiles`: una tras cada `/api/bootstrap` y otra tras sincronización completa. Se retiró la del refresco normal y se dejó la **única lógica canónica de limpieza después de sincronización exitosa**, para que un catálogo transitoriamente incompleto no elimine copias preparadas. [Commit `25e1f4e`](https://github.com/Abnernoa97/havana-nice-cloud/commit/25e1f4e9593b76cafbc0f2aa2261a58d9d06574f), [GitHub CI 41700082471](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41700082471) 2/2 aprobados y 53/53 pruebas; **437 al 100 %** confirmado. **436 sigue como última versión aprobada físicamente**, recuperación inmediata; **QA de 437 pendiente**. No borrar caches/datos privados ni prometer retención por varios días sin comprobarla. [Informe detallado](12-OFFLINE-CACHE-AUDITORIA-20261103.md).

## QA propietario — regreso de versión 436 · 2026-11-03T18:58Z

**El propietario confirma «Ya quedó perfecto» para el primer ajuste de navegación de Worker 436.** Aceptar como prueba física favorable del regreso entre visor y galería según reporte general, sin inventar una matriz por dispositivo o cada pantalla. **436 queda como última versión de navegación aprobada.**

**Alcance exacto:** actualmente existe **un solo `addEventListener('popstate', ...)` en `src/main.tsx`** para galería y visor. Otros componentes y botones siguen usando `window.history.back()`, `pushState`, `replaceState` y `closeHistoryLayer`; Android `MainActivity.kt` conserva `WebView.goBack()`. **No afirmar que ya existe un único mecanismo completo para toda la navegación**. La unificación estructural restante solo se hará cuando el uso real demuestre necesidad y sin agregar parches.

**Referencia segura:** CI [41698153997](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41698153997), 51/51 regresiones y 2/2 jobs aprobados; Cloudflare Worker 436 deployment `02cf2ad3-3e04-41db-9e13-9a6feaa70dbb` publicado al 100 %. No se cambia producción en esta actualización documental.

## NAVEGACIÓN · Primera mejora real en `main` · 2026-11-03T18:55Z

**Worker 436 LIVE 100 %** (deployment `02cf2ad3-3e04-41db-9e13-9a6feaa70dbb`), [commit `984032f`](https://github.com/Abnernoa97/havana-nice-cloud/commit/984032fca51815b215d8e1f619ee3fd85db85e5e), [CI 41698153997](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41698153997) **2/2 jobs, 51/51 pruebas**. Se eliminó la **segunda escucha de popstate** del visor y se unificó en el controlador general React; **sin cambios en CSS, backend ni APK Android 1.1.13**. **434 físicamente aprobada se conserva para rollback. QA físico 436 pendiente.** No declarar solucionados todos los casos de Atrás hasta verificar álbum/visor, superposiciones y botón/gesto Android. [Detalle y seguimiento](11-CIERRE-CSS-BASE-MAIN-Y-MEJORAS-POSTERGADAS-20261103.md).

## CAMBIO DE FASE · 2026-11-03T18:39Z · CSS CERRADO OPERATIVAMENTE

**Usuario:** «ya revisé, todo bien»; confirma pequeños detalles de navegación, primera carga/fotos y velocidad **deliberadamente pospuestos para el afinado final**. La depuración estructural CSS/diseño se da por cerrada con **Worker 434**. Próximo bloque: **offline/caché**, después React/PWA y backend; al final reimplantar mejoras funcionales **desde su fuente de verdad en `main`, nunca con parches**. GitHub tiene **7 ramas**, pero **solo `main` será la línea activa**: las otras seis requieren auditoría antes de borrar; no se tocó ninguna. [Normas y backlog](11-CIERRE-CSS-BASE-MAIN-Y-MEJORAS-POSTERGADAS-20261103.md).

## QA CALCULADO DE CSS · Chrome · 2026-11-03

**GitHub Actions [41688502146](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41688502146)**: **2/2 jobs success**, 48/48 regresiones. El comprobador nuevo `scripts/css-browser-qa.mjs` inspeccionó **36 imports CSS** y el estilo computado en 500/820/1280 px + móvil con movimiento reducido. Comprobó menú 168/174 px, fondo del visor negro, perfil `#f5f6f8`, animaciones normales/reducidas y guardó **4 capturas sintéticas** como artefacto de Actions. El bundle CSS es **idéntico al de la 434 aprobada** (`index-eT8-FEXL.css`, 139.49 KB). **434 sigue en producción; no publicar otra versión por cambiar solamente las pruebas.** Quedan las validaciones de estados auténticos y QA iPhone/Android/escritorio para certificar CSS 100 %; no iniciar offline todavía. Informe: [10-AUDITORIA-CSS-PAQUETE-GRANDE-20261103.md](10-AUDITORIA-CSS-PAQUETE-GRANDE-20261103.md).

## QA 434 APROBADA · 2026-11-03T11:00Z

**Propietario reportó «Todo bien» para HAVANA CLOUD 434** tras la publicación del gran paquete CSS. Cloudflare confirmó **434 activo al 100 %**; es ahora la **línea base visual aprobada**. 432 conservada para rollback. Finalizada la reorganización del paquete CSS y auditoría estática, **pendiente cierre multidispositivo y análisis de estilos efectivos** para declarar CSS al 100 %. Ver [acta 10](10-AUDITORIA-CSS-PAQUETE-GRANDE-20261103.md).

## ACTUALIZACIÓN CSS GRAN PAQUETE · 2026-11-03 · 434 EN PRODUCCIÓN

- **432:** propietario reportó «Todo bien» a las 10:33 UTC; sigue como **última referencia físicamente aprobada** y punto de reversión.
- **434:** **publicada al 100 %** (deployment `2b4dfdb3-6d50-4f5e-8a3b-bbd1cb1d468a`), paquete de **15 módulos CSS nuevos** con orden de cascada idéntico y auditoría de 40/40 hojas alcanzables.
- **Pruebas:** [GitHub CI 41622149809](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41622149809) **2/2 aprobados, 48/48 subpruebas**; Cloudflare Build `6966f8ae-0edc-4e60-aa56-11231c18f78b` éxito. **No publica solo**: gatillo `versions upload`.
- **QA:** propietario **aún no aprobó físicamente 434**; fase CSS no se declara 100 %. Seguimiento total en [acta 10](10-AUDITORIA-CSS-PAQUETE-GRANDE-20261103.md). **No saltar a offline, caché, React o backend** mientras quede esta puerta de calidad.

**VERSIÓN 432 PUBLICADA · 2026-11-03T10:27Z:** el lote de separación de galería [`784eb32`](https://github.com/Abnernoa97/havana-nice-cloud/commit/784eb32b8cc379c1e023fe9fd2662e4619385db2) pasó **2/2 CI** ([41619123545](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41619123545)) y Cloudflare Build. Despliegue `37eb8ccf-ccdc-4475-8a6d-4600425a1b7b` confirmado: **432 activo al 100 %**. **431** queda como última versión validada físicamente y punto de reversión. **Esperar QA del propietario de 432** antes del siguiente lote. La fase CSS sigue abierta y offline/React/backend siguen intocados. [Acta de CSS](09-CSS-DISENO-FASE-CIERRE-20261103.md).

**PUBLICACIÓN VERIFICADA · 2026-11-03T10:08:49Z:** Worker **431 EN PRODUCCIÓN** al **100 %**, deployment `573155bd-ad88-4152-8d5f-8266d05d6833`; Worker anterior **427** conservado como punto de reversión. Esto reemplaza las referencias anteriores a “427 activo”. El propietario solicitó **publicación por lotes CSS pequeños** y QA físico entre lotes en vez de acumular muchas versiones invisibles. **QA Samsung/iPhone sigue pendiente**. Acta y criterios: [09-CSS-DISENO-FASE-CIERRE-20261103.md](09-CSS-DISENO-FASE-CIERRE-20261103.md).

## CSS · SEGUNDO LOTE AUDITADO Y VALIDADO (2026-11-03)

- **Eliminación física adicional:** 13 líneas CSS de cuatro selectores huérfanos de IA/Drive, commit [`5cb08cb`](https://github.com/Abnernoa97/havana-nice-cloud/commit/5cb08cb10981e6b1e93dee43dcf263aa6731e4c4). Auditoría estática de 52 fuentes, con salvaguarda expresa de clases dinámicas `albumCover-1..4`.
- **Validación definitiva:** [Actions 41615716337](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41615716337), **2/2 aprobados** tras corregir únicamente anclas de prueba histórica. Cloudflare versión **431** generada **sin desplegar**; la **427** sigue activa al **100 %**.
- **Siguiente objetivo sin saltar de fase:** `gallery-interactions.css` / `one-ui-gallery.css` y sus sobreescrituras de visor/menús, luego `gallery-core.css` / detalles / papelera. Los CSS con `!important` no se consideran automáticamente duplicados.
- **Hitos formales:** 29/234 hasta terminar puertas completas; el cierre de la fase CSS requiere validación visual real. Evidencias y prioridades: [09-CSS-DISENO-FASE-CIERRE-20261103.md](09-CSS-DISENO-FASE-CIERRE-20261103.md).

## ORDEN VIGENTE DE TRABAJO · 2026-11-03 — CSS PRIMERO

**VALIDACIÓN ACTUAL DE REORGANIZACIÓN CSS · 2026-11-03:** [GitHub Actions 41613594629](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41613594629) terminó con **2/2 jobs success**. Cloudflare Build `25aff2f5-3387-4581-a218-9d44e8870ac2` terminó **success** el 2026-11-03T09:46:22.195Z, ejecutando `npx wrangler versions upload` del commit `dcfc248`. Se generó la versión **430** (`dc85be31-6b42-41d2-a639-8b0e2dff8821`) **sin publicar**, y la versión **427** (`de1250b7-22c4-45c3-97b7-6ae9f971ac45`) conserva el **100 % del tráfico**. La posterior actualización del plan fue solo documental y no lanzó otra compilación. **No equivale a QA visual ni autoriza promover la 430.**

**Secuencia acordada:** **(1) CSS y diseño hasta QA 100 % → (2) Offline y caché hasta QA 100 % → (3) React/PWA → (4) Backend**, con Android nativo experimental reservado para una autorización separada. Los controles de CI/seguridad permanecen transversales y no justifican saltar fases.

**Avance real de fase 1:** el [commit `dcfc248`](https://github.com/Abnernoa97/havana-nice-cloud/commit/dcfc248899ad8dd6c67056e0050d2a92500caa18) trasladó **23,130 caracteres CSS** del `src/style.css` principal a seis archivos temáticos, manteniendo **el CSS concatenado byte por byte idéntico**. `style.css` pasó de 1,548 líneas a 238 líneas de contenido. Esto es refactor estructural, no eliminación ni garantía de QA visual. Pendientes: CI y Workers Build de ese lote, auditoría de duplicaciones/cascada y QA visual responsive/real del conjunto.

La contabilidad de **29/234** mide hitos estrictamente cerrados y no el porcentaje de trabajo técnico de la fase CSS. **No declarar finalizada la fase** hasta cumplir [criterios de salida](09-CSS-DISENO-FASE-CIERRE-20261103.md).

## CONTROL DE PUBLICACIÓN — PRIMER ENSAYO REAL APROBADO · 2026-11-03

- Limpieza controlada: `src/style.css` 1,592 → **1,566 líneas**, retirada real de `.hero` y `.capacity` sin referencias en 52 fuentes de ejecución; prueba de reconstrucción CSS ampliada.
- GitHub commit [`b542d7a`](https://github.com/Abnernoa97/havana-nice-cloud/commit/b542d7a8eccaab2aa32d4529b55808cd841ef643). CI [41609635144](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41609635144): **2/2 jobs correctos**.
- Cloudflare Workers Builds `2e103eab-fe1f-4e2f-b718-b16b1b631e2b`: **success**, activado por el mismo commit, comando `npx wrangler versions upload`; versión **428** (`677adc14-f6c0-45fb-82ac-dbb181d0830f`) creada pero **NO publicada**.
- Producción verificada: versión **427** (`de1250b7-22c4-45c3-97b7-6ae9f971ac45`) **100 % del tráfico**, sin cambio de deployment.
- **NO cerrar G00-14 ni G14**: faltan ensayo real de rollback, control formal de PR/branch protection, QA visual Samsung/PWA y aprobación de una futura publicación. Total de tareas formales **29/234 sin cambio**.

## CORTE NUEVO · 2026-11-03 · CONTROL DE PUBLICACIÓN SIN PROMOCIÓN AUTOMÁTICA

- Confirmación en Cloudflare: trigger `28f4eccd-9e0d-4f35-8589-fa1b27664950` del Worker `havana-nice-cloud`, rama `main`, `build_command=npm run build` y `deploy_command=npx wrangler versions upload` (**aplicado a las 09:08 UTC**).
- Última versión que permanece desplegada: **427**, ID `de1250b7-22c4-45c3-97b7-6ae9f971ac45`, 100 %; el cambio de configuración NO desplegó otra versión.
- Evidencia de trazabilidad `G00-05`: build Cloudflare `6ed67ce5-d652-4339-9c64-a6630b66e2e4` registró `push_event/main` commit `e0f375a9a00a8e7ae6fb3c2a709572f9de3dd15e` → versión activa 427.
- **G00-14, G02-04, G02-18 y G14 siguen pendientes**: faltan ensayo postconfiguración de versión no activada, protección efectiva de `main`, QA físico y rollback ensayado.
- Avance formal del tablero ahora **29/234** (suma solo `G00-05`; el resto de la reorganización CSS reciente necesita cerrar su propia evidencia visual).

## CORTE VIGENTE · 2026-11-02/03 · PR #67 AISLADO, NO DEPLOY

| Indicador | Confirmado por GitHub/Cloudflare | Puerta de salida |
|---|---|---|
| QA de versión publicada | Samsung 407 **5/5 OK** por el propietario, sin borrar cache ni resincronizar | Mantener intocada hasta nueva autorización de release |
| PR #34 histórico | **CERRADO, merged=false**; rama/commits anteriores conservados | Consultable como referencia; no fusionar viejo diff |
| [PR #67 nuevo](https://github.com/Abnernoa97/havana-nice-cloud/pull/67) | **ABIERTO DRAFT** basado en 407 actual, correcciones visuales/gestos y pruebas aisladas, no publicado | QA real de arrastre completo→completo, vacías, soltar rápido, cancelación, foto no cargada, offline |
| Regresiones #67 | Actions **41554834335**: PWA/Worker TypeScript+build, **12 tests OK**, offline/Drive/cache/cuotas OK; bug TS inicial corregido | Verde automático NO sustituye prueba Samsung de esta mejora |
| PR restantes | **5 draft: #67, #39, #36, #35, #14** | NATIVO LAB #39 al final; no mezclar rutas de video ni subidas |
| Ramas | **43** antes de rama temporal documental: 42 del corte anterior + #67 activa; rama #34 histórica aún presente | Revisar poda histórica tras QA final, sin borrar antes |
| Workflows main | **8** sin cambios | No crear CI de deploy |
| Cloudflare | Worker **407**, versión `926b0b17-abcc-4233-9744-86602ef96520`, sin despliegue por esta revisión | Mantener |
| Tronco | Sin cambios funcionales por PR #67 y cierre #34 | Solo integrar la presente documentación, no la rama experimental |

**234 casillas originales sin cambio**: la adaptación no marca un hito funcional como terminado. Cualquier cuadro posterior que indique #34 abierto o 42 ramas representa un corte anterior.


## QA FÍSICO CONFIRMADO · 2026-11-02 · WORKER 407 — SAMSUNG 5/5

| Prueba física comunicada por el propietario | Resultado |
|---|---|
| Abre y conserva sesión; álbumes | **OK** |
| Lista, Grande, Mediana, Pequeña y búsqueda | **OK** |
| Fotos, zoom, detalles y regreso | **OK** |
| Video a pantalla completa y controles | **OK** |
| Fotos guardadas sin internet, en modo avión, sin resync ni eliminación de caché | **OK** |
| Estado versión 407 | **APROBADA 5/5 EN SAMSUNG** |

**Evidencia:** confirmación textual del usuario 2026-11-02T23:57:13Z: «HAVANA CLOUD 407 — prueba real en Samsung: las 5 pruebas OK. Sesión, vistas y búsqueda, fotos, videos y modo avión funcionan correctamente.» No se ha instalado un APK nuevo ni se ha hecho otra publicación por esta validación. La versión 406 permanece solo como QA histórico. **No equiparar los 5 OK con resolución HEVC Main10/HDR, restauración, subidas de 19 archivos, audio, arrastre optimizado de PR #34 ni todas las mutaciones de Drive.** Los cinco PR draft continúan pendientes de su propio QA. 42 ramas y 8 workflows al corte operativo; las ramas temporales documentales se cierran tras el merge. **234 casillas originales sin cambio.**


## CORTE ACTUAL · 2026-11-02 · 5 PR DRAFT ABIERTOS

| Área | Estado probado | Acción pendiente |
|---|---|---|
| PR abiertos | **8 → 5**, se cerraron #17, #27, #28 (`merged=false`) por superposición ya implementada o staging no aislado | Conservar los 5 con diferencias funcionales y QA pendiente |
| Diagnóstico web HEVC | `src/video-web-probe.ts` y `tests/single-web-video-probe.test.mjs` ya están en main; PR #17 era diagnóstico duplicado | No confundir diagnóstico web con solución física a HEVC |
| Local First | `src/offline.ts` idéntico en #27 y main; 8 guardas de invalidación y control de visibilidad ya presentes; coalescedor de #27 desconectado | Validar offline físico en dispositivo; no activar coalescedor sin auditoría |
| Staging | #28 era propuesta documental para otro Worker, sin DO/OAuth aislados verificados | Cerrado; NO DESPLEGAR esa configuración antigua |
| Mejoras funcionales sin integrar | #34 arrastre fluido; #35 audio Google Drive; #36 WorkManager/upload; #14 video nativo reconnect/watchdog | Pruebas de regresión, firma Android, Drive, sesiones, cache y QA real antes de cualquier cambio |
| NATIVO LAB | #39 draft aislado con amplio cambio nativo | Última etapa |
| Inventario GitHub | **42 ramas** antes de crear rama temporal de documentación, **8 workflows** | No podar ramas con cambios exclusivos |
| Producción | Worker 407 sin cambiar por cierres de PR, Samsung 406 último QA aceptado | Confirmar 407 físicamente antes de publicar otra versión |
| Protección | `main.protected=false` | Resolver protección sin hacer público repositorio ni incurrir costos |

**234 casillas originales sin cambios (28 marcadas; 206 pendientes).** Los cuadros siguientes reflejan cortes históricos de 8, 16 y más PR; la cifra vigente es **5**.


## CORTE ACTUAL · 2026-11-02 · 8 PR DRAFT ABIERTOS TRAS AUDITAR 16

| Indicador | Estado confirmado | Acción siguiente |
|---|---|---|
| PR abiertos | **16 → 8**, cerrados #19–26 como etapas incrementales sustituidas | Mantener #27 como único punto de integración Local First |
| PR #27 | Head SHA `2a52870133df42078bbb9100fc02e50049102680`; contiene #19–24 por ascendencia y mismo head que #26 | QA físico offline/Drive/cache y CI funcional antes de cualquier merge |
| PR #25 | Único commit extra `70234de9f96b46ea42c05b466d490cb5f85f59bb` añade `fetch-depth: 0` solo al YAML experimental. Rama conservada | Portar el ajuste si se reutiliza el workflow; no perder contexto |
| PR activos pendientes | #39, #36, #35, #34, #28, #27, #17, #14, todos draft | Evaluar cada uno, conservar NATIVO LAB #39 para el final |
| Ramas | **42** operativas antes de crear rama temporal para este documento; **ninguna** eliminada en el cierre de PRs | No podar antiguas fases hasta proteger la integración y comprobar deps |
| Workflows | **8** en main, sin edición | Portar pruebas especiales antes de consolidar más |
| Producción | No se fusionó PR de funciones, ninguna nueva APK, ningún deploy durante consolidación de PRs | Worker 407 QA Samsung pendiente, 406 último aceptado |

**Casillas de ejecución: 234, de las que 28 están marcadas y 206 pendientes.** No cambiar estos estados por cierres administrativos. Los cuadros siguientes con 16 PR reflejan cortes históricos y no el estado vigente.


## CORTE OPERATIVO ACTUALIZADO · 2026-11-02 · 42 RAMAS

| Indicador | Estado verificado | Qué sigue |
|---|---|---|
| Tronco | `main` SHA `a35733fc427861581be6f37eb09e358a64fd101e` no se modificó durante la poda | Protección `protected=false` no resuelta |
| Ramas | **42** = 1 `main` + 41 secundarias, después de retirar 1 configuración obsoleta | Cerrar rama documental temporal al integrar este corte |
| 9 divergentes independientes examinadas | **1** referencia obsoleta eliminada por prueba; **8** conservadas por cambios exclusivos | Matriz semántica y QA en doc 02; no eliminar masivamente |
| Evidencia | [#41543819408](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41543819408) dry-run y [#41543910513](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41543910513) `DELETE_CONFIRMED` | Completada la poda de este lote |
| PR | **16** abiertos draft en **15** ramas | Tratar individualmente, NATIVO LAB al final |
| Workflows | **8**: CI principal, APK oficial, seis de validación especializada | Consolidación futura con equivalencia de tests |
| Protección de medios | No hubo cambios a `src/`, `worker/`, `android/`, `public/`, Drive, sesiones ni caché | QA físico Worker 407 aún pendiente, Samsung 406 aceptado |

**Las 234 casillas originales (28 marcadas / 206 pendientes) conservan exactamente su estado; esta poda es evidencia de progreso, no justifica tachar hitos completos.** El corte anterior de 43 ramas queda a continuación como histórico.


## CORTE OPERATIVO MÁS RECIENTE · 2026-11-02 · 43 RAMAS

| Indicador | Resultado verificado | Siguiente criterio |
|---|---|---|
| Único tronco | `main` SHA `39d3eeed509ecd402b260f0ae2696f1bb4313aad` antes de esta actualización; sin cambios durante la poda | `main.protected=false`: falta protección real |
| Ramas | **54 → 43**: 11 borradas por SHA exacto tras `ahead_by=0`, sin enlaces activos; rama temporal de este PR aparte | Clasificar las 42 secundarias; borrar esta rama temporal después del merge |
| Simulación | [#41542283401](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41542283401), **11/11 verificadas** | Completa |
| Ejecución | [#41542390583](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41542390583), **11 `DELETE_CONFIRMED`** y recuento GitHub 43 | Completa |
| PR | **16 drafts**, sobre **15 ramas distintas**, intactos | Estudiar trabajo exclusivo sin fusionar indiscriminadamente |
| Workflows | **8** (CI principal, Android APK oficial y seis de validación específica) | Consolidar seis solo con pruebas equivalentes |
| Ramas especiales | 6 con CI activo, 5 backups, 2 releases, 4 hitos, 1 mantenimiento | Evaluar necesidad sin pérdida de firmas, releases ni historial |
| Ramas divergentes sin relación directa | **9** con commits exclusivos | Inspección de diff y dependencias antes de posible integración/retirada |
| Producción | Worker **407**; último Samsung QA aceptado **406** | 407 aún pendiente de QA físico |
| NATIVO LAB | PR #39 y rama protegidos operativamente por regla del plan | Evaluar al final |

**Tablero:** sin modificación de las 234 casillas, sus criterios de aceptación ni el historial. Las tablas previas con 54 ramas son cortes anteriores, no el estado actual.


## CORTE OPERATIVO VERIFICADO · 2026-11-02 · POSTERIOR A PR #60 Y PODA DE SEIS RAMAS

| Componente | Estado real | Pendiente |
|---|---|---|
| Tronco oficial | `main` único, SHA `b78e2cde9b034be0a5b9dc13fdffa7f25c7742ba` antes de esta actualización documental | Protección obligatoria GitHub `protected=false`; rulesets en repo privado requieren plan, no pagar ni abrir repo |
| Ramas | **54** existentes tras seis eliminaciones confirmadas de heads PR #55–60; rama temporal del presente plan no incluida en ese corte | Resolver otras refs antiguas, PR abiertos y retirar esta rama documental tras merge |
| PR | **16 abiertos**, todos draft | Revisar cada uno por dependencia, sin merge/close masivo |
| Workflows | **8** = 1 CI central + 1 Android APK oficial + 6 históricos | Portar validaciones exclusivas antes de eliminar más |
| Pruebas CI | 2 jobs, **20 archivos de suites** (3 base + 15 históricas + video-cache + cloudflare-core); PR #60 CI `41539260279` verde | Cubrir seis CI históricos y proteger el release Android |
| Cloudflare | Worker **407**, `926b0b17-abcc-4233-9744-86602ef96520`, 100 % del tráfico; build anterior vinculado a commit `8cb9a91e` | QA físico 407; Samsung 406 aprobado 5/5 |
| Control anti-despliegue | `path_excludes` incluye **`tests/*`**; PR #59 test-only fusionado, no generó nuevo build/version | Falta un ensayo positivo de despliegue funcional controlado; no provocar una versión solo por esta auditoría |
| Poda reciente | Dry-run #41539724811 + ejecución #41539812668, seis `DELETE_CONFIRMED`, `main` inalterado | Reconciliar refs históricos aún pendientes |
| Integridad de runtime | PR #55–60 afectan exclusivamente CI/tests/docs; ninguna edición de `src/`, `worker/`, `android/`, `public/` | QA funcional futura y revisión de deuda real |

**Recuento del tablero:** 234 casillas definidas; **28 [x]** y **206 [ ]** tal como figuran en este documento. **No equivalen al porcentaje real de limpieza funcional**: se mantienen abiertos los criterios que requieren QA, rollback, protección o cerrar todas las ramas/PR. No tachar por el solo hecho de que un workflow haya desaparecido. Los inventarios viejos que siguen son cortes históricos.

**Siguiente orden obligatorio:** (1) buscar protección alternativa de `main` sin exponer repositorio; (2) completar cobertura de seis workflows históricos, conservar Android oficial; (3) clasificar 16 PR y demás ramas con dependencias; (4) depurar código real con QA; (5) NATIVO LAB solo al final.


**CORTE HISTÓRICO · 2026-11-02 · AUDITORÍA DE 21 WORKFLOWS COMPLETA:** 21 workflows históricos auditados individualmente: **4 duplicados eliminados** tras portar y ejecutar sus tests en el CI principal (PR #53 y #54, ambos con CI 2/2 verde), **17 conservados por aserciones especiales, snapshots históricos, controles de seguridad o compilación Android**. **20 workflows** actuales = 1 CI PWA+Worker central (dos jobs, 18 suites de archivos de tests) + 17 históricos + 2 Android. Ramas: **81 iniciales → 54 actuales**, **27 eliminadas realmente**, incluidas seis refs del último lote con SHA fijado y simulación previa. **16 PR abiertos intactos, Worker 406 al 100 %.** No se ha editado ningún archivo ejecutable y no se ha publicado una versión nueva. Un test histórico de recuperación de video aún usa un ancla obsoleta y queda retenido, NO se modifica runtime para ajustarlo. La matriz completa y decisiones por workflow están en [02](02-RAMAS-PRS-Y-WORKFLOWS.md) y el rastro en [05](05-BITACORA-Y-DECISIONES.md). El tablero de hitos y recuentos antiguos que sigue es histórico; se mantienen los pendientes hasta concluir sus criterios.

**CORTE HISTÓRICO · 2026-11-02 · WORKFLOWS + RAMAS:** **58 ramas** de 81 iniciales, **23 eliminadas físicamente**; **24 workflows** de 25 anteriores, uno retirado de `main` mediante [PR #52](https://github.com/Abnernoa97/havana-nice-cloud/pull/52) con pruebas ya cubiertas por CI central. **21 workflows históricos** conservados por sus comprobaciones específicas aún no consolidadas; 21 ramas ancestrales referidas por ellos, 8 backups/versiones históricas, 15 ramas head de 16 PR abiertos, 12 divergentes sin PR y 1 rama de mantenimiento, además de `main`. **Worker 406** permanece al 100 %, sin modificación funcional a Android/PWA. Las cifras 28/234 y “0 depuraciones destructivas” debajo son HISTÓRICAS y no deben utilizarse como estado actual; ver [02](02-RAMAS-PRS-Y-WORKFLOWS.md) y [05](05-BITACORA-Y-DECISIONES.md) para evidencia y controles. No cerrar hitos G01/G02/G13 hasta que todas sus condiciones estén probadas.

**ESTADO HISTÓRICO · 2026-11-02 · LIMPIEZA REAL DE RAMAS:** de **81 a 59** ramas GitHub, **22 referencias eliminadas físicamente** en dos fases (11 PR fusionados + 11 ramas históricas ancestros; pruebas GitHub Actions, ver 02 y 05). **41/41 ramas ancestrales del corte anterior comparadas**, ahora 30 pendientes: **22 vinculadas a workflows** y 8 respaldos/hitos históricos reservados. 15 ramas con 16 PR abiertos, 12 divergentes sin PR y 1 rama temporal de mantenimiento siguen intactas. **HAVANA CLOUD 406 continúa 100 % sin cambios funcionales.** El tablero histórico de hitos y el texto “0 depuraciones destructivas” más abajo describen el corte original de 2026-10-29, **no el progreso actual**; no se tachan G01-02/G01-17/G01-18 sin completar íntegramente sus criterios y QA. Fuente: [02-RAMAS-PRS-Y-WORKFLOWS.md](02-RAMAS-PRS-Y-WORKFLOWS.md), [05-BITACORA-Y-DECISIONES.md](05-BITACORA-Y-DECISIONES.md).

**ACTUALIZACIÓN DE PROGRESO · 2026-11-02:** dos entregas incrementales aprobadas en Samsung (397 10/10; 398 7/7), CI central en `main` probada verde. Los 28/234 marcados debajo son el conteo **histórico de verificaciones documentales del corte**; NO incluyen ni certifican todas las correcciones posteriores. Mantener pendientes G00-08/14/15 y G02-19 por rollback real y CI todavía no obligatoria. No tachar hitos sin cumplir todos sus criterios.

**Línea base:** 2026-10-29 · **Directorio rector:** [00-LEER-PRIMERO.md](00-LEER-PRIMERO.md)

**Norma:** las marcas [x] abajo reflejan **auditoría documental verificable**, NO correcciones realizadas. Cada corrección permanece [ ] hasta que exista evidencia de test, rollback y aprobación. No marcar por “código escrito” solamente.

**Tablero actual: 234 hitos; 28 verificaciones documentadas y 206 hitos pendientes.** Línea base original: 229 hitos / 23 verificaciones. Se agregaron cuatro controles y se cerraron tres verificaciones de solo lectura (mapa CI / despliegues), además de una nueva verificación específica de dependencias. **0 depuraciones destructivas realizadas.** Esta cuenta cubre 15 fases, con identificadores estables G00–G14. Las tareas nuevas se incorporarán con nuevos IDs; nunca se reutilizará un ID cerrado.

**Antes de tachar:** fecha · pruebas · SHA/PR · comprobación de dispositivos si aplica · destino del cambio · rollback probado · evidencia en [05-BITACORA-Y-DECISIONES.md](05-BITACORA-Y-DECISIONES.md).

**Puertas obligatorias:** G00 antes de intervención; G02+G03 antes de nuevo APK; G04–G11 antes de cambio productivo; G13 antes de cualquier eliminación; G14 antes de declarar limpieza final.

**META FINAL DEL PROYECTO: UNA SOLA RAMA PERMANENTE `main`, UN SOLO PRODUCTO HAVANA CLOUD; eliminación real de ramas y código sobrante, no almacenarlos en una carpeta de residuos. Los cambios seguros se realizan en ramas temporales que se retiran al concluir.**

**ORDEN PRIORITARIO APROBADO:** comenzar G00 → G02 (protección y CI) → G01 (ramas) → G05/G06/G07 (backend/caché) → G04 (web/visual) → G09/G10/G11/G13/G14; **NATIVO LAB — solo al final**, independientemente del orden numérico. G03 de Android oficial se aborda únicamente cuando sea necesario por riesgos de distribución o protección. **No fusionar PR #40 con main mientras Cloudflare despliegue por cualquier push.**

## G00 · Gobierno, límites y preservación

- [x] **G00-01** — Confirmar repositorio, main, SHA de corte y carácter privado. **Cierre:** Consulta GitHub identificable, SHA registrado.
- [x] **G00-02** — Contar y clasificar las ramas respecto de main. **Cierre:** 68 ramas, 26 divergentes, 40 antecesoras, 1 idéntica y main.
- [x] **G00-03** — Inventariar PR abiertos, workflows y releases. **Cierre:** 16 PR, 24 workflows, 17 releases en el corte.
- [ ] **G00-04** — Registrar arquitectura de producción y diagrama de flujos validado. **Cierre:** Backend + clientes + almacenamiento contrastados con ejecución.
- [x] **G00-05** — Confirmar origen exacto del despliegue automático de producción. **Cierre verificado 2026-11-03:** Cloudflare build `6ed67ce5-d652-4339-9c64-a6630b66e2e4` enlaza commit `e0f375a` con Worker 427 `de1250b7-22c4-45c3-97b7-6ae9f971ac45`; trigger controlado mediante `versions upload`.
- [ ] **G00-06** — Establecer criterio formal de 'sin cambio visual' y evidencia de referencia. **Cierre:** Capturas/perfiles y pruebas de regresión verificables.
- [ ] **G00-07** — Verificar responsables y autorización de cualquier operación destructiva. **Cierre:** Registro de alcance y aprobación previa.
- [ ] **G00-08** — Verificar punto de recuperación del repo, despliegue y configuración. **Cierre:** Restauración ensayada y sin exponer secretos.
- [ ] **G00-09** — Documentar entornos producción/lab/staging y sus accesos. **Cierre:** Tabla de endpoints, cuentas, claves, usuarios y reglas sin valores secretos.
- [ ] **G00-10** — Establecer política de cambios por PR único, con fases y rollback. **Cierre:** Procedimiento aplicado en al menos un PR de solo documentación.
- [ ] **G00-11** — Crear lista maestra de activos intocables (PWA, app oficial, datos). **Cierre:** Firmada por revisión de dependencias y dispositivo.
- [ ] **G00-12** — Establecer definición objetiva de deuda, residuo y código obsoleto. **Cierre:** Criterios auditables, sin interpretar tamaño como basura.
- [ ] **G00-13** — Verificar cumplimiento de requisitos antes de pasar a G01. **Cierre:** Puerta G0 aprobada y documentada.
- [ ] **G00-14** — Establecer una puerta anti-despliegue para cambios solo documentales en main. **Cierre:** Cloudflare trigger/CI ensayado sin desplegar en producción y con rollback probado.
- [ ] **G00-15** — Resolver la protección de main sin exponer el repositorio ni exigir suscripciones no autorizadas. **Cierre:** Regla o flujo de protección verificado; documentar 403 GitHub Rulesets y limitación de permisos de la integración.

## G01 · Ramas, tags, PR y commits no integrados

- [x] **G01-01** — Completar comparación estructural 67 ramas contra main. **Cierre:** 40 antecesoras, 1 idéntica y 26 divergentes.
- [ ] **G01-02** — Verificar destino de cada una de las 40 antecesoras. **Cierre:** PR, tags, releases, respaldos y referencias examinados.
- [ ] **G01-03** — Verificar destino de la rama idéntica a main. **Cierre:** Referencias externas y documentación comprobadas.
- [ ] **G01-04** — Inventariar 26 divergentes con diff, autor, fecha y pruebas. **Cierre:** Registro individual de decisiones.
- [ ] **G01-05** — Comprobar PR #39 NATIVO LAB respecto al main de 29/10. **Cierre:** Refrescar 237 commits exclusivos, 2 detrás y 62 archivos diferentes.
- [ ] **G01-06** — Comprobar PR #14 y #17 sobre HEVC y decodificador. **Cierre:** Conservar soluciones útiles sin duplicar fallbacks.
- [ ] **G01-07** — Comprobar PR #19–#28 Local First y sus bases encadenadas. **Cierre:** Grafo de dependencias completado.
- [ ] **G01-08** — Comprobar PR #34 drag álbumes Android. **Cierre:** Integrar/rechazar/archivar con comparativas.
- [ ] **G01-09** — Comprobar PR #35 audio Drive. **Cierre:** Sin duplicar rutas activas de media.
- [ ] **G01-10** — Comprobar PR #36 recuperación de subida. **Cierre:** Sin pérdida de colas o permisos URI.
- [ ] **G01-11** — Clasificar los 16 PR abiertos, uno por uno. **Cierre:** Destino explícito, pruebas y aprobación.
- [ ] **G01-12** — Verificar branches usados por CI y releases. **Cierre:** Sin romper triggers ni enlaces antes de archivar.
- [ ] **G01-13** — Identificar commits únicos pero semánticamente reemplazados. **Cierre:** Hash no es prueba de funcionalidad necesaria.
- [ ] **G01-14** — Preparar manifiesto de ramas candidatas a archivo seguro. **Cierre:** Contar candidatas verificadas, sin eliminar aún.
- [ ] **G01-15** — Ensayar retiro de rama redundante en entorno no productivo. **Cierre:** Rollback y referencias verificados.
- [ ] **G01-16** — Solicitar aprobación de lista exacta antes de borrar refs. **Cierre:** Ninguna eliminación sin autorización.
- [ ] **G01-17** — Archivar/eliminar únicamente referencias aprobadas. **Cierre:** Prueba de que main/tags/PR conservan el código.
- [ ] **G01-18** — Actualizar inventario y links tras cada operación. **Cierre:** Sin refs huérfanas ni PR rotos.
- [x] **G01-19** — Mapear dependencias de los 22 workflows históricos sobre sus ramas originales. **Cierre:** Matriz nominal de 22/40 con referencia en 02-RAMAS-PRS-Y-WORKFLOWS.md; NO autoriza borrar.
- [x] **G01-20** — Comprobar primer lote de 18 ramas históricas sin commits exclusivos ni referencia directa conocida en PR/YAML/releases. **Cierre:** 18 comparaciones ahead=0 y matriz nominativa 13 comunes + 5 backup en inventario 02; tags/enlaces externos y ejecución de borrado siguen pendientes.

## G02 · Workflows, CI y reproducibilidad de builds

- [x] **G02-01** — Contar 24 workflows rastreados en main. **Cierre:** Árbol GitHub verificado.
- [x] **G02-02** — Mapear triggers de cada workflow: main/branch/manual/PR. **Cierre:** Matriz completa de 24.
- [x] **G02-03** — Localizar workflows referidos a ramas ya históricas. **Cierre:** Sin asumir que son inútiles por nombre.
- [ ] **G02-04** — Verificar si PR y push a main obligan pruebas PWA. **Cierre:** Control de rama y protección efectivos.
- [ ] **G02-05** — Unificar tests esenciales sin borrar pruebas de regresión. **Cierre:** Suites en un único pipeline con historial.
- [ ] **G02-06** — Añadir pruebas de tipos React y Worker en puerta de release. **Cierre:** Build y typecheck repetibles.
- [ ] **G02-07** — Verificar que cada workflow usa permisos mínimos. **Cierre:** contents:read salvo entrega aprobada.
- [ ] **G02-08** — Revisar dos workflows que publican APK y sus permisos write. **Cierre:** No hay publicación accidental por push.
- [ ] **G02-09** — Reparar referencia v1.1.10 en diagnóstico Android. **Cierre:** Nombre real y versionName verificados.
- [ ] **G02-10** — Verificar script build-media3-apk.sh y outputs v1.1.15. **Cierre:** Generación, etiqueta y ruta coincidentes.
- [ ] **G02-11** — Eliminar dependencia de 'latest' en paquetes críticos. **Cierre:** Versiones fijadas y revisión deliberada.
- [ ] **G02-12** — Generar y versionar lockfile íntegro. **Cierre:** npm ci reproduce dependencia idéntica.
- [ ] **G02-13** — Verificar integridad del postbuild ONNX. **Cierre:** WASM paquete/hash same-origin verificables.
- [ ] **G02-14** — Probar cache de dependencias de CI sin introducir binarios obsoletos. **Cierre:** Tiempo/consistencia medidos.
- [ ] **G02-15** — Verificar seguridad de terceros y acciones GitHub. **Cierre:** Versiones y permisos inventariados.
- [ ] **G02-16** — Realizar CI comparativa limpia en entorno aislado. **Cierre:** Resultado y logs guardados.
- [ ] **G02-17** — Archivar workflows obsoletos con plan de reversión. **Cierre:** Pruebas equivalentes ya cubiertas.
- [ ] **G02-18** — Documentar un único circuito release + validación + bloqueo. **Cierre:** Responsable y gate formal.
- [ ] **G02-19** — Diseñar una CI central obligatoria de PWA y Worker por PR antes de merge, sin deploy. **Cierre:** Suite consolidada, verificación de tipos, permisos mínimos, reglas de ejecución/rollback probadas.

## G03 · Android oficial, NATIVO LAB y firmas

- [x] **G03-01** — Inventariar aplicación oficial y nombre de paquete actual. **Cierre:** main: com.havananice.cloud, versionCode 17, versionName 1.1.15 del código.
- [x] **G03-02** — Inventariar módulo nativo de reproducción Media3 y cola WorkManager. **Cierre:** Fuentes rastreadas en main.
- [ ] **G03-03** — Obtener certificados SHA256 de APK instalada oficial y archivo previo. **Cierre:** Identidades comparadas desde artefactos y teléfono.
- [ ] **G03-04** — Obtener certificados de todas las APK NATIVO LAB publicadas. **Cierre:** Identidad completa con huella de firma.
- [ ] **G03-05** — Resolver discrepancias de firmantes de piloto y keystore. **Cierre:** Actualización in-place verificada, sin borrar datos.
- [ ] **G03-06** — Fijar versionCode monotónico para oficial y piloto separadamente. **Cierre:** Manifiesto de versiones por paquete.
- [ ] **G03-07** — Aislar por configuración Gradle los buildTypes oficiales y de test. **Cierre:** No mutar build.gradle temporalmente al compilar.
- [ ] **G03-08** — Prohibir merge del piloto hasta adaptar shared Android. **Cierre:** No introducir interceptores en oficial sin pruebas.
- [ ] **G03-09** — Verificar aislamiento de datos y procesos por applicationId. **Cierre:** Storage/WorkManager/cache/notificaciones separados.
- [ ] **G03-10** — Verificar permisos Android 16 y compatibilidad minSdk 26. **Cierre:** Pruebas de plataforma, no solo manifest.
- [ ] **G03-11** — Probar reinstalación SOLO en entorno de test vacío. **Cierre:** No tocar instalación oficial del usuario.
- [ ] **G03-12** — Asegurar actualización encima del piloto preservando su caché. **Cierre:** Mismo paquete, firma, versionCode y pruebas.
- [ ] **G03-13** — Revisar WebView JavaScript bridges y validación de origen. **Cierre:** Superficie JS evaluada por seguridad.
- [ ] **G03-14** — Verificar apertura de documentos SAF, URI persistentes y permisos. **Cierre:** No perder acceso en segundo plano.
- [ ] **G03-15** — Verificar notificaciones y foreground services de subida. **Cierre:** Android 13–16 sin bloqueo.
- [ ] **G03-16** — Verificar back button, orientación, recuperación de actividad. **Cierre:** Sin navegación perdida ni cierres.
- [ ] **G03-17** — Documentar política y custodia de claves de firma. **Cierre:** Acceso restringido, rotación planificada y backups.
- [ ] **G03-18** — Retirar rutas de APK obsoletas SOLO tras migración estable. **Cierre:** No enlaces/artefactos aún necesarios.

## G04 · PWA, interfaz, CSS y modularidad

- [x] **G04-01** — Medir tamaño de archivos monolíticos. **Cierre:** main.tsx 9.528 líneas, style.css 10.833.
- [x] **G04-02** — Cuantificar indicadores CSS estáticos. **Cierre:** 498 !important, 232 selectores repetidos por conteo heurístico.
- [ ] **G04-03** — Medir selectores duplicados semánticos por contexto @media/keyframes. **Cierre:** Descartar falsos positivos del conteo inicial.
- [ ] **G04-04** — Capturar snapshot visual móvil/tableta/escritorio y accesibilidad. **Cierre:** Referencia visual aprobada.
- [ ] **G04-05** — Crear inventario de estados de main.tsx. **Cierre:** Responsable, alcance y eventos por estado.
- [ ] **G04-06** — Separar UI de datos/catalogo/operaciones sin alterar comportamiento. **Cierre:** Tests de snapshot y flujo.
- [ ] **G04-07** — Separar modal, visor, galería, perfil, ajustes y acciones. **Cierre:** Componentes con contratos explícitos.
- [ ] **G04-08** — Aislar hooks de red y sincronización de presentación. **Cierre:** No disparar fetch extras en render.
- [ ] **G04-09** — Inspeccionar useEffect en main.tsx (61 contados). **Cierre:** Dependencias, cleanup y retries justificados.
- [ ] **G04-10** — Inspeccionar 37 temporizadores de main.tsx. **Cierre:** Evitar timeouts superpuestos y memory leaks.
- [ ] **G04-11** — Revisar 5 intervalos, eventos online/focus/visibility. **Cierre:** No producir ráfagas de consultas.
- [ ] **G04-12** — Consolidar estilos globales manteniendo pixel-parity. **Cierre:** Diferencias visuales 0 en resoluciones objetivo.
- [ ] **G04-13** — Eliminar reglas CSS solo tras comprobar todas las pantallas. **Cierre:** No perder comportamiento responsivo.
- [ ] **G04-14** — Revisar 52 media queries para jerarquía clara. **Cierre:** Puntos de corte únicos donde proceda.
- [ ] **G04-15** — Eliminar !important solo cuando la cascada sea equivalente. **Cierre:** Tests visuales pasan.
- [ ] **G04-16** — Verificar lector de pantalla, zoom, focus y gestos. **Cierre:** Sin regresión accesible.
- [ ] **G04-17** — Revisar tamaño del bundle y tiempos JS startup. **Cierre:** Medición antes/después.
- [ ] **G04-18** — Comprobar PWA install, manifest, scope, SW, iconografía. **Cierre:** Sin cambios visuales ni pérdida de instalación.

## G05 · Backend Cloudflare, API y Durable Object

- [x] **G05-01** — Confirmar Worker de producción y vinculación DO. **Cierre:** Cloudflare: havana-nice-cloud y GOOGLE_ACCOUNTS.
- [x] **G05-02** — Confirmar último deployment observado del Worker oficial. **Cierre:** 2026-10-27 23:52:58 UTC.
- [ ] **G05-03** — Definir mapa por endpoint con método/auth/latencia/errores. **Cierre:** Contrato API versionado.
- [ ] **G05-04** — Separar rutas auth/catalog/Drive/media/mutaciones/admin. **Cierre:** Módulos equivalentes sin cambio de API.
- [ ] **G05-05** — Auditar monolito worker/index.ts (3.282 líneas). **Cierre:** Objetivo de extracción y test de compatibilidad.
- [x] **G05-06** — Verificar mecanismo real de despliegue GitHub→Cloudflare. **Cierre:** SHA Git vs versión Worker trazados.
- [ ] **G05-07** — Comprobar cookies HttpOnly Secure SameSite y expiración. **Cierre:** Pruebas 401/403 y renovación.
- [ ] **G05-08** — Revisar alias APP_ACCESS_PASSWORD/App_access_password. **Cierre:** Nombres normalizados solo con migración segura.
- [ ] **G05-09** — Revisar protección login/rate-limit y tokens de dispositivo. **Cierre:** Sin bypass por clientes Android.
- [ ] **G05-10** — Revisar aislamiento cuentas y tokens en DO SQLite. **Cierre:** Accesos mínimos; no exponer secretos.
- [ ] **G05-11** — Verificar catalog revision/ETag 304/fallback sin inconsistencias. **Cierre:** Freshness y error 503 demostrados.
- [ ] **G05-12** — Revisar lectura costosa getCatalogRevision/listMedia/listFolders. **Cierre:** Instrumentar latencia y filas SQL.
- [ ] **G05-13** — Comprobar límites de cuota SQL y cache DO. **Cierre:** Presupuesto y throttling registrados.
- [ ] **G05-14** — Comprobar mutaciones atomicidad/idempotencia y transacciones. **Cierre:** Sin pérdida en errores parciales.
- [ ] **G05-15** — Revisar OAuth y scopes existentes contra documentación. **Cierre:** Confirmar scope live; sin cambios de permisos.
- [ ] **G05-16** — Verificar configuración de observabilidad/errores y logs privados. **Cierre:** Sin exponer nombres o tokens.
- [ ] **G05-17** — Definir rollback de despliegue Worker y pruebas de contrato. **Cierre:** Versión anterior verificablemente restaurable.
- [ ] **G05-18** — Validar Worker de producción sin modificar D1/DO ni secrets. **Cierre:** GETs seguros y evidencias guardadas.

## G06 · Almacenamiento, proveedores y límites de alcance

- [x] **G06-01** — Confirmar backend operativo Google Drive. **Cierre:** worker/index.ts y bindings Cloudflare.
- [x] **G06-02** — Confirmar R2 no ligado al Worker oficial en la lectura del corte. **Cierre:** Settings de producción sin binding R2.
- [x] **G06-03** — Confirmar providers.ts presenta R2/B2/Oracle como preparados. **Cierre:** Registro sin adaptadores operativos demostrados.
- [ ] **G06-04** — Inventariar todas las rutas por proveedor y operaciones soportadas. **Cierre:** Capacidades reales vs aspiracionales.
- [ ] **G06-05** — Definir contrato único de storage adapter y errores. **Cierre:** No simular proveedor 'connected'.
- [ ] **G06-06** — Inspeccionar que ningún supuesto R2 se mezcle con Drive oficial. **Cierre:** Autorización explícita requerida.
- [ ] **G06-07** — Comparar uso OAuth Drive y manejo de archivos entre variantes. **Cierre:** No accesos innecesarios.
- [ ] **G06-08** — Auditar subidas multiparte, reintentos y reconciliación. **Cierre:** Sin duplicaciones/corrupción.
- [ ] **G06-09** — Auditar papelera/borrado/movimiento y reversibilidad. **Cierre:** Pruebas sin datos reales.
- [ ] **G06-10** — Definir futura integración R2 con namespace separado y rollback. **Cierre:** Diseño aprobado, no activación.
- [ ] **G06-11** — Verificar continuidad Google Drive si proveedor futuro falla. **Cierre:** Fallback sin cambiar catálogo.
- [ ] **G06-12** — Documentar invariantes de metadata/versiones entre proveedores. **Cierre:** Un solo identificador lógico.

## G07 · Caché privada, offline, invalidez y recuperación

- [x] **G07-01** — Inventariar cachés SW, IDB, Cache Storage y Media3. **Cierre:** Código activo y nombres auditados.
- [x] **G07-02** — Confirmar reutilización de hn-cloud-private-photos-v1. **Cierre:** offline.ts/local-first-cache.ts/sw.js.
- [ ] **G07-03** — Distinguir RAM, HTTP cache, WebView, SW, IDB, blobs, Media3. **Cierre:** Jerarquía y capacidad de cada capa.
- [ ] **G07-04** — Verificar que caché de fotos no crea archivos en galería pública. **Cierre:** Comprobación Android real.
- [ ] **G07-05** — Verificar seguridad de cache offline ante logout y sesión 401/403. **Cierre:** No servir contenido entre identidades.
- [ ] **G07-06** — Validar esquema IDB y migración de versiones. **Cierre:** No invalidar catálogos por actualización.
- [ ] **G07-07** — Probar catálogos 200/304 con ETag y cache local atómica. **Cierre:** Consistencia tras reinicio y desconexión.
- [ ] **G07-08** — Probar invalidaciones de thumbnail/previews tras edición/borrado. **Cierre:** No imágenes obsoletas.
- [ ] **G07-09** — Verificar red primero y fallback offline en SW. **Cierre:** Errores 401/403/404 no se suplantan.
- [ ] **G07-10** — Auditar consulta cache.keys/cache.match por tamaño de librería. **Cierre:** Costo por apertura cuantificado.
- [ ] **G07-11** — Evaluar cuotas de fotos por dispositivo y política de podado. **Cierre:** Sin crecimiento descontrolado.
- [ ] **G07-12** — Comprobar invariantes tamaños máximos 15 MiB en derivados. **Cierre:** No cachear originales enormes.
- [ ] **G07-13** — Verificar SimpleCache Media3 512 MiB y liberación de instancia. **Cierre:** No locks ni cache corrupta.
- [ ] **G07-14** — Validar recuperación de cache corrupta y error parcial. **Cierre:** No loops ni repetir descarga.
- [ ] **G07-15** — Verificar coexistencia de múltiples instalaciones web/nativa. **Cierre:** Caches por origen/paquete sin cruces peligrosos.
- [ ] **G07-16** — Pruebas logout/upgrade/almacenamiento agotado/offline. **Cierre:** Sin pérdida de información principal.
- [ ] **G07-17** — Solo consolidar caches tras benchmark de retención. **Cierre:** No borrar caches reales del usuario.

## G08 · Rendimiento, fotos, visor, miniaturas y video

- [x] **G08-01** — Registrar regresión NATIVO LAB vs oficial en Vivo. **Cierre:** Oficial ~1 s; piloto ~13–15 s inicial y ~30–40 s total, relato usuario.
- [ ] **G08-02** — Instrumentar arranque: sesión, bootstrap, portada y primer píxel. **Cierre:** Timeline frío/caliente con logs.
- [ ] **G08-03** — Medir TTFB, descarga y decode por imagen en PWA. **Cierre:** Resultados por percentiles.
- [ ] **G08-04** — Comprobar interceptor Kotlin readTimeout 12 s y fallback. **Cierre:** Pruebas A/B sin cambios prod.
- [ ] **G08-05** — Comprobar fast-path del piloto sin bloquear SW. **Cierre:** Mejora medida en teléfono.
- [ ] **G08-06** — Evaluar preload vecinos y política de memoria 48 MiB piloto. **Cierre:** No empeorar scrolling.
- [ ] **G08-07** — Medir pinch/zoom/swipe/gestos y FPS reales. **Cierre:** jank/percepción documentados.
- [ ] **G08-08** — Comprobar imagen original full resolution solo bajo demanda. **Cierre:** No bloquear primera pintura.
- [ ] **G08-09** — Comparar primera carga y carga caliente de mismo álbum. **Cierre:** Red y dispositivo constantes.
- [ ] **G08-10** — Medir apertura de video hasta primer fotograma Media3. **Cierre:** Diferenciar póster de reproducción.
- [ ] **G08-11** — Medir seeks, buffer, reintentos y consumo de red. **Cierre:** Sin loops de solicitudes.
- [ ] **G08-12** — Probar HEVC/HDR 10-bit y H264 compatibles en Vivo. **Cierre:** Errores reales vs capacidades de códec.
- [ ] **G08-13** — Probar fallback software/decoder y liberación de Surface. **Cierre:** Sin congelamiento ni crash.
- [ ] **G08-14** — Comprobar streams Range, cookies, caché y duración HTTP. **Cierre:** Sin errores 206/416.
- [ ] **G08-15** — Comparar Android oficial, piloto y PWA mismo dispositivo. **Cierre:** Métricas equivalentes.
- [ ] **G08-16** — Medir memoria/CPU/batería/almacenamiento 10–30 min. **Cierre:** Sin degradación progresiva.
- [ ] **G08-17** — Probar Samsung además del Vivo con distintas redes. **Cierre:** Sin resultados exclusivos de un dispositivo.
- [ ] **G08-18** — No cerrar hasta aceptar umbrales acordados de carga. **Cierre:** Evidencia física reproducible.

## G09 · Subida, sincronización y segundo plano

- [x] **G09-01** — Inventariar colas WorkManager/UploadStore/UploadWorker. **Cierre:** MainActivity y código de Android en main.
- [ ] **G09-02** — Probar archivos grandes y carga multisegmento en red estable. **Cierre:** Reintentos seguros.
- [ ] **G09-03** — Probar interrupción, pantalla apagada y cambio Wi-Fi/datos. **Cierre:** Subida recuperable.
- [ ] **G09-04** — Verificar que URI persistentes de SAF sobreviven reinicio. **Cierre:** No referencia inválida.
- [ ] **G09-05** — Verificar cancelación y no duplicación de cola única. **Cierre:** WorkManager no lanza duplicados.
- [ ] **G09-06** — Validar confirmación servidor de fin de carga vs UI. **Cierre:** No mostrar subida antes de persistir.
- [ ] **G09-07** — Verificar sincronización Drive automática vs manual. **Cierre:** Enfriamiento de 4 h y criterios de inactividad.
- [ ] **G09-08** — Verificar coordinación con AI index, uploads y offline sync. **Cierre:** No competir por ancho de banda.
- [ ] **G09-09** — Probar sincronización con dos dispositivos simultáneos. **Cierre:** No invalidar catálogo más nuevo.
- [ ] **G09-10** — Simular fallos parciales de Drive/DO y reconciliación. **Cierre:** Idempotencia comprobada.
- [ ] **G09-11** — Auditar actividad al volver online/foreground. **Cierre:** No ráfagas SQL recurrentes.
- [ ] **G09-12** — Probar borrado/movimiento mientras sync está activo. **Cierre:** No reintroducir elementos eliminados.
- [ ] **G09-13** — Medir red, cuota y CPU por ciclo de sync. **Cierre:** Presupuesto operativo estable.
- [ ] **G09-14** — Integrar PR #36 solo si supera matriz sin pérdida. **Cierre:** No quitar colas actuales antes.

## G10 · IA visual, búsqueda, automatización y consumo

- [x] **G10-01** — Identificar índice semántico IndexedDB y worker propio. **Cierre:** semantic-search.worker.ts verificado.
- [x] **G10-02** — Confirmar inicio del modelo tras acción explícita. **Cierre:** Código SemanticSearch indica indexación manual.
- [ ] **G10-03** — Auditar descargas WASM/modelos y errores wasm dinámicos. **Cierre:** Sin bloqueo de la galería.
- [ ] **G10-04** — Verificar caché y huellas de IA por versión de archivo. **Cierre:** No rehacer índice sin necesidad.
- [ ] **G10-05** — Medir CPU, RAM, datos y tiempo de indexación por lote. **Cierre:** Límites de trabajo establecidos.
- [ ] **G10-06** — Comprobar suspensión de IA al cerrar visor o perder Wi-Fi. **Cierre:** No consumo nocturno oculto.
- [ ] **G10-07** — Comprobar aislamiento de índices entre sesiones/dispositivos. **Cierre:** Borrado seguro por logout.
- [ ] **G10-08** — Revisar funciones de detección de duplicados y calidad. **Cierre:** Sin indexación redundante.
- [ ] **G10-09** — Determinar si hay motores de IA duplicados o complementarios. **Cierre:** Contrato por motor documentado.
- [ ] **G10-10** — Auditar cuota Cloudflare producida por diagnóstico/IA. **Cierre:** No consultas costosas por thumbnails.
- [ ] **G10-11** — Probar errores al no disponer de backend WASM. **Cierre:** Fallback funcional.
- [ ] **G10-12** — Eliminar prototipos AI solo con sustituto probado. **Cierre:** Sin afectar herramientas ya usadas.

## G11 · Seguridad, privacidad, auditoría y monitoreo

- [x] **G11-01** — Confirmar acceso privado del repositorio y origen Cloudflare. **Cierre:** API GitHub/Workers verificados.
- [ ] **G11-02** — Evaluar exposición de debug.keystore.b64 y política de custodia. **Cierre:** Inventario de certificados sin revelar clave.
- [ ] **G11-03** — Revisar procedencia de acciones y dependencias con supply-chain. **Cierre:** Checks reproducibles.
- [ ] **G11-04** — Examinar permisos de GitHub para publicación de releases. **Cierre:** Minimizar token write.
- [ ] **G11-05** — Verificar que secrets no aparecen en logs/código/artefactos. **Cierre:** Escaneo de secretos y false positives.
- [ ] **G11-06** — Revisar WebView JS interfaces y accesibilidad por origin. **Cierre:** No aceptar contenido de orígenes no confiables.
- [ ] **G11-07** — Revisar CSRF, cookies, CORS, CSP, headers y HTTPS. **Cierre:** Pruebas automatizadas.
- [ ] **G11-08** — Verificar autorización objeto por objeto en media/folders/admin. **Cierre:** Sin IDOR.
- [ ] **G11-09** — Auditar revocación de sesiones y dispositivos. **Cierre:** No solo vencimiento del cliente.
- [ ] **G11-10** — Verificar comportamiento de cierre de sesión offline. **Cierre:** Cache privada inaccesible tras logout.
- [ ] **G11-11** — Auditar API de delete, trash, move, permisos y límites. **Cierre:** No operación sin login y validación.
- [ ] **G11-12** — Verificar logs y diagnósticos sin identificadores sensibles. **Cierre:** Política de redacción.
- [ ] **G11-13** — Auditar alertas de cuotas/errores/tiempo fuera. **Cierre:** Umbrales y responsables definidos.
- [ ] **G11-14** — Realizar prueba de restauración segura de cuentas y config. **Cierre:** Sin extraer tokens ni datos reales.
- [ ] **G11-15** — Aprobar seguridad antes de fusionar cambios de backend. **Cierre:** Gate obligatorio.

## G12 · Separación definitiva entre proyectos independientes

- [x] **G12-01** — Confirmar Worker V2-dev separado del Worker oficial. **Cierre:** Cloudflare cuenta productiva, settings separados.
- [x] **G12-02** — Retirar espacio reservado de la antigua integración externa. **Cierre:** Sin panel, CSS, API, lector de backend ni pruebas afirmativas; Worker 559.
- [ ] **G12-03** — Verificar que HAVANA NICE V2 no depende de main de HAVANA CLOUD sin contrato. **Cierre:** Endpoints/credenciales documentados.
- [ ] **G12-04** — Verificar que Worker V2 no escribe DO de CLOUD oficial. **Cierre:** Bindings separados comprobados.
- [x] **G12-05** — Eliminar ruta antigua para fotos/chat y no mezclar aplicaciones. **Cierre:** Sin contrato ni rutas compartidas.
- [ ] **G12-06** — Revisar trazabilidad de despliegues API vs Wrangler y triggers. **Cierre:** Versiones verificables.
- [ ] **G12-07** — Decidir destino de rama puente idéntica a main. **Cierre:** Sin perder documentación ni referencias.
- [ ] **G12-08** — Asegurar límites de acceso de admin/chat vs Drive oficial. **Cierre:** Contrato y autorización.
- [ ] **G12-09** — Separar documentación y releases V2 de la nube original. **Cierre:** Sin unificación artificial.
- [x] **G12-10** — Confirmar separación definitiva sin integración. **Cierre:** La nube oficial no depende de otras apps.

## G13 · Control de limpieza: prueba antes de retirada

- [ ] **G13-01** — Crear inventario de usos import/export/rutas por archivo. **Cierre:** Graficar consumidores directos y transitivos.
- [ ] **G13-02** — Etiquetar cada archivo como activo/candidato/incierto/histórico. **Cierre:** Riesgo y dependencia.
- [ ] **G13-03** — Aislar exceptions específicas por video y aclarar propósito. **Cierre:** Decisión para video-web-probe.ts.
- [ ] **G13-04** — Validar recuperación de video vía query especial. **Cierre:** Decisión para native-video-cache-recovery.ts.
- [ ] **G13-05** — Examinar CSS duplicado con contexto real. **Cierre:** Sólo retirar reglas efectivamente inalcanzables.
- [ ] **G13-06** — Verificar todos los docs antiguos y referencias vigentes. **Cierre:** No descartar conocimiento técnico válido.
- [ ] **G13-07** — Detectar rutas muertas de frontend/worker mediante tests. **Cierre:** Cobertura funcional y control de versiones.
- [ ] **G13-08** — Inventariar código AI experimental ya no ejecutado. **Cierre:** No borrar sin analizar imports dinámicos.
- [ ] **G13-09** — Verificar proveedores declarativos sin implementación. **Cierre:** Mostrar 'futuro' con claridad.
- [ ] **G13-10** — Clasificar workflows que apuntan a ramas ya integradas. **Cierre:** Reemplazo centralizado y cobertura.
- [ ] **G13-11** — Simular retiro en rama de ensayo con reversión. **Cierre:** Resultado se compara con línea base.
- [ ] **G13-12** — Autorizar exclusivamente retiro sin regresión. **Cierre:** Alcance exacto por PR y checkbox.
- [ ] **G13-13** — Ejecutar cambios uno por uno y cerrar evidencias. **Cierre:** No lote masivo de borrado.
- [ ] **G13-14** — Reevaluar residuos tras cambios y contar deuda remanente. **Cierre:** Sin dejar archivos zombie.

## G14 · Puertas finales, publicación y seguimiento permanente

- [ ] **G14-01** — Definir umbrales objetivos de p50/p95, FPS, memoria, consumo. **Cierre:** Valores reales y metas aprobadas.
- [ ] **G14-02** — Implementar matriz de regresión web, Android, red y sesión. **Cierre:** CI y pruebas físicas sin duplicación.
- [ ] **G14-03** — Aprobar gate documental y revisión de PR. **Cierre:** Checklist verificable.
- [ ] **G14-04** — Validar paquete, firma y versionCode de cada APK. **Cierre:** Instalación in-place sin borrar datos.
- [ ] **G14-05** — Validar rollback de APK/lado servidor con datos intactos. **Cierre:** Ensayo no destructivo.
- [ ] **G14-06** — Desplegar solo tras autorización específica de producción. **Cierre:** No confundir green CI con permiso.
- [ ] **G14-07** — Vigilar despliegue con métricas y logs seguros. **Cierre:** Observabilidad por versión.
- [ ] **G14-08** — Verificar cero regresión de PWA visual y galería. **Cierre:** Comparación tras publicación.
- [ ] **G14-09** — Comprobar mantenimiento de cachés entre actualizaciones. **Cierre:** Sin vaciar datos sin consentimiento.
- [ ] **G14-10** — Consolidar PR y archivo de ramas al cerrar hito. **Cierre:** No dejar nuevos experimentos huérfanos.
- [ ] **G14-11** — Recontar ramas, PR, workflows, archivos obsoletos. **Cierre:** Reporte antes/después.
- [ ] **G14-12** — Certificar arquitectura y documentación coherentes. **Cierre:** Ningún desajuste README/realidad.
- [ ] **G14-13** — Mantener auditoría periódica de dependencias/versiones. **Cierre:** Proceso definido y evidencias.
- [ ] **G14-14** — Cerrar plan solo si todos los gates están probados. **Cierre:** Acta de aceptación final, sin pendientes críticos.

---

## Criterio de aceptación del programa completo

1. Un único backend productivo identificado, clientes PWA/Android alineados y laboratorios separados.
2. **Objetivo final: un único `main` permanente.** Cada rama secundaria termina integrada selectivamente o descartada; se elimina su referencia tras verificar que no sostiene un PR, workflow, firma, release o respaldo aún necesario. Los tags de recuperación son excepciones técnicas documentadas, no ramas alternativas. NATIVO LAB se resuelve al final.
3. Una sola estrategia de caché documentada, con capas justificadas; ninguna galería pública local obligatoria.
4. CI reproducible, gates de seguridad, rollback y publicación independiente del resultado de un test.
5. Identidades de firma y versiones Android compatibles sin desinstalaciones forzosas.
6. Sin degradación visual, de catálogo, descarga, subida, video ni rendimiento respecto de la base oficial.
7. Inventario verificable de residuos efectivamente retirados y deuda técnica restante.
8. El usuario aprueba el cierre final; nunca se infiere por cantidad de commits.

**Prohibido:** borrar datos de Drive/Cloudflare, reiniciar sesiones o limpiar caches del usuario para “mejorar métricas”.