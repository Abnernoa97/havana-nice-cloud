# HAVANA CLOUD — Recuperación segura de subidas nativas

Base congelada: cb3b651b644125f92738a805983b382f6877795d. Solo cambios en rama independiente. No alterar Google Drive, Cloudflare, sistema Local First, audio PR #35, ZUNZÚN o USB HOME.

## Incidencia observada
- Samsung: 19 archivos en cola; indicador congelado al 20% (23.4 MB de 117.2 MB); sin notificación visible al volver a la app.
- No tenemos acceso al WorkManager de ese dispositivo: la causa exacta de la interrupción no puede confirmarse todavía.
- El código existente clasificaba la cola pendiente como «subiendo» incluso si no había Worker RUNNING.
- Cada callback de 256 KB escribía el JSON completo de 19 archivos; se reduce carga sin perder progreso confirmado.

## Solución de alcance cerrado
1. Obtener el estado real de WorkManager (RUNNING, ENQUEUED, BLOCKED, FAILED, CANCELLED, STOPPED) y separarlo de la cola persistentemente guardada.
2. UI muestra si Android está subiendo, esperando, reintentando o sin avances por cinco minutos; nunca declarar subida terminada por porcentaje estimado.
3. Conservar exactamente los mecanismos previos de sesión Google Drive, verificación de bytes confirmados, registro idempotente y actualización de registros terminados.
4. Limitar escrituras de progreso y notificaciones, manteniendo escrituras al recibir 308 y confirmación final.
5. Si falla promoción al primer plano, registrar error para retry WorkManager sin perder la cola. No cancelar trabajos activos por vigilancia agresiva.
6. Evitar refrescar la biblioteca al reiniciar con una cola ya avanzada; actualización de biblioteca tras completar lote.
7. Mismo applicationId y firma debug existente, versionCode 18: instalar encima, NO desinstalar.

## Validación y reversión
- Pruebas automatizadas y compilación Android en rama independiente; publicación de APK privada en borrador no modifica el sistema instalado.
- Prueba en Samsung antes del merge: conservar datos locales, abrir aplicación, observar estado del trabajador, probar continuidad de los mismos 19 archivos sin re-seleccionar, comprobar subida de dos nuevos archivos *solo después* de resolver el lote.
- Validar que fotos, videos, caché, Google Drive y notificación operan; aprobar explícitamente antes de desplegar.
- Nunca borrar originales, ni forzar otro Worker que compita con el actual.
