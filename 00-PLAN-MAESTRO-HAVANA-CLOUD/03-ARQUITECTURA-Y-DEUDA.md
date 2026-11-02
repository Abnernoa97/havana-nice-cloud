# 03 · ARQUITECTURA REAL, DEUDA TÉCNICA Y RIESGOS

**LÍNEA BASE HISTÓRICA:** esta auditoría técnica se hizo sobre un `main` anterior (2026-10-29). Los cambios CSS, React/Worker y CI fueron publicados por PR #41–#43, versión Cloudflare 398. Consultar 05-BITACORA para estado real; nunca interpretar código/contadores históricos como vigentes.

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


## 11. Miniaturas One UI — auditoría de fallos y política de recuperación

**Tipo de intervención:** análisis estático y pruebas de política pura. **Sin edición de código ejecutable, main, SW, Cloudflare, Android ni caché de dispositivo**. Corresponde a la siguiente etapa tras la prueba de consolidación CSS.

### Flujo efectivo comprobado

1. Todas las miniaturas de cuadrícula, portadas, arrastre y Papelera utilizan `GalleryThumbnail()` (`src/main.tsx:864–1012`; referencias aproximadamente 6877, 6912, 6972, 7088, 9418).
2. Una miniatura local `blob:` que falle se invalida solo en el estado visual y vuelve a la ruta remota de miniatura. El código **no elimina** la copia física por este evento (`src/main.tsx:962–972`).
3. Una miniatura remota de fotografía fallida pasa directamente a `/api/media/:key/content`, incluso si el original es grande (`src/main.tsx:950–980`). Videos utilizan reintentos separados, no esta rama.
4. `/api/media/:key/preview` consulta el mismo `thumbnailLink` de Google Drive que `/thumbnail`, pero solicita como mejor esfuerzo resolución hasta ~1600 (`worker/index.ts:2321–2385`). **Importante: si Google no entrega `thumbnailLink`, la preview también fallará**. No insertar ingenuamente una petición extra de preview para cada error.
5. La ruta `/thumbnail` utiliza un caché edge de Cloudflare con clave por mediaKey, previamente a consultar el registro, y devuelve `HIT/MISS` (`worker/index.ts:2386–2529`). Verificar su invalidez/versionado cuando se sustituye contenido bajo el mismo identificador; el análisis solo localizó eliminación explícita de cache key al borrar definitivamente (`worker/index.ts:1871–1875`). Hipótesis de imágenes obsoletas, no incidente confirmado.
6. El Worker tiene tratamiento de Papelera: si no puede obtener una miniatura, puede devolver el original como `LEGACY-ORIGINAL`. Preservar esta compatibilidad al intervenir.
7. `gallery-resource-telemetry.ts` agrupa cargas observadas del navegador; **no** son llamadas SQL reales. `cloud-diagnostics.ts` ya cuenta `thumbnailError` y `photoOriginalFallback`, y `UnifiedCloudDiagnostics.tsx` puede exportar un reporte completo. Estos datos deben medirse antes de decidir si conviene añadir una ruta extra.

### Política candidata en laboratorio (NO implantada)

Una cadena hipotética para fotos normales sería **copia local válida → miniatura remota → preview optimizada → original como último recurso**, con tope estricto de 3 rutas; para Papelera mantener **miniatura → original**; para videos mantener política de reintentos original. Nunca cargar un original automáticamente cuando la miniatura funciona. Respetar estados de autenticación y versiones existentes. Una preview depende del mismo Google `thumbnailLink`, por lo que **su utilidad real no puede declararse sin datos**. La alternativa con mejor rendimiento podría ser recuperación limitada por concurrencia y causas, si las métricas muestran muchos originales descargados; no elegirla sin perfiles.

### Verificación sintética ejecutada en memoria

Se creó y evaluó una función pura independiente de la aplicación para recorrer los estados de recuperación (ningún archivo modificado). **10 aserciones de modelo pasadas**: copia local sin red, preview evita original si funciona, rutas acotadas, fallback local corrupto, Papelera sin preview, video sin cambios, codificación de claves, preview versionada, sin bucle y original disponible como último recurso. Se ejercitaron **10 escenarios sintéticos** de éxito/error. **Esto NO equivale a una prueba de React, WebView, Drive, Cloudflare, seguridad o rendimiento real**.

### Criterios de decisión para implementar una mejora real

- [x] Mapear todas las superficies que reutilizan el componente.
- [x] Identificar fallback de original potencialmente pesado y dependencia común de `thumbnailLink`.
- [x] Confirmar que existen contadores útiles en diagnóstico actual.
- [x] Validar en prueba pura que una política por estados puede ser finita y preservar Papelera/video (modelo, no implementación).
- [ ] Obtener mediciones reales del diagnóstico en Samsung: fallos de miniatura, `photoOriginalFallback`, originales de galería, latencia y número de imágenes, con capturas comparables.
- [ ] Separar ausencia de miniatura Google vs fallo temporal de red/servidor vs copia local corrupta vs permisos.
- [ ] Decidir con evidencia entre preview intermedia, concurrencia limitada o simple recuperación original existente.
- [ ] Implementar únicamente en código aislado con pruebas y comparación visual, una vez controlado el despliegue automático.
- [ ] Validar sin cambios en diseño One UI, visual de Papelera, videos, permisos, WebView, caché offline ni Drive.

**Decisión:** no imponer a producción una fallback `thumbnail → preview → content` sin comprobar errores reales, porque puede añadir consultas a Google Drive/Cloudflare cuando el problema es ausencia de `thumbnailLink`. Mantener la aplicación oficial intacta. La próxima acción con máximo valor es análisis cuantitativo de los contadores **ya disponibles**.


## 12. One UI — foco exclusivo en diseño, jerarquía y microinteracciones

**Alcance aprobado en conversación:** perfeccionar el aspecto de Samsung Gallery/One UI de HAVANA CLOUD original, preservando el lenguaje visual ya existente. **Quedan fuera de esta tanda** caché, Smart Offline Sync, Google Drive, Cloudflare, Worker, miniaturas como transporte/descarga, autenticación, subidas y Android Media3. No modificar la sesión PWA ni el funcionamiento de producción. Solo lectura de código y esta anotación en rama de documentación.

### Auditoría visual realizada sobre `main` (sin capturas de app instalada)

| Área | Evidencia de código | Punto de refinamiento visual propuesto |
|---|---|---|
| Identidad de color y tipografía | `src/style.css:3833-3860`: fondo claro `#f7f8fa`, azul Galaxy `#145f9b`, fuentes de Samsung con alternativas | Conservar tonos. Comprobar que títulos, etiquetas y menús no alternen pesos entre pantallas |
| Cabecera de álbumes | `src/style.css:4035-4089`: título `34px` en pantalla <=600px, iconos 40px, paddings | Afinar línea base y espacios sin cambiar botones ni navegación |
| Cuadrícula interior de fotos | `src/style.css:4188-4258`: columnas grandes/medianas/pequeñas según ancho, huecos de ~1-2px | Preservar columnas; revisar densidad y alineación en distintos DPIs |
| Portadas | `src/style.css:4098-4137`, `4227-4237`: radios de ~16-22px; metadatos bajo cubierta | Uniformar líneas, alineación visual y recorte sin cambiar organización |
| Menú, búsqueda y selección | `src/style.css:10476-10569`: animaciones 110-155ms; feedback táctil y estados focus | Definir escala coherente de motion y estados pulsado, selección y cancelar |
| Visor fotográfico | `src/style.css:6594-6773`: negro y capas de imagen, control superior; transición de pantalla ~185ms | Verificar apertura/cierre y movimientos; no reescribir zoom, decodificación ni carrusel |
| Acciones del visor | `src/style.css:6799-6918`: barra inferior y timeline flotantes, `backdrop-filter`, labels de `9px` | Auditar legibilidad de etiquetas y contraste con fotos claras/oscuras; conservar iconos y funciones |
| Accesibilidad visual | `src/style.css:10527-10579`, `10620-10700`: focus-visible y reduce-motion | Conservar; revisar que cualquier refinamiento también respete reducción de movimiento |

