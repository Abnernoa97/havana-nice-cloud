# HAVANA CLOUD — ARCHIVO HISTÓRICO DE AVANCES (20 de octubre de 2026)

> **No es un tablero vigente.** Copia íntegra del documento anterior a la normalización. Contiene estados de momentos distintos que no deben utilizarse como conclusión actual. El **único tablero válido** está en [android-native-gallery-integration-workboard.md](./android-native-gallery-integration-workboard.md). No modificar este archivo para actualizar porcentajes/estados.

---

# HAVANA CLOUD · MOTOR ANDROID NATIVO — TABLERO DE INTEGRACIÓN

Última revisión de implementación: 20 octubre 2026.

Base: `main` en `cb3b651b644125f92738a805983b382f6877795d`.
Rama aislada: `feature/android-native-gallery-engine-01-20261020`; PR **#39**
**DRAFT**, sin fusionar ni instalar. HAVANA CLOUD **1.1.13** instalada
continúa fuera del alcance.

## Contrato innegociable
La interfaz React/CSS existente es el contrato **visual**: álbumes, mosaicos,
tipografía, barra inferior, viewer chrome, transiciones, detalles y controles.
Las operaciones multimedia se desplazan a Kotlin/Android cuando demuestran
mejora real. Sin recreación Compose de álbumes, sin reemplazar producción.
Drive conserva originales; Cloudflare es gateway. Caché privada únicamente,
nunca MediaStore, Fotos del dispositivo o galería pública. No copiar fotos a
local sin política explícita.

## Estados (NO confundir con FPS ni con disponibilidad)
- ✅ COMPILADO/TEST: implementación en rama, pruebas CI pasadas;
  **puede faltar conexión funcional y medición física**.
- 🟡 PARCIAL: creada pero no integrada/validada de extremo a extremo.
- ⬜ PENDIENTE: no implementada; nunca anunciar completada.

