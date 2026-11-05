# HAVANA CLOUD · PLAN MAESTRO EXCLUSIVO `src/app/App.tsx` — 80 pasos / 8 publicaciones

**Fecha:** 05-Nov-2026. **Repositorio:** `Abnernoa97/havana-nice-cloud`. **Rama de trabajo y único código de aplicación:** `main`.
**Referencia de código:** `6eb537fb48d3138202b8c33a4fd72017557164be`. **Producción actual:** Worker **607** al 100 %, respaldo para rollback Worker **568**; Android instalado **1.1.13** NO se modifica.

> **Alcance estricto:** este plan es una ejecución técnica dependiente del [tablero de auditoría general](40-TABLERO-AUDITORIA-GENERAL.md) y del [contrato de arquitectura React](../src/ARCHITECTURE.md), **no un segundo proyecto ni una nueva app**. El contador `0/80` es exclusivo de esta nueva etapa: no altera el `24/30` general ni el `50/60` de React previo. No contar planificación como depuración realizada.

## 1. Radiografía comprobada del archivo original

| Indicador de `src/app/App.tsx` | Valor al comenzar |
|---|---:|
| Líneas físicas | **6,098**, no 12,098 |
| Caracteres | 239,368 |
| Importaciones `import` | 77 |
| Funciones declaradas dentro de App (2 espacios, funciones nombradas) | 79 |
| Estados directos `useState` | 40 |
| Refs directas `useRef` | 41 |
| Efectos directos `useEffect` | 47 |
| Memos directos `useMemo` | 10 |
| Callbacks directos `useCallback` | 5 |
| Inicio del render JSX principal | Línea 4,380 |
| JSX hasta cierre del archivo | Aproximadamente 1,719 líneas |
| CI de base | [41967267882](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41967267882), dos trabajos SUCCESS |

**Interpretación:** estas cifras reflejan patrones directos de ese archivo, no todos los hooks o funciones anidadas. Una función larga no es automáticamente código muerto; un bloque repetido puede tener efectos diferentes. No borrar nada por semejanza visual o por bajar una cifra de líneas.

**Diagnóstico:** la base actual es funcional y ya separó GalleryGrid, hooks de IA/Visor/Offline/Drive/Papelera y utilidades. Sin embargo, `App.tsx` sigue coordinando demasiadas áreas, contiene unos 79 handlers/funciones nombrados y render de varias pantallas. La meta es que `App.tsx` sea **orquestador legible y pequeño**, no un archivo vacío con miles de líneas copiadas a una nueva supercarpeta. Objetivo orientativo final de **~800–1,500 líneas si la equivalencia lo permite**; NO es compromiso ni requisito para publicar. Importa más eliminar responsabilidades impropias que ocultar líneas.

## 2. Estructura destino (reutilizar primero; no crear carpetas vacías)

```text
src/
  app/
    main.tsx                       # punto único de arranque EXISTENTE
    App.tsx                        # solo orquestación, vistas y wiring mínimos
  components/
    common/                        # UI compartida EXISTENTE
    navigation/
      history.ts                   # propietario de decisiones de Atrás EXISTENTE
  features/
    gallery/                       # catálogo, álbumes, selección, drag, cálculos y vistas
    viewer/                        # foto, vídeo, controles y ciclo de visor
    profile/                       # perfil, cuotas, acceso, logout e instalación
    trash/                         # estado, restauración, confirmación y limpieza
    media/                         # subidas, descargas y transporte por archivo
    ai/                            # análisis, índice y presentación
    duplicates/                    # grupos y análisis solicitado
    offline/                       # UN único motor/recibos/caché preexistente
    drive/                         # UN coordinador y UN cliente Drive existente
  hooks/                            # únicamente hooks realmente transversales
  services/                         # contratos, API y utilidades compartidas
  styles/                           # mantener CSS y orden One UI existentes
```

**Prohibido:** reconstruir la aplicación, una segunda raíz React, segundo `Service Worker`, nuevos motores de sincronización, archivos `App2.tsx`/`legacy.tsx`, carpetas `old/` o reexports temporales. Un handler vive con **un propietario**. Los componentes visuales no hacen llamadas inesperadas a Google Drive ni tocan el caché. Los datos y las operaciones destructivas quedan protegidos. 

## 3. Mecánica fija: ocho cortes de 10 verificaciones

