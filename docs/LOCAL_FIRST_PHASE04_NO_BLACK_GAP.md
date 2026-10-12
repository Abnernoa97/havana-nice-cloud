# HAVANA CLOUD 3 · PUNTO 04 — VISOR SIN PANTALLA NEGRA

## Evidencia de dispositivo real (2026-10-12)
Entre los dos diagnósticos de Vivo V2333:
- `galleryLocalPreviewHit`: de 0 a 18; las 18 vistas adicionales se completaron desde memoria local.
- `galleryLocalThumbnailHit`: de 65 a 228 (163 visualizaciones adicionales desde dispositivo).
- `galleryPreviewResources`: 114 → 114, `galleryOriginalResources`: 98 → 98.
- Lecturas SQL oficiales: 1,369,517 → 1,413,677 (+44,160; **no atribuibles al visor**, en ese mismo intervalo hubo 42 páginas más de sync Drive).
- Reporte de UX: durante el deslizamiento aparece un hueco negro antes de dibujar la siguiente foto; captura de pantalla aportada por el usuario.

## Causa identificada
En la versión anterior del Punto 04, `ViewerPhotoSurface` buscaba la vista previa en Cache Storage solo cuando `isActive` era true. La imagen contigua se renderizaba en un slide negro (CSS de `.mediaViewerSlide` y `.viewerMediaSurface`) y no iniciaba la lectura/decodificación local hasta que el índice activo cambiaba, hasta ~90ms después del gesto. La miniatura de respaldo solo aparecía al fallar la vista previa: no cubría el tiempo de preparación normal.

## Cambio de alcance estricto
- **Solamente** `src/main.tsx`, prueba sintética y CI/documentación experimental.
- Preparar los derivados locales verificados `preview` y `thumbnail` para la foto actual y sus vecinas inmediatas (máximo 3 slides).
- Mostrar la miniatura de origen local mientras el preview se decodifica y mantener la imagen preparada visible al pasar un slide de activo a vecino.
- Para los slides no activos, `previewSrc` SOLO acepta `blob:` local; **nunca se anticipa** una solicitud `/api/media/:key/preview` ni `thumbnail` a Cloudflare.
- Liberar Object URLs en cleanup y eliminar las referencias locales al salir del radio de preparación para limitar memoria.
- Contar el HIT de vista previa al hacerse visible la foto activa; no contabilizar precargas locales ocultas.
- No cambiar controles de zoom, originales bajo demanda, pantalla de videos, soporte offline, navegación de carpetas, audio, IA, Cloudflare Workers, Service Worker, Drive, ni las ramas de backup.

## Pruebas y aceptación
`tests/local-first-phase04-no-black-gap.test.mjs` usa fotos/recibos sintéticos, identifica hit local doble para thumbnail/preview, rechaza cuenta y versión incorrecta, comprueba cero llamadas a red y verifica las decisiones del componente (sin remote prefetch en vecinos).

- [x] Motor Local First fase 02 y 03: pruebas de regresión.
- [x] Punto 04: pruebas de vista previa con caché existente.
- [x] Nuevo respaldo de miniatura y precarga exclusivamente local.
- [x] TypeScript y compilación completa sin publicar.
- [x] Sin cambios en Worker, `src/offline.ts`, `public/sw.js` y Android.
- [ ] Publicación a `main` y Cloudflare: requiere compilar/desplegar la versión aprobada.
- [ ] Validación en Vivo: deslizar consecutivamente fotos ya sincronizadas, incluida vuelta a la foto anterior; asegurar que no haya pantalla negra perceptible y no se registren nuevas solicitudes de preview/original por el deslizamiento.
- [ ] Confirmar que originales/borrados/AI y el video nativo no sufrieron alteraciones.

### Límites explícitos
La mejora evita el hueco negro originado en la carga diferida de fotos ya disponibles localmente. **No puede mostrar instantáneamente una foto todavía no guardada en el teléfono**; en ese caso, se mantiene la carga por red. El software es una PWA dentro de Android WebView; ni el sistema operativo ni CSS garantizan cero frames de repintado en todos los dispositivos. Solo las pruebas en el Vivo permiten confirmarlo.

### Reversión
Punto de producción anterior al parche: `fddb8f5d525c20a3944292f39043a73a140fd764`. Los respaldos `havana-cloud-2` y `havana-cloud-3` permanecen independientes. No hay migraciones ni alteraciones de archivos multimedia.
