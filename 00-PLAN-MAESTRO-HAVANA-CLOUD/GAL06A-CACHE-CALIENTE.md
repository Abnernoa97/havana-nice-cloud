# GAL06A — Publicación selectiva de caché caliente
01-01-2027. Basada en GAL04A b6b6328004be00d60b440d3b2c4326aec3598973.

Causa confirmada: publishThumbnailManifest ejecutaba resetNativePhotoReader después de cada catálogo guardado; descartaba hasta 512 miniaturas / 24 MiB, por más que el archivo, revisión y cuenta fueran idénticos. No se conoce la frecuencia real de publicación ni su peso en las demoras S23.

Corrección: solo la publicación vigente de catálogo autenticado y confirmado por el propietario Android preserva entradas RAM exactas. Un recorrido barato del catálogo filtra primero por las claves de hasta 512 entradas residentes; solo calcula identidad completa de candidatas. Revisión, MIME, cuenta, fechas y huella grid deben coincidir. Duplicados ambiguos, eliminaciones y papeleras se descartan. No modifica límites ni almacenamiento permanente. El manifiesto anterior y todas las lecturas pendientes se invalidan igualmente; las lecturas offline vuelven a pasar la autorización de Android. Cierre de sesión, rechazo de autorización y limpieza explícita siguen borrando todas las entradas. Una publicación supersedida limpia el manifiesto en vez de reintroducirlo.

Pruebas locales: 20/20 (native-gallery-warm-revisit y native-local-manifest-prime), incluidos 20,219 registros sintéticos, rechazo de prueba nativa, cambio cuenta/revisión/MIME, duplicados, cancelación, portada video, PWA y limpieza. Pendiente CI completo y medición en teléfono. Sin despliegue ni instalación ni cambios SQL remoto o Smart Offline.
