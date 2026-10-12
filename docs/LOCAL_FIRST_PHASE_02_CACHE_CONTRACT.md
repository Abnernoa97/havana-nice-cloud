# HAVANA CLOUD 3 · LOCAL FIRST — FASE 02

**Estado:** Módulo de verificación de caché preparado en rama experimental, sin integración aún a la navegación ni al Service Worker.  
**Base:** `experimental-local-first-phase-01` SHA `05bff47e2508c2d9c2e709f06530e8077784a303`.  
**Referencia de producción INTACTA:** `main` SHA `aa8d6e0e89a18274748c9909399e728e438e99b3`.  
**Cambios permitidos en esta fase:** `src/local-first-cache.ts`, pruebas sintéticas y esta documentación/workflow de CI. **No desplegar.**

## Arquitectura del motor

Se reutilizan los datos existentes, **sin cambiar esquema, copiar fotos o crear otra caché**:

- Catálogo y configuración privada: IndexedDB `hn-cloud-private-offline-v1`, almacen `meta`, claves `settings` y `catalog`.
- Recibos de descarga verificada: mismo IndexedDB, almacén `files` (`thumbnail:<media-key>` y `preview:<media-key>`).
- Bytes derivados: Cache Storage `hn-cloud-private-photos-v1`.
- Protocolo URL **exactamente igual** a `src/offline.ts`: miniatura `/api/media/:key/thumbnail`, vista previa `/api/media/:key/preview?v=<driveModifiedAt|uploadedAt|1>`.
- No se duplican originales ni videos, no hay nuevos recursos de red, ninguna operación `put`/`delete`/re-indexación, migración o transcodificación.

### Contrato del lector

`readVerifiedLocalPhoto(item, kind, access, ports?)` devuelve:
- `hit` y Response si los metadatos, el recibo y la respuesta local son compatibles.
- `unauthorized` / `unsupported` / `not-prepared` / `stale` / `missing` / `unavailable` en otros casos, **sin modificar los datos que ya existen**.

Condiciones simultáneas requeridas:
1. Archivo es **imagen visible** (nunca video u original). La Papelera no es la galería principal.
2. Biblioteca offline opt-in activa; sin consentimientos implícitos.
3. La sesión online fue confirmada por el sistema **y** el objeto viene del catálogo autenticado, o el usuario está usando el snapshot offline autorizado previamente por el dispositivo. El módulo no autentica por sí solo.
4. El registro también aparece en el snapshot local verificado con mismo `key`, `accountId`, `mimeType` y versión `driveModifiedAt || uploadedAt || '1'`. Esto vincula los recibos legados (sin accountId) a la cuenta correcta **sin migrar ni descartar copias guardadas**.
5. Existe recibo por tipo, URL, versión, tamaño positivo y límite máximo de 15 MiB coherentes.
6. Cache Storage contiene una Response exitosa de imagen para la ruta exacta. Si el `content-length` existe debe concordar con el recibo.
7. Si falla cualquier lectura IDB/Cache, degradar a `unavailable` y dejar que la galería use su flujo previo.

### Seguridad de sesión: bloqueo explícito de implementación

**Importante:** el parámetro `sessionConfirmed: true` es una prueba aportada por la *capa llamadora*, no una sesión en sí. Antes de usar este módulo en el Service Worker durante fase 03, incorporar una compuerta de autorización vinculada al cliente y conservar la regla de que respuestas HTTP 401/403/404 **nunca se sustituyen por contenido de caché cuando hay internet**. No servir simplemente por existir IDB y recibo local. Ninguna consulta a la caché suplanta la validación de acceso en el servidor.

### Invalidación por mutación: solo plan, NO ejecución

`planLocalPhotoInvalidation({kind,confirmed:true,item})` determina:
- Enviar a Papelera: ocultar de galería principal, conservar derivado local para una posible restauración.
- Restaurar: revalidar versión antes de mostrar, no borrar automáticamente.
- Mover: conservar imágenes; cambiar únicamente metadatos de carpeta.
- Borrado remoto **definitivo** confirmado: planificar purga selectiva thumbnail+preview.
- Contenido reemplazado confirmado: planificar invalidar solo la versión anterior.

**En fase 02 NO se ejecuta la purga.** Las eliminaciones de Cache Storage, recibos IDB, caché Cloudflare y Media3, incluyendo serialización frente a una sincronización simultánea y reconciliación multi-dispositivo, son parte específica de las fases 05/07. Esto evita condiciones de carrera y pérdida de copias útiles mientras el motor no está integrado.

## Validación

`tests/local-first-phase02.test.mjs` utiliza respuestas y objetos sintéticos en memoria. Prueba namespace estable; URLs y versiones; HIT offline y online autorizado; rechazo de cuenta o versión distinta; 401/403/404 deberán seguir fuera de la caché hasta fase 03; opt-in desactivado; fotos en Papelera; videos/originales excluidos; recibos corruptos/ausentes; caché ausente o mala; errores de lectura; e invalidación sin efectos secundarios.

El workflow de la rama comprueba también que `src/offline.ts`, `public/sw.js`, `worker/index.ts`, `android/` y todas las demás fuentes existentes están **idénticas al punto 01** y que el módulo compila aislado. Ni Cloudflare ni Drive ni APK se publican.

## Criterios de salida y siguiente fase

- [x] Protocolos de la caché actual auditados y reutilizados.
- [x] Motor lector nuevo con validación de cuenta, versión, consentimiento y tipo de archivo.
- [x] Matriz de invalidación no destructiva preparada.
- [x] Workflow fase 02 en verde: https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/38299631222 (`completed / success`): fase 01 en snapshot aislado, TypeScript estricto, pruebas sintéticas de copias, compilación web, tipos Worker y diferencias de producción cero.
- [x] SHAs finales re-verificados con GitHub API: `main` = `aa8d6e0e89a18274748c9909399e728e438e99b3`, `havana-cloud-2` = `e7649637b64ea160635aec563c829b85940e4ee1` y `havana-cloud-3` = `bf80ea5984015bb17845e2d707b1a03aedf81ca1`. Ninguno fue modificado.
- [ ] Aprobación expresa del usuario para la fase 03.

**La fase 03 será la primera en cambiar el comportamiento de miniaturas online**. El lector todavía no acelera la galería por sí solo. Se deberá probar autorización, caché HIT local, descarga si falta y SW sin ningún riesgo de servir material revocado.
