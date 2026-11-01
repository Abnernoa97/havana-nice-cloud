# 03 · ARQUITECTURA REAL, DEUDA TÉCNICA Y RIESGOS

**Fuente:** archivos de `main` `9e22460751a4de7e3b85aca8096752e1372eb14d`, comparaciones GitHub y lecturas de configuración Cloudflare al 2026-10-29. Estado: auditoría estática + verificación de configuración, NO certificación física.

## 1. Trazabilidad: qué es de producción

| Capa | Fuente/servicio | Estado comprobado | Límite |
|---|---|---|---|
| PWA | `src/main.tsx`, `src/style.css`, Vite, React | `main`, interfaz de la nube | Código web y UI, no almacenamiento de originales |
| SW | `public/sw.js` | Shell/derivados privados, recuperación offline | No cachea originales ni video por este módulo |
| Offline | `src/offline.ts`, `src/local-first-cache.ts`, `src/local-first-thumbnails.ts` | IndexedDB y Cache Storage con recibos de versión | No es galería pública del teléfono |
| API | `worker/index.ts`, `wrangler.jsonc` | Worker `havana-nice-cloud`; rutas `/api/*` | Autorización y contrato |
| Metadatos | Durable Object `GOOGLE_ACCOUNTS` SQLite | Cuentas, catálogo, control de sesiones | Necesita presupuesto de lecturas SQL |
| Archivos | Google Drive vía OAuth | Proveedor funcional de código | No confundir con R2 futuro |
| Android | `android/app/src/main/java/com/havananice/cloud/` | WebView `AppConfig.BASE_URL`, UploadWork, Media3 | `com.havananice.cloud`; datos propios |
| NATIVO LAB | `feature/android-native-gallery-engine-01-20261020`, `src/nativePilot` | Piloto en PR #39 draft, **no main** | Firma/versionado y latencia requieren corrección |
| HAVANA NICE V2 | Worker `havana-nice-v2-dev` | Chat/Admin separados; binding DO `CHAT_ROOMS` + D1 `DB` | **No** es parte activa del Worker CLOUD oficial |

### Cloudflare: configuraciones observadas, sin acceder a secretos ni datos

- Cuenta de producción: existe Worker `havana-nice-cloud`, último despliegue observado el **2026-10-27 23:52:58 UTC**, fuente `wrangler`; tráfico 100 % a una versión en ese corte.
- Bindings oficiales observados: `GOOGLE_ACCOUNTS` (DO), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `App_access_password`, `CF_ANALYTICS_*`. **No se observó binding R2**.
- Existe Worker independiente `havana-nice-v2-dev`, último despliegue observado el **2026-10-29 20:48:50 UTC**, fuente API, bindings `CHAT_ROOMS`, `DB`, `HAVANA_ENV`, `V2_ADMIN_LOGIN_MODE`, `V2_ADMIN_LOGIN_SECRET`; no transferir ni fusionar por limpieza.
- El repositorio declara `APP_ACCESS_PASSWORD` y también contempla `App_access_password`; el binding real observado usa este último alias. Cambiarlo sin migración puede bloquear acceso.
- Conexión exacta `main → Worker deploy` **NO certificada por SHA**: verificar antes de tocar `main`. La configuración también permite despliegues fuera de PR por Wrangler/API.

## 2. Tamaño y modularidad

| Archivo en main | Líneas observadas | Señal | Acción segura |
|---|---:|---|---|
| `src/main.tsx` | 9.528 | 56 `useState`, 61 `useEffect`, 26 `useRef`, 37 timeouts, 5 intervalos (conteo heurístico) | Extraer por funciones preservando comportamiento |
| `src/style.css` | 10.833 | 498 `!important`, 52 `@media`, 232 selectores repetidos en análisis simple | Refactor CSS por contexto; no borrar selector sólo por repetición |
| `worker/index.ts` | 3.282 | Rutas auth, Drive, media, catálogo, mutaciones en un mismo archivo | Extraer routers/services con pruebas de contrato |
| `NativeVideoActivity.kt` | 1.149 | UI Media3, poster, fallback, decoder y caché | Separar responsabilidades tras prueba de equivalencia |
| Total archivos Git rastreados en main | 129 | ~1,2 MB de código/config rastreado (no almacenamiento multimedia) | Medir dependencias; tamaño ≠ basura |

