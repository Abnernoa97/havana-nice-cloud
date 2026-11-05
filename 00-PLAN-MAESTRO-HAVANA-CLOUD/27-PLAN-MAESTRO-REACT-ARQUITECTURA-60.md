# HAVANA CLOUD — PLAN MAESTRO REACT · ARQUITECTURA, ORGANIZACIÓN Y DEPURACIÓN

**Proyecto único:** `Abnernoa97/havana-nice-cloud` · **rama única de producción:** `main`.
**Referencia histórica de inicio:** Cloudflare Worker 491, corte React 40 publicado en Worker 523 y React 50 en 543. **Producción VIGENTE: Worker 638** (100 %, 05-Nov-2026 07:58:24 UTC; rollback inmediato **623**). Android instalado **1.1.13**, sin cambios. Los puntos React pendientes son **físicos/aceptación**: no reinterpretar los 50/60 históricos como trabajo estructural que aún no se realizó.
**Estado técnico actual: 50/60 pasos verificados.** Cerrados los pasos 19, 42, 47, 48, 50, 57, 58 y 59 sobre la base anterior de 42. Pendientes de QA física o cierre integral: **25, 30, 35, 40, 51–55 y 60**. **React 50/60 PUBLICADO el 04-Nov-2026 a las 19:29:11 UTC:** Worker **543** versión `b0e229a5-79e4-4526-879f-4a1843f191a8`, deployment `d59ef243-9aa6-4d6f-8523-f22df930beb3`, confirmado por Cloudflare al **100 %**. Rollback inmediato conservado: Worker **523** (versión `95f68d40-4c4a-44b7-8352-0b34d57aafb6`); 497 como alternativa histórica. Android 1.1.13 intacto. El cierre técnico 50 no equivale a la aceptación física 60: quedan QA y retención offline.

## Estructura objetivo EXACTA — no una simulación de carpetas

```text
src/
  app/
    main.tsx
    App.tsx
  components/
    common/
    navigation/
  features/
    gallery/
    viewer/
    profile/
    trash/
    media/
    ai/
    duplicates/
    offline/
    drive/
  hooks/
  services/
  styles/
```

Esta es **la única arquitectura React destino**. No se añade `legacy/`, `v2/`, `old/`, `fix/`, `misc/` ni otra carpeta para esconder código. El código CSS conserva su propio plan y `src/styles/` actual.
Git **no almacena directorios vacíos**. Cada carpeta aparecerá físicamente solo cuando reciba su primer módulo real; no se crearán archivos dummy ni implementaciones de mentira para aparentar finalización.

## Responsabilidad por carpeta

| Destino | Dueño funcional y criterio de permanencia |
|---|---|
| `app/main.tsx` | Una entrada `createRoot` / StrictMode / registro único del Service Worker; sin negocio ni JSX de pantallas |
| `app/App.tsx` | Composición del árbol y coordinación mínima; no debe absorber de nuevo los motores |
| `components/common/` | Componentes reutilizados en dos o más features, sin acceso a Drive, caché ni datos directamente |
| `components/navigation/` | Botones y decisión canónica Atrás / historial; exactamente un propietario del evento `popstate` |
| `features/gallery/` | Álbumes, catálogo, miniaturas, búsqueda, selección, menús y drag/drop de Galería |
| `features/viewer/` | UI del visor, gestos, zoom, pantalla completa y estados de presentación |
| `features/profile/` | Perfil, información de cuenta y almacenamiento, estadísticas |
| `features/trash/` | Papelera, restauración, confirmación de eliminación y visor de eliminados |
| `features/media/` | Formatos de archivo, poster, video web, caché nativa de video, multimedia y diagnósticos |
| `features/ai/` | Revisión, huellas, búsqueda semántica y workers de IA |
| `features/duplicates/` | Duplicados, revisión y decisiones de agrupación/selección |
| `features/offline/` | Módulos y UI de Smart Offline Sync, IndexedDB/Cache Storage y su coordinación |
| `features/drive/` | Cuentas de Google, OAuth, subida, sync y sus pantallas |
| `hooks/` | Hooks verdaderamente compartidos, con dependencias y cleanup explícitos; no duplicar suscripciones |
| `services/` | Cliente API, telemetría y utilidades transversales de red/diagnósticos sin JSX |
| `styles/` | Los estilos organizados ya existentes: conservar orden de importación y diseño Samsung One UI |

**Principio:** una responsabilidad, una implementación, un dueño. `features/` no importa internals de otra feature; comparte solo contratos explícitos, hooks transversales o `services/`. Evitar barrels automáticos, proxies temporales y efectos duplicados.

## Seguridad no negociable

- **Un solo `main`**: trabajar con commits auditables y reversibles, sin nuevas ramas ni PR para esta reorganización; no tocar PR/ramas Android existentes sin auditoría separada.
- **NO DEPLOY** durante traslados intermedios. Igual que CSS, publicar por cortes de **10 pasos verificados**: 10, 20, 30, 40, 50 y 60. Build no equivale a publicación; Cloudflare 491 sigue estable hasta promoción explícita.
- **No se modifica** Cloudflare Worker/API, Durable Object, bindings, bases de datos, Google Drive, sesiones, APK 1.1.13, fotos almacenadas, caches privadas, IndexedDB ni Cache Storage.
- Nunca ejecutar migraciones de datos ni borrar caché para «arreglar» la arquitectura. No renombrar claves de localStorage o historial; conservar sus consumidores Android y PWA.
- Conservar hooks en el mismo orden de render, efectos y listeners con cleanup exacto, sin duplicar `popstate`, `resize`, observers, workers o `serviceWorker.register`.
- Cuidar el `new URL(..., import.meta.url)` de los workers de IA cuando se muevan de directorio; un import que compile no garantiza que encuentre ese asset en runtime.
- Mantener los **38 imports CSS de entrada y su orden** hasta validar módulo por módulo la consolidación; no replicar CSS en cada feature por comodidad.
- Conservar rutas `/api/*`, `fetch` y contratos de éxito de upload, borrar/restaurar y sincronización; un error HTTP no significa éxito.
- No afirmar que Android, iPhone y retención offline 24/48/72 h están probados sin evidencia física.
- Tests con contenido sintético y sin credenciales; comparar código emitido, CSS, casos de negocio, inicialización y Android WebView antes/después.

## Cortes del trabajo: 60 pasos comprobables

### Fase 01 — 01 · Línea base y mapa real

- [x] **01. Verificar `main` exacto, Worker 491 de referencia y recuperación 474; prohibir cambios en producción por reorganizar carpetas.
- [x] **02. Inventariar todos los archivos `src/` y clasificar TS, TSX, workers y CSS por dueño actual y destino.
- [x] **03. Localizar las costuras reales de `src/main.tsx`: componentes, funciones puras, estado, efectos, API y render.
- [x] **04. Identificar contratos inamovibles: API, Auth, Android WebView, Service Worker, Google Drive y almacenamiento offline.
- [x] **05. Detectar rutas relativas sensibles (`new URL(...worker.ts, import.meta.url)`), listeners `popstate` y orden CSS.

### Fase 02 — 02 · Protección y reglas de migración

- [x] **06. Registrar CI base aprobada, cobertura de React/Worker/offline y bundle antes de mover código.
- [x] **07. Crear prueba de arquitectura que compruebe propietarios, bootstrap único y ausencia de rutas antiguas una vez migradas.
- [x] **08. Construir matriz de dependencias internas y consumidores de cada archivo candidato; incluir tests/workflows.
- [x] **09. Establecer métricas base: tamaño del `main.tsx`, bundle, listeners, imports y render de Galería/Visor.
- [x] **10. Validar la primera migración de módulos puros con CI 2/2 y documentar el corte 10 sin despliegue automático.

### Fase 03 — 03 · Galería y navegación puras

- [x] **11. Trasladar el catálogo puro de Galería a `features/gallery/`, sin reescribir algoritmos.
- [x] **12. Trasladar rutas y etiquetas de álbum/Drive a `features/gallery/` preservando salida exacta.
- [x] **13. Trasladar ordenamiento de carpetas y drag puro al dueño Galería.
- [x] **14. Ubicar la decisión canónica del historial en `components/navigation/`, sin añadir listeners.
- [x] **15. Mover utilidades de formato/media a `features/media/` con test de valores idénticos.

### Fase 04 — 04 · Servicios, estado compartido y hooks

- [x] **16. Aislar el cliente HTTP común en `services/` sin cambiar endpoints, credenciales ni reintentos.
- [x] **17. Clasificar telemetría, cuota y diagnóstico en `services/`, preservando una fuente por evento.
- [x] **18. Mantener el motor offline en `features/offline/`; separar adaptadores solo con pruebas de IndexedDB/Cache Storage.
- [x] **19. Crear hooks React reutilizables en `hooks/` solo cuando exista más de un consumidor y sin alterar orden de hooks.
- [x] **20. Eliminar importaciones antiguas y adaptadores temporales comprobados; CI, bundle y flujo de sync iguales.

### Fase 05 — 05 · Galería visual modular

