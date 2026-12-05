# HAVANA CLOUD — Plan Maestro Drime: 15 puntos
Fecha: 5 diciembre 2026, 17:18 hora de México. Propietario aprueba ejecución secuencial con subfases. Proyecto único Abnernoa97/havana-nice-cloud, main. No HAVANA NICE V2.
## Reglas de cierre
Un punto se cierra solo con implementación, pruebas automatizadas, build exacto, publicación verificada cuando proceda, y aceptación física si el alcance lo requiere. No confundir QA con prueba real. Registrar SHA, versión, resultado y siguiente acción. Si una prueba física exige al propietario, consignar bloqueo y no declarar cerrado; se permiten preparativos de pasos posteriores sin habilitarlos. No saltar controles por horario. Objetivo del propietario: uso de archivos grandes esta noche (20–22 h, México); no garantía de plazo ni transferencia 20 GB. No modificar Google, SQL, APK estable, privacidad ni datos existentes para acelerar. Cambios de servidor reversibles; no repetir mutaciones inciertas.
## Base verificada
- Android 1.1.33 (35), APK estable con motor Drime ya incluido. No reconstruir sin necesidad.
- Worker principal 60982933-ed3a-42d7-949a-b928007dd1ff, activo 100%, DRIME_WRITE_ENABLED=1, DRIME_NATIVE_WRITE_ENABLED=1, CATALOG_DELTA_ENABLED=1. Drime privado 2375f325-fb2a-472e-8e0c-cefab7978ba5 100%. Rollback del piloto OFF: 7aa89c82-b5fe-4cf8-ad7d-ef9b89c2a5a7. No cambiar gates Google experimentales.
- Piloto nativo admite NUEVOS archivos hasta 128 MiB (134217728 bytes); superior, si no existe journal y rechazo explícito, Google sujeto a cuota. PWA y Google no sujetos al piloto. Drime PWA y Kotlin y coordinador aceptan máximo 20,000,000,000 bytes (20 GB decimales; no 20 GiB). No implica prueba exitosa de ese tamaño. 20 GB a 5 MiB requieren 3815 partes; verificar geometría, coste, límites, proveedor y capacidad real. No garantizar velocidad. Solo una cuenta Drime actual; 2 TB no confirmados.
- PWA real: usuario confirma 120 MB completado; dos archivos de 983.2 MB combinados no completados por lentitud. Sesiones/reservas no reconciliadas. D1A/D2A publicados. QA #1038 aprobó guardia piloto. Primera transferencia física nativa aún no confirmada.
## 01 · Perfil (EN CURSO)
1.1 Conservar contador general; acordeón cerrado por defecto con total/usado/disponible por proveedor y cuenta Google; sin API ni SQL nuevos. Implementado.
1.2 Estilos aislados provider-breakdown.css; hoja histórica restaurada. Inventarios 40 imports principales / 46 hojas globales; preservar digest y presupuestos. QA #1043 bloqueada por dos scripts; corregidos en candidato actual.
1.3 QA completa + build exacto; verificar 11 bindings, runtime y gates; publicar solo candidato aprobado y conservar rollback. 
1.4 Verificar acordeón en PWA y Android, sin cifras inventadas, sin solapamiento, sin peticiones nuevas. Cerrar solo con confirmación visual.
## 02 · Identidad visual
2.1 Obtener símbolo oficial Drime de fuente autorizada; usar asset local, no peticiones de terceros; conservar Google.
2.2 Revisar tamaño, contraste, accesibilidad; sustituir D provisional. QA y publicación; prueba visual.
## 03 · Piloto nativo 128 MiB
3.1 Confirmar selector por cuota real y autenticación, ausencia de redirección tras admisión incierta; validar recibo/hash/tamaño.
3.2 Probar en Android fotos, 1 video pequeño, 1 video 100–128 MiB, por separado; etiqueta Drime, descarga y reproducción.
3.3 Verificar reintento/cola persistente sin duplicados, registro único y Google independiente. Cierre con aceptación física.
## 04 · Recuperación automática
4.1 Diferenciar preparando/hash, subiendo, reintentando, verificando, pendiente, finalizado; progreso solo confirmado.
4.2 Pruebas interrupción/conexión/restablecimiento/cierre y reabrir Android; PWA reelección del original (no prometer background).
4.3 Reconciliar confirmaciones ambiguas por identidad, conservar recibos; resolver colisión simultánea entre pestañas y dos pendientes de igual metadata (D1B). No reenviar mutación incierta.
## 05 · Sesiones pendientes
5.1 Diagnóstico dirigido/paginado por ID, estado, partes y bytes reservados; evitar listado global durante subida.
5.2 Comparar remoto/ledger, resolver creating/small_pending/completing/registering/thumbnail creating por evidencia. Proteger originales y sidecar. No borrar ni abortar sin verificar y autorización cuando corresponda.
5.3 Reanudar o liberar reserva solo con resultado confirmado; comprobar no duplicados. Cierre: inventario residual explicado, no afirmar cero sin lectura.
## 06 · Rendimiento de transferencia
6.1 Medir tiempos hash, lectura local, PUT 5 MiB, latencia RPC, ack, registro/verificación/miniatura; medir red real, no extrapolar sin datos.
6.2 Identificar esperas 25s proveedor, 60s web y lease 90s; verificar contrato remoto antes de cambiar tamaño/concurrencia o direct-to-provider; preservar privacidad y hash.
6.3 Optimizar sólo cuellos medidos; pruebas red lenta y rápida, límites de memoria, comparación antes/después. No aumentar SQL ni repetir cargas. Velocidad limitada por conexión y proveedor.
## 07 · Álbumes completos
7.1 Probar lotes 1/5/20, fotos/videos mixtos, mismo nombre distinto contenido, duplicado exacto, interrupciones.
7.2 Confirmar totales, éxito parcial real, ausencia de mezcla/duplicación y concurrencia acotada; prueba dos dispositivos.
## 08 · Aumentar límite nativo
8.0 Base 128 MiB: requisitos 03–07 sin pérdida, recuperación segura, cuota suficiente, mediciones y contrato remoto. No confundir límite con velocidad.
8.1 256 MiB; 8.2 512 MiB; 8.3 1 GiB; 8.4 2 GiB; 8.5 5 GiB; 8.6 10 GiB; 8.7 20 GB decimales (18.63 GiB). Para cada escalón: configurar límite reversible servidor, preservar sesiones existentes, QA exacta, prueba real de archivo cercano al techo, interrupción/reanudación, hash, registro, reproducción, cuota/reserva/SQL, rollback si falla. Si un escalón falla, corregir antes de siguiente. No subir 20 GiB sin ampliar contrato y pruebas del cliente/coordinador.
8.8 Comprobar límites del proveedor, disponibilidad real de almacenamiento, tamaño de journal, memoria y duración para 3815 partes antes de 20 GB. No cambiar geometría de sesiones existentes. Si el usuario necesita 20 GB ahora, Google es ruta actual si capacidad/contrato suficiente; no forzar Drime.
## 09 · Sincronización
9.1 Dos teléfonos: alta, edición, movimiento, papelera/restauración, catálogo incremental. 9.2 Reapertura y offline/online sin discrepancias; verificar no scans globales por parte.
## 10 · Offline
10.1 Miniaturas/visores/fotos originales, vídeo seek y descarga; 10.2 caché persistente, sin conexión, reconexión; no duplicar motores OPFS+nativo; comprobar integridad.
## 11 · Papelera
11.1 Borrado lógico y restauración; 11.2 borrado definitivo con confirmación explícita y remoto verificado; no mezclar proveedor ni sidecar huérfano. Pruebas sintéticas primero.
## 12 · SQL
12.1 Medir lecturas/escrituras DO SQLite antes/durante/después, considerar retraso de telemetría. 12.2 revisar begin y ledger growing; no full scans por parte, diagnóstico acotado. 12.3 comparar sin tocar paquete U2–U6 salvo evidencia. Cierre con cifras reales.
## 13 · Múltiples cuentas
13.1 Diseñar IDs independientes, credenciales seguras y cuotas por cuenta; 13.2 routing/reservas por cuenta y migración compatible; 13.3 añadir cuenta solo con autorización y verificar cuotas reales. No asumir compra 2 TB.
## 14 · Sincronización externa
14.1 Importación dirigida/paginada de archivos Drime añadidos fuera de app; identidad y propiedad verificables; 14.2 delta idempotente y conflictos sin duplicados; 14.3 prueba de altas/bajas externas sin afectar Google ni borrar originales.
## 15 · Auditoría final
15.1 Android nativo, Samsung PWA, iPhone, escritorio; 15.2 álbum, 20 GB si etapas lo autorizan, interrupciones, offline, papelera, capacidad y SQL; 15.3 documentación, rollback, release y aceptación del propietario. No cerrar sin pruebas físicas requeridas.
## Punto de reanudación
01.2: corregidos dos scripts de QA #1043, candidato sin publicar. Siguiente: 01.3 nueva QA y exact build, no cambiar límites de rendimiento. Después 01.4 prueba visual; 02 logo oficial. Priorizar 03–08 por urgencia, no declarar etapas cerradas ni aumentar el techo sin resultados. No se prometen trabajos futuros automáticos.


