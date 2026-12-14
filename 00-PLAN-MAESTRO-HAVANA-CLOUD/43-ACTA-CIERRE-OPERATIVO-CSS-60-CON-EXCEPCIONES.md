> **ACTA HISTÓRICA CSS — corte 14 dic 2026.** Cierre operativo con excepciones; no equivale a aceptación física de la versión 1566. Estado vigente y prioridades: [Plan Maestro único](00-LEER-PRIMERO.md). Lo que sigue conserva evidencia de su fecha original; no reactivar acciones, límites, versiones o compuertas históricas por rutina.

# HAVANA CLOUD — Acta de cierre operativo CSS 60/60 (con excepciones)

**Fecha de aceptación física comunicada:** 5 de noviembre de 2026, 19:35 UTC (13:35, CDMX).  
**Responsable de aceptación práctica:** propietario de HAVANA CLOUD.  
**Código de referencia probado físicamente:** versión productiva Cloudflare Worker **648** (`e197ea1f-200d-4961-9b26-65e3a5f6d1ce`), al 100 % según último despliegue confirmado. Android **1.1.13** preservada.  
**Última CI del código fuente en `main`:** [42090059048](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42090059048), dos trabajos SUCCESS, fuentes CSS 025–030 con test de hash histórico y navegador sintético; la CI es **NO DEPLOY**.  
**Estado registrado:** **60/60 puntos cerrados por aceptación del propietario, con excepciones expresas y riesgos retenidos.** No significa 60 pruebas instrumentadas ni garantía de ausencia absoluta de bugs.

## 1. Declaración de aceptación real

El propietario informó literalmente: «Completé satisfactoriamente las siete pruebas de aceptación CSS en Samsung, iPhone y computadora, incluida la prueba rápida de modo avión y reconexión». Esta aceptación se usa para validar el recorrido funcional y visual **del producto que tiene instalado**. No se adjuntaron videos/capturas originales ni mediciones de latencia; no se inventarán.

## 2. Cierre trazable de los diez controles finales

| Paso | Resultado de cierre | Evidencia y excepción |
|---|---|---|
| **02** | **Aceptado visualmente** | Propietario aprobó recorrido visual real; CI conserva capturas sintéticas comparables. **No se recibieron capturas físicas antes/después**; se acepta sin ellas al no reportarse defectos. |
| **18** | **Triaje cerrado para la etapa, con riesgo aceptado** | Auditoría automática: 41 hojas, 122 selectores compartidos; 53 complementarios, 69 con diferencias de valor que permanecen bajo `investigar`; 16 solapamientos internos de valores distintos. **No se declara comprobación individual exhaustiva ni cero CSS duplicado**; se conservan los candidatos de diseño en vez de eliminarlos sin pruebas. Optimización adicional solo ante necesidad concreta. |
| **25** | **Aceptado por propietario** | Revisó diseño visual base, colores, fondos, espacio y menús en los recorridos prácticos. |
| **30** | **Aceptado por propietario** | Samsung: vistas, selección, zoom, regreso y gestos de navegación. |
| **34** | **Aceptado con alcance limitado** | Video real, pantalla completa y Atrás en recorrido práctico; fotos offline y reconexión probadas aparte. **No consta que haya reproducido un video previamente descargado sin red**. |
| **35** | **Aceptado visualmente** | Capturas sintéticas antes/después y CSS calculado; propietario aprobó visor real. **Sin captura física adjunta**. |
| **54** | **Aceptado para uso normal** | CI calculó contraste y movimiento reducido/foco; usuario probó controles y gestos. **No se realizó auditoría integral con lector de pantalla ni se afirmó accesibilidad universal**. |
| **56** | **Aceptado por propietario** | Confirmó pruebas satisfactorias en Samsung, iPhone PWA y computadora; no declaró reinstalación ni limpieza destructiva. |
| **57** | **Aceptado con dispensa temporal** | Realizó prueba rápida de modo avión con fotos disponibles y comprobó reconexión. **No validó persistencia continuada tras 24, 48 ni 72 horas offline**; esas esperas quedan fuera del cierre por decisión expresa. |
| **60** | **Cierre administrativo y operativo** | Arquitectura, imports, suites, revisión física comunicada y excepciones consignadas. **No implica certificación exhaustiva de 69 diferencias CSS** ni publicación anticipada de cambios en `main`. |

## 3. Hallazgos técnicos que se conservan, sin maquillarlos

- **41 CSS** con propietarios en carpetas; **0 CSS byte-idénticos**, **0 imports faltantes**, **0 clases huérfanas detectadas** por auditoría estática. Estos últimos no prueban la inexistencia universal de clases dinámicas.
- **122 selectores compartidos**, de los cuales 53 tienen propiedades complementarias y 69 presentan cambios de valores. **16 solapamientos internos** con valores distintos, y 1 reset idéntico `box-sizing` presente en **dos puntos de entrada independientes** (hoja HTML pública y PWA privada). No son automáticamente residuos.
- Los lotes 025–030 redujeron el CSS generado del corte de referencia **135.93 KB / 24.49 KB gzip** a **134.63 KB / 24.34 KB gzip** en CI. Eso no acredita mayor velocidad en dispositivos.
- El **Worker 648**, última publicación de código, sigue siendo la referencia de aceptación práctica. Las mejoras CSS **025–030 permanecen en GitHub `main`, verificadas en CI, sin publicar**; agruparlas en un próximo corte autorizado, sin forzar despliegues por cerrar documentos.
- No se alteraron Android 1.1.13, Service Worker, Google Drive, contenidos personales ni cachés.

## 4. Excepciones y nueva fase

**Excepciones aceptadas al cierre:** se dispensa la espera de retención offline 24/48/72 horas; no se exige captura física cuando la inspección práctica fue satisfactoria; se retienen las diferencias CSS sin supresión agresiva y queda fuera del alcance la certificación de todas las combinaciones de estados y accesibilidad. Estas excepciones **no deben convertirse en PASS inventados**.

**Política posterior:** la fase CSS de arquitectura y depuración queda **cerrada operativamente**. Las mejoras solicitadas a partir de ahora son trabajo de **perfeccionamiento** sobre `main`, con pruebas regresivas, preservación del comportamiento offline y publicaciones por grupos validados. Si aparece un fallo real, se atiende como incidencia nueva y se reabre únicamente el caso específico, sin reiniciar el Plan Maestro.

**Tablero general:** permanece **24/30** bajo sus propios criterios, no automáticamente 30/30.  
**Certificación estricta (sin excepciones):** **no declarada**.  
**Cierre operativo del plan CSS con excepciones:** **60/60**.
