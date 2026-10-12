# HAVANA CLOUD 3 — Recuperación focalizada de video tras un intento offline

**Estado:** experimental, sin fusionar/publicar.  
**Base en producción:** `dbb52a81458b48fb2dc5bfe6be531a1794bf785f` (Punto 05.2).  
**Incidente reportado:** `20260726_125627.mp4` funcionaba antes, se abrió sin conexión y, después, falló incluso con internet; otros videos sí funcionan.

## Diagnóstico honesto
- La APK instalada 1.1.13 usa Media3 `SimpleCache` de 512 MB con `CacheDataSource` y la URL original `/api/media/<key>/content`.
- El intento offline puede dejar un fragmento incompleto o un estado persistente para esa URL; **no se ha comprobado** que efectivamente se haya corrompido.
- El informe muestra también un fallo de MediaCodec `NO_EXCEEDS_CAPABILITIES`, por lo que evitar caché es una prueba diagnóstica, no una garantía de reproducción.
- Cerrar/reabrir APK crea una actividad nueva, pero **no borra** el `SimpleCache` persistente de video. Repetir la misma URL puede usar la misma entrada previa.
- El Worker usa solo `url.pathname` para el contenido: un parámetro `?hn_native_cache_recovery=20261012` solicita el mismo archivo en Drive con la misma autorización/cookies, mismo tipo, Range y bytes, pero Media3 lo considera una URL diferente y no reutiliza su entrada anterior de caché.

## Cambio mínimo sin APK
- Únicamente en el botón de abrir **video nativo**, registrar en `localStorage` los IDs de videos intentados en modo offline (máximo 32).
- Al volver a abrir online un archivo que se intentó offline, usar una **URL alternativa estable** con `hn_native_cache_recovery=20261012`, para saltar la antigua entrada. La URL no cambia en cada intento.
- Como el incidente actual ocurrió antes del registro, tratar excepcionalmente el nombre exacto `20260726_125627.mp4` como candidato a recuperar, sin cambiar los demás videos.
- Los usuarios no deben descargar, convertir, subir archivos, borrar caché ni reinstalar APK. No hay servicios externos de transcoding.
- **Original de Drive y miniatura:** sin cambios. El link alternativo vuelve al mismo `/api/media/<key>/content`.

## Protección
`android/`, `worker/`, `src/offline.ts`, cachés de fotos, Local First, Smart Offline Sync, Service Worker, otras URLs de videos, descargas, respaldos y SQL no cambiados. Esto solo añade una URL distinta para el archivo afectado, y para futuros videos cuya apertura offline se haya registrado.

## Aceptación
- [ ] Pruebas sintéticas de URI estable, selectividad y modo offline→online
- [ ] Regresiones del visor de fotos y Punto 05; TypeScript, build web
- [ ] Diff demuestra Android, Worker y fotos intactos
- [ ] Aprobación para publicación experimental controlada
- [ ] Vivo: abrir el mismo video **con internet** una sola vez; validar reproducción y que otros videos/fotos permanecen perfectos. Sin limpiar nada manualmente
- [ ] Si sigue fallando con URL nueva, el diagnóstico apunta a decodificación/archivo real y debemos detenernos en vez de convertir miles de videos ni repetir la descarga.

**Reversión:** revertir exclusivamente el commit web experimental; no borrar archivos originales ni datos locales.
