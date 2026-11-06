# PLAN MAESTRO · HAVANA CLOUD — VIDEO OFFLINE OPFS

**Inicio:** 05/11/2026 (hora Ciudad de México). **Repositorio:** `Abnernoa97/havana-nice-cloud` · **rama:** `main`.  
**Versión de producción al empezar:** Cloudflare Worker **673**. **No desplegado ningún cambio de video.**

**Regla principal:** una casilla `[x]` significa que la evidencia del punto está verificada. No significa que un motor de videos exista ya. El primer bloque, 01–10, es **únicamente auditoría y revisión de fuentes**; no se ha escrito, descargado, migrado ni borrado ningún video.

## Objetivo

Permitir al usuario descargar **videos completos desde sus cuentas ya vinculadas de Google Drive al almacenamiento privado OPFS de la PWA**, conservarlos por cuenta y versión, reproducirlos offline con control de avance/retroceso y liberarlos manualmente. No deben aparecer como copias en la galería del sistema operativo, pero **sí consumen almacenamiento del teléfono**.

### Restricciones no negociables

- **Producción protegida:** conservar Worker 673, PWA oficial, fotos/cache offline y Google Drive hasta superar CI/QA y recibir autorización para desplegar. No tocar HAVANA NICE V2, Android nativo, otros proyectos ni respaldos.
- **Un solo sistema coordinado:** extender Smart Offline Sync sin crear un motor duplicado para fotos ni una segunda nube. OPFS es el repositorio privado de *bytes de videos*; el único origen remoto sigue siendo Drive mediante el Worker ya autenticado. No usar R2, otro backend, nuevos planes pagados ni transcodificación.
- **Opt-in y bajo demanda:** no descargar automáticamente todos los videos ni 240 GB de Google Drive. Comenzar con videos elegidos individualmente.
- **Privacidad/permiso:** no guardar tokens en OPFS; ningún video privado se hace público ni se reproduce sin las reglas de autorización aplicables. Al borrar una **copia local**, no borrar originales de Drive.
- **Datos verdaderos:** marcar `Listo offline` solo tras verificar 100 % de bytes y versión. Progreso de bytes y video listo no son lo mismo; cero estimaciones simuladas.
- **Compatibilidad real:** Android y iPhone necesitan prueba física separada. `navigator.storage.getDirectory()` es amplio, pero escritura, reproducción y expulsión de datos varían por navegador.
- **Espacio:** respetar el límite configurable actual y compartir presupuesto con fotos/cache y otros datos. Los límites del navegador/OS y `QuotaExceededError` prevalecen.
- **Sin parches:** propiedad modular clara, pruebas, documentación en `main`, limpiezas sin duplicaciones. Revisiones y publicación por bloques de diez; publicación anticipada solo por instrucción explícita del propietario.

## Estado de avance

| Bloque | Alcance | Progreso | Publicación |
|---|---|---:|---|
| 01–10 | Auditoría de código y documentación | **10/10** | Sin cambios de runtime |
| 11–20 | Samsung HTTPS, escritura/lectura/borrado confirmados | **5/10** | Diagnóstico HTTPS aislado; HAVANA CLOUD intacta |
| 21–30 | Arquitectura de archivos y recibos | **4/10** | Contratos OPFS aislados; sin publicar |
| 31–40 | Descarga por fragmentos | 0/10 | Sin publicar |
| 41–50 | Reproducción offline y portadas | 0/10 | Sin publicar |
| 51–60 | Cuota, seguridad y limpieza | 0/10 | Sin publicar |
| 61–70 | Interfaz y experiencia | 0/10 | Sin publicar |
| 71–80 | QA, costos y entrega | 0/10 | Sin publicar |

**Avance total: 20/80.** Puntos 01–10 = auditoría; 11 = diagnóstico; **12 = OPFS HTTPS accesible en Samsung mediante página aislada**; **13–15 = archivo temporal OPFS real creado, leído íntegro y eliminado tanto en Chromium de CI como en Samsung físico**. Web Worker Chrome aprobado parcialmente para el punto 16; Safari y teléfonos pendientes. **Videos reales: sin descarga ni reproducción offline implementadas.**

