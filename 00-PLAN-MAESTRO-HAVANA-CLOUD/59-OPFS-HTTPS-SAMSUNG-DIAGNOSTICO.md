# HAVANA CLOUD — Diagnóstico OPFS por HTTPS aislado

**Estado:** preparado en main; sin alterar la PWA de producción. Pendiente verificación física del Samsung.

## Diseño

- Código: `scripts/opfs-https-qa-worker.mjs`. Worker independiente y sin bindings, cookies, API, acceso a Drive ni contenido privado.
- Pruebas: `tests/opfs-https-page-contract.test.mjs` (contrato HTTP, seguridad y sintaxis).
- La página no ejecuta operaciones OPFS por sí sola: botones separados para consulta y para archivo sintético.
- `navigator.storage.getDirectory()`, `estimate()` y `persisted()` son consultas; no se llama a `persist()`.
- La prueba opcional escribe bytes sintéticos en una carpeta con nombre aleatorio, verifica lectura exacta y ejecuta borrado y confirmación de ausencia.
- La cuota se refiere exclusivamente al origen del Worker de pruebas, no al origen de HAVANA CLOUD.
- No se envía el resultado a servidores; el usuario debe copiarlo voluntariamente.

## Samsung

1. Abrir enlace HTTPS independiente en Chrome normal, sin modo incógnito.
2. Tocar **Comprobar OPFS**; comprobar HTTPS, API y raíz.
3. Tocar **Escribir, leer y borrar** y confirmar archivo eliminado.
4. Copiar resultado o compartir captura.

**Importante:** el punto 12 del Plan Maestro 57 sigue sin tachar hasta realizar la prueba físicamente. No se ha instalado reproductor de videos offline ni alterado el Worker 673.