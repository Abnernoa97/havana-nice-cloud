# HAVANA CLOUD · TABLERO MAESTRO ÚNICO — ANDROID NATIVO

**Edición:** 2026-10-20 · Tablero v2 · **ÚNICA FUENTE DE VERDAD DE ESTADOS**
**Proyecto:** `Abnernoa97/havana-nice-cloud` · rama `feature/android-native-gallery-engine-01-20261020` · [PR #39](https://github.com/Abnernoa97/havana-nice-cloud/pull/39) **DRAFT, sin fusionar**.
**Base oficial:** `main` = `cb3b651b644125f92738a805983b382f6877795d`; HAVANA CLOUD instalada **1.1.13 (15)**, paquete `com.havananice.cloud`, sin tocar.
**Última validación de CÓDIGO que respalda esta edición:** [GitHub Actions #39646180413 — SUCCESS](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/39646180413), HEAD `fb412bc3c582816ca24635b972257e459c73f9a5`: APK **de diagnóstico fast-path** firmada en borrador privado; la original se conserva. Flujo de solo validación restablecido en `b528b9f04b7769723a4838af00bc1b6af3c28dfb`. **CI no valida el tiempo de carga real.**

> **Regla obligatoria:** no añadir otra tabla de estado en este documento. Actualizar SIEMPRE la misma fila e ID. Los relatos de cambios antiguos están [archivados aquí](./android-native-gallery-integration-history-20261020.md); **nunca** deben contradecir el estado actual.

## Cómo leer la tabla

Cada columna representa una etapa **diferente**. No confundirlas:

- **Código:** implementado en la rama aislada. No significa que ya funcione bien en producción.
- **CI:** compilación y/o pruebas automáticas aprobadas **para ese alcance**; no implica medición de rendimiento.
- **Teléfono:** comportamiento real comprobado. ✅ requiere prueba identificable; 🟡 indica observación parcial sin aceptación completa; ⬜ no comprobado.
- **Cierre:** ✅ solo cuando está lista la funcionalidad conforme al diseño, seguridad y pruebas reales; 🟡 cuando queda trabajo; ⬜ cuando la función esencial todavía no existe o no está conectada.
- **✅ realizado · 🟡 parcial · ⬜ pendiente · — no aplica.** Ningún «SUCCESS» de Actions convierte automáticamente en ✅ el cierre.

## UNA SOLA TABLA CANÓNICA — estado real

| ID | Trabajo / requisito | Código | CI | Teléfono | Cierre | Lo que falta para cerrarlo |
|---|---|:---:|:---:|:---:|:---:|---|
| SEG-01 | Piloto Android independiente `com.havananice.cloud.nativepilot`; oficial intacta | ✅ | ✅ | ✅ | ✅ | Identidad/flags segregados; guardia CI congela PWA y Android compartido; no fusionar ni distribuir sin autorización |
| IMG-01 | Miniaturas HTTP Kotlin + caché privada 48 MiB | ✅ | ✅ | 🟡 | 🟡 | REGRESIÓN piloto original en Vivo: portadas 13–15 s iniciales y cuadrícula 30–40 s; oficial mismo álbum ≤1 s según usuario (21-oct). **Nuevo diagnóstico A/B:** `NativePilotFastMediaGateway` solo en variante `nativePilot` desactiva intercepción HTTP síncrona de miniaturas y previews (WebView y Service Worker); APK fast-path firmada #39646180413. **PENDIENTE comparación física** y posterior estrategia de caché nativa no bloqueante; NO declarar resuelto aún |
| IMG-02 | Vistas previas progresivas Kotlin + caché privada 64 MiB | ✅ | ✅ | ⬜ | 🟡 | Medir apertura de fotos, errores, velocidad y coherencia de cache |
| IMG-03 | Verificación de sesión para imágenes/versiones | ✅ | ✅ | ⬜ | 🟡 | Probar cambios de cuenta, cierre, conectividad y acceso revocado; backend sin revocación central |
| IMG-04 | Restringir interceptación a thumbnails/previews, nunca originales `/content` | ✅ | ✅ | ⬜ | 🟡 | Comprobar tráfico de dispositivo y formatos con medios reales |
| IMG-05 | Política Kotlin de ventana/imagen seleccionada y vecinas | 🟡 | ✅ | ⬜ | 🟡 | Se prioriza la imagen actual y se decodifican hasta 2 vecinas opcionales desde caché privada, 48 MiB máximo; vecinos sin bitmap usan carrusel React. Falta validar fluidez y planificación completa de recursos |
| IMG-06 | Decodificación de fotos con BitmapFactory fuera del UI thread y RAM limitada | ✅ | ✅ | ⬜ | 🟡 | Medir OOM, latencia, apertura y retorno al visor web |
| IMG-07 | Visor Android Canvas con pellizco, pan, doble toque y swipe básico | ✅ | ✅ | ⬜ | 🟡 | Gestos/controles CI correctos, pero **BLOQUEO VISUAL reportado 21-oct:** apertura de fotografía comienza a mostrar contenido ~13 s; una foto sin pintar NO prueba activación del Canvas. No cerrar sin medición fría/caliente y verificación de miniatura/previsualización |
| IMG-08 | Conservar título, Detalles, Descargar, Borrar, Volver y modales React | ✅ | ✅ | ⬜ | 🟡 | Recuperación de Activity.onResume y visibilidad; ahora resize/rotación descarta fotogramas y gestos viejos, restaura React y exige nueva geometría. Prueba JS/JVM #39632996290 SUCCESS; faltan pruebas físicas de controles, Atrás y modales sin ejecutar Borrar |
| IMG-09 | Zoom de alta resolución con original autorizado bajo demanda | ⬜ | ⬜ | ⬜ | ⬜ | Diseñar acceso/decodificación nativa sin descargar originales masivamente |
| IMG-10 | Precarga inteligente de 1–2 vecinos, red y memoria controladas | ⬜ | ⬜ | ⬜ | ⬜ | Pendiente precarga predictiva real; IMG-05 solo descodifica vecinas ya presentes en caché privada, sin nuevos accesos a Cloudflare ni a Drive |
| VID-01 | Reproductor Media3/ExoPlayer ya existente | ✅ | ✅ | 🟡 | 🟡 | **BLOQUEO REAL 21-oct:** pantalla de video negra/cargando, aparece contenido tras ~13–15 s (dato visual del usuario); sin prueba de primer fotograma ni causa de red/códec. Media3 usa timeout de conexión 15 s; NO atribuir este tiempo automáticamente al códec, investigar startup y poster por separado |
| VID-02 | Clasificador de errores de red, permiso y códec | ✅ | ✅ | ⬜ | 🟡 | Verificar diagnósticos reales con videos problemáticos |
| VID-03 | Reintento único y respeto a `Retry-After` de Cloudflare | ✅ | ✅ | ⬜ | 🟡 | Probar 401/403, 429, 5xx, Range y recuperación sin bucles |
| VID-04 | HEVC/HDR 10 bits: compatibilidad y alternativa para códecs no soportados | ⬜ | ⬜ | ⬜ | ⬜ | Estrategia de fallback/stream compatible sin alterar originales de Drive |
| VID-05 | Medición de primer fotograma y mejora de arranque/cambio de video | ✅ | ✅ | ⬜ | 🟡 | Recopilar mediciones en teléfonos; tener cronómetro NO implica acelerar video |
| VID-06 | Caché Media3 privada segregada por sesión, LRU 96 MiB por sesión | ✅ | ✅ | ⬜ | 🟡 | Probar cuentas; establecer tope global y política segura de revocación |
| VID-07 | Portadas de video cancelables, tamaño/host controlados | ✅ | ✅ | ⬜ | 🟡 | Medir arranque y cambios rápidos sin cargas sobrantes |
| SEC-01 | Logout piloto: ocultar bitmaps, invalidar caché experimental y bloquear solicitudes antiguas | ✅ | ✅ | ⬜ | 🟡 | Probar red lenta, nueva sesión y dispositivos físicos; no borrar offline/Drive |
| SEC-02 | Revocación **real e inmediata del lado servidor** | ⬜ | ⬜ | ⬜ | ⬜ | Diseñar lista/época de sesiones revocadas antes de pasar a producción |
| NET-01 | Políticas de ruta, origen HTTPS y tamaño/formato de imágenes | ✅ | ✅ | ⬜ | 🟡 | Validar fallos reales, uso de datos y respuesta del servidor |
| NET-02 | Métricas RAM sin datos personales (caché, primer byte/fotograma) | ✅ | ✅ | ⬜ | 🟡 | Tomar resultados reproducibles y comparar original vs piloto |
| NET-03 | Tráfico Cloudflare→Drive: Range, TTFB, coste y límites | ⬜ | ⬜ | ⬜ | ⬜ | Auditar métricas en condiciones reales y evitar descargas duplicadas |
| QA-01 | CI Kotlin/JVM + contrato visual PWA intacto en la rama piloto | ✅ | ✅ | — | ✅ | Verificar guardia de congelación en todos los cambios del PR; no publicar APK |
| QA-02 | Auditoría multi-cuenta, logout y privacidad real | 🟡 | ✅ | ⬜ | 🟡 | Prueba extremo a extremo con cuentas autorizadas y cachés existentes |
| QA-03 | Benchmarks de fluidez, RAM, FPS/jank, foto/video en Vivo y Samsung | ⬜ | ⬜ | ⬜ | ⬜ | Comparación preliminar Vivo: oficial abre mismo álbum ≤1 s, piloto 13–15 s a primera portada/foto/video y 30–40 s a cuadrícula completa. Diagnóstico fast-path disponible 21-oct como APK separada para prueba en el mismo piloto; falta medir apertura fría/caliente, video Media3 por separado, FPS y Samsung. Cifras relatadas, no instrumentadas |
| QA-04 | Equivalencia visual exacta con HAVANA CLOUD original | 🟡 | ✅ | ⬜ | 🟡 | Comparación de capturas reales, controles, dimensiones, modales y animaciones |
| REL-01 | **Una única** APK piloto integrada para pruebas finales | 🟡 | ✅ | ⬜ | 🟡 | **BLOQUEO de actualización in-place detectado 21-oct:** los drafts piloto publicados el 21-oct tienen certificado SHA256 prefijo `f60cd455`; la APK nueva versionCode 390001 compilada con la clave de GitHub `.ci/debug.keystore.b64` tiene prefijo `30978a8b`. Android rechaza actualizar entre firmas distintas. El job de verificación #39651462060 FALLÓ correctamente y **NO publicó la nueva APK**. Se restauraron permisos read-only en commit `cb0995f`. NO recomendar desinstalar ni intentar instalar APK incompatible. Falta localizar clave original `f60cd455` para continuidad, o autorizar migración única con firma permanente o paquete piloto distinto; no tocar app oficial |
| REL-02 | Migración o publicación de paquete oficial | ⬜ | ⬜ | ⬜ | ⬜ | Autorización explícita separada, respaldo, plan de reversión y tests completos |

## Prioridades de ejecución (orden fijo, salvo bloqueo justificado)

1. **IMG-07 + IMG-09 + IMG-08:** deslizar siguiendo el dedo, zoom con la fuente original cuando proceda y respeto absoluto de controles/modales; completar pruebas automatizadas y luego físicas.
2. **VID-04 + VID-03 + VID-05:** clasificación exacta de HEVC/HDR/códec frente a red, alternativas compatibles y mediciones de reproducción. Nunca cambiar originales.
3. **SEC-02 + QA-02:** diseñar revocación server-side **sin tocar backend de producción sin autorización separada**; validar cuentas y cachés de fotos/videos.
4. **NET-03 + QA-03 + QA-04:** medir velocidad real, consumo Cloudflare, fluidez y comparación visual con la misma referencia.
5. **REL-01:** SOLO después, solicitar autorización para construir y entregar **una única APK aislada**. REL-02 requiere otra decisión posterior.

## Restricciones de seguridad innegociables

- **Nunca** desinstalar, sobrescribir, actualizar, limpiar datos/caché ni sustituir la aplicación oficial **HAVANA CLOUD 1.1.13 (15)**.
- Nunca alterar fotos/videos originales en **Google Drive**, datos Cloudflare, archivos de terceros ni Smart Offline Sync.
- React/CSS es el contrato **visual**; trasladar procesamiento a Kotlin sin rehacer diseño, controles ni navegación.
- La caché privada es almacenamiento temporal de la app experimental; no publicar fotos en MediaStore/Galería/Descargas.
- `PR #37` y `#38` anteriores están cerrados sin fusionar; no reabrirlos.
- `PR #34`, `#35`, `#36` siguen separados. **No fusionar PR #39** ni desplegar backend por una compilación verde.
- Los botones peligrosos de borrado y traslado **no se deben ejecutar** durante pruebas del piloto conectado a nube real.

## IMG-07 — Motor adicional de deslizamiento exclusivo de nativePilot

- Nueva implementación `android/app/src/nativePilot/java/com/havananice/cloud/NativePilotSwipePhysics.kt`: cálculo de desplazamiento continuo, resistencia en extremos, umbral 24 %, criterio de velocidad con movimiento mínimo, duración de asentamiento 120–250 ms.
- Nueva vista `NativePilotPhotoSwipeView.kt`: dibuja foto actual + anterior + siguiente **ya autorizadas y recibidas** en un mismo Android Canvas; `ACTION_MOVE` actualiza posición inmediatamente. `ValueAnimator` mueve la foto al soltar. Si no hay foto vecina, nunca crea una petición ni abre otra imagen.
- Pruebas JVM `NativePilotSwipePhysicsTest.kt` cubren arrastre continuo, retorno, distancia, gesto rápido, inversión de dirección, falta de vecinas y entradas inválidas.
- Validación adicional `NativePilotSwipeWindowPolicy.kt` y `NativePilotSwipeWindowPolicyTest.kt`: origen HTTPS idéntico, preview versionado, veto a originales/videos y modales, geometría de controles y descarte de callbacks de decodificación de un visor/sesión anterior. El motor de bitmaps compartido mantiene la responsabilidad de comprobar autorización actual antes de servir píxeles.
- La vista `NativePilotPhotoSwipeView.kt` conserva además gestos Android de pellizco, pan y doble toque, sin depender del bucle de animación React.
- **Integración pilot-only creada:** `NativePilotGalleryApplication` se registra exclusivamente en el manifiesto `nativePilot`, comprueba el layout congelado y añade una superficie Canvas sobre la WebView sin editar `MainActivity.kt`, `NativePhotoOverlayController.kt` ni React. El adaptador JS local detecta previews vecinas que ya están cargadas y entrega un snapshot al host mediante un nonce por Activity. Solo se dibujan bitmaps autorizados de la caché privada.
- **Prevención de pantallas en blanco, cierre Atrás y gestos atrasados:** las señales de foto lista, swipe, tap y zoom incluyen el URL seleccionado, un identificador `pilot` y `frameEpoch` (único por apertura); la validación cruza ambas dimensiones para que un evento antiguo de la misma foto no sea aceptado en una reapertura. El adaptador rechaza acciones que no pertenezcan a la foto visible, cuando React ya cambió de imagen o abrió un modal. El piloto cede el control mientras `.photoSurface` está `is-zoomed` o `is-tap-animating`. La navegación `popstate` retira inmediatamente píxeles privados; el zoom piloto conserva la referencia exacta al carrusel que modificó y lo limpia incluso si React desmontó el visor, sin borrar un estado de zoom propio de React. Contrato estático `tests/native-photo-web-visual-contract.py` + nueva prueba real de eventos de adaptador JS aislada `tests/nativepilot-adapter-smoke.cjs`, ejecutada por el único workflow permitido, sin red ni APK.
- **Límite honesto:** la ruta está **conectada en código** en la variante experimental, no validada en pantalla real ni en benchmarks; ante un vecino ausente o sesión inválida, vuelve al visor original. `MainActivity.kt` y `NativePhotoOverlayController.kt` siguen congelados. IMG-07 permanece 🟡 hasta pruebas de teléfono. Ninguna mejora de FPS queda demostrada en esta etapa.
- **IMG-09 (zoom nativo con original)** sigue ⬜: no hacer descargas de `/content` ni modificar el visor React para simularlo; diseñar el enlace aislado antes de tocar red o memoria.

## Congelación reforzada de la aplicación existente — contrato vigente

A petición expresa del propietario, **cualquier cambio futuro** de esta rama experimental debe superar `tests/nativepilot-protection-guard.py`. Se ejecuta en el workflow de validación de PR #39 **sin filtro de rutas**.

- La PWA, `src/`, `public/`, `worker/`, funciones Cloudflare, manifiestos web, paquete npm y configuración visual se comparan con el commit oficial **`cb3b651b644125f92738a805983b382f6877795d`**. Ninguna creación, modificación o eliminación de esos archivos pasa la guardia.
- Todos los archivos de `android/app/src/main`, `src/debug`, `src/release`, Gradle compartido y configuración Android común quedan congelados respecto al snapshot ya validado del piloto **`249ccebeb40d0584fc16b9e6b2e862296a983f78`**. Ese snapshot incluye integraciones Kotlin piloto anteriores; **no equivale** a afirmar que esos archivos sean idénticos a `main`. La prohibición impide **seguir alterándolos**.
- Las nuevas funciones deberán residir en componentes exclusivos de `nativePilot` y sus pruebas aisladas. Un refactor que necesite tocar lo compartido obliga a diseñar primero una variante independiente y a solicitar autorización expresa para cambiar el contrato; nunca efectuarlo silenciosamente.
- No se admiten nuevos workflows de publicación/despliegue desde esta rama. El workflow permitido contiene únicamente checkout sin credenciales persistentes, pruebas y compilación Kotlin; **no genera, firma, distribuye ni instala APK**.
- Este control es una **guardia CI del PR**, no una regla administrativa inalterable del repositorio. Puede detectarse y rechazarse una violación si el workflow corre; la protección completa contra merges directos a `main` requeriría permisos/reglas de GitHub adicionales que **no se han configurado**.
- La aplicación experimental sigue reutilizando la nube y la presentación PWA remota. No ejecutar operaciones destructivas de biblioteca real en el piloto, ni asumir que el almacenamiento en nube está aislado. **Ningún cambio a backend ni datos de Drive autorizado.**

### Orden seguro antes de IMG-07/IMG-09

1. Guardas CI en verde; mantener `main` y la PWA byte idénticos.
2. Aislar nuevos gestos/alta resolución en código exclusivo de `nativePilot`, sin alterar `MainActivity.kt` o `NativeVideoActivity.kt` compartidos.
3. Ensayos físicos supervisados y posterior decisión sobre la única APK independiente.

## Regla para informes posteriores

En futuras respuestas, informar siempre primero del ID afectado y sus cuatro columnas: **Código / CI / Teléfono / Cierre**. Cambiar solamente las mismas filas si hay evidencia nueva. Un cambio de estado requiere: commit concreto para Código, run concreto para CI y ensayo/resultado reproducible para Teléfono. Los avances textuales se anexan al [historial](./android-native-gallery-integration-history-20261020.md) si es necesario, **sin duplicar nuevas tablas**.
