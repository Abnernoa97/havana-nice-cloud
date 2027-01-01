# GAL · Miniaturas y visualización de HAVANA CLOUD

Base técnica SN10Q (`fa66b952fad2c9e93d4af266e41aa5647696e7c8`), APK 1.1.70. Usuario prioriza exclusivamente galería; no modificar sincronización Smart Offline, sus recibos/retención, subida, SQL remoto, Worker ni diseño original. Aceptación física completa de persistencia se mantiene pendiente; no confundir cierre operativo del bloque con prueba de presión/reinicio.

| Paquete | Alcance | Estado |
|---|---|---|
| GAL-01 | Unificar lecturas nativas simultáneas exactas de miniaturas (foto/video) | CI aprobado; 53 pruebas estáticas y 7 fases de emulador |
| GAL-02 | Prioridad visible, precarga acotada, medición en álbumes grandes | PR #126; CI en validación |
| GAL-03 | Miniaturas faltantes y portadas de video: fuentes Google/Drime, sin descargar originales pesados para cuadrícula | Pendiente |
| GAL-04 | Decodificación Android acotada y reutilización, sin alterar almacenamiento duradero | Pendiente |
| GAL-05 | Estabilidad de render, retorno, navegación sin cuadros grises o parpadeo | Pendiente |
| GAL-06 | Visor de imágenes, transición HD y precarga de adyacentes | Pendiente |
| GAL-07 | Primer fotograma y portada/reproducción de video; conservar Media3 | Pendiente |
| GAL-08 | Prueba comparativa física en teléfonos, red/WiFi/modo avión y memoria | Pendiente |

## GAL-01
La ruta de álbum y cuadrícula usa el mismo lector; su caché RAM ya reutiliza lecturas finalizadas, pero dos solicitudes frías simultáneas podían entrar al puente antes de llenar esa caché. Compartir únicamente una lectura en vuelo por identidad de miniatura autorizada, con prioridad máxima de sus consumidores, cancelación independiente y invalidación por epoch. Cada consumidor vuelve a comprobar su propia admisión; no se comparten URLs ni previews, no se almacenan fallos, máximo 64 vuelos registrados. El respaldo duradero no se modifica. Once pruebas locales aprobadas: foto/video, duplicado, cancelación de uno/todos, reset, cuentas/versiones, faltantes, previews separados y límites. CI/emulador aprobados, ejecución 53089641203. Medición física pendiente. No publicar ni fusionar.

## GAL-02 — borrador aislado, NO INTEGRAR hasta CI de GAL-01
El camino rápido nativo tenía dos hilos/32 solicitudes en espera sin priorización previa del puente. La interfaz iniciaba todos los candidatos cercanos antes de recibir la primera notificación de intersección. Añadir admisión de lectura rápida: máximo cuatro solicitudes, máximo dos de precarga, reevaluar prioridad visible en cada concesión; cancelación de espera sin enviar al puente, y cálculo inmediato de visibilidad del tile dimensionado. No alterar el protocolo, archivo verificado, escritura, sincronización ni backend. Las 11 pruebas locales de lectura rápida pasaron (incluye cancelación previa/post envío, dos plazas reservadas y promoción de prioridad). PR #126 abierto, ejecución 53090510249. Compilación de prueba aprobada; emulador pendiente al preparar este candidato. Métricas físicas pendientes. No publicar.

## Candidato Android 1.1.71 (HOLD)
La compilación firmada exige el éxito de GAL-01 y GAL-02 en los commits exactos, además de las validaciones de Smart Offline previas. No combina GAL-03 ni otros cambios funcionales; no despliega servidor ni publica versión. La aceptación en S23 Ultra permanece pendiente.
