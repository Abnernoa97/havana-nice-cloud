# 06 · MAPA DE DEPENDENCIAS, MÉTRICAS Y MATRIZ DE VERIFICACIÓN

**CORTE DE MÉTRICAS:** los conteos y dependencias registrados en este documento son una fotografía de la auditoría inicial. Estado funcional actual: Worker 398, pruebas Samsung 397 10/10 y 398 7/7; GitHub CI sin despliegue integrado por PR #43. No usar métricas antiguas para afirmar progreso no comprobado.

**Regla de medición:** valores reportados por el usuario son evidencia preliminar y se identifican como tales; las métricas instrumentadas se capturan por dispositivo/versión/red, sin leer fotos ni datos privados.

## A. Dependencias por dominio (fuente de verdad)

| Dominio | Entrada | Dependencia / salida | Datos que NO deben cambiar | Fallo de seguridad |
|---|---|---|---|---|
| Autenticación | WebView/PWA -> /api/auth/* | Worker -> DO para login y tokens | Sesión, cookies, token almacén | Auth 401 / acceso cruzado |
| Catálogo | PWA -> /api/bootstrap | Worker -> DO (revisión/usuarios/álbumes/medios) | Orden, IDs, versiones, padres | 304 sin catálogo válido |
| Miniatura | <img> /api/media/:key/thumbnail | Worker -> Google Drive → navegador/SW/IDB | Imagen, ACL, revisión | Espera 12s y fallback cíclico |
| Preview/zoom | PWA o Canvas → /api/media/:key/preview/content | Worker/Drive + decodificación | Controles/zoom/posición | Negros, cambios tardíos |
| Video | PWA → bridge → Media3 /api/media/:key/content | HTTP Range + cookie + decoder + SimpleCache | Primer fotograma, audio, seek | Codec HDR, rango no soportado |
| Upload | Selector SAF → WorkManager | URI persistente → Worker/Drive + catalog register | Cola, idempotencia, archivo original | Duplicar o perder subida |
| Sync Drive | Temporizador o solicitud manual | DO accounts/catálogo + Drive list | Eliminaciones voluntarias, orden | Reimportar borrados |
| Offline | Smart Sync → SW/IDB/Cache Storage | Caché privada derivada | Sesión, versión de foto, privacidad | Cache fuga / invariante rota |
| IA visual | Acción explícita → worker | WASM local + IDB local | UI, batería, datos | Indexado agresivo, errores dinámicos |
| V2 | Worker `havana-nice-v2-dev` | DO `CHAT_ROOMS` + D1 `DB` | Cuentas/DO/Drive de CLOUD oficial | Mezclar namespaces |
| Releases | GitHub Actions / Wrangler | Certificado Android / Worker deployment | Aplicación instalada + caché + backend | APK distinta firma, deploy inadvertido |

**Observación:** rutas exactas `/preview/content` y otros formatos pueden variar; antes de implementar se confirmarán contra `worker/index.ts`/capturas de tráfico. Esta fila representa flujo funcional, no contrato aprobado de URL.

## B. Pruebas de rendimiento a instrumentar

| ID medición | Qué se mide | Método | Línea base preliminar | Cierre requerido |
|---|---|---|---|---|
| PERF-01 | T. login visible | Desde app fría hasta autenticación | Sin medición | p50/p95 objetivo acordado |
| PERF-02 | T. catálogo recibido | Solicitud /api/bootstrap 200/304 con fases DO | Sin medición | Traza y cuota DO por caso |
| PERF-03 | Primer pixel miniatura | Seleccionar mismo álbum y cronómetro instrumentado | Oficial ~1 s **relatado** | No regresión medida |
| PERF-04 | Cuadrícula completa | Mismo álbum/red y count de imágenes pintadas | NATIVO LAB ~30–40 s **relatado** | Comparar fría/caliente |
| PERF-05 | Abrir preview | Desde tap a primera imagen | Piloto ~13–15 s **relatado** | p50/p95 y cero imagen negra prolongada |
| PERF-06 | Swipe/zoom | FPS, jank, input latency, viewport | Sin medición | Fluidez y UI conservada |
| PERF-07 | Video primer fotograma | Intent start → `onRenderedFirstFrame` | Piloto ~13–15 s **relatado**, NO mismo que reproducción confirmada | Ver timings detallados |
| PERF-08 | Seek/red | Latencia seek, buffer stalls, rangos | Sin medición | reproducción consistente |
| PERF-09 | HEVC/HDR | Media3 capacidades/códec fallback | Antecedente de error Vivo HEVC | Matriz compatible/incompatible clara |
| PERF-10 | Consumo cache | bytes SW/IDB/Media3/RAM por sesión | 512 MiB de techo cache Media3 por código | Sin crecimiento no acotado |
| PERF-11 | SQL DO | rowsRead/rowsWritten por bootstrap y sync | Sin valores actuales en esta auditoría | Cuota y costo medidos |
| PERF-12 | CPU, memoria, batería | 10–30min de galería + reproducción | Sin medición | sin fugas y estable |
| PERF-13 | Riesgo multi-dispositivo | Dos sesiones, misma cuenta, cambios simultáneos | Sin medición | sincronización y versionado seguros |
| PERF-14 | Wi-Fi/datos/offline | cambio de red durante carga y sync | Sin medición | recuperación sin bucle |

**Política para metas:** primero medir p50/p95 real y aprobar valores objetivo; no inventar FPS, MB/s ni latencias.

## C. Matriz de pruebas de regresión antes de cada publicación

| Camino | PWA Android WebView | Android oficial | NATIVO LAB | Chrome escritorio | Notas |
|---|---|---|---|---|---|
| Sesión/lanzamiento | [ ] | [ ] | [ ] | [ ] | primer inicio y sesión existente |
| Galería/lista/álbum | [ ] | [ ] | [ ] | [ ] | mismo álbum, mismo orden |
| Primera miniatura y scroll | [ ] | [ ] | [ ] | [ ] | carga fría/caliente |
| Preview, original, doble tap y zoom | [ ] | [ ] | [ ] | [ ] | sin imagen en negro |
| Video 1080p compatible | [ ] | [ ] | [ ] | [ ] | poster vs primer fotograma |
| Video HEVC/HDR afectado | [ ] | [ ] | [ ] | [ ] | error de decoder documentado |
| Play, seek, pausa, back | [ ] | [ ] | [ ] | [ ] | Media3 o web |
| Subida múltiple y reanudación | [ ] | [ ] | [ ] | [ ] | permisos, cola, confirmación |
| Sync automática y manual | [ ] | [ ] | [ ] | [ ] | sin reimportar borrados |
| Offline cat + thumbnail/preview | [ ] | [ ] | [ ] | [ ] | caché privada y límites |
| Logout, re-login y revocación | [ ] | [ ] | [ ] | [ ] | no compartir datos |
| Edición/borrado/papelera ficticia | [ ] | [ ] | [ ] | [ ] | SOLO test aislado, nunca Drive real |
| Actualizar APK conservando datos | N/A | [ ] | [ ] | N/A | firma estable / código mayor |
| Fondo/suspensión/reanudación | [ ] | [ ] | [ ] | [ ] | no jobs simultáneos |
| Accesibilidad y UI pixel-parity | [ ] | [ ] | [ ] | [ ] | capturas comparables |

No se marca un cuadro si no hay prueba con fecha, versión y dispositivo, documentada en [05-BITACORA-Y-DECISIONES.md](05-BITACORA-Y-DECISIONES.md).

## D. Inventario operativo de riesgos prioritarios

| ID | Severidad inicial | Riesgo | Verificar antes de intervenir |
|---|---|---|---|
| R01 | CRÍTICA | Al editar `main`, despliegue Cloudflare sin aprobación | Config real Git→Worker y branch protection (actualmente no protegida) |
| R02 | CRÍTICA | Firma APK piloto incompatible, desinstalación forzada | Huella histórica vs `.ci/debug.keystore.b64` |
| R03 | ALTA | PR #39 modifica código Android compartido | Diff y ABI antes de merge |
| R04 | ALTA | Latencia NATIVO LAB 13–40 s | Tracing de red/caché/decoder en teléfono |
| R05 | ALTA | 26 ramas divergentes y 16 PR no resueltos | Inventario y dependencias |
| R06 | ALTA | 24 workflows con fases y permisos distintos | Sustitución de checks sin pérdida de cobertura |
| R07 | ALTA | `latest` dependencias y falta de lockfile | npm ci limpio + pinning |
| R08 | ALTA | Frontend monolítico y CSS superpuesto | Capturas y tests visuales |
| R09 | ALTA | Volumen de lecturas DO por bootstrap/sync | Instrumentación por operación |
| R10 | ALTA | Session/caché privada cross-user | Logout/401 y revocación |
| R11 | MEDIA-ALTA | Dos excepciones especiales de video histórico | Control de errores HEVC, cache key |
| R12 | MEDIA | Proveedores futuros presentados como disponibles | Separar declarativos de operativos |
| R13 | MEDIA | README desfasado de la configuración actual | Documentación generada/validada |
| R14 | MEDIA | Widget V2 reservado en CLOUD original | No integrar datos de V2 sin contrato |

## E. Registro de evidencia de cada prueba

```text
ID del tablero: Gxx-yy / PERF-nn
Fecha/hora local:
Dispositivo / Android / WebView:
PWA / versión APK / paquete / SHA256 cert:
Git SHA / Worker deployment ID:
Red Wi-Fi / móvil / offline / señal:
Condiciones: arranque en frío / caliente / caché existente
Acción exacta:
Valor p50 / p95 / rango / n=:
Resultado:
Error/trace anonimizados:
Impacto visual y de privacidad:
Rollback si aplica:
Link CI/PR:
Criterio cumplido (Sí/No):
```

**No adjuntar credenciales, cookies, contraseñas, metadatos privados o medios personales al repositorio.** Registrar sólo métricas estructurales/anónimas.

## F. Puntos de control para «super limpieza»

- **Sin limpieza destructiva** cuando hay firmas, dependencias o fallos sin resolver.
- Resultado esperado: menos código ejecutable innecesario, menos ramas con destino incierto, menos gates redundantes, releases reproducibles y **cero pérdida de comportamiento**.
- Se contabiliza trabajo eliminado en términos concretos: `rama refs verificadas`, `PR resueltos`, `workflows retirados con sustituto`, `archivos/rutas comprobados inalcanzables`, `reglas CSS redundantes demostradas`, `MB ahorrados medidos`. Nunca usar números imaginados.
- Un cierre final válido requiere métricas, evidencias y aprobación; no basta que un branch compile.
