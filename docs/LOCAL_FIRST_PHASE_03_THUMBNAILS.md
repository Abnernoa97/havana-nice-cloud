# HAVANA CLOUD 3 · LOCAL FIRST — FASE 03: MINIATURAS

**Rama experimental:** `experimental-local-first-phase-03`, creada desde el cierre de fase 02 `68c77572f1339e0e1d10e621583bac62632183fe`.  
**Producción de referencia (sin tocar):** `main` `aa8d6e0e89a18274748c9909399e728e438e99b3`.  
**Resguardos inmutables:** `havana-cloud-2` `e7649637b64ea160635aec563c829b85940e4ee1`; `havana-cloud-3` `bf80ea5984015bb17845e2d707b1a03aedf81ca1`.

## Alcance implementado

1. `src/local-first-thumbnails.ts`: interfaz ligera al lector seguro de fase 02; comparte durante 12 segundos un manifiesto local, reutiliza el *mismo* IndexedDB y Cache Storage. Obtiene un Blob URL temporal a partir de la copia `thumbnail` ya preparada; no hace `fetch`, no sube ni descarga y nunca guarda un segundo duplicado.
2. `GalleryThumbnail` (`src/main.tsx`): se usa por las tarjetas y portadas normales, arrastres y álbumes. Para **fotos** elegibles, no añade `src` remoto hasta verificar si existe la copia local. Prioriza sólo imágenes cercanas al viewport con `IntersectionObserver` (500px) y libera los Object URLs en cleanup.
3. **Arranque con catálogo offline previamente guardado:** antes de confirmar la sesión online se retienen las solicitudes de miniaturas; se lee el opt-in del almacenamiento ya existente y se espera una respuesta remota autenticada antes de activar la copia local. Si la autenticación no se confirma, se libera esa espera y se conserva el flujo original.
4. Cache HIT local: visualiza directamente el Blob del teléfono sin petición HTTP para **esa miniatura**. Al terminar o desactivar el componente se revoca el URL temporal. El contador `galleryLocalThumbnailHit` registra los `onLoad` locales.
5. MISS, corrupción, consentimiento ausente, error de IDB o imagen remota nueva: se recurre al mismo `/api/media/:key/thumbnail` existente. Si falla el Blob local, primero intenta la miniatura remota y sólo luego usa el fallback al original que ya existía en la aplicación. Se registran `galleryLocalThumbnailMiss` / `galleryLocalThumbnailFallback`.
6. Autorización: **online** solo hay cache-first después de `/api/bootstrap` confirmado mediante respuesta auténtica HTTP 200 o ETag 304, y cada miniatura debe coincidir con el registro autorizado (clave, cuenta, versión, mime y estado de papelera) y con catálogo/recibo local. Un catálogo cargado optimistamente durante arranque **no concede** permiso online. Un error explícito 401/403 revoca la autorización; comprobación liviana de `/api/auth/status` aprox. cada 5 minutos con pantalla visible, sin consulta SQL de catálogo por miniatura. **Offline** mantiene el opt-in y la comprobación de recibos locales.
7. El monitor de Perfil incorpora contadores locales de hits, misses y fallbacks, sin escribir ninguna fila adicional en Cloudflare.

## Decisión de arquitectura: no hacer cache-first genérico en el Service Worker

En la auditoría inicial se planteó modificar `public/sw.js`. Durante la implementación verificamos que **el SW clásico no dispone del estado de sesión actual ni del catálogo autenticado de React**. Un `caches.match` global antes de recibir respuestas HTTP podría entregar material privado tras revocación 401/403 o desde otra cuenta. Por seguridad se dejó intacto `public/sw.js` en esta fase y se implementó cache-first exclusivamente en el componente de galería con pruebas explícitas de autorización y versión. El Service Worker mantiene sus garantías offline originales. No es un cambio de objetivo: las miniaturas renderizadas por la galería pasan a ser locales sin llamada a Cloudflare cuando tienen una copia válida.

El backend `worker/index.ts`, las cachés Cloudflare, Drive, Android Media3 y la descarga de originales siguen intactos. Los previews/originales del visor se optimizarán en la fase 04. Las miniaturas especiales escritas como `<img>` fuera de `GalleryThumbnail` (p. ej., revisiones IA y detalle) aún usan las rutas anteriores; se registran como cobertura residual para fases posteriores, no se declara optimización universal.

## Seguridad / límites

- Nada nuevo se descarga o guarda automáticamente; solo se reutilizan imágenes que **Smart Offline Sync** ya preparó y verificó. La gestión incremental de copias nuevas corresponde a fase 05.
- No hay caché local de videos completos ni originales por este módulo; el reproductor Android no cambia.
- La autenticación es válida según la última respuesta del backend; **no es posible detectar una revocación remota instantáneamente sin consultar la red**. Se vuelve a consultar periódicamente / en el flujo de datos de la app. Antes de conocer el estado inicial online, las imágenes usan la ruta previa (con sus permisos remotos). La fase 07 añadirá coordinación de borrados/cambios entre dispositivos.
- Ningún archivo del teléfono, Cloudflare ni Google Drive se elimina por la introducción de este lector; no hay migraciones.
- No se atribuye ahorro de SQL a partir de contadores locales de imágenes. Medición en producción únicamente tras aprobación y publicación controlada.
- La interfaz e interacciones siguen como antes. La ausencia de red, falta de IndexedDB o caché expulsada degrada al flujo existente sin un error fatal.

## Validación y criterios de salida

- [x] Código experimental aislado y acceso de foto cotejado con catálogo autentificado/snapshot offline.
- [x] Conexión en todas las instancias de `GalleryThumbnail`; videos excluidos.
- [x] Contadores locales visibles en el monitor existente.
- [x] Pruebas sintéticas de caché, integridad de versión, autorización, manejo de corrupción y fallback aprobadas. No se usaron fotografías reales.
- [x] Compilación web, módulos TypeScript, verificación de `src/main.tsx` (sin nuevos errores sobre baseline) y Worker correctos. `worker/`, `public/sw.js`, `src/offline.ts` y `android/` intactos. Validación exitosa: https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/38301484896
- [ ] Comprobar SHAs de `main` y ambos respaldos tras completar fase 03.
- [ ] Aprobación expresa del usuario para publicar esta integración o para continuar con fase 04, sin saltarnos validación en su teléfono.

**Criterio de éxito funcional pendiente de pruebas reales:** imágenes preparadas en teléfono se renderizan con recurso `blob:` sin llamar /api/media/.../thumbnail, y las faltantes conservan red; la velocidad y reducción de tráfico solo se confirmarán con métricas del Vivo y Cloudflare después de publicación aprobada.
