# HAVANA CLOUD — Rendimiento y fragmentación Drime
Fecha 5 diciembre 2026. Fuente auditada 5a4a8a9d. Contrato 69: original intacto y SHA-256 obligatorio. No modificar producción con este documento.

## Dos trabajos independientes
A: tamaño máximo por archivo nativo (128 → 256 → 512 MiB → hasta 20 GB decimales), sin cambio de geometría. B: rendimiento de transporte, cantidad de peticiones, I/O SQL y experiencia visual. No presentar A como mejora de velocidad.

## Evidencia actual
- Fragmento fijo 5 MiB en NativeDrimePolicy.kt, NativeDrimeSource.kt, upload.ts, coordinator.ts (incluye recibos y progreso), cleanup.ts, transport.mjs (incluye scope de sesión, firma, listado y finalización), worker/index.ts (dos límites de recepción) y RPC worker.mjs. Auditar todos los consumidores antes de editar.
- Cada parte normal requiere claim transaccional (get + put), envío RPC, firma individual y PUT remoto, ack transaccional (get + put). Es un modelo lógico de cuatro operaciones de journal por parte, no un contador SQL medido; reintentos, transacciones internas, otras escrituras y facturación pueden diferir.
- Medición anterior de tres partes: 2.66 MB/s tramo proveedor, firma 13.6% y PUT 86.4% del tiempo observado. Muestra insuficiente para determinar velocidad global. No afirmar ganancia de velocidad sin medir.
- Cloudflare https://developers.cloudflare.com/durable-objects/platform/limits/ : límite saliente por solicitud DO 100 MiB y clave+valor SQLite 8 MB. https://developers.cloudflare.com/workers/platform/limits/ : memoria Worker 128 MB. Son techos, no recomendación de fragmento; buffers, RPC y concurrencia comparten memoria. Confirmar contrato real de Drime antes de ampliar parte; documentación pública encontrada no confirma geometría variable en este análisis.
- QA #1060 (47594134093) success: simulación de 103 y 3815 recibos; no transferencia física. Producción 6b245cc2-3bab-4ce9-bc00-9d4a17d6a876 activa, 256 MiB; telemetría 01:34:11–01:51 UTC sin muestras, no confirma estado de cola ni piloto real.

## Modelo comparativo, archivo de 20,000,000,000 bytes
| Fragmento | Partes (ceil) | Operaciones lógicas de journal (4 por parte) | Reducción de partes |
|---|---:|---:|---:|
| 5 MiB | 3815 | 15260 | 0.0% |
| 10 MiB | 1908 | 7632 | 50.0% |
| 20 MiB | 954 | 3816 | 75.0% |
| 40 MiB | 477 | 1908 | 87.5% |
No equivalen a lecturas/escrituras SQL observadas. No implican menor tamaño del original ni velocidad proporcional.

## Orden de optimización
1. Medir por etapas sin escaneos (prehash, transferencia, sign, PUT, ack, finish/verificación, miniatura, tiempo a primer fotograma y descarga). Comparar con Google en mismo dispositivo/red; métricas agregadas sin identificadores privados. Baseline 5 MiB.
2. Evaluar firma agrupada (API transport.signParts admite 1–8 números): no exponer URLs al cliente, scope privado comprobado para cada parte, expiración/reanudación, no cache de credenciales persistente. No enviar partes futuras a ciegas; ahorro limitado al tramo de firma, no reduce por sí solo escrituras de journal.
3. Diseñar v2 de geometría negociada por sesión, no por parte al vuelo. Guardar partBytes inmutable en journal y sesión; ausente = 5 MiB legacy. Cliente antiguo exige 5 MiB; PWA nueva opt-in primero; Android nuevo solo cuando se justifique una APK única. No cambiar posiciones ni ETags de una sesión iniciada. Fragmentos candidatos 10 MiB primero, 20 solo tras evidencia; 40 no recomendado sin perfiles de memoria. Contrato Drime/R2 validado mediante fixture privado explícito antes de nueva admisión. Asegurar límites de timeout, memoria, reserva, SHA-256, limpieza y rollback.
4. Si evidencia lo justifica, optimizar ledger creciente mediante recibos segmentados o filas por parte con transición atómica. No reducir durable ack ni permitir declarar éxito sin confirmación. Medir lecturas/escrituras y bytes almacenados separadamente; mantener compatibilidad legacy y evitar escaneos.
5. Concurrencia adaptativa acotada solo después de pruebas; red lenta favorece partes pequeñas elegidas al iniciar sesión. No duplicar motor. No variar chunkSize durante una sesión de geometría fija.
6. Validación: red estable/lenta/corte, hash de ida y vuelta, límite de memoria, transferencia real, cuotas, SQL, rollback, catálogo, reproducción y descarga. PWA antes que nueva APK. Mantener 5 MiB en producción hasta validar. 

