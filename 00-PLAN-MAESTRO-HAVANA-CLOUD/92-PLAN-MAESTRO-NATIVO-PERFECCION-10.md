# HAVANA CLOUD — Plan Maestro 92 · Perfección nativa 10/10
Fecha de inicio: 10 diciembre 2026, hora México (11 diciembre UTC).
Estado: PLAN ACTIVO · 7/48 criterios nuevos certificados · NO DEPLOY.

## 0. Punto de partida cerrado
El propietario cierra la etapa anterior como base funcional, no como certificación de perfección. No reabrir planes 63, 65–72 o 74–91 por rutina ni repetir sus benchmarks. Las excepciones operativas aún no resueltas pasan exclusivamente a este plan. Valoración de partida 8.2/10 (juicio de auditoría, no métrica instrumental); 10/10 es objetivo de aceptación, no garantía de ausencia de fallos.

- Android 1.1.39 (versionCode 41, com.havananice.cloud, non-debug), release 48720233121, SHA256 f864c2612d1841f665059203b228f657109b890bf3ab99cd4438567a02743e37. Fuente Android 00ef72ee424cccda7dfb943dac25f06c4616a58c, main base 8204d9f7696a3b9f71b6f5f7d2afc49188a69fc5. Firma instalada preservada.
- Backend activo 1372 (47754846-9896-492b-8fb2-faa01408a1c8), bridge privado 57 (fb2681e3-e1ed-4d0e-808b-b2f8e0ecd76f), ambos 100%. Direct V2 habilitado; rollback backend 1371, bridge anterior 53. PWA estable preservada separadamente en el build; no asumir que main frontend equivale byte a byte a producción.
- QA 48719700380: suite principal 337/337, extendida 399/399, compilación non-debug 48719700424 aprobada. El laboratorio 48714208280 verificó 10 GB decimales, 150 partes, 238.9 Mbps y digest; la comparación 128 MiB fue de geometrías Drime, no de teléfonos ni Google. No repetir pruebas de 10/20 GB.
- Validación física del propietario: captura 9 completados / 1 cancelado, cola local sin actividad visible tras 1.1.39. No prueba liberación de reserva remota, eliminación de sesión ni recuperación automática. No eliminar el original.
- Drime 2 TB según propietario; Google Drive permanece disponible. Capacidad y reserva se comprobarán al admitir; no suponer 2 TB libres.
- Evidencia de código actual: Direct V2 admite >=5 MiB, geometría 5/64 MiB, hasta dos PUT por ventana y techo 10 GB; legacy atiende archivos pequeños y sesiones previas. Direct finish carece de la misma cadena de derivados del legacy. Google adapta bloques de 256 KiB a 8/16 MiB y reconcilia offset. Audio nativo actualmente Google. Lectura directa Drime requiere descriptor exacto/autenticación; históricos incompletos y descubrimiento aún pueden depender de catálogo. No atribuir el bloqueo concreto a un estado remoto no observado.

