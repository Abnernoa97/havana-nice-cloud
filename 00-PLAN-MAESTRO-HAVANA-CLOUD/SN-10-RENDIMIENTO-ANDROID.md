# SN-10J/L — Rendimiento Android local-first
- Base de aceptación 1.1.64: bd4fc389a45262a35f7f5805f73cf6f8c8c9e158. Mantener la interfaz original, identidad de paquete y firmante.
- SN-10J: lectura nativa de miniaturas y previews pequeños (hasta 128 KiB) y ausencia definitiva, fuera de la cola compartida. 34 pruebas y cinco fases del emulador desconectado pasaron en 8ee6739c853fcb9173a348dd3dfa832aeeee6dc2.
- SN-10K: lotes de hasta ocho fragmentos de catálogo con digest completo y admisión de Android; evitar deserializar el índice del navegador si no hace falta. Prueba simulada con 28,256 registros. No constituye una medición de velocidad del Samsung.
- SN-10L: reutilizar el cliente de red del recorrido de sincronización, ligado a la misma conexión y política. No paralelizar todavía: la concurrencia exige reserva de espacio, cancelación multi-socket y control de presión del proveedor. No hay cambio de endpoints ni de cantidad de solicitudes por archivo.
- Fuente integrada 557587d30add0a2d40a6aea9628533ba40e081a4. No tocar backend, PWA desplegada, motor de subida ni SQL. Candidato privado únicamente y APK firmada sólo si los seis CI exactos pasan.
- Límite: se requiere prueba real en teléfono con biblioteca grande y sincronización efectiva. No borrar copias, datos ni desinstalar.

## SN-10M — Miniaturas estables (31 dic)
- Video del teléfono: las portadas de álbumes y fotos visibles se vuelven grises repetidamente incluso sin navegar. La galería libera el URL al cambiar los parámetros de sesión/catálogo. Se separa la propiedad del URL de la solicitud temporal, con revocación por versión, acceso, limpieza o desmontaje.
- La lista de álbumes y todas las miniaturas comparten GalleryThumbnail y conservan sus claves de medios. Sin cambios visuales ni backend.
- Fuente bb4bc178dba62ea4205d3a1f235ba3f315f7f0e7. 42 pruebas y cinco fases desconectadas exitosas (52924404383); en tres aperturas se validaron cinco transiciones forzadas por apertura y retirada de permiso; no se ha repetido la prueba con la biblioteca del usuario ni comprobado velocidad real.
- APK privada 1.1.66, misma firma y paquete, no release ni despliegue; actualizar encima sin borrar copias.
