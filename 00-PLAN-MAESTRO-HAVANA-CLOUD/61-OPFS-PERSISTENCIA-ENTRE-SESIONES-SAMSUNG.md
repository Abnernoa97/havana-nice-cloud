# HAVANA CLOUD — Diagnóstico de persistencia de video OPFS entre sesiones

**Estado:** código de QA creado, pendiente de CI y publicación aislada. La PWA productiva no se modifica.

## Qué cambia

- Página aislada de pruebas, sección 3: botón **Recuperar video después de reabrir**.
- Al crear el video sintético se escribe en el mismo directorio OPFS un manifiesto pequeño `sample-manifest.json` con nombre de archivo fijo, MIME, tamaño y SHA-256. No se guarda ningún dato personal.
- Tras cerrar y reabrir la pestaña, el botón recupera el manifiesto, valida forma y tamaño, reabre el archivo MP4/WebM desde OPFS y verifica **tamaño y SHA-256**. No necesita la variable RAM anterior.
- No se usa IndexedDB, Cache Storage, Drive, red de datos ni permiso de archivos. El directorio es solo de la página aislada.
- El botón de borrar elimina el directorio con el archivo y el manifiesto.

## Prueba física pendiente

1. Con internet, abrir `https://havana-cloud-opfs-qa.soloaplicaciones97.workers.dev/` y pulsar **Crear y guardar video**.
2. **Cerrar la pestaña completamente**, no solo cambiar de aplicación.
3. Abrir de nuevo la misma dirección **con internet**, bajar a sección 3 y pulsar **Recuperar video después de reabrir**.
4. Confirmar `video.restored:true`, `stored:true`, `exact:true`, `error:null`.
5. Sin cerrar la pestaña, activar modo avión, reproducir y adelantar; confirmar `playedOffline:true` y `seeked:true`.
6. Reactivar internet y borrar video de prueba; confirmar `deleted:true`.

**Importante:** esta página no instala Service Worker. Si se cierra y se intenta abrir sin conexión, puede fallar la carga del HTML aunque el archivo OPFS persista. Esta prueba separa deliberadamente persistencia del archivo de disponibilidad offline de la interfaz. No acredita todavía persistencia tras reinicio del teléfono ni PWA real.
