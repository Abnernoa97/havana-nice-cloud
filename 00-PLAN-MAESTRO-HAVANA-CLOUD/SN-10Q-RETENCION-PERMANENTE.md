# SN-10Q · Retención permanente (candidato, no publicar)

Base SN10P `789cd9fc95b11cd8cd0855bec5421d8faae7c4df`: Android 53031074622 y original UI 53031074627 aprobados; laboratorio original sync-recovery aprobado. APK 1.1.69 build 53032152204 retenida, no aceptación física.

- Con flag Android nativo, los nuevos recibos originales y de audio quedan sin vencimiento operativo, igual que los vídeos comprimidos. La reserva temporal de transferencias conserva su expiración y los límites/seguridad no cambian.
- Al abrir SQLite, convertir únicamente recibos aún vigentes con plazo legado exacto y huellas válidas; no revivir recibos previamente expirados ni revocados, ni alterar bytes, vinculación, permisos o pruebas. El cuerpo se verifica como antes. El selector de horas se oculta únicamente cuando Android informa retención permanente. No hay cambios al Worker, subidas ni SQL remoto.
- CI y laboratorio aislado aprobados (53083079521 y 53083079517; marcador ORIGINAL_CLOUD_OK:permanent): audio/original nuevos, migración real por reapertura, rechazo de vínculo distinto y revocación, mantenimiento local. No equivale a reproducción de audio offline plenamente nativa ni aceptación física de Samsung.

- Candidato 1.1.70 (72) en preparación; no distribuir hasta verificación de identidad, firma, compatibilidad y autorización de prueba física.
