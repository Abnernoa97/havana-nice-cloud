# HAVANA CLOUD 3 — Video compatible sin APK nueva
## Rama experimental: `experimental-web-compatible-video-01`

**Base:** `dbb52a81458b48fb2dc5bfe6be531a1794bf785f` (Punto 05.2 aprobado).  
**No publicar sin aprobación, sin pruebas y sin tener el MP4 H.264 real.**

### Causa y limitaciones verificadas
El video `20260726_125627.mp4` presenta HEVC Main10/HDR, 2320×1080 a ~40 Mbps y supera el decodificador HEVC del vivo V2333 Android 16 (Media3 `NO_EXCEEDS_CAPABILITIES`). Otros videos, y las fotografías online/offline, funcionan normalmente.

No hay FFmpeg ni codificación de video en Cloudflare Workers, Google Drive funciona como almacenamiento del original y la APK instalada no se puede sustituir sin recuperar su firma. Tampoco conviene ejecutar transcodificación masiva en Android WebView (alto consumo de CPU, RAM y transferencia). **Vincular una copia NO crea esa copia**.

### Arquitectura segura, mínima, reversible

1. Se convierte el video **una sola vez**, en una computadora con FFmpeg/HandBrake, a H.264 SDR 8 bits, AAC y resolución adaptada; ejemplo de script local opcional: `scripts/make-compatible-mp4.sh`. No lee ni cambia el archivo original en Drive.
2. Se sube una copia *con nombre exacto* `20260726_125627_compatible.mp4` a la **misma cuenta y carpeta** del original mediante el mecanismo existente de carga/importación. La copia es un archivo separado; se mantiene visible y ocupa espacio aparte. **No se suben copias si no hay autorización.**
3. Abrir **Detalles** del video original → **Versión compatible para reproducción** → elegir la copia → **Guardar**. La app comprueba sesión, ambos registros activos, la misma cuenta y carpeta, tipo video/mp4, el nombre `<origen>_compatible.mp4` y que no haya enlaces en cadena.
4. El Worker guarda únicamente `compatibleVideoKey` dentro del registro Durable Object del original (1 lectura del original, hasta 1 lectura del alternativo, 1 escritura); no toca los bytes en Google Drive.
5. La página genera para el reproductor nativo Android existente una URL que apunta a la copia compatible; mantiene el `key`, nombre y thumbnail originales. El visor web y la previsualización de Detalles usan la copia. Las descargas originales siguen con el `key` original.
6. Si no existe la copia, fue eliminada, pasó a Papelera, cambió de carpeta/cuenta o se desvinculó, la selección vuelve al original, en vez de redirigir a otro video por accidente.
7. Se puede desactivar el vínculo desde el mismo selector sin eliminar archivos.

### Límites explícitos
- No hay detección automática fiable de H.264 solamente por extensión `.mp4`: la conversión se verifica externamente.
- No se promete que el video original HEVC HDR funcione en Vivo. La copia correctamente codificada **podría** reproducirse: se requiere prueba real del equipo.
- Este primer paso no oculta el archivo de copia dentro del álbum ni crea videos automáticamente.
- No se alteran cachés de fotos, Smart Offline Sync, APK, scripts de Android, Service Worker, descargas originales, lógica de eliminación ni el sistema general de sincronización.
- Una edición futura puede habilitar convertir/subir copias desde otras herramientas sin afectar esta arquitectura.

### Pruebas de aceptación
- [ ] Helper sintético: distintos archivos/cuentas/carpetas, enlaces rotos y Papelera; selección o fallback a original
- [ ] CI Node: regresiones Local First 02/03/04/05, tipado TS web y Worker, compilación integral
- [ ] Auditoría del diff: Android, `src/offline.ts`, cachés de fotos y `public/sw.js` sin cambios
- [ ] Validación en el Vivo: video compatible de prueba reproduce, original permanece disponible y descargable sin sustitución, fotografías instantáneas online/offline
- [ ] Reversión: quitar vínculo en Detalles, sin migración de datos ni borrar Drive

**Imprescindible para concluir el caso del usuario:** disponer del archivo MP4 convertido real o recibir el original para convertirlo en un entorno seguro. El acceso al repositorio de GitHub no da acceso a los bytes privados de Google Drive.