- **Cada paso:** modificación real o comprobación con evidencia reproducible, archivo/commit, prueba de regresión y estado `PENDIENTE / EN CURSO / CERRADO / BLOQUEADO`. Si no hubo cambio útil, no fabricar avance.
- **Cada décimo paso (10,20,…,80):** compilación TypeScript PWA/Worker, suite completa, auditoría de importaciones/ciclos/propietarios y navegador Chrome sintético. Comprobar que no haya cambios accidentales en Android 1.1.13, Worker/Durable Objects, `public/sw.js`, CSS o claves Offline. Registrar versión candidata, respaldo y diff; promover **una versión completa al 100 %** (sin porcentajes mezclados de assets React) y verificar Cloudflare. Si la compuerta falla, corregir y repetir; no mentir diciendo PUBLICADO. Los pasos se siguen acumulando solo después del corte seguro.
- **Confirmación de uso real:** prueba corta de Galería, foto, vídeo, Atrás, Perfil, Papelera y Offline cuando el usuario pueda; no equivale a certificar retención 72h. No forzar espera de 72 horas como condición automática de cada lote que no toca formato de caché, sin silenciar los riesgos pendientes.
- **Rollback:** conservar siempre versión previa verificada y la posibilidad de volver. No limpiar caches de teléfonos, no reinstalar nativo, no alterar fotos originales, tokens, permisos ni HAVANA NICE V2.
- **Salida de etapa:** inventario de propietarios y diff final, módulos nuevos con importaciones sanas, **ninguna lógica repetida o muerta que esté demostrada por auditoría**, código más legible y suite verde. Prohibido afirmar ausencia absoluta de bugs o de código muerto por el solo tamaño.

## 4. Checklist único de esta etapa

### Paquete A · 01–10 — A · Mapa exacto y primeras extracciones seguras

**Zona de intervención:** App entero, especialmente contratos, utilidades y derivaciones locales. **Estado:** 0/10; NO PUBLICADO (nuevo plan).

- [ ] **01.** Fijar el punto de partida publicado: Worker 607, SHA fuente, pruebas, rollback 568 y Android 1.1.13; prohibir trabajar sobre otra app.
- [ ] **02.** Inventariar las 77 importaciones: dueño, módulo, uso real, circularidad y dependencias de alto riesgo; retirar solo las innecesarias demostrables.
- [ ] **03.** Registrar las 79 funciones declaradas en App con rango, responsable, efectos secundarios, retornos, clientes y llamadas.
- [ ] **04.** Mapear 40 estados directos, 41 refs directas, efectos y relaciones entre ellos; determinar cuáles son realmente de App y cuáles pertenecen a un feature.
- [ ] **05.** Mapear los 47 useEffect directos: disparadores, temporizadores, listeners, cancelaciones, limpieza y dependencia de la sesión.
- [ ] **06.** Auditar el bloque de render (aprox. líneas 4380–6098) por secciones, props, callbacks y JSX que pertenece a componentes existentes.
- [ ] **07.** Extraer la primera utilidad determinista segura a su feature existente, o demostrar en CI que no hay candidata sin duplicar lógica.
- [ ] **08.** Unificar una repetición verificable de presentador o regla de selección sin cambiar orden de estados ni eventos.
- [ ] **09.** Extraer una segunda responsabilidad pura independiente y añadir pruebas de equivalencia antes/después; evitar nuevos hooks cuando no sean necesarios.
- [ ] **10.** CI completa, auditor de importaciones, prueba de pantallas y datos sintéticos, revisión del diff; PUBLICAR CORTE 10/80 al 100 % solo si pasa la compuerta; registrar versión y rollback.

**Compuerta 10:** evidencia en CI + versión Worker desplegada + rollback o BLOQUEADO con causa. No se da por cerrada antes de tener prueba.

### Paquete B · 11–20 — B · Sesiones, autenticación y datos privados

**Zona de intervención:** App aprox. líneas 85–240, 965–1168, 2102–2139, 4292–4379. **Estado:** 0/10; NO PUBLICADO (nuevo plan).

