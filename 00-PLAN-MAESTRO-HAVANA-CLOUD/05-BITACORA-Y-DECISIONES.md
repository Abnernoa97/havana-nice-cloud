# 05 · BITÁCORA ÚNICA, DECISIONES Y EVIDENCIAS

**Regla:** cada hito tachado en [01-TABLERO-MAESTRO.md](01-TABLERO-MAESTRO.md) requiere una entrada con prueba verificable. No crear nuevas bitácoras en otras ramas; actualizar siempre este documento.

## Registro inicial (corte 2026-10-29)

| Fecha | IDs | Tipo | Evidencia resumida | Estado |
|---|---|---|---|---|
| 2026-10-29 | G00-01, G01-01 | Lectura GitHub | Main `9e22460751a4de7e3b85aca8096752e1372eb14d`; 68 ramas, 26 divergentes, 40 históricas, 1 idéntica | **Auditoría documentada**, sin eliminar |
| 2026-10-29 | G00-02, G00-03 | Lectura GitHub | 16 PR drafts abiertos, 24 workflows rastreados, 17 releases/15 drafts | **Auditoría documentada**, sin cerrar |
| 2026-10-29 | G02-01, G04-01, G04-02 | Lectura Git | `main.tsx` 9.528 líneas; `style.css` 10.833; conteos preliminares de CSS; 24 workflows | **Auditoría documentada**, requiere análisis semántico |
| 2026-10-29 | G03-01, G03-02 | Lectura Android | `com.havananice.cloud` versionCode 17 y código Media3/WorkManager en main | **Código documentado**, NO APK instalada certificada |
| 2026-10-29 | G05-01, G05-02, G06-01, G06-02 | Lectura Cloudflare GET | Worker oficial, DO `GOOGLE_ACCOUNTS`; último deployment observado 2026-10-27 23:52:58 UTC; no binding R2 | **Configuración documentada**, sin cambios |
| 2026-10-29 | G07-01, G07-02 | Lectura código | IndexedDB `hn-cloud-private-offline-v1`, Cache Storage `hn-cloud-private-photos-v1`, SW y Media3 | **Estructura documentada**, permanencia no medida |
| 2026-10-29 | G08-01 | Evidencia del usuario | Oficial Vivo ≤1 s; NATIVO LAB 13–15 s a primera imagen y 30–40 s total | **Regresión reportada**, falta trazado instrumental |
| 2026-10-29 | G09-01 | Lectura Android | UploadStore/Worker/Scheduler + OpenMultipleDocuments | **Estructura documentada**, requiere pruebas |
| 2026-10-29 | G10-01, G10-02 | Lectura código | Semantic worker, IndexedDB y acción explícita de índice | **Estructura documentada**, consumo no certificado |
| 2026-10-29 | G11-01, G12-01, G12-02 | Lectura GitHub/Cloudflare | Repo privado, Worker V2 separado del Worker oficial, espacio reservado en main | **Estructura documentada**, separación de datos no certificada físicamente |

**Atención a los IDs:** esta tabla resume grupos de evidencias y no sustituye verificar casilla por casilla. Si aparece una discrepancia entre bitácora y tablero, prevalece el criterio de cierre del tablero; corregir ambos en el mismo PR.

## Decisiones arquitectónicas que se mantienen hasta revisión explícita

| ADR | Decisión | Motivo | Puede cambiarse solo si… |
|---|---|---|---|
| ADR-001 | `main` es la referencia única del código productivo | Evitar múltiples producciones divergentes | Se acuerda migración total con rollback |
| ADR-002 | No tocar la PWA/sesión/cachés oficiales por limpieza experimental | Datos y continuidad del usuario | Tests y aprobación de producto |
| ADR-003 | La galería pública Android NO es almacenamiento de la nube | Privacidad y evitar duplicados | Requisito explícito y arquitectura nueva |
| ADR-004 | Android oficial y NATIVO LAB son paquetes independientes | Preservar instalación oficial | Piloto validado y plan de migración |
| ADR-005 | No llamar 'basura' a una rama antecesora sin verificar referencias | Git no modela consumidores externos | Se complete ficha de retirada |
| ADR-006 | Las excepciones de HEVC permanecen bajo revisión, no borradas | Fallos reproducibles conocidos | Se pruebe una regla general |
| ADR-007 | Cloudflare Worker oficial y HAVANA NICE V2-dev permanecen aislados | Datos/bindings/rutas diferentes | Contrato y autorización específicos |
| ADR-008 | PR/CI en verde no implica autorización de publicar | Separación prueba vs producción | Gate final y aprobación |
| ADR-009 | Un solo tablero gobierna toda la limpieza | Evitar planes contradictorios en chats | Se acuerde reemplazo y migración explícita |
| ADR-010 | Un documento sin evidencia no puede marcarse [x] | Integridad del progreso | Nunca; regla fija |

## Plantilla para cada cambio futuro

Copiar una sola fila por intervención; enlazar commit y PR, sin publicar secretos:

| Fecha/Hora | ID | Rama/PR | Qué se cambió | Por qué | Evidencia CI | Prueba física | Efectos negativos | Rollback ensayado | Autorización | Cierre |
|---|---|---|---|---|---|---|---|---|---|---|
| YYYY-MM-DD | Gxx-yy | enlace | descripción | razón | enlace o N/A | equipo/versión o N/A | ninguno o detalle | método + resultado | quién/alcance | pendiente/aceptado/revertido |

## Registro de propuestas de retirada

**Inicialmente ninguna eliminación aprobada.** Añadir propuestas así:

| Tipo | Nombre exacto | Estado | Dependencias / PR / releases | Sustituto probado | Riesgo | Aprobación |
|---|---|---|---|---|---|---|
| Rama histórica | PENDIENTE | candidata, no aprobada | investigar | no determinado | desconocido | pendiente |
| Workflow fase antigua | PENDIENTE | candidato, no aprobado | investigar | no determinado | pérdida de test | pendiente |
| Excepción HEVC | PENDIENTE | candidato, no aprobado | usuario/códec | no determinado | reproducción | pendiente |
| CSS repetido | PENDIENTE | candidato, no aprobado | JS/@media | no determinado | UI | pendiente |

## Historial inicial del propio plan

- 2026-10-29: creado **un único branch de documentación** `audit/plan-maestro-unico-20261029` desde SHA de `main` antes indicado. Directorio `00-PLAN-MAESTRO-HAVANA-CLOUD/`. Alcance exclusivo: archivos Markdown dentro del directorio. `main` y las apps no se modifican.
- [PR #40 — PLAN MAESTRO ÚNICO](https://github.com/Abnernoa97/havana-nice-cloud/pull/40) abierto en **DRAFT** con **siete archivos Markdown y cero cambios fuera de este directorio**, comparados con main; no desplegado ni fusionado. A partir de su creación el repositorio tiene **69 ramas y 17 PR abiertos** (frente a 68 y 16 en la línea base).
- El PR de aceptación de plan se mantiene **DRAFT**; fusionar solo después de comprobar que no dispara despliegue productivo no deseado. Ninguna limpieza de producción ha empezado.
