# HAVANA CLOUD 3 · PUNTO 05.2 — Coordinación de sincronización automática

**Estado: rama experimental sin publicar.**  
**Base de producción:** `734e63805f8ebfdf832e2ef473caaad740b6fae7` (Punto 05.1).  
**Rama:** `experimental-local-first-phase-05-02`.

## Evidencia de auditoría

- El cron de Google Drive y el cron automático de Smart Offline Sync son independientes en `src/main.tsx`.
- El sincronizador automático de fotos podía solicitar `loadPrivateData()` mientras Google Drive procesaba páginas del catálogo. No había barrera cruzada de inicio de tareas.
- Google Drive ya se protege frente a subidas, IA y carga de catálogo por sus propios límites. No hay que rehacerlo.
- Smart Offline Sync ya verifica versiones, archivos existentes y almacena una sola caché. Nada de esto cambia.
- En 05.1 se añadió un salto seguro cuando la biblioteca ya tiene todas las miniaturas y previews. Se conserva.

## Cambio acotado

1. **Automático de fotos:** no iniciar si están activos una sincronización Drive, otra preparación offline, una subida, análisis visual o un proceso de duplicados. Mantener necesidad de sesión, Wi-Fi confirmado, app visible y opt-in.
2. **Automático Drive:** no iniciar mientras el sincronizador de fotos esté activo.
3. Repetir la comprobación de Drive después de la espera del catálogo autenticado, porque Drive puede comenzar en medio de esa espera.
4. **Reintentos:** si se pospone por dispositivo ocupado, NO actualizar el marcador del intervalo de 15 min. Se reconsiderará al siguiente evento o temporizador existente.
5. **Manual:** ninguna de esas nuevas restricciones se aplica a sincronizaciones iniciadas explícitamente por el usuario.
6. No añadir temporizadores nuevos ni peticiones nuevas de red.

## Riesgos y límites

- No promete reducir directamente las filas SQL facturadas; evita solapamientos y sus comprobaciones redundantes. La optimización de SQL profunda pertenece al Punto 06.
- En el caso de una preparación offline iniciada ANTES de un escaneo Drive manual, la acción manual sigue teniendo prioridad; no se cancela un trabajo en curso para no perder datos.
- No altera la frecuencia de búsqueda de archivos nuevos en Google Drive cuando el dispositivo está desocupado.
- El modo offline, las copias ya preparadas y la galería Local First permanecen idénticos.

## Protección

No modificar: `worker/`, `src/offline.ts`, `src/local-first-cache.ts`, `src/local-first-thumbnails.ts`, `src/offline-sync-guard.ts`, `src/cloud-diagnostics.ts`, `src/style.css`, `public/sw.js`, `android/`, ramas de respaldo, Google Drive y sus originales.

## Pruebas y criterios antes de publicación

- [ ] CI experimental 05.2: matriz sintética de sesión/Wi-Fi/visibilidad/bloqueos/reintentos.
- [ ] Regresiones 05.1, 04, 03, 02.
- [ ] TypeScript/React, build web y Worker.
- [ ] Revisión de diff y SHAs de producción y respaldos.
- [ ] Confirmación real de Punto 05.1 en Vivo.
- [ ] Aprobación explícita para publicar 05.2.

### Validación posterior en Vivo

- Navegación normal, sin pantallas negras.
- Galería preparada accesible online/offline.
- Manual Smart Offline Sync disponible aunque se haya pospuesto la automática.
- Nuevas fotografías siguen incorporándose tras una sincronización Drive.
- Las automáticas pospuestas se reanudan al quedar el teléfono libre y llegar el siguiente disparador.
- No se ejecuta una segunda tarea pesada automática mientras existe otra activa.

**Rollback:** revertir el futuro commit de integración de 05.2. No borrar caches, recibos ni originales.
