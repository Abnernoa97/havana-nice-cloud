# HAVANA CLOUD — Plan maestro nativo 49 puntos

Fecha: 2026-11-29 (México). Rama única: main. Base: dea2bf63af52c966754f3f070c9f18a0dfc523c3. Producción web: Worker 912 (respaldo 911). Última compilación Android exitosa #55, 1.1.16, 2026-11-10; 1.1.17/1.1.18 aún no validadas. El release GitHub anterior no se sobrescribe con una compilación no verificada.

## Reglas de arquitectura y publicación

- Paquetes acumulativos de 5–8 puntos. Un dueño por responsabilidad. Un motor de transporte compartido con políticas y colas lógicas separadas; una fuente de verdad para inventario offline nativo. No duplicar UI ni reescribir Media3.
- PWA/iPhone/escritorio conservan su motor actual. Android adopta módulos por capacidad versionada; sin doble escritor activo para las mismas copias. Mantener los originales de Drive, libros 3D, autenticación, cuentas, caché existente y costos de servidor. No reintroducir compresión 720p ni reactivar OPFS experimental.
- Antes de cada paquete: diff contra base, contrato de API y migración compatibles. Al cerrar: pruebas unitarias/integración, regresiones, compilación Android firmada, comparación de certificado/applicationId, instalación encima de la versión estable y prueba física. No publicar APK defectuosa ni pasar al siguiente paquete como validado si falla una puerta. Conservar artefacto anterior; no cambiar firma, borrar datos ni crear ramas. Una versión APK anterior no siempre se puede reinstalar sobre una superior: rollback de código con versionCode creciente.
- Publicación del servidor por separado y solo si es indispensable, después de validar compatibilidad con la APK anterior. No hacer deploy desde este documento. Versiones propuestas, no artefactos existentes.
- Offline: archivos privados persistentes, sin originales fotográficos masivos; video/audio por selección y cuota. Migrar mediante lectura verificada y escritura temporal/rename, comprobar cuenta, clave, revisión, tamaño y hash cuando exista; mantener fuente web intacta hasta aceptación explícita. Política de logout y revocación protege datos, sin prometer revocación instantánea sin conexión. WorkManager sujeto a Doze, cuotas, force-stop y restricciones Android. No afirmar sincronización ininterrumpida.

## Paquetes

### A · Cola y recuperación · APK 1.1.19 (propuesta)

- [ ] 1. Recuperar cola anterior sin borrar datos
- [ ] 2. Detectar origen inexistente
- [ ] 3. Resolver destino eliminado y conservar archivos confirmados en papelera
- [ ] 4. Aislar fallos por archivo
- [ ] 5. Cancelar solo pendientes seguros
- [ ] 6. Mostrar errores reales y resumen final
- [ ] 7. Diferenciar progreso confirmado, omitidos y cancelados
- [ ] 8. Reanudar sesiones persistentes sin duplicar originales

### B · Transferencia nativa · APK 1.1.20 (propuesta)

- [ ] 9. Bloques adaptativos alineados con Drive (1–8 MiB)
- [ ] 10. Concurrencia acotada de fotos
- [ ] 11. Concurrencia acotada de videos
- [ ] 12. Reintentos y tiempos de espera limitados por archivo
- [ ] 13. Reducir escrituras de progreso y notificaciones
- [ ] 14. Validar cierre normal, pérdida de red y reinicio

### C · Audio nativo: entrada y transferencia · APK 1.1.21 (propuesta)

- [ ] 15. Reutilizar motor de transferencia nativa
- [ ] 16. MP3 y M4A con MIME correcto
- [ ] 17. Máximo exacto 3 GB por archivo, cliente y servidor
- [ ] 18. Selector múltiple de audio
- [ ] 19. Transferencia de audio en segundo plano
- [ ] 20. Pantalla apagada y restricciones Android
- [ ] 21. Continuación al cerrar normalmente

### D · Audio nativo: recuperación y control · APK 1.1.22 (propuesta)

- [ ] 22. Cola lógica independiente de fotos/videos
- [ ] 23. Reanudar sesiones de audio
- [ ] 24. Notificaciones diferenciadas
- [ ] 25. Cancelación segura de pendientes
- [ ] 26. Bloques adaptativos reutilizados
- [ ] 27. Original sin compresión ni conversión
- [ ] 28. Reproducción y descarga de ambos formatos verificadas

### E · Robustez y compatibilidad · APK 1.1.23 (propuesta)

- [ ] 29. Recuperación WebView sin borrar almacenamiento
- [ ] 30. Permisos, navegación de confianza y descargas
- [ ] 31. Conservar cachés, cookies y datos de actualización
- [ ] 32. Verificar applicationId y certificado frente a APK estable
- [ ] 33. Depurar duplicaciones de cola y puentes
- [ ] 34. Compilación y regresión completa

### F · Offline nativo: cimientos y fotos · APK 1.1.24 (propuesta)

- [ ] 35. Almacenamiento privado persistente con temporales atómicos
- [ ] 36. Inventario SQLite/Room y versión de cada copia
- [ ] 37. Miniaturas nativas local-first
- [ ] 38. Previews fotográficas ligeras nativas
- [ ] 39. Migración incremental verificable de copias web sin borrarlas

### G · Offline nativo: sincronización · APK 1.1.25 (propuesta)

- [ ] 40. WorkManager para descargar en segundo plano
- [ ] 41. Wi-Fi configurable sin datos móviles por defecto
- [ ] 42. Recuperación tras reinicio con límites Android
- [ ] 43. Cuotas independientes y reserva de espacio
- [ ] 44. Integridad y sincronización incremental

### H · Offline nativo: medios y validación · APK 1.1.26 (propuesta)

- [ ] 45. Videos offline originales elegidos, separados de caché Media3
- [ ] 46. Audio offline MP3/M4A elegido, sin conversión
- [ ] 47. Autorización y privacidad offline, revocación en reconexión/logout
- [ ] 48. Retención real 24/48/72 h
- [ ] 49. Pruebas finales de migración, apertura, reproducción y convivencia PWA/nativo

## Registro de ejecución

- A: APK 1.1.19 compilada con éxito en #60 (intento 2), clave original verificada por hash; artefacto disponible, instalación y regresión física pendientes. Servidor 912 intacto.
- B: candidato 1.1.20 parcial: puntos 9, 12 y 13 implementados (bloques adaptativos, límite por petición, sin reenvío ambiguo, progreso limitado). 10–11 pendientes: falta reserva de capacidad por cuenta antes de habilitar concurrencia. 14 requiere dispositivo físico. No se afirma mejora de velocidad medida ni se habilita paralelismo inseguro.
- C–H: pendientes.
- Auditoría de separación existente: la lista de hashes y algunas expresiones aún corresponden a una base anterior (MP3 exclusivo, sin Books); reconciliar por diff explícito y preservar protección de archivos no autorizados. No saltar ni desactivar pruebas para conseguir una compilación verde.

- #61: Gradle y pruebas unitarias correctos, pero certificado generado no coincidió con el certificado original. APK no publicada ni entregada; se configura explícitamente el keystore de Secrets en Gradle, se conserva verificación estricta. El control web detectó inventario CSS histórico de 42 frente a 45 (3 hojas de Books); se actualiza el contrato sin tocar CSS ni retirar controles.

- 2026-11-30: 1.1.20 instalada por el propietario; firma y canal permanente android-current verificados. Paquete C fase 1: contrato de sesión directa AUDIO, validación de 3 GB y MP3/M4A en servidor, confirmación de identidad en Drive y registro idempotente aislado. Pendientes selector múltiple nativo, persistencia de sesión/cola, conexión al motor compartido y prueba física. No se publica servidor ni APK hasta completar y validar el paquete.

