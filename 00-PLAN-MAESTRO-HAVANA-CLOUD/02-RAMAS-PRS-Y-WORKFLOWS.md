# 02 · INVENTARIO EXACTO DE RAMAS, PR Y WORKFLOWS

**NOTA DE VIGENCIA · 2026-11-02:** este inventario refleja el corte de 2026-10-29, NO una cantidad actual de ramas. Tres ramas de PR #41–#43 están fusionadas pero aún existen por `delete_branch_on_merge=false`. La ejecución GitHub Actions de eliminación automática 41495528549 fracasó con 403 ANTES de borrar refs; la rama temporal de mantenimiento fue restablecida al SHA de `main` para retirar el código privilegiado. Ninguna rama fue eliminada. Las 13 históricas del grupo 1 conservan `ahead_by=0` frente a `main` 398, pero no se retirarán a ciegas.

**Origen:** API de GitHub, comparación de cada rama contra `main` `9e22460751a4de7e3b85aca8096752e1372eb14d`, 2026-10-29. Este archivo es inventario de **corte**, no lectura en tiempo real. Actualizarlo tras toda limpieza y conservar la comparación original.

**Totales al inicio de la auditoría:** 68 ramas contando `main`; 26 divergentes, 40 antecesoras, 1 idéntica a `main`; 16 PR abiertos (draft); 24 workflows; 17 releases (15 drafts). **Después** se creó la rama temporal `audit/plan-maestro-unico-20261029` exclusivamente para estos documentos (total visible posterior: 69); no altera la clasificación inicial.

## Regla esencial de clasificación

- **ANTECESORA** = `ahead_by=0` frente a `main`; su historia es alcanzable desde `main`, **no está demostrada su eliminación segura**.
- **IDÉNTICA** = mismo HEAD que `main`; aun así comprobar referencias externas.
- **DIVERGENTE** = `ahead_by>0`: commits exclusivos que requieren comparar/decidir; no equivale a contenido útil garantizado.
- **Archivar seguro AHORA:** **0** refs sin comprobación adicional. **Candidatas prioritarias a verificación:** `40 + 1 = 41`. No borrar ni fusionar.
- **No crear otra rama de inventario por fase.** Mantener este plan único y actualizar sus checks.

## A. 40 ramas antecesoras: candidatas a verificar para archivar

| Nº | Rama | Estado / decisión |
|---:|---|---|
| 1 | `HAVANA-CLOUD-1` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 2 | `android-hevc-fallback-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 3 | `backup-main-before-local-first-release-20261012` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 4 | `backup-main-before-pr30-20261013` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 5 | `backup-main-before-pr31-20261013` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 6 | `backup-main-before-pr32-20261013` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 7 | `backup-main-before-pr33-20261013` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 8 | `downloads-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 9 | `drive-auto-sync-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 10 | `drive-full-sync-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 11 | `drive-sync-fast-blocks-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 12 | `drive-sync-list-fix-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 13 | `experimental-ai-sql-read-isolation` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 14 | `experimental-cloudflare-usage-monitor` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 15 | `experimental-drive-sync-catalog-snapshot` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 16 | `experimental-idempotent-google-quota-refresh` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 17 | `experimental-local-first-etag-save-06-07` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 18 | `experimental-local-first-phase-01` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 19 | `experimental-local-first-phase-02` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 20 | `experimental-local-first-phase-03` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 21 | `experimental-local-first-phase-04` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 22 | `experimental-local-first-phase-05-01` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 23 | `experimental-local-first-phase-05-02` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 24 | `experimental-local-first-viewer-no-black-gap` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 25 | `experimental-manual-ai-gallery-telemetry` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 26 | `experimental-unified-cloud-diagnostics` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 27 | `experimental-video-cache-one-file-recovery` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 28 | `experimental-visual-index-quota-fix` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 29 | `experimental-vivo-media3-surface-recovery` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 30 | `experimental-vivo-specific-web-video-probe-20261012` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 31 | `havana-cloud-3` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 32 | `local-first-catalog-etag-fallback-06-10` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 33 | `local-first-drive-idle-freshness-06-08` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 34 | `local-first-etag-response-diagnostics-06-09` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 35 | `profile-trash-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 36 | `release-local-first-minimal-05-06` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 37 | `trash-gallery-parity-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 38 | `trash-viewer-speed-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 39 | `video-diagnostics-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |
| 40 | `viewer-oneui-polish-20261007` | `HISTÓRICA` · [ ] referencias/PR/backup comprobados · [ ] aprobada para archivo |