| ID | Línea | Estado verificado | Criterio de aceptación |
|---|---|---|---|
| SEG-01 | Aislar piloto `com.havananice.cloud.nativepilot` | ✅ | Debug/release oficiales con función apagada; `main` intacta |
| IMG-01 | Miniatura Kotlin streaming + caché 48 MiB | ✅ | Construye, pruebas, paquete independiente; campo mostró mejora de miniaturas |
| IMG-02 | Preview Kotlin streaming + caché 64 MiB | ✅ | Compila y pruebas de rutas; medición en teléfono pendiente |
| IMG-03 | Acceso sólo sesión autenticada/versionado | 🟡 | Exigir prueba de HTTP 200 reciente (20 s) antes de reutilizar caché de imágenes; 401/403 invalida. Falta revocación inmediata y prueba entre cuentas |
| IMG-04 | Vista previa solamente; nunca `/content` | ✅ | Unit tests rechazan originales/videos y otros orígenes |
| IMG-05 | Motor Kotlin de selección de foto activa + vecinas | 🟡 | Política y tests; falta integrarlo con visor real sin precarga masiva |
| IMG-06 | Decode eficiente + presupuesto de RAM nativo | 🟡 | BitmapFactory off-main + LruCache 48 MiB + cola 2 hilos/3 tareas; conectado al overlay piloto, falta prueba física |
| IMG-07 | Visor táctil Android realmente nativo | 🟡 | Android Canvas con pinch, pan, doble toque y swipe conectado vía adaptador piloto; pendiente de probar gestos, superposición y coincidencia visual en dispositivos |
| IMG-08 | Información / descargas / borrar / volver | 🟡 | Corregida entrega de toques del overlay a WebView (no basta devolver false); pruebas matemáticas JVM. Verificar botones reales, modales y Android atrás físicamente |
| IMG-09 | Previsualizar siguiente sólo si conviene | ⬜ | Sólo vecinos y prioridad actual, presupuesto de red 0 por defecto |
| VID-01 | Media3 ExoPlayer existente | ✅ EXISTENTE | Conservado, con incidencias reales de inicio y HEVC/HDR |
| VID-02 | Clasificar errores HTTP/codec/red de forma nativa | 🟡 | Integrado ya en Media3 piloto para 408/5xx y separa los errores; falta verificar datos diagnósticos reales |
| VID-03 | Reintento limitado / recuperación controlada | 🟡 | Media3 piloto reintenta una vez HTTP 408/5xx; falta ensayo con video real, 401/403, Range y compatibilidad |
| VID-04 | Compatibilidad HEVC/HDR y fallback | ⬜ | Probar real vivo/Samsung; original en Drive intacto |
| VID-05 | Inicio rápido/video siguiente y buffer | 🟡 | Métrica anónima de primer fotograma; posters piloto con una solicitud activa, cancelación, descodificación acotada y prohibición de redirecciones; falta medir en teléfono |
| VID-06 | Caché Media3 segregada por sesión | 🟡 | Pilot-only: directorio hash SHA-256 de cookie y máximo 96 MiB por sesión, anónimos sin caché; falta revocación en servidor, límites globales y validación multicuentas |
| NET-01 | Separación rutas thumbnails/previews/content | ✅ | Policy test valida sólo GET same-origin imagen |
| NET-02 | Métricas sin PII en RAM | 🟡 | Contadores de cache, primer byte; falta usar en pruebas reales |
| NET-03 | Cloudflare→Drive upstream y Range | ⬜ | Medir TTFB/status, caché edge, solicitudes, coste real |
| QA-01 | Kotlin JVM tests y compilación PR aislada | ✅ | `compileNativePilotKotlin` + `testNativePilotUnitTest`, no APK |
| QA-02 | Pruebas de seguridad multi-cuenta | ⬜ | Cierre sesión, reinicio, permisos, datos antiguos no visibles |
| QA-03 | Pruebas reales Samsung/Vivo | ⬜ | tiempos de fotos, previews, swipe, video, memoria, consumo de red |
| QA-04 | Comparación visual pixel-a-pixel | ⬜ | Capturas exactas de interfaz original aprobada |
| REL-01 | Una sola APK experimental integrada | ⬜ | Requiere todos los bloqueos críticos resueltos y autorización |
| REL-02 | Publicación/migración a paquete oficial | ⬜ | Prohibido hasta aprobación separada y rollback probado |

## Criterios de salida antes de nueva APK

1. Compilación Kotlin, pruebas reproducibles y ausencia de regresiones de
   autorización/cuentas: todo en verde.
2. Ningún código web visual ni backend original modificado sin revisión.
3. El visor nativo mantiene controles, navegación, zoom y transiciones de la
   referencia, comparados en un teléfono.
4. Video/HEVC reproduce cuando compatible y diagnostica el resto sin bucles.
5. Medir tiempos reales fríos y calientes, FPS, jank, memoria y errores; no
   prometer mejora hasta medir. Controlar tráfico Cloudflare.
6. APK piloto firmada y verificable, siempre separada del paquete original.
7. Entrega sólo cuando el conjunto esté aprobado. **No generar distribuciones
   en cada commit**. GitHub Actions cancela CI obsoleto.

## Evidencia de integración posterior (20 octubre, etapa siguiente)

- `NativeVideoActivity` incorpora recuperación HTTP 408/5xx limitada a **un**
  intento, sólo en `nativePilot`; la aplicación oficial mantiene el
  comportamiento anterior.
- `NativeGalleryImageStore` comparte las MISMAS dos carpetas de caché
  privadas con WebView y la futura capa de decodificación Android;
  no introduce copias del mismo preview.
- `NativeGalleryImageIdentity` genera claves iguales para ambos motores,
  separadas por cookie de sesión, tier, URL exacta y versión; pruebas JVM.
- `NativePhotoBitmapEngine` descodifica copias autorizadas con BitmapFactory,
  fuera del hilo UI, RAM LruCache limitada a 48 MiB, dos trabajadores y cola
  limitada; ningún fetch extra y cancelación al cerrar.
