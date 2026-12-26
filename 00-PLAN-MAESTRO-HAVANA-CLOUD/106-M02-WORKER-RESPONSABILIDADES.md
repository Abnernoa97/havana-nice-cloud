# M02 — Separación de responsabilidades del Worker principal

Base verificada: `fb3a9aa28eb8d5e4e9de335797a405f257cf801d`, Worker 1601. `worker/index.ts`: 5,210 líneas antes de M02.

## M02.1 — Autenticación, Google HTTP y contratos
- PR #84 integrado en `e320c31728bcb03e15fea1cd5ddb0d35868eeb46`. CI 52005249646, ambos jobs aprobados. Cloudflare compiló candidato 1602 (build e9fd8e7d-e0bf-4df5-a084-8a4bfd515fa7); 22 bindings y runtime idénticos.
- Dueños: auth/session.ts, auth/routes.ts, google/transport.ts, contracts/records.ts, http/response.ts.
- El cuerpo de GoogleAccountStore y las rutas privadas se conservaron exactamente. Se unificaron campos repetidos de cuentas; refreshToken solo en la cuenta persistida.
- index.ts: 4,700 líneas. Publicación es independiente del merge; exigir autorización, preflight y rollback del protocolo vigente.

## M02.2 — Audio: catálogo, carpetas, papelera reversible y streaming
- Candidato: worker/audio/routes.ts; invocación exclusivamente detrás de autenticación y solo para rutas de audio. Se conservan los métodos RPC, rutas y status HTTP, rango y streaming sin buffering; flujos de subida permanecen intactos.
- Un validador compartido de selección (1–30 UUID deduplicados), sin operaciones de storage ante entrada inválida.
- index.ts candidato: 4,495 líneas. Validación local: 74 regresiones existentes + prueba sintética de las rutas de audio; exigir CI exacta antes de merge.

## M02.05–M02.10 — Candidato de separación completa

- M02.05: Audio y libros tienen propietarios persistentes separados (AudioStore y BookStore).
- M02.06: catálogo, carpetas, movimientos, selección, duplicados y papelera distribuidos por dominio.
- M02.07: entrega de archivos, miniaturas y previews en media/delivery-routes.ts; rutas de proveedores intactas.
- M02.08: HTTP de sesiones Google, Drime, OPFS y registro nativo separado por proveedor.
- M02.09: GoogleAccountStore conserva su nombre y 99 delegaciones explícitas; GalleryStore comparte las revisiones, coalescers y cachés originales; audio, libros, sesiones y login comparten ctx y SqlAudit, sin migración ni nuevo Durable Object.
- M02.10: index.ts queda en 127 líneas; selección de papelera deduplicada sin alterar los límites 500/30; import de mantenimiento no utilizado eliminado. Auditoría de fuentes reales y pines Git; regresión local de 74 pruebas de entrega. CI 52008880895: TypeScript estricto, regresiones PWA/Worker, regresiones ampliadas, compilación y pruebas Chromium aprobadas; el guard de integridad exigía la ubicación antigua de un import, actualizado al contrato canónico de los dos propietarios. Candidato final pendiente de repetir CI completa. Producción 1602 debe mantenerse sin cambios hasta autorización expresa de promoción.

No modificar Android, PWA, motor de transferencia, SQL ni almacenamiento de proveedores. No realizar descargas ni migraciones masivas.
