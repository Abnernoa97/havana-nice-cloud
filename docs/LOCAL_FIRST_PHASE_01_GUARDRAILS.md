# HAVANA CLOUD 3 — LOCAL FIRST · FASE 01 · BLINDAJE Y PREPARACIÓN

**Corte técnico:** 2026-10-12 (UTC).  
**Repositorio:** `Abnernoa97/havana-nice-cloud`.  
**Referencia congelada de código / production main al iniciar:** `aa8d6e0e89a18274748c9909399e728e438e99b3`.  
**Árbol Git de referencia:** `0c6e750ae1b3633e2b33bb95e15da1b858cab4b4`.  
**Android en el código de referencia:** `1.1.15 (17)` (NO prueba de la versión instalada en el teléfono).  
**Rama experimental (única autorizada para esta preparación):** `experimental-local-first-phase-01`, creada directamente desde el commit anterior.

## 1. Resguardos verificados mediante GitHub API (solo lectura)

| Rama | SHA exacto al auditar | Regla |
| --- | --- | --- |
| `main` | `aa8d6e0e89a18274748c9909399e728e438e99b3` | No editar, fusionar ni desplegar durante fase 01 |
| `havana-cloud-3` | `bf80ea5984015bb17845e2d707b1a03aedf81ca1` | **NO TOCAR**; respaldo de código 3 |
| `havana-cloud-2` | `e7649637b64ea160635aec563c829b85940e4ee1` | **NO TOCAR**; respaldo de código 2 |

GitHub informó `protected: false` para las tres ramas en la consulta; la **regla de no tocarlas es operativa y documental**, no una protección técnica impuesta mediante reglas del repositorio. No modificar permisos o protecciones sin aprobación separada. Esos SHAs protegen solo el código: **NO SON copia** de Google Drive, Durable Objects, cachés privadas del teléfono, credenciales, sesiones ni bases de datos de IA.

## 2. Inventario de datos / propietario / ruta / persistencia

| Dato | Fuente de verdad | Almacenamiento actual | Archivo / ruta de código | Qué no se puede hacer |
| --- | --- | --- | --- | --- |
| Fotos y videos originales | Google Drive, cuenta conectada correspondiente | Drive remoto, NO en SQLite ni en Smart Offline Sync | `worker/index.ts` / `/api/media/:key/content` | Nunca sobrescribir/comprimir/eliminar originales por acelerar la vista |
| Metadatos y organización de galería | Cloudflare Durable Object con storage SQLite | Claves `google:`, `folder:`, `media:`, revisión `meta:catalog-revision` | `worker/index.ts` / `/api/bootstrap`, `/api/folders/*`, `/api/media/*` | No confiar en copias locales para autorizar cambios permanentes |
| Estado temporal de sesión y acceso remoto | Servidor / cookies y credenciales OAuth | Autenticación web, cuenta remota; refresh tokens solo en el servidor | `worker/index.ts`; `android/.../MainActivity.kt` | No guardar credenciales en Cache Storage ni saltarse revocaciones |
| Catálogo offline verificado | Copia de catálogo del servidor, **no** fuente para escrituras | IndexedDB `hn-cloud-private-offline-v1` / almacén `meta` registro `catalog` con `etag` pareado | `src/offline.ts` `saveOfflineCatalog`, `loadOfflineCatalogVersion` | No usar ETag sin su snapshot atómico; no podar usando un catálogo no confirmado |
| Recibos de copias optimizadas | Estado local privado del dispositivo | IndexedDB `hn-cloud-private-offline-v1` / almacén `files` | `src/offline.ts` | No suponer que un recibo implica que el archivo Cache Storage sigue existiendo |
| Miniaturas y vistas previas offline | Derivados visuales de Drive previamente verificados | Cache Storage `hn-cloud-private-photos-v1`; **solo opt-in** | `src/offline.ts`, `public/sw.js` | No cachear originales ni videos completos automáticamente; respetar el tope (512 MB/2/5/10 GB) |
| App shell (HTML/CSS/JS) | Código web publicado | Cache Storage `hn-cloud-shell-v1` | `public/sw.js` | No confundir shell con datos privados ni borrar todo sin necesidad |
| Caché HTTP privada del navegador | Optimización temporal; puede ser expulsada | Android WebView / caché HTTP; no garantiza offline | `MainActivity.kt` `LOAD_DEFAULT` | No asumir disponibilidad permanente ni tratarla como biblioteca offline |
| Caché de miniaturas Cloudflare | Derivado temporal en el borde | `caches.default`, clave `/__hn_thumb_cache/:key` | `worker/index.ts` / `thumbnail` | No confundirla con original ni suponer invalidez automática si cambia Drive |
| Video reproducido parcialmente | Google Drive original; caché temporal no autoritativa | Android Media3 `SimpleCache`, LRU 512 MB | `NativeVideoActivity.kt` | No prometer reproducción offline íntegra ni modificar codec o player en Local First |
| Descargas explícitas | Copia exportada elegida por usuario | Directorio público Android `Downloads` | `NativeDownloadBridge.kt` | No borrarlas automáticamente al limpiar caché privada |
| Índices IA semántica | Derivados locales recreables | IndexedDB del worker de búsqueda semántica | `src/semantic-search.worker.ts` | No vaciar índices ni activar indexación masiva para la optimización |
| Telemetría anónima local | Solo diagnóstico, no autoridad | `localStorage` / contadores diarios | `src/cloud-diagnostics.ts`, `src/cloud-activity.ts` | No transmitir nombres, claves privadas, credenciales ni archivos en logs |
| Analítica SQL Cloudflare | Cloudflare Analytics | Fuera del teléfono; vista de solo lectura | `src/CloudflareUsage.tsx`, `worker/cloudflare-usage.ts` | No equiparar carga de miniatura a una fila SQL sin medición |

