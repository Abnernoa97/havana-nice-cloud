# 05 · BITÁCORA ÚNICA, DECISIONES Y EVIDENCIAS

**LECTURA VIGENTE:** la última entrada de esta bitácora es la fuente temporal más reciente; bloques 2026-10-29 y primeras horas del 2026-11-02 permanecen como historia de decisiones. Último corte auditado: 42 ramas (43 antes de retirar el Wrangler antiguo), 8 workflows, 16 PR draft; Worker 407 permanece como última versión verificada por API antes de esta actualización documental. Ver últimas entradas para PR #59–60 y poda de seis refs. No usar los recuentos anteriores como actualidad.

**Regla:** cada hito tachado en [01-TABLERO-MAESTRO.md](01-TABLERO-MAESTRO.md) requiere una entrada con prueba verificable. No crear nuevas bitácoras en otras ramas; actualizar siempre este documento.

## Registro inicial (corte 2026-10-29)

| Fecha | IDs | Tipo | Evidencia resumida | Estado |
|---|---|---|---|---|
| 2026-10-29 | G00-01, G01-01 | Lectura GitHub | Main `9e22460751a4de7e3b85aca8096752e1372eb14d`; 68 ramas, 26 divergentes, 40 históricas, 1 idéntica | **Auditoría documentada**, sin eliminar |
| 2026-10-29 | G00-02, G00-03 | Lectura GitHub | 16 PR drafts abiertos, 24 workflows rastreados, 17 releases/15 drafts | **Auditoría documentada**, sin cerrar |
| 2026-10-29 | G02-01, G04-01, G04-02 | Lectura Git | `main.tsx` 9.528 líneas; `style.css` 10.833; conteos preliminares de CSS; 24 workflows | **Auditoría documentada**, requiere análisis semántico |
| 2026-10-29 | G03-01, G03-02 | Lectura Android | `com.havananice.cloud` versionCode 17 y código Media3/WorkManager en main | **Código documentado**, NO APK instalada certificada |
| 2026-10-29 | G05-01, G05-02, G06-01, G06-02 | Lectura Cloudflare GET | Worker oficial, DO `GOOGLE_ACCOUNTS`; último deployment observado 2026-10-27 23:52:58 UTC; no binding R2 | **Configuración documentada**, sin cambios |
| 2026-10-29 | G07-01, G07-02 | Lectura código | IndexedDB `hn-cloud-private-offline-v1`, Cache Storage `hn-cloud-private-photos-v1`, SW y Media3 | **Estructura documentada**, permanencia no medida |
| 2026-10-29 | G08-01 | Evidencia del usuario | Oficial Vivo ≤1 s; NATIVO LAB 13–15 s a primera imagen y 30–40 s total | **Regresión reportada**, falta trazado instrumental |
| 2026-10-29 | G09-01 | Lectura Android | UploadStore/Worker/Scheduler + OpenMultipleDocuments | **Estructura documentada**, requiere pruebas |
| 2026-10-29 | G10-01, G10-02 | Lectura código | Semantic worker, IndexedDB y acción explícita de índice | **Estructura documentada**, consumo no certificado |
| 2026-10-29 | G11-01, G12-01, G12-02 | Lectura GitHub/Cloudflare | Repo privado, Worker V2 separado del Worker oficial, espacio reservado en main | **Estructura documentada**, separación de datos no certificada físicamente |

**Atención a los IDs:** esta tabla resume grupos de evidencias y no sustituye verificar casilla por casilla. Si aparece una discrepancia entre bitácora y tablero, prevalece el criterio de cierre del tablero; corregir ambos en el mismo PR.

## Ola A ejecutada: trazabilidad y dependencias (2026-10-29)

| ID | Resultado de SOLO LECTURA | Evidencia | Decisión |
|---|---|---|---|
| **G05-06** | Compilación automática GitHub → Cloudflare confirmada. `auto_build_enabled=true` en Worker `havana-nice-cloud`; trigger GitHub incluye `main`, `path_includes=["*"]`, `path_excludes=[]`, comandos `npm run build` + `npx wrangler deploy` | Cloudflare GET Workers Builds trigger de `havana-nice-cloud`; build `00874af9-caa9-447d-a9fc-a46b505937cf` successful, `build_trigger_source=push_event`, `branch=main`, commit `9e22460751a4de7e3b85aca8096752e1372eb14d` | **[x] Mecanismo confirmado.** No merge PR #40 antes del gate anti-deploy |
| **G02-02** | Triggers de los **24** YAML `.github/workflows/` revisados: 22 branch-only manual/push y 2 Android `main` con publicación; ambos de APK usan `contents:write`. No PR main general web | Árbol y lecturas YAML GitHub en `main` SHA de corte | **[x] Matriz de triggers verificada**, no CI consolidada |
| **G02-03 + G01-19** | **22** workflows nombran una rama antecedente histórica distinta; **18** históricas no citadas en los workflows; idéntica rama puente tampoco | Listado nominal en `02-RAMAS-PRS-Y-WORKFLOWS.md` apartado H | **[x] Dependencias de CI mapeadas; cero ramas archivadas** |
| **G00-05** | Build y commit `main` identificados, último deploy Worker temporalmente coincidente; falta prueba directa de vinculación de ID de versión binaria/commit | Build ID anterior + despliegue Worker `6dc2be77-9520-4c48-967b-a7ee307d7314`, versión `a5165b9e-b952-42b3-9468-e86da0190a11` | **[ ] Sigue pendiente cierre exigente**: no afirmar correspondencia criptográfica sin artefacto verificable |
| **G00-15** | GitHub indica `main.protected=false`; API rulesets respondió 403 con aviso de plan; API branch protection 403 por permisos de integración | GitHub GET rama/protección/rulesets (sin cambios) | **[ ] Buscar control alterno**, no exponer repo privado ni alterar permisos sin autorización |
| **G00-14, G02-19** | El PR documental #40, si se fusiona a `main`, puede activar Workers Build/Deploy por `path_includes=["*"]`; no hay suite general de frontend+Worker obligatoria para PR en estos workflows | Cloudflare trigger + configuración YAML | **[ ] Gate anti-deploy y CI premerge pendientes** |
| **Prioridad del propietario** | Dejar `NATIVO LAB` **hasta el final**, comenzar seguridad main/Cloudflare → CI → dependencias/ramas → backend/caché/web → piloto | Instrucción expresa 2026-10-29 | **Vigente**; cambio de orden documentado en 00-LEER-PRIMERO |

**Estado de cambios ejecutables después de esta ola:** ningún Worker/archivo de app/APK/configuración fue cambiado; no se cerró PR, no se eliminó rama ni workflow. Solo documentación en PR #40 DRAFT.

## Primer lote concreto de retirada — solo verificación (2026-10-29)

- **G01-20 [x]:** se comprobaron 18 ramas antecesoras adicionales contra `main`; todas con `ahead_by=0`, sin vínculo nominal en el inventario de 40 PR (`state=all`), 24 YAML de workflow ni 17 releases. Lista exacta en `02-RAMAS-PRS-Y-WORKFLOWS.md` apartado I.
- **13 ramas funcionales históricas:** primer lote de candidatos; **5 ramas `backup-...`** separadas hasta comprobar restauración. Antes de retirar cualquier ref, verificar tags y dependencias externas; no dar por hecho que `ahead_by=0` equivale a autorización destructiva.
- **Capacidad de herramientas en esta conversación:** la conexión GitHub disponible no expone una acción de borrado de ramas, por lo que no se intentó simularlo moviendo referencias. Se necesita una ejecución GitHub validada por una herramienta con permiso para eliminar refs.
- **Resultado físico:** 0 ramas, archivos, PR, releases, Workers o datos eliminados; `main` permanece igual. El progreso de 28/234 refleja comprobaciones y no la reducción de ramas.

## Decisión del propietario — UNA SOLA LÍNEA (2026-10-29)

**Prioridad rectora que prevalece sobre cualquier terminología anterior:** HAVANA CLOUD debe terminar con **un único `main` permanente, una sola aplicación/producto con clientes PWA y Android oficial, sin ramas paralelas vivas, pruebas que dependan de ramas abandonadas ni código zombie**. Las ramas auxiliares son transitorias: extraer lo útil, integrar de manera controlada o descartar y, tras comprobar consumidores y tener recuperación, **eliminar referencias sobrantes**; no reubicar basura ni dejar otras ramas principales.

`Cloudflare` solo es la forma de publicar la nube cuando se actualiza `main`. La revisión de su despliegue evita accidentes; no es otra aplicación, rama o proyecto. **NATIVO LAB queda fuera del trabajo inicial y se resolverá al final.**

Esto **no autoriza** borrar a ciegas las 67 referencias previas, porque 26 tienen commits exclusivos y 22 workflows citan ramas históricas. El objetivo final es eliminarlas efectivamente cuando sus dependencias estén resueltas. Estado actual: **0 ramas eliminadas, 0 cambios ejecutables en `main`**.

## Decisiones arquitectónicas que se mantienen hasta revisión explícita

| ADR | Decisión | Motivo | Puede cambiarse solo si… |
|---|---|---|---|
| ADR-001 | `main` es la referencia única del código productivo | Evitar múltiples producciones divergentes | Se acuerda migración total con rollback |
| ADR-002 | No tocar la PWA/sesión/cachés oficiales por limpieza experimental | Datos y continuidad del usuario | Tests y aprobación de producto |
| ADR-003 | La galería pública Android NO es almacenamiento de la nube | Privacidad y evitar duplicados | Requisito explícito y arquitectura nueva |
| ADR-004 | Android oficial y NATIVO LAB son paquetes independientes | Preservar instalación oficial | Piloto validado y plan de migración |
| ADR-005 | No llamar 'basura' a una rama antecesora sin verificar referencias | Git no modela consumidores externos | Se complete ficha de retirada |
| ADR-006 | Las excepciones de HEVC permanecen bajo revisión, no borradas | Fallos reproducibles conocidos | Se pruebe una regla general |
| ADR-007 | Cloudflare Worker oficial y HAVANA NICE V2-dev permanecen aislados | Datos/bindings/rutas diferentes | Contrato y autorización específicos |
| ADR-008 | PR/CI en verde no implica autorización de publicar | Separación prueba vs producción | Gate final y aprobación |
| ADR-009 | Un solo tablero gobierna toda la limpieza | Evitar planes contradictorios en chats | Se acuerde reemplazo y migración explícita |
| ADR-010 | Un documento sin evidencia no puede marcarse [x] | Integridad del progreso | Nunca; regla fija |

## Plantilla para cada cambio futuro

Copiar una sola fila por intervención; enlazar commit y PR, sin publicar secretos:

| Fecha/Hora | ID | Rama/PR | Qué se cambió | Por qué | Evidencia CI | Prueba física | Efectos negativos | Rollback ensayado | Autorización | Cierre |
|---|---|---|---|---|---|---|---|---|---|---|
| YYYY-MM-DD | Gxx-yy | enlace | descripción | razón | enlace o N/A | equipo/versión o N/A | ninguno o detalle | método + resultado | quién/alcance | pendiente/aceptado/revertido |

## Registro de propuestas de retirada

**Inicialmente ninguna eliminación aprobada.** Añadir propuestas así:

| Tipo | Nombre exacto | Estado | Dependencias / PR / releases | Sustituto probado | Riesgo | Aprobación |
|---|---|---|---|---|---|---|
| Rama histórica | PENDIENTE | candidata, no aprobada | investigar | no determinado | desconocido | pendiente |
| Workflow fase antigua | PENDIENTE | candidato, no aprobado | investigar | no determinado | pérdida de test | pendiente |
| Excepción HEVC | PENDIENTE | candidato, no aprobado | usuario/códec | no determinado | reproducción | pendiente |
| CSS repetido | PENDIENTE | candidato, no aprobado | JS/@media | no determinado | UI | pendiente |

## Historial inicial del propio plan

