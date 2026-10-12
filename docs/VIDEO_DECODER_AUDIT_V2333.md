# HAVANA CLOUD 3 — Auditoría focalizada: un solo video HEVC deja de abrir tras probarlo offline

**Base prod:** `5fc0297cee2d0faaf28b90993b272a5db20fa281` · **NO PUBLICAR NI INSTALAR APK SIN AUTORIZACIÓN**.  
**Rama:** `experimental-video-decoder-audit-one-file`.  
**Archivo informado:** `20260726_125627.mp4`, antes reproducía correctamente, fue abierto sin internet, desde entonces Media3 no lo reproduce incluso online; los demás funcionan.

## Datos exactos confirmados
- Teléfono: vivo V2333, Android 16, **APK instalada 1.1.13 (15)**. Commit Android de esa versión `b3ea288ee05d`. No confundir con código Android en la rama main (`1.1.15 (17)`) ni con el PR experimental 1.1.16 bloqueado por firma.
- ExoPlayer/Mediacodec: `MediaCodecVideoRenderer error` -> `c2.android.hevc.decoder` -> `MediaCodec.CodecException 0xe`. `NO_EXCEEDS_CAPABILITIES` con video HEVC `hvc1.2.4.H150.B0`, HDR Main 10 BT2020/PQ, resolución 2320×1080 @29.96 fps, tasa ~40 Mbps.
- La APK 1.1.13 hace primero Media3 normal, luego un único intento preferente software `MediaCodecSelector.PREFER_SOFTWARE` al fallar decodificador. Puede fallar en ese decodificador también.
- Los errores se generan en fase **decodificación**, no son por HTTP/Cloudflare/SQL ni indican que la app vuelva a creer que no existe internet.
- Smart Offline Sync nunca gestiona videos, y el Service Worker explícitamente excluye streams `/api/` del shell/offline photos.
- El Worker entrega bytes de Drive por `GET /api/media/<key>/content`, propagando solicitudes Range, sin transcodificación.
- La prueba anterior PR #16 cambió **solo** la URL del mismo video (entrada distinta en SimpleCache Media3) y el informe continuó idéntico. Esto debilita la hipótesis de caché corrupta, aunque no puede confirmarse por el informe que la petición utilizó realmente la nueva URL.

## Por qué el comportamiento podría comenzar tras offline
Un intento sin red puede interrumpir/reinicializar el pipeline Android MediaCodec; en ocasiones el proceso multimedia del sistema persiste más tiempo que el de la app. Es una hipótesis, NO diagnóstico demostrado. Un **reinicio normal del teléfono** reestablece procesos de codecs sin borrar caches ni datos. Si recupera reproducción tras reinicio, es evidencia de estado del sistema de video, no de formato estructuralmente imposible.

## Una comparación que separa decoder nativo de video/fuente
La app ya dispone de un visor web HTML5 con su propio elemento `<video>`. No estaba usándose porque el puente `HavanaNativeMedia` intercepta la apertura de TODOS los videos.

Solo para nombre exacto `20260726_125627.mp4`, la rama:
- Conserva el mismo archivo/original, la misma URL autenticada, fotos/cache/Drive/Worker y otros videos intactos.
- Abre directamente el visor HTML5 existente, en lugar de Media3.
- Muestra código de error real del navegador: 2 red, 3 decodificación, 4 formato/fuente, o desaparece la nota si reproduce.
- Esta prueba no garantiza decodificación HEVC HDR en WebView. El resultado responde a la pregunta concreta: ¿el problema es específico de la ruta Media3 o ambas rutas de reproducción fallan?
- La prueba NO descarga, modifica, convierte ni sube el video. Sin APK nueva. Sin funciones duplicadas de sincronización.

## Procedimiento breve tras publicar, solamente si el usuario autoriza
1. Con internet, abrir solo ese video y tocar ▶ si el visor lo pide.
2. Informar **reproduce** o el código en el aviso (2 / 3 / 4).
3. Si no reproduce, **reiniciar el teléfono una sola vez**, sin borrar datos ni caché, y probar con internet el mismo archivo.
4. Si tras reinicio el visor tampoco reproduce, enfocar investigación en compatibilidad/bytes/fuente, no repetir workarounds de cache. Mantener Local First y seguir los Puntos 05.3–08 por separado.

## Criterios CI
- Pruebas puras exact-name/codec error.
- Regresiones 02/03/04/05 + cache-video #16.
- TypeScript + Vite web build + Worker.
- Diff protegido: nada en `android/`, `worker/`, `src/offline.ts`, `src/local-first-cache.ts`, `src/local-first-thumbnails.ts`, `public/sw.js`.
- Backups `havana-cloud-2` y `havana-cloud-3` sin cambios.