## 3. Conducta comprobada en la referencia (ANTES de Local First)

- **Primer arranque con catálogo local:** `src/main.tsx` lee IndexedDB y muestra carpetas/fotos de inmediato, aun online. Luego valida sesión y solicita `/api/bootstrap`. Un ETag evita leer todo el catálogo *solo* si coincide con la revisión remota.
- **Visualización actual de imágenes:** `public/sw.js` usa **network-first** para `/api/media/:key/thumbnail|preview`. Tras éxito HTTP remoto devuelve esa respuesta sin antes buscar copia local; solo consulta Cache Storage al fallar la red o recibir error recuperable. La sincronización usa `x-hn-offline-sync: 1` para forzar red fresca.
- **Visor online:** `ViewerPhotoSurface` presenta preview y luego dispara petición de original (al decodificar la preview o tras 1.8 s). El modo offline impide disparar el original. Esto explica una diferencia de tráfico, sin medición suficiente para cuantificarla.
- **Smart Offline Sync:** almacena miniaturas primero y previews después; compara versión `driveModifiedAt || uploadedAt || '1'` y sus recibos. Solo elimina versiones viejas después de catálogo autorizado; no baja originales.
- **Carpetas:** navegación y portadas usan principalmente listas `folders`/`mediaItems` en memoria React; no requieren una llamada de catálogo por cada clic de carpeta, pero arranques, sincronizaciones y mutaciones sí invocan `loadPrivateData`.
- **Google Drive sync:** `worker/index.ts` actualiza `driveSyncRunId` y reconcilia los eliminados al completar. La cache efímera `worker/drive-run-cache.ts` mejora lecturas por página, **no elimina** los costes de sincronización.
- **IA:** el worker semántico ya puede leer miniaturas verificadas desde la biblioteca offline (`verifiedOfflineThumbnails`); no crear una segunda caché.
- **Video:** Media3 tiene LRU privado 512 MB (no equivalencia a sincronización offline); el error HEVC/HDR se trata en proyecto Android por separado.

## 4. Reglas estrictas para las fases 02–08

1. **Una sola biblioteca privada** de fotos derivadas. El plan Local First reutilizará IDB `hn-cloud-private-offline-v1` y Cache Storage `hn-cloud-private-photos-v1`; conservar datos existentes, sin migración destructiva.
2. Nunca admitir un **cache HIT obsoleto** por coincidencia de URL solamente. La miniatura tiene URL estable sin versión; se necesita recibo validado contra la versión autorizada del catálogo.
3. **Autenticación y revocación**: solo mostrar cachés privadas dentro de un estado de autorización legítimo; no servir respuestas 401/403/404 desde caché en modo online ni mezclar cuentas/dispositivos. El uso sin red ya autorizado conserva su flujo explícito actual.
4. **Sin duplicación** de almacenamiento o descargas: una copia derivada sirve online y offline, respetando opt-in, presupuesto de bytes y evicción.
5. **Dos semánticas de borrado**: `POST /api/media/delete` envía al basurero de la app **sin borrar Drive**; `POST /api/trash/delete` solicita eliminación remota definitiva y borra el registro. Nunca alterar estos significados implícitamente. `/api/folders/delete` afecta organización y papelera, no elimina archivos remotos directamente.
6. **Confirmación remota primero para efectos permanentes**, con UI optimista reconciliable. Ante falla o respuesta ambigua, mantener la posibilidad de restaurar; no borrar localmente los únicos archivos útiles por un estado no confirmado.
7. Invalidar de forma selectiva recibos IDB, Cache Storage, vistas abiertas, datos en memoria y caché de miniaturas Cloudflare cuando proceda. Considerar **todos los dispositivos** y también el caso de imágenes antiguas en caché nativa del navegador.
8. Mantener subidas/descargas, búsquedas IA, acceso offline y videos nativos funcionales; no generar SQL por cada foto preparada.
9. En fase 01, **no cambiar** `src/`, `worker/`, `public/`, `android/`, `main`, Cloudflare o la configuración remota. Solo documentos, fixtures y CI sin despliegue en rama experimental.

