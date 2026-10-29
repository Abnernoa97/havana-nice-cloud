# 00 · PLAN MAESTRO ÚNICO — HAVANA CLOUD

**Prioridad máxima · Documento rector · Estado: auditoría y planificación, NO depuración ejecutada**

**Fecha de corte:** 2026-10-29 · **Repositorio:** `Abnernoa97/havana-nice-cloud` · **Main de referencia:** `9e22460751a4de7e3b85aca8096752e1372eb14d`.

> OBJETIVO INNEGOCIABLE: una arquitectura entendible, reproducible, rápida y protegida. Conservamos lo que funciona. No se borran datos, cachés, funciones, ramas, commits ni versiones hasta demostrar que son prescindibles y contar con una ruta de recuperación verificada.

## Abrir siempre en este orden

1. [01-TABLERO-MAESTRO.md](01-TABLERO-MAESTRO.md): **ÚNICO tablero** con IDs estables y casillas de avance.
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

## Fase actual

**G0: inventario, protección y línea base.** Solo se autoriza crear los documentos de este directorio y el PR draft correspondiente. Todos los demás cambios permanecen pendientes de verificación.

**Siguiente acción técnica tras integrar/aceptar el plan:** verificar mecanismo de despliegue de GitHub `main` a Cloudflare, fijar trazabilidad de firmas y backups sin exponer secretos, e identificar dependencias de las 41 ramas históricas antes de considerar archivarlas.