**Nota metodológica:** análisis de selectores con regex incluye reglas válidas en distintos `@media` y keyframes `from/to`; 232 es número de **candidatos** a revisión, no 232 defectos, ni 232 parches. Similarmente, `!important` puede ser deliberado. No anunciar líneas eliminables hasta un análisis semántico con pruebas.

## 3. Caché — mapa de capas, no duplicación demostrada

1. **Cache Storage de shell** `hn-cloud-shell-v1`: app shell y assets hashed en SW; estrategia cache-first para assets; actualiza shell.
2. **Cache Storage de miniaturas/previstas** `hn-cloud-private-photos-v1`: sólo derivados pequeños, opt-in de Smart Offline Sync; SW intenta red primero y acepta fallback offline tras fallo; NO cachear login, bootstrap, originales ni video en esa caché.
3. **IndexedDB** `hn-cloud-private-offline-v1`: catálogo, ajustes y recibos de fotos, con revisión/versionado. `src/local-first-cache.ts` lee el **mismo** DB y Cache Storage en vez de duplicarlos.
4. **Búsqueda semántica IndexedDB** `hn_semantic_visual_search_v1`: índice/embeddings por modelo, separado del catálogo de media, condicionado a acción explícita.
5. **Cache HTTP de WebView/navegador** (plataforma): no garantiza retención sin medición.
6. **Media3 SimpleCache** en directorio privado `hn_video_cache`, límite LRU de **512 MiB**: reproductor, no galería pública.
7. **Piloto NATIVO LAB**: interceptor Kotlin con caché privada RAM y variantes Canvas; código no fusionado. La ruta `NativePilotFastMediaGateway` es ensayo A/B, NO solución de producción confirmada.

**Riesgos a probar:** sesión revocada, desfase de versión, ETag 304 con catálogo faltante, race de purga, excesiva recarga de catálogo, starvation por fotos vecinas, cache corrupta, poco almacenamiento, logout sin acceso a imágenes privadas, rutas de video `Range`.

**No hacer:** fusionar todas las cachés, limpiar las caches instaladas o meter fotos en galería local para acelerar. Mejor medir y acotar.

## 4. Rendimiento: hallazgo real y límites de conclusión

- Dispositivo real reportado **Vivo V2333**, mismo álbum: app oficial **~1 segundo máximo** según usuario; NATIVO LAB original **13–15 s** a primeras miniaturas/foto/video y **30–40 s** a todas las portadas.
- En el piloto Kotlin hay interceptor síncrono con timeout de lectura de **12 s**; esa espera es hipótesis compatible con la regresión, NO causa demostrada de cada tipo de archivo.
- La ruta de video Media3 tiene HTTP read timeout largo y renderizador específico; **no atribuir** demora del primer fotograma a la misma petición de thumbnails sin logs.
- Existen especialidades del vivo Android 16/HEVC/HDR y fallback software. La compatibilidad depende de códec/SoC. Validar ambos caminos.
- Faltan mediciones instrumentadas p50/p95, bytes, RAM, first contentful image, TTFB, FPS/jank, seeks y trazas de frío/caliente.
- Medir oficiales y piloto sin reiniciar/cambiar datos del usuario.

## 5. Parches históricos detectados por contenido (no por conjetura)