## 1. Objetivo y reglas no negociables
Drime será proveedor principal de nuevas fotos/videos elegibles, con Google como alternativa explícita o por política de capacidad preadmisión verificable. No migrar existentes ni cambiar el proveedor de una sesión ya iniciada. Audio solo cambia si se diseña y acepta su compatibilidad completa; no romper Google Audio. Una cola coordinadora, dos motores lógicos independientes (Google y Drime), estrategias internas por tamaño; legacy de Drime restringido a recuperación de sesiones existentes, hasta su retirada demostrablemente segura. No construir un tercer motor permanente. Meta de experiencia: igualdad o superioridad medible respecto de la integración Google de HAVANA CLOUD, no afirmar equivalencia con tecnología privada de la app oficial de Google.
- Originales inmutables, SHA-256 cuando soportado, nada de pérdidas, borrados, migraciones masivas, resubidas ciegas, cambios de permisos o limpieza de caché/datos. Operaciones de papelera/restauración y limpieza remota únicamente con consentimiento explícito y evidencia exacta; pruebas destructivas solo fixtures aislados autorizados, nunca biblioteca personal.
- Caché durable en dispositivo (Android/OPFS); R2 privado de Drime es origen/proveedor, no sustituto de caché local. No crear otro bucket de caché ni descargar biblioteca completa. No filtrar tokens ni URLs firmadas en logs/cliente fuera de su grant acotado.
- Separar backend, bridge, Android y PWA; no tocar HAVANA NICE V2. No sacrificar Google, UI aprobada, indicadores de progreso, ni offline para reducir SQL. Si internet y descriptor válido, lectura no depende de cuota SQL; catálogo frío sin descriptor requiere mecanismo autenticado de descubrimiento, no inventar registros.
- Todos los cambios organizados en módulos existentes; no parches acumulados, ramas paralelas permanentes ni builds debug publicados. Cada paquete tiene gates propios; una sola publicación coordinada al final H. Candidatos internos firmados no-debug solo si se necesitan para G, no se reemplaza android-current hasta H. Si se detecta incidente crítico, informar y solicitar decisión separada para hotfix.
- No modificar runtime al crear el plan. No marcar casillas por documento, CI genérico o promesa. Criterios con evidencia y estado: pendiente / implementado / QA / físico cuando aplica / aceptado. Cada corte registra SHA, run, resultados, riesgos, rollback, siguiente ID. Avance 0–48 se calcula solo de criterios aceptados.

## A — Unificar motor de fotografías y videos (6)
- [x] A1 Inventario de admisión real: Android, Worker, bridge y proveedor; comparar elegibilidad, tipo, límites, capacidad y estados. Reproducir casos de 100 KiB, 1, 4.7, 5, 6 y 64 MiB con fixtures. Gate: mapa de llamadas y causa de límites, sin cambios en datos.
- [x] A2 Verificar modalidad privada de archivo pequeño: PUT único o multipart de una parte final si proveedor lo soporta; prueba acotada de creación, confirmación, recibo e integridad con identidad única. Gate: protocolo documentado, sin suponer que basta bajar mínimo.
- [x] A3 Integrar estrategia pequeña en Direct V2: mismo ID, propietario, hash, registro y recuperación; mantener geometría de sesiones previas. Gate: tests de frontera 5 y 64 MiB, 0 bytes rechazados, sin segunda creación ante timeout.
- [x] A4 Prioridad Drime para fotos/videos nuevos elegibles; Google alternativo antes del primer intento irreversible, cuando política explícita o capacidad/acceso verificado lo justifique. Gate: 2 TB no se confunde con espacio libre; reservas atómicas; errores distinguidos; sin migración.
- [ ] A5 Optimizar uso cotidiano: lotes 5/10/30 fotos, video corto, mezcla; preparación acotada, memoria y batería, red lenta/rápida; 5/64 MiB conservados salvo evidencia. Gate: medición p50/p95 y bytes reales, sin pérdida ni incremento de bloque durante una sesión.
- [ ] A6 Consolidar entrada Drime y aislar legacy para sesiones viejas; inventario de reservas y sesiones antiguas. Gate: cero admisiones nuevas legacy para el alcance validado; compatibilidad con clientes anteriores y rollback; retiro físico solo F/H con evidencia.