## 05 diciembre 17:28 — 01.5 simplificación solicitada
QA #1044 (47581865070) success, build exacto c0c9a6fc, publicado 74875155-5d5b-4005-98ca-325f25543996 al 100% (deployment fe8afc44-a2c8-4983-af0d-d029472bd46c), 23:21:31 UTC. Bindings/runtime intactos. Usuario verifica acordeón en captura: total 260 GB, usado 154.84, libre 105.16; Google total 240, usado 154.50, libre 85.50. Pide quitar cuentas individuales de ese acordeón; conservarlas únicamente en sección inferior de cuentas. Se elimina prop accounts, render y CSS exclusivos del detalle individual; se conserva tarjeta y cuotas de proveedor, gestión de cuentas inferior intacta. QA nueva y publicación pendientes. Punto 02: kit oficial confirmado https://drime.cloud/brand-kit, ZIP oficial https://drime.cloud/_brand/drime-brand-kit.zip; descarga bloqueada por acceso de red del entorno. No inventar símbolo oficial; D sigue provisional hasta obtener archivo verificable. No se cambia transporte, SQL, APK ni límite nativo. Punto de reanudación: 01.5 QA/build/publicación; 02.1 obtención asset oficial; después 03 piloto físico.


## 05 diciembre 17:36 — 01 publicado, 02 cerrado por decisión del propietario, 03 en ejecución
QA #1046 success; commit 039e8d1 cambia solo prueba, fuente productiva idéntica a 55786d3. Build exacto de 55786d3 publicado f3f0cb74-c8da-4c27-b8cd-8d7e03c6252e al 100%, deployment f820d3c4-8bb8-4a9c-8694-f86701e507b2, 23:35:23 UTC. Acuerdo propietario: conservar D local tal cual, sin búsqueda de logo oficial ni cambio visual adicional. 02 cerrado por aceptación explícita. 01.5 publicado; comprobación visual física final no reportada todavía. 03.1 auditoría de fuente: APK 1.1.33 persiste intención antes de begin, verifica hash y partes, status ante respuesta perdida, compara recibo completo, conserva Google solo si rechazo inicial explícito. Producción verificada: tres flags activos. Prueba de contrato sintética nueva: 128 MiB exactos, 26 partes (última 3 MiB), reserva/selección, lease, confirmación idempotente, recibo solo verificado. No es transferencia física ni test del Kotlin ejecutado. Hallazgos para 04/06: si rechazo inicial se pierde tras guardar intención, cliente puede quedar pendiente sin journal; archivos auto mayores al piloto calculan hash completo antes de rechazo servidor, penalizando Google. No modificar APK estable a ciegas; tratar en fases correspondientes. 03.2–03.3 requieren primera transferencia física nativa, confirmación de proveedor, reproducción y descarga; sin acceso directo al teléfono, no inventar resultado. No se suben archivos del usuario ni se incrementa límite. Siguiente: QA del contrato y aceptación física 128 MiB.