## 01 · Auditoría técnica de la base actual (COMPROBADA)

- [x] **01.** Confirmar repositorio `Abnernoa97/havana-nice-cloud`, rama `main`, sin alterar producción.
- [x] **02.** Identificar el propietario único de Smart Offline Sync en `src/features/offline/engine.ts`.
- [x] **03.** Verificar la estructura IndexedDB `hn-cloud-private-offline-v1` y los recibos de copias existentes.
- [x] **04.** Verificar Cache Storage `hn-cloud-private-photos-v1` destinado a miniaturas y vistas optimizadas.
- [x] **05.** Confirmar que el límite actual de 15 MB se aplica a imágenes del sincronizador, no sirve para videos grandes.
- [x] **06.** Confirmar que `public/sw.js` excluye explícitamente los streams de video y originales de la caché existente.
- [x] **07.** Identificar el reproductor PWA `ViewerMediaCarousel.tsx` y la URL `/api/media/{key}/content`.
- [x] **08.** Confirmar que `worker/index.ts` reenvía `Range`, `Content-Range`, `Content-Length` y la respuesta de Google Drive.
- [x] **09.** Contrastar disponibilidad general de OPFS y `navigator.storage.getDirectory()` en navegadores actuales (sin confundir con validación física).
- [x] **10.** Documentar cuotas, posible expulsión de datos, diferencia entre caché privada y galería del teléfono y restricciones de Safari/iOS.

## 02 · Compatibilidad real y prueba de concepto aislada (EN PROGRESO)

- [x] **11.** Crear diagnóstico de capacidades OPFS sin escribir datos ni alterar la aplicación de producción. Evidencia: modulo independiente offline-video/opfs-diagnostics.ts y tests automatizados.
- [x] **12.** Probar `navigator.storage.getDirectory()` en el Samsung sobre HTTPS, mediante la página aislada `havana-cloud-opfs-qa.soloaplicaciones97.workers.dev`, accesible desde el navegador normal del teléfono. **Evidencia física aportada por el propietario 05/11/2026 21:12 (hora local):** `secure:true`, `supported:true`, `rootAccessible:true`, `usageBytes:0`, `quotaBytes:10737418240`, `persisted:false`, `error:null`. La primera captura tenía `probe:null`; **en la segunda captura física el propietario confirmó `probe.success:true`, `written:58`, `read:58`, `exact:true`, `deleted:true`, `error:null`**. La cuota de 10 GiB es del origen de pruebas, no de la PWA productiva, y no acredita capacidad reservada.
- [x] **13.** Crear un archivo temporal mínimo dentro de OPFS con identificador aislado. Evidencia: Chromium real en CI y Samsung físico, carpeta aleatoria aislada, 58 bytes sintéticos.
- [x] **14.** Leer exactamente los mismos bytes mediante `FileSystemFileHandle.getFile()` y validar integridad. Evidencia: `exactRead:true` en Chromium real y `probe.exact:true` en Samsung, 58/58 bytes; Web Worker de CI 12/12 bytes.
- [x] **15.** Eliminar el archivo temporal y verificar que no queda residuo. Evidencia: `cleaned:true` y `workerCleaned:true` en CI; `probe.deleted:true` en Samsung, `removeEntry` + confirmación `NotFoundError`.
- [ ] **16.** Verificar APIs de lectura/escritura en Web Worker dedicado y las diferencias en Safari. **Parcial:** Chromium real aprobó `createSyncAccessHandle`, escritura, `flush`, lectura y limpieza en Worker; Safari/iPhone aún no probados, por eso NO se tacha.
- [ ] **17.** Evaluar `navigator.storage.estimate()` y cuota disponible con videos, fotos y otros datos sumados.
- [ ] **18.** Consultar `persisted()` y solicitar `persist()` solo si corresponde; registrar su resultado real, no prometerlo.
- [x] **19.** Probar reproducción de un video de prueba en Samsung desde `File` + `URL.createObjectURL()` con salto de tiempo. **Comprobado físicamente 05/11/2026, 21:39:** MP4 sintético 4300 bytes guardado en OPFS, `created:true`, `stored:true`, `exact:true`, `played:true`, `playedOffline:true`, `seeked:true`, `seekPosition:2`, `error:null` en un mismo informe. Una captura adicional confirma borrado con `deleted:true`, `stored:false`, `error:null`. Solo valida el video sintético en la página aislada; no videos reales, PWA ni persistencia tras reinicio.
- [ ] **20.** Repetir la prueba mínima en iPhone PWA instalada; decidir OPFS+Blob URL o mecanismo alternativo solo si el dispositivo lo requiere.

