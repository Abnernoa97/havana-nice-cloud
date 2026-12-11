# Consolidación integral · 10 diciembre 2026

Baseline de producción 1.1.37 / 39, commit ca79246eb40442d2944ccfd329bc174752d0f95d. Única rama main. No publicar APK ni Worker desde este paquete de preparación.

## A. Módulos
page-flip.d.ts es declaración ambiental de la librería page-flip (TypeScript incluye src). Los otros tres módulos de offline-video son contratos aislados con pruebas específicas; no son código muerto confirmado. Mantener hasta moverlos junto a sus pruebas con todas las referencias revisadas. Inventario automatizado scripts/consolidation-audit.mjs.

## B. APK no depurable
Candidato 1.1.38 / 40, mismo applicationId y certificado original; build release sin minificación, pruebas release, verificación de aapt sin application-debuggable. Workflow separado NO RELEASE. No sustituir el APK estable hasta instalación encima de 1.1.37 en dispositivo de prueba y comprobar inventario, cola, WebView, fotos, videos, notificaciones y reintentos. No cambiar firma, desinstalar ni limpiar datos. La clave debug histórica sigue siendo la misma; no confundir build release con migración de clave. Una vez probado, integrar el canal estable mediante un nuevo manifiesto aprobado.

## C. main
Protección formal requiere administrador: bloquear force push y eliminación, exigir checks de calidad y compilación cuando apliquen, establecer una política que no bloquee el flujo de rama única, y proteger cambios de workflows. No declarar activo sin leer la regla resultante. El publicador comprueba también integraciones y configuración TS frente al SHA de QA.

## D. 20 GB
Conservar producción 4 GiB. El código admite 20.000.000.000 bytes con partes de 5 MiB (3815 partes). Validar 4 GiB, 8 GB si se introduce escalón probado, y 20 GB con archivos de prueba, interrupciones, muerte del proceso, cuota, dos dispositivos, digest SHA-256 completo y tamaño final, sin tocar colas existentes. Solo activar 20000mb con evidencia física y autorización de promoción. Volver a 4096 si falla; no negar journals ya iniciados.

## E. Central files
Primera extracción: normalización de cuota Drime a quota.mjs con reexportación compatible. Presupuesto de no crecimiento de los cinco archivos centrales; siguientes cortes: Worker rutas/auth/Drive por responsabilidad; App composición de pantallas, navegación y catálogo; offline engine separar funciones puras de IO manteniendo serialización y DB; visor fuentes y ciclo de vida; transport por tipo de operación. Cada corte requiere compilación, regresión y comparación de rendimiento antes de promoción. No mover almacenamiento, cambiar contratos ni duplicar motores.

### Corte 2 — organización OPFS
Los tres contratos de laboratorio se trasladaron sin cambiar sus blobs a `tests/fixtures/opfs/`. Se actualizaron las tres suites y el navegador sintético. Las declaraciones `.d.ts` no son módulos de runtime; siguen dentro de TypeScript. El inventario valida los cuatro archivos en sus ubicaciones reales. No se modifican bases, permisos, archivos de usuario ni APIs.

### Corte 3 — transporte Drime
Separación literal de validadores y sondas sintéticas en transport-validation.mjs y transport-synthetic-probes.mjs. DrimeTransport conserva constructor, API pública y contexto this; misma cuota, tamaño de partes, validación R2, autenticación, URLs y recibos. No se activa ninguna sonda ni se despliega. Tamaño del archivo central: 39519 → 29764 caracteres. Pendiente QA integral.

### Corte 4 — motor offline
Validadores de fuente y lectura de imagen acotada a photo-source-validation.ts; identidad, huella de catálogo, presupuesto de recibos y reconciliación pura a receipt-policy.ts. El motor mantiene fachada compatible, IndexedDB, nombres de caché, transacciones, bloqueo de escrituras y rollback físico. Pruebas siguen verificando los cuerpos reales de políticas; laboratorio recompone los módulos sin datos privados. Motor 44408 → 38821 caracteres. Sin deploy.

### Corte 5 — visor de fotos
usePhotoGestures.ts es el propietario de pinch, pan, doble toque, RAF y limpieza de eventos. ViewerPhotoSurface conserva las capas de carga, prueba de sesión y controles. Mismos refs, límites, temporizadores, dependencias y orden de efectos; prueba de zoom sobre propietario real. 38342 → 25722 caracteres. Sin despliegue; QA pendiente.

### Corte 6 — App, acciones de álbum
Se extraen las tres acciones rename/move/delete sin cambiar sus cuerpos. El propietario folder-actions.ts conserva bloqueo offline, actualizaciones optimistas, rollback, reconciliación, llamadas y límites de lotes. App conecta los mismos estados y callbacks sin cambiar navegación. 198169 → 191751 caracteres. Sin deploy; QA pendiente.
