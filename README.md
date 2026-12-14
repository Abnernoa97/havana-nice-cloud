# HAVANA CLOUD

Nube privada multiproveedor de HAVANA NICE, independiente de HAVANA NICE V2. PWA React/Vite, Android nativo, Cloudflare Workers y Durable Objects SQLite; almacenamiento Google Drive y Drime.

**Fuente única de trabajo: [Plan Maestro HAVANA CLOUD](00-PLAN-MAESTRO-HAVANA-CLOUD/00-LEER-PRIMERO.md).** Consultar allí versión de producción, estado Android, evidencia QA, prioridades, excepciones y reversión. No mantener números de producción duplicados en README.

## Organización del repositorio

| Ruta | Responsabilidad |
|---|---|
| `src/` | PWA, componentes, navegación, galería, AUDIO, offline |
| `worker/` | API privada, autorización, catálogo y coordinación persistente |
| `integrations/` | Integraciones proveedor |
| `android/` | App nativa y puentes, firma y motores |
| `tests/`, `scripts/` | Regresiones, auditorías y pruebas de navegador |
| `00-PLAN-MAESTRO-HAVANA-CLOUD/` | Único plan, contratos y evidencia |
| `docs/` | Referencias técnicas específicas |

## Acceso y publicación

- Web privada: https://havana-nice-cloud.soloaplicaciones97.workers.dev/
- Android: [APK vigente](https://github.com/Abnernoa97/havana-nice-cloud/releases/download/android-current/HAVANA-NICE-CLOUD-latest.apk). Consultar [manifiesto aprobado](releases/android-batch.json); no inferir versión instalada. Conservar package y firma, instalar encima, sin purgar datos.
- GitHub main es fuente de producción; Cloudflare Builds compila y sube candidatos con `wrangler versions upload`, sin promoción automática. CI principal `havana-cloud-main-ci.yml` no despliega. APK se publica por ejecución explícita conforme al workflow y manifiesto.
- Antes de publicar: verificar pruebas exactas, build, alcance, transferencias y autorización; conservar reversión. No escribir datos reales en QA.

## Seguridad

Los secretos no se incluyen en fuente. Sesión firmada HttpOnly/Secure/SameSite; autenticación y autorización en servidor. Conservar originales byte a byte; derivados de visualización no reemplazan originales. No eliminar cachés privadas, sesiones, cuentas ni archivos como parte de una limpieza documental. Configuración OAuth y detalles históricos: consultar código/configuración vigente y [README anterior íntegro](https://github.com/Abnernoa97/havana-nice-cloud/blob/42cf4326e81f0bc0e47180f04047fc6fa212c62e/README.md), cuyos números de versión, proveedores futuros y límites de noviembre NO son el estado actual.

## Historial y mantenimiento

[Plan Maestro](00-PLAN-MAESTRO-HAVANA-CLOUD/00-LEER-PRIMERO.md) organiza arquitectura, SQL, motores, interfaz, seguridad y validación. Los 93 documentos retirados conservan sus versiones en Git; no duplicarlos como planes activos. Las rutas QA se preservan. La modularización se ejecutará por lotes pequeños tras las validaciones pendientes, sin alterar motores ni comportamiento por rutina.
