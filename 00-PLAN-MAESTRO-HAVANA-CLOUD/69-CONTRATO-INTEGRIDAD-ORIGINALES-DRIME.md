> **CONTRATO VIGENTE DE INTEGRIDAD — corte 14 dic 2026.** Conservar el requisito de bytes originales; la evidencia y límites concretos corresponden a su revisión. Estado vigente y prioridades: [Plan Maestro único](00-LEER-PRIMERO.md). Lo que sigue conserva evidencia de su fecha original; no reactivar acciones, límites, versiones o compuertas históricas por rutina.

# HAVANA CLOUD — Contrato de integridad de originales Drime
Fecha: 5 diciembre 2026, hora de México. Auditoría de fuentes oficiales y código del commit 1e92740f1ec44afb4c72304494274e8492aaee44. Aplica a Android y PWA; preserva la independencia de Google Drive y Drime.

## 1. Requisito innegociable
El archivo seleccionado por el usuario es el original maestro. Su contenido, formato, resolución, bitrate, audio y metadatos embebidos deben conservarse byte por byte. No convertir a PDF, JPEG, MP4 ni otro formato para guardar el maestro. No confundir fragmentación de transporte, ZIP sin pérdida y derivados de visualización con modificación del original. El usuario puede decidir explícitamente subir un archivo previamente convertido, pero el sistema preservará los bytes de ese archivo seleccionado.

## 2. Fuentes primarias verificadas
- https://drime.cloud/support/drive/file-format-support (actualizado 24 octubre 2026): conserva archivos tal como se reciben; HEIC/HEIF y RAW se previsualizan sin sustituir el maestro; conversión explícita es una operación distinta; algunos formatos se convierten localmente para reproducción.
- https://drime.cloud/support/drive/download-files-and-folders (actualizado 19 octubre 2026): descarga individual sin transformación; carpeta o selección múltiple en ZIP.
- https://docs.drime.cloud/api-reference/files/download-file: ruta de descarga por identificador de entrada.
- https://docs.drime.cloud/api-reference/files/verify-file-integrity: documenta recálculo SHA-256 sobre contenido almacenado, lectura por bloques de 2 MB, comparación contra digest entregado; actualiza file_hash con el digest calculado. Recomienda verificar después de subir, no en cada sincronización. Esto es contrato documentado, no prueba independiente de todos los objetos reales.
- https://drime.cloud/support/integrations-and-api/rclone-troubleshooting: rclone no recibe hash de cada archivo de forma estándar. No sustituir verificación por tamaño o ETag.

## 3. Comportamiento actual comprobado en nuestro código
| Etapa | Propietario del código | Evidencia |
|---|---|---|
| Original Android | android/app/src/main/java/com/havananice/cloud/providers/drime/NativeDrimeSource.kt y NativeDrimeUpload.kt | Lee bytes del URI original; calcula SHA-256 íntegro y por fragmento; no transcodifica. |
| Original PWA | src/features/drime/upload.ts y sha256.worker.ts | Hash del File y file.slice de 5 MiB; no transforma el original. |
| Transporte Drime | integrations/drime/transport.mjs | uploadSmall envía Blob de bytes de origen con MIME original; multipart PUT transmite bytes originales. |
| Confirmación | worker/index.ts, integrations/drime/coordinator.ts, transport.mjs y worker.mjs | Comprueba tamaños/partes, identidad privada, verify-integrity con SHA-256 esperado y serverHash igual; solo registra catálogo tras confirmación. |
| Miniaturas | NativeDrimeThumbnail.kt y src/features/drime/thumbnail.ts | JPEG derivado de 480/320/160 px, calidad 72, máximo 128 KiB; no sustituye el original. |
| Entrega | integrations/drime/delivery.ts | Respuesta de contenido original por stream, valida Range/longitud cuando disponible, no-transform; miniatura usa ruta y objeto separados. |
| Descargar | src/features/media/runMediaDownloads.ts y android/.../bridges/NativeDownloadBridge.kt | /api/media/{key}/content?download=1; Android DownloadManager o descarga del navegador; no usa miniatura. |
| Verificación en destino | NativeDownloadBridge.kt / runMediaDownloads.ts | Falta comparación SHA-256 automática del archivo descargado normalmente. No mostrar descarga verificada por hash sin implementarla. |

## 4. Evidencia y límites
Plan 67 registra prueba histórica #975 de foto sintética 383 B y video sintético 5,242,944 B con integridad y limpieza; no extrapolar a todos los videos personales. Código de testSyntheticMultipart y testTransfer compara bytes descargados por digest y verifica rangos. QA #1058 aprobó prueba de entrega sintética por rangos de video de 20 GB; no representa una carga/descarga física de 20 GB. El servicio verify-integrity se invoca con timeout 120 s; verificar tiempos y contrato real al ampliar escalones, nunca omitir hash para ganar velocidad. No inferir que resolución, metadatos o contenido están intactos solo por tamaño, miniatura o reproducción visual. No se ejecutó en esta auditoría ninguna nueva subida/descarga real ni se accedió a originales privados.

## 5. Criterios de aceptación obligatorios (03, 07, 08, 09, 10 y 15)
1. Seleccionar JPG/PNG/HEIC compatible y MP4/MOV de prueba; conservar digest SHA-256 calculado localmente antes de subir, tamaño y formato.
2. Confirmación remota del digest esperado; no catalogar si falla o resulta incierta.
3. Descargar original mediante HAVANA CLOUD y, en prueba cruzada, directamente mediante Drime; recalcular hash de bytes descargados independientemente del API de verificación. Igualdad SHA-256 y tamaño es criterio de aceptación; inspección visual es complementaria. No exponer archivos, nombres privados, tokens ni URLs firmadas en logs.
4. Comprobar que miniatura y visualización rápida son derivados independientes. Si se incorpora proxy de video optimizado, registrar su propia identidad, formato y hash, invalidación y ciclo de vida; nunca sustituir el maestro ni descargar el proxy bajo acción Descargar original. La ruta actual de reproducción Drime transmite el original por rangos, no un video proxy comprimido general.
5. Mantener integridad en caché, restauración y sincronización; nunca descargar originales masivamente para dibujar la galería ni calcular hash completo en cada apertura. Verificación en destino durante descarga/por acción explícita; no añadir scans SQL o lecturas automáticas de cuerpos completos.
6. Probar cada nuevo límite con original real, reconexión, descarga verificada y reproducción. Si hay discrepancia, conservar fuente local y sesión pendiente, no borrar original ni declarar éxito. No modificar Google ni la APK estable sin un candidato aislado y QA.
7. No vender la verificación como copia de seguridad independiente: conservar una segunda copia de material irreemplazable hasta verificar el respaldo.

## 6. Trabajo posterior
- Añadir verificación de descargas normales con digest incremental, memoria acotada, archivo temporal/confirmación y estados de integridad explícitos, evaluando el gestor nativo existente antes de construir otro motor.
- Validar foto y video reales de ida y vuelta en Android/PWA, con pruebas pequeñas primero; ampliar hasta 20 GB solo según las condiciones del plan 68.
- Mantener visualización rápida, derivado separado y originales inalterados como criterios permanentes de arquitectura.
