# HAVANA CLOUD · Cierre operativo CSS y nueva disciplina de desarrollo · 2026-11-03

## ACTUALIZACIÓN · PLAN MAESTRO CSS 2026-11-04 · CORTE 50 EN PREPARACIÓN

El cierre anterior de la fase CSS (434) **se conserva como registro histórico de aceptación operativa**, no como certificación de la nueva limpieza general. Actualmente el Plan Maestro de 60 pasos está en **44/60 pasos técnicos verificados**. La versión **publicada al 100 % sigue siendo Cloudflare 474**, no hay nueva publicación de los cambios de esta etapa.

**Cambios en `main` aún sin publicar:** retirados los antiguos archivos `core-polish-02.css` y `core-polish-03.css`, integrados en `src/styles/gallery/proportions.css`. Se eliminaron **cuatro bloques de reglas redundantes** (1,590 caracteres de declaraciones antiguas), sin reemplazarlos con archivos de parches. Ahora son **41 CSS (40 internos en diez carpetas + `public/cloud-info.css`)**, contra 42 en 474. Los 37 imports CSS PWA mantienen un orden controlado. CSS Vite **139.29 → 137.97 KB**, gzip **24.91 → 24.81 KB**. Los candidatos de selector repetido bajaron **138 → 124**; **no están certificados como 124 duplicaciones inútiles**.

**Pruebas automáticas** [41768851140](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41768851140): **2/2 SUCCESS**, 57 tests PWA, comparación de propiedades computadas a 360/390/414/500/520/521/600/601/820/1280 px y horizontal, modo reducido y diagnóstico sintético estilo/layout (no es benchmark del teléfono). **Pendientes** aceptación Samsung/iPhone, visor/videos reales y retención offline 24/48/72 h. No reinstalar APK 1.1.13 ni borrar cachés.

**Fuente actual:** [Plan Maestro CSS (44/60)](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md) y [corte 50 en preparación](23-CONCLUSIONES-CSS-GALERIA-Y-QA-CORTE-50-EN-PREPARACION.md). **Política:** próxima publicación solo al completar **50/60 pasos verificados**, con CI y rollback; conservar 474 mientras tanto.


## Control de seis ramas restantes · objetivo único main · auditoría 2026-11-03

**Decisión ratificada:** la única línea en la que se desarrolla, depura y publica la aplicación oficial HAVANA CLOUD es `main`. El objetivo físico de una sola rama se mantiene, **pero no se eliminan ni fusionan por fuerza las seis ramas con código exclusivo**: primero hay que preservar la parte útil, resolver experimentos que no pertenecen a la aplicación y comprobar seguridad/firma/QA de Android 1.1.13. Esta actualización es exclusivamente documental; no cambia PWA, Android, Worker, caché, Drive ni la aplicación publicada.

**Corte GitHub verificado:** `main` `c90f7504d609b92a6f4372baa9dc0be907fcbd71`; **7 ramas en total (1 main + 6 secundarias)**, **3 PR abiertos** (#14, #36 y #39), **2 archivos workflow activos en `main`** (`android-apk.yml` y `havana-cloud-main-ci.yml`). La comparación `main...rama` confirmó que **las seis divergen con commits exclusivos**; por ello **0 de estas 6 se declara apta para eliminación inmediata**. La reducción histórica del inventario es **81 → 7 ramas (74 retiradas, 91.4 %)**, pero no equivale al porcentaje de refactorización funcional completada.

| Rama secundaria | Commits exclusivos / detrás de main | Archivos distintos | Destino y condición de salida |
| --- | ---: | ---: | --- |
| `ai-picker-indexing-performance` | 2 / 54 | 2 | Selector de indexación Android en `MainActivity.kt` y su prueba CI. Evaluar si aporta comportamiento nativo necesario; no trasplantar al PWA ni borrar sin decisión y pruebas. |
| `android-duplicate-safe` | 5 / 500 | 5 | Preflight de duplicados Android y almacenamiento/compilación. Comparar contra Android oficial 1.1.13, conservar funcionalidad útil únicamente con pruebas y firma compatible. |
| `experimental-android-video-reconnect-20261012` | 18 / 186 | 9 | PR #14 abierto; recuperación de red/códec y pruebas Android. Resolver el PR y QA físico HEVC/Media3 antes de retirar la referencia. |
| `feature/android-native-gallery-engine-01-20261020` | 237 / 129 | 62 | PR #39 abierto; piloto nativo de visor/fotos/video/caché. Además existe release borrador `nativepilot-pr39-20261021-private-test` cuya referencia `target_commitish` apunta **a esta rama**. No borrar ni fusionar sin resolver piloto, release y firma APK. |
| `fix-native-upload-recovery-20261016` | 1 / 129 | 11 | PR #36 abierto; colas y recuperación de subidas Android con trazas de UI TSX/CSS nativas. No copiar ciegamente a la PWA; QA red/apagado/reanudación/no duplicados y decisión de integración. |
| `gen2-havana-cloud-home-plan-20261013` | 4 / 129 | 13 | Prototipo Android independiente `home-android/` de servidor USB local. No forma parte de la aplicación oficial. Decidir archivo o traslado preservando historial antes de retirar la rama; **nunca mezclar su código con la PWA de producción**. |

**Método de cierre de cada rama:** 1) inventariar diff, dependencias, tags, PR, workflow, release y pruebas; 2) decidir integrar selectivamente o descartar justificadamente; 3) comprobar CI y QA físico cuando implique Android, video, offline o sesión; 4) preservar rollback y certificados; 5) retirar únicamente la referencia de rama tras verificar que no sostenga trabajo único. Ningún cherry-pick masivo, force push de `main`, creación de una nueva rama paralela o publicación automática de APK/Worker. Al corte, **la cuenta física permanece en 7**, no prometer una sola rama todavía.

