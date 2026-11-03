# HAVANA CLOUD · Fase activa 1 — CSS y diseño (cierre al 100 %)

**Corte inicial:** 2026-11-03. **Autoridad:** Plan Maestro `00-LEER-PRIMERO.md` y orden explícito del propietario.

## Objetivo

Dejar los estilos de HAVANA CLOUD **comprensibles, no duplicados sin justificación y fáciles de mantener**, con responsabilidades claras (galería, perfil, papelera, visor, menús, páginas públicas). **No cambiar la experiencia real** como efecto colateral de mover archivos. Las reglas CSS pueden superponerse intencionalmente: eliminar duplicados solo si la cascada computada es equivalente.

## Distribución de módulos CSS actual

**Entrada:** `src/main.tsx` carga los estilos **en orden fijo**, mediante imports explícitos. No reorganizar imports sin prueba de cascada.

**Fundación y UI heredada recién separadas:**
1. `src/style.css` — base global, login, formularios, modales genéricos (238 líneas de contenido).
2. `src/styles/public-pages.css` — páginas legales y pública.
3. `src/styles/library-browser.css` — navegación de carpetas, previsualizaciones, menús flotantes, aviso de subida.
4. `src/styles/unified-library.css` — cuadrícula/lista de fotos y carpetas, responsive y barra inferior.
5. `src/styles/editorial-palette.css` — variables y ajustes de paleta, **su ubicación conserva la cascada antigua**.
6. `src/styles/profile-screen.css` — pantalla general de perfil.
7. `src/styles/media-details.css` — detalles de archivos y visor multimedia.

**Módulos previamente separados que permanecen:** `gallery-core.css`, `galaxy-profile.css`, `trash.css`, `gallery-interactions.css`, `duplicates.css`, `ai-center.css`, `drive-setup.css`, `offline-profile.css`, `one-ui-gallery.css` y `ai-review.css`. Otros CSS de componentes especializados (`cloudflare-usage.css`, `semantic-search.css`, `havana-nice-app-profile.css`) permanecen independientes.

**Prueba estructural:** [commit `dcfc248`](https://github.com/Abnernoa97/havana-nice-cloud/commit/dcfc248899ad8dd6c67056e0050d2a92500caa18), con concatenación **exactamente igual a `src/style.css` antes de separarlo**. `tests/css-source-order.test.mjs` verifica orden de imports y digest del CSS histórico, considerando eliminaciones de reglas huérfanas anteriores.

## Trabajo pendiente de esta fase

**VALIDACIÓN ACTUAL DE REORGANIZACIÓN CSS · 2026-11-03:** [GitHub Actions 41613594629](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41613594629) terminó con **2/2 jobs success**. Cloudflare Build `25aff2f5-3387-4581-a218-9d44e8870ac2` terminó **success** el 2026-11-03T09:46:22.195Z, ejecutando `npx wrangler versions upload` del commit `dcfc248`. Se generó la versión **430** (`dc85be31-6b42-41d2-a639-8b0e2dff8821`) **sin publicar**, y la versión **427** (`de1250b7-22c4-45c3-97b7-6ae9f971ac45`) conserva el **100 % del tráfico**. La posterior actualización del plan fue solo documental y no lanzó otra compilación. **No equivale a QA visual ni autoriza promover la 430.**

- [ ] Auditar selectores **por consumidores reales** (TSX/HTML/PWA, Android bridges y clases dinámicas); clasificar usados, obsoletos e inciertos. No eliminar por nombre.
- [ ] Detectar reglas semánticamente duplicadas y determinar qué sobrescrituras CSS son necesarias según `@media`, especificidad, `!important` y orden de import.
- [ ] Confirmar organización definitiva de galería, perfil y papelera: archivos de una sola responsabilidad sin sobrefragmentar y sin alterar la cascada.
- [ ] Evaluar estilos y overlays de menús, visor, detalles, búsqueda, filtros, subida y páginas públicas.
- [ ] CI: TypeScript, build Vite y tests de regresión, incluida comprobación byte a byte del código movido.
- [ ] Verificar responsable de cada stylesheet y que todo import se usa (no CSS huérfano).
- [ ] Probar responsive y accesibilidad: anchos móvil/tableta/escritorio, safe-area, zoom, foco, gestos, movimiento reducido.
- [ ] Comparar capturas **reales** de Samsung, PWA iPhone y escritorio con la referencia visual anterior para galería (Lista/Grande/Mediana/Pequeña), perfil, papelera, visor, modales y offline visual, **sin modificar la lógica offline**.
- [ ] Documentar cualquier diferencia y corregir antes de aceptar; comprobar carga CSS/JS sin regresión perceptible. Medir lo que sea medible, sin inventar porcentajes de velocidad.
- [ ] Registrar evidencia final y aceptación explícita del conjunto visual. **No publicar/promover Worker nuevo automáticamente**.

## Puerta para iniciar fase 2: offline y caché

La fase CSS llega a **100 % solo con todas las casillas anteriores verificadas** y sin regresión visual o funcional pendiente. Mover archivos sin modificar estilos satisface una parte, no la aceptación física. Una vez cerrada esta fase, se inicia la auditoría offline/caché sin purgar datos guardados del usuario.

**Posteriormente** se trabajará React/PWA y **al final** backend. Los hallazgos urgentes de seguridad/producción pueden requerir revisión transversal sin cambiar este orden de prioridades.
