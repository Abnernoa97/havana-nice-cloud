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

## SN-10N — Reapertura de carpetas (31 dic)
- Segundo video de 53 s: miniaturas permanecen en una vista quieta, pero volver a una carpeta o desplazarla causa cuadros grises y nueva carga. Fuente de regressión adicional: el URL local se revoca al desmontar y el lector vuelve a pedir el archivo por el puente.
- Reusar las miniaturas Android ya verificadas en RAM únicamente, hasta 24 MiB/512 entradas/128 KiB por miniatura, sin previews HD ni copias en disco. La autorización sigue siendo necesaria; la generación y las claves exactas bloquean acceso obsoleto. El almacenamiento privado Android sigue siendo la fuente duradera.
- Fuente f27d756b6ed70fe33b75b5bf4ed651f05ea762f0; cuatro pruebas locales aprobadas. Gate Android 53015414005 debe pasar antes de compilar candidato privado 1.1.67. No alterar interfaz, PWA desplegada, SQL, proveedores ni subidas. No se acredita rendimiento real hasta comprobar en el teléfono. Las miniaturas no sincronizadas no pueden aparecer offline por esta mejora.


## SN-10O — Recuperación de sincronización (31 dic)
- Capturas: 3472 miniaturas, 438 fotos, 73 MB; 15 fallos de 21 tareas y luego inventario sin confirmar. No se ha confirmado la causa HTTP específica del proveedor real.
- Cola nativa: aplazamiento temporal por identidad y descriptor exactos de fuentes rechazadas; no marca copias completas ni borra recibos; conserva límites frente a rechazos sistémicos. Inventario de lectura acotada separado de operaciones de medios, ligado a versión exacta de catálogo. Mensaje de pausa más explícito.
- Fuente 5589bb1a66c6bc6db3e41befc2c625e49d2eee9e. Compilación Android 53023596795 aprobada; 46 pruebas y seis fases desconectadas (incluida sync-recovery) aprobadas en 53023596829. La prueba sintética conserva las copias anteriores, supera cuatro 404 consecutivos y guarda foto válida; al reanudar omite fuentes en espera sin marcar falsas copias.
- Candidato privado 1.1.68, código 70, misma firma y paquete; sin despliegue, sin tocar subidas, SQL ni proveedores. Pendiente aceptación en el teléfono. No borrar datos, desinstalar ni liberar copias.