**Referente externo:** Samsung Gallery se ha actualizado en diversas versiones; no adoptar sin evaluar nuevos paneles/portadas grandes que resten espacio útil a miniaturas. Comparar con interfaz instalada de referencia y preferir cuadrícula visible.

### Objetivo visual y límites

- **No rediseño**: se conserva la interfaz aprobada, la estructura de álbumes y la identidad azul/blanco de HAVANA CLOUD.
- **No clonación ciega**: tomar de One UI jerarquía, alineación, feedback y fluidez percibida, no copiar elementos que perjudiquen a esta app.
- **Primera prioridad**: revisar encabezado + cuadrícula + portadas, porque dominan el tiempo visual en galería.
- **Segunda prioridad**: visor de foto y barras superpuestas; revisar tamaño de etiquetas (`9px` en el CSS actual) contra accesibilidad y legibilidad, no cambiar automáticamente hasta obtener captura real.
- **Tercera prioridad**: microinteracciones coherentes de menú, navegación, selección y arrastre; conservar controles funcionales.
- **Criterio 0**: cero variaciones visuales no previstas en referencia. Cualquier ajuste visible requiere antes/después y aprobación antes de un despliegue.
- **Proteger producción**: no editar main ni actualizar PWA desplegada, sesión, caché o Android, y no fusionar esta documentación mientras persista riesgo de auto-deploy.

### Tablero de trabajo visual

- [x] Identificar selectores de cabeceras, portadas, cuadrícula, visor y controles.
- [x] Identificar fuentes, colores y parámetros de animación ya implementados.
- [x] Definir que transportes y lógica multimedia quedan fuera del alcance visual.
- [ ] Capturas de la misma galería oficial: lista, grande, mediana, pequeña, álbum vacío/lleno, visor, selección y menú.
- [ ] Comparativa con Samsung Gallery sobre un dispositivo real, priorizando grilla limpia y superficie útil.
- [ ] Definir valores finales de espaciado, tipografía y feedback; documento de especificación visual aprobado.
- [ ] Preparar cambios CSS mínimos en entorno aislado sin despliegue ni cambios de sesión.
- [ ] Comparación visual antes/después (capturas con dimensiones equivalentes) y validación de gestos.
- [ ] Revisar modo claro, barra del sistema, safe areas, tamaños y accesibilidad.

**Estado de esta ronda:** auditoría visual de código y especificación de alcance documentadas. No existe prueba física ni modificación aplicada a la interfaz.


## 13. Depuración del CSS One UI existente — inventario por clases y cascada

**Instrucción actual del propietario:** no rediseñar. Concentrarse en **depurar lo que ya está implementado** para dar el aspecto Samsung One UI: CSS, clases, reglas heredadas, overrides, componentes de JSX. Mantener idéntica la apariencia funcional. Nada de nuevos estilos añadidos para tapar viejos. Se conserva todo el trabajo en una misma línea de auditoría, sin desplegar.

**Corte inspeccionado:** `main` `src/style.css`, SHA blob `ada060c4e8638bba54c1a54de31f4e7459d2c380`, 10,833 líneas (206,833 caracteres); `src/main.tsx`, `src/SemanticSearch.tsx`, `src/HavanaNiceAppProfile.tsx`, `src/CloudflareUsage.tsx`, `src/UnifiedCloudDiagnostics.tsx` e `index.html`. También comprobadas hojas CSS secundarias de los tres componentes importados.

### Resultado sintáctico conservador

- CSS: 498 usos de `!important`, 52 consultas `@media` y ~1,545 bloques de reglas leídos. Ninguna de estas cifras equivale a código innecesario por sí sola.
- En la comparación de propiedades y selectores se hallaron **17 declaraciones idénticas posteriores** que un modelo estático puede suprimir sin cambiar la última declaración correspondiente. El ensayo en memoria eliminó **316 caracteres**, 0 diferencias entre **6,322** combinaciones selector/contexto/propiedad/prioridad. Es una prueba declarativa, **no una prueba de pantalla o de cascada completa**.
- Ejemplos con líneas verificadas: `.contentCollection` `align-items:start` (~1411), `.contentCollection.view-medium` repetición 3 columnas (~1587), `.gallerySearchBar input` `font-size:15px` (~3219), `.galleryInsideAlbum .videoDuration` valores `bottom/padding/border-radius` (~3766–3768), `.galaxyTrashMeta small` `font-size:9px` (~5658).
- La mayor concentración de `!important` está en el bloque de visor/multimedia, líneas ~6201–7530 (**263**), frente a **60** en cabeceras/álbumes/menús ~3101–4630; estudiar primero sin borrado masivo.

### Clases CSS aparentemente sin consumidor React/HTML en las entradas inspeccionadas

| Clase / grupo | Ocurrencias aproximadas en `style.css` | Lectura de componentes | Estado |
|---|---:|---|---|
| `.mediaDetailsButton` | 6 | No aparece en JSX/HTML actual revisado | CANDIDATO; revisar referencias no literales |
| `.mediaActionMenu` | 14 | No aparece en JSX/HTML actual revisado | CANDIDATO |
| `.mediaCard` | 3 | No aparece en JSX/HTML actual revisado | CANDIDATO |
| `.mediaCollection` | 21 | No aparece en JSX/HTML actual revisado | CANDIDATO, revisar clases heredadas |
| `.galaxyRecentRow` | 11 | No aparece en JSX/HTML actual revisado | CANDIDATO |
| `.galaxyTrashGrid`, `.galaxyTrashItem`, `.galaxyTrashThumb`, `.galaxyTrashMeta` | 3 / 3 / 7 / 8 | No aparecen en JSX/HTML revisado; Papelera actual usa `trashCollection` | CANDIDATO, **no eliminar `.galaxyTrashScreen` ni `.galaxyTrashInfo`** |
| `.albumCover-1` a `.albumCover-4` | varias | Se generan dinámicamente desde `albumCover-` + cantidad | **ACTIVO: CONSERVAR** |
| `.trashCollection` / `.trashMediaInfo` | 80 / 8 | Sí existen en `src/main.tsx` | **ACTIVO: CONSERVAR** |

**Aclaración:** estos nombres tienen cero apariciones literales en los cinco componentes React importados por el entrypoint y el HTML raíz que se inspeccionaron. Esto **no prueba** que estén definitivamente huérfanos: todavía se necesita cruzar todos los módulos, strings dinámicos y usos desde JavaScript/Android. Ninguna clase se ha eliminado.

### Fases de eliminación estructural (no de cambio de diseño)

- [x] Inspección estática de CSS y mapa de selectores actuales.
- [x] Comparación de 17 declaraciones redundantes en memoria, sin diferencias en últimas definiciones.
- [x] Cruzar clases sospechosas con componentes visuales principales y diferenciar clases dinámicas.
- [ ] Auditar referencias en TODO el repositorio, componentes secundarios, imports dinámicos, scripts y Android WebView.
- [ ] Determinar reglas finales efectivas por especificidad, `!important`, `@media`, estados `:active`, selección y `prefers-reduced-motion`.
- [ ] Verificar vista idéntica en móvil instalado/PWA: álbumes, interior, viewer, Papelera, multi-select, menús, arrastre.
- [ ] Preparar cambio de fuente acotado y reversible **fuera de producción**, sujeto a G0, verificación de despliegue y test visual.
- [ ] Retirar solo CSS demostrado huérfano. Verificar compilación/paridad; nunca borrar `main` o caché del dispositivo.