## 03 · Diseño de almacenamiento único y contratos (SIN EMPEZAR)

- [x] **21.** Crear carpeta modular `src/features/offline-video/` sin duplicar el motor de fotografías. Carpeta existente con diagnósticos OPFS y presupuesto puro, sin importaciones desde la PWA ni el motor de fotos.
- [x] **22.** Definir interfaz común de presupuesto de espacio entre fotos Cache Storage y videos OPFS. `video-budget.ts`: límites configurables y cuota de origen, fotos verificadas, videos completos y parciales, reserva para el navegador; `tests/offline-video-budget-contract.test.mjs`. **Contrato puro, no integración de runtime.**
- [ ] **23.** Guardar metadatos mínimos de video en el IndexedDB privado existente, sin poner blobs grandes en IDB.
- [ ] **24.** Vincular cada archivo local a identificador de cuenta, media key y versión remota.
- [x] **25.** Definir nombre OPFS opaco/seguro: `video-record.ts` calcula SHA-256 de tupla serializada (cuenta, media key, versión); archivos `.part` y `.ready` dentro de `hn-video-private-v1`. Tests verifican opacidad, unicidad por cuenta/versión e inexistencia de nombres/correos en la ruta. **No se ha creado todavía un archivo de video real.**
- [x] **26.** Separar estados `pending`, `partial`, `verified`, `failed` y `evicted` mediante contrato probado en `video-record.ts`. `verified` exige tamaño físico exacto, versión correcta y `fullReadbackVerified:true`; progreso parcial no puede convertirse en completado por mostrar 100 % en UI. Pruebas automatizadas aprobadas.
- [ ] **27.** Definir archivo temporal y confirmación final atómica solo tras verificarse todos los bytes.
- [ ] **28.** Definir registro durable de fragmentos y puntos seguros para reanudar después de cerrar la PWA.
- [ ] **29.** Evitar copias repetidas del mismo video y limpiar versiones antiguas solo tras confirmación de una nueva.
- [ ] **30.** Probar recuperación tras cierre abrupto entre escritura OPFS y actualización de recibo IndexedDB.

## 04 · Motor de descarga a OPFS y reanudación (SIN EMPEZAR)

- [ ] **31.** Agregar acción explícita `Guardar video sin conexión`; no descargar automáticamente toda la videoteca.
- [ ] **32.** Verificar sesión activa, origen de cuenta y permisos antes de cualquier descarga.
- [ ] **33.** Leer tamaño, MIME y versión del archivo y bloquear valores incorrectos o desconocidos de forma segura.
- [ ] **34.** Comprobar espacio restante y límites configurados ANTES de iniciar, con margen para otras copias.
- [ ] **35.** Descargar por fragmentos con `Range` desde la ruta autenticada actual de Cloudflare/Drive.
- [ ] **36.** Validar `206`, `Content-Range`, desplazamiento inicial y tamaño total para cada fragmento.
- [ ] **37.** Tratar `200` inesperado, `416`, cambio de versión y respuestas HTML/JSON como casos especiales seguros.
- [ ] **38.** Escribir los fragmentos incrementalmente en OPFS, sin cargar el video entero en RAM.
- [ ] **39.** Implementar pausa, cancelación y reanudación solo desde offset físicamente confirmado.
- [ ] **40.** Verificar longitud final, versión y hash cuando esté disponible; marcar `verified` solo después de completar y cerrar correctamente.

