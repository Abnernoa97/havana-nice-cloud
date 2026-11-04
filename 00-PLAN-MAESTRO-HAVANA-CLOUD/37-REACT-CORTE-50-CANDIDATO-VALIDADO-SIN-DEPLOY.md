# HAVANA CLOUD · React 50/60 — candidato verificado sin despliegue

**Fecha:** 4 noviembre 2026  
**Repositorio / rama:** `Abnernoa97/havana-nice-cloud` / `main`  
**Estado histórico del candidato anterior al despliegue:** 50/60 tareas técnicas verificadas. **El estado actual PUBLICADO está registrado al final de este documento y en el [informe de QA del Worker 543](38-REACT-QA-WORKER-543-Y-MATRIZ-DISPOSITIVOS.md).**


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


## Evidencia y próximas pruebas
- [CI compilada con artefacto 41892382004](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41892382004).
- [Plan Maestro React 60](27-PLAN-MAESTRO-REACT-ARQUITECTURA-60.md).
- La prueba en teléfono para este candidato no se ha realizado. Antes de promoción, verificar funcionalidades sensibles y registrar resultados concretos, no marcar QA como realizada sin observarla.


## Publicación controlada posterior a la validación técnica — 04-Nov-2026

**ESTADO VIGENTE: PUBLICADO.** El encabezado de este informe describe el candidato *antes de publicar*; este registro posterior prevalece sobre todas las menciones históricas de «sin despliegue» de este archivo.

- **Autorización:** el propietario respondió «Adelante» a la propuesta explícita de publicar el corte React 50.
- **Worker desplegado:** **543**, versión `b0e229a5-79e4-4526-879f-4a1843f191a8`.
- **Deployment:** `d59ef243-9aa6-4d6f-8523-f22df930beb3`, creado 2026-11-04T19:29:11.482Z.
- **Cloudflare consultado tras la publicación:** 543 entrega **100 %** del tráfico; el deployment anterior Worker 523 permanece disponible.
- **Build originaria en Cloudflare:** `e2090e81-cd1c-46ed-818f-c914f40d2545`, éxito, desde commit de código `909b57e3cfdf0b0893433b3f5696c4e1fca92dd7`. Los commits posteriores hasta `c75d22b8` solo modificaron CI/documentación, sin alterar el bundle funcional.
- **CI final:** [41892809610](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41892809610) **2/2 SUCCESS**, 98/98 casos principales + 120/120 históricos; compilación de PWA/Worker y artefacto `havana-cloud-react-50-candidate`, ID `13355255949`.
- **Comprobación de recursos:** siete bindings y configuración de compatibilidad, exports, headers, routing y Service Worker idénticos al Worker 523. No hubo migraciones ni cambio de Android o de archivos de usuario.
- **Rollback prioritario:** Worker 523, versión `95f68d40-4c4a-44b7-8352-0b34d57aafb6`, deployment histórico `43f0f337-713e-4b1b-82f2-c7ff2533774c`. Alternativa histórica: Worker 497, versión `26cf7042-41b7-4455-bcd8-58a25e8bc852`.
- **QA:** el estado en Cloudflare y la CI están confirmados; **no existe confirmación de prueba de uso real en Samsung, iPhone o escritorio para la versión 543**. Seguimiento 24/48/72 h de caché offline pendiente; no declarar 60/60 ni rendimiento físico aprobado.
