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

## Publicación controlada — 04 NOV 2026, 09:01 UTC
**Publicado:** Worker **523**, versión ID `95f68d40-4c4a-44b7-8352-0b34d57aafb6`, deployment ID `43f0f337-713e-4b1b-82f2-c7ff2533774c`, 100 % del tráfico confirmado por Cloudflare tras la autorización expresa del propietario. **Rollback conservado:** Worker **497**, versión ID `26cf7042-41b7-4455-bcd8-58a25e8bc852`, que sigue disponible para redeploy si falla QA. Se verificaron script etag, siete bindings, Durable Object `GoogleAccountStore` y configuración de assets idénticos entre la versión activa anterior 497 y la nueva 523. La compilación final validada conserva el mismo JS/CSS que el candidato. Android **1.1.13** no cambió. No se ha realizado rollback ni QA física aún.

Queda por comprobar en Samsung, PWA iPhone y navegador: inicio de sesión, regreso único y navegación; galería en cuatro tamaños, selección y búsqueda; arrastrar/soltar y agrupación; video/foto, zoom, duración, scroll-snap; Papelera/restaurar/borrado; Duplicados, IA, Drive/OAuth/sincronización; almacenamiento offline en modo avión y retención 24/48/72 horas. La reversión a Worker 497 está identificada y disponible en Cloudflare; confirmar las pruebas físicas antes de dar por aprobada la versión.

**Próximos pasos técnicos:** extraer efectos/estado con un solo dueño, auditar ciclos y listeners/importaciones, y comparar rendimiento real. Los hitos 25, 30, 35 y 40 que dependen de pruebas físicas permanecen sin marcar.

## Registro de QA inicial tras publicar Worker 523

- **04 de noviembre de 2026:** el propietario informó **«Todo bien»** tras recibir la instrucción de abrir la app publicada y revisar su funcionamiento. **Resultado reportado: satisfactorio, sin incidencias comunicadas.**
- **Alcance preciso:** no se identificó el dispositivo concreto ni se aportaron resultados individualizados de cada función. No atribuir esta confirmación simultáneamente a Samsung, iPhone y navegador.
- **Estado:** mantener **Worker 523 activo** y la versión **497 identificada como rollback**. Sin cambios de backend, Android ni datos offline.
- **QA todavía abierta:** pruebas específicas por dispositivo, verificaciones en modo avión, persistencia de caché durante 24/48/72 horas, navegación y módulos sensibles; no marcar los pasos de QA física 25/30/35/40 como 100 % completados por un único «Todo bien».
