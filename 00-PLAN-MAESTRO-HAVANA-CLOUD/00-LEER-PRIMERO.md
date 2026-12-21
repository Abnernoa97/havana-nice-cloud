# HAVANA CLOUD — PLAN MAESTRO ÚNICO

**Corte verificado: 14 diciembre 2026, México (15:11).** Proyecto `Abnernoa97/havana-nice-cloud`, rama `main`. No HAVANA NICE V2.

## 00 · Estado operativo y autoridad

**PWA1596 publicada tras confirmación del propietario de subidas terminadas.** Versión `2eb17338-e4c8-4363-a381-e5dc739a1de8`, deployment `4b62d4a1-f5b7-4935-847c-8318c4033d12`, tráfico 100%. Fuente y QA del PR74 descritos abajo. Rollback 1595. No APK, cambios de motor ni SQL. Corrección acotada a respuestas de miniaturas sin Content-Length/MIME parametrizado; no declarar todas las imágenes del teléfono resueltas. La nota de candidato siguiente queda como historial de la pausa anterior. Orden manual de carpetas sigue sin modificaciones en este paquete.

**19 dic 2026 — candidato PWA1596 listo, NO activado.** PR [#74](https://github.com/Abnernoa97/havana-nice-cloud/pull/74), main `ca08b34d628ca53840c25ae29a394aac6387ff1c`: recuperación de miniaturas admite imágenes transmitidas sin Content-Length y normaliza MIME con parámetros, conservando límite 1 MiB y validación exacta de longitudes declaradas. 57/57 pruebas dirigidas; regresión nueva falla sobre la lógica anterior. CI [50572406833](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/50572406833) ambos trabajos success, build `55e3c35f-fdb1-4d06-a73f-d6b67f59358a` success, versión `2eb17338-e4c8-4363-a381-e5dc739a1de8`. Worker ETag/runtime/22 bindings idénticos a 1595. Preflight 20 dic 02:53 UTC encontró dos POST recientes `/api/drime/upload/direct-v2`; confirmar lote terminado antes de activar. Producción sigue 1595, rollback candidato→1595. No SQL/motor/Android/SW alterados. No atribuir todas las miniaturas ausentes a esta corrección: falta caso concreto de carpeta/proveedor y aceptación física.

**Alcance GAL-N vigente:** N01/N02/N07 con correcciones publicadas y aceptación física pendiente; N03 portadas de video, N04 preview/HD, N05 retorno carpetas, N06 primer frame y N08 comparativa pendientes de completar/verificar. SO-01 no sustituye este plan. Nueva solicitud: orden libre de carpetas en pantalla Cumpleaños; el código ya tiene pulsación larga, reordenamiento en bordes, movimiento al centro y `/api/folders/reorder`. Aclaración pendiente del usuario: ordenar, mover dentro de otras, o ambos. Ningún cambio de gestos ni movimiento de datos ejecutado por esta revisión.

**Actualización operativa 18 dic 2026, 22:08 México (19 dic 04:08:13 UTC).** PWA **1595** al 100%, rollback **1594**. SO-01 publicado: reconstrucción de recibos faltantes exclusivamente para miniaturas Drime JPEG <=128 KiB con tamaño/SHA-256 idénticos al descriptor del catálogo offline confirmado y opt-in vigente. Automatismo en revisión ordinaria del inventario, una vez por apertura cuando hay más claves físicas que recibos; usa escritor y lock existentes, revocación por epoch y catálogo vigente. No descarga, elimina ni reescribe imágenes. Desconocidos, Google sin prueba y previews generados permanecen intactos. PR [#73](https://github.com/Abnernoa97/havana-nice-cloud/pull/73), fuente `d66bc6c8bf0312bd2b9939d3e950a388d26a2ccd`, CI [50441164835](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/50441164835) ambos trabajos success; 13 pruebas locales, ráfaga de 1502 restauraciones simuladas, permisos/revocación/reinicio. CF build `f1712d54-c4ac-4b14-92b2-1677483cfa78` success; deployment `ebb3d2e7-69e6-49e6-b0e8-2ef53fd50bfc`, mismo ETag Worker/runtime/22 bindings, preflight 0 eventos de transferencia coincidentes en cinco minutos. No publicar APK en este paquete. Aceptación física pendiente: NO afirmar restauradas las 1502 del Samsung, cuya pertenencia/desciptores no se han leído. No resuelve expulsión futura de WebView ni catálogo completamente perdido. Auditoría nativa: NativePhotoStore ya usa filesDir + SQLite, pero es complemento acotado 32/64/128 MiB y matchNativeAwarePhoto depende de recibo web previo; independencia de catálogo/recibos e importación durable pendientes. Estado general Smart Offline sigue abierto, no cerrado ni garantizado por esta publicación.

**Actualización operativa 18 dic 2026, 21:29 México (19 dic 03:29:17 UTC).** PWA **1594**, 100% verificado en Cloudflare; rollback inmediato **1588**. GAL-N01/N02/N07 integrados PR #72, fuente funcional `5522958390c217f41f977725ec9e2c6e8b83731f`, CI candidato [50437232974](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/50437232974) ambos trabajos success, build `4d788e75-a62c-44c8-9990-7ba7b7951323` success, deployment `5899412f-8ac6-4f08-a86e-494b1111c6ac`. ETag Worker idéntico, runtime y 22 bindings idénticos a 1588; usuario autorizó y confirmó sin subidas, preflight cinco minutos 0 eventos de transferencia coincidentes. Cola local Drime 512, ráfaga sintética 400/400, 66/66 pruebas dirigidas, presupuesto JS intacto. Pendiente aceptación física; no borrar caché ni reinstalar. Android no publicado. Samsung S23 Ultra: se investiga posible expulsión de almacenamiento por presión de disco; persistencia ya se solicita y diagnóstico local manual existe (Perfil → Smart Offline → Más opciones → Diagnosticar copias offline y solicitar protección). No confundir cuota estimada del origen con disco físico ni declarar causa cierta sin evidencia de ese dispositivo. Contadores de recibos oficiales no incluyen grid-preview generado. Sin cambios extra en offline ni SQL para esta investigación.

**Android 1.1.52 (code 54), candidato aprobado sin publicación — 16 dic 2026.** Incidencia física: lote Drime 124/125, 100% bytes, fase registering; cancelación local del anterior y nuevo lote 1/4 0%. Se verificó vulnerabilidad en `UploadScheduler.kt`: cola fresca no elegible para despertar y sucesores BLOCKED impedían detectar predecesor dormido. Corrección solo scheduler: reconocer galería fresca elegible, una raíz ENQUEUED en backoff >30 s con sucesores BLOCKED, nunca RUNNING, conservar límite de reactivación y lock único; reevaluar después del append confirmado. No cambios a motores, Worker, PWA, diarios ni SQL. SHA `c53c73062251741c7ec314b07b9e83b67274fd68`, [CI 49946341760](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/49946341760), [APK no-debug 49946341848](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/49946341848), ambos success con firma original. Pendiente autorización de publicación e instalación encima de 1.1.51, prueba física de nuevo lote y confirmación remota Drime; no atribuir causa exacta al proveedor sin evidencia.


**Actualización operativa 16 dic 2026, 11:06 México (17:06:50 UTC).** PWA **1588**, 100% de tráfico verificado en Cloudflare; anterior **1581** disponible para reversión de código/activos. SHA funcional `64601c5815300fc0a5699583124f2fdee43a9613`, [CI 49853887984](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/49853887984) ambos jobs success; build Cloudflare 9f594c02-f162-4e5a-a4e1-9e58a1c029a2, deployment ef69358e-5fb1-4f6a-94b1-4bff945bf23f. Cambios de galería/caché de miniaturas Drime y pruebas; mismo ETag Worker, runtime y 22 bindings. Preflight 0 eventos de transferencia coincidentes en últimos 5 min (no demuestra ausencia absoluta de transferencias directas); propietario autorizó continuar. Entrada privada abre en navegador sin sesión. Pendiente aceptación física de las miniaturas reales, comparación de reapertura y SQL observado; no borrar caché ni reinstalar. Android sin nueva APK.


Único tablero vigente. Los demás capítulos son contratos, procedimientos y evidencia, no planes paralelos. Una versión o tarea antigua nunca prevalece sobre este índice. No confundir publicación, CI y aceptación física.

| Referencia | Estado |
|---|---|
| Producción web/backend | Worker **1596**, 100% verificado tras confirmación de fin de subidas |
| Reversión inmediata | Worker 1595; revertir código/activos no revierte datos |
| Android | Manifiesto de lote aprobado 1.1.51, versionCode 53, non-debug, package com.havananice.cloud; no afirmar versión instalada en cada dispositivo |
| Calidad del último código funcional | [CI 50441164835](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/50441164835), ambos jobs success |
| MOVE07 | Publicado 06:33:08 UTC; aceptación física pendiente |
| SQL | 811964 lecturas / 30542 escrituras acumuladas de cuenta UTC 14 dic al 21:11:47; 16.24% / 30.54% de cuotas 5M / 100k. No coste aislado de cada operación |
| Repositorio | main, protected=false en API GitHub al corte; no presumir reglas administrativas adicionales |

**Orden:** DEP06 documental → aceptación física MOVE07 y cierre de pruebas SQL masivas → M01–M06 de mantenimiento estructural. No optimizar consultas marginales a costa de integridad. No reabrir trabajos cerrados por sus números antiguos. No desplegar durante subidas ni modificar originales, caché privada, sesión, cuentas o cola de transferencia sin autorización y controles.

## Smart Offline nativo · SO-01–SO-05 · prioridad retomada
Solicitud vigente del propietario: las copias nativas deben sobrevivir a la pérdida de registros WebView; ninguna falta de espacio debe eliminar copias existentes. GAL-N y orden manual de carpetas quedan pendientes mientras se trabaja este bloque.

| Punto | Evidencia y siguiente criterio |
|---|---|
| SO-01 Recuperar sin red | Publicado en PWA1595; solo miniaturas con identidad/tamaño/SHA exactos en snapshot autorizado. No acredita las 1502 del teléfono. |
| SO-02 Índice nativo independiente | Pendiente. NativePhotoStore ya tiene SQLite propia, pero cache.ts exige settings + snapshot + recibo IDB antes de llegar al puente. Hace falta persistir autorización/opt-in/catálogo necesario y resolver la copia desde Android sin inventar recibos ni saltar revocación. |
| SO-03 Almacenamiento Android | Base existente filesDir + SQLite, escritura verificada antes del recibo. Pendiente cerrar importación durable (hoy oportunista, omite si puente ocupado), política de capacidad y migración sin pérdida. No usar cacheDir. |
| SO-04 Recuperación de índice | SO-01 web parcial; recuperación nativa completa pendiente. Un archivo sin identidad verificable se conserva pero no se presenta como autorizado. El nombre UUID actual no permite reconstruir por sí solo cuenta/revisión/kind. Diseñar metadatos recuperables y commit/reconciliación con cancelación/logout. |
| SO-05 Falta de espacio | Gate físico/reservas existente. Candidato SO-05A conserva TODOS los .photo finalizados aunque falte recibo; limpieza por presión solo de .tmp antiguos, nunca fotos. Pendiente estado visible de falta de espacio y prueba Android. |

**SO-05A candidato, no publicado en APK:** la rutina anterior podía eliminar .photo sin recibo tras 24h bajo presión de espacio. No demuestra causa histórica del Samsung. Cambios solo NativePhotoFiles y pruebas: preservar .photo aun con índice vacío, conservar guardas de ruta/symlink/edad y contar sus bytes. Si no cabe una copia nueva, se rechaza la nueva sin desalojar las existentes. No cambia motor, Worker, D1, cuotas, esquema, firma, package ni versión. Preparar una actualización nativa del bloque completo; no dar por aplicado en teléfono por pasar CI.

**Aceptación requerida:** reinicio sin red; recibos WebView ausentes con copia nativa válida; índice inconsistente; poco espacio; corte entre cuerpo y recibo; identidad/revisión distintas; opt-out/logout; coexistencia con cola de subida. Usar datos sintéticos primero, nunca borrar datos del usuario para simular pérdidas. SQLite del teléfono no es SQL facturado de Cloudflare. Publicación, instalación y aceptación física se registran por separado.

## 01 · Arquitectura y mantenimiento

- [x] DEP01–05: 93 documentos antiguos retirados del árbol, con historia íntegra en Git; 105 archivos iniciales → 12 retenidos + capítulo MOVE = 13 antes y después de DEP06 (reducción neta 87.62%).
- [x] DEP06A: índice vigente, README resumido, capítulos clasificados por responsabilidad, estados históricos etiquetados, referencias Markdown relativas obsoletas corregidas.
- [ ] DEP06B: traslado físico de capítulos únicamente si se verifica el inventario completo de consumidores. La búsqueda de código GitHub es incompleta; conservar rutas canónicas evita romper enlaces o automatizaciones. No añadir duplicados ni archivos-puente. Los dos archivos qa/ conservan ubicación exacta.
- [ ] M01: inventario de responsabilidades, dependencias, tests y límites; baseline exacta.
- [ ] M02: modularizar Worker sin alterar API, autorización, transacciones, proveedor o SQL.
- [ ] M03: modularizar App.tsx sin modificar navegación, estado, gestos o motores.
- [ ] M04: consolidar funciones redundantes con equivalencia demostrada; no borrar contratos de tipos o casos negativos por intuición.
- [ ] M05: revisar CSS, dependencias y código muerto; conservar diferencias de cascada no certificadas.
- [ ] M06: auditoría integral, comparación de tamaño y comportamiento, pruebas y publicación autorizada.

Base 14 dic: 621 archivos antes de DEP06; src/ 240, worker/ 24, android/ 96, tests/ 155. Worker/index.ts 256556 bytes (límite interno 256643), App.tsx 193974 (límite 198342). No son límites de Cloudflare. Último JS inicial comprimido 140271 bytes, límite 141435. No aumentar presupuestos para aprobar pruebas. P1–P7 y App.tsx 80/80 son cierres anteriores, no nuevas tareas.

Evidencia: [P1 depuración estructural](93-PLAN-P1-DEPURACION-ESTRUCTURAL.md) · [P7 auditoría integral](99-PLAN-P7-AUDITORIA-INTEGRAL.md).

## 02 · SQL, catálogo, caché y rendimiento

Capítulo único: [102 — SQL, motor y catálogo](102-PLAN-SQL-MOTOR-CATALOGO.md).

- [x] SQL07D1/D2/E1/E2/F2A publicados inicialmente en Worker 1561; siguen en 1566.
- [x] Arranque, navegación Drime/Drive, HD y resume con muestras físicas de 172/138/146 lecturas en minutos observados; agregados no equivalen a coste causal de cada gesto.
- [x] F11: enumeración duplicada de cuentas (32 registros lógicos por par) de bajo impacto; propietario decide no intervenir en costes marginales. No crear caché adicional de cuentas por rutina.
- [ ] Prueba física de lotes 400 archivos, dos dispositivos, movimiento masivo, descargas y reconciliación. Comparar antes/después con contadores de filas reales y telemetría lógica, ventanas UTC y retardo de agregación. No agotar cuota.
- [ ] Validar NAT-SQL-03A antes de habilitar registro Google directo; capacidad real de cuentas y prueba física pendientes.
- [ ] Resolver pausa de sincronización automática completa Drive únicamente con evidencia de que no vuelve a escanear el catálogo. IA02–04 / SQL04B / OPFS solo si aparece coste material demostrado. No reabrir R2 shadow/backfill cancelado.
- [ ] Video: separar primer frame, Range 206, caché nativa y latencia proveedor antes de tocar transporte.

Preservar un único catálogo, revisión incremental, caché local validada, acceso directo, identidad/ACL y recuperabilidad. No purgar miniaturas ni copias sin autorización. No confundir lectura lógica con fila facturada.

## 03 · Motores, almacenamiento y Android

- [Contrato de integridad de originales Drime](69-CONTRATO-INTEGRIDAD-ORIGINALES-DRIME.md) — bytes y metadatos originales, sin conversión del maestro.
- [Evidencia Direct V2](91-CIERRE-BACKEND-DIRECT-V2.md) — histórico; conservar idempotencia, recibos, reserva, recuperación por identidad y digest, sin completar dos veces ni repetir una operación ambigua.
- [Protección de firma Android](64-PROTECCION-FIRMA-ANDROID.md) — misma firma/package, versionCode creciente, non-debug, previous, instalación encima sin borrar datos. Revisar higiene de historial sin force-push por rutina.

Drime y Google Drive independientes. Mantener motores de subida/descarga, geometría, concurrencia, un runner/cola/lock Android, WorkManager/UIDT, cancelación, reanudación, validación y progreso confirmado. Los límites históricos 128/256/512 MiB y 20 GB no son requisitos actuales. No confundir ensayo 10 GB con capacidad o velocidad universal. Centro de transferencias desplegable queda futuro; no implementado. No tocar motores por limpieza documental o modularización.

## 04 · Interfaz y experiencia

- [105 — MOVE01–07](105-MOVE-EXPLORADOR-JERARQUICO.md): navegación de destino local, confirmación única, mover al centro de carpeta incluso vacía, conservar descendientes. Incidencia ghost/scroll corregida y publicada 1566; validación en teléfono pendiente. Cancelación y limpieza local sin nuevas consultas por diseño, no certificación física de coste cero.
- [Acta CSS 60/60](43-ACTA-CIERRE-OPERATIVO-CSS-60-CON-EXCEPCIONES.md): aceptación operativa con excepciones; 8 solapamientos y 66 diferencias de valor P1 no se eliminan sin equivalencia calculada.
- Preservar miniaturas, HD, navegación rápida, portadas, vistas independientes, contadores verificados y accesibilidad. No reintroducir conversión del original de video ni falsos ceros. Separar evidencia de PDF legacy, HEVC y latencia de original no confirmada.

### GAL01–02 · Rendimiento percibido, 14 dic 2026

GAL01 físico: informe del propietario 21:28:12 UTC. Drime 3088/3088 localizadores directos, 3087 con miniatura registrada. Miniatura visible origen desconocido P50/P95 Drime 525/8852 ms (128 recientes de 230), Google 159/308 (63); Google local 19/73 (36); Drime capa foto 0/76 (8). Drime original 9553 ms una muestra. 848 errores miniaturas acumulados sin separación proveedor/ventana. Catálogo 609 intentos, 172 304, 404 delta, 33 completos; contadores de fallo no necesariamente misma ventana. SQL cuenta 812295/30680. No inferir causa exacta ni tiempo a píxel.

GAL02A: tres bootstrap completos 10404/10405/10406 registros confirmados por traza previa; los registros lógicos no son filas facturadas. Código Drime usa memoria 32 MiB/1024, retención física existente 16 candidatos y 1.5 s, revalidación autenticada de derivados, lectura local 250 ms. El tiempo desde asignación de src incluye posible espera lazy, transferSize=0 no demuestra disco local con SW. No cambiar caché, límites o transportes sin separar fases.

GAL02B1 candidato: ampliar solamente métricas locales existentes (antes de solicitud, espera respuesta, cuerpo y JPEG de memoria) con campos opcionales de Resource Timing y origen SW indicado; mantener categorías históricas y buffers acotados. Sin nuevos observadores, peticiones, persistencia, SQL, Worker, SW, motores o política visual. No es aún mejora de latencia; QA y publicación controlada pendientes. GAL02B2 candidato: indexación local de manifiesto coalescido, sin cambiar permisos, recibos, bytes, escritura, TTL ni transporte. Reutiliza el primer registro por clave; claves duplicadas conservan el primer resultado incluso si no está autorizado. Snapshot nuevo invalida por identidad; arreglos pequeños/malformados mantienen búsqueda anterior. Simulación 10406 registros/128 búsquedas: 665985 comparaciones frente a 10406 visitas de construcción + 128 consultas; no KPI físico. Propietario autoriza acumular cambios independientes con QA por paso y una única publicación al concluir transferencias. Candidato B1 aprobado CI 49398467431; producción 1566 permanece hasta cierre de paquete y preflight. B2 aprobado CI 49401523305 (478 extendidas, 87 interacciones por viewport, sin fallos, +176 B gzip respecto de B1). GAL02C candidato: alinear la consulta de memoria de miniatura Drime con la condición de visibilidad ya usada por el cargador remoto. Evitar consulta/URL demasiado temprana de mosaicos aún lejos del viewport, consultar al acercarse y conservar la condición habilitada tras decodificar. Sin cambio al visor, límites de memoria, autorización, Service Worker, almacenamiento, transporte o recuperación. No garantiza evitar toda solicitud (el cargador nativo puede iniciar antes del efecto); beneficio físico pendiente. QA independiente antes de continuar. GAL02C aprobado CI 49402332970, 478 pruebas extendidas y 174 interacciones de navegador. GAL03A candidato: agregar agrupación ordenada de media por carpeta a la misma pasada del índice de portadas ya existente; selección por clave sin nuevo filtro global al navegar. Conserva raíz null/undefined, claves huérfanas, duplicados, orden y referencias, y reconstruye al cambiar el catálogo; no altera portadas, gestos, visor, SQL ni transporte. Costo adicional: un índice de referencias (O(n), sin bytes multimedia); beneficio físico por verificar. GAL03A aprobado CI 49412115532, 478 pruebas extendidas y 174 interacciones de navegador, +17 B gzip. GAL03B candidato limitado a presentación: compartir un Intl.DateTimeFormat por render de colección (sin cachear zona horaria entre renders); conservar fecha inválida y formatear tamaño y duración una vez por mosaico. No memoizar miniatura ni autorización; DOM y gestos intactos. Beneficio físico no medido. GAL03B aprobado CI 49412595795, 478 extendidas, 174 interacciones de navegador y +82 B gzip. GAL03C: el visor fijo conserva la galería montada; se añade exclusivamente una prueba de regresión Chromium al álbum virtualizado de 640 registros sintéticos ya existente, para verificar regreso desde una posición desplazada y conservación del nodo miniatura decodificada y URL. No introducir restauración de scroll, listeners ni cambios runtime antes de evidenciar fallo. GAL03C aprobado CI 49413106562 (182 interacciones). GAL03D aprobado CI 49416642334 (188 interacciones y 478 extendidas): reapertura y retorno por historial preservan mosaico y scroll en Chromium. GAL04A aprobado CI 49418001680 (196 interacciones y 478 extendidas): reapertura en álbumes sintéticos de 500 por proveedor; servidor registra exactamente un original Drime intencional por viewport. GAL04B candidato: medir solo solicitudes explícitas exitosas de miniatura Drime desde admisión hasta cabeceras fetch y desde cabeceras hasta lectura/ensamblado del cuerpo; categorías nuevas independientes de ResourceTiming, sin alterar cola, límites, permisos, caché, solicitudes o SQL. No representa tiempo del proveedor aislado ni decodificación física. GAL04B aprobado CI 49418483689 (196 interacciones, 478 extendidas, JS inicial gzip 140877 bytes, +98 frente a GAL03D). GAL04C candidato: explicar en el informe copiable los alcances de cola, cabeceras, cuerpo, capa decodificada y HIT/MISS, advertir que ausencia no significa cero y que los percentiles independientes no son aditivos. Sin nuevas mediciones, I/O ni cambios de motor. Próxima decisión de rendimiento requiere datos físicos del candidato publicado bajo control. QA independiente y publicación única pendientes. Modularización M02–06 pospuesta por decisión del propietario; seguridad y estabilidad por encima de limpieza.

## 05 · Seguridad y protocolos

[04 — protocolo de cambios](04-PROTOCOLO-DE-CAMBIOS.md) · [64 — firma Android](64-PROTECCION-FIRMA-ANDROID.md) · [69 — integridad Drime](69-CONTRATO-INTEGRIDAD-ORIGINALES-DRIME.md).

GitHub contiene fuente; no subir secretos ni datos privados. No mezclar HAVANA NICE V2, galería pública, pilotos ni almacenamiento privado. Publicación manual: QA exacto de candidato, build trazable, verificar head, firma si APK, bindings/runtime, actividad de transferencias, autorización y rollback. CI no publica automáticamente. No modificar reglas administrativas, tags, releases, ramas o historial sin autorización separada. main aparece protected=false; revisar permisos/rulesets antes de afirmar protección efectiva.

## 06 · Validación física única

[41 — protocolo físico](41-PROTOCOLO-ACEPTACION-FISICA.md) · [qa/compare-physical.mjs](qa/compare-physical.mjs) · [qa/release-evidence.json](qa/release-evidence.json).

Los archivos qa/ son evidencia histórica del candidato plan92; el workflow exige literalmente su ruta y estado BLOCKED_ACTIVE_UPLOAD. No convertir ese marcador en estado live ni editarlo para forzar una publicación.

- [ ] Android Samsung, iPhone PWA, escritorio: MOVE07 (soltar, cancelar, pérdida de captura, cambio de pantalla, carpeta vacía/anidada, preservar todos los hijos, volver y comprobar contenido).
- [ ] SQL: lotes grandes, operaciones masivas, dos dispositivos y descargas; verificar recuperación, continuidad de catálogo y cuenta/proveedor.
- [ ] Offline/OPFS: foto/video real autorizado preparado, modo avión, seek, cierre/reinicio, reconexión, cuota, identidad/versión/recibo, fallo parcial y archivo corrupto. Ausencia en catálogo vacío/parcial o error de red no acredita borrado. No eliminar copias para probar. Contrato técnico [Native video offline](../docs/NATIVE_VIDEO_OFFLINE_CACHE_RECOVERY.md).
- [ ] Visor: originales/HD, miniaturas, latencia, Range, HEVC cuando proceda, PDF legacy, sesión/OAuth, contadores y vistas. No confundir vista rota con pérdida de original.
- [ ] Publicación: evidencia del dispositivo y proveedor, versión, fecha, alcance, SHA/build/CI, medidas, excepciones y rollback. QA sintético no equivale a dispositivo físico.

Las siete pruebas CSS comunicadas por el propietario en noviembre y las pruebas sintéticas OPFS anteriores son evidencia histórica acotada; retención continua 24/48/72h dispensada entonces, no certificada ni un bloqueo retroactivo. P1–P7 automatizado cerrado; física actual no certificada. No duplicar matrices antiguas.

## 07 · Historial DEP y navegación

| Lote | Registro |
|---|---|
| DEP01 | [28 retirados](https://github.com/Abnernoa97/havana-nice-cloud/commit/4f8c170661df8098c98755ada9169feac52be937) |
| DEP02 | [10 retirados](https://github.com/Abnernoa97/havana-nice-cloud/commit/697fd7f3bbdc273158d060c5323fc7dbb27d262f) |
| DEP03 | [24 retirados](https://github.com/Abnernoa97/havana-nice-cloud/commit/bf3078d2a52df79c07e81dcca12f8c45a7a56d79) |
| DEP04 | [25 retirados](https://github.com/Abnernoa97/havana-nice-cloud/commit/37c1ea0ffa132d6690eaef81e728734da0f3ef64) |
| DEP05 | [6 retirados](https://github.com/Abnernoa97/havana-nice-cloud/commit/53deab7978a061df128ee2c74fc81569d08ec88e) |
| DEP06A | Organización lógica, conciliación y actualización documental; sin cambios runtime ni publicación |

[Índice anterior íntegro](https://github.com/Abnernoa97/havana-nice-cloud/blob/42cf4326e81f0bc0e47180f04047fc6fa212c62e/00-PLAN-MAESTRO-HAVANA-CLOUD/00-LEER-PRIMERO.md) conserva todas las decisiones, lista exacta de documentos retirados, contratos, matriz §§06–08 y evidencia de SQL07F5. [Árbol histórico original](https://github.com/Abnernoa97/havana-nice-cloud/tree/237c6f7554e8abe2868fd862780a484a747a6187/00-PLAN-MAESTRO-HAVANA-CLOUD/) conserva los 105 archivos de origen. [README histórico de noviembre](https://github.com/Abnernoa97/havana-nice-cloud/blob/42cf4326e81f0bc0e47180f04047fc6fa212c62e/README.md) conserva las publicaciones y límites de esa etapa, no son requisitos actuales. No se reescribe historia.

Las rutas de 11 Markdown y 2 QA se mantienen como identificadores estables; los seis capítulos de este índice organizan sus responsabilidades sin duplicación. Si se aprueba un traslado físico posterior, primero verificar consumidores del repositorio y enlaces externos, y conservar QA intacto.
