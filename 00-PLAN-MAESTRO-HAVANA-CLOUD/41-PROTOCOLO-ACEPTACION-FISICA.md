> **MATRIZ FÍSICA — corte 14 dic 2026.** La lista vigente única está en §06 del índice. Mantener preparación, evidencia y protección de datos de este protocolo; los gates y versiones de noviembre son históricos. Estado vigente y prioridades: [Plan Maestro único](00-LEER-PRIMERO.md). Lo que sigue conserva evidencia de su fecha original; no reactivar acciones, límites, versiones o compuertas históricas por rutina.

> **CIERRE DEL PLAN MAESTRO CSS · 05-Nov-2026, 19:35 UTC · 60/60 PASOS CERRADOS POR ACEPTACIÓN OPERATIVA CON EXCEPCIONES.** El propietario confirmó explícitamente las siete pruebas prácticas satisfactorias de Samsung, iPhone PWA, PC, galería, visor, video, foco/gestos, modo avión con fotos guardadas y reconexión. Se conservan como **evidencia declarativa del usuario**, no como registros instrumentados ni capturas enviadas. GitHub CI [42090059048](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42090059048) **2/2 SUCCESS** aporta regresiones, CSS computado y breakpoints sintéticos. El cierre **no equivale a certificación exhaustiva**: pruebas offline 24/48/72h continuas dispensadas, no se aportaron capturas físicas, no se verificó vídeo guardado sin red, y **69 candidatos de cascada con valores distintos siguen clasificados como investigar/conservar, no como duplicados confirmados**; no se eliminan por intuición. La limpieza CSS 025–030 está en `main` pero no publicada; la aceptación física cubre el **Worker 648** al 100% publicado, no esa fuente aún no desplegada. La fase de desarrollo pasa a perfeccionamiento por incidencias concretas; no volver a abrir este plan por pruebas temporales dispensadas. Ver [acta 43](43-ACTA-CIERRE-OPERATIVO-CSS-60-CON-EXCEPCIONES.md). El tablero de auditoría global conserva su contador propio **24/30**; no hay cambios en Android 1.1.13, datos Offline ni Google Drive.


## Auditoría CSS 025–030 y clasificación final automatizada (05-Nov-2026)

- CI de código [42089280271](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42089280271) **2/2 SUCCESS** para el commit `6159a274057b434d5f76ec3ad5ac2e763940f52a`. Lotes 025–030 en `main`, sin promoción de Worker; **648 sigue público** hasta otro corte verificable.
- Inventario posterior a las seis limpiezas: **41 CSS físicos**, **122 selectores compartidos**, **53 sin propiedades en conflicto**, **69 por investigar** (incluye diferencias de tema), **16 solapamientos de propiedades dentro de un archivo** (antes 23), **2 candidatos con valor igual entre hojas** y **1 regla literal igual entre hojas**; este último es el reset `* { box-sizing: border-box }` en la PWA versus `public/cloud-info.css`, hoja independiente enlazada desde páginas HTML, NO CSS duplicado en el mismo bundle. **0 clases huérfanas detectadas, 0 imports faltantes y 0 hojas idénticas.**
- El informe `css-selector-triage.md` que adjunta GitHub Actions ahora abarca candidatos cruzados, propiedades repetidas dentro de hoja y reglas textualmente iguales. Su estado `investigar` no autoriza eliminar ni declarar cerrada la compuerta #18 sin estados reales.
- Comparación de capturas compiladas de Galería en 390 y 1280 px frente al Worker 648: composición estable; pequeñas variaciones de píxeles en Chromium sintético, sin aceptación física. No se certifican gestos, vídeo real ni 72 horas offline.
- **Plan CSS sigue 50/60**, con 02,18,25,30,34,35,54,56,57,60 pendientes. Estado físico sin pruebas inventadas. Ningún cambio a Android, SW, Drive o datos.
# HAVANA CLOUD · Protocolo de aceptación física (anexo de ejecución)

