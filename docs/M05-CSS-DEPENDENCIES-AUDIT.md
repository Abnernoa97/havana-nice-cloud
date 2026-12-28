# M05 — Limpieza de CSS, dependencias y documentación

Base operativa verificada: Worker 1610, fuente `3e00c7be9f192ba7592188626b2cae4b52183047`. No cambiar motores, rutas, SQL, permisos, catálogo, miniaturas ni Android. La publicación requiere pruebas de equivalencia completas y autorización.

## Documentación

- Un único estado operativo en el Plan Maestro. Los cortes anteriores siguen como historia; M04 se registra publicado. El contrato React no duplica la versión operativa ni declara vigentes los números de noviembre.
- Cinco destinos históricos rotos (27, 37, 39, 40 y 42) redirigidos a commits históricos cuyo archivo fue comprobado. No se recrean borradores ni documentos retirados.
- M03/M04 enlazados desde arquitectura vigente. M05 conserva la aceptación física separada.

## Ocho solapamientos de CSS en la misma hoja

| Hoja | Selector | Propiedades retiradas del selector anterior | Propietario conservado |
|---|---|---|---|
| base/editorial-palette.css | .dockAdd | color | .dockAdd posterior, importante |
| base/editorial-palette.css | .publicFooter a | color | grupo editorial final, importante |
| duplicates/mobile-layout.css | .duplicateTrashCopies | width, max-width | regla posterior, importante |
| gallery/proportions.css | .galleryAlbumsRoot .samsungAlbumTile .albumMeta b | color | regla Samsung posterior; otras 3 vistas conservan color previo |
| gallery/proportions.css | .galleryAlbumsRoot .samsungAlbumTile .albumMeta small | color | regla Samsung posterior; otras 3 vistas conservan color previo |
| gallery/unified-library.css | .dockAdd | border, background, color | regla posterior; cursor y estado abierto conservados |
| gallery/unified-library.css | .folderPreview | display, border, background | regla propia posterior; geometría compartida y .contentTile .mediaPreview conservadas |
| media/details.css | .mediaDetailsSheet (max-width: 520px) | width | regla posterior del mismo ámbito, importante |

No se cambian los valores ganadores ni el orden de las 42 hojas de arranque. Se separan solo las propiedades necesarias de los grupos; una reducción de declaraciones no implica reducir bytes de fuente en cada hoja. La auditoría estática local sobre 44 hojas (42 arranque, lector y página pública) da **8 → 0** solapamientos y conserva los 66 candidatos entre hojas. El control de CI evalúa las 48 hojas completas. La prueba histórica reconstruye únicamente las ocho ediciones y mantiene los hashes anteriores; no se cambian esos hashes.

## 66 diferencias entre hojas: decisión conservadora

No son 66 duplicados confirmados; son 66 selectores con al menos una propiedad de valores distintos. El inventario reproducible agrupa 37 de tema/editorial, 16 de galería y sus variantes, 7 de duplicados/layout, 3 de multimedia/visor y 3 de entradas pública/privada. La decisión es conservar estos candidatos: algunos son ganadores de cascada o temas independientes, otros merecen investigación por incidencia; no hay equivalencia completa demostrada para retirar su contexto. No mezclar estilos de `public/cloud-info.css` con el PWA. La clase `stf__wrapper` la genera PageFlip y se conserva; no es código muerto.

## Dependencias

`package.json` y lockfile intactos. React y React DOM arrancan la interfaz; Transformers se usa en IA y el postbuild copia runtime ONNX de la versión fijada; PageFlip genera el lector; Vite, plugins React y Cloudflare, TypeScript, tipos React/DOM y Workers y Wrangler intervienen en compilación, validación o publicación. No se encontró una dependencia directa demostrablemente prescindible. No actualizar ni eliminar dependencias transitivas por coincidencia de nombre. Mantener `npm ci` y presupuestos originales.

## Validación

Comparación de propiedades CSS computadas y geometría antes/después en 11 configuraciones de viewport, controles históricos sin relajar, auditoría estática, pruebas de galería y navegación, TypeScript, compilación y presupuesto. El ejecutable Chromium local de este entorno no está instalado correctamente; el control computado se ejecuta en GitHub Actions. No se declara prueba física del S23 Ultra por estos resultados.