- [ ] **11.** Revisar y centralizar tipos de autenticación, estado de Google y señales de sesión en archivos ya existentes o contratos de services.
- [ ] **12.** Separar del componente el cálculo puro de permisos de lectura local y autorización del catálogo, sin anticipar acceso sin sesión.
- [ ] **13.** Consolidar la política de verificación de sesión y su backoff conservando la cadencia, la revocación y el mismo número de peticiones.
- [ ] **14.** Aislar las transiciones de sesión/Offline en un único propietario; no limpiar IndexedDB ni Cache Storage al mover estados.
- [ ] **15.** Auditar el resultado /api/bootstrap 200/304, catálogos parciales y recuperación únicamente autorizada; pruebas 200/304/401/offline.
- [ ] **16.** Extraer, si es seguro, la coordinación de lectura de catálogo verificado sin crear otro cliente de datos ni una segunda caché.
- [ ] **17.** Aislar la obtención/actualización de cuotas sin duplicar consultas ni modificar Durable Objects.
- [ ] **18.** Limpiar la presentación y manejo de errores de login sin crear contraseñas, usuarios ni pantallas nuevas.
- [ ] **19.** Separar la coordinación de cierre de sesión y limpieza de UI, manteniendo intacta la semántica de fotos y caché local autorizada.
- [ ] **20.** CI+smoke de login/logout/caducidad/reconexión/Offline; PUBLICAR CORTE 20/80 si pasa; registrar respaldo.

**Compuerta 20:** evidencia en CI + versión Worker desplegada + rollback o BLOQUEADO con causa. No se da por cerrada antes de tener prueba.

### Paquete C · 21–30 — C · Catálogo, álbumes y cálculos de galería

**Zona de intervención:** App aprox. 1904–2099; catálogo/carpetas/miniaturas. **Estado:** 0/10; NO PUBLICADO (nuevo plan).

- [ ] **21.** Definir el flujo único del catálogo desde loadPrivateData hasta GalleryGrid y sus dependencias de cuenta/carpeta.
- [ ] **22.** Separar selectores puros de carpeta actual, carpetas hijas y medios visibles reutilizando features/gallery/catalog.ts.
- [ ] **23.** Extraer el cálculo de portadas de álbum al feature de Galería, conservando máximo de miniaturas y herencia de subcarpetas.
- [ ] **24.** Extraer cálculo de ruta, descendientes, cantidades y estadísticas de carpetas, con pruebas de árbol profundo y ciclos inválidos.
- [ ] **25.** Consolidar ordenación y actualización inmutable de carpetas sin modificar la prioridad que ya utiliza la UI.
- [ ] **26.** Centralizar filtrado y búsqueda visual en selector puro sin descargar miniaturas nuevas al buscar.
- [ ] **27.** Revisar la virtualización: un único hook para ventanas, medición, scroll y limpieza; conservar la pausa durante arrastre.
- [ ] **28.** Eliminar cálculos y remapeos innecesarios únicamente si un perfil demuestra costo o redundancia real.
- [ ] **29.** Probar bibliotecas sintéticas pequeñas/grandes, álbumes anidados, cuatro densidades y cero desbordamiento horizontal.
- [ ] **30.** CI+comparación One UI y rendimiento sintético; PUBLICAR CORTE 30/80 tras pruebas y registrar rollback.

**Compuerta 30:** evidencia en CI + versión Worker desplegada + rollback o BLOQUEADO con causa. No se da por cerrada antes de tener prueba.

### Paquete D · 31–40 — D · Navegación, gestos y carpetas

**Zona de intervención:** App aprox. 1235–1655, 2449–3405, 3851–3956. **Estado:** 0/10; NO PUBLICADO (nuevo plan).

- [ ] **31.** Inventariar todos los marcadores history.state y asignar un solo generador de transición en components/navigation/history.ts.
- [ ] **32.** Consolidar cierre de capas y botón Atrás sin agregar otro popstate ni romper Android WebView.
- [ ] **33.** Separar el gesto pinch-to-zoom/densidad de Galería en hook propio solo si puede mantener mismo control y orden de efectos.
- [ ] **34.** Centralizar eventos de selección y pulsación larga en medios; preservar puntero, umbrales, temporizadores y cleanup.
- [ ] **35.** Delegar renderizado/estado transitorio de drag de medios al propietario de Galería, sin tocar el flujo de mutaciones.
- [ ] **36.** Delegar drag de carpetas, destino y ordenación a un propietario de Galería sin duplicar listeners ni subir archivos extra.
- [ ] **37.** Separar acciones de agrupar/renombrar/mover carpetas conservando rollback optimista y confirmaciones existentes.
- [ ] **38.** Revisar simultaneidad de gesto móvil, visor, popstate, overlay y arrastre para evitar dobles acciones y fugas.
- [ ] **39.** Ejecutar prueba de navegación y gestos en Chromium móvil/escritorio y checklist visible Android/iPhone.
- [ ] **40.** CI+smoke de Atrás, pulsación larga, selección, carpeta y drag; PUBLICAR CORTE 40/80 si pasa.