## B — Recuperación automática de datos y confirmaciones (6)
- [x] B1 Matriz de fallos antes/después de begin, PUT, complete, register y catalog; offline, 429/503/504, expiración, respuesta perdida y muerte de proceso. Gate: estados y transiciones verificables.
- [x] B2 Reconciliar bloques y PUT ambiguo por identidad exacta, hash/ETag y tamaño; renovación acotada y misma sesión; no retransmitir confirmados. Gate: pruebas de respuesta perdida y restauración del journal.
- [ ] B3 Resolver creación/finalización ambiguas, registro y catálogo idempotentes con evidencia del proveedor; si API no demuestra estado, conservar evidencia y ofrecer acción segura, nunca éxito falso ni segunda creación. Gate: casos de ambigüedad real/sintética y clasificación explícita de bloqueo.
- [ ] B4 Reintentos automáticos acotados según estado, conectividad y Retry-After; despertar seguro de WorkManager sin duplicar jobs; impedir bucles y tormentas SQL. Gate: reanudación tras reconexión/app cerrada y sin tocar AUDIO.
- [ ] B5 UI fiel: bytes enviados vs confirmados, etapa de verificación, explicación legible, progreso conservado, error accionable y resumen descartable sin perder journal. Gate: no se oculta error ni muestra subida activa cuando está detenida.
- [ ] B6 Cancelación explícita de trabajo detenido, retener tombstone/journal/recibo y conciliar reserva segura (F); evitar carrera con job activo. Gate: prueba equivalente a lote 9+1, cero pérdida de confirmados y ningún borrado remoto implícito.

## C — Miniaturas, HD y portadas desde Drime/R2 privado (6)
- [x] C1 Auditar representación actual original/thumbnail/HD/poster en Google y Drime; distinguir objetos privados R2 del proveedor de caché local. Gate: identidad y derivado separados, sin copias extra de originales.
- [ ] C2 Integrar generación/registro de miniatura en Direct V2 y en ruta pequeña; aprovechar mecanismo existente, etapa idempotente independiente de confirmar el original. Gate: no duplica derivados, un fallo visual no resube original.
- [ ] C3 Portadas de video y HD verificadas; usar derivado existente/permitido, mismos controles de orientación y MIME. Gate: imagen válida, relación padre-hijo privada y tamaños acotados.
- [ ] C4 Importar/leer derivado de R2 privado por ruta autorizada sin SQL con descriptor exacto; si falta, recuperación acotada de foto activa o derivado proveedor. Gate: no token público ni fallback a archivo masivo.
- [ ] C5 Retención inmediata en dispositivo tras decodificación/recibo; carátulas de álbum y mosaico actualizados sin reiniciar ni duplicar cachés. Gate: aparece la portada tras registro, vuelve al abrir app.
- [ ] C6 Medir tiempo fin de subida→primera miniatura/HD/poster y porcentaje de visibles por lote; reparar históricos bajo demanda sin escaneo total. Gate: paridad o mejora en G, cero huecos persistentes en fixture accesible.

## D — Paridad visual, acceso online e independencia SQL (6)
- [ ] D1 Capturar baseline de Google y Drime en mismo APK, red, dispositivo, catálogo, inicio frío/caliente; p50/p95, solicitudes y lecturas SQL. Gate: resultados repetibles, no comparar laboratorio con teléfono.
- [ ] D2 Inicio, carpetas, álbumes y catálogo local-first; descubrimiento autenticado incremental para identificadores faltantes; snapshot consistente y cambios entre dispositivos. Gate: sin pantalla vacía por fallo transitorio, sin ignorar 401/403 o logout.
- [ ] D3 Originales, miniaturas y HD por descriptor exacto sin consultas SQL de catálogo en ruta caliente; aislar fallback históricos. Gate: simular cuota agotada en entorno de prueba y verificar lectura con internet; no agotar producción.
- [ ] D4 Visor: primer pixel desde capa disponible, conservar imagen hasta siguiente decodificada, anterior/siguiente, zoom y orientación; prefetch acotado y cancelable. Gate: cero pantallas negras evitables y navegación caliente sin regresiones.
- [ ] D5 Media3: inicio, portadas, seek, rangos, reproducción completa, audio y formatos soportados; preservar rutas Google y offline. Gate: comparación real de videos cortos y recuperación de red; explicar formatos no soportados.
- [ ] D6 Observabilidad por ruta/proveedor (latencia, solicitudes, filas leídas/escritas, códigos), sin secretos ni nombres privados; presupuestos y backoff. Gate: lectura directa no incrementa filas de catálogo; no barridos por miniatura; paridad medida G.