## 05 · Reproducción offline y portadas de videos (SIN EMPEZAR)

- [ ] **41.** Consultar disponibilidad OPFS antes de ofrecer fuente de video offline al visor existente.
- [ ] **42.** Priorizar el archivo OPFS completo cuando no haya red y permitir fuente online cuando sí la haya.
- [ ] **43.** Crear y liberar `blob:` URL correctamente sin fugas de memoria tras cerrar/cambiar de video.
- [ ] **44.** Probar reproducción completa, avance, retroceso y recuperación después de bloquear/desbloquear pantalla en Samsung.
- [ ] **45.** Probar los mismos controles en iPhone Safari/PWA, sin prometer comportamiento antes de QA físico.
- [ ] **46.** Investigar `Range` local vía Service Worker solo si Blob URL falla; no tocar `sw.js` sin un caso demostrado.
- [ ] **47.** Guardar miniaturas de videos por separado con acceso autenticado y versión correcta.
- [ ] **48.** Mostrar portada offline real cuando exista, o un indicador neutro claramente identificado cuando falte.
- [ ] **49.** Detectar incompatibilidad del codec/contenedor y mostrar mensaje claro sin alterar/transcodificar originales.
- [ ] **50.** Conservar los eventos actuales de video, audio, controles, pausa, errores y los gestos del visor.

## 06 · Cuotas, privacidad, limpieza y confiabilidad (SIN EMPEZAR)

- [ ] **51.** Hacer que el presupuesto sea compartido con las fotografías: 512 MB / 2 GB / 5 GB / 10 GB según configuración.
- [ ] **52.** Considerar el espacio realmente disponible en el origen completo con `navigator.storage.estimate()`.
- [ ] **53.** Reservar margen para biblioteca de fotos, catálogo, caché UI y otras funciones del navegador.
- [ ] **54.** Definir límite de descargas simultáneas: comenzar con una para evitar problemas de cuota y ancho de banda.
- [ ] **55.** Evitar archivos parciales eternos: política verificable de expiración y liberación del espacio.
- [ ] **56.** Implementar borrado manual de UNA copia offline de video sin borrar el original en Drive.
- [ ] **57.** Implementar limpieza de videos sin afectar miniaturas ni fotos actuales.
- [ ] **58.** Resolver revocación de acceso, eliminación remota y cambio de cuenta sin reproducir un video privado no autorizado.
- [ ] **59.** Tratar expulsión automática de OPFS o falta de espacio como estado recuperable, nunca como descarga completada.
- [ ] **60.** Definir y probar limpieza segura de datos privados al cerrar sesión o desactivar el acceso offline.

## 07 · Interfaz premium y UX (SIN EMPEZAR)

- [ ] **61.** Añadir la opción contextual `Guardar para ver sin conexión` en videos, sin más botones fijos innecesarios.
- [ ] **62.** Mostrar `Descargando`, `Pausado`, `Listo` o `Sin espacio` con estados auténticos.
- [ ] **63.** Mostrar progreso real por bytes y tamaños legibles, no solo archivos recorridos.
- [ ] **64.** Añadir `Pausar` y `Continuar` con un solo flujo y sin duplicar gestos.
- [ ] **65.** Añadir `Cancelar descarga` y confirmar qué ocurre con los fragmentos conservados.
- [ ] **66.** Añadir `Liberar copia` y explicar que Google Drive conserva el original.
- [ ] **67.** Evaluar `Guardar álbum sin conexión` solo tras validar los videos individuales.
- [ ] **68.** Integrar videos/MB en Smart Offline Sync de forma compacta sin mezclar contadores de fotos y videos.
- [ ] **69.** Adaptar las pantallas a Samsung, iPhone PWA y escritorio, incluyendo accesibilidad y movimiento reducido.
- [ ] **70.** Revisar consistencia visual con el diseño limpio ya aprobado para Perfil y galería.

## 08 · Pruebas, costos, publicación y cierre (SIN EMPEZAR)