- Paquete C: APK 1.1.21 #64 y QA #884 exitosas; firma idéntica a 1.1.20, publicada en android-current con respaldo; Worker 929 publicado. Prueba física de audio todavía no informada.
- Paquete D candidato 1.1.22: conservación de resumen por categoría, persistencia durable de sesión/confirmación AUDIO, bloqueo conservador de reinicio si el último bloque es ambiguo y sesión vencida, un único dueño de notificación con etiquetas diferenciadas. Mantener cancelación por categoría y bloques adaptativos ya existentes. No afirmar recuperación automática de una sesión vencida ambigua ni reproducción verificada sin prueba física. Concurrencia 10–11 aún pendiente de reserva de cuota.

- Paquete D: APK 1.1.22 #65, QA #885 y publicación directa verificadas; conserva firma y respaldo 1.1.21. Pruebas físicas todavía pendientes.
- Paquete E candidato 1.1.23: recuperación acotada del renderizador WebView sin borrar cookies/cache/datos; restaura destinos del selector de ambas categorías tras recreación; permiso de notificaciones solicitado una sola vez; navegación principal HTTPS controlada, acciones de puentes condicionadas a página principal Cloud, URLs de descarga y reproductor limitadas a rutas originales del servidor. No se modifica OAuth backend, Media3, almacenamiento, cola o SW. La restricción de página principal no equivale a aislamiento por frame del puente JS. Verificar vinculación Google, descargas, reproducción y recuperación en dispositivo. Firma y publicación pendientes de CI.

- Paquete E: APK 1.1.23 #66, QA #886 y publicación directa verificadas; conserva firma y respaldo 1.1.22. Pruebas físicas todavía pendientes.
- Paquete F fase 1 (35–36): candidato 1.1.24 con propietario SQLite nativo y directorio privado filesDir, identidad cuenta/clave/revisión/tipo, límite de 15 MiB por copia, comprobación SHA-256 y longitud antes de rename, registro posterior, lectura verificada, piloto interno máximo 128 MiB y reserva de 128 MiB libres. Pruebas de identidad, truncado, hash y rutas. Todavía no se invoca desde WebView, no se importa ninguna foto y no se publica esta fase aislada. Pendientes 37–39: contrato origin-scoped, autorización/opt-in, revocación y logout, migración incremental y fallback, cuota conjunta sin duplicación masiva, comprobación física. PWA, Cache Storage, Media3 y servidor sin cambios.

- F fase 1: compilación #67 y QA #887 exitosas; no publicada. F fase 2: integración piloto 37–39 por mensajes WebView origin-scoped y main-frame, lectura nativa previa a Cache Storage exclusivamente tras verificar opt-in, snapshot y recibo web exactos; importación oportunista de cuerpos web existentes únicamente durante acceso autenticado, SHA-256, máximo 1 MiB por mensaje y 128 MiB piloto. Un IO serial, fallback web, limpieza explícita del piloto con logout/desactivar/liberar. Sin descargas nuevas, sin migración masiva ni eliminación de fuentes web; no se puede recuperar un catálogo o recibo IDB perdido aún. El acceso al piloto sigue dependiendo del catálogo autorizado por el código web; no es una autenticación offline nativa independiente. Si se limpia, el piloto queda bloqueado hasta recrear la WebView/actividad. Pendientes CI de integración, validación física y cuota/sincronización completa G; servidor y Media3 intactos.

- F: APK 1.1.24 #68, QA #890 y publicación directa verificadas; Worker optimizado activo, firma/respaldo 1.1.23. Prueba física del piloto no informada.
- G candidato 1.1.25 fase 1: WorkManager para reparar solo cuerpos derivados faltantes con recibo web válido, cola SQLite v2 no destructiva, máximo 32 trabajos y 8 por pasada, reintentos limitados, sockets/DNS ligados a Wi-Fi validado no medido, ajuste autoWifi existente, handshake con APK anteriores, catálogo ETag autenticado antes y después de la descarga, tamaño exacto y SHA-256 local, ticket impide commits después de cancelar. Respeta cuota piloto 128 MiB/reserva 128 MiB, no originales ni credenciales persistentes. No es aún sincronización masiva independiente; recibos/catálogo web siguen siendo necesarios, y fallback web puede solicitar la misma imagen mientras reparación piloto trabaja. La cuota configurable por biblioteca, inventario/sync nativo completo, reconciliación y pruebas físicas de reinicio/Doze siguen pendientes. No subir límite ni cambiar SW, Media3, Drive o Worker API. Publicación solo tras CI y revisión.

- G fase 2: #70 exitosa, firma original verificada por CI. Corrección explícita del contrato OkHttp DNS; se actualiza la prueba estática correspondiente. Ante presión de cuota, el propietario SQLite lee inventario completo antes de recuperar hasta 32 archivos privados huérfanos reconocidos con antigüedad de 24 h; no elimina copias referenciadas, archivos recientes, desconocidos ni enlaces simbólicos. Prueba unitaria de conservación incorporada. Pendiente CI del nuevo commit, cuotas configurables por biblioteca, reconciliación integral y pruebas físicas. No se publica APK ni servidor en este corte.

- G fase 2: auditoría #893 aprobada tras revisar los cuatro blobs Android autorizados; APK #71 y firma verificadas. G fase 3: migración SQLite v1/v2 a v3 sin pérdida de inventario; barrera de desactivación Wi-Fi persistente, cancelación de tickets en una transacción y gate en cola, recuperación y commit. Mantiene comportamiento inicial v2, solo solicitudes autenticadas/opt-in web, sin reactivar explícitamente un bloqueo duradero salvo ajuste habilitado. No afecta copias existentes. Pruebas de contrato añadidas; aún falta CI, cuota configurable, reconciliación integral y validación física.

- G fase 3: APK #72 y QA #894 exitosas. G fase 4: cuota privada única incluye bytes físicos y reserva de tickets pendientes; solo el ticket activo puede descontar su propia reserva durante descarga/commit. Importaciones y cola comparten el mismo gate; reserva libre 128 MiB y techo piloto 128 MiB sin aumento. Prueba unitaria de límites y overflow y contrato de cola. No equivale a cuotas configurables por biblioteca ni contabilidad conjunta con Cache Storage; estas siguen pendientes, igual que reconciliación integral y QA física. No se publica en este corte.

- G fase 4: APK #73 y QA #895 exitosas, firma confirmada. G fase 5: reparación de red no puede redefinir digest, tamaño, MIME ni identidad de una revisión que ya tenga recibo nativo, incluso si el cuerpo se perdió o está corrupto. Sin recibo nativo previo sigue el contrato de recibo web, catálogo y tamaño exacto; no hay digest histórico que comparar en ese caso. Se conserva fallback web y no se borra ninguna copia. Prueba de contrato añadida. Pendientes CI, validación física y reconciliación/cuotas completas; no publicar todavía.

- G piloto 1.1.25 publicado: APK #74, QA #896, release #8 correctos; firma original, versión anterior 1.1.24 respaldada; Worker 945 activo, rollback 937. Publicación de piloto, no cierre integral G. G fase 6 / candidato 1.1.26 (versionCode 28): una importación web verificada puede satisfacer únicamente su ticket exacto, acreditar su reserva y eliminarla en la misma transacción SQLite del recibo. Un recibo ya válido también libera su ticket; el worker no vuelve a confirmar ese trabajo. Sin cambio de esquema, fuentes web, límites, backend ni firma; pendiente CI, cuotas configurables, reconciliación general y QA física. No publicar este corte.

- Candidato 1.1.26: #75 compiló código y pruebas Kotlin; falló verificación porque workflow conservaba versión 1.1.25/27; QA #897 detectó la misma referencia estática. Se centraliza nombre/código en Gradle, script produce metadatos, CI comprueba identidad exacta y firma original, prueba regresiva exige no retroceder respecto al manifiesto publicado. No cambia lógica de aplicación ni publicación 1.1.25. Pendiente nueva CI.

