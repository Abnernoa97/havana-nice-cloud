# HAVANA CLOUD — REACT · Servicios canónicos y avance 17/60

**Proyecto:** `Abnernoa97/havana-nice-cloud` · **única rama de trabajo:** `main`  
**Base para este lote:** `f9990f383c2c244a85404a23b21f6d39434be94a`  
**Código del lote:** `d845bb1b12fa317df95d38fc1f564f6a13416446`  
**Corrección de ruta en test histórico:** `c1755c2783dc6e756196d82876b5596130ac0a49`  
**Producción preservada:** Worker **491** · Android instalado **1.1.13** · sin despliegue de React.

## Código real movido en un solo commit atómico

| Archivo antiguo eliminado | Propietario actual | SHA de blob preservado |
|---|---|---|
| `src/cloud-activity.ts` | `src/services/cloud-activity.ts` | `54e0a4b5fa7bb358d5340516e40dd7c4fe3e45e8` |
| `src/cloud-diagnostics.ts` | `src/services/cloud-diagnostics.ts` | `f266c304b889c56058af04a46ea2e8dc3443db87` |
| `src/gallery-resource-telemetry.ts` | `src/services/gallery-resource-telemetry.ts` | `629fffddf758ee2200d88e42b1ca9a5763b570dd` |

Los tres archivos conservan contenido **idéntico byte a byte**, no son facades ni reexports. Se actualizaron en el mismo commit los imports de `src/main.tsx`, `CloudflareUsage.tsx`, `UnifiedCloudDiagnostics.tsx`, `SemanticSearch.tsx`, los inputs de esbuild en `.github/workflows/havana-cloud-main-ci.yml` y las comprobaciones de rutas en los tests. **No quedó ningún origen antiguo en Git.**

La cuota facturable, sus contratos e información de backend permanecen en el Worker y su componente de visualización original; **no se creó un segundo contador de cuotas**. `services/` contiene únicamente telemetría y diagnósticos compartidos del cliente con sus mismas claves locales.

## Fase 03 completada y avance de fases 04

Del commit anterior `f9990f3` se verificaron con CI los movimientos puros de `catalog.ts`, `drag-order.ts` y `utilities.ts`: eso acredita los pasos **11, 13 y 15**.

Este lote acredita además el paso **17** (clasificación/módulos compartidos de diagnóstico y telemetría sin crear otro dueño del backend) y el **20** (eliminación de rutas antiguas, sin proxies, con CI y bundle idénticos). **Avance oficial esperado: 17/60**.

Los pasos 16, 18 y 19 siguen abiertos: no se ha refactorizado a ciegas el cliente HTTP, los motores IndexedDB/Cache Storage ni los hooks de React.

## Pruebas y evidencia

- [GitHub Actions 41780273913](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41780273913): **2/2 SUCCESS** para migración de galería/media pura.
- [GitHub Actions 41781220559](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41781220559): **2/2 SUCCESS**, **69/69 pruebas PWA aprobadas**, regresión ampliada offline/Drive/cuotas aprobada.
- La primera CI del lote detectó una referencia antigua en `tests/local-first-phase05-01.test.mjs`; se cambió a la ruta del propietario en el commit `c1755c2` y la CI completa pasó. **No fue necesario modificar datos ni la lógica productiva.**
- **Vite antes/después idénticos:** `index-C0mRYTXI.js` (444.86 KB, 131.16 KB gzip), `index-C_0pl5JT.css` (138.31 KB, 24.95 KB gzip); los workers `ai-similarity.worker-B7-tW2b8.js` y `semantic-search.worker-C24Axn1h.js` conservaron su hash.
- El Worker backend compilado permanece con tamaño **93.58 KB**, sin cambio a sus endpoints, Durable Objects, bindings o sesion.
- **No se modificó** `src/main.tsx` salvo las tres rutas de imports. Sigue siendo el único bootstrap/React root y no hay `src/app/App.tsx` ni `src/app/main.tsx` ficticios.

## Próximos pasos de la arquitectura

1. Mantener los módulos `features/gallery/`, `features/media/` y `services/` como fuentes únicas.
2. Abordar progresivamente los propietarios `features/drive/` y el resto de `features/media/` según sus importaciones reales; conservar bytes e igualar build cuando solo cambien rutas.
3. No tocar por ahora el motor offline ni mover el árbol grande `App` sin costuras de estado y tests de efecto.
4. Llegar al corte **20/60** solo cuando haya otros tres pasos totalmente demostrados. **No publicar por cantidad de commits.**
5. Mantener pendiente la QA física de Samsung, iPhone, videos y retención offline de 24/48/72 horas, y seguir trabajando en el mismo `main` con rollback 491.

**Estado:** migración de servicios verificada. No equivale a organización React completa, ni supone despliegue productivo nuevo.