- [x] **21. Extraer `GalleryThumbnail` con props tipadas y carga/cleanup equivalentes.
- [x] **22. Extraer listados de álbumes, cuadrícula, tarjetas, búsqueda y vistas Samsung One UI.
- [x] **23. Separar menús de carpetas y sheets sin duplicar lógica de selección.
- [x] **24. Integrar drag/drop y ordenamiento en `features/gallery/` sin esperar una red para el primer movimiento.
- [ ] **25. Verificar selección múltiple, búsqueda y vistas en PWA/Android/iPhone con capturas y navegación.

### Fase 06 — 06 · Visor, video y medios

- [x] **26. Extraer `ViewerPhotoSurface` a `features/viewer/` sin cambiar gestos, zoom ni URLs.
- [x] **27. Separar estado/control del visor, overlays y pantalla completa conservando un historial único.
- [x] **28. Mantener caché de video, posters, formatos y diagnóstico en `features/media/` sin duplicar reproductores.
- [x] **29. Preservar Worker de IA y rutas relativas correctas tras mover componentes que lo invocan.
- [ ] **30. Verificar foto/video real, zoom, scroll-snap, botón Atrás y recuperación de conexión; CI y QA física.

### Fase 07 — 07 · Perfil, Papelera, IA

- [x] **31. Mover la pantalla y tarjetas de Perfil a `features/profile/`; conservar sesión y cuotas.
- [x] **32. Mover lista, visor y confirmación de borrado definitivo a `features/trash/` sin cambiar endpoints.
- [x] **33. Trasladar búsqueda semántica/worker/fingerprints a `features/ai/` manteniendo su ciclo de vida.
- [x] **34. Aislar gestión de duplicados en `features/duplicates/` sin alterar selección ni borrado.
- [ ] **35. Revisar z-index, colores, fondo y navegación de los cuatro módulos con visual QA.

### Fase 08 — 08 · Offline, Drive y piezas compartidas

- [x] **36. Ubicar pantalla y ajustes de offline en `features/offline/` sin reiniciar datos.
- [x] **37. Ubicar UI de cuentas, permisos y sincronización en `features/drive/` manteniendo OAuth y acciones.
- [x] **38. Mover solo componentes realmente reutilizados a `components/common/` (diálogos, estados, etc.).
- [x] **39. Aislar controles visibles de navegación en `components/navigation/` sin doble manejo de Atrás.
- [ ] **40. Probar Auth, Drive, Perfil, Papelera, IA, Offline y navegación de ida/vuelta.

### Fase 09 — 09 · Un solo App y un solo arranque

- [x] **41. Definir `App` como única composición de features, tipos de props y fronteras de estado.
- [x] **42. Extraer efectos/estado a propietarios adecuados sin Context global innecesario ni polling extra.
- [x] **43. Crear `src/app/App.tsx` como componente REAL; no shims, duplicados ni doble raíz.
- [x] **44. Crear `src/app/main.tsx` como bootstrap REAL; conservar StrictMode y registro único del SW.
- [x] **45. Actualizar `index.html`, rutas de workers/CSS y todas las pruebas; borrar `src/main.tsx` original.

### Fase 10 — 10 · Depuración integral del nuevo tronco

- [x] **46. Eliminar archivos raíz obsoletos cuando sus módulos reales estén en destino y sin referencias.
- [x] **47. Comprobar que no haya ciclos, dobles listeners, efectos repetidos ni imports entre internas ajenas.
- [x] **48. Verificar bundles/chunks JS, CSS, caché, cargas iniciales y ausencia de regresión de rendimiento.
- [x] **49. Consolidar contratos y tipos comunes en `services/` o el dueño real, sin añadir capas de proxy.
- [x] **50. Aprobar CI 2/2 y documentar antes/después en `main`; publicar solo con QA y rollback comprobados.

### Fase 11 — 11 · Calidad visual, seguridad y dispositivos

- [ ] **51. QA visual de Samsung One UI: álbumes, listas, visor, menús, fotos, video y zoom.
- [ ] **52. QA iPhone PWA: instalación, viewport, safe-area, Atrás, video y gestos.
- [ ] **53. QA escritorio: teclado, focus, búsqueda, ventanas y rutas públicas.
- [ ] **54. QA offline: modo avión, cachés existentes, sesiones y persistencia 24/48/72 h sin borrar datos.
- [ ] **55. QA de operaciones críticas: Drive, lotes de subida, borrado, restauración, duplicados y reconexión.

### Fase 12 — 12 · Sellado de la arquitectura y cierre

- [x] **56. Auditar cada carpeta/subcarpeta y su responsabilidad sin archivos vacíos, copias ni `legacy`.
- [x] **57. Comprobar `src/app/main.tsx`, `src/app/App.tsx`, hooks, services y features con importaciones canónicas.
- [x] **58. Auditar que producción Worker/API y Android nativo no hayan cambiado por accidente.
- [x] **59. Actualizar documentación, inventario y métricas; revisar ramas Android/PR como proyecto separado.
- [ ] **60. Cerrar 60/60 solo tras CI, aceptación física y offline prolongado verificados; registrar rollback.

## Primer corte técnico registrado · 10/60 cerrado, avance general 12/60

- GitHub commit ejecutable **`973ff22eff1c9ac7d3c22659354a7fe21212c0cc`**: los módulos `gallery-paths` y `navigation-history` se trasladaron sin cambiar contenido ni crear adaptadores antiguos.
- **Mismo SHA Git blob** en ambas rutas nuevas; imports, tests y fuentes `esbuild` cambiados en un único commit con eliminación de las antiguas.
- **GitHub Actions [41779141564](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41779141564) 2/2 SUCCESS**, **67/67 pruebas PWA** y suite histórica offline/Drive/cuotas aprobada.
- **Paridad de build exacta frente a CI anterior:** `index-C0mRYTXI.js` (444.86 KB / 131.16 gzip), `index-C_0pl5JT.css` (138.31 KB / 24.95 gzip) y `ai-similarity.worker-B7-tW2b8.js` mantienen **los mismos nombres y hashes**.
- **Producción verificada:** Cloudflare Worker **491 al 100 %**; no se hizo despliegue por cambios de rutas ni documentos. Android 1.1.13, SW, caché y Worker intactos.
- El estado es **12/60** porque se cerraron los pasos de preparación 07–10 y también los primeros movimientos puros 12 y 14, en orden de riesgo. El paso 11 sigue abierto: catálogo puro aún no trasladado.
- [Reporte del corte React 10 y primera migración](29-CORTE-10-REACT-PRIMERA-MIGRACION.md).
## Segundo lote React · diagnóstico y telemetría en sus propietarios (17/60)

- **Nuevo avance: 17/60**. Se completaron y validaron **11, 13, 15, 17 y 20**; sigue pendiente la separación de cliente HTTP (16), motores offline (18) y hooks compartidos (19).
- Los cinco módulos funcionales puros de Galería/Media y navegación siguen en rutas canónicas. **Tres módulos adicionales** fueron reubicados a `src/services/`: `cloud-activity.ts`, `cloud-diagnostics.ts` y `gallery-resource-telemetry.ts`; sus antiguas rutas **desaparecieron** y conservaron el mismo Git blob. Importaciones y pruebas actualizadas en un solo commit.
- **CI [41781220559](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41781220559): 2/2 SUCCESS, 69/69 pruebas PWA**, regresiones ampliadas offline y Drive correctas. JavaScript `index-C0mRYTXI.js`, CSS `index-C_0pl5JT.css` y los workers de IA **conservaron exactamente sus hashes**.
- No se crearon wrappers, no hay dobles listeners, ni se cambió Worker de producción **491**, caché, datos, APK o endpoints. El contador de cuotas facturable continúa en su propietario backend; los diagnósticos locales en `services/`.
- [Reporte técnico del lote y medidas](30-REACT-SERVICIOS-Y-AVANCE-17-DE-60.md). **Próximo corte: 20/60**, no publicar código intermedio sin una nueva validación y decisión de despliegue.


## REGLA FIJA DE PUBLICACIÓN SOLICITADA · cada diez pasos

**Aprobación del propietario:** cada bloque acumulado de **10 tareas completas y verificadas** del Plan Maestro React requiere **una nueva versión publicada efectivamente al 100 % de Cloudflare**, no solo un commit en `main`, una compilación o una versión creada. Los cortes son **10, 20, 30, 40, 50 y 60**. El corte inicial **10/60** ya ocurrió antes de esta regla y no fue desplegado porque los bundles eran idénticos; **no se falsifica una publicación retroactiva**. Próxima meta desde el estado actual 17/60: **20/60**.

**Procedimiento obligatorio de cada publicación:** cerrar diez pasos con evidencia y tests 2/2 SUCCESS; verificar el commit compilado, Worker y bindings, preservar un rollback real y promover al 100 % con comprobación de deployment activo. Registrar versión, SHA, fecha y estado de QA en el Plan Maestro. Los cambios de React deben preservar funciones, sesión, caché, Google Drive, Android y una única raíz; si CI o compatibilidad falla, **no publicar** y dejar el corte bloqueado hasta corregirlo.

