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
