> **PROTOCOLO VIGENTE Y EVIDENCIA HISTÓRICA — corte 14 dic 2026.** Aplicar seguridad, autorización, QA, preflight de transferencias, rollback y conservación de datos; los números antiguos y reglas de ramas de noviembre no son estado actual. main protected=false según consulta 14 dic; no asumir rulesets ni ampliar permisos. Estado vigente y prioridades: [Plan Maestro único](00-LEER-PRIMERO.md). Lo que sigue conserva evidencia de su fecha original; no reactivar acciones, límites, versiones o compuertas históricas por rutina.

<!-- CORTE DE CONCILIACION 2026-11-05 -->
> **CORTE HISTÓRICO VERIFICADO · 5 de noviembre de 2026 · NO MODIFICA LA APLICACIÓN.** Esta nota describía el corte de noviembre; el índice maestro vigente prevalece. El código productivo continúa en **Cloudflare Worker 638**, rollback **623**; los cambios de esta conciliación son exclusivamente documentación de GitHub.

## Compuerta de seguridad histórica · 2026-11-05

**Diagnóstico GitHub:** rama `main` **NO protegida por regla de branch protection** (`protected=false`). La conexión GitHub actual **no expone escritura de reglas de protección**; por tanto NO afirmar que este control está implementado. La protección real debe habilitarse con permisos adecuados de administración mediante GitHub Settings → Branches / Rulesets, de manera compatible con la publicación controlada.

**Compuerta Android aplicada:** `.github/workflows/android-apk.yml` conserva `push` para **compilar**, pero el paso `Publish latest APK` requiere `if: github.event_name == 'workflow_dispatch'`. Un push de código **no debe** reemplazar `android-latest`; solo una ejecución manual puede hacerlo. La CI principal exige `tests/android-release-manual-gate.test.mjs`. El workflow aún tiene `contents: write` y no hay protección de `main`; por tanto quedan pendientes controles administrativos y autorización de firma/versionCode antes de una APK oficial. No interpretar que la release de prueba instala automáticamente algo en el teléfono.

**Política mientras tanto:** no fusionar ramas experimentales a `main`, no cambiar `android/**` ni lanzar releases automáticamente para resolver la auditoría documental; preservar Worker 638, rollback 623 y APK instalada 1.1.13. Los cambios de Markdown en `00-PLAN-MAESTRO-HAVANA-CLOUD/` no modifican el bundle de aplicación y no constituyen promoción de Worker.

---

# 04 · PROTOCOLO INNEGOCIABLE DE CAMBIOS, LIMPIEZA Y RELEASE

