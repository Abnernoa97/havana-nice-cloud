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

## Siguiente secuencia M02 (pendiente; no declarar cerrada)
1. Completar el propietario de almacenamiento de Audio y libros (sin alterar claves, transacciones ni RPC público).
2. Separar HTTP de catálogo y carpetas, movimientos y papelera; conservar lecturas puntuales, revisiones y contratos.
3. Separar HTTP de entrega de originales, miniaturas y vídeo; cada proveedor conserva su ruta validada (DR-R05 y Google).
4. Separar HTTP de Google/OPFS, registro y transferencias; conservar identidad, idempotencia, reanudación y límites exactos.
5. Separar responsabilidades persistentes del Durable Object por dominio (cuentas, catálogo, carpetas, sesiones, Drime y multimedia), conservando la identidad de la clase, claves, límites y llamadas RPC.
6. Inventario final de alcanzabilidad, duplicados semánticos demostrados, código muerto y dependencias; pruebas de equivalencia y compilación final. No eliminar compatibilidad activa por parecido de código.

No migrar datos, borrar copias, cambiar el motor de subida ni modificar la interfaz o aplicaciones nativas. Lotes pequeños, pruebas sin cuentas reales, preservación de pines de producción, aprobación separada para promoción. No declarar equivalencia física hasta una prueba del teléfono.
