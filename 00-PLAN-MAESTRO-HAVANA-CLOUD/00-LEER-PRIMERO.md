## PRIORIDAD OPERATIVA · 10 diciembre 2026 (México) — Plan Maestro 92

[**PERFECCIÓN NATIVA 10/10 · A–H (48 criterios)**](92-PLAN-MAESTRO-NATIVO-PERFECCION-10.md). El propietario establece la versión 1.1.39, Worker 1372 y Drime 57 como base cerrada de la etapa anterior. Nuevo plan activo: **0/48** criterios nuevos certificados; siguiente A1–A2. Drime será proveedor principal para nuevas fotos/videos elegibles, Google se conserva; publicación única al final tras pruebas físicas. Los planes anteriores son antecedentes, no reabrir por rutina. Este corte es documental, sin cambios de runtime ni datos.

## PRIORIDAD OPERATIVA · 6 diciembre 2026 — Plan Maestro 71

[**DRIME — paridad con Google Drive (40 puntos)**](71-PLAN-MAESTRO-PARIDAD-DRIME-GOOGLE-DRIVE-40.md). Base productiva verificada Worker 1115 y Drime 35; comenzar por A (referencia y métricas) y B (visor sin negro), 0/40 certificados. Google Drive es patrón funcional; conservar contratos 69–70 y protocolo de publicación controlada. Este registro es documental; no promueve código. Para retomar, abrir el PUNTO DE REANUDACIÓN del plan 71 antes de modificar cualquier módulo de visualización Drime. Los cortes históricos debajo no describen el estado de producción del 6 de diciembre.

<!-- CORTE DE CONCILIACION 2026-11-05 -->
> **CORTE ACTUAL VERIFICADO · 5 de noviembre de 2026 · NO MODIFICA LA APLICACIÓN.** Esta nota prevalece sobre los estados históricos que figuran debajo. El código productivo continúa en **Cloudflare Worker 638**, rollback **623**; los cambios de esta conciliación son exclusivamente documentación de GitHub.

## Cuadro de mando definitivo: planes maestros y decisiones abiertas