**Estado actual: limpieza localizada y ensayada, aún NO aplicada a fuentes; `main` y aplicación oficial intactos.**


## 14. CSS One UI — inventario cerrado de reglas heredadas, visor y puerta de despliegue

**Fecha de análisis:** 2026-11-01. Lectura de `main` y comprobación de Cloudflare oficial: **ningún código operativo tocado**.

### A. Resultado de cruzar CSS con interfaces actuales

- `src/main.tsx` (9,528 líneas) es el entrypoint React y utiliza las pantallas de álbum, Papelera, visor y perfil; se leyeron además `src/SemanticSearch.tsx`, `src/HavanaNiceAppProfile.tsx`, `src/CloudflareUsage.tsx`, `src/UnifiedCloudDiagnostics.tsx`, `index.html` y hojas CSS asociadas. Las clases candidatas no aparecen literalmente en estos componentes activos.
- **La Papelera actual**: `src/main.tsx:9268–9425` monta `.galaxyTrashScreen.trashGalleryScreen`, `.galaxyTrashInfo.trashGalleryInfo`, `.trashCollection`, `.mediaPreview`, `.gallerySelectionMark` y `GalleryThumbnail`. **NO** utiliza `.galaxyTrashGrid`, `.galaxyTrashItem`, `.galaxyTrashThumb`, `.galaxyTrashMeta` de la estructura heredada.
- **El visor actual**: están referenciadas todas las principales clases `.viewer*` y `.mediaViewer*`; no retirar bloques completos del visor por contener `!important` o CSS repetido.
- **Las portadas**: clases `.albumCover-1` a `.albumCover-4` están compuestas dinámicamente por React y DEBEN conservarse.

### B. Lote de posibles eliminaciones CSS SIN alterar diseño

Se identificaron 18 nombres de clase candidatos. Una pasada sintáctica conservadora de `src/style.css` detectó **74 reglas completas** cuyos selectores son exclusivamente candidatos sin uso literal, y **10 reglas mixtas** donde las clases heredadas comparten declaración con clases activas. La huella preliminar de los 74 bloques aislados suma aproximadamente **9 KB de CSS fuente**. **Son candidatos**, no cantidad final autorizada a borrar ni una ganancia de rendimiento medida.

| Familia | Reglas exclusivas candidatas | Reglas mixtas a preservar/editar por selector | Criterio |
|---|---:|---:|---|
| `.mediaCollection` y variantes | 17 | 0 | Reemplazada por `.contentCollection`, confirmar consumidor externo |
| `.mediaActionMenu` | 11 | 0 | Sin referencia visual detectada en JSX actual |
| `.mediaDetailsButton` | 6 | 0 | Sin referencia actual, conservar `.mediaDetailsSheet`/`.mediaDetailsBackdrop` que sí pueden estar activas |
| `.galaxyTrash*` heredadas | 28 | 4 | La nueva Papelera usa `trashCollection`, mantener `.galaxyTrashScreen` y `.galaxyTrashInfo` |
| `.galaxyRecent*` | 10 | 4 | No aparece la lista anterior de recientes en JSX revisado; atención a reglas compartidas con tarjetas vivas |
| `.mediaCard`, `.mediaGlyph` | 2 | 2 | Las reglas mezcladas con `.folderCard` no deben borrarse enteras |

**Comprobación de propuesta en memoria:** se filtraron esos 74 bloques y solo los selectores candidatos de 10 reglas mixtas; la secuencia de las **1,805 declaraciones/bloques asociados a selectores restantes** permaneció idéntica en ese modelo. Este método no analiza todas las clases inyectadas desde Android y no sustituye compilación, pruebas de JSX dinámico ni comparación de capturas; no realizar eliminación definitiva aún.

### C. Estilo efectivo real de menú Galaxy — corrección del inventario anterior

- `.galleryViewMenu` aparece con anchos históricos **154px** (línea 3240) y **176px** (3562), pero el bloque de línea **6532** lo establece en **174px `!important`**. Para pantallas <=520px existe un posterior **168px `!important`** (~6583). NO asumir que 176px es el diseño final.
- `.galleryViewMenu button` aparece como **11px** (~3255) y **14px** (~3579), pero posteriormente se define **13px `!important`** (~6559). Retirar valores anteriores solo después de comprobar otras reglas de mayor especificidad y estados.
- Se verificó que el selector activo `.galleryViewMenu` es diferente de `.mediaActionMenu`: no eliminar el menú de vistas por confundirlos.

### D. Riesgo de publicación verificado directamente en Cloudflare oficial

- Worker `havana-nice-cloud`: `auto_build_enabled = true`.
- Su disparador automático solo incluye rama **`main`**, pero incluye **todos los paths (`*`)**; compila `npm run build` y despliega `npx wrangler deploy`. **Cualquier push a main, incluso de documentación, puede publicar la app**.
- Previews de Cloudflare Builds: **deshabilitadas**. La rama `audit/plan-maestro-unico-20261029` no coincide con el disparador `main` actual; aun así no debe fusionarse automáticamente.
- Esta consulta fue SOLO LECTURA: no se cambiaron builds, triggers, repositorios ni Worker.

### E. Secuencia para cerrar el lote sin riesgo

- [x] Comprobar JSX de Papelera real y distinguir diseño vigente de interfaz heredada.
- [x] Verificar 74 reglas CSS de candidatura aislada y 10 reglas mezcladas; confirmar en un modelo la conservación de selectores activos.
- [x] Identificar `!important` decisivo en menú: **174px / 13px**, con variante móvil **168px**.
- [x] Confirmar Cloudflare Builds: SOLO `main`, paths `*`, despliegue automático; no publicar.
- [ ] Completar comprobación de consumidores Android y scripts JS externos, y CSS dinámico; evitar falsos positivos.
- [ ] Ejecutar compilación en un entorno aislado, pruebas de regresión y screenshots antes/después con la app original como referencia.
- [ ] Cuando se cumpla la puerta G0 del protocolo, aplicar este lote CSS en un cambio reversible y una sola línea validada, sin crear ramas de pruebas innecesarias.
- [ ] No fusionar ni publicar sin comprobación de sesión, caché/offline, álbumes, Papelera, menús y visor.

**Estado:** inventario y validación estática completados; el archivo `src/style.css` de producción NO ha sido editado, ni se ha ejecutado ningún deploy.


## 15. Depuración CSS One UI — Lote 01 aplicado exclusivamente en laboratorio