## E — Caché nativa y offline (6)
- [ ] E1 Inventario de propietarios Android fotos/originales/Media3 y PWA OPFS, llaves por proveedor, versión y usuario; eliminar duplicaciones de lógica solo tras pruebas. Gate: no nueva caché remota ni invalidación global.
- [ ] E2 Acceso rápido desde almacenamiento local, lectura online independiente de recibo offline, escritura atómica y digest/identidad; sin esperar catálogo para pixels disponibles. Gate: online/offline, caché fría/caliente y corrupta.
- [ ] E3 Smart Offline conserva avances e inventario tras cierre, reinicio, actualización, Wi-Fi/datos y falta de espacio. Gate: reanudación no destructiva y contadores exactos.
- [ ] E4 Video/audio originales, Media3 y política de copia comprimida ya aprobada; no confundir caché evictable con offline durable. Gate: reproducción real en modo avión y distinción visible de cobertura.
- [ ] E5 Sincronización entre dos teléfonos, cambios de nombre/carpeta, nuevas altas, revisiones y papelera; invalidación puntual sin borrar otras copias. Gate: consistencia de catálogo, latencia medida, reconexión sin duplicados.
- [ ] E6 Presupuesto de almacenamiento, memoria, batería, red y SQL, retención voluntaria y privacidad; no borrar offline por actualización ni por prueba. Gate: inventarios antes/después, pruebas de capacidad y sin regresión Google.

## F — Duplicados, papelera, reservas y residuos (6)
- [ ] F1 Identidad por proveedor, cuenta, ID y digest/tamaño; no tratar nombre como prueba. Gate: duplicados exactos intra/interproveedor y falsos positivos.
- [ ] F2 Prevención previa y tras reintentos/registro; confirmación de superviviente y carreras entre dos dispositivos. Gate: nunca perder última copia; cero alta duplicada por respuesta perdida.
- [ ] F3 Papelera/restore por proveedor y registros históricos, estado local/servidor sincronizado y operaciones idempotentes. Gate: fixtures de borrado lógico/restauración, integridad, sin original real afectado.
- [ ] F4 Conciliar sesiones legacy/direct abandonadas y reservas; distinguir parcial, completo sin registro, ambiguo y catalogado. Gate: informe de solo lectura primero; liberar solo reserva verificadamente no utilizada, no borrar archivos ni abortar sin autorización específica.
- [ ] F5 Reducir legacy a compatibilidad de recuperación; no retirar métodos o journals mientras existan clientes/sesiones dependientes. Gate: inventario y prueba de recuperación; excepción documentada si falta evidencia.
- [ ] F6 Higiene de módulos, configuraciones, manifests, límites 10 GB y logs; conservar firma, historial, backups y una main. Gate: diff auditado, cero código huérfano nuevo, sin tocar datos personales.

## G — Validación física y comparativa de proveedores (6)
- [ ] G1 Fijar matriz antes de medir: mismos dos teléfonos, APK candidato firmado, Wi-Fi estable y red limitada, mismos tipos/tamaños de fixtures, inicio frío/caliente; al menos 5 repeticiones por operación clave si práctico. Gate: p50/p95 por proveedor, red, tamaño y condición; no inventar métricas.
- [ ] G2 Subida lotes 5/10/30 fotos + video corto, archivo mediano <=128 MiB, dos teléfonos a la vez. Gate: 100% de fixtures accesibles confirmados con digest, sin duplicados ni pérdida, ninguna tarea eternamente pendiente.
- [ ] G3 Cortar/reconectar internet, cerrar/reabrir app, reiniciar dispositivo y respuesta ambigua controlada; probar cancelación segura. Gate: recuperar progreso confirmado, sin reenvío ciego, sin intervención en casos recuperables.
- [ ] G4 Galería/visor/HD/poster/video/seek; comparar primer pixel, scroll, transición y apertura fría/caliente. Gate: cero pantallas negras evitables; objetivo p95 Drime <= Google para casos comparables, anotar cualquier limitación real.
- [ ] G5 Offline modo avión, actualización in-place y sincronización de dos teléfonos; duplicados/papelera solo fixtures. Gate: cero pérdida de copias confirmadas, consistencia y control de catálogo, SQL no dependiente para lectura directa con descriptor.
- [ ] G6 Matriz integral con tiempos, throughput, solicitudes, SQL, memoria y batería; no prometer velocidad de internet/proveedor. Gate: Drime iguala o supera Google en uso cotidiano sin empeorar seguridad o estabilidad; si no, registrar excepción y corregir antes de certificar 10/10. Las pruebas 10 GB anteriores siguen válidas para laboratorio, no repetirlas.

