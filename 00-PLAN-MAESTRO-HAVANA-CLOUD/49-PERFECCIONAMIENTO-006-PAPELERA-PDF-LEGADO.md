# HAVANA CLOUD — Perfeccionamiento 006 · PDF antiguo atascado en Papelera

**Caso del usuario:** `menu_pirris.pdf` (950 KB), en Papelera desde hace meses, no se puede restaurar ni borrar definitivamente. El resto de archivos/carpetas sí funcionan, y la vista previa muestra icono de foto rota sobre pantalla negra.

## Diagnóstico confirmado en código

1. La vista previa es un fallo de interpretación del tipo de archivo: `TrashViewer` trataba cualquier archivo que no fuera vídeo como `<img>`. Un PDF no es una imagen. La vista rota **no demuestra corrupción del PDF**.
2. El Worker conserva en catálogo una entrada de Papelera con `trashedAt`. Para restaurar un registro viejo con `driveTrashed` heredado debe localizar su cuenta de origen, renovar acceso y realizar Google Drive PATCH. Para borrar definitivamente exige cuenta original y Google Drive DELETE; **un 404 confirmado ya cuenta como archivo ausente y elimina la ficha**. Una ficha persistente puede deberse a falta de cuenta original, permiso 401/403, vínculo roto, fallo temporal o metadata antigua. **No se ha inspeccionado el registro privado del usuario y no sabemos aún cuál de estas causas exactas se aplica al PDF.**
3. El front-end solo presentaba durante ~1.8 segundos «0 eliminados · 1 con error» y volvía a mostrar el elemento. Era imposible distinguir el motivo.

## Mejoras realizadas en `main`

- `src/features/trash/TrashFilePlaceholder.tsx` centraliza el tratamiento de PDF y otros archivos no imagen/video. Lo usan `TrashMediaList` y `TrashViewer`; muestra PDF/archivo, sin solicitar miniatura como fotografía ni inventar bytes.
- `src/features/trash/describeTrashFailure.ts` traduce errores del servidor: registro no encontrado, cuenta original ausente, autorización o permisos 401/403, archivo inexistente 404 en restauración, límite 429, fallos temporales 5xx. Mensajes **sin afirmar éxito**.
- `useTrashState`, `App` y `TrashGalleryScreen` presentan una alerta persistente dentro de Papelera después de un fallo. Intentar de nuevo limpia el error anterior y preserva la reversión optimista de elementos no confirmados.
- `worker/index.ts` solo aporta el código HTTP específico de Google Drive cuando PATCH o DELETE fallan. Conserva exactamente la comprobación de cuenta, tokens, registros, permisos y semántica original del DELETE 404. La auditoría de separación de producción registra la nueva huella aprobada y verifica expresamente estas condiciones.
- Estilos añadidos al propietario existente `src/styles/trash/gallery-engine.css` sin nueva hoja ni parches; prueba de hash histórico los omite únicamente para la comparación con CSS anterior.
- Tests nuevos `tests/trash-nonimage-placeholder.test.mjs` y `tests/trash-legacy-failure-diagnostic.test.mjs`, además de suite existente de rollback/confirmaciones, Worker y offline.

**No realizado:** no se borró ni restauró el PDF de la cuenta real; no se realizó operación remota autenticada ni se inspeccionaron fichas privadas; no se modificaron las otras cuentas, fotos, videos, Google Drive, cache offline, SW ni Android.

## Próxima validación

Después de publicar el grupo de diez mejoras, probar **únicamente** `menu_pirris.pdf`. Si falla, copiar o fotografiar el mensaje persistente de Papelera. Ese código permitirá actuar sobre el vínculo o permiso concreto sin purgar un registro a ciegas. Si funciona, confirmar que el servidor devolvió éxito y que no reaparece al recargar.

**Validación técnica:** [GitHub Actions 42107286892](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42107286892), **2/2 SUCCESS**: TypeScript, compilación de PWA/Worker sin desplegar, regresiones de Papelera, confirmación/rollback, contrato de protección de Worker, navegador Chrome y suite extendida de Offline/Cache/Drive/cuotas. La aprobación de la nueva huella exacta de Worker es solo para dos códigos descriptivos HTTP y la auditoría comprueba que DELETE 404 mantiene el comportamiento aprobado. **No es evidencia de haber procesado el PDF real.**

**Estado:** mejora **006/010** verificada técnicamente en `main`, **sin despliegue** hasta llegar a 10 mejoras verificadas. La causa exacta del fallo en el registro privado sigue pendiente del código que devolverá Google después de la publicación. Versión pública sigue siendo Worker 648.


---

**PUBLICADO EN PRODUCCIÓN · 05/11/2026 21:07 UTC:** Worker **661** al **100 %** en Cloudflare (deployment `6a38f48f-2f6b-4082-ab7d-866555c908f6`, versión `42b612cd-b64f-4334-b2b7-3663df6381c3`). Paquete de seis mejoras 001–006 aprobado expresamente por el propietario para publicación anticipada, junto con las limpiezas CSS 025–030 ya incorporadas en `main`. Fuente compilada `ccc7a99018654144b3dae7c0494f379b9cdb2d97`; el último commit posterior `a5d82b9` solo cambió documentación. GitHub CI `42107286892` 2/2 aprobada; Cloudflare build `2b5dd09c-ee18-4faf-8627-1d7de5aceed9` exitoso. **QA físico posterior al despliegue pendiente**; no confundir con los tests sintéticos. Rollback preparado: Worker **648**, versión `e197ea1f-200d-4961-9b26-65e3a5f6d1ce`. Acta: [Publicación 50](50-PUBLICACION-PERFECCIONAMIENTOS-001-006-WORKER-661.md).