- [ ] **71.** Unit tests: versionado, manifiestos, estados, cuotas, offsets y verificación de fragmentos.
- [ ] **72.** Integration tests: escritura OPFS, pausa, reinicio, resume, cancelación y limpieza atómica.
- [ ] **73.** Regression tests: fotos existentes, caché, modo avión, autorización y Service Worker intactos.
- [ ] **74.** Samsung QA con MP4 corto; validar que se reproduce realmente en modo avión.
- [ ] **75.** Samsung QA con video medio de ~500 MB y salto adelante/atrás sin internet.
- [ ] **76.** Samsung QA con video grande (objetivo 1 GB o más, solo si cuota/espacio y compatibilidad lo permiten).
- [ ] **77.** iPhone PWA QA de descarga, cierre/reapertura, reproducción y seek; adaptar arquitectura si es necesario.
- [ ] **78.** Probar cierre forzado, 401/403, cambio de red, 200/206/416, disco lleno y recuperación sin pérdida del original.
- [ ] **79.** Auditar llamadas Cloudflare/Drive y requisitos gratuitos; rechazar cualquier dependencia nueva de pago o almacenamiento duplicado en la nube.
- [ ] **80.** Publicar únicamente el paquete verificado, conservar versión previa para rollback y cerrar el plan con pruebas físicas aprobadas.

## Arquitectura deseada (por validar en la fase 11–20)

```text
Google Drive (original intocable)
   |
   v
Cloudflare Worker actual /api/media/{key}/content
   |   (auth, Range/206, stream; sin persistir videos en Cloudflare)
   v
Orquestador único de Smart Offline Sync
   |-- Fotos --> Cache Storage actual + recibos IDB (SIN CAMBIOS)
   |
   +-- Videos OPFS (módulo especializado)
       |-- Descarga stream de fragmentos y verificación
       |-- Archivo parcial / registro de avance
       |-- Archivo final validado por versión y cuenta
       +-- Visor actual: File → URL.createObjectURL() [si Samsung/iPhone lo validan]
```

**Decisión posterior, no anticipar:** si iOS falla en `blob:` para un video completo o el seek, se evalúa otro mecanismo de lectura parcial/Service Worker sin duplicar bytes de video. Ninguna alternativa se añade sin prueba.

## Hallazgos verificados en el primer bloque