- Candidato 1.1.26: APK #76 exitosa. QA #898: gate principal correcto; la regresión histórica de Media3 todavía exigía que el workflow repitiera el nombre versionado del APK local. Se reemplaza esa aserción obsoleta por el contrato de origen Gradle común, copia exacta, identidad y artefacto dinámico; se conservan todos los guards de video. No se recompila Android ni se publica; nueva QA pendiente.

- Candidato 1.1.26: APK #76 y QA #899 aprobadas. G fase 7: caducidad de 24h únicamente para tickets pendientes de reparación; SQLite elimina reservas vencidas al consultar cola, verificar ticket o capacidad. Un ticket expirado no autoriza commit tardío; nuevas solicitudes requieren el contrato web existente. Sin eliminar recibos/copias verificadas, sin cambiar retención multimedia, esquema, cuota piloto, backend ni firma. Pruebas de contrato añadidas; CI pendiente. No publicar todavía.

- G fase 7: APK #77 y QA #900 exitosas. G fase 8: propietario SQLite comparte verificación de archivo/recibo entre lectura, importación, admisión y ejecución de reparaciones; tamaño histórico incompatible o metadatos inválidos impiden descargar una revisión que no se puede confirmar. No elimina recibos ni cuerpos; fallback web intacto. Resolución de archivos privados rechaza enlaces simbólicos incluso dentro del directorio. Prueba unitaria de alias y contrato de preflight. Sin cambiar esquema, cuota piloto, PWA, backend ni firma. Pendientes CI, cuotas independientes configurables, reconciliación integral y pruebas físicas. No publicar este corte.

- G fase 8: APK #78 y QA #901 aprobadas. G fase 9: límite adicional de fotos nativas configurable 32/64/128 MiB dentro de Perfil, por mensajes origin-scoped y detección por respuesta válida; APK anterior/PWA conservan el control existente. SQLite v4 añade columna no destructiva con default 128 MiB; una reducción invalida reservas pendientes, nunca elimina fotos existentes ni cambia su lectura; bloquea escrituras por encima del límite. Reserva libre 128 MiB y techo piloto intactos. Pruebas de capacidad, migración y contrato. Falta CI, publicación web coordinada con APK, validación física, cuota conjunta y medios adicionales. No publicar este corte.

- G fase 9: APK #79 y QA #902 aprobadas. G fase 10: cuota nativa muestra bytes físicos y reservas reales al abrir Perfil y confirmar ajuste; ambos contadores provienen del mismo propietario SQLite y se reutilizan en admisión. Lectura de directorio fallida no representa cero; respuesta antigua sin estadísticas compatible, reintento acotado solo si puente ocupado. No se cuentan como fotos verificadas ni como total de la PWA; no hay escaneo hash global o sincronización independiente. Sin migración adicional, eliminación de copias o cambio de servidor. Pendiente CI, publicación coordinada, reconciliación integral y pruebas físicas.

- 1.1.26 acumulativa publicada: APK #80, QA #903, release #9 y Worker 952 activos; 1.1.25 respaldada, firma original verificada. QA física no informada; G conserva limitaciones de catálogo/recibos web y reconciliación integral pendiente. H comienza como implementación preparatoria, no validación ni cierre de G. Candidato 1.1.27 (versionCode 29): extrae primitiva común NativeOfflineFiles para streaming acotado, tamaño exacto, SHA-256, cancelación, fsync y comprobación previa a rename; fotos conservan sufijo, límite e inventario y usan esta misma primitiva. Hash sin digest remoto identifica solo cuerpo local; selección/autorización/descarga/inventario de originales audio/video aún no habilitados. Media3, OPFS, PWA, servidor y datos existentes sin modificaciones. Pruebas unitarias de escritura exacta/cancelación y contrato actualizadas; no publicar esta fase.

- H fase 1: APK #81 y QA #904 aprobadas. H fase 2: SQLite v5 añade recibos de originales en el mismo propietario, sin modificar tablas fotográficas ni crear otra base. Identidad original incluye biblioteca, cuenta, clave, remoteId, revisión, MIME, tamaño y digest remoto cuando existe; reutiliza política MP3/M4A 3 GB. Video no usa límite fotográfico. No acepta registros en papelera, revisión vacía, tipo incompatible ni hash inválido. Aún sin admisión de solicitudes, cuota de originales, descarga, reproducción o autorización persistente. Tablas vacías en esta fase. Pruebas unitarias de identidad y tipos y contrato de migración; CI pendiente. 1.1.26 publicada intacta.

- H fase 2: APK #82 y QA #905 aprobadas. H fase 3: SQLite v6 agrega políticas independientes originales (512 MiB/2/5 GiB, default 2 GiB; retención 24/48/72h, default 48h) y leases durables limitados a 8. NativeOriginalInventory es delegado del mismo propietario/monitor, reserva volumen compartido con fotos y cuenta bytes físicos incluso temporales. Escribe en directorios privados separados de Media3; streaming fuera del monitor, revalidación del llamador antes del commit, ticket exacto y recibo/lease atómicos; caducidad al commit, poda de recibos/cuerpos vencidos, cancelación y revocación local. Todavía NO se invoca desde UI ni worker: falta autenticación real de catálogos, selección, recuperación de descargas, reproducción, disparadores de limpieza/revocación y QA física. No habilitar originales hasta completar estos contratos. No cambiar backend, PWA, firma ni publicar este corte. Pruebas unitarias de capacidad/tiempo y regresiones de contrato incluidas; CI pendiente.

- H fase 3: APK #83 y QA #906 aprobadas. H fase 4: transporte Wi-Fi autenticado compartido con reparación de fotos (sockets y DNS ligados a red no medida, sin redirects), trabajador WorkManager de un original seleccionado, recupera lease exacto, valida catálogo actual y la misma sesión antes y después, exige respuesta completa 200/MIME/tamaño/digest, streaming sin conversión. Audio usa su catálogo independiente; no usa ETag de fotos. Trabajo persistente guarda metadatos y hash de sesión, no cookie; notificación separada, cancelación y reintentos limitados. Nuevo mensaje nativo origin/main-frame para seleccionar uno; clear/logout existente cancela trabajo y revoca originales. Aún falta interfaz de selección/estado, lectura/reproducción autorizada, revalidación de copias en reconexión, limpieza periódica, prueba física. No habilitar/publish todavía; sin cambios backend/PWA/Media3/firma. CI pendiente.

- H fase 4: APK #84 y QA #907 aprobadas. H fase 5: migración SQLite v7 aditiva, generación revocable de trabajo persistida para impedir reinicio después de cancelar/liberar/logout; worker revalida antes de reservar, cancela leases exactos, mantiene copias al cancelar; poda al abrir perfil y reanudar app. Perfil nativo reutiliza el dispatcher origin/main-frame y expone selección individual por nombre (video catálogo actual, audio consultado al elegir sección), configuración de cuota/retención de nuevas copias, estado WorkManager real, cancelación y refresco. Compatibilidad por respuesta de capacidad válida, no cambia PWA anterior ni su motor; no publica este bloque. Pendientes reproducción local autorizada de ambos formatos, revalidación de copias en reconexión, poda periódica/huérfanos, pruebas físicas y auditoría integral. CI pendiente.

- H fase 5: QA #908 aprobó 310 regresiones y el job extendido, pero falló la auditoría React por importación interna offline→audio/mp3-upload. Se extrae exclusivamente DTO/lector autenticado del catálogo a src/services/audio-catalog.ts, con reexport compatible desde mp3-upload; ambos consumidores comparten la misma función, sin duplicación ni excepciones al auditor. Perfil consulta uso y estado secuencialmente para respetar el puente single-flight. Prueba de identidad del lector compartido y contrato de dependencia, nueva QA pendiente. No modifica Android, no publica y no declara concluida reproducción/revocación/limpieza.