- El visor Android **ya está conectado en código al piloto** mediante un
  adaptador JavaScript empaquetado solo en la APK experimental, sin modificar
  React ni Cloudflare. **Aún no se ha probado físicamente ni demostrado mejor
  rendimiento**. La capa de visualización usa los mismos botones existentes;
  no se permiten cambios visuales sin aprobación.

## Foco técnico inmediato
1. Verificar en dispositivo el overlay Android, compararlo visualmente y
   corregir si oculta botones, desalineación, recortes o saltos de foto; no
   distribuir ni fusionar sin pasar este control.
2. Verificar en teléfono reintentos Media3, Range HTTP, fallos HEVC/HDR,
   tiempo hasta primer fotograma y autorización entre sesiones.
3. Medir y usar métricas RAM-only sin URLs, cuentas ni fotos.
4. Sólo entonces solicitar prueba integrada en dispositivo.

La compilación aislada demuestra **validez técnica**, no FPS reales o que el
visor y Media3 ya se hayan migrado. No eliminar backups ni datos existentes.

## Auditoría posterior a las capturas de error (22:35, 20 oct)

- El error de la ejecución **#48**, sobre `assert 'displayPreviewCache' in
  engine`, fue real pero era una prueba desactualizada de una revisión anterior.
  El motor ya obtiene esa caché mediante `NativeGalleryImageStore`.
- Ejecuciones posteriores **39507717481** y **39508521522**: SUCCESS;
  esta afirmación no cubre los cambios añadidos posteriormente.
- El adaptador exclusivo de Android piloto ahora usa un **nonce aleatorio
  por Activity** para proteger la interfaz `@JavascriptInterface` que
  Android expone a los marcos WebView. Una solicitud externa sin nonce
  no puede activar ni esconder la foto nativa.
- Se eliminaron las alturas fijas de 68/92dp: el overlay calcula las franjas
  de controles a partir de sus rectángulos reales en WebView y se desactiva
  si la geometría no es válida. La coincidencia visual sigue pendiente.
- Al minimizar el piloto, el overlay deja de mostrar el Bitmap privado.
- El adaptador ahora limita la observación de cambios de clase/src a la
  pantalla de visor abierta, y oculta imágenes antiguas al desplazar el carrusel.
- Toda la implementación sigue dentro del PR #39 en borrador; no se ha
  modificado `main`, publicado nueva APK, afectado fotos o Cloudflare.

## Nueva implementación parcial Media3 (20 oct 2026, siguiente bloque)

- `NativeVideoCachePolicy`: los segmentos del reproductor de **nativePilot**
  (y solo nativePilot) pasan a un directorio privado derivado del hash de la
  cookie de la sesión; no aparece el secreto, nombre, URL o cuenta en el
  directorio. Cuota LRU de 96 MiB **por sesión**. Sin cookie: sin caché de
  video persistente; se usa red en modo lectura. El caché existente
  `hn_video_cache` de la app oficial **NO** se abre, borra ni modifica.
- Limitación documentada: el máximo de 96 MiB es **por sesión**, no el
  máximo global de todas las sesiones históricas del piloto. Antes de
  distribuir es necesario validar limpieza/evicción segura y revocación
  server-side incluso si una cookie permanece igual.
- `NativeVideoStartupTiming`: registra en RAM la duración desde preparación
  hasta primer fotograma y la incorpora a VideoDiagnostics como
  `pilot_startup_ms`, sin identidad personal. El tiempo NO mide FPS.
- Pruebas JVM para aislamiento entre cuentas, ausencia de texto secreto
  en rutas y métricas válidas, además de la guardia estática del CI.
- Pendiente: pruebas físicas, estado de Media3 al pausar/reanudar y
  alternativas para videos 10 bits HEVC/HDR que el hardware no soporta.

## Control nuevo de portadas de video (Media3, piloto)

La auditoría detectó que el reproductor anterior creaba un hilo independiente
en cada `loadPoster`. Al deslizar rápidamente, las solicitudes podían
acumularse aunque el video hubiera cambiado. En el piloto, `loadPilotPoster`
ahora utiliza un ejecutor de un trabajador y una tarea en espera; cancela la
anterior, desconecta la solicitud al cerrar el reproductor y no permite
redirecciones. Las portadas con cookie deben venir exclusivamente de endpoints
HTTPS de imagen **de nuestra misma nube**, comprobados con
`NativeVideoPosterPolicy`. Las respuestas se limitan a 3 MiB comprimidos y
se descodifican para miniatura de hasta 720 px y 800 mil píxeles.

La ruta anterior de la aplicación oficial **no se ha alterado**. Solo está
implementado en la rama del paquete `nativePilot`; falta comprobarlo en el
teléfono y medir su efecto real. La caché de segmentos mantiene cuota por
sesión, pendiente de control agregado global y revocación.

## Bloque de seguridad y controles originales — siguiente iteración

- Se confirmó un riesgo de interacción: en Android, devolver `false`
  desde la vista que recubre el WebView **no garantiza** que la pulsación
  llegue al botón visible debajo. `NativePhotoOverlayController` ahora
  reenvía todos los eventos de un gesto iniciado dentro del encabezado o
  barra inferior al WebView original, con política
  `NativePhotoChromeTouchPolicy` y pruebas de límites.
- Se comprobó que una cookie hash y bytes privados presentes en disco no
  demuestran que el servidor siga aceptando la sesión. El piloto exige
  `NativeGallerySessionFreshness` (prueba de imagen HTTP 200 en los últimos
  20 segundos, por fingerprint de cookie), tanto para los bytes del gateway
  WebView como para los del decodificador Android. Un 401/403 revoca la
  prueba. Sin prueba reciente, **no se entrega el archivo desde esta caché**
  y se usa la petición normal. No toca la galería pública ni Smart Offline Sync.
- **Límite de seguridad importante:** una sesión revocada en servidor entre
  las comprobaciones puede conservar acceso hasta 20 segundos a una copia
  previamente autorizada. No confundir una ventana acotada con revocación
  inmediata. Antes de distribuir se necesita una verificación o invalidación
  explícita al cerrar sesión/cambiar cuenta, además de ensayos reales.
- **Límite de rendimiento:** un vencimiento de la prueba fuerza al menos una
  carga nueva del servidor antes de reutilizar la caché; medir latencia,
  volumen Cloudflare y comportamiento sin internet antes de decidir política
  definitiva. No presentar esta protección como mejora de FPS.
- El diseño React/CSS de producción y sus acciones siguen sin modificación.
  La validación de código tampoco reemplaza ensayos de clics, deslizamiento,
  modales y scroll con dispositivos físicos.

## Cierre de sesión explícito Android piloto (siguiente bloque)

- La web original conserva el mismo botón `.galaxySettingsRow.logout`
  y su petición `POST /api/auth/logout`. El adaptador JavaScript que **solo
  existe dentro de nativePilot** escucha el clic, sin interceptar ni reescribir
  `fetch`. Envía `beginLogout(nonce)` a Kotlin y oculta el overlay.
- `NativePhotoOverlayController.revokeSessionOnExplicitLogout()` esconde
  la superficie nativa, borra los Bitmap en RAM e invalida la prueba
  `NativeGallerySessionFreshness` antes de eliminar únicamente archivos
  `.thumb` y temporales de las dos carpetas propias del piloto (48/64 MiB).
  Tras ello, descargas pendientes de la sesión anterior dejan de poder
  escribir si no se activa otra sesión. **No se vacía la caché oficial,
  almacenamiento de sincronización offline, Google Drive, originales, ni
  almacenamiento de la galería del dispositivo**.
- Al mandar la aplicación piloto al fondo, se ocultan los píxeles privados,
  se vacía su caché de bitmaps RAM y caduca la autorización del gateway,
  **sin eliminar** bytes privados del disco.
- Pruebas Kotlin simulan cierre de sesión, escritura en vuelo, nueva
  sesión y archivos de sincronización adyacentes que deben seguir intactos.
- Advertencia crítica: Cloudflare usa actualmente cookies firmadas sin lista
  central de tokens revocados. Cerrar sesión borra la cookie en el navegador,
  pero no revoca de manera central los tokens que alguien pudiera conservar.
  Antes de producción es necesario diseñar e implementar una revocación real
  de sesiones (del lado servidor) y ensayos de cambio de usuario/dispositivo.
- También requiere prueba física del cierre de sesión bajo mala conexión y
  bloqueo de peticiones anteriores durante el intervalo entre clic y respuesta.
  **No considerar todavía resuelto el hito de seguridad extremo a extremo**.

- Endurecimiento posterior: `NativePhotoLogoutGuard` bloquea el fingerprint
  de la cookie usada cuando comenzó el logout. Incluso si una descarga anterior
  llega tarde, `NativeGalleryWebViewClient` rechaza la caché, la validación
  de una nueva respuesta y los writes tardíos de esa sesión; BitmapFactory
  tampoco puede volver a pintar sus bytes. Una cookie nueva puede utilizar
  el piloto de nuevo después de confirmar autorización de upstream.
  Se añadió prueba JVM del bloqueo de la sesión antigua.
- **Pendiente todavía:** bloqueo de sesiones revocadas desde servidor sin cambio
  de cookie (Cloudflare no tiene un registro central de revocación), prueba en
  teléfono y continuidad visual/fluidez. Este cambio nunca modifica backend.

## Optimización de revalidación de imágenes (20 oct — siguiente etapa)

- `NativeGalleryAuthVerifier` utiliza el endpoint público de la **propia
  aplicación** `GET /api/auth/status`, que ya existía en Cloudflare. Sólo
  se invoca en Android piloto cuando hay una miniatura/preview previamente
  guardada y se venció la prueba de sesión reciente (20 segundos).
- La respuesta debe ser HTTP 200, `application/json`, cuerpo pequeño y
  `authenticated: true` explícito. **HTTP 200 por sí solo no autoriza**.
  No sigue redirecciones, no escribe cookies ni despliega Workers.
- El verificador serializa comprobaciones, limita llamadas a 3 segundos y
  comprueba que la cookie actual sigue perteneciendo a la misma sesión.
  Si el servidor falla o deniega acceso, **no muestra bytes privados** y
  se mantiene la solicitud normal del visor.
- Meta: evitar la descarga completa y repetida de fotografías ya guardadas
  simplemente porque venció la comprobación a los 20 segundos. Esto es una
  optimización implementada en código; todavía NO está medido en dispositivo
  ni garantiza que Cloudflare revocaría inmediatamente una cookie firmada.
- Pruebas JVM cubren respuesta autenticada real, respuesta no autenticada,
  JSON mal formado, redirecciones, contenido HTML y valores falsificados.

## Medición de red y retención de multimedia — iteración adicional

- Media3 en `nativePilot` inspecciona ahora la cabecera
  `Retry-After` devuelta por la ruta `/api/media/.../content`.
  Un 503/502/5xx con espera indicada **no se reintenta 650ms después**:
  se clasifica como saturación/espera. Un error transitorio sin cabecera
  conserva el único reintento permitido. Evita sobrecargar aún más
  Cloudflare cuando se alcanza una cuota; no altera Media3 oficial.
- La comprobación de autorización de caché se ha optimizado usando el
  endpoint ya publicado `/api/auth/status`; el verificador exige JSON
  plano con `authenticated: true` explícito y rechaza campos anidados o
  duplicados, respuestas HTML y redirecciones. Sólo se consulta al tener
  imagen cacheada pero prueba de sesión vencida.
- Ambas optimizaciones requieren todavía medición en Vivo/Samsung, revisión
  de métricas Cloudflare y validación de sesiones revocadas del lado servidor
  antes de producir una APK integrada. La reproducción HEVC/HDR de archivos
  fuera de capacidades del decodificador sigue pendiente.