| Plan / registro | Estado exacto | Decisión |
| --- | --- | --- |
| [App.tsx 80 pasos](42-PLAN-MAESTRO-APP-TSX-80.md) | **80/80** ejecutado y publicado | **CERRADO**. No reabrir ni refactorizar por rutina. |
| [CSS / diseño 60](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md) | **50/60** | 10 verificaciones, incluyendo selectores compartidos, comparación visual y QA física. |
| [React 60](27-PLAN-MAESTRO-REACT-ARQUITECTURA-60.md) | **50/60** | 10 controles de QA y cierre físico sobre arquitectura ya reorganizada. |
| [Auditoría 30](40-TABLERO-AUDITORIA-GENERAL.md) | **24/30** | 6 acciones pendientes (#15, #20, #25, #28, #29, #30). **Este es el contador operativo de aceptación general.** |
| [G00–G14, tablero original](01-TABLERO-MAESTRO.md) | **31 marcadas / 203 sin marcar en el archivo histórico** | **ARCHIVO, NO tablero activo.** No equivalen a 203 defectos ni pueden tacharse sin evidencia; ver conciliación en ese documento. |
| [Ramas / PR / workflows](02-RAMAS-PRS-Y-WORKFLOWS.md) | **7 ramas (1 main + 6), 3 PR draft, 2 workflows** | Registro administrativo separado; mantener experimentos nativos aislados y resolverlos explícitamente. |

**Los pendientes de CSS, React y auditoría general se superponen**: no sumar 10+10+6 como 26 defectos distintos. Permanencia Offline 24/48/72 h, QA real Samsung/iPhone/escritorio, Android 1.1.13 frente al código 1.1.15, mediciones reales, revisión CSS de selectores y sello final siguen abiertos. Las pruebas sintéticas no sustituyen pruebas físicas.

**Gobernanza pendiente confirmada:** `main` tiene `protected=false`; los permisos de la integración actual no incluyen una operación para imponer protección/ruleset. `.github/workflows/android-apk.yml` conserva compilación automática para cambios `android/**`, pero **la publicación de `android-latest` está limitada a `workflow_dispatch` manual**; compuerta con prueba en CI. Esta mejora NO modifica el código Android ni su firma. No introducir cambios Android sin controlar ese disparador y su firma; no instalar ni sustituir la APK 1.1.13. Ninguna de las seis ramas secundarias puede fusionarse o borrarse por simple criterio de antigüedad.

**Estado de `main` al conciliar:** `5697a3834c4e819d2117bfb71297ec9da6e6e64b`. Esta actualización no crea nuevos planes paralelos ni altera los contadores técnicos.

---

# Estado vigente para comenzar desde otro chat — 05-Nov-2026

**Repo:** `Abnernoa97/havana-nice-cloud`; único tronco `main`. **Producción:** Worker **638**, al **100 %** desde 2026-11-05 07:58:24 UTC; respaldo inmediato **623**. Fuente `e51d06bfd0f3591d4c31f70011aa46ff46c75256`, [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) **2/2 SUCCESS (197/197 PWA + 131/131 extendidas)**, Cloudflare build SUCCESS. **QA física Samsung/iPhone y retención Offline 24/48/72 h NO verificadas.**

**Decisión definitiva:** retirado el antiguo enlace reservado para otra aplicación. Sin panel, ruta, módulo backend ni hoja CSS. No reconstruirlo ni ofrecerlo como pendiente. La nube personal, Google Drive, Durable Object de cuentas, Offline y Android 1.1.13 permanecen independientes e intactos.

**Tablero ÚNICO de la auditoría general (avance visual y checklist):** [40 · 30 acciones de depuración](40-TABLERO-AUDITORIA-GENERAL.md). **24/30 acciones verificadas; 6 abiertas al 2026-11-05. Publicación extraordinaria 24/30: Worker 607 (100 %) con rollback Worker 568; el corte de aceptación 30/30 sigue abierto por QA física y métricas reales.** Cada cierre se actualiza ahí con evidencia. Este porcentaje es del checklist, no la calidad total de la aplicación.

**Evidencia vigente de QA (sin certificación física):** publicación Worker **638** con [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) 2/2 SUCCESS (197/197 PWA + 131/131 extendidas); mantenimiento de harness Chromium [CI 41993888045](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41993888045) 2/2 SUCCESS (199/199 + 131/131), Chromium 5/5 y galería sintética 390/1280 px; **no prueba fotos reales ni teléfonos**. Anexo actualizado [41 · aceptación física](41-PROTOCOLO-ACEPTACION-FISICA.md) para #15/#20/#25/#28/#29/#30. Worker **623** disponible como rollback; Android 1.1.13 intacto.

**Plan estructural exclusivo `src/app/App.tsx` [80/80 FINALIZADO Y PUBLICADO](42-PLAN-MAESTRO-APP-TSX-80.md)**: A–H publicados, Worker **638** al 100 %, rollback **623**, `App.tsx` **6,098 → 4,299 líneas** (−1,799), [CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292) 2/2 SUCCESS 197/197 + 131/131 y cero candidatos no usados. Auditoría general **24/30**, plan React histórico **50/60** y QA física Offline 24/48/72 h son independientes y siguen pendientes. No abrir nuevo plan para lo ya resuelto.

**Plan activo de arquitectura:** [27](27-PLAN-MAESTRO-REACT-ARQUITECTURA-60.md). Los registros posteriores al separador son historia, no instrucciones de reactivación.

## Auditoría general · Tanda 01 — 04-Nov-2026 · SOLO DIAGNÓSTICO

**Commit de auditoría:** [cdcf9a7](https://github.com/Abnernoa97/havana-nice-cloud/commit/cdcf9a714425d2c42e016ec3b14af1480991b144).
**CI verificada:** [41921190545](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41921190545), **2/2 success** y **NO DEPLOY**.
Se amplió el auditor existente `scripts/react-import-audit.mjs`, sin crear otro motor: revisa accesibilidad estática desde `src/app/main.tsx` más los consumidores de `worker/index.ts`.

- **74 fuentes TS/TSX:** 73 alcanzables estáticamente; el archivo restante `src/vite-env.d.ts` es una declaración de tipos y está excluido justificadamente. **0 candidatos de módulo huérfano**, **171 referencias locales**, **0 imports cruzados**, **0 ciclos** y **0 errores del auditor**.
- **116 archivos rastreados dentro de `src/`**, 114 TS/TSX/CSS, 28 directorios; **0 archivos vacíos** y **0 copias idénticas por bytes**. Esto NO prueba ausencia de funciones, ramas o responsabilidades muertas dentro de archivos utilizados.
- **Sin eliminaciones:** no se modificaron React, Worker, Android, SW, cachés, Drive, sesiones ni datos persistidos.

**Inventario de cachés con propietarios diferentes (NO fusionar por nombre):**

| Capa | Identidad / almacenamiento | Dueño y función |
|---|---|---|
| Shell PWA | Cache Storage `hn-cloud-shell-v1` | `public/sw.js`: entrada HTML, assets y fallback offline |
| Biblioteca privada Offline | Cache Storage `hn-cloud-private-photos-v1` + IndexedDB `hn-cloud-private-offline-v1` | `src/features/offline/engine.ts`: escritor/recibos/catálogo; `cache.ts`, `thumbnails.ts` y `hooks/useLocalPhotoReadAccess.ts`: lectura autorizada; el SW solo recupera copias |
| Miniaturas en borde Cloudflare | `caches.default`, clave `/__hn_thumb_cache/...` | `worker/index.ts`: caché de miniaturas del servidor; distinto de las copias del teléfono |
| Búsqueda semántica IA | IndexedDB `hn_semantic_visual_search_v1` | `src/features/ai/SemanticSearch.tsx`: índice visual |
| Huellas visuales IA | localStorage `hn_ai_visual_fingerprints_v1` | `src/features/ai/fingerprint-cache.ts`: resultados de análisis; no bytes de fotos |
| Sincronización Google Drive | Caché RAM por ejecución | `worker/drive-run-cache.ts`: mapa temporal de catálogo, no almacenamiento durable |
| Video nativo Android | `hn_video_cache` con Media3 `SimpleCache` | `NativeVideoActivity.kt`: rangos de video del dispositivo; requiere auditoría Android independiente |

**Candidatos con uso comprobado, por tanto NO eliminar automáticamente:** `src/features/media/video-web-probe.ts` todavía tiene consumidores en `App.tsx`; `worker/index.ts` tiene bloques similares de recuperación de miniaturas que requieren pruebas antes de consolidar. `App.tsx` y `worker/index.ts` siguen concentrando responsabilidades. **Siguiente paso:** estudiar duplicación semántica interna y temporizadores/efectos repetidos, más QA física 24/48/72 h.


---

# 00 · PLAN MAESTRO ÚNICO — HAVANA CLOUD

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


**OFFLINE/CACHÉ · PRIMERA CORRECCIÓN REAL · 2026-11-03T19:08Z:** Worker **437 publicado al 100 %** (deployment `9de90c21-a8e1-4931-a4b5-66177ef0974f`) sobre [commit `25e1f4e`](https://github.com/Abnernoa97/havana-nice-cloud/commit/25e1f4e9593b76cafbc0f2aa2261a58d9d06574f). Se eliminó del refresco online `/api/bootstrap` una limpieza prematura de copias preparadas: `pruneOfflineFiles` se ejecuta ahora **solo tras sincronización de fotos completa**. **CI 41700082471 2/2 jobs, 53/53 pruebas**; backend/Worker y Android sin cambios. **436 aprobada por el propietario se conserva para rollback; 437 requiere QA físico.** [Acta offline/caché](12-OFFLINE-CACHE-AUDITORIA-20261103.md).

**DECISIÓN OPERATIVA FINAL CSS · 2026-11-03T18:39Z:** el propietario confirmó nuevamente **«todo bien»** y autorizó **cerrar la etapa de limpieza estructural de CSS/diseño**, posponiendo expresamente los ajustes de botón atrás, carga inicial de todas las fotos, primera apertura y rapidez para una **fase final de perfeccionamiento**. Desde ahora **`main` es la única rama activa de desarrollo**, sin apilar parches: refactor de la lógica canónica, eliminación de mecanismos obsoletos tras auditoría y CI/QA antes de publicar. **GitHub conserva físicamente 7 ramas (main + 6), ninguna de las seis adicionales fue borrada**: auditar antes de eliminar, en especial trabajo Android. Base estable **Worker 434**. Siguiente etapa técnica **offline y caché**, luego React/PWA, backend y finalmente afinado funcional. **Este cierre no equivale a certificación multidispositivo al 100 %.** [Decisión integral](11-CIERRE-CSS-BASE-MAIN-Y-MEJORAS-POSTERGADAS-20261103.md).

**CORTE CSS GRAN PAQUETE · 2026-11-03:** **Worker 434 en producción al 100 %**, deployment `2b4dfdb3-6d50-4f5e-8a3b-bbd1cb1d468a`; anterior **432 con «Todo bien»** del propietario. Se reorganizaron cinco bloques CSS grandes sin modificar ninguna declaración ni cascada, **15 módulos adicionales**, todos los **40 CSS con consumidor comprobado**, CI 48/48 regresiones y 2/2 jobs green, Cloudflare Build success. **Pendiente QA físico de 434**: no declarar todavía el 100 % de diseño y no iniciar offline/caché. [Acta, pruebas, inventario y criterios](10-AUDITORIA-CSS-PAQUETE-GRANDE-20261103.md).

**PRODUCCIÓN ACTUAL (verificada 2026-11-03 10:08 UTC):** Cloudflare Worker **431** publicado al **100 %** (deployment `573155bd-ad88-4152-8d5f-8266d05d6833`), versión anterior **427** recuperable. Se mantiene el mecanismo seguro `npx wrangler versions upload` en Builds y promoción manual por versión. Nuevo criterio operativo autorizado por el propietario: **lotes CSS pequeños + CI aprobada + publicación explícita + QA físico antes de seguir**; no acumular más cambios sin poder comprobarlos en la aplicación. **La publicación 431 NO sustituye el QA físico pendiente**. Ver [fase CSS](09-CSS-DISENO-FASE-CIERRE-20261103.md).

## PRIORIDAD OPERATIVA VIGENTE · 2026-11-03 — FASES DE UN MÓDULO A LA VEZ

**Instrucción del propietario:** una vez protegido el despliegue automático, **cerrar CSS y diseño antes de tocar la lógica de offline/caché**. Después cerrar **offline y caché** y **solo al final** entrar en la refactorización estructural de **React/PWA (`src/main.tsx`) y backend (`worker/index.ts`)**, en ese orden. El NATIVO LAB permanece reservado; Android oficial 1.1.13 y los datos del usuario no se modifican.

- **Fase 1 — CSS/diseño (ACTIVA):** identificar, organizar y depurar los estilos de galería, perfil, papelera, visor, menús, páginas públicas y módulos relacionados. Preservar la cascada, la funcionalidad de gestos, accesibilidad y apariencia antes/después. No adelantar reorganización React/backend.
- **Fase 2 — Offline/caché (EN RESERVA):** después del cierre aceptado de CSS, inventariar SW/IndexedDB/Cache Storage/WebView/Media3, aislar problemas y corregir con comprobaciones de retención en Samsung y PWA, **sin borrar caché real**.
- **Fase 3 — React/PWA (ÚLTIMAS ETAPAS):** separar los estados y componentes monolíticos sin alterar contratos visuales ni el flujo aceptado.
- **Fase 4 — Backend (ÚLTIMAS ETAPAS):** modularizar Worker, autorización, Drive y catálogo solo con pruebas de contratos, datos y rollback.
- **NATIVO LAB:** continúa **sin merge, sin paquete y sin publicación** hasta autorización posterior expresa. Se permiten auditorías de seguridad, CI y controles de producción cuando sean imprescindibles para proteger todas las fases.

El indicador "100 % CSS" **no equivale** a haber movido archivos: requiere criterios de aceptación verificables de la [fase CSS/diseño](09-CSS-DISENO-FASE-CIERRE-20261103.md), incluidos QA visual físico y pruebas. Este orden reemplaza para el trabajo futuro los bloques históricos de fases A–F escritos más abajo, que se conservan como historial, no como instrucciones vigentes.

**PRUEBA REAL DEL NUEVO CONTROL · 2026-11-03 09:17 UTC:** Tras una limpieza mínima de 26 líneas CSS en `main` (commit `b542d7a`), GitHub Actions [41609635144](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41609635144) aprobó **2 de 2** jobs. Cloudflare Workers Builds `2e103eab-fe1f-4e2f-b718-b16b1b631e2b` terminó `success`, con el comando `npx wrangler versions upload`; creó la **versión 428** (`677adc14-f6c0-45fb-82ac-dbb181d0830f`) **sin desplegarla**. La versión **427** (`de1250b7-22c4-45c3-97b7-6ae9f971ac45`) siguió al **100 % del tráfico** según consulta de despliegues. **No se hizo promoción, rollback, publicación APK ni QA física**. G00-14 continúa pendiente por falta de ensayo de rollback; el flujo sin promoción automática quedó verificado.

**CONTROL DE PRODUCCIÓN ACTUALIZADO · 2026-11-03 09:08 UTC:** En Cloudflare Workers Builds se cambió únicamente el comando de publicación para `havana-nice-cloud`: **`npx wrangler deploy` → `npx wrangler versions upload`**. Los pushes a `main` siguen compilando, pero solo crean versiones **sin activarlas**; una futura publicación exige aprobación y promoción explícita. Relectura de Cloudflare confirmó el cambio y que el deployment activo continúa siendo el **Worker 427** (versión `de1250b7-22c4-45c3-97b7-6ae9f971ac45`, 100 %), sin nuevo despliegue. No se tocó Android 1.1.13, datos ni bindings. **Pendiente** ensayo controlado de un build posterior al cambio y QA de la PWA 427; no dar por cerrados los gates de rollback físico. [Acta de auditoría](08-AUDITORIA-RELEASES-Y-AUTODEPLOY-20261103.md).

**CORTE NUEVO VERIFICADO · 2026-11-03 — LEER ANTES DE TOCAR MAIN:** Auditoría actual: **7 ramas, 3 PR abiertos** (#39, #36 y #14), **13 Releases en borrador**. Los antiguos recuentos 44 ramas / 5 PR son históricos. **CRÍTICO: Cloudflare Builds SÍ publica automáticamente los cambios de código en `main`**. El Worker publicado llegó a **versión 427** (2026-11-03T08:50:57Z, commit `e0f375a`). La CI GitHub NO DEPLOY no evita esa publicación. **Detener cambios ejecutables en `main` hasta establecer control de despliegue y QA**. Inventario y pruebas: [08-AUDITORIA-RELEASES-Y-AUTODEPLOY-20261103.md](08-AUDITORIA-RELEASES-Y-AUTODEPLOY-20261103.md).

**DECISIÓN VIGENTE · 2026-11-02/03 — CINCO PR EN RESERVA.** La ficha de autoridad para los trabajos aplazados es **[07-CINCO-PRS-EN-RESERVA.md](07-CINCO-PRS-EN-RESERVA.md)**: #67 fluidez de carpetas, #35 audio Drive, #36 recuperación de subidas Android, #14 reconexión de video y #39 NATIVO LAB. **NO FUSIONAR, NO PUBLICAR, NO INSTALAR**. [PR #69](https://github.com/Abnernoa97/havana-nice-cloud/pull/69) de unificación **cerrado sin merge** por decisión del propietario; su rama y la rama histórica #34 **siguen físicamente presentes** porque el borrado fue bloqueado por controles de seguridad. Estado verificado: **5 PR abiertos (draft), 44 ramas todavía existentes, 8 workflows en main**; objetivo **42** pendiente de eliminar esas dos refs cuando esté autorizado. Seguir con auditorías/depuración conservadora de CSS/TSX/HTML realmente obsoleto en `main`, **sin tocar caché ni offline** ni alterar la 407 aceptada 5/5. Todas las cifras anteriores debajo son cortes históricos.


**ACTUALIZACIÓN POSTERIOR AL QA 407 · 2026-11-02/03 · PR #34 SUSTITUIDO POR #67:** la optimización de arrastre de carpetas con fotografías **NO se publicó**. Se adaptó en una rama aislada basada en `main` verificado para 407: [PR #67, DRAFT](https://github.com/Abnernoa97/havana-nice-cloud/pull/67), head `930e66049f30c763984c075f68b8c7356b8610c5`. Corrige el primer reordenamiento visual (no esperar 120 ms), prueba colocación exacta al soltar, conserva rutas de agrupación, elimina el blur móvil de la portada y evita montar nuevas miniaturas en el fantasma. Ejecutó CI no-deploy [run 41554834335](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41554834335) con **ambos jobs verdes y 12 tests principales correctos** después de corregir un guard de TypeScript. Se cerró administrativamente el [PR #34](https://github.com/Abnernoa97/havana-nice-cloud/pull/34) como sustituido, **sin merge y preservando rama/commits**. **Quedan CINCO PR abiertos/draft: #67, #39, #36, #35, #14**; **43 ramas** operativas (42 anteriores + la rama útil de revisión #67), sin contar la temporal de documentación. Los **8 workflows de `main` siguen iguales**. Cloudflare verificó que el Worker 407 continúa desplegado con versión `926b0b17-abcc-4233-9744-86602ef96520` al 100 %. **PENDIENTE QA FÍSICO #67: no equivale a la aprobación Samsung 407 de la app vigente, y no está autorizado desplegarlo ni fusionarlo**. Los párrafos posteriores que mencionan #34 abierto o 42 ramas son cortes históricos.


**ÚLTIMA EVIDENCIA DE DISPOSITIVO · 2026-11-02T23:57:13Z — HAVANA CLOUD 407 APROBADA 5/5 EN SAMSUNG.** El propietario confirmó textualmente: “HAVANA CLOUD 407 — prueba real en Samsung: las 5 pruebas OK. Sesión, vistas y búsqueda, fotos, videos y modo avión funcionan correctamente.” Esta aceptación cubre (1) apertura y sesión/álbumes, (2) vistas Lista/Grande/Mediana/Pequeña y búsqueda, (3) apertura de fotografías, zoom/detalles/regreso, (4) video a pantalla completa y controles, (5) fotografías **previamente** guardadas que continúan funcionando en modo avión **sin borrar caché ni repetir sincronización**. **QA 407: ACEPTADA POR EL USUARIO (5/5)**; 406 queda como aceptación histórica anterior. Esto es una prueba física reportada, no una prueba de todas las funciones, versiones Android, videos HEVC difíciles ni un rollback. Sin nueva APK, sin cambios de código y sin publicación adicional por registrar esta evidencia. **Próxima revisión: PR #34 en borrador, aún sin aprobar su optimización de arrastre**, aunque la base 407 ya está aceptada. El resto de los 5 PR draft siguen pendientes. Los bloques posteriores con “407 pendiente” son cortes anteriores, no el estado actual.


**ÚLTIMO CORTE VERIFICADO · 2026-11-02 · AUDITORÍA DE 8 PR:** **5 PR abiertos (todos draft)** después de archivar administrativamente #17, #27 y #28. #17 era un diagnóstico de un único video HEVC superado por la función **ya presente** en `main` (`src/video-web-probe.ts`, `src/main.tsx`, `tests/single-web-video-probe.test.mjs`); no se ha solucionado por ello una eventual incompatibilidad HEVC del dispositivo. #27 contenía protecciones Local First ya presentes en `main`: `src/offline.ts` idéntico byte a byte, ocho invalidaciones de catálogo y control de duplicados al volver al primer plano. El helper `src/catalog-request-coalescer.ts` del PR #27 no estaba importado en ninguna de las dos versiones. Su prueba `tests/local-first-minimal-release.test.mjs` funciona ya en el CI principal. #28 era una propuesta de staging **sin aislamiento demostrado de DO/OAuth** y no se desplegó. Todos los cierres se documentaron en los propios PR, con `merged=false`, **sin borrar ramas ni commits**.

**QUEDAN #39 NATIVO LAB (último), #36 subidas Android/WorkManager, #35 audio Drive, #34 arrastre visual entre álbumes con fotos y #14 reconexión/watchdog video nativo.** Las cuatro propuestas funcionales tienen diferencias **realmente ausentes** del `main` actual, y no se fusionarán hasta pruebas específicas y QA de teléfonos; NATIVO LAB #39 permanece aislado. **42 ramas operativas** antes de abrir este PR documental; **8 workflows** en `main`, Worker **407**, QA físico de 407 pendiente; Samsung 406 sigue siendo la última aceptación conocida. `main.protected=false` sigue siendo un riesgo. No hubo despliegues ni APK nuevos en esta etapa. El bloque siguiente refleja el corte histórico anterior de 8 PR.


**CORTE MÁS RECIENTE · 2026-11-02 · AUDITORÍA DE LOS 16 PR:** **16 → 8 PR abiertos**, todos los restantes en DRAFT. **Ocho PR cerrados administrativamente**, #19–26, sin merge, sin borrar ramas, commits ni código. El PR #27 (`experimental-local-first-integrated-validation`, head `2a52870133df42078bbb9100fc02e50049102680`) se mantiene como única revisión de integración de las etapas Local First #19–26. #26 compartía head exacto con #27; #19–24 son ancestros de #27; #25 conserva una sola diferencia adicional de workflow `fetch-depth: 0` (commit `70234de9f96b46ea42c05b466d490cb5f85f59bb`, **preservado en rama y documentado en #27**), pero sus cambios funcionales sí figuran en #27. Todos los PR cerrados tienen nota de trazabilidad y se pueden reabrir.

**PRs que siguen pendientes de decisión funcional:** [#39](https://github.com/Abnernoa97/havana-nice-cloud/pull/39) NATIVO LAB (último), [#36](https://github.com/Abnernoa97/havana-nice-cloud/pull/36) recuperación de subidas Android, [#35](https://github.com/Abnernoa97/havana-nice-cloud/pull/35) audio Drive, [#34](https://github.com/Abnernoa97/havana-nice-cloud/pull/34) arrastre de carpetas, [#28](https://github.com/Abnernoa97/havana-nice-cloud/pull/28) staging Local First aislado (depende de #27), [#27](https://github.com/Abnernoa97/havana-nice-cloud/pull/27) integración Local First, [#17](https://github.com/Abnernoa97/havana-nice-cloud/pull/17) diagnóstico visor HEVC y [#14](https://github.com/Abnernoa97/havana-nice-cloud/pull/14) reconexión de video Android. **Ninguna de estas ocho mejoras se declara integrada o validada físicamente**.

**Ramas al corte operativo:** 42 (1 `main`, 41 secundarias), aunque la rama temporal de esta documentación puede elevar el total mientras exista. **8 workflows en `main`**, Worker **407** sin cambios funcionales durante auditoría de PR, última prueba Samsung aprobada **406**. `main` sigue sin protección obligatoria (`protected=false`). Plan Maestro con 234 casillas intactas (28 aprobadas, 206 pendientes); no confundir cierre de PRs con finalización de hitos. El corte inmediatamente siguiente conserva historia previa y números antiguos.


**ÚLTIMA VERIFICACIÓN · 2026-11-02 · AUDITORÍA DE NUEVE RAMAS CON CAMBIOS PROPIOS:** **42 ramas al corte operativo (1 `main` y 41 secundarias)**, desde 43 antes de esta auditoría. La referencia `create-folder-oneui-20261007` fue eliminada después de demostrar que su diferencia completa respecto de `main` era únicamente `wrangler.jsonc` obsoleto (`compatibility_date` 2026-04-26 frente a 2026-10-05, sin cambios de React/One UI); sin PR/release/workflow dependiente. Simulación [#41543819408](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41543819408) verde; eliminación [#41543910513](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41543910513) `DELETE_CONFIRMED`; `main` no se movió (`a35733fc427861581be6f37eb09e358a64fd101e`). El presente documento se prepara en una **rama temporal adicional**; hay que retirarla después de integrar.

**Ocho ramas divergentes preservadas:** `ai-picker-indexing-performance` (búsqueda/Android); `android-duplicate-safe` (upload nativo y versión histórica APK 1.1.14, frente a 1.1.15 actual); `audit/plan-maestro-unico-20261029` (QA, CSS/React experimental); `cloudflare-modern-runtime-20261007` (dependencias fijadas, Node 22 y Wrangler antiguo); `drive-master-folder-20261007` (jerarquía Google Drive histórica); `experimental-web-compatible-video-01` (selector de copia H.264, sin transcodificación); `feature/hybrid-pwa-fluidity-01-20261020` (índices de navegación/cache); `semantic-visual-search-prototype` (CLIP/ONNX y búsqueda visual). Todas tienen commits exclusivos: **no se borran** sin revisar equivalencia semántica, compatibilidad, regresiones y QA apropiada. La matriz está en el documento 02.

**Restante:** 41 secundarias = 15 relacionadas con 16 PR draft, 6 con CI experimentales en main, 5 backups, 2 con releases, 4 hitos históricos, 1 rama aislada de mantenimiento y 8 divergentes sin enlace directo. **8 workflows** en `main`, Worker **407** sin modificaciones funcionales durante esta auditoría y última aceptación física Samsung **406 (5/5)**. `main.protected=false` sigue pendiente. NATIVO LAB PR #39 reservado para el final. No editar el producto oficial durante auditoría de refs.

**La sección siguiente, fechada con 43 ramas, es el corte inmediatamente anterior y se conserva por trazabilidad.**


**ESTADO MÁS RECIENTE VERIFICADO · 2026-11-02 · PODA DE 11 ANCESTROS:** **43 ramas en GitHub: 1 `main` + 42 secundarias**, frente a 54 antes de la poda. La rama temporal abierta para documentar este corte eleva transitoriamente el contador; retirarla tras fusionar el PR devuelve el total a 43. La eliminación fue exclusivamente de referencias cuyos commits son ancestros de `main` (11/11 `ahead_by=0`), sin dependencia de PR abiertos, releases ni workflows vigentes. Simulación [#41542283401](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41542283401) 11/11 verificada sin borrados; ejecución [#41542390583](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41542390583) 11 `DELETE_CONFIRMED`, sin cambio de `main` `39d3eeed509ecd402b260f0ae2696f1bb4313aad`.

**Clasificación de las 42 secundarias:** 15 ramas vinculadas a los 16 PR draft abiertos (una sirve a dos PR), 6 ramas usadas por workflows vigentes, 5 respaldos, 2 vinculadas a releases, 4 hitos antiguos, 1 mantenimiento de poda y 9 ramas divergentes sin vínculo directo que requieren revisión de cambios exclusivos. **Estas últimas NO se eliminan de manera automática.** Continúan **8 workflows**, la línea oficial Worker **407** sin cambios ejecutables y NATIVO LAB #39 aislado. QA Samsung de 407 todavía pendiente; 406 es la última versión aceptada físicamente. GitHub `main.protected=false`; continuar sin abrir repo ni comprar plan.

**El estado de 54 ramas del apartado siguiente es el corte histórico anterior, ya superado por este resultado.** Las 234 casillas del tablero permanecen según su criterio de aceptación; no se reclasifican como completas por retirar refs.


**ESTADO OPERATIVO VERIFICADO · 2026-11-02 · PR #60 Y PODA DE RAMAS:** tronco único de producción `main`, SHA de referencia previo a esta actualización del Plan `b78e2cde9b034be0a5b9dc13fdffa7f25c7742ba`. **54 ramas totales** tras eliminar físicamente seis referencias temporales exactas de PR #55–60 (eran 60 antes de la poda; se crea únicamente una rama temporal para actualizar estos documentos, que también deberá retirarse al fusionar). **16 PR abiertos, todos draft, conservados sin cambios. 8 workflows en `main`**: uno de CI central (2 jobs, 20 archivos de suites), uno de compilación y publicación Android oficial, y seis históricos que todavía requieren auditoría de cobertura. `main` no se movió durante la poda; ejecución [#41539812668](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41539812668) éxito con seis `DELETE_CONFIRMED`. Las ramas ancestrales y los respaldos aún requieren clasificación individual.

**Producción:** HAVANA CLOUD Worker **407**, versión `926b0b17-abcc-4233-9744-86602ef96520` y 100 % de tráfico desde el 2026-11-02T22:06:47Z. Build `878e0b85-9da2-47fe-a21c-aae0fba81dde` identificado en Cloudflare y vinculado al commit `8cb9a91e8b3e0840a5ef2442643eb68238ecc642`. **Última aceptación física Samsung: 406 (5/5). 407 sigue pendiente de QA físico**, aunque no se modificó runtime en los últimos PR.

**Protección Cloudflare aplicada y ensayada:** trigger `28f4eccd-9e0d-4f35-8589-fa1b27664950`, rama `main`, `path_includes=["*"]`, `path_excludes=["00-PLAN-MAESTRO-HAVANA-CLOUD/*",".github/*","*.md","tests/*"]`. PR [#59](https://github.com/Abnernoa97/havana-nice-cloud/pull/59) fue **test-only** (+1 comentario sin modificar aserciones) y CI [#41538814007](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41538814007) aprobada; tras fusionarlo, Cloudflare no generó nuevo build ni versión. Los PR solo de documentación tampoco activaron despliegue. Cambios de `src/`, `worker/` y otros componentes funcionales siguen incluidos en el build automático, sin afirmar ensayo positivo de despliegue real en este ciclo. GitHub informa `main.protected=false`; plan privado/gratuito impide ruleset mediante API 403. **No convertir en público ni contratar plan.**

**Avance del Plan Maestro:** el tablero contiene **234 hitos con 28 casillas marcadas y 206 sin marcar**, pero ese porcentaje corresponde a criterios de cierre todavía no conciliados con estas limpiezas de hoy. No declarar 28/234 como el porcentaje funcional real. Se mantiene **NATIVO LAB para el final**, separado de `main`. Las secciones históricas de abajo describen el corte original y se dejan como contexto, no como números actuales.

**Prioridad máxima · Documento rector · Estado: auditoría y depuración controlada en ejecución; el inventario original se mantiene por trazabilidad**

**Fecha de corte:** 2026-10-29 · **Repositorio:** `Abnernoa97/havana-nice-cloud` · **Main de referencia:** `9e22460751a4de7e3b85aca8096752e1372eb14d`.

> OBJETIVO INNEGOCIABLE — **UN SOLO TRONCO:** un único `main` permanente con TODO el código realmente necesario y probado de HAVANA CLOUD, un solo producto coherente (PWA y Android oficial como dos clientes del MISMO backend), sin ramas paralelas permanentes, parches sustituidos ni funciones inservibles. Las ramas de trabajo, cuando sean imprescindibles para pruebas seguras, son TEMPORALES, se integran o descartan y se ELIMINAN al concluir. NATIVO LAB se revisa al FINAL. No borrar datos/cachés del usuario ni funcionalidades antes de demostrar que son prescindibles.

## Resultado final exigido: tronco único, sin brazos huérfanos

1. **UNA rama permanente:** `main`. Las 67 ramas adicionales que existían en el corte inicial (y esta rama documental transitoria) deben tener resolución: integrar únicamente lo útil a `main` y **borrar la referencia** cuando se compruebe que ya no es necesaria. Excepción temporal: mantener NATIVO LAB aislada hasta la última ola; no es una segunda producción.
2. **UN producto:** HAVANA CLOUD con PWA y Android oficial como clientes del mismo backend/catálogo; no significa eliminar el cliente Android ni la PWA. Ambos deben compartir la misma lógica contractual, sin implementaciones rivales.
3. **CERO ramas históricas permanentes:** los 40 antecesores, 1 rama idéntica y 26 divergentes se resuelven individualmente. Si un cambio divergente ya fue reemplazado, se descarta; si falta una función útil, se integra selectivamente, no se fusiona el desorden entero.
4. **CERO código zombie:** excepciones temporales, CSS duplicado real, código inalcanzable, workflows y PR obsoletos se eliminan **después** de verificar que ninguna función activa depende de ellos. No mandar la basura a otro directorio.
5. **Una cadena de construcción/mantenimiento:** pruebas de toda la aplicación desde `main`, no 22 automatizaciones perpetuas para ramas abandonadas.
6. **Borrado real y medido:** cada retirada aprobada elimina la rama/código/workflow correspondiente, en lugar de marcarlo simplemente como 'archivado'; se registra qué se eliminó, qué se integró y cuántas referencias quedan.
7. **GitHub y Cloudflare son herramientas, no otros troncos.** Cloudflare despliega `main` en producción; la revisión del disparador solo impide romper la app durante la limpieza, no constituye un proyecto nuevo.

**Prioridad del objetivo de simplicidad por encima de burocracia:** la seguridad se resuelve con las comprobaciones mínimas necesarias para poder BORRAR e INTEGRAR de forma efectiva; no crear subplanes ni ramas persistentes. `main` solo se modifica mediante cambios probados para no activar la publicación automática por error.

## Abrir siempre en este orden

1. [01-TABLERO-MAESTRO.md](01-TABLERO-MAESTRO.md): **ÚNICO tablero** con IDs estables y casillas de avance. **Actual: 234 hitos / 28 verificaciones documentadas / 206 pendientes.**
2. [02-RAMAS-PRS-Y-WORKFLOWS.md](02-RAMAS-PRS-Y-WORKFLOWS.md): clasificación individual de ramas, PR y compilaciones.
3. [03-ARQUITECTURA-Y-DEUDA.md](03-ARQUITECTURA-Y-DEUDA.md): línea central, código, caché, red, seguridad, rendimiento y hallazgos comprobables.
4. [04-PROTOCOLO-DE-CAMBIOS.md](04-PROTOCOLO-DE-CAMBIOS.md): prueba, autorización, aislamiento, reversión y cierre.
5. [05-BITACORA-Y-DECISIONES.md](05-BITACORA-Y-DECISIONES.md): cada intervención y sus evidencias; decisiones que no se deben volver a discutir.
6. [06-DEPENDENCIAS-Y-METRICAS.md](06-DEPENDENCIAS-Y-METRICAS.md): mapas de dependencias, mediciones y matriz de pruebas físicas.

## Reglas de gobierno — obligatorias

- **Una sola fuente de verdad:** este tablero para HAVANA CLOUD. Los documentos previos son antecedentes, no una segunda cola de tareas.
- **Solo lectura hasta la compuerta G0.** Esta creación añade únicamente documentación en una rama aislada; NO altera `main`, Android, PWA, Worker, Cloudflare, Drive, dispositivos o cachés.
- **Nunca hacer una limpieza «a lo bruto».** Clasificar cada elemento: `ACTIVO`, `HISTÓRICO`, `CANDIDATO`, `INCIERTO`, `PROHIBIDO`.
- **Cada eliminación requiere evidencia:** usos/consumidores + dependencias transitivas + PR asociado + pruebas + punto de retorno + aprobación de alcance.
- **Sin trabajo destructivo en producción** mientras no se cumplan condiciones de copia/restauración y firma; no eliminar ramas con PR abierto, aunque sean drafts, sin resolver su destino.
- **Protección máxima de la app oficial:** jamás desinstalar, sustituir por APK experimental, borrar datos o caché, ni reconfigurar la sesión PWA por conveniencia.
- **Respetar identidad de aplicaciones:** Android oficial `com.havananice.cloud`; NATIVO LAB `com.havananice.cloud.nativepilot`. Firmas, versiones y almacenamiento de ambos no se mezclan.
- **Cloudflare productivo y HAVANA NICE V2 son servicios distintos:** no migrar media, datos, rutas ni secrets entre Workers por iniciativa de limpieza.
- **No confundir pruebas CI con pruebas en teléfono.** La reproducción de HEVC/HDR, FPS, memoria y carga fría necesitan dispositivo real.
- **No reescribir historia de Git ni eliminar releases, artefactos, claves o backups en masa.**
- **Cada cambio pequeño y reversible:** PR identificado, pruebas automáticas, prueba comparativa, criterio de reversión, evidencia y actualización del tablero.
- **No inflar avances:** `[x]` únicamente con evidencia verificable. `[ ]` significa pendiente, incluso si hay código parcial.

## Línea maestra pretendida

```text
                         GitHub/main (fuente de código)
                              |
                   PR + pruebas + control de publicación
                              |
               Cloudflare Worker productivo (API única)
                    |                       |
             Durable Object           Google Drive
           catálogo / cuentas        archivos originales
                    ^
                    | HTTPS autorizado
             +------+------+
             |             |
          PWA/web      Android oficial (WebView + funciones nativas)
             |             |
     IndexedDB/Cache      caché Android privada, Media3
     Storage/SW           WorkManager y subida nativa

NATIVO LAB: rama/paquete AISLADO, sujeto a puertas de integración.
aplicación externa independiente-dev: otro Worker y otra línea; NO es subrama
que pueda incrustarse sin contrato y autorización.
```

## Inventario inicial — auditoría 2026-10-29 (no metas)

| Métrica verificada | Estado inicial | Criterio de limpieza |
|---|---:|---|
| Ramas totales incl. `main` | **68** | Ninguna borrada sin comprobación |
| Ramas con commits exclusivos vs main | **26** | Resolver una por una: integrar / archivar / conservar |
| Ramas antecesoras ya contenidas en main | **40** | CANDIDATAS a archivar **después** de comprobar dependencias |
| Rama adicional idéntica a main | **1** | CANDIDATA a archivar después de verificar referencias |
| PR abiertos | **16** (todos draft en el corte) | Cada uno obtiene decisión explícita |
| Workflows rastreados en `main` | **24** | Mapear triggers; consolidar antes de retirar |
| Releases registrados | **17**, de ellos **15 drafts** | Inventariar identidad de APK/firmas antes de considerar limpieza |
| Archivos rastreados en `main` | **129** | No confundir archivos rastreados con caché local ni binarios de CI |
| Directorio `src/main.tsx` | **9.528 líneas** | Modularizar de manera equivalencia-funcional |
| Directorio `src/style.css` | **10.833 líneas** | Resolver solapamiento sin cambiar aspecto |
| Backend `worker/index.ts` | **3.282 líneas** | Separar módulos sin cambiar contratos HTTP |
| `NativeVideoActivity.kt` | **1.149 líneas** | Probar y extraer responsabilidades sin cambiar reproducción |

**Importante:** 41 **candidatas** NO significa 41 ramas «seguras de borrar ahora». **Confirmadas para borrar sin verificaciones adicionales: 0.** Los 26 HEAD divergentes no se deben fusionar automáticamente. Los 24 workflows no son 24 procesos ejecutándose al mismo tiempo.

## Cómo tacharemos

- Una casilla marcada es un **hito terminado**. A continuación registrar en la bitácora: `ID`, commit/PR o prueba, resultado, criterio aprobado, riesgo residual y fecha.
- Auditorías documentadas pueden llevar `[x]`; su reparación queda en una casilla separada y `[ ]`.
- Un elemento `CANDIDATO` nunca pasa directamente a `ELIMINADO`; atraviesa `dependencias → ensayo aislado → revisión → aprobación → cambio → verificación → cierre`.
- El porcentaje de avance, cuando se informe, se calcula de casillas completadas dividido entre las existentes **en el tablero**; no se inventa progreso por cantidad de commits.
- Aumentar el número de puntos si aparecen riesgos nuevos. No abrir otro plan paralelo.

## Orden real de ejecución — actualizado por instrucción 2026-10-29

**NATIVO LAB QUEDA PARA EL FINAL.** Esta prioridad prevalece sobre el orden numérico del tablero; ningún trabajo de integración, versión, APK o refactor del piloto se ejecutará durante las primeras fases.

| Ola | Prioridad | Se trabaja ahora | Fuera de alcance por ahora |
|---|---|---|---|
| **A — ahora** | Crítica | Despliegue `main → Cloudflare`, política de permisos, rollback, inventario de dependencias de ramas/workflows | NATIVO LAB, media de usuarios, purgas |
| **B** | Crítica | CI web/Worker central de solo validación; versiones reproducibles; controles que eviten despliegues involuntarios | Cambios visuales o de datos |
| **C** | Alta | Clasificar ramas y PR por dependencias, resolver las históricas sin valor activo, consolidar workflows con pruebas equivalentes | Borrado en bloque |
| **D** | Alta | Backend/auth/Google Drive/SQL, sincronización y cachés; después refactor CSS/React sin cambiar apariencia | Piloto Android |
| **E** | Alta | Android oficial y vídeo/subida existentes solo si lo exige la seguridad o regresiones, con actualización in-place | NATIVO LAB |
| **F — último** | Final | **NATIVO LAB**, su firma, visor Canvas/Media3, benchmark y eventual integración | Sin mezclar con oficial hasta validar |

**Registro histórico del bloqueo (2026-10-29; filtros ya modificados):** Cloudflare Workers Builds tenía `auto_build_enabled=true` para `main`; trigger GitHub `path_includes=["*"]`, `path_excludes=[]`, ejecuta `npm run build` y `npx wrangler deploy`. **Fusionar este plan a main dispararía build/deploy aunque solo contenga Markdown. Mantener PR #40 DRAFT y sin merge mientras no exista un control de despliegue verificado.**

**Protección adicional:** GitHub informa `main.protected=false`; la consulta de reglas de repositorio devolvió 403 por limitación de plan y la consulta de protección devolvió 403 por permisos de integración. No fingir que la protección ya está habilitada ni hacer público el repositorio. Buscar una alternativa compatible y ensayarla antes del primer cambio productivo.

**Evidencia:** Cloudflare Workers Build `00874af9-caa9-447d-a9fc-a46b505937cf` = push de `main` SHA `9e22460751a4de7e3b85aca8096752e1372eb14d`, resultado `success`, despliegue temporalmente coincidente `6dc2be77-9520-4c48-967b-a7ee307d7314`. No hay ID explícito de la versión desplegada dentro del detalle del build; se mantiene pendiente certificación criptográfica de la correspondencia exacta binario→commit.

## Fase original de inicio (corte 2026-10-29)

**G0: inventario, protección y línea base (histórico).** Solo se autoriza crear los documentos de este directorio y el PR draft correspondiente. Todos los demás cambios permanecen pendientes de verificación.

**Siguiente acción técnica de la ola A (sin integrar el plan):** Cloudflare ya confirmó que cualquier push a `main` activa build/deploy; 22 workflows dependen de ramas históricas. Se debe diseñar una compuerta anti-despliegue para cambios documentales y validación web/Worker central antes de fusionar PR #40 o archivar ramas. NATIVO LAB permanece aplazada a la última ola.


## Fase operativa actual — ejecución posterior a las limpiezas del 02/11

1. **Hecho y comprobado:** CI central reúne pruebas de PWA, Worker, offline, caché, Drive, cuotas, diagnósticos y recuperación sintética de video. PR #55–57 fusionados tras CI verde; 10 workflows actuales.
2. **Hecho y comprobado:** protección de paths de Cloudflare ahora excluye también `tests/*`. Se confirmó por lectura del trigger y que la actualización de filtro no publicó versión adicional.
3. **Comprobado parcialmente:** ensayo real exclusivo de `tests/*` mediante PR #59: GitHub CI pasó y Cloudflare no generó build; queda pendiente demostrar bajo el protocolo de publicación que un cambio funcional sí dispara el build esperado.
4. **Pendiente prioritario:** resolver protección real de `main` en repo privado/gratuito o un control alternativo verificable; no afirmar que está protegido.
5. **En progreso:** PR #60 consolidó 2 workflows adicionales y quedan seis experimentales + dos oficiales. Se eliminaron seis ramas temporales de PR #55–60 con dry-run y SHAs fijos; resolver los 16 PR draft y referencias restantes sin borrar respaldos ni NATIVO LAB.
6. **Pendiente al final:** auditoría profunda de código React/CSS/Worker y del piloto nativo bajo pruebas físicas de equivalencia funcional.

**Regla de documentación:** el bloque superior es el corte operativo verificado; toda cifra más antigua en secciones posteriores se interpreta como línea base histórica. La bitácora registra pruebas y decisiones con vínculos de ejecución.