| Archivo | Evidencia | Categoría | Decisión |
|---|---|---|---|
| `src/video-web-probe.ts` | Excepción especial por un filename de video HEVC anterior | `CANDIDATO` a generalizar | No eliminar hasta prueba HEVC/WebView |
| `src/native-video-cache-recovery.ts` | Query fija `hn_native_cache_recovery=20261012` y excepción para video concreto | `CANDIDATO` a reemplazar | Confirmar cache key/flujo del usuario |
| `src/storage/providers.ts` | Registro R2, B2 y Oracle sin adaptadores operativos evidentes | `INCIERTO`/declarativo | No confundir “ready-to-connect” con conectado |
| `README.md` | Declara ausencia de Actions pese a 24 workflows | `OBSOLETO` documental confirmado | Actualizar después de aceptar mapa real |
| `.github/workflows/android-diagnostic-apk.yml` | Pretende copiar APK v1.1.10 pero build genera v1.1.15 | `DEFECTO` de CI reproducible | Reparar sin reemplazar oficial |
| `src/HavanaNiceAppProfile.tsx` | Espacio reservado, `uploadEnabled:false` | `ACTIVO` delimitación futura | No llamar “integración media V2” completa |

**Resultado:** al menos **dos excepciones explícitas para un incidente de video** y **una contradicción de versión en CI**. No hay conteo demostrable de TODO el código “patch” sin estudiar el árbol de dependencias. No considerar `patch` en comentarios como parche ejecutable.

## 6. Subidas, sincronización y cuotas

- Android realiza subidas mediante `WorkManager`, `UploadStore`, `UploadWorker`; `MainActivity` utiliza `OpenMultipleDocuments` y permisos persistentes URI.
- Full Drive Sync: helper de 4 horas de enfriamiento y 2 minutos de inactividad. Otra coordinación: auto offline cada 15 minutos si criterios se cumplen. No son idénticos; comprobar interacción y no fusionarlos sin prueba.
- `/api/bootstrap` en Worker consulta `getCatalogRevision` y sólo si hace falta `listGoogleAccounts`, `listFolders`, `listMedia`; devuelve ETag. Revisión debe medir SQL reales y tiempos; no inferir coste simplemente por contar funciones.
- Integración IA: worker semántico con índice local y runtime ONNX, posible consumo CPU; no afirmar indexación autónoma si el componente requiere acción explícita.

## 7. Seguridad y publicación

- `.ci/debug.keystore.b64` en Git: certificado de **debug**, no asumir que es firma de todas las APK instaladas. Custodia, distribución y comparación de SHA256 obligatorias; nunca imprimir clave.
- `android-apk.yml`: permiso `contents:write`, publica al tag `android-latest` con `--clobber` al activarse por cambios Android en `main`; no confundir “build OK” con permiso para distribuir.
- `android-diagnostic-apk.yml`: altera archivos Gradle/Manifest temporalmente dentro del runner; riesgo de diferencias en etiquetas y artefactos.
- `main` no tiene branch protection habilitado según la consulta de 2026-10-29; **prioridad alta** configurar la protección antes de fusionar o depurar producción.
- Dependencias React/Vite/Wrangler etc en `latest`; no se observó lockfile versionado en los 129 archivos de `main`. Reproducibilidad insuficiente.
- `src/main.tsx` es PWA compartida por WebView: cualquier despliegue de frontend puede afectar inmediatamente la aplicación oficial. No tocar en una limpieza documental.

## 8. Definición de “seguro para eliminar”

**Cero eliminaciones automáticas autorizadas.** Para pasar de candidato a seguro: `dependencias directas y transitivas = verificadas`, `no PR/CI/releases/firmas dependientes`, `alternativa funcional si aplica`, `rollback probado`, `CI verde`, `pruebas físicas si aplica`, `aprobación explícita`.

Toda mejora de rendimiento debe demostrarse **contra la base oficial** y no sacrificando protección de sesión ni privacidad.


## 9. Auditoría One UI 01: mapa de renderizado y primeros candidatos

