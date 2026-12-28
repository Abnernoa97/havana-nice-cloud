# M04 — Eliminar redundancias: lote 01 (mutaciones de galería)

Base verificada: `69bf3646c9d51ed3bbbe4e8f38a7ded548cb1af0` (Worker 1607). No cambiar contratos ni comportamiento aprobado.

## Equivalencias demostradas

| Operación | Antes | Dueño canónico | Diferencias conservadas |
|---|---|---|---|
| Mover fotos/vídeos | Dos POST y dos validaciones de respuesta en App | `features/media/requestMediaMove.ts` | Selección optimista y rollback; arrastre confirma antes de actualizar; misma navegación, mensajes y número de solicitudes. |
| Reconciliar fotos/vídeos | Tres variantes de Map + map en movimiento, agrupación y rollback | `features/media/media-move.ts`: `reconcileMediaRecords` | Orden, referencias no modificadas, último registro por clave, sin insertar registros ausentes. |
| Actualizar álbum (nombre o padre) | Dos transacciones optimistas en folder-actions | `features/gallery/folder-actions.ts`: `updateFolderRecord` | Validación, protección de catálogo antes de mover, cierre UI, mensajes, refresh solamente donde existía, rollback. |

Se eliminan dos puntos de POST duplicados, sin disminuir la cantidad de solicitudes necesarias por acción ni añadir lecturas. La selección y el arrastre tienen presentaciones distintas: no se fuerza una equivalencia inexistente.

## Pruebas

`tests/m04-mutation-equivalence.test.mjs`: contrato HTTP exacto, destino raíz, orden de claves, errores de HTTP/red/JSON, confirmación vacía, trazas de éxito y rollback, guardia de revisión y operaciones denegadas. Los contratos de arquitectura apuntan al responsable real. Antes de publicar se exige CI completo y el presupuesto original de JS/CSS.

## Límites

No se modifica Worker, lógica SQL, Drime/Drive, cargas, Smart Offline, miniaturas, Android ni reglas visuales. Los envoltorios de offline que delegan en receipt-policy no son una segunda implementación: no se retiran indiscriminadamente. Recuperación/borrado/restauración y proveedores conservan políticas diferentes cuando la equivalencia no está demostrada. Este lote no certifica toda la aplicación ni sustituye la prueba física.

## M04.04 — Transporte de papelera (base 1608)

Restauración y borrado definitivo duplicaban el bucle de 25 claves y tratamiento HTTP/JSON. Ahora `runTrashBatches` es el único dueño de ese recorrido. Las confirmaciones semánticas y los mensajes específicos conservan sus políticas distintas. El envío no destructivo a papelera permanece separado (timeout, cola, conciliación y clave protegida). App conserva la autorización y el borrado local exclusivamente tras confirmación.

`tests/m04-trash-batch-equivalence.test.mjs` prueba solicitudes exactas, secuencia, 26 claves, fallo HTTP/red, JSON inválido, resultados ajenos/duplicados, restauración todavía en papelera, respuestas parciales y entrada vacía. Sin cambios en rutas, SQL, proveedor, código de miniaturas, subida, Android o Smart Offline; no hay migración ni recursos nuevos.

## M04.05 — Auditoría de cierre

Base de revisión: `3f54ff2524817bb022346b2eab2b5491951ccab2` (Worker 1609, activo al 100%). CI de main: [52267354404](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/52267354404), ambos trabajos aprobados.

- Inventario P1: 437 fuentes de producción (src, worker, integrations, android), cero archivos vacíos o duplicados byte a byte.
- Auditoría de estructura: 307 archivos, 301 módulos, 35 carpetas, cero fallos de estructura, duplicados exactos o archivos vacíos.
- Grafo React: 230 archivos, 653 importaciones, cero posibles módulos sin referencia; Drime 40/40 módulos accesibles, sin ciclos ni huérfanos. Auditoría de declaraciones internas: cero candidatos PWA/backend.
- CSS: 48 archivos, 0 importaciones faltantes/no asignadas; 120 selectores compartidos, 66 con valores distintos, 8 superposiciones dentro del mismo archivo, 2 coincidencias de valores, 1 regla exacta candidata y 1 clase potencialmente huérfana. La regla exacta `* { box-sizing: border-box }` está en dos hojas de entradas independientes (página pública y PWA); las coincidencias `body` y `*` no demuestran un motor duplicado. No se borra CSS en M04 sin equivalencia visual computada.
- Paquete final: un solo predicado de bytes Drime para perfil, total unificado y lectura posterior al borrado. Conserva guardias de conexión, abortos, temporización, rutas y red. El servidor mantiene validación independiente porque es una frontera de confianza. Una sola política de desplazamiento automático en ambos gestos (umbrales estrictos y orden exactos); zonas de destino, navegación, persistencia y agrupación permanecen intactas.
- Pruebas de cierre: `tests/m04-final-equivalence.test.mjs` verifica 2,744 combinaciones de bytes y ambos gestos con 4 alturas, 8 posiciones y orden de efectos. Las pruebas de almacenamiento unificado importan el predicado real.
- No unificar por similitud: Drime y Drive (contratos y rutas propios), miniatura/HD/original, caché web/almacenamiento Android, borrado definitivo/restauración/cola reversible, política visual/confirmación de persistencia. No se modifica Worker, Android, CSS, uploads, SQL, motor Smart Offline ni rutas multimedia.

El alcance de cierre es equivalencia estructural y pruebas sintéticas; no demuestra ausencia matemática de toda duplicación semántica ni sustituye una prueba real del S23 Ultra. La validación de producción requiere CI total del nuevo commit y aprobación de publicación.
