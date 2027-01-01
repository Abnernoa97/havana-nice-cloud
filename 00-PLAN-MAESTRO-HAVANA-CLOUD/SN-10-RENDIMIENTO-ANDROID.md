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


## SN-10P — Aislamiento de fuentes (31 dic)
- Diagnóstico físico .68: 3472 miniaturas, 456 vistas, 108 otras copias, 4036 archivos verificados, 74.8 MB físicos, 2 GB límite, 91.9 GB libres. No borrar copias. 11 respuestas 404 de stored-thumbnail Drime en telemetría del tramo observado, sin atribuir todos los fallos a ellas.
- Cola por proveedor/tipo/prueba: aplaza fuentes con fallos repetidos sin bloquear las otras vías. Recuperación de miniatura de cuadrícula Drime desde origen autenticado sólo al 404 confirmado de derivado; no cuenta como foto/vista oficial. La recuperación de previews oficiales sigue pendiente.
- Fuente 789cd9fc95b11cd8cd0855bec5421d8faae7c4df. Compilación 53031074622 y 46 pruebas/seis fases de emulador 53031074627 aprobadas; candidato 1.1.69 privado, código 71, misma firma y paquete. Pendiente aceptación física. No cambiar backend, SQL, subidas ni PWA.

## Lista de aceptación integral Android (31 dic; no confundir implementación con aceptación)
| ID | Área | Estado / aceptación pendiente |
|---|---|---|
| A01 | Almacenamiento privado Android | Comprobado por diagnóstico; conservar ante presión y actualización |
| A02 | Índice y catálogo local | Parcial; restaurar desde recibos, abrir sin servidor |
| A03 | Inventario/progreso | Parcial; conteo físico exacto estable durante pausa/reanudación |
| A04 | Cola y recuperación | SN10P laboratorio aprobado; dispositivo pendiente |
| A05 | Miniaturas | 3472/20219; completar y recuperar derivados ausentes |
| A06 | Fotos de visualización | 456/20219; completar, validar calidad |
| A07 | Portadas video | Pendiente cobertura local de los 8037 videos |
| A08 | Renderizador nativo | Pendiente; conservar diseño original; hoy React/WebView empaquetado local |
| A09 | Decodificación y precarga Android | Pendiente bitmap LRU y ventana visible; no duplicar almacenamiento |
| A10 | Fluidez | Pendiente cero blancos/parpadeos, retorno y swipe; medir en Samsung |
| A11 | Inicio y restauración | Parcial; arranque directo a última ubicación autorizada |
| A12 | Visor HD/zoom | Parcial; validar transición y formatos |
| A13 | Video offline | Parcial motor nativo; 0 B multimedia en captura previa; validar seek/primer fotograma |
| A14 | Audio offline | Parcial; validar persistencia de selección y reproducción |
| A15 | Durabilidad | Pendiente pruebas presión, proceso muerto, reinicio, actualización, corrupción recuperable |
| A16 | Subida | Mantener motores; probar 400 archivos/archivos grandes/cambios red y reanudación |
| A17 | Bajada | Worker nativo parcial; validar rangos/reanudación, integridad y cola masiva |
| A18 | Operaciones catálogo | Parcial; cambios locales y reconciliación sin borrar recibos válidos |
| A19 | SQL/red | Verificar cero tráfico remoto al navegar copias locales, separar consumo sincronización |
| A20 | Seguridad | Parcial; aislar cuentas, autorización offline, revocación y persistencia según política |
| A21 | Aceptación final | Pendiente dos teléfonos, biblioteca real, prueba comparativa base fluida, sin pérdida |

Metas, no mediciones: primera vista local caliente <=50 ms para bitmap listo; retorno/swipe p95 <=150 ms, primer fotograma video local <=700 ms; cero cuadros vacíos visibles y cero llamadas remotas en hit local. Mantener diseño original; transición gradual de galería/visor a render Android nativo, sin biblioteca alterna. Sin promesa de persistencia tras desinstalar/borrar datos/restablecer; copias protegidas fuera de cacheDir, no evicción automática por cuota. Medir tamaños y capacidad antes de aumentar límite.


## SN-10Q — Retención permanente de originales y audio
- Fuente fa66b952fad2c9e93d4af266e41aa5647696e7c8; Android 53083079521 y laboratorio original 53083079517 aprobados, con siete fases (incluida permanent). Prueba de SQLite: escritura de audio y video original, migración de 24 y 48 horas al reabrir, mantenimiento local, vínculo incorrecto y revocación rechazados. Nueve casos SQL locales adicionales aprobados.
- 1.1.70 (72) candidato privado: compilar con firma original, sin release/despliegue. No recuperar recibos previamente caducados ni afirmar reproducción audio completamente nativa. Validación física y compatibilidad de despliegue pendientes.
