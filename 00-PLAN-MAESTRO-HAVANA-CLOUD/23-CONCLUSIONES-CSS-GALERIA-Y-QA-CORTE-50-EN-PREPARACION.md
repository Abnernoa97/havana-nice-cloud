# HAVANA CLOUD · CSS / Diseño — corte 50 en preparación (44/60)

**Referencia productiva actual:** Worker **474**, activo al 100 % desde 2026-11-04T03:21:02Z. **No se ha publicado una nueva versión** por este trabajo.  
**Último código y QA verificados:** commit `221c50640cc3765638b154dacd1ff04b758ccf7b`; [GitHub Actions 41768851140](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41768851140), **2/2 SUCCESS**, PWA 57/57 pruebas correctas.  
**Alcance:** CSS, comprobaciones automatizadas y documentación exclusivamente. Backend, Durable Object, Google Drive, datos, Service Worker y APK 1.1.13 intactos.

## Cambios materiales en `main` después del Worker 474

1. **Consolidación de generaciones antiguas:** `src/styles/gallery/core-polish-02.css` y `core-polish-03.css` **eliminados físicamente**. Sus declaraciones necesarias se consolidan en **`src/styles/gallery/proportions.css`** y la importación se mantiene donde estaban, con una sola fuente lógica.
2. **Eliminación de código superpuesto verificado:** retirado el bloque completo `@media (max-width:520px)` de la antigua capa 02 (**1,209 caracteres, 14 selectores**). Todos sus valores estaban sustituidos por reglas posteriores del mismo contexto en `@media(max-width:600px)`.
3. **Tres bloques adicionales retirados** (**381 caracteres**) porque quedaron reemplazados en todos los tamaños: `.galleryAlbumsRoot .albumCover-{2,3,4}` para `gap` y las disposiciones `mediaOnly.view-medium` / `mediaOnly.view-small`. Se conservaron las reglas que cambian a 600/601 px.
4. Se eliminaron los encabezados históricos `POLISH 02/03` del código distribuido; ahora el archivo expresa claramente su responsabilidad **BASE / RESPONSIVE**.
5. Los checksums de fuente antiguos se **reconstruyen solo en pruebas**, sin reinstalar bloques históricos en archivos de la aplicación. Se compararon los 16,531 caracteres de fuente histórica con su reconstrucción **idéntica** antes de dar por validada la limpieza.

## Métricas de calidad (comparación Worker 474 vs. candidato en main)

| Indicador | Publicación 474 | Main tras optimización | Diferencia |
|---|---:|---:|---:|
| CSS físicos | 42 | **41** | −1 |
| CSS internos por carpetas | 41 | **40** | −1 |
| CSS estático público | 1 | **1** | igual |
| Imports CSS de `src/main.tsx` | 38 | **37** | −1 |
| Bloques históricos retirados | — | **4** | 1,590 caracteres de declaraciones antiguas, antes de renombrar encabezados |
| Reglas/ocurrencias de selector | 1,683 | **1,664** | −19 |
| Apariciones de `!important` | 429 | **428** | −1 |
| Selectores compartidos candidatos | 138 | **124** | −14, aún sujetos a revisión |
| Candidatos con valores diferentes | 77 | **72** | −5, aún sujetos a revisión |
| Tamaño CSS generado Vite | 139.29 KB | **137.97 KB** | −1.32 KB |
| CSS generado comprimido gzip | 24.91 KB | **24.81 KB** | −0.10 KB |

**Importante:** estas son mejoras de tamaño y mantenibilidad. Ninguna reducción demuestra por sí sola un aumento de velocidad observable en el Samsung. No se elimina una regla solo porque su selector aparezca en más de un módulo.

## Prueba de CSS calculado y respuesta de breakpoints

- Se añadió una **matriz real de viewport iframe** para **360, 390, 414, 500, 520, 521, 600, 601, 820 y 1,280 píxeles**, más **850 × 390 horizontal**. Estos iframes permiten medir 360 px incluso cuando Chrome restringe el ancho mínimo de su ventana principal.
- En todos los tamaños hasta 600 px, la tipografía de título quedó en **34 px**, cubierta de álbum **22 px**, margen de búsqueda **14 px**, encabezado seguro **13 px** y separación de medios dentro de álbum **1.5 px**.
- A partir de 601 px, el título quedó en **36 px**, la cubierta en **21 px**, la búsqueda en **13 px**, el encabezado en **14 px** y la separación interna en **2 px**. Esto demuestra que no desaparecieron ni se intercambiaron las reglas de tamaños aprobadas.
- Chrome sintético también verificó Galería, Papelera, Visor (fondo y animación), Perfil, IA y Smart Offline Sync a 500, 820 y 1,280 px y desactivación de animaciones con preferencia de movimiento reducido.
- Nuevo diagnóstico de 24 cambios sintéticos de estado y recálculo de estilo/layout: **0.4–0.6 ms en runner CI** en los cuatro escenarios. Es una observación de **fixture pequeño**, **NO una medición del rendimiento de la aplicación real**, ni puede compararse con tiempos del teléfono.
- La suite completa [41768851140](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41768851140) aprobó los **dos jobs** y **57 pruebas PWA**, con las comprobaciones offline/Drive/quotas sin regresiones.
- Se auditaron por hash los 41 CSS y **no hay dos hojas físicamente idénticas**. Los antiguos archivos `core-polish-02/03` y `list-trash.css` no existen ya en main.

## Avance y limitaciones explícitas

Este informe acredita el cierre de las tareas **27 (capas de galería consolidadas con pruebas), 48 (evaluación sintética de estilo/layout y movimiento), 53 (breakpoints/landscape computados)** y, una vez actualizados los documentos históricos y tablero, **59 (registro y eliminaciones)**. Esto cambia el Plan Maestro de **40/60 a 44/60**.

**No cerrar prematuramente:** 02 (capturas físicas de referencia), 12 (eliminar todo cruce entre propietarios), 18/19 (evaluar cada candidato en todos los estados), 21/23 (tokens y componentes), 25 (aceptación visual), 30 (Samsung real), 32/35 (visor completo y capturas reales), 34 (video/offline reales), 45 (eliminar toda sobreescritura sin función), 54 (interacción/zoom real), 56/57 (dispositivos y persistencia) y 60 (certificación final).

**Próxima publicación conforme al acuerdo:** solo al llegar a **50/60 pasos realmente verificados**, con CI, equivalencia visual y recuperación. La producción permanece en **474** hasta entonces; se conserva **470** como versión anterior conocida. El usuario todavía debe validar físicamente la apariencia y persistencia offline de 474; no borrar Cache Storage/IndexedDB ni reinstalar Android.

## Historial de cambios y auditoría

- CI de consolidación inicial [41767707159](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41767707159) PASS.
- Matriz amplia de resoluciones [41767988453](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41767988453) PASS.
- Ajustes de comprobaciones históricas para conservar exactamente la fuente aprobada: commits `8304b028`, `2966377b` y último [41768616257](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41768616257) PASS.
- Diagnóstico final de estilos y layout: [41768851140](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41768851140) PASS.
- Fallas intermedias de checksum/saltos de línea se corrigieron **en pruebas**, no introdujeron cambios adicionales al CSS de producción y nunca se publicaron.

**Regla:** seguir únicamente sobre `main`, una fuente de estilo por propietario, sin parches, sin eliminar datos ni asumir aprobación de pruebas físicas no hechas.