**Orden inmediato:** mantener corrección offline Worker 437 bajo QA real de retención (2–3 días); luego revisión modular React/PWA y backend. El trabajo nativo se mantiene reservado hasta terminar esas etapas, sin reemplazar la instalación 1.1.13. Antes de cerrar el programa, verificar y resolver la ausencia de protección de rama reportada por GitHub (`main.protected=false`) mediante controles compatibles con permisos y despliegues vigentes.

## Inicio offline y caché · Worker 437 · 2026-11-03T19:08Z

La fase de navegación quedó aprobada en 436. En el primer análisis de offline se identificó una limpieza duplicada/prematura de `pruneOfflineFiles` al refrescar `/api/bootstrap`, además de la limpieza segura al completar sincronización. Se **retiró la primera** y conservó **la segunda como única**. Commit `25e1f4e`, **CI 53/53 y 2/2 jobs**, Worker **437 publicado** a 100 %; 436 queda como rollback. **Pendiente QA físico 437 y monitorizar persistencia 2–3 días.** [Acta fase offline](12-OFFLINE-CACHE-AUDITORIA-20261103.md).

## QA propietario — regreso de versión 436 · 2026-11-03T18:58Z

**El propietario confirma «Ya quedó perfecto» para el primer ajuste de navegación de Worker 436.** Aceptar como prueba física favorable del regreso entre visor y galería según reporte general, sin inventar una matriz por dispositivo o cada pantalla. **436 queda como última versión de navegación aprobada.**

**Alcance exacto:** actualmente existe **un solo `addEventListener('popstate', ...)` en `src/main.tsx`** para galería y visor. Otros componentes y botones siguen usando `window.history.back()`, `pushState`, `replaceState` y `closeHistoryLayer`; Android `MainActivity.kt` conserva `WebView.goBack()`. **No afirmar que ya existe un único mecanismo completo para toda la navegación**. La unificación estructural restante solo se hará cuando el uso real demuestre necesidad y sin agregar parches.

**Referencia segura:** CI [41698153997](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41698153997), 51/51 regresiones y 2/2 jobs aprobados; Cloudflare Worker 436 deployment `02cf2ad3-3e04-41db-9e13-9a6feaa70dbb` publicado al 100 %. No se cambia producción en esta actualización documental.

## Primera mejora después del cierre CSS · Navegación y regreso · 2026-11-03T18:55Z

**Aclaración de arquitectura:** no todas las mejoras son CSS; el regreso es principalmente comportamiento React + History API y, en Android, WebView. El usuario eligió empezar por **navegación / botón Atrás**, en lugar de abrir de inmediato offline/caché.