## H — Consolidación, auditoría y publicación única (6)
- [ ] H1 Reconciliar 48 criterios y evidencias, revisar arquitectura, deuda y separación; ninguna excepción crítica abierta. Gate: no contar una implementación como aceptación física.
- [ ] H2 Ejecutar CI completo y específico, pruebas negativas, firma no-debug y builds reproducibles. Gate: cero fallos, cero pruebas desactivadas, hash y provenance exactos.
- [ ] H3 Preparar publicación coordinada backend/bridge/Android (PWA solo cambio estrictamente requerido), preservando bindings, activos, SQLite, flags, firma y versiones previas; rollback compatible con journals nuevos. Gate: candidato exacto y plan de reversión no destructivo, sin activar nuevas sesiones durante rollback incompatible.
- [ ] H4 Autorización final del propietario y única publicación productiva coordinada: bridge compatible primero, backend verificado, APK al final; no publicar paquetes A–F por separado. Gate: confirmación Cloudflare de versiones y release GitHub, firma y SHA.
- [ ] H5 Smoke test físico tras instalación encima de la anterior, comprobación de biblioteca/caché/cola y operaciones normales; observabilidad sin tocar originales. Gate: usuario confirma, o se registra incidente y se aplica rollback compatible.
- [ ] H6 Acta final y punto de reanudación cerrado, 48/48 únicamente con evidencia; tabla Google vs Drime medida y excepciones explícitas. Gate: aceptación del propietario; no declarar infalibilidad ni 10/10 si falta prueba.

## 2. Tablero de seguimiento
A 4/6 · B 2/6 · C 1/6 · D 0/6 · E 0/6 · F 0/6 · G 0/6 · H 0/6. Total 7/48.
Baseline 8.2/10 orientativa: Google 8.8, Drime 7.5, arquitectura 8.5. No convertir avance de casillas en puntuación de calidad. Para 10/10: gates críticos aceptados, integridad sin pérdida, funcionamiento cotidiano con dos teléfonos, paridad medida y conformidad del propietario. Si la API externa limita un criterio, registrar bloqueo y no fingir cierre.

## 3. PUNTO DE REANUDACIÓN
Siguiente: C2–C6, desde la integración de derivados con Direct V2. C1 auditado. A4/B2 aprobados a nivel de código; A5/A6 y B3–B6 conservan sus gates pendientes de evidencia física, compatibilidad y proveedor según corresponda. Sin despliegue ni cambio de datos personales.

## 4. Evidencias históricas de base
- [Publicación Android 1.1.39](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/48720233121)
- [QA 1.1.39](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/48719700380)
- [Compilación no-debug 1.1.39](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/48719700424)
- [Prueba 10 GB](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/48714208280)
- [Backend candidato](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/48717457672)
- [Plan previo de paridad 71](71-PLAN-MAESTRO-PARIDAD-DRIME-GOOGLE-DRIVE-40.md) y [cierre Direct V2 91](91-CIERRE-BACKEND-DIRECT-V2.md), solo antecedentes.