## B. Rama idéntica

| Rama | Estado |
|---|---|
| `havana-nice-v2-cloud-bridge-lab` | `IDÉNTICA A MAIN` en corte 2026-10-29 · **no eliminar todavía**, verificar conexión y dependencias con HAVANA NICE APP V2. |

## C. 26 ramas divergentes: necesitan decisión individual

| Nº | Rama | Decisión pendiente |
|---:|---|---|
| 1 | `ai-picker-indexing-performance` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 2 | `android-duplicate-safe` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 3 | `audio-google-drive-complete-20261016` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 4 | `cloudflare-modern-runtime-20261007` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 5 | `create-folder-oneui-20261007` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 6 | `drive-master-folder-20261007` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 7 | `experimental-android-video-reconnect-20261012` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 8 | `experimental-local-first-integrated-validation` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 9 | `experimental-local-first-phase-05-03` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 10 | `experimental-local-first-phase-06-01` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 11 | `experimental-local-first-phase-06-02` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 12 | `experimental-local-first-phase-06-03` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 13 | `experimental-local-first-phase-06-04` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 14 | `experimental-local-first-phase-06-05` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 15 | `experimental-local-first-phase-06-06` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 16 | `experimental-local-first-staging-preparation` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 17 | `experimental-video-decoder-audit-one-file` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 18 | `experimental-web-compatible-video-01` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 19 | `feature/android-native-gallery-engine-01-20261020` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 20 | `feature/hybrid-pwa-fluidity-01-20261020` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 21 | `feature/native-gallery-01-isolated-20261020` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 22 | `fix-folder-into-folder-android-drag-20261013` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 23 | `fix-native-upload-recovery-20261016` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 24 | `gen2-havana-cloud-home-plan-20261013` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 25 | `havana-cloud-2` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |
| 26 | `semantic-visual-search-prototype` | `DIVERGENTE` · [ ] diff y pruebas · [ ] integrar / archivar / conservar |

### Divergencias clave que NO se deben fusionar automáticamente

- `feature/android-native-gallery-engine-01-20261020`: **237 commits adelantada, 2 detrás de main, 62 archivos de diff** al corte; además modifica `android/app/build.gradle` y varios archivos compartidos. Revisar historial y scope del piloto antes de integrar.
- `experimental-local-first-integrated-validation`: **28 adelantada / 38 detrás**; cadena Local First con 05.3 y 06.1–06.6 y staging.
- `experimental-local-first-staging-preparation`: **43 adelantada / 38 detrás**.
- `semantic-visual-search-prototype`: **50 adelantada / 205 detrás**; no fusionar índice/IA viejo por accidente.
- `havana-cloud-2`: **1 adelantada / 255 detrás**; branch con baseline histórica, no una nueva producción.
- `audio-google-drive-complete-20261016`: **3 adelantada / 2 detrás**; cambios en Worker/Android/React; revisar límites de acceso.
- `fix-native-upload-recovery-20261016`: **1 adelantada / 2 detrás**; cruza cola Android y UI.
- Los contadores ahead/behind cambian con nuevos commits: reconsultar antes de cualquier operación.

## D. 16 PR drafts abiertos (no cerrar en masa)