- H fase 5: APK #85 y QA corregida #909 aprobadas. H fase 6: SQLite v8 añade nombre y huella de sesión a recibos originales; copias de candidatos sin prueba de sesión expiran, fotos intactas. Perfil lista recibos vigentes de la sesión y ofrece reproducción local sin catálogo remoto de audio; en abrir verifica SHA/tamaño y recibo exacto, y cuando hay conexión validada vuelve a cotejar catálogo autenticado con el mismo matcher de descargas. El reproductor Media3 existente recibe una concesión aleatoria de un solo uso de 30 s, usa FileDataSource privada sin caché temporal; WebView no recibe ruta ni token. Cambio de sesión, caducidad o red validada cierran reproductor local; reabrir con internet exige catálogo vigente. Al salir de actividad finaliza modo local; no promete audio en segundo plano. Revocación remota mientras desconectado no puede ser instantánea. Pendientes poda periódica/huérfanos, reconciliación global en reconexión, regresión física ambos formatos y auditoría integral. No publicar todavía. CI pendiente.

- H fase 6: APK #86 y QA #910 aprobadas. H fase 7: mantenimiento periódico WorkManager cada hora (ventana Android no exacta), poda de vencidos incluso offline y hasta 32 huérfanos originales/temporales reconocidos de 24 h únicamente sin escritor activo ni recibo; conexión recuperada con callback de actividad registrado/desregistrado y trabajo único, sin servicio permanente. Catálogo autenticado completo por biblioteca compartido con descarga y apertura, rechaza duplicados/forma inválida; ausencia de clave o identidad diferente autoriza revocar solo recibos del snapshot exacto por sesión, nombre físico y fecha verificada; registro no interpretable o error de red conserva copia, 401/403 revoca snapshot únicamente si sigue misma sesión/red. No descarga contenido ni elimina fuentes Drive/Media3. Reconciliación remota no sustituye comprobación SHA al abrir. Nueva prueba pura de evidencia/huérfanos y contrato de mantenimiento. Pendientes CI, auditoría final, migración/pruebas físicas de ambos formatos, B y G. Retención configurable afecta nuevas copias, vencimiento bloquea acceso al instante en apertura/reproductor; liberación física depende de ejecución Android. No publicar todavía.

- H fase 7: APK #87 y QA #911 exitosas. Auditoría acumulada H: se cierra reparación de originales corruptos del mismo tamaño (verificación real fuera del monitor, recibo anterior exacto conservado hasta commit y digest histórico protegido) y se evita que respuesta 401/403 de una sesión antigua revoque copias nuevas (snapshot exacto, misma red y sesión). Se elimina método de revocación individual sustituido por snapshot. Prueba SQLite real de las sentencias embebidas de migración v1–v7 a v8, conservación de recibos y ajustes foto, expiración de copias sin sesión y constraints; no equivale a prueba Android física. CI pendiente. El paquete H queda candidato final si estos controles pasan; siguen pendientes instalación física, reproducción real MP3/M4A/video, escenarios de pérdida de red/reinicio/Doze y los puntos B/G no certificados. No publicar con CI pendiente.

- Incidencia física 1.1.27 (30-nov): el usuario no logra abrir la app tras actualizar. Revisión localiza un defecto concreto: MainActivity construía NativeOriginalReconnect(this) como propiedad, antes de Activity.attach(), accediendo prematuramente a applicationContext/getSystemService. Corrección de raíz: propiedad nullable y creación exclusiva tras super.onStart(), fallo del observador opcional aislado del arranque, cierre seguro y callback protegido. Sin tocar base SQLite v8, archivos, caché, PWA, firma ni almacenamiento remoto. Nueva versión 1.1.28 code30 para actualizar encima de 1.1.27, no downgrade. Añadida regresión de orden de ciclo de vida; causa exacta del dispositivo aún no confirmada por logcat y prueba física pendiente. CI pendiente; no publicar hasta éxito.

- 30-nov-2026, 10:58 CDMX: 1.1.28 (code 30), build #89, QA #913 y publicación #11 aprobadas. El propietario confirma físicamente las cinco pruebas: cerrar/reabrir, conservación de fotografías almacenadas, reproducción normal de video, reproducción normal de audio y acceso a Perfil/offline. Arranque recuperado frente a 1.1.27; nueva base de estabilidad general confirmada. APK SHA-256 1b6415ca9659828afa485f7a1aa00e879c2a4b7f9c6e5089624290c74e5a511d. Worker 962 permanece activo. No equivale a validación de descarga/reproducción de originales sin conexión, caducidad, revocación, pérdida de red, reinicio ni cierre íntegro de B/G/H49; esos escenarios siguen pendientes. Sin cambio de código ni nueva publicación.

- Paquete I, fase motor 1 (prioridad explícita: primero funcionamiento nativo, después interfaz): auditoría confirma que Smart Offline Sync solo escribe Cache Storage/IDB, importación Android era oportunista al abrir imágenes, y Wi-Fi auto dependía de navigator.connection.type ausente en WebView; además clear bloqueaba puente hasta reinicio. Se usa política Android validada/no medida a través del puente existente, se restablece preparación solo con nueva autorización /api/auth/status, sesión y generación intactas, y se integra migración incremental de recibos web vigentes al coordinador Smart Offline Sync incluso cuando las fotos web ya están completas. Lotes de 32 comprobados y hasta 64 nuevas copias por pasada, respetando cuota 128 MiB y límite puente 1 MiB; no descarga duplicada de red, no elimina copias web ni originales, no cambia interfaz. Etapa transitoria: falta convertir inventario nativo en autoridad primaria y unificar videos comprimidos/OPFS, audio y cuota general. No se declara motor completo ni se publica sin CI y prueba física. 1.1.28 protegida.

- 30-nov, 11:18 CDMX: el propietario confirma que miniaturas/fotografías funcionan correctamente y ordena NO modificarlas. APK candidata #90 aprobada pero QA #914 rechazada por presupuesto JS gzip. Se retira íntegramente el candidato no publicado 450a259 (restauración exacta del árbol estable 40f4c67 excepto este registro). No se cambia la app instalada ni se borran archivos. Nuevo alcance I: solo motor video/audio, identidad exacta de copia, estado coherente, catálogo completo sin límite artificial, sesión estable y reutilización de derivados comprimidos; interfaz definitiva después. Captura: 364.7 MB ocupados, 0 reservados, solo 16.9 MB visible, misma copia ofrecida para guardar nuevamente. No se presume que 347.7 MB sean reproducibles: deben verificarse.

- I video/audio motor: se detecta que /api/auth/status rota cookie v1 en cada consulta y desautoriza recibos offline anteriores. Se conserva cookie válida salvo últimos siete días, sin cambiar verificación/login/logout. Nueva inspección nativa exacta por identidad, hasta 20 selecciones, y recuperación explícita de copia anterior intacta con catálogo actual, SHA y generación exactos, sin redescarga ni extensión de retención. No toca lógica de fotografías. Pendiente integrar selector, tests y validación; no publicar.

- I video/audio motor: selector ahora consulta por página de 20 al inventario exacto; sin corte fijo de 50, un único estado por archivo (reproducir/recuperar/guardar/no compatible). No se habilita guardar sin respuesta comprobada. APK anterior conserva acceso a copias listadas y requiere actualización para la nueva inspección. Se añadieron contratos de identidad, recuperación y renovación de sesión. No se modificó interfaz de fotos ni compresión OPFS; limpieza visual final y transferencia comprimida pendientes. No publicar sin QA y build exactos.

