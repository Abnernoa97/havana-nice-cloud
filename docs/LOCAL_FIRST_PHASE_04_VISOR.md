# HAVANA CLOUD 3 — LOCAL FIRST · FASE 04 · GALERÍA VISUAL COMPLETA

**Rama exclusiva:** `experimental-local-first-phase-04`, desde `main` `3ca66a4fd38318a8488c60318f8bc2e6d6804bb5` (fase 03 publicada y validada en Vivo).  
**Resguardos prohibidos de modificar:** `havana-cloud-2` `e7649637b64ea160635aec563c829b85940e4ee1`; `havana-cloud-3` `bf80ea5984015bb17845e2d707b1a03aedf81ca1`.

## Qué ya era local antes de esta fase

- **Carpetas, portadas y navegación:** en `src/main.tsx`, `childFolders` y `visibleMedia` derivan de arreglos de `folders` / `mediaItems` en React; abrir una carpeta con `openFolderWithHistory` no solicita nuevo `/api/bootstrap` por sí mismo.
- **Miniaturas:** fase 03 `GalleryThumbnail` prioriza copia preparada con `IndexedDB` + `Cache Storage` en línea, luego usa ruta remota normal sólo en MISS. Confirmación en Vivo: 40 lecturas locales, 43 misses del contador acumulado (no equivalen a número de archivos distintos ni a filas SQL).
- **Smart Offline Sync:** se mantienen `hn-cloud-private-offline-v1` y `hn-cloud-private-photos-v1`, y sus recibos y límite configurado. No se crean nuevos stores/cache ni se migran datos.

## Cambios fase 04: visor de fotos (en rama, sin publicar)

1. `src/local-first-thumbnails.ts` comparte su lector autenticado para dos tipos de derivado: `thumbnail` y **`preview`**, reutilizando el mismo manifiesto IDB 12 s, cuenta, versionado, recibos y Cache Storage. El export anterior `readLocalThumbnailObjectUrl` sigue disponible para compatibilidad.
2. `ViewerPhotoSurface` obtiene la URL `blob:` de la vista previa validada **antes de iniciar** `/api/media/:key/preview`. Si está disponible, dibuja sin solicitud HTTP para esa foto. Sólo prueba la copia de un **slide activo**; vecinos no disparan descargas.
3. `onlineCatalogVerified` aprobado 200/304, `offlinePrefs` y `thumbnailLocalMode` son exactamente la compuerta de sesión utilizada por miniaturas desde fase 03. Si hay revocación explícita, login pendiente, cuenta/version cambiadas o una foto enviada a Papelera, el lector no revela material cacheado. La autenticación remota periódica de fase 03 sigue vigente; no se añaden consultas por imagen.
4. Si falta recibo/copia, está corrupta, fue expulsada por Android o el opt-in está apagado, se utiliza la ruta remota anterior de **vista previa**, sin eliminar ninguna copia. Un error de la vista previa remota puede mostrar miniatura de rescate. No se reutilizan derivados obsoletos o de otras cuentas.
5. **Se elimina la descarga automática de originales al abrir** (antes tras decodificar preview o a los 1.8 segundos) y el HTTP prefetch de la foto siguiente. Se permite descargar el original exclusivamente cuando el usuario hace zoom intencional a >=2.25x estando online (o cuando pide descargar/exportar por su flujo existente). Nunca se cambia un original en Drive ni se degrada la resolución de ese original.
6. Objeto `blob:` local transitorio revocado al cambiar/desmontar la foto; restablecer `localPreview` al desactivar. Reutiliza los estilos, carrusel, gestos, layout e historial de la app.
7. Contadores del diagnóstico **locales**, no facturación SQL: `galleryLocalPreviewHit`, `galleryLocalPreviewMiss`, `galleryLocalPreviewFallback`, `galleryOriginalOnDemand`. Las mediciones oficiales Cloudflare siguen independientes.
8. Sin cambios en `src/offline.ts`, `public/sw.js`, `worker/`, `android/`, autenticación/OAuth, subidas, descargas, borrado y sistema IA.

## Qué expresamente NO promete todavía

- Primera apertura de una foto **nueva o no sincronizada**: necesita recuperar preview por internet. Prepararla automáticamente corresponde a fase 05.
- Validación del catálogo remoto sigue usando `/api/bootstrap` y tráfico SQLite cuando corresponde; desacoplarla y bajar frecuencia, sin perder detección de cambios, corresponde a fases 05/06.
- El sistema **no** logra SQL cero para toda la app: Drive sync, sesiones, modificaciones y otras API siguen consultando al servidor.
- Las revisiones IA y vistas especiales de fotos fuera de `GalleryThumbnail` aún pueden utilizar rutas previas; no declarar optimización completa de todas las pantallas.
- Videos mantienen su reproducción Android Media3 y no son offline garantizados.
- Pruebas sintéticas y compilación no reemplazan medición real en Vivo.

## Validación obligatoria antes de producción

- [x] Rama experimental aislada, originales y respaldo identificados.
- [x] Catálogo local para carpetas; no reescribir lógica sin necesidad.
- [x] Vista previa local por clave/cuenta/versión autenticada.
- [x] Sin petición automática de original o siguiente preview.
- [x] Original a zoom intencional (2.25x).
- [x] Diagnóstico separado con contadores HIT/MISS/Fallback y original a demanda.
- [ ] CI completo en verde sobre commit de cierre (TypeScript app, Worker, build, pruebas sintéticas, regresión fases anteriores).
- [ ] `main` y dos respaldos verificados sin cambios.
- [ ] **Aprobación para publicar** (no despliegue automático desde esta rama).
- [ ] Probar abrir, deslizar, hacer zoom, ver fotos faltantes/offline en Vivo; copiar diagnóstico real y comparar volumen de previews/originales.

## Prueba de recuperación

La rama anterior funcional en producción es `main` SHA `3ca66a4fd38318a8488c60318f8bc2e6d6804bb5`. En fase 04 se compara que `worker`, `public/sw.js`, `src/offline.ts` y `android` no cambian. No se usa Google Drive ni SQL real en CI. Si no se aprueba la fase 04, descartar rama experimental basta para conservar producción; nunca limpiar la caché del teléfono como parte de rollback.