**Compuerta 40:** evidencia en CI + versión Worker desplegada + rollback o BLOQUEADO con causa. No se da por cerrada antes de tener prueba.

### Paquete E · 41–50 — E · Subidas, descargas y mutaciones

**Zona de intervención:** App aprox. 2140–2448, 3446–3542 y 3751–3850. **Estado:** 0/10; NO PUBLICADO (nuevo plan).

- [ ] **41.** Mapear uploadFiles: validaciones, límites, progreso, cancelación, tiempos, reintentos y dependencias de cuentas.
- [ ] **42.** Separar las validaciones puras de subida y nombres a un módulo de features/media, reutilizando media-utilities cuando corresponda.
- [ ] **43.** Extraer el cálculo de progreso agregado sin nuevos timers ni pérdida de actualizaciones visibles.
- [ ] **44.** Separar coordinador de carga por archivo del componente, conservando los mismos endpoints, lotes, reintentos y subida nativa.
- [ ] **45.** Consolidar gestión de errores y abortos sin cambios en semántica de un archivo parcialmente subido.
- [ ] **46.** Extraer utilidades de descargas y selección sin hacer llamadas a Drive innecesarias ni modificar permisos.
- [ ] **47.** Separar el flujo mover medios y validación de carpetas de la vista, conservando bloqueo Offline y rollback.
- [ ] **48.** Unificar transporte de mutaciones realmente idénticas por mutation-client; conservar políticas de borrado/restauración separadas.
- [ ] **49.** Probar tamaños extremos, mezcla foto/video, fallo de red, reintento, sesión vencida y duplicación de clics con datos ficticios.
- [ ] **50.** CI+smoke de subir/descargar/mover/abortos; PUBLICAR CORTE 50/80 tras garantías de Drive/Offline.

**Compuerta 50:** evidencia en CI + versión Worker desplegada + rollback o BLOQUEADO con causa. No se da por cerrada antes de tener prueba.

### Paquete F · 51–60 — F · Papelera, duplicados e inteligencia visual

**Zona de intervención:** App aprox. 450–964, 1505–1604, 3503–3750 y JSX asociado. **Estado:** 0/10; NO PUBLICADO (nuevo plan).

- [ ] **51.** Inventariar mutaciones de Papelera y protección contra borrado irreversible; definir la frontera de cada comando.
- [ ] **52.** Extraer el coordinador de envío a Papelera sin introducir una segunda cola ni cambiar el bloqueo de operaciones simultáneas.
- [ ] **53.** Extraer restauración y rollback de Papelera manteniendo estrictamente diferencia entre restaurar y borrar para siempre.
- [ ] **54.** Extraer eliminación definitiva con confirmación obligatoria, selección exacta y pruebas que impidan borrar originales por error.
- [ ] **55.** Unificar selección/gestos de Papelera sin mezclar su estado con selección normal de Galería.
- [ ] **56.** Revisar el propietario del análisis de duplicados para no ejecutar checksum automático en navegación o al iniciar.
- [ ] **57.** Separar coordinación de IA visible y análisis manual, preservando trabajadores, huellas y cache sin recálculo incidental.
- [ ] **58.** Deduplicar handlers de acciones IA semejantes solo donde los efectos sean exactamente equivalentes.
- [ ] **59.** Probar fallos parciales, rollback, duplicados protegidos, análisis voluntario y Papelera vacía en entorno sintético.
- [ ] **60.** CI+smoke de Papelera/IA/Duplicados; PUBLICAR CORTE 60/80 únicamente tras verificación de operaciones destructivas.

**Compuerta 60:** evidencia en CI + versión Worker desplegada + rollback o BLOQUEADO con causa. No se da por cerrada antes de tener prueba.

### Paquete G · 61–70 — G · Offline, Drive y señales Android

**Zona de intervención:** App aprox. 1654–1903, 3957–4291 y sus pantallas. **Estado:** 0/10; NO PUBLICADO (nuevo plan).

