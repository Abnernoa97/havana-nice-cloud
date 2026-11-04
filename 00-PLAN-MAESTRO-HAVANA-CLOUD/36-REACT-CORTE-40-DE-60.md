# HAVANA CLOUD · Informe del corte React 40/60

**Fecha:** 4 noviembre 2026  
**Repositorio:** `Abnernoa97/havana-nice-cloud`, rama única `main`  
**Commit de código verificado:** `932675875404ee4297a5059acdc75ecfc8070d41`  
**Pruebas:** [GitHub Actions 41801940786](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41801940786), **2/2 SUCCESS, 91/91 tests, 0 fails**

## Qué cambió realmente
1. **Paso 41:** App único ensambla Galería, Visor, Perfil, Papelera, Duplicados, Offline, Drive, IA y navegación. Features con props/callbacks tipados; sin segunda fuente global de estado.
2. **Paso 43:** `src/app/App.tsx` creado con el árbol JSX real y su lógica preexistente, no shim.
3. **Paso 44:** `src/app/main.tsx` contiene el único `createRoot`, `StrictMode`, alta única del service worker y 38 CSS en orden.
4. **Paso 45:** `index.html` apunta a `/src/app/main.tsx`, se borró `src/main.tsx`, las rutas import/Worker y las pruebas se actualizaron.
5. **Paso 46:** guard/coordinación offline y cuatro archivos de interfaz de raíz se trasladaron y los antiguos se eliminaron sin proxies.

## Arquitectura real
```
src/
  app/
    App.tsx
    main.tsx
  components/
    common/
    navigation/
  features/
    ai/
    drive/
    duplicates/
    gallery/
    media/
    offline/
    profile/
    public/
    trash/
    viewer/
  services/
  styles/
```
Algunos módulos activos independientes siguen en raíz hasta que sus dependencias y pruebas se migren sin riesgo. **No significa limpieza completa del 60/60.**

## Evidencias
- **App 7,114 líneas**, bootstrap 54 líneas; sin antiguo `src/main.tsx`.
- **CSS** `index-C_0pl5JT.css` 138.31 kB (24.95 kB gzip), **JS** `index-BDOBaIGK.js` 451.60 kB (134.70 kB gzip); hashes **idénticos** a la build del corte 35.
- Regresiones visuales sintéticas de CSS computado y reduced motion: aprobadas. No son una prueba en teléfono.
- Comparativa exacta del lote desde `28e3eb1`: `worker/`, `android/`, `src/styles/`, `public/` y `features/offline/engine.ts` sin modificaciones.
- Propiedades Offline conservadas: DATABASE `hn-cloud-private-offline-v1`, CACHE `hn-cloud-private-photos-v1`, `DB_VERSION=1`. No hubo borrado, migración ni sincronización de datos reales.

## Publicación bloqueada por QA física
El corte es **código integrado en `main`, no una actualización publicada en dispositivos**. La última versión confirmada en Cloudflare sigue siendo Worker **497**, Android **1.1.13** permanece igual.

Queda por comprobar en Samsung, PWA iPhone y navegador: inicio de sesión, regreso único y navegación; galería en cuatro tamaños, selección y búsqueda; arrastrar/soltar y agrupación; video/foto, zoom, duración, scroll-snap; Papelera/restaurar/borrado; Duplicados, IA, Drive/OAuth/sincronización; almacenamiento offline en modo avión y retención 24/48/72 horas. Preparar reversión a Worker 497 antes de publicar.

**Próximos pasos técnicos:** extraer efectos/estado con un solo dueño, auditar ciclos y listeners/importaciones, y comparar rendimiento real. Los hitos 25, 30, 35 y 40 que dependen de pruebas físicas permanecen sin marcar.