| PR | Función | HEAD → BASE | Acción obligatoria antes de cierre |
|---:|---|---|---|
| [#39](https://github.com/Abnernoa97/havana-nice-cloud/pull/39) | Android nativo galería/visor y Media3 | `feature/android-native-gallery-engine-01-20261020` → `main` | [ ] proteger; aún no fusionar |
| [#36](https://github.com/Abnernoa97/havana-nice-cloud/pull/36) | Recuperación subidas Android | `fix-native-upload-recovery-20261016` → `main` | [ ] auditar colas y URI |
| [#35](https://github.com/Abnernoa97/havana-nice-cloud/pull/35) | Audio Google Drive | `audio-google-drive-complete-20261016` → `main` | [ ] validar integración y permisos |
| [#34](https://github.com/Abnernoa97/havana-nice-cloud/pull/34) | Arrastre álbumes Android | `fix-folder-into-folder-android-drag-20261013` → `main` | [ ] benchmark y visual parity |
| [#28](https://github.com/Abnernoa97/havana-nice-cloud/pull/28) | Staging de Local First | `experimental-local-first-staging-preparation` → `experimental-local-first-integrated-validation` | [ ] validar dependencias en cadena |
| [#27](https://github.com/Abnernoa97/havana-nice-cloud/pull/27) | Local First integración vs main | `experimental-local-first-integrated-validation` → `main` | [ ] revisar diff y arquitectura |
| [#26](https://github.com/Abnernoa97/havana-nice-cloud/pull/26) | Integración Local First 05.3–06.6 | `experimental-local-first-integrated-validation` → `experimental-local-first-phase-06-06` | [ ] revisar PR encadenados |
| [#25](https://github.com/Abnernoa97/havana-nice-cloud/pull/25) | Local First 06.6 invalidaciones | `experimental-local-first-phase-06-06` → `experimental-local-first-phase-06-05` | [ ] revisar compatibilidad |
| [#24](https://github.com/Abnernoa97/havana-nice-cloud/pull/24) | Local First 06.5 inventario invalidaciones | `experimental-local-first-phase-06-05` → `experimental-local-first-phase-06-04` | [ ] revisar compatibilidad |
| [#23](https://github.com/Abnernoa97/havana-nice-cloud/pull/23) | Local First 06.4 catálogos obsoletos | `experimental-local-first-phase-06-04` → `experimental-local-first-phase-06-03` | [ ] revisar compatibilidad |
| [#22](https://github.com/Abnernoa97/havana-nice-cloud/pull/22) | Local First 06.3 consultas simultáneas | `experimental-local-first-phase-06-03` → `experimental-local-first-phase-06-02` | [ ] revisar consultas SQL |
| [#21](https://github.com/Abnernoa97/havana-nice-cloud/pull/21) | Local First 06.2 bootstrap | `experimental-local-first-phase-06-02` → `experimental-local-first-phase-06-01` | [ ] medir latencia y coste |
| [#20](https://github.com/Abnernoa97/havana-nice-cloud/pull/20) | Local First 06.1 foreground | `experimental-local-first-phase-06-01` → `experimental-local-first-phase-05-03` | [ ] revisar timers |
| [#19](https://github.com/Abnernoa97/havana-nice-cloud/pull/19) | Local First 05.3 sync parcial | `experimental-local-first-phase-05-03` → `main` | [ ] verificar catálogo |
| [#17](https://github.com/Abnernoa97/havana-nice-cloud/pull/17) | Auditoría HEVC | `experimental-video-decoder-audit-one-file` → `main` | [ ] conservar pruebas útiles |
| [#14](https://github.com/Abnernoa97/havana-nice-cloud/pull/14) | Video reconexión/HEVC | `experimental-android-video-reconnect-20261012` → `main` | [ ] evaluar dispositivo real |

**Advertencia:** Los PR #19–#28 poseen BASES ENCADENADAS, no todos apuntan a `main`; cerrar uno puede alterar decisiones de otros, aunque Git no borre los commits.

## E. 24 workflows heredados en `main` (todos requieren matriz de triggers)

| Nº | Archivo | Clasificación inicial |
|---:|---|---|
| 1 | `.github/workflows/account-quota-etag-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 2 | `.github/workflows/ai-sql-isolation-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 3 | `.github/workflows/android-apk.yml` | `PUBLICA APK` · revisar permisos write / push a main |
| 4 | `.github/workflows/android-diagnostic-apk.yml` | `PUBLICA DIAGNÓSTICO` · versión referida antigua |
| 5 | `.github/workflows/cloudflare-monitor-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 6 | `.github/workflows/cloudflare-quota-guard-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 7 | `.github/workflows/drive-run-cache-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 8 | `.github/workflows/local-first-catalog-etag-fallback-06-10-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 9 | `.github/workflows/local-first-drive-idle-06-08-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 10 | `.github/workflows/local-first-etag-response-06-09-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 11 | `.github/workflows/local-first-minimal-release-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 12 | `.github/workflows/local-first-native-upload-baseline-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 13 | `.github/workflows/local-first-phase01-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 14 | `.github/workflows/local-first-phase02-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 15 | `.github/workflows/local-first-phase03-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 16 | `.github/workflows/local-first-phase04-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 17 | `.github/workflows/local-first-phase04-no-black-gap-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 18 | `.github/workflows/local-first-phase05-01-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 19 | `.github/workflows/local-first-phase05-02-ci.yml` | `CI HISTÓRICO` · determinar sustituto de fase |
| 20 | `.github/workflows/manual-ai-gallery-telemetry-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 21 | `.github/workflows/native-video-cache-recovery-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 22 | `.github/workflows/single-web-video-probe-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 23 | `.github/workflows/unified-cloud-diagnostics-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |
| 24 | `.github/workflows/vivo-surface-ci.yml` | `CI DE VALIDACIÓN` · verificar utilidad y triggers |

### Hallazgos puntuales, reproducibles

1. `android-apk.yml` escucha cambios `main/android/**` y publica `HAVANA-NICE-CLOUD-latest.apk` en release `android-latest`; utiliza `contents:write`. No iniciar por accidente.
2. `android-diagnostic-apk.yml` modifica el `applicationId` in situ durante CI y copia nombre `HAVANA-NICE-CLOUD-Media3-v1.1.10-debug.apk`; el script de compilación genera `...v1.1.15-debug.apk`. Contradicción real.
3. Las fases Local First en `main` apuntan a nombres de ramas históricas. La presencia del workflow no significa ejecución continua.
4. **No hay validación general de frontend ligada a todo push en `main` demostrada por estos 24 archivos.** Corroborar las reglas de protección y checks externos antes de afirmar cobertura nula.
5. `README.md` afirma que no existen GitHub Actions; quedó desactualizado.
6. **No eliminar workflows de inmediato:** primero redirigir/priorizar pruebas vigentes y confirmar que no se pierdan regresiones.

## F. Releases, tags y firmas

- **17** releases en el corte, **15 drafts**; múltiples son pruebas Android/diagnóstico. No son 17 APK instaladas.
- [ ] Mapear `tag`, `targetCommitish`, draft/prerelease, assets, `applicationId`, `versionCode`, certificado, fuente de clave y SHA256 de cada APK.
- [ ] Verificar cuál corresponde al APK oficial instalada y cuáles a NATIVO LAB/diagnóstico.
- [ ] Identificar firma conflictiva del piloto y resolver **sin desinstalar** antes de autorizar nueva actualización.
- [ ] Verificar que ningún enlace utilizado dependa de un draft/asset que se pretenda retirar.
- [ ] Establecer retención y limpieza de artefactos para evitar cuota, sin perder trazabilidad ni claves.

## G. Decisión de limpieza: ficha obligatoria por rama/PR/workflow

| Campo | Qué debe constar |
|---|---|
| Identificador | Nombre de rama / PR / workflow / release |
| Clase | Activo / histórico / candidato / incierto / prohibido |
| Consumidores | Importación, workflow, PR-base, tag, APK, herramienta externa |
| Comparación | ahead/behind, diff, test, equivalente en main |
| Riesgo | Datos, caché, autenticación, versión, firma, UI, despliegue |
| Punto de retorno | Commit/tag/artefacto y procedimiento probado |
| Decisión | conservar / integrar selectivamente / archivar / eliminar |
| Autorización | Referencia a aprobación concreta |
| Evidencia | SHA, resultados CI, prueba de dispositivo si aplica |
| Estado final | verificado y actualizado en tablero + bitácora |

**Nada de la lista anterior ha sido borrado, fusionado, cerrado o publicado por esta auditoría.**

## H. Verificación de dependencias CI — ola A, 2026-10-29

**Resultado comprobado leyendo los 24 archivos YAML de `main`:** 22 workflows tienen un disparador `push` sobre **una rama histórica cada uno**, y también `workflow_dispatch`; los únicos dos con `push` a `main` son `android-apk.yml` y `android-diagnostic-apk.yml` (ambos con permisos `contents:write` y publicación de releases). **No existe en estos YAML un flujo central de validación React/Worker automático por cada push/PR a `main`.** Cloudflare Builds sí compila `main` y publica Worker, pero no sustituye una suite pre-merge.

### Las 22 ramas históricas con un workflow que las menciona

1. `experimental-idempotent-google-quota-refresh`
2. `experimental-ai-sql-read-isolation`
3. `experimental-cloudflare-usage-monitor`
4. `experimental-visual-index-quota-fix`
5. `experimental-drive-sync-catalog-snapshot`
6. `local-first-catalog-etag-fallback-06-10`
7. `local-first-drive-idle-freshness-06-08`
8. `local-first-etag-response-diagnostics-06-09`
9. `release-local-first-minimal-05-06`
10. `experimental-local-first-etag-save-06-07`
11. `experimental-local-first-phase-01`
12. `experimental-local-first-phase-02`
13. `experimental-local-first-phase-03`
14. `experimental-local-first-phase-04`
15. `experimental-local-first-viewer-no-black-gap`
16. `experimental-local-first-phase-05-01`
17. `experimental-local-first-phase-05-02`
18. `experimental-manual-ai-gallery-telemetry`
19. `experimental-video-cache-one-file-recovery`
20. `experimental-vivo-specific-web-video-probe-20261012`
21. `experimental-unified-cloud-diagnostics`
22. `experimental-vivo-media3-surface-recovery`

**Clasificación correcta de las 41 candidatas históricas:**

- **22/40** antecesoras **referenciadas por workflow** de `main`: NO archivarlas antes de consolidar, reorientar y comprobar que las pruebas equivalentes pasan en CI.
- **18/40** antecesoras sin disparador específico en estos 24 YAML: siguen siendo candidatas **NO aprobadas**, comprobar tags, backups, PR cerrados, enlaces y referencias externas.
- **1** rama idéntica `havana-nice-v2-cloud-bridge-lab`: no se detectó workflow específico, pero su vínculo conceptual con V2 exige comprobación adicional.

**Prueba de seguridad:** quitar un branch con workflow de `push` inhabilita ese trigger aunque las pruebas del archivo YAML sigan presentes en GitHub. Reordenar CI **antes** de archivar refs.

### Estado de releases y referencias externas

La consulta de los **17 releases** halló **15 borradores** y **2 prereleases publicados** (`android-latest`, `android-diagnostic`). Un draft `nativepilot-pr39-20261021-private-test` apunta por nombre a la rama del piloto, **por tanto no archivar ese branch**. Los demás drafts suelen apuntar a commit SHA específico y no a una rama histórica por nombre; esto **no demuestra** que sus commits sean prescindibles. La API de tags no se obtuvo en esta conexión, así que no hay verificación exhaustiva de referencias por tags.

**Importante:** ningún branch ni workflow fue retirado. La clasificación de este apartado reduce incertidumbre pero no autoriza borrado.


## I. PRIMERA LOTE DE LIMPIEZA — 18 ramas antecesoras sin referencias directas conocidas (2026-10-29)

**Resultado verificable:** se compararon nuevamente estas 18 referencias contra `main` actual y todas devolvieron `ahead_by=0`. Se consultaron los **40 PR del historial disponible** (`state=all`, hasta 100), los **24 workflows rastreados en main** y los **17 releases registrados**. Ninguno tiene `head/base` abierto o cerrado, disparador de CI ni `target_commitish` directo **por nombre de estas 18 ramas**.

**NO significa que se hayan eliminado:** faltan comprobación de tags, scripts externos, marcadores en dispositivos, backups usados como puntos de recuperación y autorización de la eliminación del grupo enumerado. Tampoco se dispone en esta integración de GitHub de una acción para borrar referencias de rama: no falsificar ejecución.

### Grupo 1 — 13 ramas funcionales históricas a retirar tras comprobaciones pendientes

| Rama exacta | Commits únicos vs `main` | Commits detrás de `main` | PR/YAML/release nominal | Estado |
|---|---:|---:|---|---|
| `HAVANA-CLOUD-1` | **0** | 337 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `android-hevc-fallback-20261007` | **0** | 414 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `downloads-20261007` | **0** | 510 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `drive-auto-sync-20261007` | **0** | 461 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `drive-full-sync-20261007` | **0** | 467 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `drive-sync-fast-blocks-20261007` | **0** | 456 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `drive-sync-list-fix-20261007` | **0** | 452 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `havana-cloud-3` | **0** | 217 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `profile-trash-20261007` | **0** | 481 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `trash-gallery-parity-20261007` | **0** | 474 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `trash-viewer-speed-20261007` | **0** | 477 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `video-diagnostics-20261007` | **0** | 500 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |
| `viewer-oneui-polish-20261007` | **0** | 420 | no detectado | [ ] verificar tags/enlaces externos; [ ] autorización; [ ] ELIMINADA |

### Grupo 2 — 5 ramas de copia histórica: conservar hasta confirmar que NO son necesarias para reversión

| Rama exacta | Commits únicos vs `main` | Commits detrás de `main` | Estado |
|---|---:|---:|---|
| `backup-main-before-local-first-release-20261012` | **0** | 38 | [ ] anotar SHA de punto de recuperación; [ ] comprobar tags/backup; [ ] autorización; [ ] ELIMINADA |
| `backup-main-before-pr30-20261013` | **0** | 33 | [ ] anotar SHA de punto de recuperación; [ ] comprobar tags/backup; [ ] autorización; [ ] ELIMINADA |
| `backup-main-before-pr31-20261013` | **0** | 23 | [ ] anotar SHA de punto de recuperación; [ ] comprobar tags/backup; [ ] autorización; [ ] ELIMINADA |
| `backup-main-before-pr32-20261013` | **0** | 15 | [ ] anotar SHA de punto de recuperación; [ ] comprobar tags/backup; [ ] autorización; [ ] ELIMINADA |
| `backup-main-before-pr33-20261013` | **0** | 9 | [ ] anotar SHA de punto de recuperación; [ ] comprobar tags/backup; [ ] autorización; [ ] ELIMINADA |

**Regla de simplificación:** no crear otra rama o versión para conservar estos mismos commits; ya son ancestros de `main`. Una etiqueta temporal de recuperación puede mantenerse por seguridad si se demuestra necesaria, sin transformarse en segundo `main`. Eliminar refs después de cerrar dependencias, no solo ocultarlas.

**Acciones completadas:** lectura GitHub, comparación de ancestros, mapa de consumidores PR/YAML/release y lista de 18; **0 borrados.** Próxima acción: resolver la última comprobación de tags/referencias y ejecutar retiro del primer lote autorizado con herramienta de eliminación efectiva, no `update_ref` que solo movería el nombre de rama.


## Corte de verificación — 2026-11-01: objetivo de tronco único

**Objetivo del propietario:** un solo tronco oficial (`main`) al terminar; las ramas de ensayo deben ser temporales y no convertirse en apps paralelas. Esto **no** autoriza a borrar ahora las ramas históricas/divergentes ni a desplegar cambios.

### Datos GitHub verificados en este corte

- Rama por defecto: `main`. Referencia oficial observada: `9e22460751a4de7e3b85aca8096752e1372eb14d`.
- **69 ramas totales = 1 `main` + 68 ramas adicionales.** Incluye `audit/plan-maestro-unico-20261029`; esta NO es otra producción.
- Rama de auditoría, al inspeccionarla: **38 commits delante / 0 detrás** de `main`, PR #40 **abierto en Draft**, sin fusionar.
- Comparación GitHub del PR: **8 archivos** difieren de `main`: **7 archivos de documentación** de este plan y `src/style.css`. La depuración One UI **NO está en `main`**, solo en esa rama.
- GitHub Actions: la consulta de ejecuciones asociadas a la rama de auditoría muestra **0 ejecuciones**. NO afirmar compilación/QA de esa rama como completadas.
- Cloudflare Workers Builds del Worker productivo `havana-nice-cloud`: **auto_build_enabled=true**, previews deshabilitadas, trigger de despliegue **solo rama `main`, paths `*`**, con `npm run build` y `npx wrangler deploy`. Cualquier merge hacia `main` puede provocar publicación automática, incluso si solo se modifica Markdown.

### Qué significa «una sola línea» para la entrega

1. `main` debe representar la **única versión oficial**; no confundir rama de ensayo con copia oficial operativa.
2. Antes de integrar el refactor CSS, habilitar/validar protección del despliegue, comprobaciones obligatorias, build reproducible, comparativa visual real, reversión y aprobación independiente de publicación. **NO MERGE** mientras falte algo.
3. Revisar por nombre la dependencia de cada una de las 68 ramas adicionales con PR, workflows, tags, releases y sistemas externos. Marcar las antecesoras como candidatas, **no** como descartables confirmadas.
4. Solo después de pruebas y autorización específica, integrar lo útil y eliminar/archivar únicamente referencias enumeradas y comprobadas, hasta quedar con el tronco deseado; sin `force-push`, cambios de firmas APK ni borrado de datos/cache.
5. El PR #40 y esta rama son **temporales**: no deben permanecer indefinidamente después del cierre seguro, pero tampoco se borrarán antes de tener respaldo y validación.

**Cierre del corte:** existe un solo `main` oficial, pero **el repositorio aún NO es de una sola rama** ni la limpieza CSS está integrada. La estrategia de tronco único es un objetivo pendiente, protegido frente a publicación accidental.
