# HAVANA CLOUD · Cierre operativo CSS y nueva disciplina de desarrollo · 2026-11-03

## Decisión expresa del propietario

**El propietario volvió a probar la aplicación el 2026-11-03T18:39Z y confirmó «todo bien», identificando detalles menores para posponer de forma intencionada.** Se considera **cerrada la etapa de limpieza y organización estructural CSS/diseño**, no una certificación universal de todos los estados visuales de Samsung, Vivo, iPhone y escritorio. El historial de QA permanece documentado y no se elimina.

**Versión base:** Cloudflare Worker **434**, UUID `b079a70b-f4e4-4d90-92a2-20533cfb4bc5`, publicado al 100 %, deployment `2b4dfdb3-6d50-4f5e-8a3b-bbd1cb1d468a`. **435** fue una subida sin promoción destinada a las pruebas de navegador (mismo bundle CSS `index-eT8-FEXL.css`), no una nueva versión visible. **APK Android instalada 1.1.13:** NO reemplazar ni reinstalar como consecuencia de este cierre.

### Lista de mejoras deliberadamente pospuestas al final

1. **Botón «atrás» y navegación de regreso:** comportamiento consistente entre páginas y visor, botón visible, gesto de Android y navegación de PWA; abordar la causa en la arquitectura de navegación, sin añadir escuchas/listeners contradictorios.
2. **Pantalla inicial y disponibilidad de todas las fotografías:** lograr que el contenido aparezca de manera oportuna, completa y estable; distinguir datos de catálogo, miniaturas, fotografías completas y contenidos previamente guardados; no prometer «todo de una» antes de medir carga y almacenamiento.
3. **Rapidez de primera apertura y visualización:** estudiar rutas críticas de inicio, render inicial, consultas, hidratación de catálogo, descodificación de miniaturas, transiciones y caché. Medir antes/después y mejorar la causa, **no ocultar demora con animaciones o pantallas falsas**.
4. **Afinado final integral de aplicación:** interacción, presentación One UI, gestos, estados de carga y retorno, tamaños y compatibilidad, respetando la experiencia que funciona hoy.
5. **Validación visual complementaria:** capturas reales y accesibilidad de Samsung/Vivo, iPhone PWA y escritorio, cuando se retome el afinado; no confundir pruebas sintéticas de Chrome con aprobación individual de cada dispositivo.

Estas ideas son una **lista de producto para la etapa final**, no incidencias que impidan avanzar al siguiente módulo técnico; las observaciones son del propietario, no una avería recién demostrada en producción.

## Norma de arquitectura desde este punto

- **Un único tronco de desarrollo y de integración: `main`.** Todo ajuste nuevo irá directamente a la fuente propietaria de la función y a sus pruebas en `main`. No crear ramas temporales, laboratorios permanentes ni capas paralelas para «parchear» la misma responsabilidad, salvo un procedimiento excepcional de recuperación explícitamente autorizado.
- **No reescribir toda la aplicación desde cero de una vez.** «Desde cero» significa **rehacer correctamente la lógica de una función** cuando llegue su turno: identificar la ruta canónica, reemplazar el mecanismo obsoleto, retirar el código muerto, actualizar la prueba y desplegar una única implementación coherente.
- **Nunca tapar un bug añadiendo una segunda lógica que pelee con la primera**; en cada refactor debe quedar una sola fuente de verdad de navegación, catálogo, selección, subida o caché según corresponda.
- **Auditoría antes de borrar:** buscar consumidores en PWA, Android, iPhone PWA, Worker, runtime dinámico y pruebas. No eliminar código por nombre/edad ni borrar datos, secretos, tokens, Drive, fotos o sesiones.
- **Sin acumulación invisible:** cambiar, ejecutar QA, preparar versión y promover explícitamente cuando corresponda, verificar y permitir el retroceso a una versión aprobada. No publicar nuevos Workers o APK solo por modificar documentos o pruebas.
- **Android 1.1.13, producción y HAVANA NICE V2 intocables** salvo autorización de cambio dentro de su fase. Conservar la posibilidad de revertir.
- **Una sola rama activa no significa que ya exista una sola rama físicamente en GitHub.** Consulta GitHub `/branches?per_page=100` del 2026-11-03: **7 ramas existentes**: `main`, `ai-picker-indexing-performance`, `android-duplicate-safe`, `experimental-android-video-reconnect-20261012`, `feature/android-native-gallery-engine-01-20261020`, `fix-native-upload-recovery-20261016`, `gen2-havana-cloud-home-plan-20261013`. **Las 6 restantes NO se han eliminado**; primero auditar contenido, relación con código actual y posibles trabajos nativos que se deban preservar. Dejar `main` como única línea de trabajo corriente.

## Siguiente orden aprobado

1. **Fase CSS/diseño: cerrada operativamente.** Conservada la 434 y todas las pruebas. Mejoras visuales finas postergadas.
2. **Fase offline/caché: siguiente auditoría de residuos y depuración**, siempre con pruebas de persistencia offline; no eliminar fotos guardadas ni invalidar cachés funcionales por limpieza cosmética.
3. **Fase React/PWA:** consolidar componentes, estados, llamadas y secuencias de carga, sin duplicar responsabilidades.
4. **Fase backend/Worker:** última limpieza profunda; conservar contratos de API, Durable Objects, Drive/Cloudflare y cuotas.
5. **Etapa final de evolución del producto:** atacar desde la raíz botón «atrás», primera carga, visualización inmediata y rendimiento. Mejoras nuevas sobre el mismo `main`, con CI, QA y publicación controlada.

## Evidencias de cierre de la fase CSS

- [Paquete de reorganización](10-AUDITORIA-CSS-PAQUETE-GRANDE-20261103.md): 40/40 hojas referenciadas, 15 módulos CSS adicionales, 48/48 regresiones.
- [QA Chrome CI 41688502146](https://github.com/Abnernoa97/havana-nice-cloud/actions/runs/41688502146): 2/2 jobs aprobados, 36 imports CSS, pruebas 500/820/1280 px y movimiento reducido.
- [Plan CSS](09-CSS-DISENO-FASE-CIERRE-20261103.md): actas históricas y límites explícitos.
- **Nueva aprobación verbal:** «todo bien» (2026-11-03T18:39Z), con pequeñas oportunidades de mejora trasladadas al backlog final.

**Estado honesto:** esta decisión cierra el trabajo de reorganización por aceptación del propietario; **no afirma que toda experiencia de usuario haya pasado QA multidispositivo al 100 %**.
