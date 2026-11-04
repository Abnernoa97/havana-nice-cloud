# HAVANA CLOUD — React 50 · QA de publicación Worker 543 y matriz de dispositivos

**Fecha:** 4 noviembre 2026 · Repositorio `Abnernoa97/havana-nice-cloud` · Línea de trabajo `main`.

## Estado real de publicación

- **Versión ACTIVA confirmada por API Cloudflare:** Worker **543**, versión `b0e229a5-79e4-4526-879f-4a1843f191a8`, deployment `d59ef243-9aa6-4d6f-8523-f22df930beb3`, **100 %** tráfico.
- **Rollback disponible (NO ejecutado):** Worker **523**, versión `95f68d40-4c4a-44b7-8352-0b34d57aafb6`; antecedente de emergencia 497 `26cf7042-41b7-4455-bcd8-58a25e8bc852`.
- **Confirmación del propietario:** «Todo bien, seguimos» tras revisión de la aplicación publicada. **Resultado general satisfactorio**. No confirmó plataforma exacta, pruebas específicas, calidad de video ni estado de caché a largo plazo; no inventar resultados individuales.
- **Android nativo instalado:** 1.1.13; sin paquete nativo nuevo. App PWA y nativa comparten frontend donde corresponde.
- **Resultado de QA AUTOMÁTICA posterior al despliegue:** CI [41899033059](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41899033059), commit de prueba [4d96ee4](https://github.com/Abnernoa97/havana-nice-cloud/commit/4d96ee44f304e2d9e9ffe0ca747ca8a4d4ae4740), **2/2 SUCCESS**; **98/98** regresiones React/PWA + **120/120** regresiones offline, Drive y backend históricos.
- **Nueva comprobación real de render en Chrome headless, localhost, build sin credenciales:** `scripts/react-pwa-browser-smoke.mjs` — **5/5**: About y Términos con ventana estrecha, Privacidad y acceso con ventana de escritorio, y acceso con ventana estrecha. El servidor de QA responde a `/api/auth/status` con el mismo HTTP 200 + `authenticated:false` que el Worker real; el resto de APIs permanecen denegadas. **No visita producción, no accede a cuentas privadas ni toca archivos**.
- **Regresiones de separación:** cero cambios en 22 Android, 8 archivos públicos, 4 helpers Worker y 3 configuraciones. El único cambio al Worker principal es la ruta de import del contrato canónico; las 7 vinculaciones y opciones runtime coinciden con el Worker 523.

## Matriz de aceptación — 10 pasos que permanecen abiertos

| Paso React | Lugar de prueba / objetivo real | Estado |
| --- | --- | --- |
| 25 | Selección múltiple, búsqueda, vistas de Galería y navegación en Samsung + iPhone | **PENDIENTE de verificación detallada** |
| 30 | Fotos/videos reales, zoom, controles, swipe, Atrás, reconexión | **PENDIENTE de verificación detallada** |
| 35 | Samsung One UI: capas, colores, fondos, menús, pantallas y retorno | **PENDIENTE de visual QA física** |
| 40 | Auth, Perfil, Drive, Papelera, IA, Offline y navegación circular | **PENDIENTE de operación autenticada real** |
| 51 | Samsung: álbumes/lista, cuatro vistas, visor, menús, foto/video/zoom | **PENDIENTE de ejecución completa** |
| 52 | iPhone PWA: instalación, safe-area, viewport, gestos, Atrás, video | **PENDIENTE de ejecución completa** |
| 53 | Escritorio: foco/teclado, búsqueda, ventanas y páginas públicas | **PARCIAL sintético** (Chrome 5/5); **QA real pendiente** |
| 54 | Modo avión, fotos cacheadas, retención 24/48/72 h sin borrar datos | **PENDIENTE (requiere tiempo real)** |
| 55 | Drive, subidas, borrado, restauración, duplicados, reconexión | **PENDIENTE de revisión real** |
| 60 | Certificación integral 60/60 y registro de rollback | **NO CERRADO** |

## Secuencia de QA física, sin romper ni reinstalar nada

**Samsung / Android 1.1.13**: abrir app, verificar sesión/álbumes; cambiar Lista/Grande/Mediana/Pequeña; buscar y seleccionar; abrir foto, zoom y Atrás; reproducir video; entrar a Perfil, Papelera y Duplicados; probar fotos guardadas en modo avión **sin borrar cachés**.

**iPhone PWA**: abrir desde icono instalado, comprobar viewport/safe-area, menú, navegación de regreso, gestos, fotos/videos y cierre/reapertura conservando sesión.

**PC**: abrir web, comprobar búsqueda, foco/teclado y navegación; probar /about, /privacy, /terms; verificar acciones y regreso, sin confundir render Chrome simulado con uso real.

**Operaciones sensibles**: después de validar vistas, realizar una prueba deliberada de restauración/subida con material no crítico; evitar borrado permanente de archivos valiosos como prueba. Confirmar sincronización Drive solamente bajo autenticación real.

**Offline prolongado**: conservar fotografías previamente sincronizadas, sin vaciar datos ni reinstalar; revisar acceso tras 24 h, 48 h y 72 h para detectar reaparición del defecto de retención. No sustituir prueba de calendario real por CI instantánea.

## Reglas de avance

- No convertir «Todo bien» en 10 pruebas individuales aprobadas ni en 60/60.
- Mantener Worker 543 mientras no se reporten problemas; no sobrescribir datos ni reactivar motores anteriores.
- Los próximos cambios de código se preparan sobre `main` con QA y release gate antes de desplegar; no publicar cada retoque.
- Si aparece una regresión importante, comparar con 523 y considerar rollback controlado preservando Drive y caché. Ningún rollback se ha ejecutado.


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

## Confirmación inicial del propietario sobre Worker 557 — 04-Nov-2026, 20:50 UTC

El propietario revisó la versión publicada después de la promoción de Worker 557 y confirmó literalmente: **«Todo bien, ya revisé y todo bien»**. Se registra como **QA visual/funcional inicial satisfactoria de la versión en vivo**, no como comprobación de todos los casos de la matriz. No especificó dispositivos o casos individuales en esta confirmación, por lo que **no** se marcan los pasos 25/30/35/40/51/52/53/54/55/60 como 100 %. La permanencia del almacenamiento Offline durante **24, 48 y 72 horas reales** queda pendiente y no debe inferirse de pruebas simuladas. No borrar caché, no alterar Android y no desplegar otra versión por esta confirmación.
