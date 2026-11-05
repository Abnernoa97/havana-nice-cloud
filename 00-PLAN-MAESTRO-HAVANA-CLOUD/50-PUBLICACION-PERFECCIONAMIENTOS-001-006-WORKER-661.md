# HAVANA CLOUD — Acta de publicación extraordinaria · perfeccionamientos 001–006

**Autorización:** el propietario solicitó detener el paquete en seis (sin esperar diez), publicar ahora y pasar a perfeccionar el módulo de IA.

## Despliegue verificado en Cloudflare

- **Worker nuevo:** **661**, versión `42b612cd-b64f-4334-b2b7-3663df6381c3`.
- **Despliegue 100 % confirmado por lectura posterior API:** `6a38f48f-2f6b-4082-ab7d-866555c908f6`; creado el **05/11/2026 21:07:11 UTC**.
- **Worker anterior para rollback:** **648**, versión `e197ea1f-200d-4961-9b26-65e3a5f6d1ce`; deployment `ccaddbcc-d14e-44b0-a1a6-d2cab7011886`.
- **Fuente exacta compilada:** `ccc7a99018654144b3dae7c0494f379b9cdb2d97` (GitHub). Al momento de autorizar la publicación, la cabeza `a5d82b9a60064cee5e115201786f2a48fff4d794` solo tenía un commit documental adicional; comparación GitHub confirmó **ningún cambio de código** posterior a la compilación.
- **Compilación oficial Cloudflare Builds:** `2b5dd09c-ee18-4faf-8627-1d7de5aceed9`, exitosa y asociada exactamente al SHA `ccc7a990...`.
- **CI GitHub Actions:** [42107286892](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42107286892), **2/2 SUCCESS**, suite PWA/Worker, TypeScript, regresiones y Chromium sintético; no despliega por sí misma.
- **Comparación de runtime nuevo/antiguo:** las **siete vinculaciones** mantienen nombres y tipos, incluida la clase Durable Object `GoogleAccountStore` (SQLite). Misma compatibilidad `2026-10-05`, modelo `standard`, CSP, políticas, encabezados, SPA y rutas `/api/*`. No se eliminaron datos, secretos, cuentas, copias locales ni recursos Android.
- **Alcance:** se promovió una versión ya compilada a 100 % mediante API de despliegue; no se hizo `wrangler deploy` desde un entorno diferente ni se reconstruyeron manualmente los activos.

## Seis mejoras publicadas

| Número | Cambio |
|---|---|
| **001** | Smart Offline Sync recuenta desde el catálogo local cuando arranca sin obligar a pulsar «Sincronizar ahora»; no muestra ceros ficticios mientras verifica. |
| **002** | Inicio y cada carpeta/subcarpeta futura recuerdan independientemente Lista/Grande/Mediana/Pequeña por dispositivo; Papelera independiente. |
| **003** | Eliminado el paso obsoleto de pegar enlace de Google Cloud, su código y CSS; OAuth «Vincular Google Drive» intacto. |
| **004** | Las cuentas vinculadas se agrupan dentro del acordeón «N de N autorizaciones», cerrado normalmente. |
| **005** | Retirado el párrafo explicativo largo de Smart Offline Sync y su CSS huérfano. |
| **006** | PDFs antiguos en Papelera muestran marcador de documento, no miniatura rota; fallos remotos muestran causa persistente y el servidor devuelve código HTTP de Google, conservando barreras del borrado. |

**También incluidos:** lotes CSS **025–030** previamente aprobados en `main`, pendientes de publicación desde Worker 648.

## Comprobación tras publicación

Verificación externa desde el navegador automático del asistente **no disponible** (no se pudo abrir la URL de Workers desde esa herramienta). No se declara prueba física hasta que el propietario abra su PWA instalada en Samsung/iPhone/PC. Priorizar controles seguros de Perfil, Galería y Offline. **Para PDF `menu_pirris.pdf`: no se ha confirmado ni borrado su registro real**; probar solo ese elemento y capturar texto del fallo, si persiste, antes de decidir cualquier operación destructiva.

Se conserva Worker 648 para vuelta atrás si la prueba física descubre una regresión. No se modifica manualmente la instalación Android 1.1.13 ni cachés de la PWA.

## Próxima etapa

El usuario ordenó detener aquí el paquete y concentrarse en **módulo de IA**. El próximo perfeccionamiento comienza como etapa nueva, sobre la base publicada Worker 661; no acumular tareas ficticias ni reiniciar el plan de CSS.
