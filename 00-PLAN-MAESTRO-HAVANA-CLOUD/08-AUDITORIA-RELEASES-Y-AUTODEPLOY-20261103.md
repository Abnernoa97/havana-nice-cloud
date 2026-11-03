# 08 · Auditoría de borradores Releases y publicación automática — HAVANA CLOUD

**Corte verificado:** 2026-11-03 (UTC). **Solo lectura para Releases, PR y Cloudflare**. No se eliminó ninguna Release ni APK, no se fusionaron ramas, no se publicó voluntariamente código y no se modificó Android.

## Inventario actual de GitHub

- Repositorio: `Abnernoa97/havana-nice-cloud`. `main` auditado antes de este registro: `0c130914b0bf28b0500323bf95e22f7f9c08d787`.
- **13 Releases en borrador** y **14 APK adjuntos**: 89.72 MiB en total.
- **2 borradores protegidos**, con 3 APK (20.41 MiB): PR #39 NATIVO LAB y PR #36 subida Android. Son reservas con referencia de trabajo; **NO ELIMINAR**.
- **11 borradores candidatos a retirada**: 11 APK, 69.31 MiB. La clasificación **no equivale a autorización ni ejecución de eliminación**. Revisar si se requieren APK de comparación antes de borrarlas.
- **2 Releases publicadas, excluidas del lote**: `android-latest` ID 405076822 y `android-diagnostic` ID 405512205. No son la certificación de la instalación Android 1.1.13.
- La Release temporal **Audio Google Drive — prueba privada** mostrada en una captura del usuario **ya no está en la lista**, pero esta auditoría no efectuó su borrado ni puede certificar quién la retiró.
- El conector GitHub disponible **no ofrece borrar Releases**, de modo que **0 de las 13 fueron eliminadas físicamente** en este corte.

| Release ID | Nombre registrado | APK | Decisión |
|---|---|---:|---|
| 419811609 | HAVANA CLOUD NATIVO LAB · PR39 · BORRADOR PRIVADO | 2 | **CONSERVAR** — PR #39 |
| 418669493 | Native Gallery 01 LAB - 5d702854e62f (UNPUBLISHED) | 1 | **CANDIDATO** — borrador aislado |
| 418798354 | Android Native Engine 01 / TEST ONLY / df485de8f011 (UNPUBLISHED) | 1 | **CANDIDATO** — borrador aislado |
| 418802101 | Android Native Engine 01 / TEST ONLY / cd59f4cee727 (UNPUBLISHED) | 1 | **CANDIDATO** — borrador aislado |
| 418796784 | Android Native Engine 01 / TEST ONLY / 907d7d7b357f (UNPUBLISHED) | 1 | **CANDIDATO** — borrador aislado |
| 418779210 | Android Native Engine 01 / TEST ONLY / 900e3092ee9d (UNPUBLISHED) | 1 | **CANDIDATO** — borrador aislado |
| 418801318 | Android Native Engine 01 / TEST ONLY / 7c55bed5add4 (UNPUBLISHED) | 1 | **CANDIDATO** — borrador aislado |
| 418802965 | Android Native Engine 01 / TEST ONLY / 3e28c3047305 (UNPUBLISHED) | 1 | **CANDIDATO** — borrador aislado |
| 418801777 | Android Native Engine 01 / TEST ONLY / 306185c81eb5 (UNPUBLISHED) | 1 | **CANDIDATO** — borrador aislado |
| 418799079 | Android Native Engine 01 / TEST ONLY / 1c54608aae4b (UNPUBLISHED) | 1 | **CANDIDATO** — borrador aislado |
| 418796156 | Android Native Engine 01 / TEST ONLY / 19b5a8f198b0 (UNPUBLISHED) | 1 | **CANDIDATO** — borrador aislado |
| 415081104 | HAVANA CLOUD - subida segura - APK privada | 1 | **CONSERVAR** — PR #36 |
| 411368416 | HAVANA CLOUD HOME - APK privada de prueba | 1 | **CANDIDATO** — borrador aislado |

### Estado de PR y ramas (corte de API, no de documentos antiguos)

- **3 PR abiertos y en borrador:** #39 (NATIVO LAB), #36 (recuperación de subidas Android) y #14 (reconexión de vídeo).
- **#35 audio Drive**: cerrado sin merge el 2026-11-03T04:23:40Z. **#67 arrastre de álbumes**: cerrado sin merge el 2026-11-03T04:11:57Z.
- **7 ramas visibles en GitHub:** `main`, `ai-picker-indexing-performance`, `android-duplicate-safe`, `experimental-android-video-reconnect-20261012`, `feature/android-native-gallery-engine-01-20261020`, `fix-native-upload-recovery-20261016` y `gen2-havana-cloud-home-plan-20261013`.
- Los conteos **5 PR / 44 ramas** en otras secciones del plan maestro son históricos y no describen el estado actual. No reabrir las propuestas canceladas.

