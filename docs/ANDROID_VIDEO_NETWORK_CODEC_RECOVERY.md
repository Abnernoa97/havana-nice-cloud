# HAVANA CLOUD 3 — ANDROID VIDEO: RED Y LÍMITE REAL DE DECODIFICACIÓN
**Rama experimental:** `experimental-android-video-reconnect-20261012`  
**Base inmutable de producción:** `734e63805f8ebfdf832e2ef473caaad740b6fae7`  
**Dispositivo observado:** vivo V2333 / Android 16 / app instalada v1.1.13 (15). Repositorio APK v1.1.15 (17).

## Evidencia proporcionada por el usuario
- Fotografías online y sin internet: rápidas, correctas, conservadas.
- Video `20260726_125627.mp4`, 2320x1080, aprox. 39,966,128 bps, 29.96 fps, HEVC Main 10/HDR ST2084 y BT2020.
- Media3 `ExoPlaybackException`, `format_supported=NO_EXCEEDS_CAPABILITIES`, `c2.android.hevc.decoder`, código MediaCodec `0xe`.
- El reproductor intenta el modo software; el usuario vuelve a ver fallo. Otros videos sí se reproducen.
- El video fue abierto inicialmente sin internet. Este diagnóstico NO demuestra corrupción local: el error del decodificador indica una limitación probable del teléfono para ese perfil de HEVC de alto bitrate.

## Auditoría de la implementación actual
- NativeVideoActivity usa `SimpleCache` LRU de 512 MiB, `CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR`, HTTP autenticado con cookie.
- Las descargas del visor Android NO usan Smart Offline Sync (solo fotos derivadas) ni Cache Storage del WebView.
- La ruta de fallo para contenido sin red no distinguía estado de red de errores de codec.
- Tras fallar, el botón del visor podía quedar convertido en navegación a otro video; al cambiar la entrada el listener original no se restablecía explícitamente.
- No existía plazo máximo del spinner durante la primera carga.
- No existía un reintento acotado al recuperar red Android sin cerrar la actividad.

## Cambios propuestos — NO PUBLICADOS
- Nueva política pura `VideoPlaybackRecovery.kt` para clasificar: OFFLINE, CONNECTION, CODEC_LIMIT, STALLED, OTHER.
- El estado de red se comprueba con Android `ConnectivityManager` y `NET_CAPABILITY_VALIDATED`, sin confiar en WebView.
- Al recuperar internet, el mismo video vuelve a prepararse automáticamente **una sola vez** si el error era de red. Los errores de codec nunca lanzan reintentos automáticos.
- La interfaz recupera el botón habitual al cambiar de video o intentar reproducir de nuevo.
- Watchdog de primera carga de 60 segundos con mensaje y control de reintento, no un spinner infinito.
- La lógica de selección software existente se mantiene para fallos reales de decodificador. Al agotar la compatibilidad, se informa que el teléfono no puede reproducir ese perfil HDR.

## Fuera de alcance
- No forzar la decodificación de HEVC Main10 HDR de 40 Mbit/s si el dispositivo no puede.
- No convertir ni duplicar originales, crear transcodificación Cloudflare ni cambiar Google Drive.
- No limpiar ni renombrar la caché de video de 512 MiB, ni borrar fotos, recibos o configuraciones.
- No tocar página web, JS, Smart Offline Sync, Service Worker, Worker o APK de producción.
- No combinar con PR #13 del Punto 05.2, que sigue sin publicar.

## Validaciones
- JUnit JVM de clasificación y reintentos, más contrato de integración en Node.
- Compilar `assembleDebug` Android en GitHub Actions sin subir a Release.
- Confirmar que todos los cambios al código principal son nativos, solo del reproductor.
- Antes de instalar al usuario, probar en Vivo: abrir video offline, habilitar internet y reintentar el **mismo** video; probar también un video soportado; comprobar que no quedan spinners; comprobar que HEVC 10-bit HDR comunica su limitación real.
- Solo entonces considerar publicación de APK y eventual solución independiente de versiones H.264 para HEVC incompatibles.

**Reversión segura:** volver a la APK anterior sin alterar fotos ni originales. No borrar datos de aplicación durante el procedimiento.
