# Protección de firma Android — preparación previa a una posible publicación

- Se conserva la clave original de firma; no se rota ni se genera otra.
- El propietario informó haber creado ANDROID_KEYSTORE_BASE64 en GitHub Actions Secrets. El workflow verifica el SHA-256 de la clave decodificada y aborta si no coincide o falta el secreto.
- Se retira el archivo de la punta de main y se excluye de futuras incorporaciones accidentales. **Esto no limpia el historial.** El repositorio debe permanecer privado hasta revisar y sanear todos los refs, historial, artefactos y releases; se requiere una herramienta de administración Git no disponible en el conector actual. No se realizó ningún force-push ni se borraron datos locales.
- GitHub Actions está bloqueado por cuota privada agotada según captura del propietario. La nueva configuración de firma no ha podido ejecutarse. No publicar una APK nueva sin validar la firma.