## 05 diciembre 17:44 — aceptación física parcial del piloto
QA #1047 (47583481066) success en ambas validaciones. Propietario aporta cuatro capturas Android: vídeo de 94.7 MB, notificación nativa 58% al salir/cerrar la interfaz (no force-stop probado), cuota Drime antes 0.333 GB, después 0.425 GB, Google permanece 154.50 GB; total 154.84→154.93 GB. Diferencia coherente con original y redondeo de unidades mostradas, no verificación independiente del hash. Acordeón final simplificado confirmado visualmente, 01 cerrado; D aceptada, 02 cerrado. Telemetría agregada 23:41–23:45 UTC: 45 eventos info RPC Drime y ningún error devuelto por consulta; principal sin eventos disponibles. Evidencia fuerte de primera transferencia nativa en segundo plano y selección de Drime; no demuestra descarga/reproducción, interrupción real de red ni recuperación tras force-stop. 03 carga física aprobada por propietario; falta reproducción del vídeo y prueba de recuperación de red (04). Piloto 128 MiB intacto; sin cambios productivos, SQL, Google o APK. Punto de reanudación: comprobar reproducción del archivo ya subido, después 04 prueba real de desconexión/reconexión; no repetir carga de prueba ya aprobada innecesariamente.

## 05 diciembre 17:47 — 04.1 revisión de reconexión
Se revisa Android existente: WorkManager exige red CONNECTED, backoff lineal inicial 10 s; UploadWorker mantiene QUEUED/UPLOADING y reintenta, usa estado persistido; Drime guarda ID/hash y bytes confirmados, begin recupera journal, retoma nextPart; ante pérdida de respuesta consulta status, no cambia proveedor tras admisión. Lease de parte 90 s puede retrasar reintento de la parte incierta; no implica fallo ni reinicio. Prueba sintética añadida con corte tras 50 MiB confirmados, serialización del journal, rechazo de hash distinto y ack antiguo, reintento de parte 11 tras lease, avance a 55 MiB y respuesta perdida ya confirmada. QA pendiente. No cambio de producción ni APK. Limitación: desconexión antes de admisión puede dejar intención sin journal, y estados remotos ambiguos de finalización requieren reconciliación; quedan pendientes 04.3/05. Siguiente: prueba física de modo avión durante vídeo inferior a 128 MiB, restablecer red, confirmar progreso y finalización sin duplicar; no forzar cierre ni cancelar. Reproducción del archivo anterior todavía no confirmada.

## 05 diciembre 17:52 — 04 prueba física de reconexión superada; 05.1 candidato
QA #1048 (47584376094) success. Usuario confirma desconexión por modo avión/Wi-Fi y reanudación al reconectar; captura 105.8 MB, 50 MB confirmados (47%). Finalización y reproducción no verificadas independientemente. 04 recuperación durante transferencia validada; estados ambiguos antes de begin/finalización y coordinación PWA entre pestañas siguen pendientes. 05.1 reemplaza diagnóstico interno sin consumidor de listado global por página de máximo 50 registros (+1 centinela), cursor interno validado, totales de página explícitos, reserva global leída una vez por página y evidencia local únicamente. No añade endpoint ni lectura automática; no consulta proveedor ni borra o modifica sesiones. Candidato con prueba de paginación, guardia SHA actualizada al blob exacto; QA/build pendientes. Aún no se han inspeccionado sesiones antiguas en producción. No publicar durante transferencia activa ni afirmar reservas liberadas. Límite nativo 128 MiB intacto.
