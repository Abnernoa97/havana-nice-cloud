# 00 · PLAN MAESTRO ÚNICO — HAVANA CLOUD

**ESTADO VIGENTE · 2026-11-02:** HAVANA CLOUD 398 publicada y confirmada en Samsung (397: 10/10; 398: 7/7). CI central #43 incorporada y aprobada en PR y main, sin despliegue nuevo. Protección obligatoria de main bloqueada por plan/permisos; no convertir el repositorio privado en público ni contratar plan. Este plan es la fuente central en `main`; su auditoría histórica está fechada por secciones. Véase 05-BITACORA-Y-DECISIONES.md.

**Prioridad máxima · Documento rector · Estado: auditoría y planificación, NO depuración ejecutada**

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
HAVANA NICE APP V2-dev: otro Worker y otra línea; NO es subrama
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

**Bloqueo ya demostrado:** Cloudflare Workers Builds tiene `auto_build_enabled=true` para `main`; trigger GitHub `path_includes=["*"]`, `path_excludes=[]`, ejecuta `npm run build` y `npx wrangler deploy`. **Fusionar este plan a main dispararía build/deploy aunque solo contenga Markdown. Mantener PR #40 DRAFT y sin merge mientras no exista un control de despliegue verificado.**

**Protección adicional:** GitHub informa `main.protected=false`; la consulta de reglas de repositorio devolvió 403 por limitación de plan y la consulta de protección devolvió 403 por permisos de integración. No fingir que la protección ya está habilitada ni hacer público el repositorio. Buscar una alternativa compatible y ensayarla antes del primer cambio productivo.

**Evidencia:** Cloudflare Workers Build `00874af9-caa9-447d-a9fc-a46b505937cf` = push de `main` SHA `9e22460751a4de7e3b85aca8096752e1372eb14d`, resultado `success`, despliegue temporalmente coincidente `6dc2be77-9520-4c48-967b-a7ee307d7314`. No hay ID explícito de la versión desplegada dentro del detalle del build; se mantiene pendiente certificación criptográfica de la correspondencia exacta binario→commit.

## Fase actual

**G0: inventario, protección y línea base.** Solo se autoriza crear los documentos de este directorio y el PR draft correspondiente. Todos los demás cambios permanecen pendientes de verificación.

**Siguiente acción técnica de la ola A (sin integrar el plan):** Cloudflare ya confirmó que cualquier push a `main` activa build/deploy; 22 workflows dependen de ramas históricas. Se debe diseñar una compuerta anti-despliegue para cambios documentales y validación web/Worker central antes de fusionar PR #40 o archivar ramas. NATIVO LAB permanece aplazada a la última ola.
