# HAVANA CLOUD 3 — LOCAL FIRST · PUNTO 05.1
## Auditoría y omisión segura de auto-sincronización ya completa

**Base inmutable:** producción `94a64c830e1f557469071896357aebe692f687f0` (Punto 04 aprobado en Vivo).  
**Rama:** `experimental-local-first-phase-05-01`. **NO fusionar ni publicar sin autorización.**

### Qué se comprobó (solo lectura de producción)

- `src/offline.ts` ya evita volver a descargar cualquier imagen cuyo recibo coincida con URL, versión y existencia en Cache Storage. Es el **único motor** de copias.
- La galería Local First lee las mismas copias verificadas; el visor no realiza precargas de originales ni HTTP en las vecinas.
- El motor automático de Smart Offline Sync se activa en primer plano con Wi-Fi confirmado aproximadamente cada 15 min. Antes de descargar, `loadPrivateData()` valida el catálogo remoto y la sesión.
- `offlineProgress(liveItems)` comprueba por fotografía los recibos vigentes y la presencia de miniatura/preview local, sin leer originales, descargar bytes ni usar Drive. Detecta versiones cambiadas o entradas locales ausentes.
- Las sincronizaciones de catálogo/Drive tienen disparadores independientes. Este punto **no los modifica**.

### Cambio experimental muy acotado

**Solo en automática**, después de recibir catálogo actual del servidor:
1. Leer `offlineProgress(liveItems)` (lectura local).
2. Cuando la biblioteca contiene fotos y TODAS sus miniaturas y previews vigentes están presentes dentro del límite de almacenamiento, omitir `runOfflinePhotoSync` para esa pasada.
3. Registrar el contador anónimo `offlineAutoSyncSkippedReady` en diagnósticos existentes (sin almacenar nombres, IDs ni contenido).
4. Si hay fotos nuevas, versiones cambiadas, faltantes, caché expulsada, errores IDB/Cache, estado inválido o la tarea se canceló, **usar el motor actual sin cambios**.
5. La sincronización manual no utiliza la omisión.

Esta mejora reduce recorridos repetidos y actualizaciones de progreso de Smart Offline Sync. **NO elimina los chequeos de catálogo/ETag ni el escaneo automático de Drive**; por tanto, no se promete ahorro de filas SQL para esta microetapa.

### Riesgos y límites

- La revisión local también recorre índices: puede ser más barata que volver a ejecutar el sincronizador completo, pero el ahorro real de CPU, latencia y batería requiere medirlo en Vivo.
- No se modifica `src/offline.ts`, por lo que la versión y los recibos se siguen validando por la infraestructura existente.
- No se eliminan recibos, cachés, fotografías ni originales; no hay migraciones, cambios de SW o Android.
- Fotos nuevas o sin sincronizar siguen por el camino normal, incluida recuperación tras desconexión.
- La limpieza de archivos borrados/restaurados se mantiene fuera de esta optimización (Punto 07).
- La reducción de SQL del catálogo/Drive sigue reservada al Punto 06.

### Aceptación antes de publicar

- [ ] Pruebas sintéticas 05.1 y regresiones Puntos 02/03/04 en GitHub Actions.
- [ ] Compilación web TypeScript y Worker.
- [ ] Diff verificado sin cambios a `worker/`, `src/offline.ts`, `src/local-first-cache.ts`, `src/local-first-thumbnails.ts`, `public/sw.js`, `android/`.
- [ ] Revisar el estado exacto de `main` antes de proponer PR.
- [ ] Autorización del usuario para publicación.
- [ ] Validación real en Vivo: galería ya preparada, agregar una foto, interrumpir/reanudar, offline/online, lectura de nuevo contador sin parpadeos.

**Rollback:** revertir exclusivamente el futuro commit que integre 05.1, sin borrar copias ni restaurar backups. Ninguna rama de respaldo se modifica.
