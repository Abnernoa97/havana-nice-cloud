# GAL — Auditoría profunda de latencia (01-01-2027)
Base candidata GAL05A: 4291371ff22342f545d9453205df9f53e249ecc0. Sin despliegue de servidor ni cambios en subida, D1, cuota, retención o autenticación.

## Hallazgos comprobados en código
- NativePhotoMessages: dos lectores rápidos, pero NativePhotoStore.readSmallPhoto y verifiedPhotoPage compiten por el mismo monitor del escritor. Un inventario de 32 filas puede verificar cuerpos completos bajo ese monitor. La ruta pequeña previa verifica y vuelve a abrir el cuerpo.
- native-photo-port.ts: timeout rápido 1500 ms, luego flujo serializado de lectura con timeout de inicio 15000 ms y reintentos busy. No equivale a tiempo observado en teléfono.
- GalleryThumbnail: la espera de lectura nativa puede bloquear inicio remoto; algunas rutas consultan thumbnail, grid y preview. Importante diferenciar copia confirmada de ausente.
- Publicar manifiesto de miniaturas reinicia el lector y limpia caché caliente (24 MiB/512); falta demostrar frecuencia en dispositivo y definir invalidación exacta por revisión antes de cambiar.
- Drime: respuesta de derivada atestada private,no-cache,max-age=0,must-revalidate; otra ruta no-store. No cambiar seguridad de caché HTTP. Google tiene ruta de caché de miniatura en servidor. El tiempo remoto requiere medición separada.

## GAL04A
Lectura pequeña verifica exactamente los bytes devueltos en una sola pasada fuera del monitor. Conserva validación y reconsulta recibo exacto bajo monitor. Inventario por página toma snapshot y verifica fuera del monitor, luego cruza filas exactas actuales mediante una consulta SQLite local acotada. Escritura/retención sin cambios. No añade almacenes. Prueba unitaria de integridad y fase de laboratorio con 64 miniaturas y 128 lecturas concurrentes con inventario, obtiene p50/p95/max sintéticos.

## Aceptación pendiente
CI Android y laboratorio aislado; después comparar S23 con copias existentes, visita inicial, retorno, durante sync y en pausa, sin conexión. Tiempos por etapa (cola/monitor/I/O/bridge/decodificación). Ninguna promesa de latencia en teléfono sin medición física. No instalar ni interrumpir la sincronización actual. Si persiste demora, investigar invalidación del manifiesto y escalado de fallback de forma independiente.
