/** Presentation only. Preserve the original error, distinguish known evidence
 * from possible causes, and never promise success for unconfirmed writes. */
export function explainCloudNotice(message:string):string|null {
  const text=message.toLowerCase();
  if(/^drime proveedor http (401|403)$/.test(text))return 'Drime rechazó la autorización o los permisos del proveedor. No equivale a cerrar tu sesión en HAVANA CLOUD.';
  if(/daily_quota|límite diario de cloudflare|límite diario.*sql/.test(text))return 'Se agotó el límite diario de consultas del servidor. Se conservan las copias locales autorizadas; no significa que tus archivos se hayan borrado.';
  const pending=/drime_upload_reconciliation_required|drime: subida pendiente de confirmación|drime: confirmación pendiente/.test(text);
  const pendingText='Drime no ha confirmado la operación. Se conserva la sesión para verificarla y evitar duplicados. No vuelvas a enviar el mismo archivo.';
  if(pending)return pendingText+(explainHttpNotice(message)?' '+explainHttpNotice(message):'');
  if(/drime_catalog_registration_pending|falta registrarlo en havana nice cloud/.test(text))return 'El registro en el catálogo de HAVANA CLOUD no ha terminado. No hace falta repetir la transferencia si el archivo remoto se verifica.';
  if(/drime_thumbnail_(capacity_pending|reconciliation_required|identity_unverified|integrity_unconfirmed)/.test(text))return 'No se ha confirmado la miniatura. Es independiente del original; no se debe reemplazar ni borrar el archivo por este aviso.';
  if(/drime_upload_identity_mismatch|integridad.*no confirmada/.test(text))return 'No coincide la identidad o integridad esperada. La operación se detuvo para proteger el archivo y evitar duplicados.';
  if(/drime_diagnostic_unavailable/.test(text))return 'No se pudo revisar el estado de las subidas. No significa que no existan pendientes.';
  if(/no autorizado|sesión no autorizada|sesión no autenticada/.test(text))return 'La sesión no tiene acceso confirmado. Comprueba tu inicio de sesión; no se debe interpretar como pérdida de archivos.';
  const httpExplanation=explainHttpNotice(message);
  if(httpExplanation)return httpExplanation;
  if(/timeout|timed out|tiempo de espera|conexión lenta|software caused connection abort|failed to fetch|networkerror|error de red|sin respuesta/.test(text))return 'La comunicación se interrumpió o tardó demasiado. No confirma que la operación haya fallado definitivamente.';
  return null;
}

function explainHttpNotice(message:string):string|null {
  const match=/(?:\bhttp\s*|\bcódigo\s*:\s*|\b(?:error|status)\s+|_http_|\()([1-5]\d\d)\b/i.exec(message)||/^\s*([1-5]\d\d)\s*$/.exec(message);
  switch(Number(match?.[1])){
    case 400:return 'El servidor no pudo aceptar la solicitud. Hay que comprobar los datos de la operación.';
    case 401:return 'La sesión no está autorizada o caducó. Es necesario comprobar el acceso.';
    case 403:return 'El servidor rechazó los permisos para esta operación. No se ha confirmado ningún cambio.';
    case 404:case 410:return 'No se encontró el recurso solicitado. Puede faltar la miniatura, el registro o el archivo; este aviso por sí solo no demuestra que se haya borrado.';
    case 408:case 504:return 'El servidor tardó demasiado en responder. Si estabas subiendo, el resultado todavía puede estar pendiente de confirmación.';
    case 409:return 'La operación entra en conflicto con su estado actual. Hay que comprobar la sesión antes de repetirla.';
    case 413:return 'La solicitud supera el tamaño admitido por esa ruta. No es una prueba de que el archivo esté dañado.';
    case 429:return 'Se alcanzó un límite temporal de solicitudes. Hay que respetar la pausa del servicio para evitar más bloqueos.';
    case 500:return 'El servidor encontró un error interno. No confirmó la operación.';
    case 502:return 'Un servicio intermedio recibió una respuesta inválida. No se ha confirmado el resultado.';
    case 503:return 'El servicio no está disponible temporalmente. Puede ser un límite, saturación o un fallo de acceso al proveedor; el código solo no distingue cuál.';
    case 507:return 'El servicio no tiene suficiente capacidad de almacenamiento para completar la operación.';
  }
  if(match&&Number(match[1])>=400)return 'El servidor rechazó o no completó la solicitud. El código no confirma el estado definitivo del archivo.';
  return null;
}