## Corte A1–A3 · 10 diciembre 2026 MX / 11 diciembre UTC
A1: inventario Android/Worker/bridge completado y seis fronteras verificadas mediante funciones reales TS/JS y aserciones Kotlin. A2: lab 48722675562 aprobado; 102400 bytes 6209 ms, 1048576 bytes 5305 ms, 4928307 bytes 6170 ms. Cada fixture pasó PUT único, medida ETag/tamaño, complete, registro privado exacto, SHA-256 proveedor y descarga, limpieza exacta de fixture. Binarios sintéticos, no prueba física JPEG. QA 48722675596 success. Fuente de laboratorio c5868a6ec7faa70aa60ce958f034ff2cb4014140, conservar para reproducir corte histórico; workflow de una sola ejecución, no repetir por rutina.
A3 implementado en candidato: mínimo de un byte positivo con geometría 5 MiB para una sola parte final pequeña, techo 10 GB de nuevas admisiones y geometría anterior conservados. Mismo preflight, owner, journal, hash y finish. Cliente nuevo contra servidor anterior no admite pequeño por preflight y conserva ruta anterior; clientes antiguos mantienen su comportamiento. Tests de fronteras, grants, cero bytes y pérdida de respuesta de creación. La evidencia de A2 no certifica A3 hasta CI y verificación nativa. No se ha modificado producción. Total 2/48.

## Corte A4–A6 · 10 diciembre 2026 MX / 11 diciembre UTC
A3 aceptado en alcance de código: CI 48723174845 y APK no-debug 48723174747 success, fuente dc85c04e783d56316053d085df09734975815f59. A4 candidato: modo primary explícito, preflight por archivo sin comparar cuota Google, mantiene reservas atómicas y no selecciona Google ante respuesta ambigua. Fallback solo por insuficiencia verificada o deshabilitación explícita, antes de pin; tipos fuera de alcance y Audio conservan Google. A5 candidato: compartir conexiones HTTP de control y datos sin cookies globales ni retry ciego; eliminar sondeo de capacidad adicional en nuevo flujo. Test nativo sintético 5/10/30 con recibos independientes y SHA. No equivale a rendimiento de red real; p50/p95, mezcla foto/video, memoria y batería siguen pendientes de medición. A6 candidato: nuevas admisiones nativas elegibles pasan solo por Direct V2; legacy solo recuperación, header resume-only y backend impide crear legacy si falta journal; clientes anteriores y PWA conservados. No retirar código legacy ni tocar reservas sin inventario y evidencia. Candidato requiere despliegue coordinado del backend y Android; no liberar todavía. A4–A6 no certificados hasta QA y gates aplicables. Total certificado 3/48.

## Corte B1–B6 · 10 diciembre 2026 MX / 11 diciembre UTC
A4–A6: Android no-debug 48723876271 y debug interno 48723876286 aprobados. CI general 48723876333 falló exclusivamente en compuerta de no crecimiento de worker/index.ts; la suite extendida aprobó. Corrección candidata: reutilizar validQuota del módulo upload-admission, sin modificar umbral ni desactivar la protección. Revalidar A4/A6; A5 todavía requiere mediciones reales y sesiones anteriores aún necesitan inventario. No certificar A4–A6 por compilación sola.
B1 inventario de estados reales de begin, reconcile, issue, renew y finish, worker, scheduler y UI. Matriz de decisión:

| Estado / interrupción | Evidencia y decisión segura | Límite |
|---|---|---|
| Antes de begin, pérdida de respuesta / proceso muerto | intención local y owner persistidos; reserva server creating; no repetir create | si creación remota ambigua, API de proveedor no demuestra identidad; conservar reserva |
| Antes de issue | intención local; si journal y listado remoto ausentes, liberación por CAS | nunca liberar recibo |
| reserved/issued / PUT perdido / red offline | lista exacta ETag/tamaño, reconciliar; renovar solo ausencia comprobada y deadline; máximo dos renovaciones | grants antiguos no se revocan por vencimiento local; digest final obligatorio |
| confirming / complete perdido | lista exacta de todas las partes; una repetición de complete misma sesión después de 180 s; si lista vacía, estado completion_unconfirmed | lista vacía no prueba objeto completado; no repetir registro/crear otro |
| bytes_complete / registering | un solo register y recuperación por UUID de objeto exacto + SHA proveedor | si falta prueba, conservar journal |
| remote_saved / 429,503,504 o prueba fallida | nueva lease durable de prueba 150 s, tras fallo explícito cooldown 30 s; no duplicar registro | no inventar confirmación ni descargar original de nuevo |
| verified / catalogued / pérdida de respuesta | transacción catálogo/índice/revisión/reserva; repetir recibo exacto | si hay conflicto no registrar otra copia |
| desconexión / cierre / interrupción de WorkManager | mismos journals; cambio a QUEUED al desenrollar llamada Drime; WorkManager único, backoff existente | muerte abrupta del proceso y recuperación física pendientes |
| cancelación explícita | solo QUEUED sin ID remoto conocido, conservar tombstone local y journals remotos | sin abort ni borrado ni liberar cuota sin evidencia |

