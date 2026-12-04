# HAVANA CLOUD — SQL OPTIMIZATION

## 01 · Lecturas de identidad Google Drive
Base APK estable 1.1.32, main ab8c26d. SQLite Durable Objects guarda metadatos, no archivos originales. Hallazgo: getMediaByRemoteId recorría todo media: cuando faltaba un índice; importación histórica y sync Drive pueden tener registros sin índice.

Candidato: prueba negativa temporal por instancia DO, 120 s, máximo 50.000 identidades y 2.000.000 unidades de clave. Solo un listado completo permite certificar ausencia. Si índice válido existe, prevalece SQL. Índice obsoleto o identidad conocida conserva recorrido y backfill legacy. Incluye papelera, tuplas exactas, escrituras indexadas observadas; cinco caminos de escrituras potencialmente no indexadas protegidos antes/después (reparación, updateMedia, trash, move, syncDriveBatch). No caché persistente, migración, eliminación o cambio de API. Drime mantiene su camino separado. Carga fría, expiración, mutación, límites e identidades históricas aún requieren escaneo. No resuelve la concurrencia preexistente de registerMediaIdempotent. Pruebas sintéticas de 10.000 identidades, 100 nuevas, límites, caducidad y mutaciones. No equivale a medición real de facturación.

## Pendientes
02. Compartir snapshots bootstrap por revisión y coalescer consultas sin mezclar revisiones.
03. Índice persistente completo y migración incremental verificable, importación indexada.
04. Agrupar refresh de capacidad por proveedor.
05. Sincronización incremental con fallback íntegro y pruebas físicas.
06. Medición real de lecturas y escrituras por lote, fragmentos Drime y cuota de cuenta. Mantener diarios de recuperación.

No despliegue hasta QA y revisión. Preservar APK estable, proveedor Drime separado, datos y gate nativo.

## 02 · Lecturas bootstrap simultáneas por revisión
Candidato: tres coalescedores independientes por instancia DO (cuentas, carpetas, medios), comparten solo promesas en curso para la misma revisión. Sin caché de resultados completados, sin TTL de catálogo, sin persistencia y sin modificar respuesta HTTP, 304, auth ni doble comprobación de revisión. Las peticiones secuenciales aún pueden leer SQL; esto no es sincronización incremental. Una revisión distinta comienza otra lectura; el resultado antiguo no elimina la promesa nueva. Si falla SQL, todos los solicitantes reciben el error y la siguiente petición reintenta. Pruebas sintéticas de 20 solicitantes concurrentes, revisiones distintas, fallo y attestation. No se ha observado ejecución CI para commit ee7abef1; no considerar aprobada fase 01 hasta validar ambas. No despliegue.

## 03A · Auditoría previa del índice permanente Google Drive
Confirmado: syncDriveBatch escribe registros importados sin índice y finishDriveSync puede dejar un índice obsoleto al quitar registros antiguos. No se cambia el significado de un índice existente ni se elige entre duplicados históricos. Nueva inspección RPC interna auditGoogleRemoteIndexes: lectura transaccional paginada 64 filas + 1 para continuidad, búsquedas agrupadas de índices y objetivos, conteos valid/missing/conflict/stale/excluded/invalid, cursor vinculado a revisión. No ruta HTTP, no escritura, no marca de migración completa, no cambios de proveedor, no escaneo masivo automático. Los conteos son diagnósticos: todavía no detectan duplicados sin índice entre páginas ni certifican integridad global. No se ejecutó contra producción. Paso siguiente: migración controlada con orden histórico, protección de escrituras concurrentes y cobertura completa; separar registro futuro de Drive. CI de fases 01 y 02 no aparece aún en API GitHub, sin aprobación ni despliegue. Pruebas sintéticas agregadas.

## 03B · Índice permanente para nuevas importaciones Google Drive
Nueva importación por syncDriveBatch: acumula solo registros recién creados; dentro de la misma transacción que pendingWrites lee índices en lote y sus destinos. Crea exclusivamente punteros ausentes. Si un puntero válido indica una identidad concurrente, rechaza la página y limpia caché de run para que una nueva sincronización pueda usar datos actuales, sin duplicar ese registro desde la página obsoleta. Punteros dañados/ajenos existentes se conservan para auditoría y ruta legacy (no se sobrescribe ni se elige ganador). No reindexa existentes ni declara migración completa. La protección de ausencia temporal sigue bloqueada en los mismos cinco caminos. No modifica Drime, metadatos históricos, esquema, archivos ni APK. Pruebas de clasificación, conflicto, transacción y propiedad. Una escritura de índice adicional por importación nueva es el intercambio deliberado por futuras lecturas puntuales. CI reapareció: #1008 en ejecución, #1009 cancelada, #1010 pendiente al iniciar este paso. Ninguna aprobación de fase SQL ni despliegue aún.
