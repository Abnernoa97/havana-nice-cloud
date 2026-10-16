# HAVANA CLOUD — Audio en Google Drive

**Rama independiente:** audio-google-drive-complete-20261016.  
**Base estable:** cb3b651b644125f92738a805983b382f6877795d.

## Entrega
- Selectores web y Android aceptan audio.
- MIME de MP3, WAV, M4A, AAC, FLAC, OGG, OPUS y AIFF preservado o inferido cuando el proveedor informa octet-stream.
- Google Drive sigue almacenando originales; subidas reanudables y catálogo existentes reutilizados.
- Sincronización Drive importa audio y mantiene carpetas, metadatos y reglas de reconciliación.
- Galería muestra iconos de audio, reproductor HTML5 en visor, detalles y papelera. Descargar sigue obteniendo original.
- Smart Offline Sync de fotografías intacto. Audios excluidos del análisis visual de IA.

## Limitaciones
- Reproducir depende del codec del navegador/WebView. Descargar siempre está disponible sin conversión.
- No existe sincronización offline de audios.
- Proyecto USB HOME no se modifica.
- Compilar y CI verde no demuestran compatibilidad con todos los teléfonos y codecs.

## Validación antes de desplegar
1. CI (web + Worker + Android) y tests sin errores.
2. Probar subidas y reproducción/descarga de MP3, WAV y M4A desde el teléfono.
3. Probar sincronización manual Drive y carpeta correcta tras recarga.
4. Confirmar fotos, videos y caché privada existentes sin regresiones.
5. Obtener aprobación explícita antes de fusionar a main o desplegar.
