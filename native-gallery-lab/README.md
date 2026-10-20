# HAVANA CLOUD — NATIVE GALLERY 01 (LAB AISLADO)

## Estado
Prototipo real en Kotlin + Jetpack Compose, con datos y portadas **sintéticos**.
No integra la biblioteca real ni sustituye HAVANA CLOUD Android 1.1.13.
El APK es una aplicación **distinta** (applicationId `com.havananice.cloud.nativegallerylab`).

## Diseño extraído (main cb3b651b644125f92738a805983b382f6877795d)
Referencia de verdad: `src/style.css`, además de las capturas aprobadas por el usuario.
La última cascada CSS importa más que reglas anteriores.
- Raíz: `.galleryAlbumsRoot` fondo #f7f8fa, título 34px azul #145f9b, padding horizontal 18px, grid 3 columnas, gap horizontal 12px, vertical 22px, portadas de 22px radio y títulos de 14px.
- Interior: `.galleryInsideAlbum` con título 27px, encabezado de 52px, grid con subálbumes de tres columnas con gap 8px, radio 16px, tipografía 12.5px.
- Mosaicos `.albumCover-1/-2/-3/-4`: recorte cuadrado 1:1 y separadores finos.
- Barra `.bottomDock`: 72px, #f1eadf, columnas 1fr / 78px / 1fr, + negro de 54px, caracteres ○ / ✦ y etiquetas PERFIL / IA.
- Estas conversiones son aproximaciones **px → dp** iniciales; requieren cotejo en Samsung y Vivo en pantallas equivalentes. No se declara pixel-perfect sin esa medición.

## Protecciones
- Repositorio: solo archivos nuevos bajo `native-gallery-lab/` y su CI de prueba.
- No se cambia `android/app/`, `src/`, `worker/`, despliegue, OAuth, Drive, Cloudflare ni la versión instalada.
- Este manifest no pide INTERNET ni acceso a fotos/archivos; sin WebView, cookies, subida o caché compartida.
- No incluye operaciones de crear, mover, borrar, subir o descargar.
- Las pantallas Perfil, IA y + exhiben una explicación del laboratorio, sin invocar sistemas reales.
- La búsqueda filtra los datos de prueba; el menú permite elegir columnas locales.

## Construcción de prueba
Desde `native-gallery-lab/` con JDK 17, Android SDK 36 y Gradle 8.11.1:

```bash
gradle :app:assembleDebug
```

APK generado: `app/build/outputs/apk/debug/app-debug.apk`.
Se puede instalar junto a la versión oficial; **no** desinstalar HAVANA CLOUD 1.1.13.
El CI `.github/workflows/native-gallery-lab-ci.yml` compila el módulo aislado
para PR relacionados, guarda APK como artifact y **no** publica releases ni despliega Workers.

## Pruebas de aceptación pendientes
1. Cotejar capturas nativas y las dos referencias oficiales en la misma resolución/densidad y con los mismos datos de comparación.
2. Entrar y salir de FAMILIA → ZIRANDARO, recorrer los mosaicos y usar regresar Android.
3. Verificar a 60/90/120 Hz desplazamientos sin jank en Samsung y Vivo; comenzar con `adb shell dumpsys gfxinfo com.havananice.cloud.nativegallerylab reset` y capturar `framestats`.
4. Probar una fuente de miniaturas privadas sin cargar medios en el hilo principal, en una siguiente etapa y **solo** cuando esté aprobada la fidelidad visual.
5. Validar que el teléfono no vea fotografías de prueba en Samsung Gallery / Google Fotos (solo composables sin archivos).
6. Integración de catálogo, transiciones con WebView, autenticación, gesto de arrastre y fotos reales: **no implementadas** en este laboratorio.

## Secuencia
01 aprobar maqueta y medir en teléfonos → 02 gestos nativos → 03 visor nativo → 04 estudio de migración de caché privada.