**Cambio real sobre `main`:** [commit `984032f`](https://github.com/Abnernoa97/havana-nice-cloud/commit/984032fca51815b215d8e1f619ee3fd85db85e5e). Antes `src/main.tsx` tenía **dos listeners `popstate` independientes** (general y visor); el visor se cerraba incondicionalmente en el segundo listener para cualquier cambio de historia. Se eliminó el listener paralelo y **se centralizó el cierre del visor en el manejador general `handleCloudBack`**, respetando el estado de destino `hnViewer` para conservar el visor al cerrar un submenú. `src/navigation-history.ts` expone la decisión pura, **no crea una segunda pila ni otra lógica de navegación**. Limpieza del temporizador y pausa del video permanecen en el mismo control. **Android `MainActivity.kt` sin cambios**, WebView sigue usando `goBack()`; CSS sin modificaciones.

**Pruebas:** [GitHub Actions 41698153997](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41698153997) **2/2 jobs success**, **51/51 regresiones**, incluidas 3 pruebas nuevas de historial; Chrome CSS QA aprobado. Cloudflare Build `990817f4-990e-454c-8f43-e117dab615c8` **success** para el commit `984032f`.

**PUBLICACIÓN VERIFICADA:** Worker **436** UUID `a10336f7-b4ae-4f92-8644-97bf0f7ef596` promocionado al **100 % del tráfico**, deployment `02cf2ad3-3e04-41db-9e13-9a6feaa70dbb` (2026-11-03T18:55:45.234973Z). La API confirmó deployment 436 y el 434 anterior. **Versiones 434 y 436 con mismo `script.etag`, bindings y configuración Worker**. **434** queda como último punto de recuperación y último aprobado físicamente.

**Prueba física de 436 — PENDIENTE:** en la app Android 1.1.13 y en iPhone PWA, abrir álbum → foto/video → botón Atrás, navegar menús/capas y botón/gesto físico de regreso; verificar que solo se cierra la capa superior, sin abandonar carpeta ni salir de la app; volver a entrar y probar otro elemento. **No afirmar que todos los regresos están corregidos** hasta QA. El refactor solo consolida los dos listeners; los demás detalles de botón Atrás, navegación entre carpetas, rapidez, fotos iniciales y rendimiento siguen en el backlog para iteraciones posteriores, según evidencia real.

**Orden operativo actualizado:** iniciar pulido funcional directamente en `main` antes de proseguir con auditorías profundas; cambios pequeños y coherentes sobre un solo controlador, sin parches ni ramas nuevas. Tras estabilizar navegación, continuar rendimiento/carga inicial, y luego offline/caché, React/PWA y backend según prioridades del propietario.

## Decisión expresa del propietario

**El propietario volvió a probar la aplicación el 2026-11-03T18:39Z y confirmó «todo bien», identificando detalles menores para posponer de forma intencionada.** Se considera **cerrada la etapa de limpieza y organización estructural CSS/diseño**, no una certificación universal de todos los estados visuales de Samsung, Vivo, iPhone y escritorio. El historial de QA permanece documentado y no se elimina.

**Versión base:** Cloudflare Worker **434**, UUID `b079a70b-f4e4-4d90-92a2-20533cfb4bc5`, publicado al 100 %, deployment `2b4dfdb3-6d50-4f5e-8a3b-bbd1cb1d468a`. **435** fue una subida sin promoción destinada a las pruebas de navegador (mismo bundle CSS `index-eT8-FEXL.css`), no una nueva versión visible. **APK Android instalada 1.1.13:** NO reemplazar ni reinstalar como consecuencia de este cierre.

### Lista de mejoras deliberadamente pospuestas al final

1. **Botón «atrás» y navegación de regreso:** comportamiento consistente entre páginas y visor, botón visible, gesto de Android y navegación de PWA; abordar la causa en la arquitectura de navegación, sin añadir escuchas/listeners contradictorios.
2. **Pantalla inicial y disponibilidad de todas las fotografías:** lograr que el contenido aparezca de manera oportuna, completa y estable; distinguir datos de catálogo, miniaturas, fotografías completas y contenidos previamente guardados; no prometer «todo de una» antes de medir carga y almacenamiento.
3. **Rapidez de primera apertura y visualización:** estudiar rutas críticas de inicio, render inicial, consultas, hidratación de catálogo, descodificación de miniaturas, transiciones y caché. Medir antes/después y mejorar la causa, **no ocultar demora con animaciones o pantallas falsas**.
4. **Afinado final integral de aplicación:** interacción, presentación One UI, gestos, estados de carga y retorno, tamaños y compatibilidad, respetando la experiencia que funciona hoy.
5. **Validación visual complementaria:** capturas reales y accesibilidad de Samsung/Vivo, iPhone PWA y escritorio, cuando se retome el afinado; no confundir pruebas sintéticas de Chrome con aprobación individual de cada dispositivo.

Estas ideas son una **lista de producto para la etapa final**, no incidencias que impidan avanzar al siguiente módulo técnico; las observaciones son del propietario, no una avería recién demostrada en producción.

## Norma de arquitectura desde este punto

- **Un único tronco de desarrollo y de integración: `main`.** Todo ajuste nuevo irá directamente a la fuente propietaria de la función y a sus pruebas en `main`. No crear ramas temporales, laboratorios permanentes ni capas paralelas para «parchear» la misma responsabilidad, salvo un procedimiento excepcional de recuperación explícitamente autorizado.
- **No reescribir toda la aplicación desde cero de una vez.** «Desde cero» significa **rehacer correctamente la lógica de una función** cuando llegue su turno: identificar la ruta canónica, reemplazar el mecanismo obsoleto, retirar el código muerto, actualizar la prueba y desplegar una única implementación coherente.
- **Nunca tapar un bug añadiendo una segunda lógica que pelee con la primera**; en cada refactor debe quedar una sola fuente de verdad de navegación, catálogo, selección, subida o caché según corresponda.
- **Auditoría antes de borrar:** buscar consumidores en PWA, Android, iPhone PWA, Worker, runtime dinámico y pruebas. No eliminar código por nombre/edad ni borrar datos, secretos, tokens, Drive, fotos o sesiones.
- **Sin acumulación invisible:** cambiar, ejecutar QA, preparar versión y promover explícitamente cuando corresponda, verificar y permitir el retroceso a una versión aprobada. No publicar nuevos Workers o APK solo por modificar documentos o pruebas.
- **Android 1.1.13, producción y HAVANA NICE V2 intocables** salvo autorización de cambio dentro de su fase. Conservar la posibilidad de revertir.
- **Una sola rama activa no significa que ya exista una sola rama físicamente en GitHub.** Consulta GitHub `/branches?per_page=100` del 2026-11-03: **7 ramas existentes**: `main`, `ai-picker-indexing-performance`, `android-duplicate-safe`, `experimental-android-video-reconnect-20261012`, `feature/android-native-gallery-engine-01-20261020`, `fix-native-upload-recovery-20261016`, `gen2-havana-cloud-home-plan-20261013`. **Las 6 restantes NO se han eliminado**; primero auditar contenido, relación con código actual y posibles trabajos nativos que se deban preservar. Dejar `main` como única línea de trabajo corriente.

## Siguiente orden aprobado

1. **Fase CSS/diseño: cerrada operativamente.** Conservada la 434 y todas las pruebas. Mejoras visuales finas postergadas.
2. **Fase offline/caché: siguiente auditoría de residuos y depuración**, siempre con pruebas de persistencia offline; no eliminar fotos guardadas ni invalidar cachés funcionales por limpieza cosmética.
3. **Fase React/PWA:** consolidar componentes, estados, llamadas y secuencias de carga, sin duplicar responsabilidades.
4. **Fase backend/Worker:** última limpieza profunda; conservar contratos de API, Durable Objects, Drive/Cloudflare y cuotas.
5. **Etapa final de evolución del producto:** atacar desde la raíz botón «atrás», primera carga, visualización inmediata y rendimiento. Mejoras nuevas sobre el mismo `main`, con CI, QA y publicación controlada.

## Evidencias de cierre de la fase CSS

- [Paquete de reorganización](10-AUDITORIA-CSS-PAQUETE-GRANDE-20261103.md): 40/40 hojas referenciadas, 15 módulos CSS adicionales, 48/48 regresiones.
- [QA Chrome CI 41688502146](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41688502146): 2/2 jobs aprobados, 36 imports CSS, pruebas 500/820/1280 px y movimiento reducido.
- [Plan CSS](09-CSS-DISENO-FASE-CIERRE-20261103.md): actas históricas y límites explícitos.
- **Nueva aprobación verbal:** «todo bien» (2026-11-03T18:39Z), con pequeñas oportunidades de mejora trasladadas al backlog final.

**Estado honesto:** esta decisión cierra el trabajo de reorganización por aceptación del propietario; **no afirma que toda experiencia de usuario haya pasado QA multidispositivo al 100 %**.
