# HAVANA CLOUD — Smart Offline Sync · auditoría y corrección de contadores, Worker 670

**Fecha:** 5 de noviembre de 2026. **Estado:** código aprobado, publicación verificada por API, QA físico del dispositivo pendiente.

## Incidencia aportada por el propietario

Dos capturas de Samsung al entrar en Perfil mostraban primero `0 / 3217` miniaturas y fotos y `0 B`, pese a que existían copias; posteriormente `3084 / 3217` miniaturas, `3053 / 3217` fotos y `716.7 MB`. Durante una sincronización la misma tarjeta indicaba `Guardando miniaturas · 31 / 6434`. El mensaje «Primera sincronización pendiente» permanecía pese a haber archivos realmente guardados.

### Auditoría de propietarios y causas comprobadas en código

1. **No había dos motores escritores.** `src/features/offline/engine.ts` sigue siendo el dueño único de recibos, descarga, validación, límites, eliminación y conciliación física. `runPhotoSync.ts` coordina la autorización/ejecución/abort y `cache.ts` ofrece un lector local autenticado para la galería: responsabilidades distintas, no motores de descarga duplicados.
2. **Cero visual ficticio al comenzar.** `runPhotoSync.ts` inicia el estado de sincronización con `done:0,total:0` y contadores de fallback. `OfflineProfileSection.tsx` priorizaba esos ceros sobre las copias ya verificadas; ya no lo hace. El preflight `0/0` **no es inventario**.
3. **Contadores diferentes, no cifras contradictorias:** `3084` son miniaturas existentes, `3053` son previews existentes, `31/6434` son tareas recorridas en la ejecución (`3217 × 2` clases de tarea). La interfaz anterior los mostraba sin explicar esta distinción.
4. **Repetición física innecesaria:** una sincronización automática podía enumerar Cache Storage e IndexedDB para decidir si había que descargar y volver a enumerarlos inmediatamente en el escritor. La corrección permite pasar al único motor el mismo inventario recién comprobado, conservando validación de versión, recibo y cuerpo presente. Si falla el preflight, se realiza una nueva comprobación real; la sincronización manual continúa con lectura física independiente.
5. **Fecha mal interpretada:** `lastSyncedAt` marca exclusivamente una preparación integral finalizada y puede ser `null` aun con miles de copias. No corresponde usar «Primera sincronización pendiente» para afirmar que no hay nada guardado.

## Cambios implementados

- `src/features/offline/OfflineProfileSection.tsx`: resumen da prioridad a copias físicamente verificadas. Solo acepta contadores `offlineSyncDetail` después de que el motor haya publicado una lista real de tareas (`total > 0`) correspondiente al catálogo; preflight vacío no pisa cifras. Progreso separado con rótulo explícito «tareas revisadas (miniaturas + fotos)». La disponibilidad y la finalización integral se describen por separado.
- `src/features/offline/engine.ts`: única definición de verificación y propietario de la nueva **instantánea de última comprobación real**, almacenada en el mismo `meta` IndexedDB ya existente, sin nuevas bases, motores ni cachés de contenido. Solo se escribe **después** de `offlineProgressFromInventory` (recibos y claves físicas de Cache Storage). Incluye firma de claves, tipo y versión del catálogo, timestamp y solo 4 cifras. Solo es apta para visualización histórica: **no sirve para autorizar acceso, saltar descargas, decidir limpieza ni calcular cuota real**. Se invalida al liberar las copias y no se muestra cuando el catálogo/versiones no coinciden, hay datos imposibles o es demasiado antigua (más de siete días).
- `src/features/offline/useOfflineRuntimeState.ts`: lee esa comprobación histórica pequeña en paralelo con la inspección física completa; mientras tanto el usuario ve **«Último recuento verificado · [fecha] · actualizando…»**, y al terminar la inspección reemplaza los datos. El guard de la revisión de catálogo evita escribir estados visuales antiguos.
- `src/features/offline/runPhotoSync.ts`: la decisión automática de omitir una descarga y el escritor real usan el **mismo inventario físico recién leído**. El estado automático no utiliza los contadores históricos de Perfil para saltarse nada.
- `src/styles/offline/profile.css`: indicadores compactos premium de verificación y progreso operativo, integrados en el único CSS de Offline, sin otro archivo ni parches. La prueba histórica reconstruye el diseño aprobado **solo para calcular el digest anterior**, no para la PWA.
- Tests: `tests/offline-verified-overview.test.mjs` comprueba la prueba de procedencia del checkpoint mediante IndexedDB simulado, invalidación por versiones y limpieza y separación del preflight; se actualizaron las pruebas de seguridad del flujo automático, que siguen exigiendo catálogo autenticado antes de leer/actuar.

## Publicación y seguridad

- **GitHub CI:** [42120675480](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42120675480), **2 de 2 suites SUCCESS** (TypeScript, pruebas de regresión, PWA/Worker build, Chrome sintético y Offline/Cache/Drive/cuotas).
- **Cloudflare Builds:** build `4e3aad35-77c4-4e1e-92a1-a698ad98e1ed`, **success**, fuente exacta `68548c4aeec27ce0b95dd7307ca1f49bd69c1f0b`.
- **Producción:** Worker **670**, versión `db48f9ce-e0a4-4e96-bf6f-e624befff978`, despliegue `786c463a-5650-415b-9dd8-f15418b081ff` al **100 %**, confirmado por consulta posterior a Cloudflare (2026-11-05 22:23:15 UTC). Worker **666** (`231d92a1-2b78-4c0c-966e-784897bdbe0a`) disponible para revertir.
- Misma configuración de **7 bindings**, mismo Durable Object `GOOGLE_ACCOUNTS:GoogleAccountStore`, mismas credenciales/handlers. **No se alteraron** datos, archivos, sesiones, Google Drive, Service Worker, cuentas ni Android 1.1.13.

## Límite físico reconocido

Un dispositivo que **nunca haya completado un recuento verificado** para ese catálogo no dispone de cifra histórica fiable; mostrará «Verificando» hasta que terminen las lecturas. Si el sistema ha desalojado cachés entre aperturas, el número anterior se etiqueta de forma expresa como histórico y se sustituye con el nuevo recuento. No se promete actualidad instantánea absoluta sin inspección de Cache Storage.

### QA pendiente en Samsung

Cerrar completamente la PWA sin borrar datos, reabrir y entrar a Perfil antes de tocar «Sincronizar». Debe aparecer el último recuento físico comprobado con estado de actualización, nunca 0 causado por un preflight `0/0`. Luego verificar que cambia a «Copias comprobadas» con valores actuales. Pulsar sincronizar opcionalmente: el proceso debe indicar **tareas revisadas** separadamente y mantener el número de copias preparadas. Comprobar además que, si se libera la biblioteca de forma voluntaria, desaparece el valor histórico anterior.

**Resultado final técnico:** corrección y publicación efectivas; el 100 % de perfección funcional de la experiencia en Samsung requiere esta prueba real, no se declara antes de ella.