## Hallazgo crítico: `main` sí desencadena producción en Cloudflare

El workflow de GitHub Actions `HAVANA CLOUD · Main quality gate (NO DEPLOY)` es de validación, **pero NO controla las publicaciones de Cloudflare**.

**Configuración observada en Cloudflare Workers Builds:**
- Rama incluida: `main`. Origen: `push_event`. Compilar: `npm run build`. Publicar: `npx wrangler deploy`.
- Incluye cambios de código (`path_includes=["*"]`) y excluye rutas `00-PLAN-MAESTRO-HAVANA-CLOUD/*`, `.github/*`, `*.md` y `tests/*`.
- **Último despliegue verificado:** 2026-11-03T08:50:57.773955Z, ID `0954d5bb-762b-4332-aec6-d343578e2858`, versión Worker **427**, ID `de1250b7-22c4-45c3-97b7-6ae9f971ac45` al **100 %**.
- El build identificado fue activado por `main` SHA **`e0f375a9a00a8e7ae6fb3c2a709572f9de3dd15e`**, compiló y publicó correctamente en Cloudflare, aunque su validación GitHub Actions falló por una prueba mal escrita.
- El siguiente SHA `0c130914b0bf28b0500323bf95e22f7f9c08d787` corrigió solo un archivo de pruebas y GitHub Actions terminó **success**: [run 41606362822](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41606362822). Esto **no implica un redeploy**, pues `tests/*` está excluido del trigger.
- Por ello las frases previas «cambios en `main`, sin desplegar» **son falsas para commits de código**. La versión Android **instalada** 1.1.13 no se sobrescribe por un Worker deployment, pero la PWA y las respuestas del Worker sí pueden variar.

## Regla de seguridad a partir de este hallazgo

1. **No seguir escribiendo `src/`, `worker/`, `public/` ni otros archivos desplegables en `main`** sin definir primero un control de publicación y comprobar el impacto de las versiones ya desplegadas.
2. No interpretar «NO DEPLOY» de GitHub Actions como desactivación de Cloudflare Builds.
3. No borrar/releases de #39 o #36, ni su fuente, por formar parte de reservas expresas. Los demás borradores quedan solo identificados para una operación futura con permiso real de borrado.
4. No hacer rollback, desactivar el trigger ni desplegar otra versión sin una decisión explícita sobre producción y QA. Inspeccionar el estado con herramientas de solo lectura.
5. Antes de nuevos cambios ejecutables: definir y comprobar un flujo sin publicación automática, pruebas completas y QA visual Samsung/PWA; una compilación verde no sustituye la prueba física.

**Resultado del corte:** inventario y riesgos documentados. **0 Releases borradas, 0 cambios ejecutables, 0 nuevas publicaciones iniciadas en esta auditoría.**

## Corrección efectiva · 2026-11-03 09:08 UTC — publicación separada de la compilación

**Acción ejecutada en Cloudflare Workers Builds:** se aplicó `PATCH` al trigger `28f4eccd-9e0d-4f35-8589-fa1b27664950` de `havana-nice-cloud`, cambiando **solo** `deploy_command` de `npx wrangler deploy` a `npx wrangler versions upload`. Cloudflare devolvió `success:true` y `modified_on:2026-11-03T09:08:13.819Z`. Se volvió a consultar el único trigger de ese Worker: quedó con el comando nuevo, `branch_includes:["main"]`, `build_command:"npm run build"` y los filtros de paths anteriores intactos.

**Resultado en producción:** segunda consulta de deployments confirmó sin cambios el último despliegue `0954d5bb-762b-4332-aec6-d343578e2858` de las 08:50:57 UTC, Worker **427** `de1250b7-22c4-45c3-97b7-6ae9f971ac45`, **100 % tráfico**. No se hizo rollback, no se cambió código ejecutable ni se tocaron bindings, sesiones, fotos, caché o la APK 1.1.13.

