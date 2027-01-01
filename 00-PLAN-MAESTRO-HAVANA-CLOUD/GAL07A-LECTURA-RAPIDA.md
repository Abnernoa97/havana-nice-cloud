# GAL07A — Prioridad física, binario y trazas de miniatura
01-01-2027. Base GAL06A 6df51bb06a5746f59c3aa76f6ab1dc6616d509cb. GAL04A y GAL06A pasaron laboratorio de interfaz original desconectado.

## Causas confirmadas
El puente admitía 4 solicitudes rápidas y 2 especulativas, pero Android tiene 2 trabajadores. Las precargas podían ocupar ambos. El lector rápido convertía el cuerpo a Base64 en Kotlin y volvía a decodificarlo en JS incluso cuando el WebView admite ArrayBuffer. El timeout de 1500 ms podía escalar al carril compartido de streaming (inicio 15000 ms); no hay mediciones físicas de frecuencia o duración real aún.

## Corrección
Ajustar admisión a 2 solicitudes activas, máximo 1 especulativa. No altera el sincronizador. Entrega binaria para miniaturas verificadas <=128 KiB, opt-in con chequeo de capacidad, validación de metadatos y tamaño exactos y todas las comprobaciones de acceso/generación existentes. Compatibilidad Base64 y flujo grande intactos. Reservar un trabajador puede reducir precarga alrededor del área visible; prioridad es lo que está en pantalla.

## Trazas
Diagnóstico local existente informa P50/P95 de cola JS, viaje de puente, timeout rápido, cola Android, verificación de permiso, lectura física y revalidación local, cola streaming e inicio streaming. Sin IDs, URLs, disco adicional, servidor ni D1. El tiempo de lectura física incluye consultas/bloqueo del recibo, no solo I/O. No sumar percentiles independientes. El timeout de 1.5 / 15 s se mantiene deliberadamente hasta evidencia real: una respuesta ausente no demuestra que la copia no existe.

## Pruebas
15/15 pruebas unitarias locales: reserva de capacidad visible, cancelación, compatibilidad antigua, binario válido/rechazo, medición anónima, diferencia timeout/miss, flujo largo intacto. Lab Android comprueba entrega binaria si WebView soporta el formato. Pendiente CI de GAL07A y medición S23 con sync activo/pausado. Sin publicar.
