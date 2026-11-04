# HAVANA CLOUD · REACT — CORTE TÉCNICO 010/060, AVANCE 12/60

**Rama:** única `main`. **Commit de migración:** `973ff22eff1c9ac7d3c22659354a7fe21212c0cc`. **Fecha:** 2026-11-04.
**Cloudflare pública:** Worker **491 al 100 %** (deployment `0b66adcf-67cb-4cea-8c71-c8e03a781f6a`), verificado después de las pruebas. **No se publicó un Worker nuevo**.

## Qué existe físicamente

| Antes (se eliminó) | Destino real (mismo contenido Git blob) | SHA del blob original |
|---|---|---|
| `src/gallery-paths.ts` | `src/features/gallery/paths.ts` | `fd7ec2935a20e0689e6c3208907a52a79b2669d8` |
| `src/navigation-history.ts` | `src/components/navigation/history.ts` | `d384780da37990398baa1e4840fe0c174203c189` |

- **Cero versiones antiguas:** los dos archivos de origen desaparecieron del árbol; no hay wrappers ni reexports temporales.
- `src/main.tsx` importa las dos rutas nuevas, pero sigue siendo el bootstrap real mientras los módulos visuales y hooks se extraen por fases.
- El workflow `.github/workflows/havana-cloud-main-ci.yml` compila **desde las nuevas rutas** y mantiene nombres de artefactos de test; se actualizaron `gallery-paths.test.mjs` y `navigation-history.test.mjs`.
- Se creó la prueba `tests/react-architecture.test.mjs` para detectar bootstrap doble, SW duplicado, listeners `popstate` extra, workers IA rotos, archivos antiguos resucitados y cambios en los 38 imports CSS.

## Resultado medido antes/después

| Prueba | Antes — 491 | Tras migrar a carpetas |
|---|---|---|
| React JS compilado | `index-C0mRYTXI.js` · 444.86 KB / 131.16 KB gzip | **Mismo hash, mismo tamaño** |
| CSS compilado | `index-C_0pl5JT.css` · 138.31 KB / 24.95 KB gzip | **Mismo hash, mismo tamaño** |
| Worker de IA del cliente | `ai-similarity.worker-B7-tW2b8.js` · 2.79 KB | **Mismo hash** |
| Módulos puros ahora en carpeta propietaria | Ninguno de estos dos | **2**, sin sombra raíz |
| CI validada | [41776125091](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41776125091) 2/2 SUCCESS | [41779141564](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41779141564) **2/2 SUCCESS** |
| Casos PWA pasados | 64 | **67** |
| Backend, APK y fotos offline | Intactos | **No modificados** |

El archivo `src/main.tsx` **todavía tiene ~9,089 líneas**; afirmar que React completo ya está organizado sería falso. Este primer corte demuestra una técnica segura y repetible de traslado, no su conclusión.

## Estado exacto del plan

**12/60 comprobados**: 01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 12 y 14. Los pasos 11 y 13–60, salvo 14, siguen pendientes. Aunque ya se alcanzó un corte de diez tareas, **no se desplegó una nueva versión** porque la compilación resultó bit a bit idéntica y la prioridad fue proteger producción.

## Próximo trabajo

Seguir con `features/gallery/` (catálogo y drag), `features/media/` (utilidades), y avanzar luego por responsabilidades sin sacar todavía el gran componente `App` de su contexto. Para `app/main.tsx` y `app/App.tsx`, realizar extracción REAL atómica con adaptación de rutas de workers, CSS, index y tests; nunca crear archivos vacíos ni un doble `createRoot`.

**Registro canónico:** [Plan Maestro React 60](27-PLAN-MAESTRO-REACT-ARQUITECTURA-60.md), separado del [plan CSS 50/60](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md).