**Nota sobre evidencia física:** publicar una versión no equivale a certificar Samsung/iPhone ni la retención de 24/48/72 horas; mantener esas pruebas pendientes hasta comprobación real. Nunca borrar fotos, cachés ni reinstalar APK como requisito del corte.

## Publicación del corte React 20/60 — aprobación técnica

- **Pasos completados en este lote:** **28, 29 y 33**. Se preservaron las funciones originales y los dos workers de IA; los módulos de media, revisión IA, fingerprints y búsqueda semántica tienen ahora un propietario real en `features/`.
- **Commit de código:** [634d358](https://github.com/Abnernoa97/havana-nice-cloud/commit/634d35808d481f6f43ddeb1d28384522fe2a07e3). **Siete archivos reubicados**, seis byte a byte idénticos; el componente SemanticSearch cambió únicamente importaciones relativas necesarias por nueva ubicación. Ninguna implementación antigua quedó en la raíz.
- **Compuerta CI:** [41782539065](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41782539065) **2/2 SUCCESS** en `4f3e4a3`, **70/70 casos PWA**, regresión offline/Drive/cuotas y revisión visual sintética sin fallos. La comparación de `634d358` a `4f3e4a3` contiene **solo dos archivos de tests**, sin diferencias de código ejecutable.
- **Compilación idéntica a la 491:** JS `index-C0mRYTXI.js`, CSS `index-C_0pl5JT.css`, IA `ai-similarity.worker-B7-tW2b8.js` y `semantic-search.worker-C24Axn1h.js`. Scripts Worker backend, bindings y compatibilidad comprobados iguales entre la versión 491 y la candidata 497.
- [Informe completo del corte 20/60](31-REACT-CORTE-20-MEDIA-IA-Y-WORKERS.md).
- **Publicación real prevista en este corte:** promover versión compilada 497 solo con rollback 491 disponible; documentar ID de deployment después de la comprobación al 100 %.
- **QA física pendiente** Samsung/iPhone/escritorio y retención offline prolongada. La equivalencia de hashes verifica el contenido emitido, no el comportamiento de todos los dispositivos.

## REACT · Corte 020/060 PUBLICADO — HAVANA CLOUD 497

- **Despliegue Cloudflare verificado al 100 %:** Worker **497**, deployment `43289906-9f58-49aa-bf00-6d261f04129f` (`2026-11-04T06:02:16Z`).
- **Código de la versión compilada:** `634d35808d481f6f43ddeb1d28384522fe2a07e3`. **CI de aprobación** [41782539065](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41782539065), commit `4f3e4a334c5a93f099472c2fb451339bed343cba`, **2/2 SUCCESS, 70/70 PWA**. Entre compilación y CI sólo cambiaron archivos de prueba.
- **Paridad de assets Vite:** JS `index-C0mRYTXI.js`, CSS `index-C_0pl5JT.css`, workers `ai-similarity.worker-B7-tW2b8.js`, `semantic-search.worker-C24Axn1h.js`: hashes originales conservados.
- **Backend sin cambios:** `script.etag`, siete bindings, Durable Object, compatibilidad y rutas `/api/*` iguales a Worker 491.
- **Rollback explícito:** Worker **491** (`675ed055-994a-40ac-8a72-9d784590f63f`), deployment anterior `0b66adcf-67cb-4cea-8c71-c8e03a781f6a`.
- **Pruebas físicas pendientes:** Samsung, iPhone PWA, computadora, videos, controles Atrás, IA y fotos offline/retención 24–48–72 horas. No borrar caché ni reinstalar Android 1.1.13.
- **Próximo corte obligatorio:** React **30/60**. No anunciar publicación por CI o build únicamente; confirmar deployment como aquí.

## Lote React · Galería y visor extraídos físicamente — 22/60

- **Pasos adicionales verificados:** **21, 26**. `GalleryThumbnail` ya está en `src/features/gallery/GalleryThumbnail.tsx`; `ViewerPhotoSurface` está en `src/features/viewer/ViewerPhotoSurface.tsx`; el contrato `MediaRecord` y tipo `LocalThumbnailPermission` son únicos en `src/features/media/types.ts`.
- `src/main.tsx` pasó de **9,089 a 8,345 líneas**. Se retiraron los cuerpos originales y quedó una única importación de cada componente real, sin envoltorios ni doble render.
- **Comportamiento preservado:** misma verificación de catálogo/versión y permiso offline, carga diferida, reintentos de miniaturas de video, liberación de Blob URLs, visor de fotos, gestos de pellizco/pan/doble toque, zoom 2.25x para original y limpieza de listeners/timers/frames.
- **CI [41784447303](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41784447303): 2/2 SUCCESS, 71/71 pruebas PWA**; regresiones de cache/offline/Drive/cuotas y Chrome sintético. El CSS y ambos workers de IA conservaron sus hashes. El bundle JS cambia de hash por empaquetado modular: no se afirma igualdad binaria del JavaScript.
- [Informe de extracción y pruebas](32-REACT-GALERIA-VISOR-22-DE-60.md).
- **No publicación intermedia:** Worker **497** permanece como producción; siguiente corte React **30/60**. La prueba física Samsung/iPhone de estas pantallas aún está pendiente; no afirmar cierre de QA por CI.

## Puertas de verificación por cada 10 pasos

| Corte | Resultado obligatorio | Prohibición |
|---|---|---|
| 10/60 | Inventario, dependencias, peligros, pruebas y primeros movimientos puros con CI | No publicar bootstrap nuevo ni crear carpetas vacías |
| 20/60 | Galería pura, medios, navegación, servicios y hooks con fuentes únicas | No duplicar módulos antiguos como wrappers permanentes |
| 30/60 | Galería/Visor separados, gestos y workers funcionando, QA de pantalla | No cambiar motor Android, video, caché ni zoom por organización |
| 40/60 | Perfil/Trash/AI/Duplicados/Offline/Drive integrados por dueño | No vaciar caché/Drive ni redefinir los endpoints |
| 50/60 | `app/App.tsx` y `app/main.tsx` REALES, old root eliminado, CI 2/2, rollback | No mantener `src/main.tsx` y `app/main.tsx` con dos arranques |
| 60/60 | Limpieza, performance y aceptación física Samsung/iPhone/PC + offline 24/48/72 h | No marcar pruebas físicas sin realizarlas |

## Métricas objetivas antes/después

Contabilizar `src/main.tsx` en líneas/bytes, archivos raíz TS/TSX restantes, módulos reales por carpeta, imports rotos, dependencias circulares, listeners por nombre, rutas `/api/*` y su contrato, nombres de assets Vite, workers cargados, orden CSS, batería CI y QA real. Un archivo más pequeño **no prueba por sí mismo** menos latencia o mejor batería.

## Indicadores de cierre

- `index.html` referencia **solo** `/src/app/main.tsx` y hay **un** `createRoot`, **un** registro SW, **un** propietario de navegación y **una** implementación de cada motor.
- `src/main.tsx` antiguo, archivos raíz migrados y rutas viejas **desaparecen** sin dejar proxies ni duplicados.
- Ningún feature importa rutas internas de otra feature ni existen dependencias circulares, cachés paralelas o módulos muertos.
- Mantiene PWA original, sesiones, fotos/videos, modos offline, subida, borrado, restauración y experiencias Samsung/iPhone/PC.
- Último corte CI aprobado y QA física documentada; comparar build y conservar rollback previo antes de publicar.

## Enlaces de referencia dentro del repositorio

- [Inventario inicial y mapa de migración](28-INVENTARIO-REACT-DEPENDENCIAS-Y-MAPA.md).
- [Normas de propiedad React](../src/ARCHITECTURE.md).
- [Plan CSS existente — no se reinicia](15-PLAN-MAESTRO-CSS-DISENO-Y-CONSOLIDACION.md).

**Regla de avance:** cada tarea se marca terminada únicamente cuando su acción y prueba específica constan en GitHub. Las fases no son promesas de publicación automática.

## Avance parcial posterior a 22/60 · controles visibles de Galería

- Comenzada la separación del paso 22 con dos componentes reales: `features/gallery/GallerySearchBar.tsx` y `features/gallery/GalleryViewMenu.tsx`.
- Se conserva en `App` una sola propiedad del filtrado, densidad de vista, selección y cierre de capas mediante historial. No se duplican listas ni listeners, ni se alteran estilos.
- La búsqueda mantiene `autoFocus`, texto, borrado y etiqueta accesible; el menú conserva las cuatro vistas Samsung One UI, capa para cerrar y selección activa.
- Prueba de arquitectura ampliada para evitar que estos controles vuelvan a `main.tsx`.
- **El contador se mantiene 22/60**: el paso 22 exige también extraer álbumes, cuadrícula y tarjetas, aún pendientes. No se publica Worker 497 por este trabajo intermedio.
- **CI final comprobada:** [41786501166](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41786501166), commit [d6d2d7a](https://github.com/Abnernoa97/havana-nice-cloud/commit/d6d2d7a047f346330c1fd085f83e8d251147debc), **2/2 SUCCESS, 72/72 pruebas PWA**. El callback del menú usa la unión exacta de densidades `0 | 1 | 2 | 3`, sin ampliar el tipo de estado.
- **Build sin despliegue:** CSS `index-C_0pl5JT.css` con el hash conservado; JS `index-BspF341k.js` regenerado por extracción modular. `src/main.tsx` ahora tiene **8,323 líneas** (antes 8,345).


## Extracción adicional · tarjetas reales de álbum

- `src/features/gallery/GalleryAlbumTile.tsx` aloja el botón, portada, miniaturas, contadores y estados de arrastre reales; `src/features/gallery/types.ts` aloja el contrato canónico `FolderRecord`, retirado de `src/main.tsx`.
- `App` conserva las funciones originales de toque prolongado, arrastre, reordenamiento, abrir álbum y menú de opciones; solo las conecta mediante callbacks tipados. Se mantienen atributos `data-folder-key`, clases Samsung One UI, autorización de miniaturas y manejo de clic suprimido.
- Se elimina físicamente la tarjeta JSX anterior del archivo central y se amplía la prueba de arquitectura para impedir duplicaciones.
- **Paso 22 aún parcial**: falta extraer cuadrícula completa y tarjetas multimedia; no se aumenta el conteo 22/60 hasta prueba y cierre del paso completo. Sin deploy durante el corte.

## Extracción adicional del paso 22 · tarjeta multimedia real

- `src/features/gallery/GalleryMediaTile.tsx` contiene la única tarjeta de foto/video de Galería: miniatura, duración, selección, estados de arrastre y metadatos Samsung One UI.
- Se retira su JSX original del `main.tsx`; el enrutamiento a video nativo, WebView, el visor y los handlers de selección permanecen en su propietario original, conectados por callbacks tipados.
- Test de arquitectura ampliado para garantizar propietario único. El paso 22 aún requiere extraer el contenedor cuadrícula/listado. **No se declara 23/60 todavía**; sin deployment intermedio.

## Cuadrícula y listado Samsung One UI físicamente modularizados · pendiente CI

- `features/gallery/GalleryAlbumList.tsx` es el listado que monta las tarjetas de álbum conservando el índice de portadas calculado en memoria, el orden visible y los callbacks originales del arrastre.
- `features/gallery/GalleryGrid.tsx` contiene el único elemento `section.contentCollection`, las clases Lista/Grande/Mediana/Pequeña, los handlers originales de gesto y el estado vacío/búsqueda. No crea otro contenedor DOM ni suscripciones.
- `App` conserva la selección, virtualización de medios, los cálculos de scroll, la lógica de historial y la apertura del visor; se retiraron el JSX duplicado del listado y la cuadrícula central.
- **Paso 22 candidato a cierre tras CI 2/2, build y regresión CSS/offline**; no publicar Worker 497 hasta el corte 30/60.

## REACT · Paso 22 CERRADO CON PRUEBAS — avance 23/60

- **Alcance real:** `src/features/gallery/GallerySearchBar.tsx`, `GalleryViewMenu.tsx`, `GalleryAlbumTile.tsx`, `GalleryMediaTile.tsx`, `GalleryAlbumList.tsx`, `GalleryGrid.tsx` y tipo único `types.ts`. Las tarjetas y el listado JSX originales ya no están en `src/main.tsx`.
- **Contratos conservados:** selección y clic suprimido, acciones de menús por historial, arrastre/agrupación y reordenamiento, lectura de miniaturas autorizadas y navegación de fotos/videos nativos. El grid usa el mismo elemento DOM `section`, sin un scroll contenedor nuevo; virtualización sigue en App.
- **Medición:** `src/main.tsx` de **8,345 líneas** antes del lote a **8,232 líneas** (−113); desde la línea base React de 9,089 ahora −857 líneas. Es organización, no se declara optimización de rendimiento.
- **CI última aprobada:** [41788614218](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41788614218), commit [8ae1ae6](https://github.com/Abnernoa97/havana-nice-cloud/commit/8ae1ae68aa14c7873b49bfb251711910534d36f3), **2/2 SUCCESS, 75/75 pruebas PWA**, cobertura extendida offline/Drive/cuotas. CSS `index-C_0pl5JT.css` sin cambios; JS recompilado `index-CxcAQ60y.js` (446.50 KB / 132.01 gzip).
- **Producción sigue Worker 497**, no se publica antes del corte 30/60 con QA y rollback. La prueba física de estos cambios en Android/iPhone sigue pendiente de validación del propietario. Próximos pasos 23 (sheets/menús), 24 (drag/drop) y 25 (QA).

## React · Paso 23 en ejecución · MoveMediaSheet y FolderActionSheet

- **Extracción real:** `src/features/gallery/MoveMediaSheet.tsx` y `FolderActionSheet.tsx`. Se retiraron ambos árboles JSX previos de `src/main.tsx` y se conservan exactamente los cuatro modos del panel de carpeta (details, rename, move, delete).
- La selección, bloqueos durante operaciones, rutas, listas de destinos válidos, historial Atrás y llamadas HTTP siguen en el único `App`; los nuevos componentes solo reciben propiedades/callbacks.
- Se incluye prueba de arquitectura para asegurar propietario único, estados completos y ausencia de nuevas suscripciones/API. Pendiente validar CI y extraer los demás menús del paso 23; **23/60 sin aumentar**. Sin despliegue hasta el corte 30.

## React · Paso 23 · Menús menores y confirmaciones extraídos, pendiente CI

- `features/gallery/GalleryPlusMenu.tsx`: menú de añadir; invocación nativa, elección de archivos y cierre por historial permanecen en App.
- `features/gallery/CreateFolderSheet.tsx`: mismo formulario, `autoFocus`, cierre tocando el fondo, cancelación y envío original, sin duplicar creación.
- `features/gallery/DeleteMediaSheet.tsx`: confirmación de envío a Papelera basada en la selección actual, sin realizar solicitudes propias ni crear otro estado de selección.
- Junto con `FolderActionSheet.tsx` y `MoveMediaSheet.tsx`, los paneles y menús operativos de Galería tienen dueños individuales; sigue pendiente CI de esta segunda extracción antes de cerrar el paso 23. No despliegue intermedio.

## REACT · Paso 23 CERRADO CON PRUEBAS — avance 24/60

- **Cinco nuevos propietarios reales:** `src/features/gallery/MoveMediaSheet.tsx`, `FolderActionSheet.tsx`, `GalleryPlusMenu.tsx`, `CreateFolderSheet.tsx` y `DeleteMediaSheet.tsx`. El código JSX anterior de cada panel fue eliminado de `src/main.tsx` en los mismos commits.
- **Menús y modos cubiertos:** Detalles/Renombrar/Mover/Borrar carpetas, lista de destinos de selección, añadir foto/video/álbum y confirmación de Papelera. Se conservan las clases CSS aprobadas, los labels, autoFocus, los estados ocupados y cancelaciones.
- **Control único preservado:** toda la selección, las rutas de Google Drive, peticiones, estado de la Galería, apertura de picker Android y navegación atrás por History API permanecen en `App`; el componente visual recibe solamente callbacks y datos, sin efectos nuevos ni llamadas de red.
- **CI:** primer corte [41790076836](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41790076836) **2/2 SUCCESS, 76/76 pruebas PWA**; cierre [41790427801](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41790427801) **2/2 SUCCESS, 77/77 pruebas PWA** y regresión offline/Drive/cuotas, compilación frontend/backend y CSS visual sintética aprobadas.
- **Métricas:** `src/main.tsx` de 8,232 a **7,942 líneas** (−290, al extraer JSX y responsabilidades), sin afirmar mejoría de carga; CSS `index-C_0pl5JT.css` hash conservado, JS de nuevo empaquetado `index-BVqdfJTB.js` (447.50 KB / 132.54 gzip).
- **Producción NO DEPLOY:** Worker 497 sigue como última versión publicada verificada; Android 1.1.13 intacto. QA física Samsung/iPhone y retención offline 24/48/72 h no se certifican desde CI. **Próximo paso 24: trasladar y comprobar motor de drag/drop/reordenamiento sin duplicaciones**. Próximo corte de publicación: 30/60.

## React · Extracción de controles compartidos y navegación · CI aprobada

- **39:** `src/components/navigation/CloudBottomDock.tsx` contiene el `nav.bottomDock` real, con iconos, clases, etiquetas y orden originales; App conserva todos los callbacks y único historial.
- **38:** `src/components/common/CloudStatus.tsx` tiene **cinco consumidores reales** en la shell (errores de subida nativa, aviso offline y tres avisos Drive). Es un componente verdaderamente compartido, no una carpeta vacía ni un shim.
- Las dos extracciones retiran sus implementaciones JSX previas de `src/main.tsx`. El contador no se cambia hasta CI verde y evidencia de regresiones.

## React · Visor: control visible, fullscreen y detalles separados · CI aprobada

- `features/viewer/ViewerControls.tsx`: `ViewerTopBar`, `ViewerTimeline` y `ViewerBottomActions`, con iconos/etiquetas originales, reproducción/seek y callbacks al único App.
- `features/viewer/ViewerScreenFrame.tsx`: mismo único dialog fullscreen sin DOM adicional; `ViewerDetailsSheet.tsx`: hoja de detalles original con metadatos, foto/video y cierre del historial en App.
- Se retiraron los antiguos árboles JSX de `src/main.tsx`; sigue intacto el visor de gestos, player, scroll-snap y `viewerVideoRefs`. Falta CI antes de marcar paso 27.

## React · Duplicados extraído a dueño único · CI aprobada

- `features/duplicates/DuplicatesScreen.tsx` contiene la pantalla completa de duplicados exactos, selección de cuál copia conservar, conteo de espacio recuperable, lista y mensajes de seguridad. Se retiró el JSX antiguo del `main.tsx`.
- `features/duplicates/types.ts` es el dueño único de `DuplicateGroupItem`, `DuplicateGroup` y `DuplicateScanResponse`; toda la eliminación/Drive y actualización permanece en App mediante callbacks. No se borraron datos ni se modificaron endpoints.
- Se añade prueba de no duplicación y de callbacks de selección/conservación; CI pendiente antes de cerrar paso 34.

## React · Papelera: tres componentes físicos extraídos · CI aprobada

- `features/trash/TrashMediaList.tsx` contiene el listado Samsung One UI con selección, miniaturas autorizadas, escala y gestos de toque prolongado; App conserva la selección y el clic suprimido.
- `features/trash/TrashViewer.tsx` es el único visor foto/video de Papelera con controles restaurar/borrar, mismo endpoint y roles accesibles.
- `features/trash/TrashPermanentSheet.tsx` es la confirmación de eliminación irreversible con cálculo exacto y bloqueo mientras procesa. Todas las mutaciones, checks HTTP y rutas siguen en App, nunca en los componentes.
- Prueba de arquitectura añadida, sin despliegue de Worker. CI requerida para cerrar el paso 32.

## React · Paso 24 · Arrastre real de álbumes y archivos en feature Galería · CI aprobada

- `features/gallery/drag-runtime.ts` es propietario real del frame de arrastre media/folder: hit-testing en DOM, zona de agrupación, movimiento de ghost con GPU, scroll automático por bordes y actualización de destinos.
- `features/gallery/GalleryDragGhosts.tsx` aloja los dos previews reales con sus mismas clases y estilos; el ghost de carpeta **clona los nodos existentes** sin iniciar una segunda lectura offline. Los fotogramas conservan el RAF existente y no esperan respuesta HTTP.
- `features/gallery/drag-order.ts` sigue calculando orden puro antes/después; App retiene refs, persistencia de cambios y filtros offline con una sola ruta de peticiones.
- Las implementaciones visuales y hit-testing anteriores se borran de `main.tsx` y las pruebas de estructura y drag histórico se adaptan a propietarios reales. Paso 24 se marca solo tras CI verde.

## React · Estado real del visor en hook único · CI aprobada

- `features/viewer/useViewerState.ts` aloja ahora el estado real del visor (índice/ventana, zoom, reproducción, tiempo/duración, visibilidad de controles y panel de detalles) más sus refs de carrusel, video y scroll-snap.
- `src/main.tsx` importa el hook una sola vez en la composición React; fueron **eliminadas las declaraciones de estado/refs anteriores**. No se duplican productores de estado, listeners ni event handlers. React conserva un orden de hooks fijo en cada render.
- Combinado con `ViewerControls.tsx`, `ViewerScreenFrame.tsx`, `ViewerDetailsSheet.tsx` y `ViewerPhotoSurface.tsx`, el paso 27 ya cubre estado, controles, overlays y pantalla completa. El historial sigue en App; falta CI para marcar paso 27.

## REACT · CORTE VERIFICADO 30/60 — 04 NOV 2026

- **Seis pasos cerrados después de 24/60:** 24 (drag/drop operativo), 27 (visor, estado y chrome), 32 (Papelera), 34 (Duplicados), 38 (componente común realmente reutilizado), 39 (navegación única).
- **Evidencia final de CI:** [run 41793030399](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41793030399) sobre el commit [4a4bb380](https://github.com/Abnernoa97/havana-nice-cloud/commit/4a4bb380bf4977ca51fba04506818dab6961dd16): **2/2 trabajos SUCCESS, 83/83 pruebas PWA, 0 fallos**. Build PWA y Worker TypeScript, regresiones sintéticas de offline/Drive/cuotas y CSS aprobadas.
- **Audit de aislamiento:** `main` único, 7 commits de código entre `5cf1ffe` y `4a4bb38`, sin ningún archivo `worker/`, `android/`, `src/styles/`, `public/` o `src/offline/` modificado. CSS empaquetado **idéntico** (`index-C_0pl5JT.css`).
- **Medidas exactas:** `src/main.tsx` **7,512 líneas**, desde 7,942 en el corte 24 (−430) y desde 9,089 al inicio React (−1,577). El JS build actual es `index-iwpoLZTO.js`, 450.67 kB / 133.84 kB gzip; **no afirmar mejora de velocidad sin QA física**.
- **Entregado en GitHub, NO DESPLEGADO:** la versión Cloudflare Worker **497** sigue como última producción confirmada. Android **1.1.13** no se toca. Para cualquier publicación se requieren pruebas físicas de menú, drag/drop, visor/zoom/video, Papelera/Duplicados, y un rollback verificable; las casillas **25 y 30** del plan que exigen QA en dispositivos permanecen abiertas.
- **Próximo foco:** QA física de Samsung/iPhone y continuidad de limpieza React sin migrar datos offline ni borrar las fotos originales. [Reporte detallado del corte 30/60](35-REACT-CORTE-30-DE-60.md).

## React · Paso 31 en curso: Perfil visible modularizado · pendiente CI

- `features/profile/ProfileScreenFrame.tsx`, `ProfileHeader.tsx`, `ProfileStorageCard.tsx` y `ProfileLogoutCard.tsx` contienen un único DOM de pantalla, encabezado, cuota total/uso/disponible y salida.
- Se borró el JSX anterior de `src/main.tsx` sin cambiar estilos, cuotas, sesión, logout ni handler de regreso. Las secciones Offline/Drive siguen en App hasta sus propios pasos.
- El paso 31 se considera finalizado al confirmar CI y constatar que sus tarjetas/quota permanecen visualmente equivalentes. QA física de dispositivos sigue abierta.

## React · Paso 36: ajustes Smart Offline Sync separados · pendiente CI

- `features/offline/OfflineProfileSection.tsx` aloja ahora el bloque completo de ajustes offline: progreso, miniaturas/previews, límite de almacenamiento, Wi-Fi, sincronizar/pausar/liberar copias y habilitar/deshabilitar. Se eliminó el JSX antiguo de `main.tsx`.
- Las funciones reales `changeOfflineSettings`, `clearOfflinePhotoCopies`, `refreshOfflineOverview`, `queueOfflinePhotoSync`, AbortController y `setOfflineEnabled` **permanecen en App**. El módulo visual solo recibe props, sin tocar IndexedDB ni borrar copias.
- Prueba contra duplicación y comprobación de handlers; no se declara completado hasta CI 2/2. QA 24/48/72 h pendiente.

## React · Paso 37: UI real de Google Drive separada · pendiente CI

- `features/drive/DriveAccountsSection.tsx` contiene almacenamiento y cuota por cuenta, permisos completos/limitados, fechas de renovación, renovar acceso y el asistente real de autorización Google Cloud/OAuth, sin duplicar vistas ni información.
- `features/drive/types.ts` contiene el contrato único `GoogleAccount`, retirado del `src/main.tsx`.
- Escrituras en sessionStorage/localStorage, validación de URL, navegación OAuth, enlace de consola y mutaciones permanecen en `App` por callbacks. No se cambian endpoints, reintentos ni permisos. Menú de sincronización está aún en Perfil, a extraer antes de marcar paso 37.

## React · Perfil y Drive: tarjetas Administración y botón Sync físicamente separados · pendiente CI

- `features/profile/ProfileAdminPanel.tsx` contiene las tarjetas y contadores de Duplicados, Papelera, sincronización y número de cuentas reales. Ya no existe su JSX previo en `main.tsx`.
- `features/drive/DriveSyncRow.tsx` es el único botón **Sincronizar Google Drive**; cuenta accesos listos/pendientes, muestra progreso e impide dobles pulsaciones. El motor `syncGoogleDrives()` sigue una sola vez en App.
- Sumado a `ProfileScreenFrame/Header/StorageCard/LogoutCard` y `DriveAccountsSection`, los pasos **31 y 37** están completos técnicamente, pendientes de CI y QA física para publicación.

## React · Corte verificado 33/60 · 4 noviembre 2026

- **Tres pasos cerrados:** 31, 36 y 37. Reales: `features/profile/{ProfileScreenFrame,ProfileHeader,ProfileStorageCard,ProfileAdminPanel,ProfileLogoutCard}.tsx`, `features/offline/OfflineProfileSection.tsx`, `features/drive/{DriveAccountsSection,DriveSyncRow,types.ts}`.
- **CI [41794900875](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41794900875), commit [64c2c27](https://github.com/Abnernoa97/havana-nice-cloud/commit/64c2c2725b9d1be70bbc54629eab43593e3bec10): 2/2 SUCCESS, 87/87 frontend tests y regresión ampliada offline/Google Drive/cuotas; TypeScript y build PWA/Worker aprobados.** Se actualizaron dos tests históricos para comprobar los nuevos propietarios reales sin suprimir invariantes de sincronización.
- **Aislamiento:** el `main` único conserva la gestión de sesión, token/OAuth, validación de URLs, IndexedDB, sincronización, temporizadores y abortos; los módulos visuales dependen de callbacks. Los archivos de backend Worker, Android, CSS, `public` y motor `src/offline/` no fueron modificados.
- **Métricas:** `src/main.tsx` pasó de **7,512 a 7,204 líneas** (−308). CSS build `index-C_0pl5JT.css` idéntico. JS build `index-L_gLLiK7.js` (452.37 kB, 134.74 gzip); aumenta ligeramente: sin afirmar mejor rendimiento hasta comparar en teléfonos.
- **Sin publicar:** Worker 497 sigue siendo la última versión confirmada y Android 1.1.13 sigue intacto. QA física de funciones reales y permanencia de copias offline siguen abiertos; pasos 25 y 30 **no completados**.
- **Siguiente bloque:** centralización HTTP (paso 16) solo de contratos realmente compartidos y verificación del motor offline (paso 18), con regresiones y sin shims de compatibilidad. Las fases de reubicación de App/bootstrap se harán después de cerrar dependencias.

## React · Cliente único de mutaciones HTTP · pendiente CI

- `src/services/mutation-client.ts` centraliza **8 solicitudes reales** a cinco endpoints de Galería/Álbumes: mover archivos ×2, agrupar archivos ×1, actualizar carpetas ×3, agrupar carpetas ×1 y reordenar carpetas ×1.
- Se eliminan de `src/main.tsx` las ocho copias exactas de la construcción de `fetch`. El cliente conserva literalmente `POST`, `credentials: 'same-origin'`, cabecera JSON y `JSON.stringify(payload)`; no cambia rutas, formato ni respuesta.
- **No altera** tiempos de respuesta, UI optimista, historial, reintentos o rollback: `response.ok`, `response.json()`, gestión de errores y relectura siguen junto a cada operación real en `App`.
- Prueba adicional valida recuento de ocho llamadas, contrato HTTP, ausencia de transportes paralelos y preservación de respuestas. Paso 16 requiere aún auditar las peticiones restantes y CI antes de marcarse.

## React · Offline engine trasladado sin modificar datos · pendiente CI

- **Archivo único:** `src/features/offline/engine.ts` es ahora el propietario íntegro del motor de **577 líneas**, movido byte a byte desde `src/offline.ts`. Se elimina el archivo raíz original sin shim ni adaptador duplicado.
- **Contratos idénticos:** DATABASE `hn-cloud-private-offline-v1`, CACHE `hn-cloud-private-photos-v1`, `DB_VERSION=1`, políticas de descargas/limpieza, Cache Storage y transacciones IndexedDB **sin modificar**.
- Se corrigen cinco importaciones reales: `main.tsx`, `local-first-cache.ts`, `offline-sync-guard.ts`, `features/ai/SemanticSearch.tsx` y `features/offline/OfflineProfileSection.tsx`.
- Se apuntan las pruebas históricas a su nuevo archivo real, sin eliminar invariantes ni modificar tests de rollback. Paso 18 pendiente de CI extendida y comparación del código original.

## React · Corte 35/60 VERIFICADO — cliente HTTP y motor offline real

- **Paso 16:** nuevo servicio real `src/services/mutation-client.ts`, usado ocho veces para el contrato común de cinco endpoints de mutaciones de fotos y álbumes. No hay `fetch` paralelo en esos ocho puntos; se conservan método `POST`, `credentials: 'same-origin'`, `content-type: application/json`, bodies/errores/rollback sin cambiar. Los demás endpoints especializados continúan con sus flujos actuales y no se mezclan.
- **Paso 18:** el motor completo antes en `src/offline.ts` está ahora únicamente en `src/features/offline/engine.ts`; **blob SHA original y nuevo idénticos: `2e8111c6e8a5fe93cfedf4a2af3e838964b310e5`**. Son 577 líneas sin alterar. El original fue eliminado sin shim. Los cinco consumidores reales y las pruebas históricas fueron reorientados.
- **Datos protegidos:** nombres `hn-cloud-private-offline-v1` y `hn-cloud-private-photos-v1`, `DB_VERSION=1` intactos. **No se ejecutó limpieza ni migración de IndexedDB/Cache Storage**, solo movimiento de archivo de código.
- **CI final** [41797436036](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41797436036) **2/2 SUCCESS, 89/89 frontend tests**, regresiones extendidas offline, cache write rollback, Drive, quota, TS y build. El mismo artefacto JS `index-BDOBaIGK.js` del corte HTTP persiste después de mover offline; el CSS `index-C_0pl5JT.css` sigue idéntico.
- `src/main.tsx` de **7,204 a 7,165 líneas** (−39) por eliminar ocho construcciones duplicadas de peticiones. Otros archivos `worker/`, `android/`, `src/styles/` o `public/` NO modificados.
- **Sin deploy:** Worker 497 continúa siendo la última versión confirmada, Android 1.1.13 intacto. Los pasos 25 y 30, que exigen QA física Samsung/iPhone, siguen abiertos. No confundir CI con retención offline de 24–72 h real.
- **Siguiente enfoque:** revisar `offline-sync-guard.ts` y `offline-sync-coordination.ts` para encontrar propietario definitivo y sus tests de coordinación, luego fronteras entre App y módulo de autenticación; no duplicar frontend ni workers.

## React · CORTE 40/60 VERIFICADO — aplicación real y raíz única · 04 NOV 2026

- **Cinco pasos cerrados:** 41, 43, 44, 45 y 46. `src/app/App.tsx` es el único componente `App` real (7,114 líneas actuales), importando features y manteniendo el estado/historial de navegación. `src/app/main.tsx` es el **único bootstrap** (54 líneas), con `createRoot`, `StrictMode` y registro de `/sw.js` una sola vez.
- `index.html` referencia exclusivamente `/src/app/main.tsx`. El original `src/main.tsx` se **eliminó**, no se dejó alias/barrel ni segundo root. Los dos `new URL(...ai-similarity.worker.ts...)` fueron actualizados para apuntar al mismo Worker después del cambio relativo de carpeta.
- Los **38 CSS directos** se trasladaron al arranque, conservando exactamente su orden (con prefijo relativo actualizado). Los CSS propios de módulos continúan en sus módulos; no se editó **ningún archivo CSS**.
- **Limpieza real de la raíz:** se eliminaron `src/offline-sync-guard.ts`, `src/offline-sync-coordination.ts`, `src/CloudflareUsage.tsx`, `src/UnifiedCloudDiagnostics.tsx`, un antiguo panel eliminado y `src/PublicInfoPage.tsx`. Sus propietarios están en `features/offline/{guard,coordination}.ts`, `features/profile/{CloudflareUsage,UnifiedCloudDiagnostics,componente de Perfil eliminado}.tsx` y `features/public/PublicInfoPage.tsx`. Se mantuvieron los componentes auténticos; ningún shim o archivo duplicado.
- Las **pruebas históricas** y el script de CSS en navegador se actualizaron para seguir los propietarios reales, sin eliminar aserciones de seguridad, caché, carga nativa, ETag, login o Drive. Se ajustaron también las entradas del workflow sintético, sin habilitar despliegue.
- **Evidencia final [GitHub Actions 41801940786](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41801940786): 2/2 SUCCESS, 91/91 pruebas PWA, 0 errores; TypeScript y build PWA/Worker, CSS computado y batería offline/Drive/cuotas.** Paquetes `index-C_0pl5JT.css` y `index-BDOBaIGK.js` **con hashes idénticos al corte 35** (sin incremento de payload por cambiar rutas).
- **Auditoría de aislamiento:** comparativa de 11 commits desde `28e3eb1` a `9326758` sin cambios en `worker/`, `android/`, `src/styles/`, `public/` o `features/offline/engine.ts`. Ningún endpoint/backoffice ni estructura de datos alterada.
- **Producción (actualización posterior a este corte):** Worker **523 publicado el 04-NOV-2026 a las 09:01:10 UTC**, desplegado al 100 % tras autorización expresa. La versión **497** se conservó para rollback por despliegue de versión existente. Android **1.1.13** intacto. QA física Samsung/iPhone continúa abierta; pasos **25, 30, 35 y 40** NO se marcan como completados.
- **Pendiente posterior:** `42` efectos/estado, `47` ciclos/listeners/importaciones, `48` auditoría de tamaño/tiempos reales, `49` contratos, `50` aceptación y rollback. `App.tsx` aún es grande: no presentar este corte como depuración terminada.
- Informe individual: [Corte React 40/60](36-REACT-CORTE-40-DE-60.md).

## React · Paso 49 cerrado — contratos únicos compartidos (41/60, 04-Nov-2026)

- Contrato de **Duplicados** movido de `features/duplicates/types.ts` a `services/duplicate-types.ts` mediante [13b089a](https://github.com/Abnernoa97/havana-nice-cloud/commit/13b089ae346300c5c56fa1f7d2fc50a773b0c915).
- Contrato de **cuentas Drive** movido de `features/drive/types.ts` a `services/drive-types.ts` mediante [4fa750f](https://github.com/Abnernoa97/havana-nice-cloud/commit/4fa750fc222a0175672567c82974aa4fe3881bd7).
- Contrato de **carpetas** movido de `features/gallery/types.ts` a `services/folder-types.ts` mediante [2cec18b](https://github.com/Abnernoa97/havana-nice-cloud/commit/2cec18bb568c070b9f9abd94b3a0ef17c14e9c89).
- Se retiraron las tres rutas internas antiguas **sin reexportaciones/puentes**; App, Profile, Gallery, Viewer, Drive y Duplicates importan las rutas de services. La interfaz, API, Offline y backend no se reescribieron.
- Los tres tipos nuevos conservan **idéntico Git blob SHA** a sus originales. Los tests de arquitectura y el auditor de imports exigen propietarios únicos y ausencia de rutas de tipos obsoletas.
- GitHub Actions [41886265040](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41886265040) sobre `2cec18bb`: **2/2 SUCCESS** (PWA/Worker/build/QA visual sintética y regresiones históricas Offline/Drive/cuotas).
- **No se ha publicado este lote**. Worker 523 sigue como última publicación documentada, rollback 497. Android 1.1.13 intacto. Los pasos 42, 47, 48 y 50 y el QA físico siguen abiertos. Próximo corte de publicación, únicamente tras validación: **50/60**.

## React · Auditoría y limpieza física de src — paso 56 (42/60, 04-Nov-2026)

- **Composición sin imports cruzados innecesarios:** [6ba93af](https://github.com/Abnernoa97/havana-nice-cloud/commit/6ba93af83ef84bb10157a9caea793e36a239e216) retiró las referencias internas IA→Offline, Perfil→Drive y Papelera→Galería mediante inyección de la función Wi-Fi y componentes reales desde `App`. Sin motores repetidos ni nuevos efectos. Sus pruebas históricas se adaptaron en [4ce2ed3](https://github.com/Abnernoa97/havana-nice-cloud/commit/4ce2ed3d72addc0724d73c81ad9f2d7a3547ac74); CI [41887772160](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41887772160) 2/2 SUCCESS.
- **Contrato HTTP/catalogal:** [390ec43](https://github.com/Abnernoa97/havana-nice-cloud/commit/390ec43ccf066bcf3f44e7788f39f2718eeb41f3) movió `src/catalog-conditional-version.ts` a `src/services/catalog-conditional-version.ts` con el **mismo contenido**, actualizando importaciones del Worker y React y las pruebas de integridad/304. El viejo root se eliminó. CI [41888029049](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41888029049) 2/2 SUCCESS.
- **Guard permanente de limpieza:** `scripts/src-layout-audit.mjs`, conectado al CI principal, inspecciona **únicamente archivos rastreados por Git**; excluye los `*-test-build.mjs` temporales que genera esbuild durante las pruebas. Reporta carpetas sin propietario, rutas antiguas, archivos vacíos y copias con contenido idéntico; **no afirma haber demostrado ausencia de duplicación semántica**. Primer commit [ffe7be6](https://github.com/Abnernoa97/havana-nice-cloud/commit/ffe7be643590eacc0cefba92fb8c692d2e5410a6), ajuste de artefactos temporales [8dacab1](https://github.com/Abnernoa97/havana-nice-cloud/commit/8dacab1bfcf23e586f34bcfe7ac4b974bde8ec8b).
- **Evidencia CI definitiva:** [41888706110](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41888706110), `8dacab1`: 2/2 SUCCESS, **97/97 pruebas PWA y 120/120 históricas**. Inventario **112 archivos en `src/`, 110 fuentes TS/TSX/CSS, 27 carpetas, cero archivos vacíos, cero archivos fuente byte a byte duplicados y cero fallos**. Las únicas rutas de raíz son `src/ARCHITECTURE.md` y `src/vite-env.d.ts` (ambas intencionales); `src/hooks/` aún no existe porque no hay un hook transversal real que justifique abrirla.
- **Frontera pendiente:** cero ciclos y cero imports inválidos; **cuatro referencias cruzadas** permanecen exclusivamente para lectura autorizada de caché offline desde `GalleryThumbnail` y `ViewerPhotoSurface`. Quedaron enumeradas en `scripts/react-import-audit.mjs`, con falla automática para cualquier cruce adicional. No se ha cerrado el paso 47 ni se han migrado cachés / IndexedDB.
- **Paridad visual compilada:** 38 imports CSS del bootstrap en el mismo orden, `index-C_0pl5JT.css` 138.31 kB / 24.95 gzip, exactamente el mismo asset que el corte anterior. JS reempaquetado `index-DnZputyf.js` 451.59 kB / 134.77 gzip; **no existe prueba de latencia en dispositivo** para cerrar el paso 48.
- **Sin despliegue de este lote:** `main` tiene los cambios; Cloudflare mantiene la versión documentada Worker 523 (100 %), con 497 disponible para reversión. El siguiente corte de publicación sigue en **50/60**, condicionado a CI, integridad y QA real. Android 1.1.13 y fotos originales no se tocan.

## React · Corte técnico 50/60 — calidad aprobada, publicación retenida (04-Nov-2026)

**Último commit funcional auditado antes del informe:** [3b02cfc](https://github.com/Abnernoa97/havana-nice-cloud/commit/3b02cfc4beca1673bc59a621de8815cfd4625865). **CI 2/2:** [41892382004](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41892382004). Paquete compilado exacto conservado como artefacto GitHub Actions `havana-cloud-react-50-candidate` ID `13354786851` (retención 3 días), **sin despliegue automático**.

### Ocho pasos adicionales cerrados

- **19 — Hook transversal genuino:** `src/hooks/useLocalPhotoReadAccess.ts` comparte política de consentimiento, sesión, versión y lectura del mismo motor Offline entre Galería y Visor, con `useMemo` real y un solo punto de verificación. [9b885b5](https://github.com/Abnernoa97/havana-nice-cloud/commit/9b885b52fa3c08ad362dbf1612e67ac7b8a901d8).
- **42 — Estados y efectos en sus dueños:** `features/viewer/usePauseHiddenViewerVideo.ts`, `features/gallery/useDragTouchGuard.ts` y `features/profile/useInstallHelp.ts` alojan un listener de cada clase con su cleanup; estados de instalación sin consumidor eliminados. No se duplica Context ni se inicia polling. [d1fbf3a](https://github.com/Abnernoa97/havana-nice-cloud/commit/d1fbf3a341b5249aa3be80473857f8fb7e8530e8).
- **47 — Fronteras y ciclos:** `scripts/react-import-audit.mjs` informó **0 ciclos, 0 imports cross-feature y 0 fallos**, 73 archivos TS/TSX, 171 referencias; prohibido importar internas de otras features o desde servicios a features.
- **48 — Presupuesto técnico de performance:** `scripts/react-performance-budget.mjs` comprueba tras build CSS, worker IA, tamaño comprimido, arranque único y nombres de caché. Comparación Vite con el Worker 523: JS principal **451.60 KB → 451.92 KB** (+0.07 % bruto), gzip Vite **134.70 → 134.87 KB** (+0.13 % redondeado); CSS exactamente `index-C_0pl5JT.css` (138.31 KB/24.95 gzip); workers `ai-similarity.worker-B7-tW2b8.js` y `semantic-search.worker-C24Axn1h.js` conservan identificadores. **Esto verifica el presupuesto de compilación, no velocidad percibida en teléfono.**
- **50 — Puerta de calidad y candidato:** CI 2/2, regresiones, build y comparación documentada; paquete compilado protegido en GitHub Actions, rollback 497 identificado. **La promoción a Cloudflare se mantiene BLOQUEADA hasta completar QA de dispositivo y ejecutar despliegue seguro**. No afirmar que 50/60 está publicado.
- **57 — Importaciones canónicas:** `src/app/main.tsx → src/app/App.tsx`, `hooks/` real, `services/` y features únicos; 38 importaciones CSS de entrada preservadas. Guards de capas, imports y ciclo en CI. Ningún archivo `legacy`, proxy ni raíz duplicada.
- **58 — No alteración de producción:** `scripts/production-separation-audit.mjs` verifica **37 blobs originales** contra commit de publicación React 40 `9326758`: 22 Android, 8 públicos y 4 archivos Worker aparte de `worker/index.ts`, además de 3 configuraciones. El Worker principal coincide con el original tras normalizar **la única ruta de import cambiada**. Cloudflare reporta la versión 523 activa al 100 %, sin publicación de este lote.
- **59 — Documentación/inventario:** Plan Maestro, contrato de arquitectura y este informe actualizados. `src/`: **116 archivos versionados, 114 TS/TSX/CSS, 28 carpetas, cero vacíos y cero archivos byte-idénticos**. `App.tsx`: **6,664 líneas** tras extraer efectos. Rama `main` más **6 ramas adicionales** identificadas; **3 PR Android abiertos** [#39](https://github.com/Abnernoa97/havana-nice-cloud/pull/39), [#36](https://github.com/Abnernoa97/havana-nice-cloud/pull/36) y [#14](https://github.com/Abnernoa97/havana-nice-cloud/pull/14). No se fusionaron, borraron ni tocaron; las revisiones Android siguen independientes.

### Separación estricta: listo en GitHub ≠ publicado ≠ QA física

**Candidato GitHub aprobado**, no está cargado en Cloudflare. Última versión real **Worker 523** versión `95f68d40-4c4a-44b7-8352-0b34d57aafb6`, deployment `43f0f337-713e-4b1b-82f2-c7ff2533774c`, 100 % tráfico. Rollback **497** versión `26cf7042-41b7-4455-bcd8-58a25e8bc852`, deployment `43289906-9f58-49aa-bf00-6d261f04129f`. No hay rollback ejecutado ni cambio de datos. Android 1.1.13, Google Drive, sesión, IndexedDB, caché Offline y API no se migraron. Antes de publicar el candidato 50: validar instalación, inicio/sesión, menú Atrás, galería 4 vistas, visor foto/video y zoom, papelera, Google Drive/OAuth, IA, y fotos existentes en modo avión; luego publicar con verificación Cloudflare 100 % y rollback disponible. Retención 24/48/72h continúa en la fase 51–60, no certificada aquí.

### Resultado de aceptación técnica

La compuerta del corte 50 es **CI y documentación aprobadas, build retenido, sin promoción automática**. Los 10 pendientes incluyen pruebas de Samsung/iPhone/escritorio y offline prolongado. Las mediciones de bundle/no duplicación son pruebas técnicas, no prueba de rendimiento perceptible ni garantía universal de ausencia de defectos.


## Avance automatizado de QA React 51–55 — Chrome real sin datos privados (04-Nov-2026)

**CI:** [41902900529](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41902900529), sobre [6258cc9](https://github.com/Abnernoa97/havana-nice-cloud/commit/6258cc98fe95ace20aacb3f5c144cd4e4f6645bf), **2/2 SUCCESS**, 98/98 pruebas principales y 120/120 históricas. **Sin nuevo despliegue.**

- **5/5 comprobaciones públicas y de acceso privado anónimo:** About, Privacidad, Términos, pantalla de contraseña en tamaño móvil y escritorio. El servidor simulado reproduce HTTP 200 más `authenticated:false`; sin contraseñas ni cuentas.
- **34/34 aserciones interactivas con sesión ficticia:** 17 en pantalla de 390×844 y 17 en 1280×900. Álbum sintético, cuatro densidades de Galería, menú de vista, accesibilidad del campo de búsqueda, dos registros foto/video, abrir foto, mostrar visor, regresar al álbum y volver a raíz.
- **Una sola implementación de control Chrome:** `scripts/chrome-cdp.mjs` usa CDP y espera selectores reales en tiempo de reloj; se retiró el método de captura prematura por tiempo virtual y el override temporal de `fetch`. `scripts/react-pwa-browser-smoke.mjs` y `scripts/react-gallery-browser-qa.mjs` lo comparten.
- **Servidor de pruebas local:** `127.0.0.1` exclusivamente, perfiles efímeros, APIs privadas simuladas, mutaciones denegadas y cero datos/fotos reales. El código de aplicación, Worker, Android, WebView, CSS y Service Worker no se modificó. No hubo despliegue por este lote.
- **Arquitectura:** 116 archivos fuente/versionados en `src/`, 28 directorios, cero archivos byte-idénticos, cero cruces de módulos, cero ciclos. CSS y workers IA conservan sus hashes publicados.
- **Aceptación:** esta ampliación **NO cierra** las tareas 25, 30, 35, 40, 51, 52, 53, 54, 55 o 60. Para el paso 53 se acredita cobertura sintética adicional, pero teclado real, accesibilidad completa, dispositivos específicos, Drive autenticado y persistencia Offline de 24/48/72 h necesitan QA física real.


## QA ampliada React 51–55 — Búsqueda, selección y video sin datos privados (04-Nov-2026)

- **Cambio verificado:** [1e49a461](https://github.com/Abnernoa97/havana-nice-cloud/commit/1e49a46135065be9ee9f9d2eb985d1d839adc91a), exclusivamente `scripts/react-gallery-browser-qa.mjs`. Ningún archivo de aplicación, Worker, Android o Service Worker modificado.
- **CI [41904551674](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41904551674): 2/2 SUCCESS**, **98/98** React/PWA, **120/120** offline/Drive/backend histórico.
- **Browser CDP:** **56/56 aserciones de Galería**, 28 por tamaño simulado de **390×844** y **1280×900**. También **5/5** pantallas públicas y acceso privado anónimo.
- **Cobertura adicional a la anterior:** búsqueda efectiva en raíz (acierto/no acierto/cero resultados/restaurar); filtrado del catálogo dentro del álbum con video/foto; selección simulada por menú contextual + adición de segundo archivo + deselección y cancelación; visor de foto y video, navegación de vuelta a álbum y raíz. La prueba valida flujo UI, **no** la decodificación de video con contenido real en dispositivo físico.
- **Seguridad:** servidor de pruebas exclusivamente localhost, cuentas ficticias, sin originales, sin operaciones destructivas. Cualquier mutación API queda rechazada; no modificó producción.
- **Versión en vivo (comprobada por Cloudflare al terminar):** **Worker 543 al 100 %**, despliegue `d59ef243-9aa6-4d6f-8523-f22df930beb3`. Rollback histórico Worker **523** disponible.
- **Aceptación formal no alterada:** **React 50/60**. Pasos 25/30/35/40/51/52/53/54/55/60 continúan abiertos para prueba en Samsung/iPhone/PC real, reproducción real, Google Drive y retención offline 24/48/72 h. No declararlos terminados por un test automatizado.

## Corrección Offline preparada y auditada — 04-Nov-2026

**Nuevo documento de referencia:** [39-OFFLINE-RETENCION-72H-CANDIDATO-VALIDADO-SIN-DEPLOY.md](39-OFFLINE-RETENCION-72H-CANDIDATO-VALIDADO-SIN-DEPLOY.md).

**GitHub listo, producción sin cambios:** [CI 41908139732](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41908139732) **2/2 SUCCESS**; **98/98** pruebas PWA, **128/128** históricas, 5/5 pantallas y 56/56 interacciones sintéticas de Chrome. Nuevos módulos Offline: permiso de almacenamiento persistente al reabrir una biblioteca ya activada (una solicitud por sesión, silenciosa, sin garantía de concesión), y conservar `lastSyncedAt` tras rechazo de catálogo vacío antes de iniciar una descarga. Probadas 72 h *simuladas*, expiración/expulsión parcial y ausencia de borrado indebido. **Aún NO publicado**: Worker **543** permanece activo al 100 %, rollback 523. Pendiente prueba real 24/48/72 h. **Estado formal React 50/60**, sin cerrar falsamente pasos QA.

## Publicación verificada — Worker 557 · 04-Nov-2026

Cloudflare confirmó **557 publicado al 100 %**: versión `dfdc84f8-75de-4541-a8b8-b14e04f2f6a0`; deployment `c6af0221-645b-439d-b2db-40bc53f51ebb`; promovido **20:45:07 UTC**. **Rollback inmediato, no ejecutado:** Worker **543**, versión `b0e229a5-79e4-4526-879f-4a1843f191a8`, deployment `d59ef243-9aa6-4d6f-8523-f22df930beb3`. Worker 523 sigue como antecedente secundario.

**Código exacto de la publicación:** `feb11b09d14cd3cbea0ccf469241e0c12b338742`, compilación de Cloudflare `e7d14411-0ed7-4876-ad94-ab46b0f46f53` SUCCESS, idénticos recursos de runtime, las 7 vinculaciones y controlador Worker de 543. Los commits posteriores hasta [49f5573](https://github.com/Abnernoa97/havana-nice-cloud/commit/49f5573067e6575374342018a72ab188074fb030) solo ajustan pruebas y documentos, sin cambios de runtime; GitHub Actions [41908139732](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41908139732) **2/2 SUCCESS** (98 PWA y 128 históricas).

**Novedades en vivo:** reintento único de solicitud de almacenamiento persistente al reabrir una PWA con Offline autorizado; conservar `lastSyncedAt` ante rechazo de un catálogo vacío antes de comenzar la sincronización. Android 1.1.13, Worker backend, Google Drive y SW público sin cambios funcionales. **Sin QA física posterior al despliegue todavía**. Mantener **React 50/60** (pasos QA abiertos; 72 h simuladas no son reales). No borrar caché para probar.

## Desvinculación definitiva — 04-Nov-2026

Eliminado del código activo el espacio reservado para otra aplicación: panel, hoja CSS, módulo de estado, ruta HTTP, lector de Durable Object y dos pruebas antiguas que lo exigían. Se añadió una prueba de no regresión para impedir su retorno. **Worker 559** publicado al 100 %, respaldo 557. GitHub CI [41916889352](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41916889352): **2/2 SUCCESS**. Google Drive personal, Offline, sesión y Android 1.1.13 sin modificaciones; no se intervino la aplicación ajena.