**Funcionamiento nuevo:** los commits de código a `main` pueden iniciar un build y crear una versión **no desplegada**. Para ponerla al aire, una persona autorizada debe elegir explícitamente la versión y **promoverla** desde Cloudflare Worker → Deployments → Promote deployment, o con `npx wrangler versions deploy`. **Ninguna promoción queda autorizada simplemente por haber pasado CI.** Documentación oficial: https://developers.cloudflare.com/workers/ci-cd/builds/ y https://developers.cloudflare.com/workers/versions-and-deployments/deployment-management/.

**Pendiente y sin declarar comprobado:** primer build posterior al cambio que confirme el nuevo flujo de extremo a extremo, QA físico Samsung/PWA 427, comparación visual, rollback ensayado y protección de `main` para no fusionar sin revisión. Esta operación no habilita por sí misma la eliminación física de Releases ni de los tres PR protegidos.

## Ensayo completo exitoso de versión NO publicada · 2026-11-03 09:17 UTC

- Cambio controlado: [commit b542d7a](https://github.com/Abnernoa97/havana-nice-cloud/commit/b542d7a8eccaab2aa32d4529b55808cd841ef643) retiró **26 líneas** CSS de clases `.hero` y `.capacity`, sin consumidores en 52 fuentes revisadas. `src/style.css` pasó de 1,592 a 1,566 líneas; la prueba de fuente conserva el contenido anterior para verificar la restauración.
- Validación GitHub [run 41609635144](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41609635144): `completed/success`, **2 de 2 jobs** (types, regresión, build y suite extendida).
- Cloudflare build UUID `2e103eab-fe1f-4e2f-b718-b16b1b631e2b`: `stopped`, `build_outcome=success`, `stopped_on=2026-11-03T09:17:47.829Z`; `build_trigger_metadata.commit_hash=b542d7a8eccaab2aa32d4529b55808cd841ef643`, `deploy_command=npx wrangler versions upload`.
- Versiones Cloudflare: **428** ID `677adc14-f6c0-45fb-82ac-dbb181d0830f` presente en lista de versiones, **sin asignación de tráfico**.
- Despliegues Cloudflare: último deployment sigue siendo `0954d5bb-762b-4332-aec6-d343578e2858`, versión **427** `de1250b7-22c4-45c3-97b7-6ae9f971ac45` al **100 % del tráfico**.
- **Conclusión limitada:** el nuevo flujo `push main → build/CI → version upload SIN promover` quedó probado, pero no existe todavía un rollback físico ensayado ni comparación visual real Samsung/PWA del Worker 427. No se tocó Android 1.1.13, datos privados, cachés, Durable Objects, ni los Releases.

**Decisión de continuidad:** preparar futuras limpiezas con builds/QA; promover versiones únicamente por autorización específica. No marcar como concluido G00-14 mientras falten el ensayo de rollback y la aceptación física.

## Segunda limpieza controlada, sin despliegue · 2026-11-03 09:23 UTC

- [Commit CSS `03a1b33`](https://github.com/Abnernoa97/havana-nice-cloud/commit/03a1b33f0ef1f638c591fa289690032aaaf96280): eliminación de **18 líneas** de reglas antiguas `.tabs` y `.videoTypeLabel` que carecían de consumidores en las 52 fuentes de ejecución revisadas y en los estilos secundarios. `src/style.css` se redujo de **1,566 a 1,548 líneas**.
- Actualización de `tests/css-source-order.test.mjs` con reconstrucción exacta del CSS anterior; no se cambiaron funciones React/Worker/Android ni recursos privados.
- GitHub Actions [41610498663](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41610498663): 2/2 jobs **success**, incluyendo TypeScript, compilación y regresiones.
- Cloudflare Workers Build `63e4d53d-fce3-47e9-8453-d77213ddd6e8`: completado **success** el 2026-11-03T09:23:05.908Z; el build usó `npx wrangler versions upload` sobre el commit `03a1b33`.
- Cloudflare creó **versión 429**, UUID `e777730c-78b5-4aa3-848b-1ff7db3047f9`, **sin activarla**. Permanecen disponibles también la 428 y la 427.
- Tras terminar la compilación, despliegues verificados: continúa **versión 427**, UUID `de1250b7-22c4-45c3-97b7-6ae9f971ac45` al **100 %**.
- **Sin promoción, rollback, cambio de bindings ni publicación Android.** Sigue pendiente QA físico Samsung/PWA, ensayo de rollback, control de rama y la eliminación efectiva de Releases candidatas.

**Avance formal del Plan Maestro:** 29/234, sin marcar hitos adicionales por una limpieza puntual; la nueva evidencia complementa G04/G13 y comprueba el aislamiento entre compilación y producción.
