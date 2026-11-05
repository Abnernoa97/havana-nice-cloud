# HAVANA CLOUD · Protocolo de aceptación física (anexo de ejecución)

**Regla:** este anexo **NO es un segundo tablero de avances**. El único contador y las decisiones de cierre permanecen en [40-TABLERO-AUDITORIA-GENERAL.md](40-TABLERO-AUDITORIA-GENERAL.md), actualmente **24/30**. Aquí se indica cómo producir evidencia válida para las acciones todavía abiertas **#15, #20, #25, #28, #29 y #30**.

**Corte de partida verificado:** Cloudflare HAVANA CLOUD **Worker 568** (100 %), rollback Worker 564, última compilación de \`main\` validada mediante [CI 41964110795](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41964110795), 139/139 tests PWA y 131/131 extendidos. **Estos cambios de QA no están desplegados en la PWA pública.** El Android instalado de referencia es **1.1.13 (versionCode 15)**. La fuente Android en \`main\` declara **1.1.15 (versionCode 17)**; no asumir que está instalada ni ofrecer una APK nueva sin QA.

## 0. Preparación y reglas que protegen datos

1. Registrar fecha/hora con zona **America/Mexico_City**, modelo, sistema operativo, versión PWA/Android realmente instalada, Wi-Fi/4G/5G, almacenamiento libre y captura de pantalla de la sección Offline/Almacenamiento, si existe.
2. **No** borrar caché, datos, sesiones, IndexedDB, Cache Storage, imágenes, miniaturas, perfil, ni desinstalar/reinstalar Android o PWA para «probar» retención. Tampoco vaciar papelera personal.
3. Hacer las pruebas de escritura solo sobre un **archivo de prueba creado para QA** cuando exista permiso explícito; la inspección de datos originales es únicamente lectura. Si no hay archivo de QA, marcar operaciones destructivas como **bloqueadas**, no como aprobadas.
4. Registrar resultado como **PASS / FAIL / BLOQUEADO / NO PROBADO**, evidencia visible, fecha/hora y reproducción exacta. Una simulación CI no sustituye un PASS físico.

## #15 · Retención real Offline, sin reiniciar la biblioteca

| Hito de una misma instalación | Samsung PWA/Android | iPhone PWA | Evidencia mínima |
|---|---|---|---|
| T0, antes de desconectar | NO PROBADO | NO PROBADO | Fotos disponibles, total/espacio Offline, álbumes visibles, fecha y captura |
| T0, modo avión real | NO PROBADO | NO PROBADO | Abrir al menos 3 fotos ya guardadas, volver y reabrirlas, sin red |
| T+24 h, modo avión | NO PROBADO | NO PROBADO | Misma colección y mismas 3 fotos; grabar hora y estado |
| T+48 h, modo avión | NO PROBADO | NO PROBADO | Mismo conjunto, reabrir PWA/Android sin borrar almacenamiento |
| T+72 h, modo avión | NO PROBADO | NO PROBADO | Mismo conjunto, volver a navegar; registrar si hubo desactivación o contador a 0 |

- Entre hitos: uso normal del teléfono, sin tocar el almacenamiento de la app; distinguir cierre habitual de «Forzar detención»/reinicio del sistema.
- En cada hito: comprobar de forma independiente **miniatura** y **foto en pantalla completa**; marcar vídeo como N/A si ese archivo nunca fue descargado previamente. No marcar fallo Offline solo por intentar abrir un vídeo no almacenado.
- Confirmar que **el modo avión mantiene Wi-Fi y datos apagados**; en iOS/Android pueden volver a activarse independientemente. Restaurar conectividad después del hito si se necesita.
- Si falla: capturar pantalla, fecha, número de archivos que la interfaz reporta, si persisten álbumes, y si las fotos cargan con internet. **No limpiar cachés para «arreglar» el dato perdido**.

**Criterio de cierre #15:** T0/24/48/72 aprobados sobre **ambos dispositivos reales**, evidencia escrita y ausencia de reinicio inesperado de conteos/miniaturas. Un test de reloj simulado no lo certifica.

## #20 · One UI visual sin alterar la cascada

- Samsung: revisar pantalla de álbumes, carpeta interna, cuatro densidades **Lista / Grande / Mediana / Pequeña**, búsqueda, selección múltiple, hoja de acciones, visor foto/vídeo, Perfil, Papelera y Offline. Comprobar flecha Atrás, barra inferior, áreas seguras, texto legible, tarjetas, retorno a la misma posición y ausencia de controles duplicados.
- iPhone PWA: mismos recorridos, con barra inferior de Safari/PWA, notch/isla dinámica, teclado de búsqueda, rotación si procede y regreso desde visor sin capas superpuestas.
- Escritorio: 1280 px o más, redimensionado, scroll horizontal **sin desbordamiento**, barra inferior, menús y visor; no esconder controles esenciales.
- Evidencia ya automatizada: capturas de **React compilado y catálogo sintético**, 390 px móvil y 1280 px escritorio, disponibles como \`havana-cloud-real-react-gallery-qa\` en [CI 41964110795](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41964110795). El test midió **0 px de overflow horizontal en ambas** y 31 interacciones por viewport. No contiene fotos privadas ni implica revisión visual real en iOS/Samsung.
- Si la cascada parece redundante, **no eliminar ninguna declaración CSS** hasta contrastar diseño físico y estilos calculados.

**Criterio #20:** evidencia visual de Samsung, iPhone y escritorio con ausencia de diferencias bloqueantes; lo sintético es solo la línea base.

## #25 · Compatibilidad Android instalado 1.1.13 vs fuente 1.1.15

- Registrar versión real desde Ajustes → Aplicaciones → HAVANA NICE CLOUD (o \`adb shell dumpsys package com.havananice.cloud\` si el usuario tiene ADB). No inferir la instalada a partir de \`android/app/build.gradle\`.
- Fuente de referencia 1.1.13: commit \`b3ea288ee05d\`, **versionName 1.1.13 / versionCode 15**. Fuente actual **1.1.15 / 17** (mismo package \`com.havananice.cloud\`), con cambios a vídeo Media3, \`UploadWorker\`, \`UploadScheduler\`, \`MainActivity\` y notificaciones. La equivalencia de **firma de actualización** no está verificada con APK candidata.
- En **1.1.13 realmente instalada**: abrir/cerrar 3 veces, reproducir vídeo H.264 y HEVC anteriormente problemático, pausar, seek, volver sin doble Atrás, abrir álbumes y descargar un archivo **sin copiar datos privados a QA**.
- Seleccionar 1 foto de prueba, 1 vídeo de prueba y una selección mixta hasta 5 elementos; comprobar que termina o reanuda después de perder red, sin duplicados. Si no existen archivos de prueba autorizados, no ejecutar escrituras.
- No construir ni instalar **1.1.15** como consecuencia automática de este protocolo. Antes de una eventual actualización sobre 1.1.13 se exige build firmado, verificación de firma/código, rollback razonado y autorización expresa.

**Criterio #25:** pruebas reales de 1.1.13 y comparación de compatibilidad verificadas; no cerrar con un diff de código.

## #28 · Rendimiento real, no cifras de CI

En cada dispositivo medir **cinco veces** con una grabación de pantalla o cronómetro verificable: primera apertura en frío, segunda apertura caliente, carga de álbum, abrir foto, abrir vídeo, respuesta Atrás, desplazamiento por álbum grande, aparición de miniaturas y retorno desde modo avión. Registrar **mediana, máximo, conexión, modelo, estado de caché y conteo del álbum**; distinguir latencia de interfaz frente a descarga y decodificación real. Memoria solo si el dispositivo expone una métrica válida; de otro modo **NO MEDIDA**.

Las medidas de Chromium de CI y su \`performance.memory\` corresponden a un servidor local con medios sintéticos y **no se comparan directamente** con el Samsung o iPhone.

**Criterio #28:** mediciones físicas reproducibles, comparación antes/después bajo las mismas condiciones y explicación de cualquier regresión.

## #29 · Ruta de aceptación integral por plataforma

| Recorrido | Samsung PWA / Android 1.1.13 | iPhone PWA | Escritorio |
|---|---|---|---|
| Entrada, sesión, salida y reconexión | NO PROBADO | NO PROBADO | NO PROBADO |
| Álbumes, orden y cuatro vistas | NO PROBADO | NO PROBADO | NO PROBADO |
| Búsqueda, selección, mover y volver | NO PROBADO | NO PROBADO | NO PROBADO |
| Foto, zoom, vídeo y botón Atrás | NO PROBADO | NO PROBADO | NO PROBADO |
| Offline real y recuperación | NO PROBADO | NO PROBADO | NO PROBADO |
| Drive, cuotas y refresco de catálogo | NO PROBADO | NO PROBADO | NO PROBADO |
| Papelera: solo elementos de QA | NO PROBADO | NO PROBADO | NO PROBADO |

**Criterio #29:** no existen regresiones bloqueantes en los tres entornos y se han comprobado los recorridos sensibles con datos propios seguros, sin ejecutar borrados definitivos sobre originales.

## #30 · Publicación y reversión (bloqueada hasta completar #15/#20/#25/#28/#29)

1. Verificar que cada punto anterior tiene evidencia fechada, no «se ve bien» ni inferencias de CI; registrar los cinco cierres en el **único tablero 40**. #30 es el sexto cierre, posterior a la publicación validada.
2. Obtener nueva CI **2/2 SUCCESS** para el SHA exacto, prueba de frontera Worker/Android/SW, builds controlados y revisión de diferencias desde **Worker 568**.
3. Preparar rollback desde la **versión Worker 564** y definir criterios de reversión por pérdida Offline, sesión, navegación, vídeo o carga. No vaciar cachés de usuario.
4. Únicamente en el **corte del plan general 30/30** y con compuertas aprobadas, desplegar el candidato; confirmar version ID, deployment ID y porcentaje real de tráfico Cloudflare y probar entradas públicas y sesión de prueba.
5. Registrar en tablero SHA exacto, CI, build, versión de Worker, fecha, rollback y resultado posterior; si falla una compuerta, **detener/revertir**, sin dar por cerrado #30.

## Formato mínimo de evidencia real

\`Hito / dispositivo / versión instalada / fecha y hora (CDMX) / estado PASS, FAIL, BLOQUEADO o NO PROBADO / acción concreta / resultado observado / fotografía o captura / excepción si la hubo\`.

**No se ha llenado ninguna celda física aquí con resultados inventados.** Esta ficha documenta cómo ejecutar el ensayo; el avance sigue gobernado exclusivamente por el tablero 40.