- [ ] **61.** Verificar que runPhotoSync siga siendo un único coordinador y features/offline/engine.ts el único escritor/pruner.
- [ ] **62.** Extraer únicamente el estado/presentación residual de Offline en App sin alterar los recibos, revisiones ni claves locales.
- [ ] **63.** Unificar actualización de estado Offline/errores de lectura con un solo propietario y limpieza de AbortController.
- [ ] **64.** Verificar que runDriveSync siga siendo un único coordinador y fetchSyncPage el único transporte; eliminar llamadas redundantes demostradas.
- [ ] **65.** Separar la presentación/control de cuentas Drive, OAuth y sincronización automática sin modificar los tokens ni backend.
- [ ] **66.** Revisar listeners de visibility/online/offline y su limpieza; mantener protección contra auto-sync durante IA/subidas.
- [ ] **67.** Encapsular estado de subida nativa Android de forma que PWA y WebView usen exactamente las mismas señales originales.
- [ ] **68.** Revisar diagnósticos de vídeo nativo y fallback web sin alterar código Android ni abrir reproducción duplicada.
- [ ] **69.** Probar recuperación de red, catálogo desactualizado, pausa/reanudación, Wi-Fi, almacenamiento y sesión en QA sintética.
- [ ] **70.** CI+smoke de sincronización Offline/Drive/Android-WebView; PUBLICAR CORTE 70/80 si pasa, sin borrar copias locales.

**Compuerta 70:** evidencia en CI + versión Worker desplegada + rollback o BLOQUEADO con causa. No se da por cerrada antes de tener prueba.

### Paquete H · 71–80 — H · Composición final, legibilidad y cierre de App

**Zona de intervención:** JSX aprox. 4380–6098, App como coordinador, auditorías de regresión. **Estado:** 0/10; NO PUBLICADO (nuevo plan).

- [ ] **71.** Separar el render de la pantalla principal de Galería en contenedor legible reutilizando GalleryGrid y componentes existentes.
- [ ] **72.** Separar el render de Visor/detalles en componente conectado por props explícitas sin duplicar los estados de visor.
- [ ] **73.** Separar el render de Perfil y Drive/Offline a sus componentes ya existentes, con navegación y autorización intactas.
- [ ] **74.** Separar render de Papelera y confirmaciones sin mover lógica destructiva al JSX ni perder accesibilidad.
- [ ] **75.** Separar render de IA, búsquedas y duplicados en paneles con contratos mínimos de props.
- [ ] **76.** Reducir App a composición superior, hooks/coordinadores únicos y handlers indispensables; medir líneas y complejidad sin imponer cuota artificial.
- [ ] **77.** Auditar de nuevo todos los archivos alcanzables, imports cruzados, exportaciones, dependencias, listeners, estados y lógica repetida; resolver solo hallazgos demostrados.
- [ ] **78.** Ejecutar suites de regresión, Chromium 390/1280, accesibilidad básica, memoria/tiempos sintéticos y comparación con Worker 607.
- [ ] **79.** Verificar en dispositivos reales lo que sea accesible: navegación, vídeo, Offline, carga, papelera y estabilidad sin borrar datos; registrar explícitamente cualquier punto no probado.
- [ ] **80.** CI final, inventario actualizado, respaldo disponible y PUBLICAR CORTE 80/80 si todo lo exigible pasa; mantener aceptación física separada en tablero general.

**Compuerta 80:** evidencia en CI + versión Worker desplegada + rollback o BLOQUEADO con causa. No se da por cerrada antes de tener prueba.

## 5. Registro de cortes de publicación

| Paquete | Pasos | Estado inicial | Versión y rollback al cerrar |
|---|---:|---|---|
| A | 1–10 | **0/10 · PENDIENTE** | — |
| B | 11–20 | **0/10 · PENDIENTE** | — |
| C | 21–30 | **0/10 · PENDIENTE** | — |
| D | 31–40 | **0/10 · PENDIENTE** | — |
| E | 41–50 | **0/10 · PENDIENTE** | — |
| F | 51–60 | **0/10 · PENDIENTE** | — |
| G | 61–70 | **0/10 · PENDIENTE** | — |
| H | 71–80 | **0/10 · PENDIENTE** | — |

**Base ya publicada (no cuenta como corte del nuevo plan):** Worker **607** `75e87fcb-e0d5-43e9-a327-4ea988e1735d`, deployment `486f1c07-1b86-46a9-8671-ac279d8249f1`, rollback **568**. Este archivo se actualiza **en el mismo commit de cada cierre** con evidencia, no mediante documentos nuevos por tanda.

## 6. Primer trabajo autorizado

Comenzar el paquete A desde el código real. No cambiar `App.tsx` antes de establecer dependencias de los primeros candidatos. El primer avance verificable consiste en inventariar imports, estados, efectos, funciones y JSX; luego extraer **solo** responsabilidades cuya equivalencia esté probada, publicar al completar 10/80 y repetir en los siguientes siete cortes.