| Investigación | Evidencia |
|---|---|
| Base y fotos offline | `src/features/offline/engine.ts` (IndexedDB `hn-cloud-private-offline-v1`, Cache Storage `hn-cloud-private-photos-v1`, `MAX_RESPONSE = 15 MB` para copias de imagen) |
| Exclusión de videos en SW | `public/sw.js`: solo cachea `thumbnail/preview` de imágenes dentro del flujo privado actual; excluye originales y streams |
| Fuente del reproductor | `src/features/viewer/ViewerMediaCarousel.tsx`: `/api/media/{key}/content` |
| Servidor y fragmentos | `worker/index.ts`: conserva autenticación y hace proxy del `Range` hacia Drive, reenvía `Content-Length`, `Content-Range` y estado de respuesta |
| Persistencia de almacenamiento | `src/features/offline/storage-persistence.ts`: soporte best effort para `persist()/persisted()` |
| OPFS y límite real | MDN OPFS: [guía](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system) · [getDirectory](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/getDirectory) |
| Safari | WebKit [File System/OPFS](https://webkit.org/blog/12257/the-file-system-access-api-with-origin-private-file-system/) y [políticas de cuota](https://webkit.org/blog/14403/updates-to-storage-policy/) |
| Descarga parcial y validación | MDN [HTTP Range](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests) · [206](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/206) |
| Presupuesto común de almacenamiento | MDN [cuotas y eliminación](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) |

## Contratos de identidad y progreso de video — nuevos puntos 25–26

- [GitHub CI 42151383749](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42151383749): **2/2 SUCCESS**, incluyendo `tests/offline-video-record.test.mjs`, TypeScript y pruebas de producción existentes.
- La identidad de una futura copia se define por **identificador de cuenta + clave de medio + versión de Drive**. Se usa solo como entrada a un SHA-256 para crear nombres OPFS opacos; el registro del futuro IndexedDB podrá conservar las referencias internas, pero nunca tokens ni nombres originales en las rutas.
- Los estados de la descarga están definidos con pruebas de transiciones válidas y prueba física obligatoria para `verified`. **No** hay video descargado, recibos reales persistidos ni reproductor modificado.
- **24 permanece pendiente:** todavía no existe el vínculo durable del archivo local REAL con su registro autenticado; solo está diseñado y probado su contrato de identidad. También quedan pendientes 23 y 27–30 hasta escribir datos reales de forma segura.

## Evidencia adicional — contrato compartido de almacenamiento

- [CI 42150803219](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42150803219), **2/2 SUCCESS**: pruebas de cuota, OPFS en Chromium real, regresiones de Offline/Drive, TypeScript y compilación PWA/Worker.
- `src/features/offline-video/video-budget.ts` **solo define** un contrato conservador de admisión: fotos verificadas + videos OPFS completos + descargas parciales comparten el límite de Smart Offline Sync. La cuota estimada por `navigator.storage.estimate()` ya contiene el uso global del origen, por lo que **no debe sumarse otra vez** el espacio de fotos o videos a esa cifra.
- Un presupuesto aprobado no garantiza que la escritura vaya a tener éxito: el motor futuro seguirá debiendo detectar `QuotaExceededError` y preservar los recibos reales. Si el estimado falta o está corrupto, el contrato **rechaza** nuevas descargas, no simula almacenamiento.
- Este contrato todavía **no se utiliza para bajar videos**. Los tests usan valores sintéticos; las cuotas/espacio reales del Samsung o iPhone aún se comprobarán en la fase física.
- WebKit documenta la escritura sin bloquear UI mediante `FileSystemSyncAccessHandle` **dentro de Web Workers dedicados**; su disponibilidad concreta en el iPhone debe probarse. Documentación oficial: https://webkit.org/blog/12257/the-file-system-access-api-with-origin-private-file-system/

## Evidencia nueva — Chromium real y Web Worker

- [CI 42150299740](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42150299740): **2/2 SUCCESS**, sin despliegue. Chrome en localhost seguro escribió, leyó y borró exactamente 58 bytes sintéticos desde OPFS.
- `scripts/opfs-browser-qa.mjs` y `scripts/opfs-worker-fixture.mjs`: un **Web Worker dedicado** utilizó `createSyncAccessHandle()`, `write()`, `flush()`, `close()`, `getFile()` y borró el archivo temporal tras verificar los 12 bytes. Sin lectura de fotos ni contenidos privados, ni llamadas a Drive.
- La cuota `10 GiB` del test corresponde al **origen vacío del runner de GitHub**, no al Samsung ni a un límite universal de HAVANA CLOUD. `persisted:false` en ese perfil no dice nada de la persistencia concedida en el teléfono.
- Ninguno de los diagnósticos se importa en la PWA instalada. **No se publicó ni descargó ningún video**; la producción permanece como estaba.
- La compatibilidad real en Safari y las pruebas HTTPS físicas son **pendientes**. El punto 16 se deja parcialmente documentado, no tachado.

## Cómo ir tachando

Al iniciar cada bloque de diez: verificar el estado real de `main`, inspeccionar contratos afectados, implementar el mínimo coherente con regresiones, pasar CI y actualizar casillas con evidencia objetiva (commit/test y prueba física cuando corresponda). **No marcar en verde** un punto que solo tiene diseño conceptual. Registrar bloqueadores con nombre y no inventar soluciones.

**Punto 12 comprobado en Samsung por HTTPS el 05/11/2026:** `secure`, `supported` y `rootAccessible` resultaron `true`. El modo privado no aparece indicado en la captura; fue una sesión de navegador móvil ordinaria aparente. **Siguiente acción física completada:** en la segunda captura, Samsung reportó `probe.success:true`, `written:58`, `read:58`, `exact:true`, `deleted:true`, `error:null`. La escritura/lectura/borrado real quedaron confirmados. La prueba aún no está hecha en la PWA productiva ni en iPhone. El test de CI anterior usó `http://127.0.0.1` (contexto seguro por excepción de loopback), que por sí solo no acreditaba HTTPS en el Samsung. Puntos 13–15 probados en Chromium real con 58 bytes, y Web Worker con 12 bytes; los puntos 16–20 siguen pendientes hasta ver Safari, cuota del dispositivo, persistencia y reproducción real. [Evidencia de diagnóstico previo](58-OPFS-BLOQUE-11-20-DIAGNOSTICO-AISLADO.md).

**Riesgos abiertos:** codec no reproducible, APIs OPFS específicas del dispositivo, falta de cuota, expulsión del navegador, límites de Range, archivos grandes en iPhone y acceso privado al cerrar sesión. No declararlos resueltos sin QA real.


### Registro de QA físico adicional — Samsung · 05/11/2026 21:14 (hora de captura)

- Origen HTTPS independiente; prueba opcional ejecutada por el propietario, **sin Drive ni datos privados**.
- Resultado exacto: `{"test":"hn-opfs-https-v1","inspection":null,"probe":{"success":true,"written":58,"read":58,"exact":true,"deleted":true,"error":null}}`.
- El resultado `inspection:null` en esta segunda ejecución es normal: se pulsó directamente el botón de prueba; la inspección del punto 12 ya se documentó con la primera captura.
- **Sin nuevos puntos marcados:** los 13–15 ya se habían tachado por Chromium real en CI. Esta prueba amplía su evidencia al Samsung físico, sin aumentar artificialmente el progreso **19/80**.
- **Siguiente bloque abierto:** persistencia, cuotas de origen real, Web Worker/compatibilidad iPhone y, después, reproducción con archivo de video sintético de prueba. No descargar ni modificar videos reales aún.


### Prueba de video sintético Samsung · resultado parcial (05/11/2026, 21:32–21:34)

- Video MP4 sintético de **4300 bytes** generado, almacenado en OPFS y verificado íntegramente: `created:true`, `stored:true`, `exact:true`, `error:null`.
- Salto en el elemento de video verificado a **2 segundos**: `seeked:true`, `seekPosition:2`.
- **Reproducción offline NO verificada:** `played:false`, `playedOffline:false`; tampoco se ejecutó borrado de esa copia (`deleted:false`). Icono Wi-Fi visible en capturas.
- El punto **19 permanece sin marcar** hasta confirmar reproducción efectiva y salto en Samsung; tampoco marcar el 20 (iPhone) ni puntos de descargas grandes.
- Próxima prueba física: conservar la pestaña, activar modo avión y apagar Wi-Fi; pulsar **Reproducir desde OPFS** y luego **Adelantar a 2 segundos**; enviar informe. Después eliminar la prueba.
- [Acta y evidencia](60-OPFS-VIDEO-SINTETICO-REPRODUCCION-SIN-INTERNET.md).


**Actualización de la prueba Samsung, 21:36:** se comprobó reproducción real de MP4 sintético desde OPFS en modo avión (`played:true`, `playedOffline:true`, `exact:true`, `error:null`), con Wi-Fi apagado y confirmación visible del reproductor. El salto de tiempo offline sigue pendiente en el mismo ensayo (`seeked:false`), aunque una prueba anterior había acreditado salto a 2 segundos con conexión. El punto 19 sigue abierto hasta ambas condiciones en la misma prueba. [Registro](60-OPFS-VIDEO-SINTETICO-REPRODUCCION-SIN-INTERNET.md).


**Cierre de punto 19, 21:39:** capturas físicas del Samsung muestran simultáneamente `played:true`, `playedOffline:true`, `seeked:true`, `seekPosition:2`, `exact:true`, `error:null`. Una tercera captura comprueba eliminación con `deleted:true` y `stored:false`. Se marca **19**; avance **20/80**. Falta probar iPhone (20), persistencia tras reinicio, videos de Google Drive y rangos. [Acta](60-OPFS-VIDEO-SINTETICO-REPRODUCCION-SIN-INTERNET.md).