## Puerta siguiente
Confirmación física 256 MiB pendiente. Preparar build exacto 512 pero mantener 256 hasta prueba. No confundir la simulación de 20 GB con respaldo real. No modificar código productivo, flags, almacenamiento ni datos por esta auditoría.

## 05 diciembre — preparación de firma agrupada (sin deploy)
Commit 2f031d1058564e0c72bb1243d51def5d187b5ea7 añade dos regresiones sintéticas en tests/drime-transport.test.mjs: lote de ocho firmas con respuesta en orden inverso e identidad explícita por parte; rechazo local de tamaños/números inválidos y rechazo de respuesta incompleta, duplicada, inesperada o URL ajena sin reintento. No demuestra autorización real del proveedor, vigencia de las firmas, ni vinculación criptográfica URL/parte para todo modo de ACL. Antes de usar lotes en runtime se requiere verificar alcance por parte, caducidad, memoria, y medición real. QA del commit pendiente al registrar. No se cambia runtime, límite, APK, SQL ni Google. Sigue pendiente el piloto físico 256 MiB; 512 no activado.

## 05 diciembre — cuantificación del journal y privacidad de firmas por lote
QA #1061 (47596434956) success. Commit 6bd3fb9539ae372021542336ecc8aea20690f196 incorpora prueba del coordinador real para cuantificar bytes JSON acumulados en claim/ack, tamaño máximo y número de operaciones lógicas en 256 MiB, 512 MiB y 20 GB; usa recibos sintéticos y comprueba fórmula contra serialización real en puntos de control. No es facturación, I/O SQLite ni velocidad de red. Commit 8e044e5a5fa31361178e0811e9830914296fb12a añade prueba sintética de scope por parte en firma agrupada: orden inverso, bucket distinto, parte intercambiada, sesión ajena, objeto incorrecto, parámetros duplicados y ACL pública. No se habilita firma agrupada: falta prueba de vigencia real, scope y contrato proveedor. QA de ambos commits pendiente. Conserva producción 256 MiB según último registro, fragmentos 5 MiB, APK y Google intactos. El próximo gate sigue siendo piloto físico 200–256 MiB y confirmación del hash/reproducción, seguido de build exacto 512. Ningún deploy ni modificación de datos.

## 05 diciembre — baseline #1063 confirmada y modelo segmentado
QA #1063 (47602082956) ambos jobs success, incluye pruebas de scope privado agrupado y amplificación. Logs job 145932404312: 256 MiB 52 partes, 104 get/104 put lógicos, 294394 bytes JSON acumulados; 512 MiB 103 partes, 206/206, 998289 bytes; 20 GB 3815 partes, 7630/7630, 1177537443 bytes, mayor escritura 308708 bytes, journal final 308624 bytes. Son JSON de fixture de ETags de 32 caracteres, no coste facturado ni bytes físicos SQLite. Commit 9ed4d19a56e0e344c2f9501ac5294305dcaab36f añade modelo aislado exclusivamente de pruebas que reutiliza claim/ack/complete actuales y compara segmentos 16/32/64: head acotado, segmentos completos inmutables, reconstrucción explícita y rechazo de segmentos faltantes/desordenados, prueba de lease tras restaurar el head. Umbral sintético de 20 GB: menos del 5% de bytes JSON del baseline; no implica reducción equivalente de filas, incorpora un put adicional por segmento. No hay transacciones reales en este modelo. QA pendiente. Antes de cualquier runtime: ensayar atomicidad real (sello+head), rollback, cleanup acotado de segmentos, compatibilidad con journal legacy, lectura final por claves exactas y medición de filas facturadas. No migrar sesiones activas ni habilitar sin evidencia. Sigue pendiente piloto físico 256 MiB, 512 sin activar. No deploy ni APK nueva.