**ESTADO ACTUAL PRIORITARIO — 2026-11-03:** Cloudflare Workers Builds de `havana-nice-cloud` ya no hace `wrangler deploy` por cada push a `main`; el comando actual es **`npx wrangler versions upload`**. Se conserva `npm run build`, la conexión de GitHub y el Worker activo **427**. El bloque histórico sobre riesgo de autodespliegue (más abajo) describe la configuración anterior. **La aprobación de QA y la promoción manual continúan siendo obligatorias.** Ver [acta actual](https://github.com/Abnernoa97/havana-nice-cloud/blob/237c6f7554e8abe2868fd862780a484a747a6187/00-PLAN-MAESTRO-HAVANA-CLOUD/08-AUDITORIA-RELEASES-Y-AUTODEPLOY-20261103.md).

**CONTROL VIGENTE:** publicar en lotes pequeños; cada cambio ejecutable debe pasar CI y verificación física posterior cuando afecte PWA. CI #43 ya existe pero todavía no es obligatoria por GitHub. Un cambio exclusivamente documental debe comprobar que Cloudflare no desplegó otra versión. Sin borrado irreversible de fotos, caché, credenciales ni repositorios.

Este protocolo aplica a **todas** las fases del [tablero](https://github.com/Abnernoa97/havana-nice-cloud/blob/237c6f7554e8abe2868fd862780a484a747a6187/00-PLAN-MAESTRO-HAVANA-CLOUD/01-TABLERO-MAESTRO.md). El objetivo no es borrar mucho: es **demostrar que se eliminó complejidad sin pérdida, regresiones, reinstalaciones ni riesgo de datos**.

## Semáforo de intervención

| Nivel | Ejemplos | Requisito |
|---|---|---|
| **L0 · Leer** | Inventarios, métricas que no mutan, comparación Git, revisión código | Permitido en auditoría |
| **L1 · Documentar** | Este directorio, actas, matriz de pruebas | Rama aislada, PR draft; no despliegue |
| **L2 · Ensayo** | Tests, prototipo en paquete Android distinto, refactor de test en PR | G0 aprobado, snapshot y cero acción en producción |
| **L3 · Cambio reversible** | Refactor/CI en rama, consolidación comprobada | CI + diff + revisión de alcance + rollback |
| **L4 · Publicación** | Deploy Worker, app PWA, release APK | Autorización separada del usuario + métricas + rollback probado |
| **L5 · Destructivo** | Borrar rama/tag/asset, quitar código, purgar caches, migrar storage | Autorización explícita *por lote enumerado*; sin datos de usuario; gates completos |

**Nota:** crear este plan requiere L1 y no autoriza L3–L5. Un “adelante” posterior al inventario **no se interpreta como permiso para borrar datos ni desplegar a producción**; se define alcance concreto antes de intervenir.

## Puerta G0 · Referencia protegida

1. Confirmar `main` actual y comparar SHA del Worker desplegado con referencia Git.
2. Identificar exactamente qué paquete, versión y firma están instalados en los dispositivos; no pedir desinstalación como remedio.
3. Inventariar sesiones/cookies/IndexedDB/Cache Storage, DO y rutas de archivos sin leer contenidos privados.
4. Verificar rollback de código, deployment y de configuraciones; comprobar que el usuario conserva sus caches locales.
5. Habilitar/validar protección de `main` contra pushes directos y comprobaciones obligatorias; **acción futura, no hecha**.
6. Fijar pruebas comparativas y aceptar alcance del siguiente PR de manera explícita.

**Si falla uno, NO ejecutar limpieza con impacto en producción.**

## Procedimiento por cada tarea ID

**ANTES**
- Especificar `ID`, línea base, archivos exactos, objetivo y comportamiento que se conserva.
- Escanear consumidores en imports, código dinámico, tests, CI, PR, tags, assets y enlaces externos.
- Marcar clasificación: `ACTIVO/HISTÓRICO/CANDIDATO/INCIERTO/PROHIBIDO`.
- Establecer prueba de regresión negativa: qué NO debe cambiar.
- Confirmar rollback viable sin reset ni desinstalar la app.
- Obtener autorización para el *tipo de cambio*; archivo/capacidad de alcance.

**DURANTE**
- Una sola línea de cambios; preferir commits pequeños y PR enfocado.
- Mantener CI de lectura, compilación y tests; no conceder acceso de escritura si no es necesario.
- Prohibido modificar `main` mientras el PR no está aprobado.
- Si algún test falla, **bloquear**. Nunca debilitar guardas para hacerlo verde.
- No mezclar limpieza de CSS con backend + firma Android + Drive en el mismo PR.
- Medir antes y después en el mismo entorno.

**DESPUÉS**
- Registrar `commit`, PR, resultado de pruebas y dispositivos, rendimiento y cambios observables.
- Confirmar que no se modificaron datos/media/caché del usuario y que `main` sigue protegida.
- Actualizar [tablero](https://github.com/Abnernoa97/havana-nice-cloud/blob/237c6f7554e8abe2868fd862780a484a747a6187/00-PLAN-MAESTRO-HAVANA-CLOUD/01-TABLERO-MAESTRO.md) `[x]` solo con criterio satisfecho.
- Documentar deuda residual y el próximo paso; solo entonces evaluar retirar referencia antigua.

## Antes de eliminar ramas o PR

1. Listar rama exacta y compararla con `main` actual (ahead/behind).
2. Verificar base/head de PR abierto y PR encadenados. Si abierta, resolver destino **antes** de tocar rama.
3. Comprobar tags, releases, Action triggers, documentación, clientes externos.
4. Identificar commits únicos y comprobar si contenido equivalente ya está en `main` por cherry-pick/reimplementación.
5. Confirmar que la recuperación por SHA/tag y copia del mapa está disponible.
6. Probar no impacto en CI y validar ausencia de artefactos referenciados.
7. Presentar propuesta con **NOMBRES ENUMERADOS** y pedir autorización.
8. Archivar o eliminar **solo referencias aprobadas**. Nunca forzar `git push --force` ni borrar `main`.

## Antes de eliminar CSS/código

1. Detectar reglas realmente no utilizadas, considerando JS dinámico, clases CSS generadas, `@media`, `@keyframes`, PWA pública.
2. Confirmar imports directos/transitivos, listeners, uso de `window.*`, `postMessage`, worker, APIs y rutas de código activadas por plataforma.
3. Crear comparación visual automatizada y prueba de funciones críticas.
4. Extraer/refactorizar en etapas: **primero equivalencia, después retirar duplicado**, no ambos a ciegas.
5. Hacer revisión humana si se afecta tipografía, imagen, visor o navegación.
6. Mantener versión previa lista para revertir sin migración.

## Actualizaciones APK (sin desinstalación)

El paquete debe coincidir con el instalado (`applicationId`), el certificado de firma debe coincidir **exactamente** y `versionCode` debe ser monotónico. Además:
- Nunca cambiar debug signing identity por reiniciar el runner.
- No firmar con clave de producción por comodidad de laboratorio.
- No publicar nueva APK por tener CI verde sin aprobación.
- No marcar “actualiza encima” sólo por manifest: validar con APK anterior real o Android PackageManager en dispositivo de prueba.
- Validar que la cola de subidas, cookies y caché siguen en su lugar al actualizar.
- Si hay firma incompatible: **freno**, diagnóstico y propuesta de migración sin prometer una actualización técnicamente imposible.

## Cloudflare: deployment y rollback

- Worker oficial `havana-nice-cloud` y Worker `havana-nice-v2-dev` **NO** se cruzan.
- Antes de aplicar Wrangler o API, verificar account ID, script, ambiente, bindings y ruta.
- Registrar ID de versión anterior, contrato HTTP y pruebas de autenticación, bootstrap y caché; no capturar secrets en logs.
- Validar que `keep_vars` preserva valores pero no sustituye revisión del binding.
- Ensayar rollback a versión verificable y documentar el impacto de cambios de esquema en DO.
- No hacer pruebas de carga, mutaciones ni purgas en el DO real bajo pretexto de auditoría.

## Criterios mínimos para publicar

| Entorno | Necesario |
|---|---|
| Documentos | Links correctos, IDs estables, SHA, PR draft |
| PWA | Build reproducible + tests + screenshot parity + auth/cache/galería |
| Worker | Tests HTTP + privacidad + cuotas + migración reversible de DO + plano rollback |
| APK oficial | Mismo package/firmante + versionCode mayor + actualización real + Media3/colas |
| NATIVO LAB | Paquete segregado + misma clave estable + pruebas frías/calientes + no regresión |
| Limpieza de ramas | Dependencias/respaldo/PR/tags revisados + autorización explícita |
| Cierre global | 0 bloqueos críticos y documentación actualizada |

## Criterios de **paro inmediato**

- Main o Worker productivo cambia sin autorización; rama de ensayo empieza a desplegar.
- APK solicita desinstalar oficialmente instalada o pierde firma.
- Cambio visual no aprobado, pérdida de controles o fotos/videos que antes abrían.
- Autorización devuelta como 401/403 errónea, sesión o caché privada compartidas.
- Duplicación/borrado de archivo por sincronización, crecimiento incontrolado de Drive/DO/R2.
- Exposición de token, certificado privado o datos de usuario en logs/artefactos.
- Caída significativa del rendimiento frente a la referencia conocida.
- Tests fallan y la propuesta es eliminar/relajar comprobaciones.

**Acción al parar:** revertir el cambio aislado mediante proceso documentado, conservar evidencia y regresar el checkbox a `[ ]`; jamás borrar datos del usuario ni limpiar caches como primer recurso.


## Revisión visual incremental — obligatorio antes de integrar cada lote

**Acuerdo de trabajo (2026-11-01):** el propietario quiere **ver los avances** para detectar problemas pronto, corregirlos y, si hace falta, volver al punto anterior. La limpieza no se considera terminada por una reducción del CSS ni por un build exitoso. Las pruebas deben repetirse **por lote pequeño**.

### Ciclo de cada lote One UI

1. **Antes:** registrar SHA de `main`, SHA del lote, alcance exacto, reglas activas y capturas de referencia de la interfaz.
2. **Ensayo:** editar únicamente la rama aislada; nunca desplegar una PWA con acceso a los datos reales solo para probar un estilo.
3. **Comparación automatizada:** realizar capturas de Chrome headless con el CSS de `main` y el de laboratorio en los mismos componentes, tamaños y estados, usando **solo datos ficticios**. Guardar pares de capturas, diferencias de píxeles y reporte reproducible como artifact GitHub privado.
4. **Interacción:** los screenshots no sustituyen pruebas de pulsación larga, selección, scroll, drag/drop, zoom, vídeo, navegación, sesión, caché u offline. Estas pruebas se deben hacer en un entorno de QA protegido antes de producción.
5. **Presentación al propietario:** mostrar antes/después y estado de cada paso, señalar exactamente qué no se ha comprobado y dar opción real de corregir o revertir el lote sin tocar datos.
6. **Puerta:** no integrar con `main` mientras existan errores de CI o diferencias sin explicación. Antes del merge, controlar el autodeploy Cloudflare; una PWA puede actualizarse al volver a cargar, pero las sesiones, cachés y Service Worker pueden retrasar la adopción.
7. **Rollback:** revertir el commit específico o el lote en Git y comprobar el despliegue/caché sin forzar reinstalación Android ni borrar fotos locales. Archivar evidencia del resultado.

### Ensayo visual automatizado agregado en rama aislada

- Flujo temporal `.github/workflows/audit-oneui-css-validation.yml` integra job `visual-parity` en la rama `audit/plan-maestro-unico-20261029`, con permisos `contents: read`, sin credenciales cloud ni comando de despliegue.
- Programa `00-PLAN-MAESTRO-HAVANA-CLOUD/qa/oneui-visual-compare.mjs` captura **antes/después** de álbumes, interior, selección y menú con tamaños de teléfono/tableta y recursos SVG ficticios. Compara píxeles con un navegador Chromium e incorpora un índice HTML y reporte JSON.
- **Limitación explícita:** son fixtures sintéticos con clases reales, no capturas de la app autenticada ni garantía de igualdad visual final. Las capturas de dispositivos y pruebas táctiles continúan pendientes.
- El workflow temporal y el script del laboratorio NO deben integrarse a `main` sin una decisión explícita de cómo conservar el QA; idealmente retirar maquinaria temporal al cerrar el PR para cumplir el objetivo de tronco único.

**No publicar automáticamente para “ver cómo queda”.** Las mejoras se ven primero en el entorno de auditoría; producción solo recibe cambios validados y autorizados.


## Riesgo controlado de actualización PWA: Service Worker y caché

**Verificación de solo lectura de `public/sw.js` en `main` (2026-11-01):** el Service Worker tiene `SHELL='hn-cloud-shell-v1'` y `PHOTOS='hn-cloud-private-photos-v1'`; prioriza **red** para navegación HTML y conserva `/` como fallback sin internet. Los assets `/assets/*` siguen esquema **cache-first**, con nuevos nombres con hash que genera Vite. Por tanto la actualización web puede llegar tras recarga/reapertura online, **no garantizarse instantánea en una sesión abierta**.

En `install` se precachean HTML/assets/icono, se llama a `self.skipWaiting()`; en `activate` se usa `self.clients.claim()` y solo se eliminan cachés con prefijo `hn-cloud-shell-` cuyo nombre no sea SHELL. **El cache privado de fotos NO se purga en este código.** Existen rutas de sincronización offline y multimedia con excepciones explícitas. No se ha editado `sw.js` ni se autoriza limpiar caches como forma de forzar pruebas.

### Pruebas de aceptación antes de publicar

- [ ] Verificar nueva versión hash de assets y CSS sobre Wi-Fi con sesión activa, sin cerrar sesión ni reinstalar.
- [ ] Verificar recarga de PWA y de Android WebView, e identificar actualización pendiente del Service Worker si procede.
- [ ] Probar abrir offline y volver online sin perder `PHOTOS` ni catálogo local.
- [ ] Confirmar imágenes y videos visibles, multimedia descargada sin pérdidas y autenticación intacta.
- [ ] Verificar que rollback de `main`/Cloudflare realmente regresa frontend (considerando assets cache-first y fallback de shell) sin tocar datos personales.
- [ ] Controlar autodeploy Cloudflare de rama `main` **antes** de cualquier merge que pudiera desplegar cambios sin aprobación.

**No interpretar `PWA` como `live reload` de cada edición:** el usuario solo verá código nuevo después de la publicación y del ciclo apropiado de recarga/caché. Android nativo no se reconstruye ni cambia por esta limpieza CSS, aunque las vistas web integradas puedan actualizarse según su mecanismo de carga.


## Prepublicación 2026-11-02 — rollback concreto y punto de corte de Cloudflare

**Estado confirmado en las APIs de GitHub y Cloudflare; no se ejecutó ninguna operación de despliegue.** Repositorio `Abnernoa97/havana-nice-cloud`, rama oficial `main`, HEAD verificado `9e22460751a4de7e3b85aca8096752e1372eb14d` (revalidar justo antes de publicar). GitHub reporta `protected:false` para `main`: no hay protección efectiva de rama en este momento.

### Configuración viva: peligro de autodespliegue

- Worker oficial **`havana-nice-cloud`**. GitHub→Cloudflare Builds: `auto_build_enabled:true`, `git_repository.branch:main`, `production_settings.path_includes:['*']`, `build_command:'npm run build'`, `deploy_command:'npx wrangler deploy'`. **Cualquier cambio que entre a `main`, incluso documentación, puede disparar la publicación automática.**
- `previews_enabled:false`; no hay vista previa de Cloudflare activada para ramas no productivas. No activar previews ni añadir bindings privados para la prueba sin analizar antes sus permisos.
- No cambiar estos settings, el trigger, el secreto de deploy ni los bindings con el único objetivo de aprobar un test. Un entorno QA sobre navegador local con fotos falsas ya proporciona pruebas útiles, pero NO es un ensayo real en Samsung.

### Punto de restauración identificado y verificado en Cloudflare

- Despliegue activo previo a la limpieza CSS: **Worker versión 396**, identificador **`a5165b9e-b952-42b3-9468-e86da0190a11`**, deployment **`6dc2be77-9520-4c48-967b-a7ee307d7314`**, registrado **2026-10-27 23:52:58 UTC**, al 100% del tráfico. El siguiente despliegue de cualquier agente podría cambiar este estado; volver a consultar antes de tocar producción.
- Versión anterior disponible: 395, identificador `a6beb52d-edee-4142-80ba-97f42894f840`. La existencia de versiones no constituye una prueba completa de rollback.
- El mecanismo de Cloudflare para restaurar versiones es **Worker > Deployments > menú de tres puntos > Rollback** o `wrangler rollback` (referencia: https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/). **No se ha ejecutado ningún rollback**.
- La reversión de un Worker no es garantía absoluta de recuperar información local/cachés. Las migraciones de ciclo de vida de Durable Objects pueden impedir retroceder a versiones anteriores; esta limpieza debe conservar `wrangler.jsonc`, schemas y clases de DO.

### Protocolo obligatorio de release controlado (sin acciones pendientes implícitas)

1. Registrar SHA de `main`, versión activa Cloudflare, versión de assets y estado de sesiones/caché sin exportar fotos privadas. Preparar copia de referencias **no de datos sensibles**.
2. Tener comprobación visual y funcional en Samsung / Android WebView de una versión de pruebas **sin usar datos productivos**. Verificar gesto, desplazamiento, galería, zoom, vídeo y modo offline.
3. Separar para publicación **exclusivamente los archivos funcionales aprobados** (`src/style.css`, las correcciones mínimas de tipos en `src/main.tsx` y `src/ai-similarity.worker.ts`). **NO fusionar el PR #40 entero tal como está**: contiene 9 archivos de documentación/QA y workflow temporal vinculado a rama de auditoría. No incorporar deuda temporal al tronco.
4. Aprobar explícitamente la ventana de publicación y la suspensión/control de auto-build de `main` para evitar dos despliegues o bucles de rollback; comprobar si existe otra automatización de despliegue fuera de GitHub/Cloudflare antes de actuar.
5. Precalificar el parche mínimo con CI completo y control de dependencias reproducibles. Comprobar que el Worker/binarios y tipos son equivalentes, no realizar migraciones DO.
6. Publicar **una vez**, monitorizar `/`, `/api/auth/status` con sesión sintética/no autenticada, errores de galerías sin datos sensibles, recargas, sw cache, Android PWA. No forzar cierre de sesión ni limpieza de caché.
7. Si aparece regresión, detener nuevos despliegues, elegir el Worker anterior según la última versión verificada y usar el flujo oficial de rollback bajo control. Revertir además el commit fuente para que el auto-deploy de GitHub no vuelva a publicar el problema. Probar fotos offline y versión HTML/asset tras restaurar.
8. Una vez confirmado, retirar la rama de auditoría y las demás ramas **solo en lotes explícitamente aprobados** y tras inventario de PRs/refs; esto NO se mezcla con la publicación de la limpieza CSS.

**GATE:** no tocar la PWA oficial hasta completar prueba física, gestión de auto-build, variante de release mínima y rollback ensayado. **No afirmar garantía del 100%.**