**Corte de inspección:** 2026-10-31, `main` SHA `9e22460751a4de7e3b85aca8096752e1372eb14d`. Lectura estática, sin modificación de frontend, APK, API, sesiones, cachés, datos ni despliegue. Este informe es un primer inventario, no una certificación de mejora de rendimiento.

### Renderizado actual

1. `GalleryThumbnail()` (`src/main.tsx:864-1012`) comprueba la copia local autorizada y utiliza `IntersectionObserver` a 500px para miniaturas próximas, `loading=lazy`, `decoding=async`. Revoca las URLs temporales al desmontar.
2. Con copia local válida presenta `blob:`; sin ella solicita `/api/media/:key/thumbnail`. El servidor utiliza caché edge de miniaturas (`worker/index.ts:2386-2530`), distinta de Cache Storage privado del teléfono.
3. **Riesgo de velocidad confirmado en código**: al fallar la miniatura remota de una fotografía, `GalleryThumbnail()` cambia a `/api/media/:key/content`, solicitando el original completo (`src/main.tsx:950-980`). Debe evaluarse un fallback acotado que no vuelva invisible una foto.
4. CSS de cuadrícula cuadrada: `src/style.css:1444-1462`, `object-fit:cover`; transición de aparición de 140ms en `src/style.css:7053-7072`.
5. La virtualización de cuadrícula requiere álbum con >=180 medios, sin subálbumes y sin arrastre activo (`src/main.tsx:3700-3796`). Medir antes de ampliarla a álbumes mixtos.
6. `ViewerPhotoSurface()` (`src/main.tsx:1113-1680`) conserva preview, usa `requestAnimationFrame` para gestos y carga original a zoom >=2.25, en línea; original no es una copia offline. CSS de capas en `src/style.css:6740-6773`.
7. Las cuatro vistas de densidad son `Lista`, `Grande`, `Mediana`, `Pequeña` (`src/main.tsx:1937,4248,6841-6853`). Las columnas y espacios se sobrescriben según ancho y contenido de álbum (`src/style.css:4188-4258`).

### CSS: ejemplos de reiteración encontrados; ninguno autorizado a eliminar

| Selector / propiedad | Líneas de `src/style.css` | Clasificación |
|---|---|---|
| `.contentCollection` / `align-items:start` | 1409 / 3263 | Candidato a deduplicar tras validar cascada |
| `.contentTile .mediaPreview` / `overflow:hidden` | 1447 / 3382 | Candidato a deduplicar |
| `.contentCollection.view-medium` / 3 columnas | 1584 / 3267 | Candidato a deduplicar |
| `.galleryInsideAlbum .videoDuration` / `bottom,padding,border-radius` | 3764-3766 / 3995-3997 | Candidato a deduplicar |
| `.galleryInsideAlbum .mediaTile .mediaPreview` / radio 5px vs 2px!important | 3727 / 3961 | **Override intencional o legado: validar** |
| `.galleryAlbumsRoot .samsungAlbumTile .albumCover` / radio de bordes | 3617 / reglas móviles 3795 y 4109 | **Responsive: no borrar sin comparar** |
| `.galleryInsideAlbum .contentCollection.mediaOnly.view-small` / columnas | 3704 / 4199 / 4256 | **Responsive: no tratar como duplicación** |

Un análisis preliminar de reglas halló múltiples reiteraciones; no se cuentan como errores hasta resolver contexto, especificidad, orden de cascada y media queries. La validación requiere capturas en móvil y pantallas anchas. Reducir líneas de CSS por sí solo no demuestra aceleración.

### Puerta de avance para la optimización real

