# HAVANA CLOUD 3 — Fase 06.3 · Puerta para integrar consultas compartidas

## Auditoría de `src/main.tsx`

En la versión experimental inspeccionada se encontraron **26** llamadas de la forma `loadPrivateData()`, **6** apariciones de `privateDataReadVersionRef.current` y **4** incrementos explícitos `privateDataReadVersionRef.current += 1`. Los números son recuentos textuales del archivo, no prueba de solicitudes HTTP simultáneas.

`loadPrivateData()` comienza incrementando la versión de lectura y usa `isLatestRead()` para evitar algunas sobrescrituras obsoletas. La galería también realiza borrados optimistas, reconciliación diferida, comprobación de autenticación, sincronización automática y carga al volver a primer plano.

## Riesgo pendiente

**No conectar todavía** el coalescedor aislado del PR #22 a `/api/bootstrap`: hoy no todos los eventos que pueden invalidar datos expuestos al usuario llaman a `CatalogRequestCoalescer.invalidate()`. Una consulta que comenzó antes de una mutación puede devolver una revisión antigua y generar una actualización errónea si se integra sin coordinación.

## Condiciones de integración

1. Inventariar cada entrada a `loadPrivateData()`: inicialización, visibilidad, reingreso, cargas, Drive, papelera, restauraciones, cambios de carpetas y logout.
2. Añadir una única versión de invalidación ligada a mutaciones exitosas y logout; las solicitudes iniciadas en generaciones anteriores **no pueden aplicar resultados**.
3. No fusionar respuestas con distintos estados de autenticación, cuenta, revisión/ETag o generación. Los GET compartidos deben regresar `Response.clone()` independientes.
4. Ante 401/403, limpiar de inmediato autorización para miniaturas y no usar un resultado local para sustituir la respuesta del servidor.
5. Cuando la red se pierde, conservar el snapshot autorizado offline sin publicar una falsa confirmación remota.
6. Probar dos consultas solapadas, trash/restore durante la primera, logout durante la primera, fallo HTTP, reconexión, cuenta distinta y actualización de Drive.
7. La CI del PR #22 no devolvía ejecuciones al comprobarla el 12 Oct 2026. Ejecutar build y pruebas en un runner real antes de conectar.
8. Prueba física **solo después de publicar la integración validada**: Samsung primero para fluidez y sincronización, Vivo para navegación y modo avión. No pedir instalar APK si el cambio es exclusivamente web.

## Estado

El motor `src/catalog-request-coalescer.ts` sigue **aislado, sin importarse en la galería**. Ninguna modificación de producción, SQL, original de Drive, caché ni multimedia está autorizada por este documento. No hay todavía ahorro SQL atribuible a 06.3.
