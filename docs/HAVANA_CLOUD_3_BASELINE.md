# HAVANA CLOUD 3 — Punto de recuperación

**Fecha:** 2026-10-10  
**Proyecto:** HAVANA NICE CLOUD (no confundir con la web comercial, PWA de músicos ni DJ NOA)  
**Repositorio:** `Abnernoa97/havana-nice-cloud`  
**Rama de respaldo:** `havana-cloud-3`  
**Commit EXACTO del código resguardado:** `bf80ea5984015bb17845e2d707b1a03aedf81ca1`

## Restauración

Recuperar el árbol de código del commit EXACTO `bf80ea5984015bb17845e2d707b1a03aedf81ca1`. La rama `havana-cloud-3` fue creada apuntando directamente a ese commit y **no se debe mover, sobrescribir ni utilizar como rama de desarrollo**. Continuar desarrollando en `main` o en una rama de trabajo independiente.

**Importante:** este es un punto de recuperación del **código del repositorio Git**, NO una copia de las nueve cuentas de Google Drive, sus contenidos, las bases de datos de Cloudflare, ni las copias offline privadas del teléfono. No se presume que se haya compilado, desplegado o probado de extremo a extremo este commit exacto.

El respaldo anterior `havana-cloud-2` permanece separado e intacto (puntero documental `e7649637b64ea160635aec563c829b85940e4ee1`; recuperación de código anterior `b7f1c9185cabc0b7c84059c9090b492387704744`).

## Funciones incluidas en el snapshot de HAVANA CLOUD 3

- Galería React/TypeScript/Vite con experiencia visual inspirada en la galería nativa Samsung, conservando la barra inferior propia.
- API Cloudflare Workers, almacenamiento Google Drive con múltiples cuentas, sesiones y catálogo unificado.
- Android WebView y reproductor nativo Media3, subidas y descargas nativas.
- Visor progresivo de imágenes (miniatura, preview, original); zoom, gestos y navegación.
- Virtualización y optimizaciones de memoria; herramientas de biblioteca inteligente y análisis de duplicados/similares/calidad.
- Smart Offline Sync para imágenes **opt-in** en Perfil → Biblioteca sin conexión.
  - Catálogo privado IndexedDB (`hn-cloud-private-offline-v1`), copias derivadas en Cache Storage (`hn-cloud-private-photos-v1`), Service Worker `public/sw.js`.
  - Miniaturas y previews de imágenes solamente; sincronización incremental, contadores, límite local 512 MB / 2 GB / 5 GB / 10 GB, controles de borrado local, protección de escritura sin conexión.
  - Progreso visible de miniaturas, previews y bytes guardados; cambios recientes en `src/offline.ts`, `src/main.tsx` y `public/sw.js`.
  - Las copias offline no aparecen en la galería nativa normal de Android.

## Pruebas e información reportadas por el usuario

- El 2026-10-10 se observaron 1,626 de 1,627 miniaturas y 1,626 de 1,627 fotos para abrir offline; 327.3 MB locales; mensaje de dos operaciones no disponibles. **Observación de dispositivo, no prueba de todo el catálogo**.
- El usuario confirmó que abrió fotografías en el teléfono vivo Android 16 en modo avión sin conexión; **no revisó las 1,627 individualmente**.
- El usuario reportó un error de video nativo bajo modo avión: `UnknownHostException` al acceder a `havana-nice-cloud.soloaplicaciones97.workers.dev`; diagnóstico de red, no de codec. El reproductor nativo tiene `SimpleCache` LRU de 512 MB, pero NO existe descarga offline completa/garantizada de videos.

## Reglas de protección de originales (innegociables)

1. Google Drive sigue siendo fuente de los originales; no modificar, recomprimir, reemplazar, reducir resolución ni alterar metadatos originales por una optimización de vista.
2. Cualquier futura versión optimizada de un video debe ser una **copia derivada separada**; debe preservarse el original byte a byte.
3. Las operaciones offline jamás deben eliminar, mover ni sobrescribir archivos remotos; borrar offline solo elimina copias locales.
4. No guardar automáticamente originales, videos completos o credenciales en el sistema Web offline de fotografías.
5. Videos offline futuros: únicamente seleccionados conscientemente por el usuario, control explícito de almacenamiento, integridad verificada, protección de sesiones y borrado privado seguro.
6. No manipular conexiones OAuth ni ramas de respaldo sin necesidad.

## Siguiente fase (NO incluida en el snapshot)

Explorar videos seleccionados para uso offline mediante Android Media3 con validación de descarga completa, integridad, almacenamiento privado y tamaño; no confundir caché temporal de reproducción con disponibilidad offline garantizada. Mantener por separado cualquier tarea de transcodificación opcional y nunca alterar el video original. Validar compilación Android, navegador y teléfono antes de considerarlo estable.

---
**Nota de trazabilidad:** Este archivo documental se añadió **después** de crear la rama de respaldo, en `main`; el commit de documentación no debe confundirse con el commit exacto de recuperación `bf80ea5984015bb17845e2d707b1a03aedf81ca1`.