- 2026-10-29: creado **un único branch de documentación** `audit/plan-maestro-unico-20261029` desde SHA de `main` antes indicado. Directorio `00-PLAN-MAESTRO-HAVANA-CLOUD/`. Alcance exclusivo: archivos Markdown dentro del directorio. `main` y las apps no se modifican.
- [PR #40 — PLAN MAESTRO ÚNICO](https://github.com/Abnernoa97/havana-nice-cloud/pull/40) abierto en **DRAFT** con **siete archivos Markdown y cero cambios fuera de este directorio**, comparados con main; no desplegado ni fusionado. A partir de su creación el repositorio tiene **69 ramas y 17 PR abiertos** (frente a 68 y 16 en la línea base).
- El PR de aceptación de plan se mantiene **DRAFT**; fusionar solo después de comprobar que no dispara despliegue productivo no deseado. Ninguna limpieza de producción ha empezado.

## 2026-11-02 — G00-14 · Primera barrera Cloudflare sin despliegue

**Operación efectuada sobre configuración de CI/CD de Cloudflare únicamente; no sobre el Worker desplegado ni los datos.** Se leyó y verificó la configuración real del Worker oficial `havana-nice-cloud` (cuenta de Soloaplicaciones97). Se aplicó un PATCH parcial a Workers Builds `production_settings.path_excludes`, dejando exactamente `["00-PLAN-MAESTRO-HAVANA-CLOUD/*",".github/*","*.md"]`. Un GET posterior confirmó esos tres patrones, `path_includes:["*"]`, `auto_build_enabled:true`, repositorio `Abnernoa97/havana-nice-cloud` y rama `main` sin cambios. La configuración anterior de exclusiones era `[]`.

**Qué protege:** una subida convencional cuyos únicos cambios son documentos del Plan Maestro, Markdown o archivos de `.github` ya no debería disparar Workers Builds por esos archivos. **Qué no protege:** un commit con archivos ejecutables fuera de esas rutas sí puede disparar el deploy automático; Cloudflare salta los filtros ante 0 archivos cambiados o 20+ commits o 3000+ archivos. Esta protección parcial no sustituye aprobación de publicación, pruebas reales, revisión de CI o recuperación efectiva de Cloudflare. Referencia técnica oficial: https://developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/.

**Verificación:** la API reportó actualización correcta y lectura de vuelta idéntica. El despliegue del Worker observado sigue siendo el anterior `6dc2be77-9520-4c48-967b-a7ee307d7314` / versión `a5165b9e-b952-42b3-9468-e86da0190a11`; ninguna operación de deploy, rollback, fusión, edición del código de producción, limpieza de caché, APK ni borrado de datos fue ejecutada. **Rollback de configuración identificado, NO ensayado:** reponer `path_excludes:[]` mediante PATCH y verificar por GET.

**Estado de G00-14: [ ] sigue abierto.** Falta ensayo controlado de commit solo documental sin deploy, ensayo de reversión de configuración y control específico para el paquete funcional de tres archivos. **G00-15: [ ] también abierto**, ya que la rama `main` no cuenta con protección GitHub efectiva. El PR #40 permanece Draft y NO debe fusionarse ni publicarse.

## 2026-11-02 — Cobertura One UI ampliada a 28 escenarios, sin tocar producción

**Cambio limitado al laboratorio del PR #40:** `00-PLAN-MAESTRO-HAVANA-CLOUD/qa/oneui-visual-compare.mjs` en commit [2d855d7](https://github.com/Abnernoa97/havana-nice-cloud/commit/2d855d71a06e653a34eab4a5c8e54ea4020e03b3). La comparación de CSS original `main` vs candidato aislado pasó de **8 a 28 escenarios** (7 estados: álbumes, interior, selección, menú, lista, búsqueda y visor; 4 vistas: 360×740, 390×844, 844×390 horizontal y 800×1000). Chromium produce capturas antes/después y diferencia de píxeles con datos 100 % ficticios. No se editó CSS productivo ni del laboratorio en esta ampliación.

**Evidencia CI:** [GitHub Actions 41488644413](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41488644413). El paso «Compare synthetic One UI screens to main without user data» concluyó `success`; también concluyeron `success` los pasos de React interactivo, PWA/SW actualización y rollback local, release patch limpio, TypeScript React/Worker, regresión de código y compilación. **Resultado global verificado: `completed / success`**, los dos jobs (`visual-parity` e `isolated-validation`) terminaron exitosamente, con **28/28 escenarios sintéticos visuales idénticos**. Esta conclusión no certifica el uso en dispositivos reales. Esta comparación sigue siendo sintética: **no equivale a una prueba real del Samsung/WebView ni al rollback del Worker productivo.**

**Hallazgo de depuración conservadora:** análisis estático del archivo `src/style.css` de la rama aislada (10 393 líneas) sin declaraciones de propiedad/valor idénticas en líneas consecutivas. No se borraron declaraciones por intuición, ni animaciones, gestos, cachés, archivos, Workflows, ramas o datos reales.

**Seguridad:** PR #40 continúa `Draft`; `main` sigue en SHA `9e22460751a4de7e3b85aca8096752e1372eb14d`, sin merge ni despliegue. La ampliación de cobertura **no cierra hitos de aceptación**, pues faltan Android físico, protección efectiva y prueba integral de rollback.


## 2026-11-02 — Ciclo real 397 aceptado / 398 publicado

**Cierre de piloto CSS / versión 397:** el propietario reportó desde su Samsung **10/10 pruebas OK** (apertura PWA y sesión, álbumes, cuatro densidades, búsqueda, visor/deslizamiento, zoom/cierre, videos/controles, pulsación prolongada + selección múltiple, perfil/almacenamiento/papelera y fotos previamente offline sin Internet). Evidencia primaria: respuesta del usuario en ChatGPT 2026-11-02T17:29:11Z. **No es telemetría independiente**, sino aceptación manual reportada. PR [#41](https://github.com/Abnernoa97/havana-nice-cloud/pull/41) se publicó solo con `src/style.css`, eliminó 11 705 caracteres, commit `eab3ac2d7d1bf17dd80bb86ffd54e8072cf70f87`, Cloudflare Worker **397**, versión `ac41278c-4a61-428b-b0d7-41265345db03`, 100 %. Esta es la línea de recuperación de la siguiente entrega. No hubo borrado de archivos privados ni cachés.

**Segundo ciclo — correcciones estáticas de tipos:** PR [#42](https://github.com/Abnernoa97/havana-nice-cloud/pull/42), 2 archivos fuente, cuatro reemplazos de línea exactos, 3 en `src/main.tsx` y 1 en `src/ai-similarity.worker.ts`. Se replicaron exclusivamente cambios ya presentes en el laboratorio y probados juntos en [Actions 41488644413](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41488644413) (`completed/success`). Sin modificaciones a `src/style.css`, `public/sw.js`, `worker/index.ts`, `wrangler.jsonc`, configuración de R2/Drive o APK. Commit main `925731dacdcf3de38393073a5d800eb7fd922f91`. Cloudflare Workers Builds `1a48ca67-2b91-49d6-8dce-96c5abfd4288` `success`, Deployment `eb6dc7ce-37b6-4a91-bbde-859ecdd03350`, Worker **398** `5a82c241-8f87-45e2-83c0-72ea927833bd`, 100 %.

**Estado exacto:** `397` validada por el usuario **10/10**. `398` **publicada** y validada por compilación/Cloudflare, pero **aún no aceptada en Samsung real**. Se solicita mini QA focalizado en listado/cuadrícula, pinza/zoom, navegación por carpetas, selección múltiple y video; comprobar caché offline sin borrar datos. Si detecta regresión, volver a 397 mediante rollback del Worker, sin borrar la caché; **rollback real todavía NO ensayado**. No marcar G04/G14 cerrado antes de satisfacer el criterio completo del tablero. PR #40 sigue Draft y su workflow temporal sigue fuera del main. Las ramas auxiliares se consideran temporales, sin borrado prematuro ni cierre del plan maestro.

## 2026-11-02 — Aceptación física Samsung: versión 398 (7/7)

**Confirmación del propietario:** 2026-11-02T17:36:08Z, reporte de siete comprobaciones **OK** en HAVANA CLOUD 398 instalada/abierta en su Samsung:
1. Apertura PWA, sesión y álbumes correctos.
2. Densidades Lista/Grande/Mediana/Pequeña y gesto de pinza para variar cuadrícula.
3. Navegación de carpetas y búsqueda.
4. Pulsación prolongada para selección múltiple y cancelación.
5. Visor: swipe, zoom y regreso.
6. Reproducción de videos.
7. Fotos previamente descargadas disponibles sin Internet.

**Trazabilidad del servidor comprobada después del reporte:** Cloudflare Worker **398** sigue desplegado al **100 %**, deployment `eb6dc7ce-37b6-4a91-bbde-859ecdd03350`, version `5a82c241-8f87-45e2-83c0-72ea927833bd`. Build `1a48ca67-2b91-49d6-8dce-96c5abfd4288` = `success`, commit de `main` `925731dacdcf3de38393073a5d800eb7fd922f91`, sin commits productivos posteriores. PR #42 fusionado; PR #40 todavía Draft sin fusión.

**Decisión de aceptación:** 397 = 10/10 y 398 = 7/7 en pruebas físicas **reportadas por el usuario**. Se aprueba la regresión focalizada del segundo release. Se mantiene intacta la producción tras este control; no se hace rollback, no se borra caché, datos, fotos o ramas, no se instala APK y no se inicia automáticamente el siguiente release. **Criterio de cierre del tablero:** esto NO equivale a cerrar el proyecto ni a afirmar rollback real ensayado, telemetría independiente, prueba de carga ni todas las rutas del dispositivo.

## 2026-11-02 — Auditoría de recuperación y 13 ramas antecesoras tras la aceptación de 398

**Producción y continuidad:** `main` `925731dacdcf3de38393073a5d800eb7fd922f91`, Worker oficial `havana-nice-cloud` versión **398** (`5a82c241-8f87-45e2-83c0-72ea927833bd`) deployment `eb6dc7ce-37b6-4a91-bbde-859ecdd03350`, 100 %. La versión **397** anterior (`ac41278c-4a61-428b-b0d7-41265345db03`) sigue disponible vía Cloudflare Versions GET, con deployment anterior `790f5baf-0d78-4a2b-ac81-1c18811a1603`. **No se ejecutó rollback real**, aunque ambos objetos de versión existen. Pruebas en Samsung reportadas por el usuario: 397 **10/10** y 398 **7/7**. Dejar 398 activa.

**Protección:** `main.protected=false`; no gate obligatorio de PR verificado. Cloudflare Workers Builds conserva `auto_build_enabled:true` enlazado a `main`, con `npm run build`, `npx wrangler deploy`. Filtros actuales `path_includes:["*"]`, `path_excludes:["00-PLAN-MAESTRO-HAVANA-CLOUD/*",".github/*","*.md"]`: mitigación parcial para documentos, no barrera para código. No se alteró esta configuración en esta auditoría. **No activar ningún merge o limpieza destructiva de forma automática**.

**PR #40 requiere corrección del alcance antes de cualquier integración:** los hashes de `src/style.css`, `src/main.tsx` y `src/ai-similarity.worker.ts` son **exactamente iguales** entre `main` actual y rama de auditoría. Los cambios funcionales originales ya entraron por PR #41 y #42 y fueron aprobados físicamente. Sin embargo, GitHub muestra todavía esos archivos en la comparación histórica de PR #40 porque parte de su ancestro `9e224607...`, y el PR también incluye un workflow temporal y cinco scripts QA. **No fusionar PR #40 entero.** El preflight original QA mantiene pin antiguo `9e224607...`, por lo que no debe tratarse como prueba válida para futuras versiones de `main` sin actualizar sus garantías.

**Ramas históricas candidatas:** se volvieron a contrastar **13** refs del Grupo 1 de `02-RAMAS-PRS-Y-WORKFLOWS.md` con el `main` **398** mediante compare real: en las 13, `ahead_by=0` y `status=behind`, por tanto no tienen commits exclusivos que main no alcance. Los 42 PR accesibles no apuntan a estas ramas como head/base. GitHub tiene dos tags directos accesibles, `android-diagnostic` y `android-latest`, no referidos por nombre a ellas; 17 releases consultados no tienen `target_commitish` directo igual a ninguna de las 13. El inventario documentado ya indica que los 24 YAML de main, leídos en corte previo, no nombraban a estas 13; **no se completó una segunda relectura en esta operación**. Faltan comprobar referencias externas/dispositivos/backup y ejecutar eliminación real con permiso/herramienta habilitada. **Cero ramas eliminadas.**

**Conteo GitHub más reciente:** listado de ramas del repo devolvió **71** entradas, comparado con 69 del corte anterior; se deben a las ramas temporales de las publicaciones 397 y 398 que aún conservan sus refs. Ambas PR #41 y #42 están fusionadas; no debe confundirse PR cerrado con rama eliminada. Plan pendiente: revisar limpieza de esas dos refs temporales y de las 13 históricas cuando esté disponible la capacidad GitHub de borrar ramas y exista autorización de retirada por lote. No se movió ningún ref ni se tocó producción.

**Próximo control eficaz recomendado:** trasladar de forma limpia las comprobaciones útiles del laboratorio a CI de PR que opere sobre `main` actual sin publicar, sin importar el workflow temporal de PR #40 ni multiplicar flujos obsoletos. GitHub branch protection y pruebas de restauración todavía bloquean cierre de G00-08/14/15, G02-19 y G14.

## 2026-11-02 — CI central de main instalada y probada sin despliegue

**CI entregada y fusionada:** PR [#43](https://github.com/Abnernoa97/havana-nice-cloud/pull/43) fusionado por squash en `main` commit `6d5e2f6aaf559dd3812e685907c57988bdd118d7`. Cambió **exactamente un archivo**, `.github/workflows/havana-cloud-main-ci.yml` (52 líneas agregadas), sin modificación de código, configuración de Worker ni assets productivos. Ejecuta en cada `pull_request` hacia `main` y en `push` relevantes a `main` (y manual) una verificación aislada de TypeScript PWA/Worker, compilación de telemetría, tests de regresión Node, `npm run build`. Node 22, `permissions:contents:read`, sin tokens secretos, APK ni `wrangler deploy`. Sin `package-lock.json`: se usa `npm install`; futuras auditorías deben revisar reproducibilidad de dependencias `latest` antes de declarar gates herméticos.

**Evidencia ejecutada en GitHub Actions:** [PR CI #41494162949](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41494162949) `completed/success`; [post-merge main CI #41494364259](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41494364259) `completed/success`. En ambos casos 0 pasos de fallo. No simular que esto demuestra Android físico, ni prueba full browser, ni reproducción real de medios.

**No publicación confirmada:** después del merge solo del workflow, Cloudflare Workers Builds siguió mostrando como último build `925731dacdcf3de38393073a5d800eb7fd922f91` (entrega v398) y como último deployment el `eb6dc7ce-37b6-4a91-bbde-859ecdd03350` / Worker 398 (`5a82c241-8f87-45e2-83c0-72ea927833bd`, 100 %). La exclusión `.github/*` de los Build Watch Paths evitó el deploy en esta operación específica. No se modificaron sesiones, archivos multimedia, caché, APK ni almacenamiento.

**LIMITACIÓN IMPORTANTE:** GitHub `main.protected=false`. Aunque toda propuesta PR hacia main dispara CI, GitHub **todavía permite fusionar sin esperar/pass de CI**. Por ello G02-19 **parcial**: CI disponible, no obligatoria; G02-04 y G00-15 siguen abiertos. G00-14 **parcial**: exclusion workflow-only verificada sin deploy; rollback real del filtro aún sin ensayar y las excepciones Cloudflare de push siguen aplicando. No afirmar que la aplicación ahora tiene barrera infalible o deploy condicionado a CI.

**Nuevo dato de limpieza verificado:** GET del repositorio confirmó `delete_branch_on_merge:false`. Por tanto, el squash/merge de #41, #42 y #43 **no eliminó** las ramas temporales: el listado actual contiene **72 ramas**, incluyendo `release/havana-cloud-css-qa-20261102`, `release/havana-cloud-types-qa-20261102`, `ci/havana-cloud-main-gate-20261102` y `audit/plan-maestro-unico-20261029`. Activar eliminación automática al fusionar requeriría un cambio administrativo y revisión de posibles consumidores; no se realizó.

**Retiro de ramas:** no se borró ninguna referencia en este ciclo. Para las 13 históricas se habían confirmado `ahead_by=0`, pero faltan revisar consumidores externos y una herramienta autorizada que elimine refs, que esta conexión GitHub no expone. Las ramas auxiliares de releases 397/398 y CI 43 son transitorias, pendientes de eliminación de refs tras verificar dependencias. Mantener PR #40 Draft en HOLD, código original ya igual a main. Objetivo final sigue siendo un único `main` productivo, sin ensuciarlo con workflows del laboratorio.

## 2026-11-02 — Plan Maestro consolidado en el único main y bloqueo de borrado de refs

**Versión estable:** Worker 398, versión `5a82c241-8f87-45e2-83c0-72ea927833bd`, 100 %; commit de código `925731dacdcf3de38393073a5d800eb7fd922f91`; CI central `.github/workflows/havana-cloud-main-ci.yml` en `main` commit `6d5e2f6aaf559dd3812e685907c57988bdd118d7`, GitHub Actions PR 41494162949 y main 41494364259 ambas `success`. El propietario aprobó 397 (10/10) y 398 (7/7). El workflow documental no se diseñó para desplegar.

**Control obligatorio de main — bloqueado por capacidades:** GitHub GET `/branches/main/protection` devolvió 403 `Resource not accessible by integration`; GET `/rulesets` devolvió 403 `Upgrade to GitHub Pro or make this repository public`. El repo sigue privado, en plan gratuito; no compra, no exposición ni falso estado de protección. La CI automática es útil y probada, pero no bloquea fusiones sin las reglas efectivas. No intentar rodear esa restricción por acciones privilegiadas no verificadas.

**Intento de limpieza de ramas — fracaso seguro, SIN BORRADOS:** tras verificar PR #41, #42 y #43 `merged=true`, ausencia de PR abiertos y releases que las referencien, e igualdad exacta de hashes de sus cuatro archivos cambiados con `main`, se intentó un único workflow temporal en rama `maintenance/prune-havana-cloud-merged-20261102` con comprobaciones ANTES de cualquier eliminación. Acción [41495528549](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41495528549) devolvió 403 `Resource not accessible by integration` en su primera lectura de GitHub API y se detuvo sin ejecutar ninguna eliminación. Su rama se restableció por `update_ref` con lease al commit `main` `6d5e2f6aaf559dd3812e685907c57988bdd118d7`, por lo que el workflow privilegiado ya NO forma parte del contenido de esa rama; verificado el SHA exacto. Aún quedan las refs temporales, incluida la rama de mantenimiento que ahora apunta a `main`; eliminar requiere capacidad GitHub adecuada o interfaz humana autorizada, sin trucos que solo cambien el nombre. El borrado no se considera completado.

**Decisión de consolidación:** los siete documentos Markdown `00-PLAN-MAESTRO-HAVANA-CLOUD/00–06` se copian al único `main` oficial mediante un commit exclusivamente documental; no se copian los scripts QA ni el workflow temporal del PR #40, que permanece en historial/laboratorio. El objetivo es dejar una sola fuente de verdad en el tronco, sin abrir otra rama permanente. El PR #40 se cerrará como sustituido después de verificar que su documentación llegó a `main`. Se confirmará que Cloudflare conservó Worker 398. El estado de GitHub branch protection y eliminación de ramas sigue como pendiente, no se maquillará.

## 2026-11-02 — CSS heredado reducido y versión 399 publicada, pendiente Samsung

**Acción pequeña y aislada:** PR [#44](https://github.com/Abnernoa97/havana-nice-cloud/pull/44) fusionado en `main` SHA `35a511bb6b4c6f43f63a66cf3df8bbd4134d7fd3`; **único archivo cambiado** `src/style.css`. Se eliminaron **19 reglas (112 líneas; 2,108 caracteres)** de selectores exclusivos `.profileModal` y `.storageModalStats`, asociados a un modal de perfil/estadísticas heredado que no figura en los componentes React actuales revisados. Los grupos CSS compartidos con selectores activos se preservaron para evitar regresiones. Fuente CSS ahora 193 020 caracteres. Antes de fusionar, la [CI central run 41497264638](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41497264638) pasó TypeScript PWA, TypeScript Worker, pruebas Node/regresiones y build; diff verificado `+0/-112`. **No se modificaron** JSX, Worker backend, SW, auth, caché, bases de datos, R2/Google Drive, APK ni datos de usuario.

**Producción:** Cloudflare Worker **399** versión `687afbc1-dfee-4a73-b487-12e86b1c3417`, Deployment `66c8721a-bf55-463e-b07d-3330a61fd7b3` al 100%; build `395baab5-693c-4eea-9b16-34171bb89924` `success`, commit ligado. **Pendiente prueba real Samsung en versión 399:** perfil/almacenamiento/papelera, álbumes/cuadrículas, video y caché offline. Versión **398** `5a82c241-8f87-45e2-83c0-72ea927833bd` disponible como referencia de recuperación, rollback NO ensayado ni ejecutado. **NO marcar 399 aprobada físicamente hasta recibir confirmación del usuario.**

**Eliminación de ramas:** el intento del workflow temporal 41495528549 fue rechazado por un 403 al comienzo (cero refs borradas). Se desmontó su contenido al restaurar la rama de mantenimiento al SHA de main anterior `6d5e2f6aaf559dd3812e685907c57988bdd118d7`. Esta conexión GitHub no expone una API efectiva de borrado de refs, y la app Actions tampoco obtuvo permisos; no usar `update_ref` para simular borrado. `main` sigue sin branch protection obligatoria: 403 por plan/permiso. No se hizo público el repo, no se contrató suscripción ni se modificaron permisos. La rama de PR #44 se considera temporal pendiente de retirada futura, no segunda producción.

## 2026-11-02 — Samsung v399: cuatro pruebas OK, offline aún pendiente

**Evidencia directa del propietario, 2026-11-02T18:12:07Z:** recibió HAVANA CLOUD 399 en Samsung y reportó **4/5 resultados**: (1) perfil, almacenamiento y Papelera OK; (2) álbumes y vistas Lista/Grande/Mediana/Pequeña OK; (3) fotos, zoom y navegación OK; (4) reproducción de videos OK; (5) **fotos previamente guardadas sin conexión PENDIENTE DE PRUEBA**, no reportó fallo. Por lo tanto **NO afirmar QA 5/5 ni cierre de aceptación física de la versión 399**.

**Revalidación del despliegue:** `main` `91dfbd82f35fc77f14fffcdbba4513f873e66577` (último commit solo Markdown posterior al CSS); `src/style.css` blob `b957df1030e2a78eb168b738d3476930e98a27ef`, 193 020 caracteres; Cloudflare Worker 399 sigue activo al 100 % (deployment `66c8721a-bf55-463e-b07d-3330a61fd7b3`, version `687afbc1-dfee-4a73-b487-12e86b1c3417`); último Workers Build `35a511bb6b4c6f43f63a66cf3df8bbd4134d7fd3` success. PR #44 fusionado. **Sin nuevos cambios funcionales ni rollback**.

**Prueba de aceptación pendiente:** Abrir primero una foto ya almacenada offline mientras hay internet; activar modo avión en Samsung (sin Wi-Fi) y comprobar que esa misma foto se abre, sin cerrar sesión, borrar almacenamiento, borrar caché ni reinstalar. Volver a activar conectividad. Si no abre, reportar el fallo y no avanzar con limpiezas, investigando sincronización/caché sin sacrificar fotos. La última versión aprobada integralmente sigue siendo 398 (7/7); 399 es candidata funcional en evaluación.

## 2026-11-02 — 399 validada y 400 publicada

El propietario confirmó en su Samsung la prueba restante sin conexión de la versión 399. Las cinco pruebas están aprobadas; 399 queda como versión estable de recuperación.

La entrega siguiente fue el PR #45, que eliminó 24 reglas de CSS antiguo para la ventana de revisión de subidas duplicadas, equivalentes a 171 líneas y 3063 caracteres. Se preservó el Centro de duplicados actual. CI de PR aprobada, commit funcional 64f141fdcda01d1fc89a4fcea7e5f2f00844891d. Cloudflare Worker 400 desplegado al 100 %, versión b533374a-7b0a-4fe7-a226-e6c7cbd4ee13. Falta la aprobación física de 400 en Samsung. No se modificaron la sesión, las fotos, el sistema offline ni el APK. No se han borrado ramas.

## 2026-11-02 — Samsung v400: aceptación final 5/5

**Evidencia reportada por el propietario el 2026-11-02T18:25:18Z:** prueba real de HAVANA CLOUD 400 en Samsung, todos los **5/5 OK**: (1) Centro de duplicados abre y se presenta normalmente (sin eliminación de archivos); (2) álbumes y vistas Lista/Grande/Mediana/Pequeña; (3) fotografías con zoom y regreso; (4) reproducción de videos; (5) fotografías previamente guardadas sin conexión disponibles en modo avión. Resultado: **versión 400 aprobada físicamente por el usuario**. Este reporte no equivale a una prueba de borrado de duplicados ni a una medición independiente de rendimiento.

**Verificación conectada al aceptar:** PR [#45](https://github.com/Abnernoa97/havana-nice-cloud/pull/45) fusionado al commit de código `64f141fdcda01d1fc89a4fcea7e5f2f00844891d`; únicamente `src/style.css`, eliminación real de una sección de 24 reglas heredadas de la ventana `DUPLICATE UPLOAD REVIEW` (171 líneas / 3063 caracteres), manteniendo el Centro de duplicados moderno sin alteración. Cloudflare Worker número **400** (`b533374a-7b0a-4fe7-a226-e6c7cbd4ee13`), deployment `0015532b-d24f-4b39-9b80-f700266e24f1`, tráfico **100 %**, build `success` del commit de código. `main` observado `22c657d6d9e9846b9d1bd9ea7107c4a16c5d9185` incluye solo la bitácora posterior a la integración, sin otro despliegue de código.

**Decisión:** 400 es la **nueva línea estable aprobada**; sucesión de aprobaciones reales: 397 (10/10), 398 (7/7), 399 (5/5), 400 (5/5). 399 sigue identificada como versión de recuperación, pero rollback real no ensayado. No borrar fotos, multimedia, caché, sesiones, ni datos; no eliminar ramas con permisos limitados. **Ningún cambio funcional adicional queda autorizado solo por registrar este resultado; futuras entregas en ciclos independientes de auditoría, CI, despliegue y QA físico.**

## 2026-11-02 — CSS de subida antigua eliminado; versión 401 publicada, QA Samsung pendiente

**Origen:** PR [#46](https://github.com/Abnernoa97/havana-nice-cloud/pull/46), fusionado por squash a `main` commit `63d195295928d9d6a79b0661044862d4d687e93a`. **Único archivo de código cambiado:** `src/style.css` (−83 líneas, +0; −1268 caracteres). Eliminada físicamente la hoja de estilos obsoleta de `quickUpload`, `quickUploadHeading`, `accountCount`, `homeUpload`, `homeFilePicker`, `homeUploadAction`, incluidas sus reglas móviles y menciones sobrantes en selectores compartidos. Se verificó ausencia de referencias a esas clases en PWA, Worker, módulos auxiliares y páginas públicas. Se mantuvieron estilos de controles actuales de subida, galería y álbumes; no se cambió JSX, backend, caché offline, datos, sesiones, fotos, videos o APK.

**Verificaciones:** CI central por PR [41501560027](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41501560027) terminó en `completed/success`. Cloudflare Workers build del commit `63d1952` terminó `success`. Worker **401**, versión `88ee07d1-de56-4f47-8aae-6653c794eb8e`, despliegue `022cb16c-ca82-4032-8af7-44d3b7e3451a`, confirmado al **100 %**. Blob CSS `a9ff34b86521c29a49b144399677713352283270`, 188689 caracteres. Se conserva Worker 400 `b533374a-7b0a-4fe7-a226-e6c7cbd4ee13` como referencia estable aprobada; **reversión real no probada**.

**ACEPTACIÓN:** la versión 400 pasó 5/5 pruebas reales de Samsung, incluidas galerías, Centro de duplicados, videos y fotos offline. La versión 401 todavía **no** tiene aprobación real; faltan sesión, galería/cuatro vistas, visor/zoom, subida normal de archivos (prueba sin eliminar ni sobrescribir medios), video y fotos guardadas sin conexión. No declarar 401 estable hasta que el propietario responda. Limpieza de ramas antiguas permanece pendiente por restricciones de GitHub. No publicar otra versión hasta revisar las pruebas 401.

## 2026-11-02 — Samsung v401: aceptación final 5/5

**Reporte de prueba física del propietario, 2026-11-02T18:37:58Z:** HAVANA CLOUD 401 en Samsung, **5/5 OK**: (1) abre normalmente, mantiene la sesión y muestra álbumes; (2) vistas Lista, Grande, Mediana, Pequeña y búsqueda; (3) fotos completas, zoom y regreso; (4) reproducción de videos y controles actuales; (5) fotografías previamente guardadas siguen abriendo sin conexión en modo avión. **Sin fallos reportados**. Esta aceptación se limita a los cinco escenarios realmente probados; no presupone ensayos de carga, subida de archivos nuevos, borrado de datos ni recuperación de versiones.

**Verificación de versión:** PR [#46](https://github.com/Abnernoa97/havana-nice-cloud/pull/46) fusionado, commit de código `63d195295928d9d6a79b0661044862d4d687e93a`; solo CSS `src/style.css`, 83 líneas y 1268 caracteres retirados de estilos antiguos de subida desde Inicio. Blob CSS `a9ff34b86521c29a49b144399677713352283270` (188689 caracteres), sin selectores antiguos `quickUpload`, `homeUpload`, `homeFilePicker` o `accountCount`. GitHub main antes de este registro documental `f004d276ba0d36ca75f49f3bf294032638ecfe73`.

**Cloudflare:** Worker número **401**, versión `88ee07d1-de56-4f47-8aae-6653c794eb8e`, despliegue `022cb16c-ca82-4032-8af7-44d3b7e3451a` al 100 %. Build asociado a commit de código `63d195295928d9d6a79b0661044862d4d687e93a`: `success`.

**Decisión:** **401 es la nueva versión estable aceptada por el propietario**. Se conservan como referencias de recuperación las versiones previas, especialmente 400, aunque una reversión en producción NO ha sido ensayada. Registro exclusivamente documental: no hacer otro cambio funcional ni eliminar fotos, caché, sesiones, APK o ramas como parte de esta aceptación. Los permisos y la limpieza de ramas siguen pendientes.

## 2026-11-02 — CSS de Archivos recientes retirado; versión 402 publicada

**Acción real:** PR [#47](https://github.com/Abnernoa97/havana-nice-cloud/pull/47) fusionado en `main`, commit `5101caac9fd829a10e02fcebbc70c1797cd0f5a6`. Retira **66 líneas y 1031 caracteres** de CSS heredado de una interfaz anterior de Archivos recientes: `.recentFiles`, `.recentFilesList`, `.recentFileRow`, `.recentFileMain`, `.recentFileLocation`, `.recentEmpty`, incluida regla móvil residual. Único archivo cambiado `src/style.css`. No se trasladaron ni ocultaron los selectores: desaparecieron del CSS actual, verificado blob `16afb8e7d7c7b630510d28088abbf049d01c5e72` de **187658** caracteres.

**Precaución:** se preservaron `.contentTile.mediaTile`, `.mediaDetailsBackdrop`, `.mediaDetailsSheet`, `.mediaCarousel`; ninguna modificación React, Worker backend, uploads, sesiones, datos, fotos, videos, PWA offline, SW ni APK. Se auditaron referencias a estos nombres en componentes React, módulos TS, Worker, SW y HTML, sin encontrar usos actuales. **CI central PR [41503050552](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41503050552) terminó success** con TypeScript PWA/Worker, regresiones Node y build.

**Cloudflare confirmado:** Worker **402**, versión `c3fa6015-2ee1-46d1-bd17-878e81352d8c`, deployment `612d453e-e464-4c68-9042-0ccaf67245fc`, 100 % tráfico. Build del commit fuente `5101caac9fd829a10e02fcebbc70c1797cd0f5a6` success. **QA físico en Samsung PENDIENTE:** verificar sesión y álbumes, búsqueda/galerías, visor/zoom y detalles multimedia, videos, fotos sin conexión. Última versión aprobada en Samsung sigue siendo **401**, 5/5; está identificada para recuperación si fuera necesaria, pero rollback real todavía no se ha ensayado. No publicar nueva limpieza hasta revisar la prueba física 402. Restricciones GitHub: ramas sobrantes sin borrar, `main` sin reglas obligatorias de protección por plan/permisos.

## 2026-11-02 — Samsung v402: aceptación final 5/5

**Reporte real del propietario el 2026-11-02T18:47:26Z:** HAVANA CLOUD **402**, prueba en Samsung: **cinco resultados OK, ningún fallo reportado**. (1) app abre, conserva sesión y muestra álbumes; (2) vistas Lista, Grande, Mediana y Pequeña y búsqueda; (3) fotos completas, zoom, consulta de detalles y regreso; (4) video reproduce; (5) fotografías previamente disponibles sin conexión siguen abriendo en modo avión. Se califica como **aprobación física 5/5 de los escenarios comprobados**, no como auditoría integral de funcionalidad, borrado de datos o rendimiento.

**Verificación técnica realizada al recibir el resultado:** PR [#47](https://github.com/Abnernoa97/havana-nice-cloud/pull/47) fusionado a `main`, commit CSS `5101caac9fd829a10e02fcebbc70c1797cd0f5a6`; eliminación de **66 líneas y 1031 caracteres** de estilos CSS heredados de Archivos recientes, sin alterar otros módulos. Cloudflare Worker **402**, versión `c3fa6015-2ee1-46d1-bd17-878e81352d8c`, deployment `612d453e-e464-4c68-9042-0ccaf67245fc`, tráfico **100 %**; Workers build asociado al commit de código: `success`. `main` antes de este registro documental: `accdbf29231d4e3f7f554da707947771b9357619`.

**Decisión:** HAVANA CLOUD **402** se convierte en **nueva referencia estable aceptada por el propietario**. 401 se conserva como versión previa identificada para recuperación, sin prueba real de rollback. Esta actualización a la bitácora es solo Markdown; no publicar cambios ejecutables para registrar el resultado. La limpieza de ramas, workflows heredados y protección obligatoria de `main` permanecen pendientes por restricciones de GitHub. Continuar limpiezas únicamente con análisis de referencias, CI, despliegue validado y prueba Samsung posterior.

## 2026-11-02 — CSS de visor antiguo de video retirado; versión 403 publicada

**Limpieza efectiva:** [PR #48](https://github.com/Abnernoa97/havana-nice-cloud/pull/48) fusionado en el `main` oficial, commit ejecutable `36c98539e59e6c4c08ce891d8a57cf58db46d266`. Un solo archivo de aplicación, `src/style.css`, **−118 líneas, +0**, **−2108 caracteres**. Se elimina totalmente el bloque `MINIMAL VIDEO VIEWER`: estilos sin referencias `.videoViewerBackdrop`, `.videoViewer`, `.videoTapSurface`, `.minimalPlay`, `.minimalTimeline`, incluidas sus variantes móviles. Verificadas referencias ausentes en `src/main.tsx`, módulos React/TS auxiliares, Worker, SW, HTML y CSS complementarios. Verificado el CSS de `main`: blob `4aa7496fff63bd888c2ba0679e007f321a84e090`, longitud 185550 caracteres; ninguno de esos selectores permanece. El visor vigente `.mediaViewerScreen`/`.mediaCarousel` se conserva. No se modifica código JSX, Worker, SW, autenticación, sesiones, fotos, video, caché offline, APK ni datos.

**CI y producción:** prueba de PR [41504559129](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41504559129) `completed/success`; TS estricto PWA/Worker, pruebas Node y build aprobados. Cloudflare Workers build del commit `36c9853` `success`, Worker versión número **403**, versión interna `280e5218-7ae4-4aca-98e6-b0041d5b1212`, deployment `9ac7c96f-75d7-4438-b4bf-a24b5d3e0ea9` activo al **100 %**.

**Estado QA:** 403 **PENDIENTE** de prueba real Samsung. Última versión aprobada en el teléfono: **402 (5/5)**, disponible como referencia de recuperación; rollback real no probado. Deben confirmarse sesión, álbumes/vistas/búsqueda, fotos/zoom/detalles, video/controles y fotos offline. **No publicar otra limpieza funcional antes de revisar 403.** Siguen pendientes la eliminación efectiva de ramas históricas y la protección obligatoria de `main` por permisos/plan GitHub.

## 2026-11-02 — Samsung v403: aceptación final 5/5

**Reporte real del propietario, 2026-11-02T19:00:32Z:** HAVANA CLOUD **403** en Samsung, **5/5 OK**. (1) La PWA abre, mantiene sesión y muestra álbumes. (2) Vistas Lista, Grande, Mediana y Pequeña y búsqueda funcionan. (3) Fotos completas, zoom, detalles y regreso. (4) Videos a pantalla completa con controles operativos. (5) Fotos previamente guardadas abren sin conexión en modo avión. **Sin fallos reportados.** Esta aceptación corresponde solo a los cinco escenarios probados por el usuario, no es auditoría integral ni prueba de rendimiento/rollback.

**Revalidación con sistemas conectados:** PR [#48](https://github.com/Abnernoa97/havana-nice-cloud/pull/48) `merged=true`, commit de código `36c98539e59e6c4c08ce891d8a57cf58db46d266`, solo CSS `src/style.css` con **118 líneas / 2108 caracteres retirados**, antiguo visor MINIMAL VIDEO VIEWER eliminado (cinco familias CSS) y visor de pantalla completa conservado. Blob CSS vivo en `main`: `4aa7496fff63bd888c2ba0679e007f321a84e090` (185550 caracteres). Cloudflare Worker número **403**, versión `280e5218-7ae4-4aca-98e6-b0041d5b1212`, despliegue `9ac7c96f-75d7-4438-b4bf-a24b5d3e0ea9`, 100 % del tráfico. Último build del commit de código `36c98539e59e6c4c08ce891d8a57cf58db46d266` exitoso. `main` antes del registro `cb74dcdbb23f6c93df82a686fea47f07f8e00bd2`.

**Decisión:** **403 es la nueva versión estable aprobada físicamente.** Se mantiene **402** como versión anterior identificada para eventual recuperación, sin rollback real ensayado. Se registra aceptación **solo documental**, sin cambios funcionales ni despliegue. No borrar fotos, videos, caché, sesiones ni ramas. Pendientes la limpieza real de referencias GitHub heredadas y protección obligatoria de `main` por restricciones de permisos/plan. Cualquier siguiente edición ejecutable exige su propio ciclo de revisión, CI y QA Samsung.

## 2026-11-02 — Inicio Upload-First retirado; versión 404 publicada, QA Samsung pendiente

**Eliminación real, no solo desactivación:** PR [#49](https://github.com/Abnernoa97/havana-nice-cloud/pull/49) fusionado por squash a `main`, commit ejecutable `cd27498ba760f4a131660e7547b4626db32ec32d`. Se retiró el bloque antiguo de interfaz `UPLOAD-FIRST HOME` y todas sus referencias sobrantes en otros grupos CSS: 12 clases `compactShell`, `topbar`, `brandMini`, `topbarActions`, `iconTextButton`, `storageBubble`, `libraryTabs`, `librarySection`, `libraryTitle`, `cleanNotice`, `primaryInline`, `logoutModal`. **Archivo único:** `src/style.css`. Diff PR: −173 líneas / +2 líneas de reajuste de selectores compartidos; no se introdujeron declaraciones visuales nuevas. Cambio neto −2645 caracteres. CSS de `main` verificado: blob `259307e1d2f2285f7b6f30a9a0f8d50946fbc078`, 182905 caracteres y ninguna de esas 12 clases permanece.

**Análisis previo:** las clases no aparecieron en 35 archivos de código PWA, React, Worker, HTML, SW y CSS complementarios. Estilos activos `mediaViewerScreen`, `galleryHeader`, `cloudBrowser`, `folderPreview`, `galaxyProfileScreen`, `mediaCarousel`, `bottomDock` siguen presentes. **Sin cambios** a React, Worker ejecutable, Service Worker, multimedia, subida actual, autenticación, sesiones, caché offline, datos o APK.

**CI y Cloudflare:** [run 41506936811](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41506936811) `completed/success` incluyendo TypeScript PWA y Worker, pruebas Node y compilación; Cloudflare Workers build del commit `cd27498b` `success`. Worker número **404**, versión `80618062-debb-4692-90e3-5dd5fa941d24`, despliegue `dc5b92ae-33f9-47c8-a8fe-22198eff5de5`, tráfico 100 %.

**Estado:** **404 NO aprobada aún físicamente**: falta prueba Samsung (inicio/sesión, cuatro vistas/búsqueda, fotos/zoom/detalles, video/controles y fotografías guardadas sin conexión). **403 es la última estable aprobada** 5/5, referencia para eventual recuperación aunque no se ha ensayado rollback. No publicar otra revisión hasta evaluar prueba 404. Sigue pendiente eliminar ramas GitHub históricas por limitaciones de permisos y poder imponer protección obligatoria a main.

## 2026-11-02 — Samsung v404: aceptación final 5/5

**Evidencia de usuario (2026-11-02T19:10:49Z):** HAVANA CLOUD 404 pasó **5/5 pruebas reales en Samsung**, sin fallos reportados: (1) abre normalmente, conserva sesión y muestra álbumes; (2) funcionan Lista, Grande, Mediana, Pequeña y búsqueda; (3) fotos completas, zoom, detalles y navegación de regreso; (4) videos a pantalla completa y controles; (5) fotografías previamente guardadas abren sin internet en modo avión. Este resultado valida **estos escenarios**, no implica auditoría integral, prueba de subida de archivos nuevos, eliminación de datos, medición de rendimiento ni ensayo real de rollback.

**Verificación independiente de infraestructura tras recibir QA:** PR [#49](https://github.com/Abnernoa97/havana-nice-cloud/pull/49) `merged=true`, commit de código `cd27498ba760f4a131660e7547b4626db32ec32d`. Solo `src/style.css`, eliminados **173 renglones** obsoletos y reajustadas 2 líneas de selectores compartidos, reducción neta **2645 caracteres**; 12 clases legacy de antigua pantalla `UPLOAD-FIRST HOME` ya ausentes del CSS productivo (blob `259307e1d2f2285f7b6f30a9a0f8d50946fbc078`, longitud 182905 caracteres). Cloudflare **Worker 404**, versión `80618062-debb-4692-90e3-5dd5fa941d24`, deployment `dc5b92ae-33f9-47c8-a8fe-22198eff5de5`, **100 % tráfico**, build `success` correspondiente al commit de código `cd27498ba760f4a131660e7547b4626db32ec32d`. `main` previo a registro documental `883aa31a2b26f6eecb1b4cca8f5055890dce3681`.

**Decisión:** **404 es la nueva referencia estable aprobada físicamente**. Se conserva **403** identificada como versión anterior para eventual recuperación, pero un rollback real sigue sin probarse. Registrar aceptación **solo en bitácora**, sin código funcional, cambios de deploy, eliminación de ramas, caché, sesiones, fotos, videos, APK o datos. Mantener pendientes limpieza de ramas GitHub y protección obligatoria `main` (plan/permisos); todo nuevo cambio seguirá ciclo revisión de referencias → CI → deploy verificado → QA física Samsung.

## 2026-11-02 — Limpieza de perfil antiguo CSS; versión 405 publicada, QA Samsung pendiente

**Código eliminado realmente:** PR [#50](https://github.com/Abnernoa97/havana-nice-cloud/pull/50) fusionado en `main` al commit ejecutable `f7173df2b446bb4eb96e3016327e33a732011581`. Solo cambia `src/style.css` (−223 líneas, +0; −3640 caracteres). Se retiran 17 clases sin usos en PWA, Worker, SW ni HTML: `profileHeader`, `profileStats`, `generalUsage`, `usageLabels`, `profileAccountsTitle`, `accountUsageTop`, `accountUsageBottom`, `usageTrack`, `usageFill`, `profileAccounts`, `accountUsageList`, `accountUsageRow`, `accountTrack`, `addDriveButton`, `profileFooterActions`, `logoutText`, `compactProfileHeader`, incluidas sus reglas móviles. Se conservan tal cual los estilos **activos** `profileScreen`, `profileContent`, `profileTextAction`; también el perfil Samsung nuevo `galaxyProfileScreen` y visor `mediaCarousel`. CSS verificado en `main`: blob `11c48dd08afb38f1974d6afae540fccf1e866603`, **179265 caracteres**; no queda selector muerto de estos 17.

**Pruebas técnicas:** CI GitHub [41508693924](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41508693924) `completed/success`, incluyendo TypeScript de PWA/Worker, regresiones y compilación sin deploy. Build de Cloudflare del commit `f7173df2b446bb4eb96e3016327e33a732011581` `success`. Publicación Cloudflare Worker número **405**, versión `c156a213-8288-4f12-b1f0-0e8d78ae8df9`, deployment `168c9149-3558-4c52-992d-191156d68829`, 100 % tráfico.

**Estado operativo:** La versión **404 sigue siendo la última aprobada físicamente** en Samsung (5/5), identificada como referencia de recuperación; rollback real todavía no se ha probado. Versión **405 PENDIENTE QA físico**: sesión/perfil, álbumes y cuatro vistas/búsqueda, fotos con zoom/detalles, video/controles y fotos previamente guardadas en modo avión. No se modificaron React/Worker, subida, fotos, caché offline, sesiones, datos ni APK. No publicar más cambios funcionales hasta recibir y revisar prueba 405. Persisten ramas históricas y la protección obligatoria de `main` pendiente por limitaciones GitHub.

## 2026-11-02 — Samsung v405: aceptación final 5/5

**Reporte real del propietario (2026-11-02T19:25:18Z):** HAVANA CLOUD **405** probado en Samsung: **5/5 OK, sin fallos reportados**. (1) Inicio normal, sesión conservada y **Perfil Samsung visible y regreso correcto**; (2) álbumes, cuatro vistas Lista/Grande/Mediana/Pequeña y búsqueda; (3) fotos completas, zoom, detalles y regresar; (4) videos a pantalla completa y sus controles; (5) fotos guardadas previamente siguen abriendo en modo avión. Este resultado acredita los cinco escenarios reportados, no todas las funciones de la aplicación ni una prueba de rendimiento o rollback.

**Verificación conectada posterior al reporte:** PR [#50](https://github.com/Abnernoa97/havana-nice-cloud/pull/50) fusionado, commit de código `f7173df2b446bb4eb96e3016327e33a732011581`, único archivo `src/style.css` (−223 líneas y 3640 caracteres); 17 familias de selectores del perfil obsoleto ausentes del CSS vivo. Preservadas clases funcionales `profileScreen`, `profileContent`, `profileTextAction` y `galaxyProfileScreen`. CSS de `main` blob `11c48dd08afb38f1974d6afae540fccf1e866603`, 179265 caracteres. GitHub `main` anterior a este registro `88a10447a123101fc6d21fa279bae382d4b7dfdb`.

**Verificación Cloudflare:** Workers build `success` del commit de código `f7173df2b446bb4eb96e3016327e33a732011581`; Worker **405**, versión `c156a213-8288-4f12-b1f0-0e8d78ae8df9`, deployment `168c9149-3558-4c52-992d-191156d68829`, tráfico **100 %**.

**Decisión:** **HAVANA CLOUD 405 pasa a ser la nueva referencia estable aprobada físicamente**. La 404 sigue identificada como anterior para recuperación, sin ensayo real de rollback. Se registra **solo en bitácora Markdown**, sin cambios funcionales, publicación adicional ni borrado de caché, medios, datos, sesiones o ramas. Ramas antiguas y protección obligatoria de `main` siguen pendientes por permisos/plan. No continuar limpieza ejecutable sin su propio ciclo de referencia, CI, deploy y QA Samsung.

## 2026-11-02 — Cabecera de explorador heredado retirada; Worker 406 publicado, QA Samsung pendiente

**Limpieza física y aislada:** PR [#51](https://github.com/Abnernoa97/havana-nice-cloud/pull/51) fusionado a `main` con commit de código `b16d85e3f5e1392eadc1f5b4a80703f11c110eb0`. Archivo único `src/style.css`: **−165 líneas y +2 líneas** (reorganizan selectores compartidos, sin declaraciones nuevas); reducción neta de **2446 caracteres**, longitud resultante **176819**. Retirados los doce selectores antiguos `cloudTopbar`, `cloudBrand`, `cloudTopActions`, `installMini`, `browserHeader`, `browserPath`, `backFolder`, `itemCount`, `browserContents`, `folderCard`, `folderGlyph`, `folderChevron`, y sus residuos responsive/de paleta. Auditoría previa de referencias en **35 archivos** TS/TSX, Worker, SW, HTML y CSS complementarios sin usos de estos nombres; eliminación total verificada en CSS blob `f8e6a3335faa90e64a3a5a637add93f4d48689e4`. Se preservaron estilos actuales `cloudBrowser`, `mediaInfo`, `hiddenUploadInput`, `fabMenu`, `floatingStatus`, `galleryHeader`, `mediaViewerScreen`, `galaxyProfileScreen`, entre otros.

**Verificación de calidad:** CI GitHub [41511329085](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41511329085) `completed/success` (TypeScript estricto PWA/Worker, regresiones Node y build). Cloudflare build de commit `b16d85e3f5e1392eadc1f5b4a80703f11c110eb0` `success`. Worker número **406**, versión `27594ccd-f5e4-4f03-9f69-72ea100a81c7`, deployment `4bee75d9-6991-415b-bc50-e59afe8eceb3` con tráfico **100 %**.

**Pendiente de prueba física:** HAVANA CLOUD **406** aún **NO está aprobada en Samsung**. Última referencia estable: **405** (5/5), identificada para recuperación; rollback real no ensayado. Comprobar sesión/perfil, álbumes y cuatro vistas/búsqueda, fotografías/zoom/detalles, reproducción y controles de video, fotografías previamente guardadas sin internet. No tocar fotos, videos, caché, sesiones, datos, app original ni APK; no publicar otra limpieza antes de la aceptación 406. Continúa pendiente eliminación efectiva de ramas sobrantes GitHub y protección obligatoria de main por restricciones de permisos/plan.

## 2026-11-02 — Samsung v406: aceptación final 5/5 y balance de limpieza

**Evidencia de usuario (2026-11-02T19:48:57Z):** propietario informa “Todo bien, los 5 bien” para la **versión 406** tras la instrucción física de comprobar: (1) sesión/álbumes/navegación; (2) vistas Lista, Grande, Mediana y Pequeña y búsqueda; (3) fotos, zoom, detalles y retorno; (4) videos a pantalla completa y controles; (5) fotos previamente guardadas en modo avión. **5/5 OK reportados, ningún fallo referido.** Alcance: estos cinco escenarios, no prueba universal ni rollback.

**Verificación conectada:** [PR #51](https://github.com/Abnernoa97/havana-nice-cloud/pull/51) fusionado a `main` en commit `b16d85e3f5e1392eadc1f5b4a80703f11c110eb0`, y CI [41511329085](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41511329085) `completed/success`. Cloudflare Workers versión número **406**, id `27594ccd-f5e4-4f03-9f69-72ea100a81c7`, deployment `4bee75d9-6991-415b-bc50-e59afe8eceb3` activo al **100 %**, build `success` del commit indicado. `main` justo antes de este registro `437866ac1317586d853b41c1424797bd2dc665b8`.

**Balance preciso de limpiezas de código productivo 397–406:** nueve PR CSS [#41](https://github.com/Abnernoa97/havana-nice-cloud/pull/41), [#44–#51](https://github.com/Abnernoa97/havana-nice-cloud/pulls?q=is%3Apr+is%3Amerged+CSS) con **1 644 líneas CSS retiradas y 97 líneas añadidas/reordenadas** (saldo de **−1 547 líneas**) en `src/style.css`. Comparación exacta de la versión anterior al PR #41 (commit `9e22460751a4de7e3b85aca8096752e1372eb14d`) con `main` actual: **206 833 a 176 819 caracteres**, reducción neta **30 014 caracteres / 14,5 %**; **10 833 a 9 286 líneas**. PR #42 añade limpieza puntual TS de cuatro líneas modificadas (4 eliminadas / 4 añadidas); PR #43 instaló CI central PR, sin desplegar código PWA. Las versiones 397–406 se contrastaron con QA físico tras cada publicación, y la 406 queda **aprobada**, nueva referencia estable. La versión 405 permanece identificada como anterior para recuperación (rollback real no ensayado).

**Pendiente y límites de “una sola línea”:** `main` es el tronco productivo único, pero se verificaron **81 ramas GitHub incluidas `main` (80 adicionales)**, además de **16 PR abiertos históricos**. Las ramas/PR no han sido borrados ni cerrados en este balance; el proyecto **no está totalmente depurado**, aunque los selectores CSS retirados sí están ausentes del código productivo. La CI existe, pero protección obligatoria de `main` no impuesta por permisos/plan privado. Falta auditoría profunda del código TS/TSX, Worker, caché/sincronización, dependencias, assets y ramas; no borrar ramas experimentales sin estudiar diferencias exclusivas, especialmente pilotos Android/Local First. Sin alteraciones a medios almacenados, sesión, caché ni APK en esta aceptación. Este commit **solo documental** no debe disparar deploy.

## 2026-11-02 — Auditoría completa de las 80 ramas; sin eliminación

**Solicitud del propietario:** comenzar a limpiar las ramas sobrantes (tras aprobación 5/5 de HAVANA CLOUD 406). Auditoría de **las 80 ramas adicionales**, comparadas individualmente con `main`. Resultado: **42 ancestros `ahead_by=0`**, **11 con PR ya fusionado vía squash**, **15 ramas vinculadas a 16 PR abiertos con commits propios**, **12 ramas divergentes sin PR abierto con commits propios**. Referencia exacta y listas nominativas en [02-RAMAS-PRS-Y-WORKFLOWS.md](02-RAMAS-PRS-Y-WORKFLOWS.md), sección **CORTE ACTUAL 2026-11-02**.

**Alcance realizado:** identificación, clasificación, comprobación del origen y registro en el plan; **0 ramas borradas, 0 PR cerrados, 0 refs movidas**. No hay operación de borrado de rama en la conexión GitHub actual. Intento previo de GitHub Actions de poda (run `41495528549`) rechazado `403` antes de borrar nada; no se repite. **El repositorio sigue con 81 ramas incluyendo main**. 42+11 son candidatas prioritarias a validar referencias y recuperar capacidad para eliminar; NO se declara la eliminación terminada.

**Protecciones:** HAVANA CLOUD Worker 406 en Cloudflare y `main` productivo, fotografías, videos, sesión, offline, APK y PWA **sin cambios ejecutables** durante esta auditoría. Documento en `main` exclusivamente Markdown; el despliegue productivo no debe cambiar.

## 2026-11-02 — GitHub Actions habilitado y 11 ramas temporales eliminadas de verdad

**Solicitud del propietario:** reproducir la configuración efectiva de eliminación de ramas utilizada con éxito en AbnerOS/ZUNZÚN, sin GitHub App privada, API nueva, token personal ni Work. Inspección comparativa GitHub: los cuatro proyectos del propietario tienen permisos administrativos y admiten Actions; AbnerOS ejecutó podas efectivas [run 38818564626](https://github.com/Abnernoa97/AbnerOS/actions/runs/38818564626), [38818885669](https://github.com/Abnernoa97/AbnerOS/actions/runs/38818885669) y [39855701366](https://github.com/Abnernoa97/AbnerOS/actions/runs/39855701366) con `GITHUB_TOKEN` y `contents: write`.

**HAVANA CLOUD:** diagnóstico en rama aislada `maintenance/prune-havana-cloud-merged-20261102`; primer intento [#41523084127](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41523084127) comprobó acceso al repo, `main`, ref de mantenimiento, pero falló en la prueba de PR debido a la expresión de salida `--jq` aplicada a una lista. Corrección y repetición [#41523223825](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41523223825): **4/4 PASS**. Token automático declarado `contents: write`, `pull-requests: read`. El error histórico 403 ([run 41495528549](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41495528549)) no se reprodujo; su causa histórica no ha sido probada definitivamente.

**Borrado con controles:** simulación piloto [#41523495311](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41523495311) aprobada y borrado efectivo [#41523612476](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41523612476) de la rama fusionada PR #51; simulación de otras diez [#41523943231](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41523943231) aprobada y eliminación efectiva [#41524049933](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41524049933), diez confirmaciones de GitHub. Antes de borrar, control de SHA actual de `main`, HEAD inmutable esperado de cada rama, PR fusionado hacia `main`, no protección, no referencias en PR abiertos ni en releases. Verificada ausencia de las once refs en inventario de GitHub y **70 ramas en total** (antes 81). Sin cerrar los 16 PR abiertos.

**Verificación productiva:** `main` sin cambios ejecutables, Worker HAVANA CLOUD **406** `27594ccd-f5e4-4f03-9f69-72ea100a81c7` y despliegue 100 %, build de código `b16d85e3f5e1392eadc1f5b4a80703f11c110eb0` success. No cambio de APK ni manipulación de multimedia, caché o cuentas. Solo documentos del Plan Maestro añadidos después en `main`.

**Pendientes:** rama de mantenimiento temporal todavía presente, 41 ramas históricas antecesoras que requieren control adicional, 15 heads de 16 PR abiertos y 12 ramas divergentes sin PR abierto que requieren análisis individual. No eliminar estas 27 ramas de trabajo ni la rama de mantenimiento por inercia. Inventario y evidencia detallada en [02-RAMAS-PRS-Y-WORKFLOWS.md](02-RAMAS-PRS-Y-WORKFLOWS.md).

## 2026-11-02 — Segunda poda histórica: 11 ramas ancestrales retiradas, total 22/81

**Autorización:** usuario respondió “Adelante” para auditar y retirar las **41 ramas ancestrales** restantes sin afectar la versión 406. **Hallazgo de seguridad:** las 41 son ancestros de main (`ahead_by=0`), pero 22 siguen nombradas como disparadores en workflows vigentes; adicionalmente se conservaron ocho backups/nombres históricos de producto y la antigua referencia de puente V2, para auditoría de dependencias externas. **No se eliminaron esas 30 ramas.**

**Lote seguro ejecutado:** once referencias históricas de funcionalidades ya integradas y sin dependencias conocidas de PR abiertos, releases o workflows en `main`: `android-hevc-fallback-20261007`, `downloads-20261007`, `drive-auto-sync-20261007`, `drive-full-sync-20261007`, `drive-sync-fast-blocks-20261007`, `drive-sync-list-fix-20261007`, `profile-trash-20261007`, `trash-gallery-parity-20261007`, `trash-viewer-speed-20261007`, `video-diagnostics-20261007`, `viewer-oneui-polish-20261007`. Antes de cada eliminación se verificó SHA fijo del head, `ahead_by=0`, no protección y `main` inmutable. [Simulación #41526408297](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41526408297) exitosa 11/11. [Eliminación real #41526544174](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41526544174) `completed/success` con 11 registros `DELETE_CONFIRMED`. Comprobación externa de API: **59 ramas en total** y ninguna de las once sigue presente, **16 PR abiertos** conservados.

**Acumulado de podas reales:** del inicio **81 ramas** a **59 ramas**, **22 eliminadas**. Conservadas en este corte: 30 ramas ancestrales pendientes de workflow/backup/puente externo, 15 ramas con PR abiertos, 12 divergentes sin PR y 1 rama temporal de mantenimiento, más `main`. Registro completo de SHA y controles en [02-RAMAS-PRS-Y-WORKFLOWS.md](02-RAMAS-PRS-Y-WORKFLOWS.md).

**Producción intacta:** `main` funcional anterior a docs `eab8104a4686108ea56b50d26062e201a5699ba3`; Cloudflare Worker 406 `27594ccd-f5e4-4f03-9f69-72ea100a81c7` continúa con tráfico 100 %; sin cambios a multimedia, caché, cuentas, PWA o APK. Documentación exclusiva en Markdown, sin nuevo deploy.

## 2026-11-02 — PR #52: retirar CI histórica 05.06 redundante y borrar 2 ramas; 58 quedan

**Auditoría individual de 25 workflows:** 22 estaban configurados para ramas históricas y solo uno, el `local-first-minimal-release-ci.yml`, replicaba íntegramente sus controles funcionales ejecutables dentro del CI principal (Local First minimal test, build, Worker TypeScript); otros incluyen aserciones y casos únicos por fase, por lo que se dejaron intactos. Dos workflows Android permanecen sin cambio.

**Ejecución verificada:** PR [#52](https://github.com/Abnernoa97/havana-nice-cloud/pull/52), commit `44bbcd3476e12572c3272b7c2f9c54308f4301a1`, eliminó únicamente `.github/workflows/local-first-minimal-release-ci.yml` (19 líneas). CI [#41528132304](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41528132304) exitosa (tipos, regresiones, build). Las mismas pruebas útiles siguen ejecutándose en el CI central; no se borró ningún archivo de pruebas. Flujo de mantenimiento: simulación [#41528509387](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41528509387) y eliminación real [#41528625758](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41528625758) exitosas de dos ramas exactas, verificadas tras el borrado: `release-local-first-minimal-05-06` y `cleanup/havana-cloud-retire-redundant-localfirst-05-06-ci-20261102`.

**Resultado GitHub:** **58 ramas actuales de 81 iniciales**, **23 ramas realmente eliminadas**; **24 workflows actuales de 25**; **16 PR abiertos** preservados. **21 workflows especiales históricos** quedan pendientes de una auditoría de cobertura/obsolescencia más profunda. Documento 02 incluye lista y evidencia.

**Verificación Cloudflare:** Worker **406**, id `27594ccd-f5e4-4f03-9f69-72ea100a81c7`, 100 % de tráfico; no se emitió versión nueva a raíz del PR de workflow. Las cuentas, caché, multimedia, Android y PWA permanecen sin modificaciones ejecutables.

## 2026-11-02 — Auditoría de 21 workflows: 15 suites consolidadas, 4 YAML retirados; 54 ramas

**Alcance:** todos los 21 workflows históricos inspeccionados por triggers y pruebas, contra los 21 archivos de pruebas presentes y el CI central; se excluyen de esta cuenta el CI central existente y los dos workflows Android. No son publicaciones sino pruebas automatizadas históricas. Se propuso ampliar exclusivamente el CI central PWA+Worker (`havana-cloud-main-ci.yml`), sin modificar runtime.

**Pruebas:** primer [ensayo de ampliación #41530536528](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41530536528): 34 pruebas pasan, 1 prueba de video en `tests/native-video-cache-recovery.test.mjs` falla porque una aserción estructural busca un antiguo handler de `src/main.tsx` que ya no existe; no se modificó la aplicación ni se afirmó que el reproductor fallara. Ese caso se dejó fuera del CI unificado y se preservó su workflow pendiente de refactor/QA nativo. La [repetición #41531067375](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41531067375) pasó los dos jobs. [PR #53](https://github.com/Abnernoa97/havana-nice-cloud/pull/53) *squash* `3d3eb1d34b5ba50eeeb952735599cede19c65419`, añadido un job de 15 suites sintéticas al CI central, y mantiene job original sin cambios; 18 suites de archivos de tests diferentes en el CI (3 previas + 15 nuevas).

**Depuración controlada:** los workflows `local-first-catalog-etag-fallback-06-10-ci.yml`, `local-first-drive-idle-06-08-ci.yml`, `local-first-etag-response-06-09-ci.yml`, `local-first-native-upload-baseline-ci.yml` contienen solamente combinaciones de esos tests+build+Worker TS, sin validaciones exclusivas. Se eliminó únicamente su YAML (108 líneas) mediante [PR #54](https://github.com/Abnernoa97/havana-nice-cloud/pull/54), *squash* `6757c3ceedb77bfa94610f3379535c77cb90441b`, con los dos jobs aprobados en [#41531478123](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41531478123). No se borraron las pruebas ni otro código.

**Ramas correspondientes:** simulación previa [#41531910882](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41531910882) verde 6/6; eliminación real [#41532054906](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41532054906) seis `DELETE_CONFIRMED`: cuatro ramas originales ya ancestros y sin YAML, y las dos ramas temporales de PR53/PR54. Recuento: de 81 a **54 ramas** (27 eliminadas realmente). **20 workflows** actuales, 17 históricos retenidos, 1 CI PWA/Worker, 2 Android. 16 PR abiertos preservados.

**Producción:** HAVANA CLOUD Worker **406** id `27594ccd-f5e4-4f03-9f69-72ea100a81c7` al 100 %, ningún despliegue de código nuevo. Ninguna edición de APK, PWA runtime, Worker, caché, media, archivos Drive, sesiones o datos. Para las 17 restantes, conservar hasta probar migración de sus aserciones exclusivas y revisión de Android; no borrar masivamente.

**Matriz completa y las seis referencias borradas con SHA:** [02-RAMAS-PRS-Y-WORKFLOWS.md](02-RAMAS-PRS-Y-WORKFLOWS.md), sección “Auditoría de los 21 workflows”.


## 2026-11-02 — 3 PR de depuración adicionales (#55–57) y 10 workflows actuales

**PR #55:** [retiro de ocho workflows históricos](https://github.com/Abnernoa97/havana-nice-cloud/pull/55). Tras comprobar cobertura en el gate central y la diferencia exacta de **8 YAML eliminados, 497 líneas menos**, resultado [CI #41533459253](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41533459253) success, integrado por squash `89cfec6fe34fc8e37c92b1d31925c5178a67d553`. Sin editar `src/`, `worker/`, `public/`, `android/` ni `tests/`.

**PR #56:** [recuperación sintética de caché nativa en CI central](https://github.com/Abnernoa97/havana-nice-cloud/pull/56). El primer ensayo [CI #41533884701](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41533884701) falló en una aserción por buscar `if (isVideo && window.HavanaNativeMedia?.isAvailable?.())` exacto, sin la guarda adicional del visor web actual. Se corrigió **solo el localizador de la prueba** para reconocer la guarda ya existente; código funcional intacto. [CI #41534182041](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41534182041) aprobó los 2 jobs. Se retira el YAML temporal `native-video-cache-recovery-ci.yml`, se conserva su prueba en el gate central y se integra por squash `8cb9a91e8b3e0840a5ef2442643eb68238ecc642`.

**PR #57:** [retirada del APK diagnóstico temporal](https://github.com/Abnernoa97/havana-nice-cloud/pull/57). El workflow buscaba 1.1.10 mientras `android/build-media3-apk.sh` actualmente genera 1.1.15; se mantuvo el flujo oficial `android-apk.yml`. [CI #41534510363](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41534510363) éxito, commit squash `a37a4d10590ab69dd53513b3878b5c135009659a`. Los archivos y APK ya publicados no se alteran.

**Balance GitHub comprobado antes de esta actualización:** **57 ramas** (54 antes de los 3 heads temporales #55–57); **16 PR abiertos draft** sin cambios; **10 workflows** de los que uno es el gate central y otro publica el APK oficial. No se elimina por ahora ninguna de las 3 ramas temporales de estos PRs; faltan controles finales de referencias y eliminación con SHA exacto. Este plan se edita en una rama adicional temporal, pendiente de resolución después del merge.

## 2026-11-02 — Identificación de despliegue 407 y corrección del filtro Cloudflare

**Hallazgo verificado con API de Cloudflare:** Workers Builds generó build `878e0b85-9da2-47fe-a21c-aae0fba81dde`, resultado success, disparado por evento push `main` sobre el commit `8cb9a91e8b3e0840a5ef2442643eb68238ecc642`. Version Worker 407 = `926b0b17-abcc-4233-9744-86602ef96520`, Deployment `12316327-217c-46ca-a74b-3c6fcb14e540`, 2026-11-02T22:06:47.556Z, tráfico 100 %; anterior 406 `27594ccd-f5e4-4f03-9f69-72ea100a81c7`, último Samsung QA 5/5. El cambio `tests/native-video-cache-recovery.test.mjs` bastó para publicar aunque no se hubiera tocado código ejecutable. **No afirmar que la 407 tiene QA físico.**

**Corrección efectuada:** API PATCH solo del trigger `28f4eccd-9e0d-4f35-8589-fa1b27664950`, agregando `tests/*` a `path_excludes` de Workers Builds. La lectura posterior GET confirmó:
`branch_includes=["main"]`, `path_includes=["*"]`,
`path_excludes=["00-PLAN-MAESTRO-HAVANA-CLOUD/*",".github/*","*.md","tests/*"]`,
`modified_on=2026-11-02T22:30:51.032Z`.
Se verificó que después de PATCH el último deployment continuaba siendo 407; **ninguna versión nueva generada por el ajuste de filtro**. El filtro solo evita publicación cuando los cambios consisten exclusivamente en paths excluidos. GitHub `main.protected=false` aún permanece sin resolver; no se modifica visibilidad ni se contrata plan.

**Criterios pendientes:** (a) push de prueba exclusivamente `tests/`, confirmar build omitido sin desplegar; (b) confirmar que cambios ejecutables sigan permitidos bajo la política de publicación correspondiente; (c) conciliación y cierre solo de hitos G00/G02 si se cumplen íntegramente criterios de rollback/protección; (d) QA físico Samsung de 407. **NATIVO LAB reservado al último tramo.**

**Alcance:** solo configuración del filtro de CI/CD en Cloudflare y cambios documentales del Plan Maestro. No modificación de medios, contraseñas, OAuth, cuentas, caché, Worker funcional, PWA, Android oficial o Google Drive.

## 2026-11-02 — PR #59: ensayo real de ruta `tests/*` sin despliegue

**Ensayo acotado:** [PR #59](https://github.com/Abnernoa97/havana-nice-cloud/pull/59) añadió una línea de comentario a `tests/native-video-cache-recovery.test.mjs`; 0 cambios funcionales, 0 aserciones alteradas, 0 archivos adicionales. [GitHub CI #41538814007](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41538814007) ambos jobs success. Tras merge `1b9dd9f4b26eb6e6195c4a7487dfefff9a9e1332`, API Cloudflare confirmó que la última compilación siguió siendo `878e0b85-9da2-47fe-a21c-aae0fba81dde` y último deployment Worker 407 `12316327-217c-46ca-a74b-3c6fcb14e540`. **Compuerta de exclusión `tests/*` validada con un push real.** Todavía no se ensayó un cambio de código funcional deliberado, que sí se espera active build.

## 2026-11-02 — PR #60: consolidadas cuotas y seguridad de monitor; quedan ocho workflows

**Trabajo realizado:** [PR #60](https://github.com/Abnernoa97/havana-nice-cloud/pull/60). El workflow experimental `account-quota-etag-ci.yml` validaba idempotencia, fuente de cuotas y lógica antigua ETag; `cloudflare-monitor-ci.yml` aseguraba auth, Same Origin y secreto no expuesto. Unidad y compilación ya corrían en CI central. Sus guardas de fuente se preservaron en `tests/cloudflare-core-contracts.test.mjs`, adaptando el ETag al helper actual `clientHasCurrentCatalogVersion`. Se añadieron 2 tests de contrato (1 archivo nuevo) al gate central y eliminaron 2 YAML antiguos; no se editó runtime. [CI #41539260279](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41539260279) 2/2 jobs success. Main squash `b78e2cde9b034be0a5b9dc13fdffa7f25c7742ba`. Resultado: **8 workflows exactos** (CI PWA/Worker, Android APK oficial y seis experimentales históricos). 16 PR draft originales permanecen sin tocar.

## 2026-11-02 — Verificación y retirada de seis referencias de PR #55–60

**Procedimiento reutilizado de mantenimiento aislado:** se añadió temporalmente un workflow únicamente a rama `maintenance/prune-havana-cloud-merged-20261102` (NO a `main`); permisos de GitHub solo para API refs. Simulación [#41539724811](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41539724811) aprobó 6/6 `VERIFIED`, `DRY_RUN_OK`; no borró ninguna rama. Luego mismo YAML pasó de `DELETE_ENABLED=no` a `yes`, sin otros cambios, y la ejecución [#41539812668](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41539812668) registró seis `DELETE_CONFIRMED`:
- `cleanup/havana-cloud-retire-duplicated-workflows-20261102` (#55)
- `cleanup/havana-cloud-integrate-native-video-cache-ci-20261102` (#56)
- `cleanup/havana-cloud-retire-outdated-diagnostic-apk-20261102` (#57)
- `maintenance/havana-cloud-master-plan-live-sync-20261102` (#58)
- `maintenance/havana-cloud-test-path-exclusion-20261102` (#59)
- `cleanup/havana-cloud-fold-quota-monitor-gates-20261102` (#60).

Verificación posterior de GitHub API: las seis referencias ausentes y **54 ramas totales**, después de 60. El commit `main` no cambió durante esa poda, permaneció `b78e2cde9b034be0a5b9dc13fdffa7f25c7742ba`. **No se borraron backups, Nativo Lab, tags, releases, PR abiertos ni código ejecutable.** Esta actualización documental usa una rama temporal adicional que debe cerrarse/retirarse después de merge. El objetivo 1 tronco continúa abierto por ramas históricas, no confundir 54 referencias con 54 aplicaciones.


## 2026-11-02 · Poda controlada de 11 ramas ancestrales: 54 → 43

**Objetivo:** simplificar el árbol sin tocar código, datos, releases ni propuestas abiertas. Se revisaron 53 referencias secundarias con `compare main...branch`. Se distinguieron ramas divergentes con trabajo propio y ancestros ya integrados. De los ancestros, se excluyeron los que aún tienen un PR activo, disparan workflow, son backups, están ligados a releases o funcionan como hitos históricos reservados.

**11 referencias seleccionadas:** `experimental-cloudflare-usage-monitor`, `experimental-idempotent-google-quota-refresh`, `experimental-local-first-phase-01`, `experimental-local-first-phase-02`, `experimental-local-first-phase-03`, `experimental-local-first-phase-04`, `experimental-local-first-phase-05-01`, `experimental-local-first-phase-05-02`, `experimental-video-cache-one-file-recovery`, `experimental-vivo-specific-web-video-probe-20261012`, `experimental-local-first-viewer-no-black-gap`. SHA exactos disponibles en [02-RAMAS-PRS-Y-WORKFLOWS.md](02-RAMAS-PRS-Y-WORKFLOWS.md).

**Control automatizado aislado:** workflow privado de mantenimiento `havana-cloud-prune-11-ancestor-refs-20261102.yml` se creó **solo** en la rama de mantenimiento existente `maintenance/prune-havana-cloud-merged-20261102`, jamás en `main`. Por cada nombre validó SHA intacta, `ahead_by=0` respecto a SHA `main` fija, ausencia de PR abiertos head/base, releases (por target nombre/SHA), workflows actuales y protección. La lista de workflows en main fue revisada por el propio script (8/8); si faltaba alguno, no podía continuar.

**Dry-run:** [GitHub Actions #41542283401](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41542283401) resultado `success`, 11 líneas `VERIFIED_SAFE`, `ALL_11_VERIFIED_SAFE`, `DRY_RUN_OK: nothing deleted`.

**Eliminación:** después de la simulación solo se cambió `DELETE_ENABLED=no` a `yes` en la rama aislada. [GitHub Actions #41542390583](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41542390583) `success`, exactamente **11 `DELETE_CONFIRMED`**, reconsultando cada referencia. GitHub después devolvió **43 ramas totales** y **16 PR abiertos**. `main` permaneció en SHA `39d3eeed509ecd402b260f0ae2696f1bb4313aad`. **NATIVO LAB #39, backups, APK oficial y datos permanecen intocados.**

**Próxima fase:** revisión semántica de nueve ramas divergentes sin enlace directo, luego trabajos exclusivos de los PR y las seis ramas usadas por workflows aún presentes. El objetivo sigue siendo un único `main`, pero no se borran por cumplir una cuota de ramas. El presente documento se escribe en una rama temporal nueva, pendiente de fusión/poda.


## 2026-11-02 · Auditoría semántica de nueve ramas divergentes, una eliminación segura

**Comparación:** las nueve ramas sin PR ni workflow directo fueron inspeccionadas mediante GitHub `compare/main...head` para conocer su cantidad de commits exclusivos, archivos diferentes y posibles funciones aún no incorporadas. Se revisó contenido seleccionado de `wrangler.jsonc`, `package.json`, `android/app/build.gradle`, `worker/index.ts`, `src/SemanticSearch.tsx`, `src/semantic-search.worker.ts`, `docs/WEB_VIDEO_COMPATIBLE_VARIANT.md`, `src/video-compatible-link.ts`, `src/gallery-navigation-index.ts` y tests de fluidez.

**Resultado:** ocho ramas fueron **preservadas** porque sus diferencias pueden representar funciones útiles, riesgos de compatibilidad o pruebas aún no portadas. Sus nombres y acciones específicas constan en 02-RAMAS-PRS-Y-WORKFLOWS.md. En particular, el video compatible necesita una copia H.264 creada deliberadamente y no implica transcoding en Workers; el índice híbrido es solo en memoria y requiere QA de catálogo y caché. La rama de auditoría One UI antigua contiene CSS y scripts de QA que no se mezclan con `main` sin aceptación visual.

**Única eliminación justificada:** `create-folder-oneui-20261007`. Su código único final se limitaba a un `wrangler.jsonc` antiguo y no contenía código nuevo de diseño One UI, PWA, Android o Worker. Su `compatibility_date` anterior y su falta de exports/bindings modernos fueron reemplazados en `main`, cuyo runtime se mantuvo intacto. Se verificaron SHA `6b6d83d43b49f593fb1ddf6f98d82959168d06a7`, diferencia de un único archivo, ocho workflows y 16 PR, releases y objetivo `main` fijo `a35733fc427861581be6f37eb09e358a64fd101e`.

**Evidencia:** dry-run [#41543819408](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41543819408) `success` y `DRY_RUN_OK`; ejecución definitiva [#41543910513](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41543910513) `success`, `DELETE_CONFIRMED`; reconsulta de GitHub confirmó **42 ramas** y la SHA intacta de `main`. No se editaron fuentes de la app, Worker, sesiones, caché, medios, credenciales ni APK.

**Regla de continuidad:** no fusionar, retirar ni cerrar las ocho ramas aún divergentes por simple antigüedad. Priorizar comparación de contratos/historial de cambios, pruebas automatizadas y QA físico cuando impacten la PWA/Android. Documentación actualizada en una rama temporal que debe retirarse tras integrar.

## 2026-11-02 · Auditoría completa de 16 PR abiertos: 8 archivados y 8 activos

**Punto de inicio:** 16 PR abiertos, todos draft, y 42 ramas. Se leyeron descripción, base/head, archivos modificados y dependencias en GitHub. Se clasificaron 10 propuestas Local First (#19–28) y 6 propuestas independientes: #39, #36, #35, #34, #17 y #14. Ninguna se había integrado a producción por aprobar esta limpieza.

**Prueba concreta:** PR #26 y PR #27 comparten exactamente head SHA `2a52870133df42078bbb9100fc02e50049102680`; su diferencia es la base. Las ramas de #19–24 son ancestros directos de #27 (comparación `behind_by=0`). La rama #25 tiene una corrección exclusiva **solo de workflow** `fetch-depth: 0`, commit `70234de9f96b46ea42c05b466d490cb5f85f59bb`. Se inspeccionó el parche exacto, no hay cambio de código funcional adicional; se conserva el commit/branch y se dejó [nota de integración en PR #27](https://github.com/Abnernoa97/havana-nice-cloud/pull/27) para no perder la corrección del checkout.

**Acciones reales:** se añadieron comentarios individuales y se cerraron administrativamente **#19, #20, #21, #22, #23, #24, #25, #26** como `superseded by #27` con `merged=false`. Todos siguen consultables y son reabribles, sin eliminar un solo ref, tag o release. GitHub confirmó que los ocho restantes **#39, #36, #35, #34, #28, #27, #17, #14** siguen **`draft=true`**. La rama de integración y la de staging no cambiaron; las ramas de fases siguen en GitHub.

**No realizado:** ningún merge de código funcional, ninguna publicación PWA, APK, Cloudflare/Worker, cambios Google Drive, recuperación cache, sesiones, imágenes, videos, ni poda de ramas. Esto es orden administrativo/documentación y no significa que Local First esté verificado físicamente. 234 casillas permanecen idénticas.

**Siguiente criterio:** auditar funcionalmente las ocho propuestas restantes comparándolas con la PWA/Android actuales; priorizar QA Worker 407 y la continuidad de cache offline antes de nuevas modificaciones en `main`. NATIVO LAB #39 permanece como última fase. El documento se prepara en rama temporal para integrar y luego retirar con SHA verificada.

## 2026-11-02 · De 8 a 5 PR abiertos tras auditar la funcionalidad real

**Ejecución:** se consultaron ocho PR draft y se cotejaron sus parches específicos contra los archivos vigentes de `main`; también se revisó el test principal de Local First y el video web probe actual. **PR #17** resultó redundante: mismo caso del video HEVC gestionado en el visor web, pero `main` ya contiene `src/video-web-probe.ts` con diagnóstico más completo y test `single-web-video-probe`. **PR #27** tenía `src/offline.ts` idéntico y ocho puntos de invalidación idénticos a `main`, mientras que su helper de coalescencia no se importaba; las guardas están comprobadas por `tests/local-first-minimal-release.test.mjs` en CI vigente. **PR #28** proponía un Wrangler de staging con distinto nombre pero no acreditaba aislamiento de namespace Durable Object `GOOGLE_ACCOUNTS`, secrets y OAuth. Era dependiente de #27 y no estaba autorizado desplegarlo.

**Acciones:** se comentaron y cerraron administrativamente **#17, #28 y #27**, sin merge ni borrado de sus ramas/commits; todos los cierres son reversibles. Los **cinco PR restantes** `#39, #36, #35, #34, #14` quedaron abiertos como drafts. Se añadieron comentarios con diferencias respecto a `main` y QA pendiente en #36/#35/#34/#14. NATIVO LAB #39 no se tocó. La auditoría no altera PWA, Android, Worker, Drive, fotos, videos, sesión, caché ni APK.

**Punto exacto:** cinco propuestas pendientes realmente distintas: arrastre visual de álbumes con fotos (#34), audio Drive (#35), reanudación WorkManager (#36), recuperación de red y errores Media3 (#14), NATIVO LAB (#39, último). Ninguno constituye permiso para actualizar la aplicación sin pruebas. Se mantienen 42 referencias de rama antes de la rama documental temporal, ocho workflows y el plan de 234 casillas. Worker 407 aún necesita QA físico; Samsung 406 es la última aceptación conocida.


## 2026-11-02T23:57:13Z · HAVANA CLOUD 407 — prueba física Samsung aceptada (5/5)

**Declaración recibida del propietario:** “HAVANA CLOUD 407 — prueba real en Samsung: las 5 pruebas OK. Sesión, vistas y búsqueda, fotos, videos y modo avión funcionan correctamente.”

**Protocolo que se le pidió y aceptó íntegramente:** (1) conservar sesión, apertura y álbumes; (2) las cuatro vistas Lista/Grande/Mediana/Pequeña más búsqueda; (3) fotos completas, zoom, detalles y regreso; (4) videos a pantalla completa y controles; (5) abrir imágenes **guardadas previamente** en modo avión sin desinstalar, borrar datos o forzar una nueva Smart Offline Sync, y recuperar conexión. Las cinco pruebas reportadas como **OK**. El **último QA físico aceptado en Samsung pasa de 406 a 407**. Se documenta como test manual del usuario, no validación de todos los códecs, del HEVC Main10 de incidencia, del APK piloto nativo, del rollback, de las subidas masivas ni de funciones futuras.

**Seguridad:** el registro no cambia producción, Google Drive, sus medios, su caché, permisos, Worker ni APK. Continúan los cinco PR funcionales en draft: #39 NATIVO LAB reservado al final, #36 WorkManager/subidas, #35 audio Drive, #34 arrastre entre carpetas con fotos, #14 video/reconexión. **Próximo paso lógico:** QA/aislamiento de PR #34 en revisión, sin mezclar su diff CSS/React antiguo sobre `main` ni publicar hasta comprobar el gesto específico y el orden final. Bloques antiguos que dicen “407 pendiente” quedan como historia previa.


## 2026-11-02/03 · PR #34 portado de forma aislada sobre main407; #67 aprobado por CI, pendiente Samsung

**Motivo:** #34 (octubre 13) contenía mejoras reales de fluidez de arrastre de álbumes, pero su HEAD `98b214cdcf41228607b28530bd641ed0890cc49f` estaba 59 commits detrás del main QA 407 al momento de comparar. Fusionarlo entero pondría en riesgo CSS y lógica vigentes. Se creó rama nueva `feature/drag-qa-main407-20261103`, procedente de main `08f5ed82f1de5270290efc4174e627caadd492e1`, y [PR #67](https://github.com/Abnernoa97/havana-nice-cloud/pull/67) abierto **draft**.

**Cambios concretos en PR #67, fuera de producción:** helper puro `nextFolderDragOrder` preserva orden relativo, geometría vertical/horizontal y posición final; `shouldPreviewFolderDrag` permite primera previsualización inmediata, limita repintados a 120 ms y nunca limita el drop final; portada flotante clona DOM existente en vez de montar más `GalleryThumbnail`; transformación GPU con una sola propiedad y sin `drop-shadow` en movimiento. Se mantienen intactas las rutas backend `/api/folders/update`, `/api/folders/group`, `/api/folders/reorder` y el veto offline. **No se tocaron archivos ni contenidos Drive.**

**Regresiones:** primera ejecución CI detectó TypeScript `tile` posiblemente nulo; se corrigió dentro de rama. Segunda corrida [41554834335](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41554834335) completó ambos jobs `success`, 12 de 12 tests principales OK y suite histórica offline/cache/Drive/cuotas OK. Cloudflare Worker 407 no fue desplegado de nuevo. Se documentó la sustitución dentro de #34 y se cerró **sin merge**; conservar ref antigua y commits. Total de PR abiertos vuelve a **5** (#67, #39, #36, #35, #14). Total de ramas de desarrollo/operación crece temporalmente a **43** por la nueva ref aislada.

**Restricción:** no basta CI para aprobar fluidez real en Samsung; no publicar #67 ni tocar PWA/Android de producción hasta QA sobre el gesto exacto (carpeta con fotos→carpeta con fotos), vacías, arrastre rápido y soltar, miniaturas aún cargando, cancelación y fotos offline sin resync. NATIVO LAB #39 continúa para el final. **234 casillas sin marcar adicionales.**


## Checkpoint histórico HAVANA CLOUD 2 (2026-10-10) — preservado antes de retirar rama

- **Referencia estable:** commit aprobado `b7f1c9185cabc0b7c84059c9090b492387704744`, comprobado como ancestro de `main`; la antigua rama `havana-cloud-2` solo añade un archivo de documentación de este checkpoint, no código nuevo de runtime.
- **Resultado aprobado por usuario:** visor con carga progresiva en tres capas (thumbnail → preview → original), mostrando vista previa y original después de finalizar la descarga y `img.decode()` para evitar fragmentos sin decodificar. Precarga limitada de una imagen, interacción con gestos/zoom multitáctil (1× a 5×), doble toque y animación con `requestAnimationFrame`.
- **Conservación:** código aprobado recuperable por SHA dentro del historial de `main`. No sustituir el código actual por este checkpoint ni afirmar tiempos de carga medidos; el comentario de mejora fue observación subjetiva, no una medición.
- **Privacidad y datos:** originales en Google Drive; no borrar, recomprimir ni manipular fotos/videos originales por mejoras visuales. Mantener autenticación y la distinción entre papelera interna y eliminación permanente en Drive. Preservar el rendimiento Android y el historial de OAuth.
- **Commits de referencia visual:** `1b545dad456620c754072dae7a5391d1e0997962`, `5e302a8fcf7f77140644ea9e5e2cca1d8ef554e4`, `66554a2f33b840c634a22c0328ff9ae98c7a04e7`, `0b2bdc47d760fd71b8bc84600ee45caef203184e`, `b7f1c9185cabc0b7c84059c9090b492387704744`.
- **Objetivo del registro:** hacer innecesaria la rama histórica `havana-cloud-2` sin perder el punto de partida aprobado. No implica despliegue, merge ni modificación de la aplicación.