- I video motor fase 2A: tras corregir cierre JSX detectado por QA #917, se prepara reutilización segura de derivados secundarios. El registro antiguo OPFS solo identificaba sourceKey/tamaño; no prueba revisión original. Nuevas compresiones conservan prueba exacta de cuenta/ID/revisión/tamaño/checksum del original desde el comienzo, Worker coteja al iniciar y finalizar, y registra SHA-256 remoto si Google lo proporciona. Ruta actual admite solicitud nativa estricta x-hn-native-copy solo con prueba vigente y digest válido; ningún archivo legado se etiqueta automáticamente como vigente ni se elimina. Compatibilidad de descarga PWA preservada. Tests sintéticos de rechazo de legado/revisión/digest y colisión. Falta consumir manifiesto desde Android, inventario variante comprimida y reproducción Media3; no se afirma ahorro real todavía. No publicación ni modificación de fotos.

- I video fase 2B: QA #919 aprobó procedencia comprimida. Se añade manifiesto autenticado de una copia por sourceKey, sin descargar media ni exponer cuenta secundaria/credenciales; ruta nativa fija SHA-256 de la variante elegida y rechaza cambio entre manifiesto y transferencia. Android resuelve manifiesto con mismo origen, sesión, red, límite 16 KiB y valida identidad primaria exacta/tamaño reducido/digest. Pruebas sintéticas Worker y JUnit de aceptación/rechazo. Aún no se conecta a escritura ni reproducción (requiere distinguir identidad primaria y bytes de variante en inventario, sin otra base ni caché). No se publica ni se alteran fotos o archivos existentes.

- I fase 2C: alcance confirmado: Drive principal → compresión existente → Drive secundario TV Sony → Smart Offline Sync → galería habitual. Mismo inventario y WorkManager, un recibo por identidad primaria, bytes/mime/SHA reales del cuerpo WebM, reserva de tamaño comprimido, revalidación de manifiesto antes de commit. Migración SQLite v9 aditiva de 3 columnas SOLO original_copies, sin tocar tablas/lógica de fotos; preserva recibos anteriores. Video sin derivado probado no descarga original pesado; audio original. Pruebas SQLite v1–8 a v9 ampliadas. Falta lote Smart Offline Sync, apertura galería y legado sin procedencia. Sin publicación.

- I fase 2D: apertura de video desde la galería habitual, solo en modo sin conexión con offline activado y APK compatible. Reutiliza original-play y grant privado, identidad primaria exacta. Ante ausencia confirmada conserva el camino OPFS/Media3 anterior, sin abrir un segundo reproductor ante resultado incierto. Sin cambios visuales ni de fotos. Falta lote automático, migración segura de legado y comprobar funcionamiento real. No publicar.

- I fase 2E: se conecta sincronización masiva de derivados elegibles al coordinador Smart Offline Sync existente (incluido caso fotos ya preparadas). No modifica engine.ts/fotos ni su writer; callback tras catálogo vigente. Un solo WorkManager/cola, catálogo primario y secundario por pasada, manifiesto por video, recibos válidos omitidos, transferencias seriales con cuota/espacio, límite de 45 min por pasada, cancelación y checkpoint por recibos. No original pesado ni segundo cache. Legado sin prueba/digest no se promociona; pendiente compatibilidad de los derivados históricos, pausa/reanudación integrada y pruebas físicas. Sin publicar. QA #921 aprobada, siguientes gates pendientes.

- I fase 2F: APK #97 y QA #923 aprobadas. Compatibilidad con registros históricos de TV Sony: solo candidatos registrados por sourceKey y tamaño; manifiesto comprueba revisión actual anterior a creación del derivado, metadatos remotos id/tamaño/WebM/no papelera/SHA256 y creación/modificación anteriores al registro. Se distingue provenance legacy-registered; no se afirma prueba exacta del contenido original en compresión histórica ni se escribe una procedencia retrospectiva. Android conserva la marca en resolución y revalidación. No se descarga original, no se elimina ni recomprime automáticamente; registros ambiguos permanecen intactos y fuera del lote nativo. Prueba sintética de casos válidos y rechazados. Pendiente confirmar cuántos registros reales cumplen; no publicado.

- I fase 2G: #98 y QA #924 aprobadas. Se une el estado real del trabajo WorkManager al coordinador existente: mismo job al reabrir/reanudar una sincronización activa; no duplica ni cancela audio. Pausa por ID exacto y etiqueta video, invalida reserva/generación sin borrar copias verificadas. Estado final distingue completo, parcial, pausado y no confirmado; progreso usa área existente sin nuevos paneles ni contadores de foto. Foreground se inicia una vez por lote. Pruebas de contrato añadidas. Falta QA/build y prueba física; retención original y legado aún deben verificarse, sin publicación.

- I fase 2H: #99/QA #925 aprobadas. Persistencia de derivados comprimidos sin caducidad periódica 24–72h, conserva cuota, sesión, revocación por catálogo y liberación explícita; originales/audio mantienen retención anterior. Fallo de verificación al abrir expira solo recibo exacto para reparación en siguiente sincronización, sin invalidar reemplazos concurrentes. Sin modificar fotos. Pendiente QA, prueba física, liberación/reinicio y detección Wi-Fi nativa. Sin publicación.

- I fase 2I: QA #926 aprobada. Recuperación de video tras liberación: solo clear confirmado y nuevo catálogo autenticado nativo Wi-Fi pueden reabrir transferencia/reproducción/estado/pausa de video, sin reabrir barrera del piloto de fotos. Generación/sesión/red verificadas, no se reutiliza respuesta anterior. Detección Wi-Fi nativa para videos: si navegador desconoce Wi-Fi, coordinador existente ejecuta solo video; engine y preparación fotos intactos. Cliente HTTP lazily initialized para consulta local sin creación innecesaria. Pendiente QA/build y prueba física. No publicación.

- I fase 2I corrección QA: APK #101 aprobada, QA #927 falló tres contratos de fuente (firma del coordinador, llamada Wi-Fi y secuencia clear/epoch). Se conserva explícitamente la llamada original de fotos cuando navegador confirma Wi-Fi, ruta solo video cuando confirma exclusivamente Android. Se actualizan contratos históricos a la firma vigente y se refuerzan verificación de catálogo, no ejecución del escritor de fotos, enfriamiento y barrera clear confirmada/generación exacta. No se desactivan pruebas ni cambia engine de fotos. Pendiente resultado nuevo gate. Sin publicación.

- 30-nov 12:51 CDMX: propietario ordena congelar desarrollo y probar físicamente antes de más cambios. QA #928 y APK #101 aprobadas. Candidato I-1 versión 1.1.29 code31: solo incremento de versión con mismo paquete/firma, sin nuevas funciones. Pendiente build firmado, QA exacta, verificación Worker compatible y publicación explícita; 1.1.28 sigue disponible. Pruebas físicas: arranque/fotos existentes, sincronización comprimidos TV Sony, reproducción galería sin red, pausa y continuidad. No limpiar interfaz ni ampliar alcance hasta revisión del propietario.


## PUNTO DE REANUDACIÓN — 30 de noviembre de 2026, 13:41 CDMX

**Estado vigente:** paquete I-1 publicado, desarrollo congelado durante pruebas físicas. Este bloque prevalece sobre los estados históricos pendientes de publicación.

