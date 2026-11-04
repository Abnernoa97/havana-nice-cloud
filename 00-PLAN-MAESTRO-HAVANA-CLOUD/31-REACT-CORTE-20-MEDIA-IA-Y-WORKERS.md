# HAVANA CLOUD · React — CORTE 020/060 · Media e IA sin lógica paralela

**Repositorio:** `Abnernoa97/havana-nice-cloud` / rama `main`  
**Versión pública de referencia:** Worker 491; Android 1.1.13 intacta.  
**Commit atómico de código:** `634d35808d481f6f43ddeb1d28384522fe2a07e3`  
**Tests finales:** `4f3e4a334c5a93f099472c2fb451339bed343cba`.

## Movimiento ejecutado y fuentes de código únicas

| Archivo original eliminado | Ubicación definitiva | Acción |
|---|---|---|
| `src/native-video-cache-recovery.ts` | `src/features/media/native-video-cache-recovery.ts` | Mismo blob, misma clave de video offline |
| `src/video-web-probe.ts` | `src/features/media/video-web-probe.ts` | Mismo blob y diagnósticos |
| `src/SemanticSearch.tsx` | `src/features/ai/SemanticSearch.tsx` | Cambio solo de rutas relativas de imports |
| `src/semantic-search.worker.ts` | `src/features/ai/semantic-search.worker.ts` | Mismo blob, sin cambios al IndexedDB |
| `src/ai-similarity.worker.ts` | `src/features/ai/ai-similarity.worker.ts` | Mismo blob, misma lógica de similitud |
| `src/ai-review-pure.ts` | `src/features/ai/review-pure.ts` | Mismo blob y algoritmos |
| `src/ai-fingerprint-cache.ts` | `src/features/ai/fingerprint-cache.ts` | Mismo blob y claves |

Se sustituyeron las importaciones de `src/main.tsx` y `SemanticSearch.tsx`, las entradas de compilación esbuild en `.github/workflows/havana-cloud-main-ci.yml` y las rutas de tests, todo en un commit atómico. **Las siete rutas anteriores desaparecieron**; no se dejaron wrappers, segundas implementaciones, copias ocultas ni carpetas de legado.

La entrada `new URL('./semantic-search.worker.ts', import.meta.url)` permanece relativa al componente `features/ai/SemanticSearch.tsx`, ubicado ahora junto al worker. Las dos referencias de `main.tsx` al worker visual apuntan a `./features/ai/ai-similarity.worker.ts`. Las importaciones de CSS y offline se ajustaron desde el componente a `../../styles/ai/semantic-search.css` y `../../offline` sin cambiar cachés ni motores.

## Pruebas ejecutadas y equivalencia

- Primera CI detectó **dos verificaciones de rutas y contrato antiguas**: test CSS apuntaba a `src/SemanticSearch.tsx` y test arquitectónico buscaba un texto no existente en video. Se corrigieron **solo las pruebas**, no el código productivo.
- [CI de aprobación 41782539065](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41782539065): 2/2 jobs **SUCCESS**, **70/70 pruebas PWA aprobadas**, regresión ampliada offline, Drive y cuotas, TypeScript estricto, Vite y Chrome sintético.
- Comparación ejecutable `634d358` vs. `4f3e4a3`: únicamente cambios en `tests/css-source-order.test.mjs` y `tests/react-architecture.test.mjs`. La versión compilada a partir de `634d358` corresponde al mismo código runtime aprobado.
- Antes/después Vite **idénticos por nombre/hash**: `index-C0mRYTXI.js` (444.86 KB; gzip 131.16 KB), `index-C_0pl5JT.css` (138.31 KB; gzip 24.95 KB), `ai-similarity.worker-B7-tW2b8.js` (2.79 KB), `semantic-search.worker-C24Axn1h.js` (895.09 KB).
- Worker backend compilado 93.58 KB. Cloudflare versión candidata **497**: etag del script, siete bindings, versión de compatibilidad y enrutamiento `/api/*` **idénticos a 491**.
- Este lote **no tiene cambios de datos, IndexedDB, Cache Storage, cuotas, autenticación, Google Drive ni APK nativa**. El único `src/main.tsx` conserva `createRoot`, SW y dueño de `popstate`.

## Estado del Plan Maestro

- Los pasos **28, 29 y 33** quedan verificados por la reubicación real y el build idéntico.
- **20/60 pasos completos**; pasos 16/18/19 siguen pendientes y no se declaran hechos por haber tocado módulos de otra fase.
- Por instrucción del propietario, publicación **cada diez avances verificados**: corte 20/60 habilitado para release 497 al 100 % cuando se confirme su deployment. Mantener Worker **491** como rollback.
- La publicación no es aceptación física: pendientes Samsung, iPhone, escritorio y estabilidad offline 24/48/72 horas, sin reinstalar ni limpiar fotos/caché.

## Próximas prioridades

Extraer gradualmente módulos visuales en `features/gallery/` y `features/viewer/` con props tipadas y ciclos de cleanup verificados. Conservar `src/main.tsx` como único arranque hasta que `app/App.tsx` y `app/main.tsx` sean **implementaciones reales** y puedan sustituirlo en un único cambio final.