B2 prueba candidata de parte única con PUT aceptado y respuesta perdida: mismo motor, 1 envío, recupera recibo. B3 candidato: lease transaccional de prueba remota, cooldown de lectura y mensajes de etapa seguros, sin cambio de reglas de integridad ni repetición de mutación; creación/cierre ambiguos sin prueba exacta siguen bloqueos legítimos. B4 candidato: pausado Drime al terminar llamada interrumpida, conserva progreso, sin segundo worker ni reconfigurar Google. B5 candidato: estado transferState backward-compatible en bridge/observador, muestra espera y permite cerrar solo resumen cancelado sin error; UI PWA limitada al banner nativo. B6 candidato: cancelación local de Direct V2 detenido, tombstone atómico separado del resumen (ID, hash, tamaño, geometría, bytes confirmados; no credenciales ni originales), reserva remota pendiente F4. No se modifica ninguna biblioteca. B2–B6 requieren CI; B3, B4, B6 todavía requieren pruebas físicas y evidencia de proveedor donde aplica. Siguiente: validar candidato B y corregir cualquier regresión, luego C. Total 4/48 certificados (B1 auditoría documental de código). Sin producción ni APK publicado.

## Corte de validación A/B y C1 · 11 diciembre 2026 UTC
CI 48724903250 success (principal y extendido), Android non-debug 48724650716 success, Android interno 48724650665 success. Las tres aserciones antiguas del CI 48724650661 se actualizaron en 2c7e927ae765d86cd2c79dfd20dc098b64f546fd para comprobar el checksum en Direct V2, cuota en el módulo extraído mediante ejecución real y ruta resume-only sin debilitar contratos. El no-growth guard queda vigente. A4 y B2 aceptados en alcance de código y regresión, no benchmark físico. A5/A6, B3–B6 siguen pendientes de gates aplicables; no afirmar recuperación automática total.

### C1 — Mapa de derivados y dependencias
| Representación | Google | Drime existente | Direct V2 candidato |
|---|---|---|---|
| Original | Identidad cuenta + remoteId, motor nativo Google | Identidad drime:primary + remoteId/remoteHash/size, entrega original autenticada | Mismo original privado, identidad y SHA comprobados en finish |
| Miniatura | Endpoint thumbnail del Worker, ruta Google con caché existente | readThumbnail del proveedor; o JPEG privado <=128 KiB generado por NativeDrimeThumbnail y verificado por readStoredThumbnail | finish.ts no incorpora el journal/registro de la miniatura Legacy |
| HD pantalla | rutas de preview originales de Google | display-preview.ts: JPEG privado distinto <=1 MiB con journal, SHA y vínculo al original | ruta actual /upload/display exige getDrimeUpload legacy catalogued; no acredita Direct V2 |
| Poster video | ruta thumbnail existente del proveedor | NativeDrimeThumbnail usa MediaMetadataRetriever; descriptor poster autenticado | mismo vacío de derivado que fotos, si provider no ofrece thumbnail |
| Caché | local Android/WebView y OPFS según representación | descriptor exacto, entrega autenticada, caché de respuesta acotada existente y almacenamiento local | conservar caché local; no duplicar original en R2 propio |

