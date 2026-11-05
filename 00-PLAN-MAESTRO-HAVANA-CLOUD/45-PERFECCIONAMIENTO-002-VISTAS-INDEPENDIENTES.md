# HAVANA CLOUD — Perfeccionamiento 002 · Vistas independientes por carpeta

**Solicitud recibida:** Inicio/Álbumes, Familia, HAVANA NICE, Proyectos, Variados y cualquier carpeta/subcarpeta nueva podrán elegir independientemente **Lista (0), Grande (1), Mediana (2) o Pequeña (3)**, incluso mediante gesto de dos dedos. Una elección nunca debe cambiar otra ubicación.

## Implementación
- `src/features/gallery/view-preferences.ts`: único formato de datos local, validación estricta de densidades, lectura y escritura tolerante a localStorage no disponible.
- `src/features/gallery/useGalleryViewPreferences.ts`: único dueño React de las preferencias por `root`, `folder:<id>` y `trash`. La clave estable evita pérdidas al renombrar/mover carpetas y cubre automáticamente futuras subcarpetas sin modificar los creadores.
- `src/app/App.tsx`: sustituye el antiguo `viewDensity` global por el valor derivado de `currentFolderKey`. Misma barra, mismo menú, mismo grid, misma virtualización y mismo gesto ya existente. La Papelera conserva su propia vista.
- **Predeterminado para nuevas carpetas:** Mediana. **Persistencia:** solo en este dispositivo y origen PWA; no se sincroniza entre móviles/PC ni se modifica Google Drive/Cloudflare.
- No cambia estilos CSS, fotos, álbumes, carpetas, cachés offline, motor de sincronización, Service Worker, Android ni navegación del historial.

## Validación
- Pruebas unitarias: raíz y carpeta separadas, subcarpeta independiente, carpeta futura en Mediana, navegación/gestos y reinicio completo con preferencias persistentes; defensas ante datos malformados.
- **CI comprobada:** [GitHub Actions 42099998257](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/42099998257), **2/2 SUCCESS**: suite PWA (tipos, pruebas unitarias y browser Chrome compilado) y suite extendida Offline/Cache/Drive/cuotas. La ejecución inmediatamente anterior compiló y pasó las pruebas unitarias, pero tuvo un timeout transitorio del navegador Chrome al abrir la página pública; se añadió un diagnóstico real de excepciones JS a `scripts/chrome-cdp.mjs` sin tocar la aplicación, y la siguiente ejecución completó el browser smoke con éxito.
- **QA físico tras despliegue pendiente:** Inicio = Mediana; cambiar Familia a Grande, volver y confirmar Inicio = Mediana; cambiar Proyectos a Lista; verificar subcarpeta nueva = Mediana hasta elegir otra; cerrar y reabrir y comprobar retención independiente; cambiar Papelera sin modificar las vistas de la Galería.
- **No publicar hasta el corte de diez mejoras verificado.** Este es perfeccionamiento #002; el #001 es la hidratación de Smart Offline Sync.


---

**PUBLICADO EN PRODUCCIÓN · 05/11/2026 21:07 UTC:** Worker **661** al **100 %** en Cloudflare (deployment `6a38f48f-2f6b-4082-ab7d-866555c908f6`, versión `42b612cd-b64f-4334-b2b7-3663df6381c3`). Paquete de seis mejoras 001–006 aprobado expresamente por el propietario para publicación anticipada, junto con las limpiezas CSS 025–030 ya incorporadas en `main`. Fuente compilada `ccc7a99018654144b3dae7c0494f379b9cdb2d97`; el último commit posterior `a5d82b9` solo cambió documentación. GitHub CI `42107286892` 2/2 aprobada; Cloudflare build `2b5dd09c-ee18-4faf-8627-1d7de5aceed9` exitoso. **QA físico posterior al despliegue pendiente**; no confundir con los tests sintéticos. Rollback preparado: Worker **648**, versión `e197ea1f-200d-4961-9b26-65e3a5f6d1ce`. Acta: [Publicación 50](50-PUBLICACION-PERFECCIONAMIENTOS-001-006-WORKER-661.md).
