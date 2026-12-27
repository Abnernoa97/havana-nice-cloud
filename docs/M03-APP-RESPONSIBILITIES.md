# M03 — App.tsx: estado, navegación y coordinación

Base: 64c21bc4b87c7e9562328167b2cd6a5948cc95f0 (M02 integrado). App.tsx: 4,613 líneas. Candidato M03: 3,100 líneas (-32.8%).

- `src/app/navigation`: estado de búsqueda, selección, acciones y navegación; único dueño de `popstate`; historial de superficies; acciones de carpeta, audio, libros y visor; limpieza al cambiar de pantalla.
- `src/app/coordination`: sesión y autorización local, estado de catálogo, lectura condicional, arranque, coordinación del visor, Drive en primer plano, sincronización offline, notificaciones e internet recuperado; contratos del puente nativo.
- App conserva la composición de las pantallas, invocación de módulos y operaciones no incluidas en M03 (gestos, mutaciones, IA, UI).
- No se cambian los cuerpos de los efectos ni sus dependencias, orden de hooks, intervalos, API, SQL, carga de archivos, proveedor, derivación de miniaturas ni implementación Android. Los eventos de audio/libros/visor mantienen sus expresiones originales en un módulo de acciones.
- No hay una segunda implementación de navegación; los contratos históricos de pruebas leen las regiones de sus dueños actuales y verifican la conexión con el root. La prueba adicional verifica físicamente que App no escriba el historial y que el único popstate permanezca en su dueño.
- La comparación local de la implementación proyectada con la base muestra idénticos cuerpos y orden (excepto espacios en blanco alrededor del grupo de acciones; imports reubicados). Se requiere CI completo antes de publicar, sin modificar las pruebas de comportamiento.

- La validación inicial detectó que los objetos de paso de decenas de propiedades aumentaban el bundle a 474.86 kB (límite 474.18 kB). Se sustituyen exclusivamente las conexiones internas por tuplas tipadas con nombre por posición, sin cambiar los efectos, contratos de red ni límites de rendimiento. Las tuplas son privadas de la composición React y no se serializan ni cruzan el puente Android.

- Segundo candidato: 461.16 kB de JS (143.39 kB gzip reportados por Vite); el control de gzip de Node siguió rechazándolo. El tercer candidato consolida 23 efectos de historial en una ejecución común por capa, conserva sus dependencias y orden, y unifica la escritura push/replace sin tocar navegación de almacenamiento, caché, subida o red. Las pruebas cubren los 23 enlaces, la ausencia de nuevas escrituras fuera del dueño y la semántica de entradas anidadas, claves y estado ajeno. No se modifica el límite de rendimiento.

- Tercer candidato: 457.39 kB JS sin comprimir y 143.19 kB gzip de Vite; el presupuesto gzip de Node aún no aprobó. El cuarto separa el código visual de búsqueda semántica en la frontera diferida de IA ya existente. Las dos vistas usan el mismo módulo diferido (sin otra descarga al pasar de herramientas a búsqueda); el propietario de la terminación del worker y borrado de su índice permanece accesible directamente para cierre de sesión. No se cambia el worker, el índice ni la lógica de búsqueda, y no se agregan consultas. Se desplaza el peso de la vista de IA desde el arranque general al primer acceso a IA.