**Regla:** este anexo **NO es un segundo tablero de avances**. El único contador y las decisiones de cierre permanecen en [40-TABLERO-AUDITORIA-GENERAL.md](https://github.com/Abnernoa97/havana-nice-cloud/blob/237c6f7554e8abe2868fd862780a484a747a6187/00-PLAN-MAESTRO-HAVANA-CLOUD/40-TABLERO-AUDITORIA-GENERAL.md), actualmente **24/30**. Aquí se indica cómo producir evidencia válida para las acciones todavía abiertas **#15, #20, #25, #28, #29 y #30**.

**Corte productivo actual verificado (05-Nov-2026):** HAVANA CLOUD Worker **638 al 100 %**, versión `a18c2e16-eb4f-4137-91ed-0ef3cddab32c`, deployment `4209c31d-d13f-405a-9d9a-e6e2411a8a2d`, rollback seguro Worker **623**. Fuente ejecutable publicada `e51d06bfd0f3591d4c31f70011aa46ff46c75256` ([CI 41990696292](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41990696292), 197/197 principales + 131/131 extendidas). La CI de mantenimiento posterior [41993888045](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41993888045) pasó **199/199 + 131/131**, sin desplegar una app distinta; corrigió solo el cierre/arranque del Chromium sintético. **No confundir estas pruebas con una sesión real en Samsung/iPhone.** Android instalado de referencia **1.1.13 (versionCode 15)**; la fuente Android en `main` declara **1.1.15 (versionCode 17)** y **no se instaló**. No ofrecer nueva APK sin verificar firma/compatibilidad y autorización.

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
2. Si se propone **un cambio de aplicación nuevo** después del Worker 638, exigir CI **2/2 SUCCESS** para el SHA ejecutable exacto, fronteras Worker/Android/SW, build Cloudflare coincidente y comparación desde **Worker 638**. La CI [41993888045](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41993888045) de mantenimiento de pruebas **no supone una actualización del Worker en producción**.
3. Mantener disponible como rollback el **Worker 623**, versión `2f99e256-0751-4d4a-9c9f-df383415f408`. Definir reversión por pérdida Offline, sesión, navegación, vídeo o carga, sin vaciar cachés del usuario.
4. El **Worker 638 ya está publicado**: completar el checklist general **30/30 no exige ni autoriza volver a desplegar el mismo código**. Solo si las pruebas físicas revelan una incidencia y hay un candidato nuevo aprobado, publicarlo con CI y build exactos; confirmar versión, deployment ID, porcentaje de tráfico y prueba controlada de sesión.
5. Registrar en tablero SHA exacto, CI, build, versión de Worker, fecha, rollback y resultado posterior; si falla una compuerta, **detener/revertir**, sin dar por cerrado #30.

## Formato mínimo de evidencia real

\`Hito / dispositivo / versión instalada / fecha y hora (CDMX) / estado PASS, FAIL, BLOQUEADO o NO PROBADO / acción concreta / resultado observado / fotografía o captura / excepción si la hubo\`.

**No se ha llenado ninguna celda física aquí con resultados inventados.** Esta ficha documenta cómo ejecutar el ensayo; el avance sigue gobernado exclusivamente por el tablero 40.


## Estado del protocolo tras cierre de `App.tsx` (05-Nov-2026)

El plan estructural de App está **80/80 y publicado en Worker 638**; el checklist de aceptación física **permanece 24/30**, con seis puntos abiertos (#15, #20, #25, #28, #29, #30). React histórico **50/60** también se conserva separado porque sus 10 puntos no completados exigen dispositivos, navegación o datos reales. No extrapolar las capturas y pruebas de Chromium a un iPhone o Samsung.

**Resultado de la última auditoría reproducible:** CI [41993888045](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41993888045) **2/2 SUCCESS (199/199 PWA, 131/131 extendidas)**, 0 errores en grafo de imports React (0 cruces, 0 ciclos, 0 huérfanos observados), 0 candidatos TypeScript sin uso, QA navegador sintético 5/5 y galería sintética; límites físicos NO PROBADOS. El ajuste fue exclusivo de `scripts/chrome-cdp.mjs` y de su test para soportar cierres y arranques lentos de Chrome en CI sin ocultar fallos de DOM. **No se modificaron cachés, archivos personales ni el código de producción desplegado.**