Fuentes: NativeDrimeThumbnail.kt, integrations/drime/coordinator.ts (safeDrimeThumbnail/verifiedDrimeThumbnail/catalogDrimeThumbnail), integrations/drime/direct/finish.ts, integrations/drime/delivery.ts, integrations/drime/display-preview.ts, integrations/drime/transport.mjs (readThumbnail/readStoredThumbnail/readBoundedThumbnailResponse), worker/index.ts (finishDrimeUpload, upload/display, deleteDrimeMedia, entrega thumbnail), src/features/drime/thumbnail.ts. La lectura directa de miniatura/HD existente exige descriptor exacto y autenticación; no implica que todo histórico tenga descriptor. No medir velocidad ni declarar C2 aprobado por inventario.

### C2–C3 — Contrato de integración antes de mutaciones
1. Confirmar el original Direct V2 primero, con recibo durable y catálogo. Derivado opcional no puede impedir DONE ni iniciar una nueva transferencia de original.
2. Reusar JPEG nativo acotado existente (128 KiB), mismo nombre de derivado ligado al remoteId y SHA; preservar formato/rotación y revisar poster. HD sigue su límite y contrato separados. No subir original duplicado.
3. Admisión autenticada ligada al propietario de sesión Direct V2 y recibo exacto, con cuerpo binario acotado separado del JSON de control de 8 KiB. No aumentar indiscriminadamente el tamaño de todos los comandos. Mantener compatibilidad Legacy/PWA.
4. Journal durable de derivado separado (creating/saved/verified/attached), reserva atómica, única mutación, comprobación de identidad distinta y digest, relectura segura después de timeout; si no hay prueba, conservar journal y reserva y nunca resubir a ciegas. Catálogo/índice original no se sustituye.
5. Guardar y verificar la miniatura de forma independiente al recibo original; adjuntar descriptor mediante transacción que verifica la identidad actual y ausencia de intención de borrado. Integrar guard de papelera permanente antes de habilitar nuevas escrituras: no permitir borrar original con derivado pendiente ambiguo. El borrado lógico no se altera y no se ejecuta borrado real.
6. C4–C6: usar rutas privadas existentes con descriptor exacto, cachear localmente cuando exista, recuperación bajo demanda, medir lotes sin escaneo histórico. Validar fallos de JPEG, respuesta perdida, carrera entre dos dispositivos y papelera, sin afectar originales. No se ha conectado aún ninguna nueva escritura de derivado.

PUNTO DE REANUDACIÓN ACTUAL: C2, integración real del journal de derivado y ruta Direct V2, junto con su protección de papelera; C3–C6 después. Total 7/48 certificados. Ninguna mutación en producción.

## Corte C2 candidato · 11 diciembre 2026 UTC
Miniatura/poster JPEG opcional después de DONE: NativeDrimeThumbnail reutilizado por Direct V2; petición binaria con autenticación y prueba de owner, tope 128 KiB, sin ampliar JSON. Android marca original completado antes del intento de miniatura; fallo de derivado no retorna a la cola del original. Tiempo límite de petición 12 s; todavía puede ocupar el worker mientras genera/solicita la miniatura, medir y desacoplar más si hace falta. Backend guarda intención/recibo del derivado en journal V2, reserva independiente y CAS; valida objeto distinto y prueba de lectura privada SHA-256 usando readStoredThumbnail existente, adjunta descriptor y libera solo reserva del JPEG. Si falta respuesta, no repite storeSmall; saved puede verificarse con mismo JPEG, creating pendiente necesita recuperación exacta posterior. Borrado permanente bloqueado mientras existe derivado V2 ambiguo; catálogo de lectura invalidado después de adjuntar. Sin mutar originales, ni nuevo bucket. Pruebas sintéticas de propietario, tamaño, concurrencia, recibo perdido, relectura y guard de eliminación añadidas. C2 implementado parcialmente, no certificado: falta CI, generación física, reconciliación exacta de creating y recuperación de derivados después de cierre. C3 HD y orientación, C4 descriptor, C5 caché local y C6 medición/recuperación histórica aún pendientes. Avance certificado 7/48. Siguiente: validar C2 y completar C3–C6. NO DEPLOY.
