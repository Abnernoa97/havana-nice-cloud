# HAVANA CLOUD · Registro de QA físico A–F

**Dispositivo:** Samsung Android con aplicación nativa 1.1.13 instalada, interfaz PWA de HAVANA CLOUD.
**Observación reportada:** 2026-11-03, aproximadamente 19:12 (America/Mexico_City).
**Versión observada:** Worker/PWA 463. **Corrección publicada posteriormente:** 464 (2026-11-03 19:17 hora de México).
**Control:** resultados del propietario en dispositivo físico; la CI sintética no sustituye esta QA.

## Evidencia reportada durante la prueba 463

- [x] Con modo avión, la galería muestra la biblioteca local y permite acceder a las fotografías previamente guardadas.
- [x] En línea se visualizan álbumes, miniaturas, fotografías y videos; el visor permite zoom y las funciones normales.
- [x] Al cerrar y reabrir la aplicación, el panel Smart Offline Sync calcula y muestra las copias presentes, sin exigir pulsar manualmente Sincronizar.
- [x] El sistema preservó los archivos locales al perder conectividad.
- [ ] **E1 — reconexión fluida:** al reactivar Wi-Fi/datos, el indicador de biblioteca local puede permanecer alrededor de cinco minutos con error de red `TypeError`. Galería y medios responden, pero los borrados quedan bloqueados hasta que vuelve el catálogo autorizado. **Incidencia real comprobada en 463; NO aprobada aún en 464.**
- [ ] **Cierre de sincronización completa:** captura de Smart Offline Sync reporta 2,883/3,026 miniaturas, 958/3,026 vistas offline, 272.8 MB local, límite 5 GB y mensaje «Primera sincronización pendiente». No confundir contadores persistentes con biblioteca terminada.

## Corrección E1 — versión 464

- Fuente en `main`: commit `726f83d667c78d97e5b4387dc6528290c6e5ada1` (efecto de recuperación existente en `src/main.tsx`).
- Conserva sesión, autorización, catálogo completo y fotos offline. Elimina el bloqueo fijo de 90 segundos que afectaba reintentos fallidos.
- Ante error de red, reintentos progresivos entre 4 y 30 segundos, aun si Android no emite un segundo evento `online`.
- Ante servidor accesible pero catálogo no validado, reintentos más espaciados (45–180 segundos) para evitar castigar cuota de Durable Objects.
- No cambia nombres de caché, IndexedDB, almacenamiento remoto, fotos, ni el APK.
- CI código + pruebas: GitHub Actions `41752829802`, 2/2 jobs SUCCESS (commit de QA `c0fe459d3b82c270c31d51a535aa237638f664a9`); Cloudflare Worker 464, 100% del tráfico confirmado (deployment `5d532657-a284-4268-867f-ff1b4cf13d8d`).
- [ ] **Retest físico en 464:** abrir la app conectada, activar modo avión, volver a activar Wi-Fi/datos y medir cuánto tarda en desaparecer el aviso de biblioteca local y en recuperarse una acción de escritura con archivo descartable. No confundir media ya cacheada con catálogo confirmado.

## Pruebas pendientes antes del 100 %

- [ ] Sincronización completa: completar 3,026/3,026 miniaturas y vistas optimizadas si la cuota y archivos lo permiten, sin errores.
- [ ] 24 horas: confirmar las mismas fotografías preparadas en modo avión.
- [ ] 48 horas: repetir sin borrar caché ni regenerar almacenamiento.
- [ ] 72 horas: repetir y comparar disponibilidad y contadores.
- [ ] Reinicio real de Samsung (pospuesto expresamente por el propietario; no pedirlo mientras trabaja).
- [ ] iPhone PWA: verificar apertura, galería, archivos guardados, modo avión y reconexión.
- [ ] Recuperación en la 464, escritura/borrado definitivo de archivo de prueba y sesiones concurrentes.
- [ ] Registrar cualquier regresión. No declarar cerrado el problema histórico de pérdida de copias a los 2–3 días sin prueba física.

## Reglas

- No borrar caché, IndexedDB, originales, fotos ni videos para probar recuperación.
- La operación de borrado se prueba solo con material descartable.
- No atribuir el buen funcionamiento visual de la 463 a la corrección de reconexión 464 hasta el nuevo ensayo.
- La versión 463 se conserva como rollback de la 464; mantener una única rama activa `main`.
