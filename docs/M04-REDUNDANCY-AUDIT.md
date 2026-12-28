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