**Fecha:** 2026-11-01. **Rama:** `audit/plan-maestro-unico-20261029` (PR draft #40). **Commit CSS:** `8e6da9573ac08cf406a6451507e7e06100fb39e8`. **ANTES:** `src/style.css` SHA `ada060c4e8638bba54c1a54de31f4e7459d2c380`. **DESPUÉS EN LABORATORIO:** `3857f692b359b0737afac719d04461272691df71`. **main NO MODIFICADO**. No Cloudflare Build/Deploy, no PWA publicada, no APK ni caché alteradas.

### Cambios reales en laboratorio

- Eliminados **74 bloques CSS completos** con selectores exclusivamente de las familias heredadas sin referencias identificadas; en **10 reglas mixtas** se retiraron únicamente los selectores antiguos, conservando declaraciones para los selectores vivos.
- Grupos de origen: `.mediaCollection`, `.mediaActionMenu`, `.mediaDetailsButton`, `.mediaCard`, `.mediaGlyph`, `.galaxyRecent*` y las estructuras antiguas `.galaxyTrashGrid`, `.galaxyTrashItem`, `.galaxyTrashThumb`, `.galaxyTrashMeta`, `.galaxyTrashActions`, `.galaxyTrashEmpty` y otros nombres relacionados. NO se retiraron las clases vigentes `.trashCollection`, `.trashGalleryScreen`, `.galaxyTrashInfo`, `.galleryViewMenu`, `.mediaDetailsSheet`, `.viewer*`, `.mediaViewer*` ni las portadas dinámicas `albumCover-N`.
- Tamaño CSS UTF-8 en laboratorio: **206,833 → 197,589 caracteres**; diferencia **9,244 caracteres**. El comparador GitHub informa 85 líneas añadidas / 434 eliminadas (incluye reflujo de líneas de reglas mixtas); no interpretarlas como líneas físicas efectivas de rendimiento.

### Comprobación automatizada ejecutada sin navegador

- Parser CSS revisó antes/después: **74 bloques menos**, **10 listas de selectores mixtas ajustadas**, **1,805 asociaciones de reglas/selector activo** con el mismo contexto, cuerpo y orden de cascada; **0 cambios** en esas asociaciones.
- **0 selectores restantes** de las clases heredadas objeto del lote; mismo conteo de consultas `@media`.
- Se revisaron entrypoint React, componentes importados, hojas CSS separadas, HTML público, Service Worker, cinco puentes Android/WebView y su `MainActivity`, código de workers y scripts de pruebas leídos; no se encontraron referencias al conjunto seleccionado fuera de `src/style.css`.
- Esta equivalencia de CSS textual NO es prueba de screenshot, rendimiento, compilación Vite ni test automático en Android. NO marcar la limpieza como liberable todavía.
- Cloudflare confirmado: Worker de producción `havana-nice-cloud` tiene `auto_build_enabled=true`; solo `main` desencadena compilación/despliegue, con `path_includes=['*']`. **No fusionar el PR draft #40.**

### Criterios pendientes para liberar el cambio

- [x] Eliminar código CSS heredado solamente en rama aislada ya existente, sin crear rama adicional.
- [x] Mantener sin alteración las reglas asociadas a componentes activos según comparador estático.
- [x] Verificar diff en GitHub, y que `main` conserva el SHA CSS anterior.
- [ ] Ejecutar `npm run build`, tests relevantes y CSS lint/parsing de navegador sobre esta rama.
- [ ] Visual-diff en dispositivos (álbumes, carpetas anidadas, imágenes, vídeos, visor, selección, Papelera, menú, IA), con PWA/Android instalados como referencia.
- [ ] Revisar comportamiento en Android WebView y el total de código fuera del entrypoint antes de certificar ausencia absoluta de uso.
- [ ] Proteger despliegue/productivo, verificar rollback, y aprobar publicación por separado. **NO MERGE** antes de cumplir G0.

**Estado:** `APLICADO SOLO EN RAMA DE LABORATORIO / NO PUBLICADO / SIN VALIDACIÓN VISUAL FINAL`. Los resultados previos sobre css de `main` deben distinguirse de este prototipo aislado.


## 16. One UI CSS — Lote 02: eliminar declaraciones sustituidas en menú y visor

**Fecha:** 2026-11-01. **Rama aislada:** `audit/plan-maestro-unico-20261029`. **Producción no modificada**. Partimos del lote 01 (74 reglas enteras eliminadas/10 grupos mixtos depurados); aquí solo se retiran declaraciones anteriores que están permanentemente anuladas por un selector idéntico posterior con `!important` fuera de bloques `@media`.

### Cambios realizados (solo rama aislada)

| Grupo | Commit | Declaraciones normales anuladas y retiradas | Caracteres menos |
|---|---|---:|---:|
| Menús de galería: `.galleryViewMenu`, `.galleryViewMenu button`, `.galleryViewMenu button.active` | `490b05187131f7b9c07909476c59a9584f23518c` | 28 | 723 |
| Visor: `.mediaViewerScreen`, `.viewerTopBar`, `.viewerClose`, `.viewerPlay`, `.viewerTimeline` y controles secundarios; portada `.galleryAlbumsRoot .samsungAlbumTile .albumCover` | `88efdeb0a99a440a8df5f38d38c16a8f46fd3bbe` | 24 | 718 |
| **Subtotal Lote 02** | | **52** | **1,441** |

### Propiedades y cascada comprobadas

- Los valores de menú vigentes conservados: ancho **174px `!important`**, móvil `<=520px` **168px `!important`**, letra de botones **13px `!important`**.
- Se mantienen estados activos, soporte responsive, menús de la Papelera, clases funcionales y color de la barra.
- El visor conserva fondo negro `!important`, transición `hnViewerIn 185ms`, barras superpuestas, timeline y animaciones existentes, incluyendo `prefers-reduced-motion`. No se modificaron eventos ni estados React.
- **Validación estática:** 5,225 combinaciones `selector + propiedad` del contexto CSS base comparadas antes/después de cada lote; **0 cambios de la declaración efectiva considerando prioridad `!important`**. Las 52 declaraciones de consulta `@media` permanecen con los mismos bloques. El propio método no reproduce toda la especificidad DOM ni la composición real del navegador.
- En el lote 02 solo se tocaron declaraciones sin `!important` para las que existía una definición posterior **con `!important`, mismo selector, mismo nombre de propiedad y contexto global**, comprobación más conservadora que borrar duplicados genéricos.
- `src/style.css` ahora **196,148 caracteres** frente a **206,833** en `main`: **10,685 caracteres de limpieza total** combinando ambos lotes (lote 01 9,244; lote 02 1,441). `main` conserva SHA original `ada060c4e8638bba54c1a54de31f4e7459d2c380`.

### Estado y puerta pendiente

- [x] Depuración de menú antigua y prueba estática de propiedades base.
- [x] Depuración de visor y portadas antiguas con comprobación `!important`.
- [x] Mantener CSS en la **misma** rama aislada sin publicar.
- [ ] Ejecutar `npm run build` sobre el árbol completo de esta rama; no hay constancia de compilación realizada en esta auditoría.
- [ ] Probar visualmente en Samsung WebView, PWA, distintos tamaños y `prefers-reduced-motion` con capturas antes/después.
- [ ] Verificar que la eliminación de bloques no afecta rutas de Android ni clases añadidas dinámicamente en producción.
- [ ] Bloquear despliegues involuntarios y proteger `main` antes de considerar una fusión.

**No confundir equivalencia de declaraciones estática con garantía visual total. NO MERGE hasta completar las validaciones.**


## 17. One UI CSS — Lote 03: cuadrículas, lista y selección (sin cambio de diseño)

**2026-11-01 · Rama existente `audit/plan-maestro-unico-20261029` · sin fusión ni publicación.** Se depuraron los estilos de la cuadrícula, la vista de lista y los botones de selección **sin cambiar los tamaños finales ni añadir CSS nuevo**.

### Cambios reales del lote 03

| Grupo | Qué se retiró | Commit de referencia |
|---|---|---|
| Cuadrícula/lista/portadas/duración | **18 declaraciones**: 5 idénticas repetidas, 9 anuladas por posteriores `!important`, 4 sustituidas con idéntico selector/contexto/precedencia | `36461ca5b9ca2364e53b26514f551cbe1a1684b1` |
| Dos reglas de lista sin contenido y una etiqueta de duración vacía | **3 bloques vacíos** después de la primera pasada | `a99891bdedb8a6400d918dc0961e476eb87a0478` |
| Vista de lista, preview en álbum, selección múltiple | **8 declaraciones compartidas** retiradas solo tras confirmar que *cada selector* del grupo tiene definición posterior equivalente o con prioridad superior | `8c66568becca0abff6efc1b14605a0f23448e286` |
| Reglas compartidas de vista de lista que quedaron vacías | **2 bloques vacíos** | `8cded6beb1daec0f2303191f4a459c1094dae613` |

**Total lote 03:** **26 declaraciones obsoletas** y **5 bloques vacíos** eliminados, reducción neta **1,020 caracteres de CSS fuente**. Total acumulado en la misma rama desde `main`: **206,833 → 195,128 caracteres**, **11,705 caracteres menos (~5.66%)**. No equivale a un ahorro de descarga/ejecución medido.

### Verificaciones sintácticas y de cascada efectuadas

- Antes/después de la primera pasada: comparación de **5,718** claves `contexto + selector + propiedad` con prioridad `!important`: **cero diferencias en los valores finales**; también 0 en la segunda pasada de selectores compartidos.
- **52 `@media`** conservados; se mantuvieron los estilos vigentes de `.gallerySelectionHeader`, `.gallerySelectionActions`, `.gallerySelectionMark`, `.galleryBack`, `.viewerBottomBar` y `.galleryInsideAlbum`.
- En las reglas con varios selectores se retiraron propiedades solo cuando **todos los selectores** tenían un valor equivalente o de mayor prioridad más adelante. Se conservaron las propiedades que siguen siendo necesarias (`color: inherit`, etc.).
- Los cinco bloques retirados estaban **vacíos** tras retirar sus declaraciones superadas; eliminarlos no cambia ninguna declaración restante.
- NO se tocó `src/main.tsx`, el gestor táctil, funciones de drag/long-press, caché, la sesión, Google Drive ni el Worker.
- **No se ejecutó compilación ni screenshot diff real en Samsung.** Las comprobaciones hechas aquí son de texto/CSS y pueden no cubrir peculiaridades del navegador. Mantener este PR en borrador.

### Pendientes específicos de liberación

- [x] Limpieza del CSS de cuadrículas, lista y selección en laboratorio.
- [x] Comprobación estática de valores finales y preservación de consultas responsive.
- [x] Retirada de reglas vacías generadas por el propio refactor.
- [ ] Ejecutar compilación Vite, pruebas y CSS parser real sobre árbol de rama.
- [ ] Comparar capturas de galería, tamaño de cuadrícula, selección múltiple, arrastre, menús y visor en Samsung/PWA.
- [ ] Revisar `prefers-reduced-motion`, scroll y responsive con pruebas automáticas antes del merge.
- [ ] Cumplir G0 y aprobar publicación por separado; **nunca merge automático a `main`, pues Cloudflare tiene autodeploy a main**.

**Estado:** código depurado en rama aislada y validación estática favorable; **no liberado**.


## 18. One UI — Auditoría de gestos, `:active` y animaciones (conservar)

**2026-11-01** · Continúa la inspección de `src/style.css` en la rama de auditoría. **Resultado: no se aplican borrados de reglas táctiles ni animaciones en esta fase**: están conectadas a interacciones activas y hay riesgo real de perder gestos.

### Hallazgos cruzados (CSS de `main` versus rama aislada)

- Se construyó una firma declarativa de selectores activos con reglas `touch-action`, `animation`, `transition`, todos los estados `:active` y los bloques `prefers-reduced-motion`, **excluyendo exclusivamente las clases antiguas candidatas ya retiradas del lote 01**. El resultado fue **158 entradas en cada versión y 0 diferencias** (incluyendo valor, selector, prioridad textual y contexto).
- `touch-action`: **13 declaraciones** encontradas y conservadas, distribuidas entre `.contentCollection` (pan-y), `.mediaCarousel` (pan-x), `.viewerMediaSurface` (pan-x), portadas y botones de álbum/foto (`manipulation` o `pan-y` según especificidad), `.trashCollection` (pan-y), capas de menú (`manipulation`), `.photoSurface` (pan-x) y `.photoSurface.is-zoomed` (none !important). Es intencional que aparezcan valores distintos con distinta especificidad: no unificarlos.
- Se localizaron **7 definiciones `@keyframes`**: `hnViewerIn`, `hnOneUiMenuAppear`, `hnOneUiSearchAppear`, `hnOneUiSelectionAppear`, `hnOneUiAlbumHeading`, `hnOneUiSelectedCheck` y `hnOneUiSelectedOverlay`. Las siete tienen uso explícito en declaraciones CSS: **0 animaciones nominales huérfanas** en este conjunto.
- Se comprobaron **13 selectores con animación One UI activa** y los **13** tienen un selector equivalente dentro de un bloque `@media (prefers-reduced-motion: reduce)` con `animation: none !important`. Esto es una comprobación CSS estática, no una prueba física del dispositivo.
- El pseudoelemento `.mediaTile.selected .mediaPreview::after` **sí** tiene `content:""`, fondo y borde de selección en la parte activa de CSS; la animación `hnOneUiSelectedOverlay` no es basura.
- **18 selectores `:focus-visible`** en este inventario mantienen estilos accesibles. No borrar ni sustituirlos por reglas genéricas.
- `src/main.tsx` contiene clases/estados y handlers reales relacionados con selección, arrastre, drag ghost, visor y zoom; cambiar `touch-action` o `user-select` sin pruebas de uso real puede provocar gestos rotos.

### Resultado y criterios

- [x] Auditoría individual de gestos CSS y prioridad de reglas según superficie.
- [x] Comparación de 158 firmas de reglas táctiles/estados/motion: **0 diferencias** entre principal y rama aislada.
- [x] Confirmar que todas las 7 animaciones registradas tienen uso y cobertura de movimiento reducido para los 13 selectores animados.
- [x] Clasificar como **ACTIVOS / CONSERVAR** `touch-action`, los indicadores de selección, feedback `:active` y `:focus-visible`.
- [ ] Prueba interactiva real de gestos en móvil (deslizar, pulsación prolongada, selección, soltar/arrastrar, doble toque, zoom, retroceso), y prueba de accesibilidad de reducción de movimiento.
- [ ] Ejecutar compilación Vite y snapshot visual del refactor de los lotes 01–03 antes de considerar publicación.

**No se ha alterado `src/style.css` en esta fase 04:** el último SHA de laboratorio permanece `9d4dc273560194eb5fee8d3595ef8820fff8c6fc`. `main` continúa `ada060c4e8638bba54c1a54de31f4e7459d2c380`. La reducción acumulada sigue en **11,705 caracteres (5.66%)**, no cambia en esta revisión.


## 19. CI aislado One UI: compilación comprobada y deuda TypeScript previa

**Auditoría ejecutada el 2026-11-01 en la rama `audit/plan-maestro-unico-20261029`**, sin cambios en producción y con un flujo GitHub Actions temporal de solo lectura (`.github/workflows/audit-oneui-css-validation.yml`). Ver ejecución final: https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41283608928 (commit CI `651dc05a740a4fbf106f7ec96c0d354070b83ad8`). Solo dispara en esta rama; no hay comandos de deploy ni permisos de escritura. El trigger de Cloudflare sigue limitado a `main`.

### Resultado de las comprobaciones reales, no simuladas

| Comprobación | Resultado | Detalle |
|---|---|---|
| `npm install --no-audit --no-fund` | **PASS** | Dependencias instaladas en runner GitHub aislado, sin despliegue |
| `npx tsc --noEmit -p tsconfig.app.json` | **FAIL / BLOQUEADOR** | 11 errores del frontend preexistentes en archivos que no han cambiado con esta limpieza |
| `npx tsc --noEmit -p tsconfig.worker.json` | **PASS** | Types del Worker |
| Pruebas node (local-first, perfil, telemetría sintética) | **7/7 PASS** | Se preparó el archivo temporal de test vía `esbuild` según el workflow existente; no se realizó tráfico a datos de usuarios |
| `npm run build` | **PASS** | Compila Worker y client con Vite; `postbuild` validó la copia y hashes del runtime ONNX/WASM |
| Screenshot parity / pruebas en Android real | **PENDIENTE** | No se instaló APK ni se tocó la PWA real |

### 11 diagnósticos TypeScript que bloquean CI global

- `src/ai-similarity.worker.ts`: 7 errores (acceso a `items`/`fingerprints` de unión sin discriminar y parámetros `any` implícitos), líneas aproximadas 159, 161, 170, 214.
- `src/main.tsx`: 4 errores (duplicidad de `key` cerca de 3772; tipo React TouchList versus TouchList del DOM cerca de 4259 y 4265; `tile` posiblemente nulo cerca de 4865).
- `src/main.tsx` y `src/ai-similarity.worker.ts` son **idénticos** en `main` y en laboratorio: estos errores NO fueron introducidos por la refactorización del CSS. No corregir funcionalidad no relacionada a ciegas.
- La ejecución de CI figura **failure** porque TypeScript falla. No maquillar el resultado ni silenciar los errores: resolverlos en un lote separado protegido, con pruebas adecuadas y sin alterar los gestos.

### Calidad del build reproducible — riesgo existente

- En `package.json`, varias dependencias y herramientas usan la etiqueta `latest`; `main` no contiene archivo de lock en el inventario. Cada `npm install` puede resolver versiones distintas. En el runner de esta fecha se observó **Vite 8.3.5**.
- Para poder declarar un build 100% reproducible conviene resolver una versión probada y mantener lockfile, pero **no se ha cambiado `package.json` ni instalado nada en producción**.

### Tablero de cierre del lote CSS

- [x] Comprobación de parser/transformaciones Vite del CSS real en CI aislado.
- [x] Build de PWA y Worker del código aislado, sin deploy.
- [x] Typecheck Worker, sin despliegue.
- [x] Siete pruebas de regresión (incluida telemetría sintética) correctas.
- [ ] Corregir o aislar con pruebas la deuda de **11 errores de TypeScript del frontend** en lote separado; el workflow debe volver a verde sin relajar las comprobaciones.
- [ ] Verificar reproducibilidad de dependencias (`latest` sin lockfile).
- [ ] Comparación visual en navegador real y Samsung One UI (grid, menú, selección, papelera, visor, focus, reduced-motion, drag/long press).
- [ ] Verificar protecciones de `main`, control de Cloudflare Builds/rollback y autorizar producción por separado.
- [ ] Antes de un futuro merge, **retirar o transformar el workflow temporal** de auditoría para no dejar pruebas de rama obsoleta en el tronco único.

**Conclusión de etapa:** el CSS depurado ya compila y los 7 tests elegidos pasan, pero el PR permanece **Draft / NO MERGE** porque el check global es rojo y falta validar el resultado visual. Ninguna rama se ha borrado ni integrado a `main`.


## 20. QA visual incremental: capturas antes/después con datos ficticios

**Ejecución GitHub Actions:** https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41284377637 · **Artifact de capturas**: https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41284377637/artifacts/13074547249 .

**Resultado verificado con Chromium en runner Ubuntu 24.04:** el job `visual-parity` concluyó **success**. El script usó CSS real de `origin/main:src/style.css` y de la rama aislada, inyectados en las mismas maquetas DOM con imágenes SVG y nombres de prueba, sin autorización, Cloudflare ni medios de usuario. Capturas en 390×844 y 800×1000. Las 8 combinaciones de estado/tamaño reportaron `IDENTICAL` con **0 píxeles diferentes** cada una (umbral pixelmatch 0.08, movimiento reducido activado y animaciones estabilizadas):

| Tamaño | Álbumes | Interior | Selección | Menú |
|---|---|---|---|---|
| Teléfono 390×844 | 0 px | 0 px | 0 px | 0 px |
| Tableta 800×1000 | 0 px | 0 px | 0 px | 0 px |

El artifact ZIP incluye **26 archivos**: 8 capturas de `main`, 8 de laboratorio, 8 diferencias, `index.html` y `report.json`. El reporte de GitHub indica 248,227 bytes; retención **14 días**. La comparación inicial en `ubuntu-latest` falló porque el runner eligió Ubuntu 26.04 no soportado por Playwright 1.56.1; se ajustó **solo el job visual** a Ubuntu 24.04 y completó correctamente en la ejecución enlazada.

**Interpretación correcta:** se ha verificado igualdad visual para ocho maquetas sintéticas de la galería, **NO para la app completa ni para fotos privadas**. El estudio no simula eventos, scroll real, zoom, carga/decodificación, vídeo, login, Android WebView ni descarga/offline. La fidelidad del fixture a todos los nodos reales es limitada. Siguen pendientes test de interacción y revisión en teléfono antes de autorizar fusión.

- [x] Crear prueba visual repetible en rama aislada; sin red externa a datos personales ni despliegue.
- [x] Obtener ocho pares de capturas y diferencias en Chrome Chromium: 8/8 iguales, 0 px diferentes.
- [x] Guardar artifact y reporte en GitHub, y documentar cómo ver y revertir un lote.
- [ ] Comparar capturas reales de la PWA en Samsung y escenarios táctiles conectados a datos de prueba protegidos.
- [ ] Corregir bloqueo de 11 errores TypeScript previos, sin cambiar funciones hasta contar con tests.
- [ ] Finalizar gate G0 anti-autodeploy y aprobación de merge/publicación.

**Estado:** avance visual demostrable de laboratorio. **NO MERGE** por errores TypeScript globales y validación interactiva pendiente.


## 21. Cierre de 11 diagnósticos TypeScript preexistentes (rama aislada)

**2026-11-01 · Sin cambios en `main` / sin deploy.** Los errores que se encontraron en el primer ensayo real de TypeScript existían en `main`, pero se subsanaron **solo en la rama de auditoría** y se verificaron en GitHub Actions, para no conservar deuda técnica en la entrega de la limpieza CSS.

### Modificaciones exactas y limitadas

| Archivo | Cambio | Naturaleza |
|---|---|---|
| `src/ai-similarity.worker.ts` | Se declaró `event.data as WorkerRequest` en la rama de procesamiento de catálogo, conservando el early return para el mensaje `fingerprint` | Aserción de tipo; no emite cambio JavaScript |
| `src/main.tsx` | Se quitó `key: galleryGridKey` redundante de la construcción de métricas, porque `...metrics!` ya incluye la misma clave | Elimina sobrescritura duplicada sin cambiar el valor almacenado |
| `src/main.tsx` | `touchDistance` ahora recibe `ReactTouchEvent<HTMLDivElement>['touches']` en vez de `TouchList` DOM | Solo tipo; misma distancia y eventos |
| `src/main.tsx` | Se añadió `!tile` al guard ya existente antes de leer `tile.querySelector` | Guard para nulidad; se mantiene el comportamiento de salida cuando no hay `targetKey` |

Commits aislados: `8b2dc4cc216a99bdabacdc15216429ac847ea4be` y `f851b5ff3101d5ccc675cc8c28f0d0bb0af7a35c`. Workflow actualizado para ejecutarse también cuando se modifican esos dos archivos. **No se tocó almacenamiento, login, nube real, APK, vídeo, CSS ni Worker desplegado.**

### Resultado probado en GitHub Actions

- [x] `npx tsc --noEmit -p tsconfig.app.json`: **PASS**. Los 11 diagnósticos anteriores dejaron de aparecer; no se desactivaron comprobaciones TS.
- [x] `npx tsc --noEmit -p tsconfig.worker.json`: **PASS**.
- [x] **7/7** pruebas de regresión seleccionadas: **PASS**.
- [x] `npm run build`: **PASS** (Worker, PWA, postbuild ONNX), sin deployment.
- [ ] Comparación visual en Chromium después del cambio de tipos y comprobaciones interactivas en Samsung: todavía necesarias.
- [ ] Bloqueo de publicación G0 de Cloudflare, rollback, revisión y autorización explícita: no satisfecho.

**El punto 19 documenta el estado original del primer CI con errores; este punto 21 registra su resolución posterior en laboratorio.** Un CI estático verde no justifica por sí solo mezclar en `main`; el PR queda Draft y no se ha cambiado la PWA instalada.


## 22. CI completo verde y repetición de 8 capturas tras cierre TypeScript

**GitHub Actions de la rama aislada: 2026-11-01**, [ejecución 41285227958](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41285227958). **RESULTADO GENERAL: `success`**. Ninguna acción de despliegue, permiso `contents:read`, producción `main` intocada.

| Puerta | Resultado |
|---|---|
| Instalación de dependencias en el runner | PASS |
| TypeScript de la aplicación (`tsconfig.app.json`) | PASS — 0 diagnósticos en la verificación |
| TypeScript Worker (`tsconfig.worker.json`) | PASS |
| Pruebas de regresión seleccionadas | 7 PASS / 0 FAIL |
| Build Vite PWA + Worker y postbuild de ONNX | PASS |
| Job Playwright/Chromium con maquetas ficticias | PASS |
| Comparaciones visuales 390×844 y 800×1000: álbumes, interior, selección, menú | 8/8 IDENTICAL, 0 píxeles distintos en cada captura |

Las capturas antes/después, diferencias, `index.html` y JSON están en el [artifact 13075190996](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41285227958/artifacts/13075190996) (14 días de retención). No incluyen fotos, cuentas ni información del usuario.

**Lo que NO implica esta prueba:** todavía no hay aceptación visual en Android WebView sobre datos de prueba gestionados sin producción, ni pruebas end-to-end de long-press, desplazamiento, arrastre, pinch, navegación del visor y caché. Tampoco está bloqueado/controlado el autodeploy a `main` ni se ha autorizado una publicación.

- [x] Cerrar deuda de los 11 errores TypeScript iniciales solo en laboratorio sin relajar el compilador.
- [x] Obtener CI integral en verde con pruebas seleccionadas y build sin deploy.
- [x] Repetir las ocho capturas visuales tras la corrección de tipos: 8/8 iguales.
- [ ] Preparar ensayo funcional real de gestos en entorno de pruebas sin credenciales/datos de producción.
- [ ] Revisar efectos del Service Worker/caché en eventual transición PWA y plan de rollback verificado.
- [ ] Proteger y controlar disparadores de despliegue Cloudflare antes de cualquier merge a main.
- [ ] Pedir aprobación separada de publicación únicamente después de esas verificaciones.

**Estado final de este hito:** valida correcciones y equivalencia estática/sintética. PR #40 sigue en borrador **NO MERGE**. `main` conserva el CSS original `ada060c4e8638bba54c1a54de31f4e7459d2c380`; laboratorio `9d4dc273560194eb5fee8d3595ef8820fff8c6fc` (**11,705 caracteres menos, 5.66%**).


## 23. Prueba funcional del React real con API de simulación local

**2026-11-01 · GitHub Actions 41316969700**: https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41316969700 . **Ejecución global `success`**, tanto job `isolated-validation` como `visual-parity`, incorporando una prueba con el **bundle PWA React real** compilado por Vite y servido solamente por `127.0.0.1` dentro del runner.

### Alcance y aislamiento de datos

- Test en `00-PLAN-MAESTRO-HAVANA-CLOUD/qa/oneui-app-interactions.mjs`; PWA real de laboratorio + `GET /api/auth/status` y `GET /api/bootstrap` respondidos exclusivamente por servidor ficticio local; doce fotografías SVG falsas en un álbum ficticio.
- `serviceWorkers:'block'` en el contexto de prueba para no interferir con el Service Worker/caché real; todas las peticiones externas a localhost se bloquean. Las mutaciones a `/api/*` reciben 405; el test confirmó **cero operaciones API de escritura solicitadas**.
- No se usa identidad, contraseña, sesión, fotos, base D1/DO, Drive, Cloudflare ni URL de producción. Este es **un test real de handlers React en un navegador emulado**, no una prueba manual en dispositivo Android real.

### Resultado funcional verificable

| Prueba | Estado |
|---|---|
| Renderizar React autenticado contra stub local | PASS |
| Abrir carpeta real de la interfaz | PASS |
| Mostrar 12 mosaicos de fotos ficticias | PASS |
| Cambiar de cuadrícula a lista | PASS |
| Regresar de lista a cuadrícula | PASS |
| Buscar/filtrar fotografía en tiempo real | PASS |
| Cerrar búsqueda y restaurar elementos | PASS |
| Abrir visor React de fotografías | PASS |
| Cerrar visor y volver al álbum | PASS |
| Pulsación prolongada (eventos `onPointerDown` de React) para seleccionar foto | PASS |
| Agregar otra foto a selección múltiple | PASS |
| Cancelar selección y retirar indicadores | PASS |
| Eventos táctiles de pinza sintéticos disparan cambio de densidad (`view-large` a `view-medium`) | PASS |
| Sin escrituras a endpoints API | PASS |
| Cero excepciones JavaScript no gestionadas en la página | PASS |

**Resultado: 15 de 15 PASS; cero fallos.** Prueba de paridad CSS mantiene **8/8 escenarios sintéticos idénticos, cero píxeles diferentes**. La compilación del Worker y la PWA, TypeScript de ambos y 7/7 pruebas de regresión también pasan en el mismo run.

**Capturas y evidencia:** https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41316969700/artifacts/13087622217 (31 archivos: capturas comparadas, diffs, `index.html`, `report.json`, screenshots de React real y `real-react-interactions.json`, archivo 330,564 bytes, retención 14 días). Se agregaron imágenes de la pantalla real React de álbumes, interior, visor y selección, siempre con fotos simuladas.

El primer intento del script falló por localizador ambiguo de Playwright (Foto QA 1 coincidía también con 10/11/12), **no por un fallo de la aplicación**. Se cambió a coincidencia exacta; la segunda ejecución pasó integralmente.

### Limitaciones y pendientes antes de un eventual merge

- [x] Ejecutar **handlers React reales** en navegador contra backend sintético sin acceso a producción.
- [x] Obtener 15/15 aserciones funcionales, 7/7 regresiones, build y tipos verdes y 8/8 paridad visual ficticia.
- [x] Verificar `main` aún en commit `9e22460751a4de7e3b85aca8096752e1372eb14d` y CSS original SHA `ada060c4e8638bba54c1a54de31f4e7459d2c380`. Aislado CSS SHA `9d4dc273560194eb5fee8d3595ef8820fff8c6fc` (−11,705 caracteres).
- [ ] Probar físicamente Android/Samsung One UI y WebView: gestos multitoque, drag-to-group/reordenar, visores de vídeo, caché y offline. La pinza probada aquí es un evento `TouchEvent` simulado, no hardware multitáctil.
- [ ] Confirmar reversión y control efectivo de Cloudflare autodeploy antes de `main`, sin reinstalar APK ni limpiar datos locales.
- [ ] Retirar/separar infraestructura temporal de QA del PR antes de una eventual integración de tronco único, según revisión, sin perder evidencia.
- [ ] Solo con esas garantías y permiso específico realizar publicación; **PR #40 continúa DRAFT / NO MERGE**.


## 24. QA Service Worker: 9/9 comprobaciones con datos ficticios y CI global verde

**2026-11-02 | [GitHub Actions 41483552573](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41483552573): `success`**, con ambos jobs `isolated-validation` y `visual-parity` aprobados. No se ejecutó despliegue ni se tocó la caché de ningún dispositivo real.

Se agregó `00-PLAN-MAESTRO-HAVANA-CLOUD/qa/sw-cache-isolation.test.mjs`: test que **carga el `public/sw.js` real** en `vm` de Node, sustituyendo `caches` y `fetch` por implementaciones sintéticas que no hacen ninguna petición real, y dispara sus eventos `install`, `activate` y `fetch`. Resultados concretos:

| Prueba del Service Worker | Resultado |
|---|---|
| Instalación de shell con HTML y assets de hash ficticios | PASS |
| Activación elimina solo shell viejo y conserva fotos privadas | PASS |
| Miniatura offline usa su copia privada previamente autorizada | PASS |
| Petición de Smart Offline Sync ignora copia antigua y consulta red simulada | PASS |
| Una respuesta 401 nunca se suplanta con caché privada | PASS |
| API auth/bootstrap, originales, streams y mutaciones pasan sin interceptación de caché | PASS |
| Assets estáticos cache-first usan la caché del shell | PASS |
| Navegación online actualiza shell sin tocar fotos | PASS |
| Bytes de miniatura offline inalterados al completar ciclo | PASS |

**9/9 PASS**. La primera ejecución mostró un fallo de equivalencia entre URLs relativas y absolutas en el **mock de Cache API**; se corrigió normalización de URLs únicamente en el test, sin modificar `public/sw.js`. Después todas las comprobaciones pasaron. No es prueba física de caché Android, actualización real de PWA ni persistencia del almacenamiento en el dispositivo.

En la misma ejecución volvieron a pasar TypeScript app y Worker, las siete pruebas de regresión, compilación PWA/Worker, ocho pares de paridad visual sintética y 15 comprobaciones funcionales de React en localhost (sin red externa ni datos privados). [Capturas antes/después y QA React](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41483552573/artifacts/13160787302).

### Bloqueadores que siguen abiertos

- [x] QA aislado de actualización lógica Service Worker: 9/9 pruebas con cachés ficticias.
- [x] CI integral vuelve a `success` tras añadir el test nuevo.
- [ ] Prueba de recepción de actualización, datos/offline y gestos **en Samsung real** sin perder sesión.
- [ ] Controlar `main` sin protección (`protected:false`) y Cloudflare auto-build `true` para evitar despliegue involuntario en cada merge.
- [ ] Ensayar reversión del Worker y de la PWA con sus assets/cachés en ambiente protegido. Solo se ha identificado la versión previa, NO se ha hecho un rollback real.
- [ ] Preparar parche de release mínimo sin workflow temporal ni archivos QA y autorizar publicación bajo ventana controlada.

**PRODUCCIÓN INTACTA; PR #40 SIGUE DRAFT / NO MERGE.**


## 25. Ensayo de actualización y reversión PWA + paquete de release mínimo

**2026-11-02 | [GitHub Actions 41485797889](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41485797889) (2 jobs `success`)**. La prueba ejecuta la PWA React compilada con el Service Worker real en Chromium, servidor `127.0.0.1`, API ficticia y `CacheStorage` de prueba. Ninguna petición, sesión, foto ni medio de producción se utilizaron.

### Actualizar y regresar con caché privada simulada

El test `00-PLAN-MAESTRO-HAVANA-CLOUD/qa/sw-update-rollout.mjs` da **7/7 PASS**:

| Escenario | Resultado |
|---|---|
| Abrir shell anterior y controlar PWA con su Service Worker real | PASS |
| Guardar miniatura privada SVG de prueba antes de cambiar la versión | PASS |
| Recargar online con el CSS optimizado y renovar el HTML de respaldo | PASS |
| Abrir offline con nuevo HTML y la misma miniatura privada | PASS |
| Recuperar online HTML y CSS anterior, conservando la miniatura | PASS |
| Abrir offline tras el regreso, sin pérdida de miniatura | PASS |
| Cero solicitudes de escritura API durante el ensayo | PASS |

**Interpretación:** esta prueba demuestra que en **el navegador simulado, con CSS anterior obtenido del GitHub `main` y nuevo CSS del build**, el shell se recupera y los bytes de una miniatura ficticia permanecen. **No demuestra rollback de una versión Cloudflare de producción, no prueba multimedia real, tampoco persistencia Android física o WebView nativo**.

### Paquete de publicación acotado

El script fail-closed `00-PLAN-MAESTRO-HAVANA-CLOUD/qa/release-candidate-preflight.mjs` comprobó que `origin/main` aún apuntaba al SHA oficial `9e22460751a4de7e3b85aca8096752e1372eb14d` y generó dentro del artifact:

- `release-only.patch` **22,833 bytes**, conteniendo exclusivamente `src/style.css`, `src/main.tsx` y `src/ai-similarity.worker.ts`. **No aplicado, no integrado**.
- `release-candidate-manifest.json` con SHA256 de cada archivo, versiones de comparación, reducción CSS **11,705 caracteres**, estado `changeApproval:false`, `cloudflareAutoBuildProtectionComplete:false`, `androidPhysicalAcceptance:false`, `cloudflareRollbackActuallyTested:false`.
- Excluyó **13 archivos** del laboratorio (documentación, QA, workflow temporal). Verificación de que `wrangler.jsonc`, `public/sw.js`, `worker/index.ts`, `package.json` siguen idénticos a `main`.
- Capturas antes/después, reportes de los tests React y pruebas SW que también permanecen en el artifact: https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41485797889/artifacts/13161267670 .

### Control de publicación pendiente por limitación del plan de GitHub

GitHub respondió **403** a la lectura de reglas avanzadas del repositorio privado: `Upgrade to GitHub Pro or make this repository public to enable this feature`. No corresponde pagar ni volver público el repositorio solo para habilitarlas. GitHub `main` sigue sin `protected` y Cloudflare conserva `auto_build_enabled:true` para la rama `main` y rutas `*`.

**Opción de cero costo antes de publicar:** controlar temporalmente el disparador de Cloudflare de manera explícita (guardar toda la configuración y comprobar que se puede restaurar), validar cambios mínimos y publicar bajo ventana aprobada. **Ese disparador NO se ha modificado**; todavía no puede marcarse la publicación como protegida. Un mero workflow de auditoría en la rama aislada no impide que Cloudflare publique commits a `main`.

- [x] Probar forward-update y rollback de **shell sintético local** 7/7 sin borrar fotos ficticias.
- [x] Preparar patch mínimo y manifest trazable, sin archivos de laboratorio.
- [x] Repetir build, 7/7 regresiones, 9/9 pruebas de SW, 15/15 React y 8/8 paridad visual: `success`.
- [ ] Comprobar y controlar autodeploy de Cloudflare en ventana de publicación (proyecto productivo no modificado por esta auditoría).
- [ ] Verificar Android físico sin desinstalar APK ni borrar caches, especialmente multimedia/Media3 y persistencia offline.
- [ ] Ensayar recuperación de una versión Worker en entorno aislado si es posible y no se altera DO ni datos reales.
- [ ] Autorizar publicación y limpieza final de ramas tras comprobar versión activa y gate.

**Estado: CANDIDATO PREPARADO, NO PUBLICADO / PR #40 DRAFT.**