## 5. Recuperación y reversión (sin tocar datos reales)

### Punto inicial garantizado por SHA, no por memoria

- Baseline exacto: `aa8d6e0e89a18274748c9909399e728e438e99b3`.
- Rama experimental arranca de ese commit; sus cambios documentales/CI se pueden descartar sin modificar `main`.
- Los respaldos `havana-cloud-2` y `havana-cloud-3` son **solo último recurso de código**, no necesarios para revertir una prueba de fase 01.
- Para comprobar un rollback en seco: comparar `git rev-parse main`, `git rev-parse experimental-local-first-phase-01^{}` y `git diff aa8d6e0... -- src worker public android`; debe ser diff vacío en esta fase.
- **No ejecutar deploy, revert, force-push, reset o modificar DB/Drive** como parte de esta verificación.

### Procedimiento para versiones futuras (requiere aprobación expresa)

1. Capturar commit exacto de producción y despliegue disponible; tener una versión previamente probada.
2. Si falla una nueva publicación, pausar nuevos cambios, diagnosticar alcance y solo entonces revertir **código** a commit validado usando proceso de GitHub/Cloudflare aprobado. Verificar compatibilidad con cambios de esquema; Git rollback **no revierte** datos.
3. Los archivos Drive no se restauran mediante Git; la restauración de datos remotos debe seguir su propio protocolo, a cargo del usuario y del proveedor. No se ha creado snapshot de Drive/SQLite por esta fase.
4. No limpiar caches locales para reparar errores salvo necesidad y consentimiento: representan copias útiles ya sincronizadas.

## 6. Pruebas de fase 01 y aceptación

Pruebas **sintéticas**, sobre script real de Service Worker en sandbox Node (`tests/local-first-phase01.test.mjs`):
- Miniatura con red responde desde red en baseline (network-first), cache local presente no sustituye una respuesta autorizada.
- Miniatura local disponible se ve sin red, incluso con query de reintento.
- Vista previa offline solo coincide con URL/version exacta; versión anterior no reaparece.
- 401/403/404 no sirven caché local estando online.
- Solicitud marcada `x-hn-offline-sync` no usa una respuesta antigua como prueba de descarga.
- Videos, originales y mutaciones no son interceptados por caché fotográfica.
- Comprobaciones estáticas de claves de datos, semántica de borrado y ausencia de cambios de código respecto al commit base.

**Límites de estas pruebas:** son validaciones del comportamiento basal del código y simulaciones en Node. NO son pruebas en el teléfono ni de consumo SQL real. Esas mediciones comienzan en las fases posteriores.

### Criterio de salida fase 01

- [x] Referencia exacta `main` y SHA de árbol identificados.
- [x] Ambas ramas de respaldo identificadas por SHA.
- [x] Rama experimental separada creada.
- [x] Inventario y reglas de no pérdida documentadas.
- [x] **CI sintético y compilación branch-only exitosos**: https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/38297853182 (conclusión: `success`; baseline recovery, build y tipos Worker aprobados).
- [x] **GitHub verificado nuevamente después de las pruebas**: `main` = `aa8d6e0e89a18274748c9909399e728e438e99b3`; `havana-cloud-2` = `e7649637b64ea160635aec563c829b85940e4ee1`; `havana-cloud-3` = `bf80ea5984015bb17845e2d707b1a03aedf81ca1`.
- [x] Prueba de diff vacío para todo el código ejecutable de app, Worker, Service Worker y Android contra el commit base.
- [ ] Aprobación expresa del usuario para avanzar a fase 02 (no empezar sin ella).