- APK 1.1.29 (versionCode 31, paquete com.havananice.cloud), compilación [#102](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/46489037615), auditoría [#929](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/46489037816) y publicación [#12](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/46496334531) aprobadas. Código probado: 7c222865f7d1482aff669ddf314be3718836ed16. Worker 980 activo al 100 %, versión 3c017ab5-1eac-4bb1-a26f-779b1d2ca6c5, compilado desde ese commit. APK 1.1.28 conservada como previous, firma original verificada.
- Descarga oficial: https://github.com/Abnernoa97/havana-nice-cloud/releases/download/android-current/HAVANA-NICE-CLOUD-latest.apk
- **PRUEBA 1: 6/6 APROBADA POR EL PROPIETARIO** (13:39 CDMX): apertura normal, miniaturas rápidas, abrir fotografías, reproducir video con internet, fotografías disponibles en modo avión, cerrar y reabrir sin conexión. Confirmación textual: «Las seis pruebas de estabilidad de HAVANA CLOUD 1.1.29 funcionan correctamente.»
- **PRUEBA 2: PENDIENTE DE RESULTADOS.** Conectar Wi-Fi, Perfil → Smart Offline Sync → SINCRONIZAR AHORA. Observar progreso real de videos y enviar captura. No usar Guardar individual ni apartado OPFS. No borrar caché, no liberar copias, no desinstalar. Todavía no se ha confirmado cuántos derivados históricos de TV Sony son elegibles ni su descarga y reproducción físicas.
- Después de prueba 2: validar reproducción de videos sincronizados desde la galería en modo avión, continuidad tras pausa y reapertura. Solo avanzar una prueba a la vez. Registrar resultados reales antes de cambiar código.
- Alcance y lógica obligatorios: conservar fotos/miniaturas; Google Drive principal → compresión existente → TV Sony → Smart Offline Sync → almacenamiento nativo → galería habitual. Sin descargas masivas de originales pesados. No agregar sistemas, pantallas, parches ni nuevas funciones. Limpieza visual y eliminación de mecanismos redundantes pendientes, después de validar motor. No publicar otra APK hasta detectar y aislar necesidades concretas con el propietario.
- Reanudar desde este bloque en cualquier chat que tenga acceso a este repositorio. Leer main y verificar estado real antes de actuar. No confundir HAVANA CLOUD con HAVANA NICE V2. Historial de chats no es la fuente de verdad: código, plan maestro, manifiesto de publicación y pruebas del propietario sí.

- 30-nov 13:47 CDMX: propietario solicita organización inmediata antes de seguir pruebas: un botón para sincronizar todos los videos, no lista individual. Captura 1.1.29 reconoce 956 archivos, dos recibos recuperables (347.7 y 16.9 MB), 364.7 MB físicos, cero reserva, sin transferencia; NO confirma prueba 2 ni descarga comprimida. Cambio acotado web UI: Android compatible usa botón general SINCRONIZAR FOTOS Y VIDEOS, resumen video/cuota sin buscador/paginación/reproducción/retención temporal, sin segundo botón OPFS de descarga. Preparación/compresión TV Sony preservada en desplegable, PWA/APK anterior conservan ruta previa; audio mantiene sus controles, fotos/motor nativo sin cambios. Sin borrar datos ni nueva APK. Pendiente QA y publicación web compatible, luego repetir prueba 2.

## PUNTO DE REANUDACIÓN — 30-nov-2026 14:36 CDMX

- Interfaz unificada publicada: QA #930 aprobada, Worker 982 (392b8fc1-0062-45f2-8d91-546a26b6efde), 100%, deployment 043e2e5e-7e41-49f5-a615-bfc396fc6402; build 9c49f341-e9ec-4d3a-9b83-e6ed7576797f, commit caf800f6a6558f5d5a16aa12cc1f0e19208983cd. Siete bindings y runtime idénticos a Worker 980, respaldo de rollback. APK 1.1.29 sin recompilar.
- Prueba 1: 6/6 confirmada. Prueba 2 aún no realizada: cerrar y reabrir app con Wi-Fi, Perfil → Smart Offline Sync → SINCRONIZAR FOTOS Y VIDEOS. Captura de progreso o resultado. Confirmar interfaz compacta, número de derivados disponibles, descargas y reproducción offline desde galería. No confundir 956 videos originales reconocidos con 956 comprimidos elegibles. No borrar caché ni datos, no usar compresión o descarga manual OPFS para esta prueba. Sin nuevas funciones hasta resultados físicos. Foto y audio preservados; compresión TV Sony sigue desplegable.


## INCIDENCIA PRIORITARIA P0 — 30-nov-2026 20:35 CDMX · SUBIDA NATIVA

**Reportada por el propietario; no declarada resuelta.** Captura de HAVANA CLOUD Android: «Subiendo · 3/6», 49 %, 199.2 MB / 399.8 MB del lote, error visible `Software caused connection abort`. En la misma captura algunas portadas están temporalmente grises. Este error corresponde a **subida nativa del dispositivo hacia Drive**, no prueba fallo del nuevo botón Smart Offline Sync que descarga derivados comprimidos desde TV Sony. El contador 49 % incluye bytes enviados en vuelo, no necesariamente confirmados por Drive. No hay logcat ni estado posterior del worker: no se puede afirmar todavía si la cola reanudó, si el servicio remoto recibió el último fragmento, ni la causa de cierre de socket.

**Auditoría de código en main:** `UploadWorker.kt` usa sesión resumible, `queryResumeStatus` en intentos con sesión persistente, persistencia de `remoteId` antes del registro, reintento de WorkManager para pendientes y fragmentos adaptativos de 1–8 MiB. `UriChunkRequestBody.kt` es one-shot deliberadamente para no duplicar bloques ambiguos; `UploadStore.kt` distingue progreso visual `inFlightBytes` de bytes confirmados. Actualmente un IOException puede mostrar literalmente `error.message` en el banner, incluso mientras WorkManager conserva pendientes y hará un nuevo intento. No introducir reenvíos ciegos, paralelismo improvisado ni una segunda cola.

**Orden operativo inmediato (antes de estética u otros paquetes):**
1. Determinar mediante estado de cola/diagnóstico si 3/6 se reanudó y qué bytes están **confirmados** después del aborto. Correlacionar evento de error de socket, intento/reprogramación WorkManager, sesión Drive y respuesta `308 Range`; no imprimir cookies ni URLs de sesión.
2. Corregir causa demostrada si persiste: recuperación en pérdida de Wi-Fi/datos, backoff y continuidad en 1–8 MiB conservando la misma sesión, bajo prueba de red abortada tras envío parcial y de último bloque ambiguo. Prohibido resetear progreso confirmado o subir por segunda vez un `remoteId` válido; conservar garantía especial de AUDIO.
3. Presentar mensaje entendible de conexión/reintento (y estado de espera) sin tratar una interrupción transitoria como fallo terminal, después de garantizar la continuidad real; al recuperar, retirar error sin perder el progreso confirmado.
4. Verificar lote real comparable (seis archivos, cerca de 400 MB): avance completo 6/6, registro de todos los objetos, sin duplicados, cierre/reapertura, cambio de conexión, pantalla apagada, espacio libre, Android WorkManager/Doze y retorno a la galería. Registrar tiempos y fallos reales, no estimados.
5. Comprobar portadas grises **por separado**: comparar navegación en reposo vs durante subida; no modificar fotos/miniaturas que aprobaron 6/6 hasta demostrar una regresión.

**Después de P0:** repetir prueba física del botón único **SINCRONIZAR FOTOS Y VIDEOS**: inventario exacto de derivados elegibles de TV Sony, transferencia comprobada, apertura desde galería en modo avión, pausa/reanudación y nueva sesión; nunca equiparar 956 originales detectados con 956 copias comprimidas disponibles. Después, QA física de AUDIO y limpieza visual/funcional, y las compuertas pendientes de CSS/React/Offline y seguridad. **Se preservan** las fotografías estables, Google Drive, firma Android, APK 1.1.29, Worker actualmente desplegado y datos de usuario. Esta anotación de prioridad no modifica código, no despliega Worker, no compila APK y no certifica pruebas de dispositivo.

**PUNTO DE REANUDACIÓN:** antes de nuevo desarrollo, verificar `main`, versión Android instalada y estado de la cola tras el error; atender P0 subida. Mantener el protocolo de una modificación consolidada, pruebas y publicación in-place cuando exista causa y QA. No desinstalar, borrar datos/caché ni cancelar la transferencia ambigua para diagnosticarla.


## P0 · CUOTA DE LECTURAS CLOUDFLARE — 1-dic-2026 22:54 CDMX

Incidencia real: 82/88, 415.3/653.7 MB, HTTP 503 accounts daily_quota, archivo remoto pendiente de registro. Métricas UTC 2-dic: 5,585,644 lecturas y 4,512 escrituras del namespace productivo GoogleAccountStore (5M/100k gratuitas). No reiniciar ni borrar cola/caché. El contador de bytes no acredita todos los archivos. Prioridad anterior de recuperación de subidas sigue vigente.

**Candidato P0-A (sin desplegar):** consultas puntuales por clave de carpeta en dos rutas de admisión; validación de cuenta por clave en registro visual, conservando igualdad de id/email; actualizaciones incrementales de catálogo nativo agrupadas a 15 s y actualización inmediata al completar/interrumpir con registros pendientes. Sin cambios a Android, OAuth, formato de datos, endpoints públicos, Audio ni cola persistente. Pruebas de regresión del observador actualizadas para agrupación y finalización. No retirar fallback de índice remoto: sync Drive escribe algunos registros sin índice, requiere auditoría/migración verificable y compatibilidad de papelera. No ejecutar escaneo/migración masiva durante cuota agotada.

**Puerta de publicación:** CI completo y versión candidata de Worker sin activar; verificar bindings y rollback, probar lote y recuperación sin duplicados tras reset UTC, medir lecturas por operación y por lote. No afirmar reducción real hasta medir. P0-B: cerrar cobertura del índice remoto y limitar reintentos por cuota; P0-C: evaluar sincronización delta. No nuevas APK ni otras funciones durante P0.


### P0-A · QA y cancelación (1-dic 23:17 CDMX)

QA #931 completada con éxito, commit f7df3fd689c081c06f309dbcdc9ae898d517da3d. Cloudflare build d4a9642b-f022-42ba-88ec-cbda6e1becb6 éxito, Worker 983 candidato 43befed2-282f-4f0b-be96-936a666aac79. Comparación de siete bindings, namespace SQLite y runtime coincidente con producción 982 (392b8fc1-0062-45f2-8d91-546a26b6efde). No activado aún; consolidar P0-A y ajuste de estado en una única publicación tras QA.

El propietario canceló pendientes. Captura: 89/89, 63%, 415.3/659.2 MB, 7 omitidos/cancelados, registro pendiente, biblioteca local. En APK 1.1.29 cancelQueued conserva remoteId, sesiones iniciadas y transferencias ambiguas; UploadWorker comprueba remoteId persistido antes de iniciar sesión, registra sin retransmitir y marca DONE únicamente tras respuesta exitosa. No se verificó el archivo físico ni la cola individual en dispositivo. El ajuste PWA distingue el mensaje nativo exacto de registro pendiente y oculta barra de bytes solo cuando done + skipped acredita exactamente un pendiente. Con otros pendientes conserva progreso; no cambia transporte, cancelación, notificación nativa ni estado de cola. Prueba de clasificación extraída del código con caso 89/89, 7 cancelados, fallo de socket, estado terminado y APK sin contador done. Mantener originales y no repetir lote. Siguiente puerta: QA del candidato consolidado, confirmar mismo runtime y rollback 982, y medir tras el reset UTC. Índice remoto y límite de reintentos aún no resueltos.


### Drime · vinculación privada directa (2-dic)
El propietario solicitó integrar la cuenta directamente en HAVANA CLOUD, sin otro login ni aplicación pública. Worker havana-drime: workers.dev y previews deshabilitados; cron eliminado. La arquitectura aprobada utiliza RPC de servicio interno DRIME_STORAGE y el secreto DRIME_API_TOKEN que ya existe, sin usar la clave del puente publicada en el chat. Este corte conecta la cuenta para consultar la cuota desde el perfil autenticado, sin consumir lecturas del catálogo Google ni modificar datos/Android. No se contabiliza Drime como capacidad de subida utilizable hasta incorporar asignación, registro, lectura, borrado, movimientos, caché y reintentos multi-proveedor. No hay aún confirmación de la respuesta real del proveedor. No se declara integrada la galería ni se publica sin QA y comprobación del binding. Código del servicio privado versionado en integrations/drime/worker.mjs.


### Drime · ubicación en perfil (2-dic)
El propietario indicó integrar Drime dentro del acordeón existente «Almacenamiento por cuenta». Se trasladó su fila al inicio de galaxyAccountsCard para verla junto con las 16 cuentas Google Drive, sin sección adicional, sin modificar el recuento de autorizaciones Google ni el total de capacidad de subida. Conserva la consulta privada y el estado pendiente hasta respuesta real. Sin cambios nativos ni del backend en este ajuste visual. QA 933 del corte anterior exitosa; nueva QA requerida antes de publicar.


### Drime · transporte (2-dic)
Worker 986 (7fc93ed5-5952-4f7b-8632-4542e5a2bb5b), QA 934, activado al 100%, rollback 982. Namespace y 7 bindings previos conservados; RPC DRIME_STORAGE privado añadido. Telemetría sin solicitudes reales de /api/storage/drime durante la comprobación inicial. Nuevo adaptador de transporte versionado: cuota, presign privado para archivos menores de 5 MiB, multipart de 5 MiB, firma hasta 8 partes, consulta y validación de partes, finalización explícita, registro con SHA-256, cancelación explícita y descarga por hash con Range solicitado (soporte real pendiente). Sin reintentar automáticamente operaciones ambiguas. No es aún el coordinador de subidas: falta persistencia de sesión, reconciliación de registro, autorización por catálogo, selección del proveedor, entrega/media/papelera y adaptación del cliente Android. No habilitar el transporte en producción ni contar su capacidad como utilizable hasta pruebas autenticadas. Seis pruebas sintéticas nuevas en CI, sin datos reales.


### Drime · diagnóstico de conexión (2-dic)
Captura física confirma fila dentro del acordeón, «Conexión pendiente». QA 935 del transporte sintético exitosa. Telemetría de havana-drime confirma invocaciones JS RPC con outcome ok, pero la respuesta de cuota sigue sin confirmar. Diagnóstico acotado DRIME_QUOTA_RESULT con categorías y código HTTP únicamente; normaliza enteros decimales seguros y espacios externos de token. No cambia la ruta, permisos, catálogo ni transportes de producción; no expone respuestas ni secretos. Se requiere nueva apertura del perfil para observar resultado real. No declarar conexión hasta respuesta exitosa.


### Drime · compatibilidad de red (2-dic)
Tres consultas reales devolvieron network_error. El Worker tiene fecha de compatibilidad 2026-12-02 sin fetch_redirect_error, por lo que redirect:error puede lanzar TypeError antes de enviar la solicitud. Se cambia a redirect:manual y se rechaza cualquier HTTP no exitoso sin seguir redirecciones ni reenviar credenciales. Pruebas de HTTP 302 incluidas. No cambia autenticación, catálogo ni Google Drive. Validación de respuesta real aún pendiente.


### Drime · validación real de cuota y prueba de almacenamiento (2-dic)
Captura física confirma 20.00 GB libres y telemetría DRIME_QUOTA_RESULT connected HTTP 200. Se prepara prueba explícita de almacenamiento en el perfil autenticado: PNG sintético mínimo, presign privado, PUT, registro, descarga con comparación SHA-256 y limpieza únicamente del ID creado por esa ejecución. Sin reintentos ambiguos, sin escrituras al catálogo Google, sin ejecución por GET. No habilita almacenamiento general; requiere QA, publicación y toque explícito en «Probar almacenamiento». La prueba de video y la asignación multiproveedor permanecen pendientes.


### Drime · prueba real de subida, revisión de presign (2-dic)
Worker principal 991 activo. Primera prueba física 06:45 UTC: DRIME_STORAGE_TEST ok=false, stage=presign, cleaned=false. No se ejecutó PUT ni registro. Se ajusta la petición al esquema documentado: parentId opcional entero, omitido en raíz, preservado en carpetas. Se añade diagnóstico acotado de errores HTTP y validaciones internas, sin datos sensibles. Esta discrepancia es hipótesis, no causa confirmada hasta repetir. Sin cambios a catálogo, APK, credenciales ni proveedor Google. Mantener acceso RPC privado y no habilitar almacenamiento general hasta prueba real exitosa.


### Drime · receptor de fetch (2-dic)
Segunda prueba física 06:48 UTC: presign, network_or_runtime_error. La cuota sigue HTTP 200. Se detectó defecto de compatibilidad: DrimeTransport guardaba el fetch global y lo invocaba con this de la clase. Se usa un wrapper que conserva globalThis, con regresión de receptor estricto y categoría diagnóstica invalid_fetch_receiver. Hipótesis de causa del fallo físico, pendiente confirmación. No cambia protocolo, permisos ni datos; prueba sintética permanece manual.


### Drime · prueba de subida directa (2-dic, tarde)
Dos pruebas físicas a las 23:18 UTC devuelven presign/non_private_upload; el fetch ya alcanza la API. No se ejecutó transferencia ni registro. Documentación de presign declara ACL private pero respuesta real no coincide (valor exacto no observado). Se conserva el rechazo estricto en presign y multipart. La prueba sintética cambia al endpoint oficial POST /uploads multipart/form-data con workspaceId 0 y parentId vacío, verifica nombre e ID de la respuesta y conserva descarga/hash/limpieza del archivo propio. No hay fallback automático, ni cambios en la galería ni datos personales. Todavía no es prueba de privacidad de archivos reales ni de transferencia multipart. Validar antes de habilitar.


### Drime · descarga redirigida (2-dic, tarde)
Dos pruebas reales 23:22 UTC alcanzaron download con HTTP 302 y cleaned=true: subida pequeña y registro correctos, eliminación de las dos imágenes sintéticas confirmada por API. Corrige exclusivamente descarga GET: máximo tres saltos manuales HTTPS a dominios Drime o R2 con firma, sin reenviar el token tras el primer request, conservando Range y rechazando destinos no confiables. Sin relajar ACL de presign ni activar archivos personales. Pruebas de seguridad y regresión añadidas. Integridad real y multipart pendientes.


### Drime · fotografía verificada / prueba video (2-dic tarde)
Telemetría 23:25 UTC DRIME_STORAGE_TEST ok=true, stage=verified, cleaned=true. Confirmada subida pequeña, registro, descarga SHA-256 y borrado de PNG sintético. Se sustituye exclusivamente la prueba temporal por MP4 H.264 sintético válido de 862 bytes, generado localmente con ffmpeg y comprobado con ffprobe (1 s, 32×32), descarga íntegra y último rango de 64 bytes con HTTP 206, Content-Range exacto e integridad. Se añade preflight multipart separado sin bytes, aborta su propia sesión incluso si ACL no privada, registra categorías sin credenciales. No es prueba de video grande ni de reproducción física. No habilitar asignación general ni contar capacidad de subida antes de soporte completo de catálogo, caché, papelera y Android. Mantener 16 cuentas Google intactas. Cambios exclusivamente servicio privado y pruebas; Worker principal 991 sin cambios.


### Drime · multipart experimental completo (2-dic)
Dos pruebas reales 23:31 UTC: video pequeño, hash, rango 206 y limpieza correctos. Multipart anterior creó y abortó sesión, ACL other; QA 943 aprobada. Referencia Rclone v1.75.2 backend/drime/drime.go y api/types.go: create identifica key/uploadId, usa relativePath y parentId, PUT sin token, finaliza y registra. Se añade camino aislado para MP4 sintético de 5 MiB+64 bytes con free box, dos partes, finalización, registro, comprobación metadata public=false/0 y GET sin firma denegado, descarga/hash/rango y limpieza propia. No se modifica el guard ACL del camino normal. No reintentar finalización/registro ambiguos ni eliminar IDs desconocidos; podría quedar objeto temporal si se completa pero no se registra. La prueba de usuario no declara éxito hasta que multipart y limpieza sean correctos. Pendiente validación real y catálogo multi-proveedor.


### Drime · multipart real completado, verificación de privacidad (2-dic 23:37 UTC)
DRIME_MULTIPART_TEST: completed=true, privateEntry=true, ACL null, unsignedStatus=400, cleaned=true, stage=privacy. Subida de 5 MiB+64 bytes y registro confirmados; descarga grande no ejecutada por el guard anterior. QA 944 aprobada. Nueva prueba separa integridad/rango de privacidad, verifica acceso anónimo a la API y distingue XML de autenticación específica de HTTP 400 genérico con lectura acotada 8 KiB. No registra cuerpos, URL ni secretos; no considera 400 genérico suficiente ni habilita archivos reales. Se conserva guard normal y Worker principal. Pendiente comprobar respuesta real, catálogo multiproveedor y reanudación real.


### Drime · prueba completa 23:42 UTC (2-dic)
Registro real: completed=true, privateEntry=true, rangeVerified=true (descarga íntegra y parcial verificadas), anonymousBlocked=true HTTP 403, cleaned=true. Solo queda clasificar rechazo unsigned HTTP 400. R2 reporta en casos conocidos XML InvalidArgument con mensaje exacto Invalid Argument: Authorization al faltar autenticación; se añade reconocimiento exacto sin aceptar 400 genérico, ni registrar mensaje original o URL. Clasificación diferenciada de otros XML. QA 945 exitosa. Requiere prueba real para confirmar el motivo; ningún cambio en la política normal de subidas, Android, catálogo ni Google.


### Drime · corrección de metodología de verificación (2-dic 23:45 UTC)
Nueva prueba real: multipart completo, privateEntry=true, rangeVerified=true, anonymousBlocked=true HTTP 403, cleaned=true; unsigned PUT-origin GET devuelve InvalidArgument no clasificado. No repetir conjeturas del texto XML. Se modifica la prueba para comparar GET autenticado verificado y GET sin firma de la misma URL R2 final, exclusivamente durante la prueba sintética, sin registrar URL ni credenciales. No se admite URL UploadPart, HTTP 400 genérico ni falta de URL R2 observable como éxito. Reconocimiento de ArgumentName de autenticación exacto. Referencia https://developers.cloudflare.com/r2/api/s3/presigned-urls/ (las firmas autorizan operaciones concretas). Estado real de transferencias de 5 MiB confirmado, privacidad en API confirmada, privacidad directa pendiente; todavía no habilitar catálogo real. Sin cambios al Worker principal, Google o Android.


### Drime · base de identidad de catálogo (2-dic noche)
Corrección anterior de URL GET firmada desplegada 16407fa2-205a-4439-87c5-90b0e0640801, QA 947 exitosa, sin nueva prueba real todavía. Se unifica MediaRecord en el tipo compartido PWA/Worker, se distingue proveedor de origen de importación, se reserva drime:<identificador-servidor>, índice remoto separado y directo sin fallback de lectura global para Drime, validación de identidad y rechazo de index hits inconsistentes. Las claves Google conservan formato exacto y backfill legado. No se migra ningún dato ni se habilita registro Drime desde API. Próximo corte: entrega original/rango, miniaturas, eliminación/restore, sincronización y coordinación de subidas multi-proveedor; validar privacidad y reanudación antes de activar. Sin cambio APK/cache. Pruebas y CI requeridas antes de publicar Worker principal.
