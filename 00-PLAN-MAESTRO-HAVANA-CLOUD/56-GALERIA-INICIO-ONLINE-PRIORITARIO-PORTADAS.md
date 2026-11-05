# HAVANA CLOUD · Galería: priorizar entrada ONLINE y evitar carátulas en blanco

**Solicitud 05/11/2026:** Samsung muestra primero álbumes con portadas blancas/grises, después de aproximadamente 3–4 segundos las imágenes reales aparecen. Los álbumes cuya primera portada es un video presentan más espacios en blanco, especialmente sin conexión.

## Hallazgos confirmados
- `App.tsx` lee primero una copia del catálogo offline de IndexedDB para mostrar carpetas rápidamente. También esperaba `offlineSettings()` y empezaba `prewarmOfflineCopyInventory()` antes de mostrar las carpetas, compitiendo por el arranque. `/api/auth/status` se iniciaba **después** de leer el catálogo y configurar Offline; `/api/bootstrap` seguía a esa confirmación.
- `GalleryThumbnail.tsx` mantenía bloqueadas las fotos mientras `localMode === 'pending'` pero **permitía pedir miniaturas de videos** antes de que el catálogo online se hubiera autorizado. Ello podía producir solicitudes prematuras y reintentos.
- Smart Offline Sync almacena **solo fotos** (miniatura y preview), no carátulas de videos ni sus videos completos. Cuando no hay conexión, la miniatura real del video no puede aparecer si el navegador nunca la ha cargado; no se puede garantizar portadas instantáneas en todos los casos sin almacenar más datos.
- `worker/index.ts` ya conserva un caché de miniaturas autenticadas en el borde de Cloudflare. No se duplica ni altera ese motor, el backend de Drive ni el catálogo.

## Corrección aplicada a main
- La comprobación online `/api/auth/status` comienza en paralelo a la lectura del catálogo del teléfono; sus resultados solo se consumen en la barrera de autenticación original. Un error prematuro se recoge sin rechazo de promesa sin manejar.
- En lanzamiento online, las preferencias Offline se leen sin bloquear la primera presentación del catálogo. En modo avión se conserva la lectura previa necesaria para autorización offline.
- La inspección pesada de miles de claves de Offline no comienza antes de la galería; se difiere a `requestIdleCallback` con alternativa temporal, **o se realiza inmediatamente si el usuario entra en Perfil o si está offline**. El motor de Smart Offline Sync y el último recuento físico verificado siguen intactos.
- Los videos tampoco lanzan pedidos de thumbnail mientras la sesión online está en `pending`; al concluir `bootstrap` usan su URL original del servidor y todos los reintentos previos siguen disponibles.
- El primer poster de los **tres primeros álbumes** visibles tiene `loading=eager` y `fetchPriority=high`; las demás miniaturas siguen perezosas para evitar saturar red.
- Los posters de video aún sin cargar exhiben **un diseño neutro de video**, no una fotografía falsa ni un rectángulo vacío. Su imagen real, cuando esté disponible en red, reemplaza naturalmente esa vista.
- Se mantienen los índices de portadas, el orden del catálogo, la verificación de versiones, el Service Worker, los permisos, las miniaturas locales de fotos y sus garantías, sin crear otros stores o modificar datos.

## Verificación
Pruebas de React, catálogos y Offline, CSS histórico y navegador en GitHub CI, y contrato nuevo `tests/gallery-online-first-start.test.mjs`. QA físico de Samsung y redes activas queda pendiente.

## Límites reales
**No se puede asegurar que la primera carga de una miniatura de video remoto sea instantánea** cuando ni el navegador ni Cloudflare tienen aún su thumbnail en caché; la red, Google Drive y el dispositivo determinan el tiempo. No se fabrican posters ni se descargan videos para cumplir la apariencia.

**PUBLICADO · 05/11/2026, 22:59 UTC:** Worker **673**, versión `40291024-a71d-481c-8bcd-fcaaa2cddd78`, deployment `80fb4f30-aaf8-457c-a80a-4acdce14fced`, tráfico **100 %** confirmado por lectura posterior de Cloudflare. Fuente exacta `5d5b5bf647d8d7c02a6dbbc5532eb3f34b4a617f`, compilación Cloudflare `f6be28c2-43c3-4912-bb25-76a5a12b46d1` exitosa y [GitHub CI 42125668185](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42125668185) **2/2 SUCCESS**. Misma configuración de 7 bindings, `GoogleAccountStore` y handler que Worker **671**, disponible para reversión (`06e6cb37-ab57-4904-b075-e9009c4bfc3d`). No se modifican Google Drive, Service Worker ni almacenamiento privado.

**QA físico pendiente en Samsung:** cierre completo de PWA, reapertura online, observar primeras 3 portadas y latencia hasta la portada real. Probar también modo avión tras haber guardado fotos offline; videos sin miniatura real local muestran ícono neutral mientras offline. No se garantiza primera recuperación instantánea de una miniatura remota que nunca ha sido cacheada.
