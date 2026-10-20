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
| IMG-03 | Acceso sólo sesión autenticada/versionado | 🟡 | Cookies scoped por solicitud; probar cambio de cuenta, cierre sesión y versión en dispositivo |
| IMG-04 | Vista previa solamente; nunca `/content` | ✅ | Unit tests rechazan originales/videos y otros orígenes |
| IMG-05 | Motor Kotlin de selección de foto activa + vecinas | 🟡 | Política y tests; falta integrarlo con visor real sin precarga masiva |
| IMG-06 | Decode eficiente + presupuesto de RAM nativo | 🟡 | BitmapFactory off-main + LruCache 48 MiB + cola 2 hilos/3 tareas, mismas vistas previas privadas; falta conectarlo al visor y medir |
| IMG-07 | Visor táctil Android realmente nativo | ⬜ | Swipe, pinch y animaciones fluidas; CSS-like pixel-match previo |
| IMG-08 | Información / descargas / borrar / volver | ⬜ | Mismas funciones/autorización/historial que WebView sin duplicación |
| IMG-09 | Previsualizar siguiente sólo si conviene | ⬜ | Sólo vecinos y prioridad actual, presupuesto de red 0 por defecto |
| VID-01 | Media3 ExoPlayer existente | ✅ EXISTENTE | Conservado, con incidencias reales de inicio y HEVC/HDR |
| VID-02 | Clasificar errores HTTP/codec/red de forma nativa | 🟡 | Kotlin puro/tests; integración Media3 todavía pendiente |
| VID-03 | Reintento limitado / recuperación controlada | 🟡 | Media3 piloto reintenta una vez HTTP 408/5xx; falta ensayo con video real, 401/403, Range y compatibilidad |
| VID-04 | Compatibilidad HEVC/HDR y fallback | ⬜ | Probar real vivo/Samsung; original en Drive intacto |
| VID-05 | Inicio rápido/video siguiente y buffer | ⬜ | Medir startup/first-frame/buffering; sin descargas masivas |
| VID-06 | Caché Media3 segregada por sesión | ⬜ | No reproducir bytes de otro perfil; revocación segura sin limpiar caché oficial |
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
- **No existe todavía un visor táctil Android conectado ni una mejora de
  reproducción demostrada.** Todos esos trabajos siguen como PARCIAL o
  PENDIENTE hasta verificarlos en vivo.

## Foco técnico inmediato
1. Conectar pipeline de imágenes nativas al viewer manteniendo su contrato
   visual y de sesión; decidir arquitectura de componente visual Android con
   comparación previa.
2. Integrar el clasificador de fallos con Media3 dentro del piloto y verificar
   rangos HTTP/compatibilidad de codecs.
3. Medir y usar métricas RAM-only sin URLs, cuentas ni fotos.
4. Sólo entonces solicitar prueba integrada en dispositivo.

La compilación aislada demuestra **validez técnica**, no FPS reales o que el
visor y Media3 ya se hayan migrado. No eliminar backups ni datos existentes.