- [x] Identificar componente único de miniaturas, origen local/remoto y comportamiento del visor.
- [x] Identificar la virtualización y las reglas visuales principales de One UI.
- [x] Registrar candidatos concretos de CSS repetido y fallback pesado de imágenes.
- [ ] Comprobar versión web realmente instalada/servida en Android y capturar línea base visual.
- [ ] Proteger `main` y confirmar que ninguna actualización de documentos o código desencadena despliegue involuntario.
- [ ] Crear pruebas de paridad visual y rendimiento en dispositivos representativos.
- [ ] Proponer una modificación de código acotada y reversible, **fuera de producción**; verificar diff y pruebas antes de publicar.
- [ ] Medir fotos frías/calientes, scroll, álbumes mixtos, memoria y tiempo hasta la primera miniatura.
- [ ] Comprobar que el cambio no afecte sesión, offline, Google Drive, original, Android Media3, subidas ni otra app.

**Estado:** inventario estático documentado, no se modificó código de la app. Una optimización no se marca terminada hasta disponer de pruebas y evidencia en el dispositivo.


## 10. One UI — prueba estática de consolidación CSS

**Alcance:** sin cambios en `main`, `src/style.css`, `src/main.tsx`, Worker, Cloudflare o APK. Prueba ejecutada en memoria a partir del CSS de `main` (blob SHA `ada060c4e8638bba54c1a54de31f4e7459d2c380`), no una prueba visual en WebView.

### Cambios mínimos propuestos (NO aplicados)

| Bloque CSS | Cambio propuesto | Justificación |
|---|---|---|
| `.contentCollection` original (aprox. línea 1407) | Retirar el primer `align-items: start;` | Misma propiedad y selector posterior, mismo contexto |
| `.contentCollection.view-medium` original (aprox. línea 1586) | Retirar el primer `grid-template-columns:repeat(3,...)` | Misma propiedad y selector posterior, mismo contexto |
| `.galleryInsideAlbum .videoDuration` original (aprox. línea 3760) | Retirar la primera copia de `bottom:4px`, `padding:2px 4px` y `border-radius:4px` | Declaraciones posteriores idénticas con el mismo selector |
| `.galleryInsideAlbum .mediaTile .mediaPreview` original (aprox. línea 3728) | Retirar `border-radius:5px` anterior | Posteriormente el mismo selector establece `border-radius:2px !important` |

### Resultado verificable

- Se localizaron exactamente los cuatro fragmentos esperados (1 coincidencia por fragmento).
- Prototipo en memoria: **6 declaraciones retiradas**, **153 caracteres menos**, **6 líneas menos**; NO se guardó como cambio de CSS.
- Análisis estático de últimas declaraciones por `selector + contexto CSS + propiedad`: **6,128 combinaciones examinadas**; **0 diferencias en su última declaración** entre original y propuesta.
- El resultado es una validación limitada de la cascada declarativa, NO demuestra equivalencia visual píxel a píxel, impacto de navegador, reglas `@supports` especiales ni incremento medible de FPS.
- No eliminar la declaración `overflow:hidden` del bloque mixto `.contentTile .mediaPreview, .folderPreview`: modificarla puede afectar las portadas de álbumes.
- No eliminar los overrides responsivos de 3/4/5 columnas ni de bordes, pues alteran la apariencia según viewport.

### Decisión técnica

**No compensa priorizar una micro-limpieza de 153 caracteres como optimización de rendimiento.** Es candidata para un futuro refactor visual protegido. El impacto potencialmente mayor está en `src/main.tsx:962-980`: ante error de miniatura se solicita `/api/media/:key/content`, que puede descargar la fotografía original en la cuadrícula. Debe estudiarse recuperación limitada usando preview y manejo de errores, siempre preservando imágenes visibles y sesión; ningún cambio aplicado.

### Próximos criterios de aceptación

- [x] Identificar redundancias CSS y demostrar preservación estática de la última declaración para este prototipo.
- [ ] Disponer de dos capturas de la misma vista antes/después en cada tamaño Samsung, vivo y PWA.
- [ ] Medir red y bytes de un álbum con miniaturas fallidas, junto a casos de archivo inaccesible.
- [ ] Verificar que la ruta de recuperación propuesta no aumente errores ni descargas completas y no modifique la UI.
- [ ] Bloquear despliegue automático desde `main` antes de fusionar cambios de código.
