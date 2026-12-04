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
