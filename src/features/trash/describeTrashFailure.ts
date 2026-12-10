/** A server-verified failure is not a successful deletion. Keep reasons useful
 * for legacy Drive records without exposing tokens, accounts or URLs. */
export type TrashAction = 'delete' | 'restore';

export function describeTrashFailure(error: string, action: TrashAction, fileName?: string): string {
  const name = fileName?.trim() ? '«' + fileName.trim().slice(0, 90) + '» · ' : '';
  const operation = action === 'delete' ? 'el borrado definitivo' : 'la restauración';
  if (error === 'storage_account_not_found') {
    return name + 'La cuenta original de Google Drive no está registrada. Revisa el vínculo de este archivo antiguo; no se efectuó ' + operation + '.';
  }
  if (error === 'media_not_found' || error === 'media_not_found_delete_unverified') {
    return name + 'No se encuentra el registro de origen para verificar este archivo. No se confirmó ' + operation + '.';
  }
  if (error === 'media_not_in_trash') {
    return name + 'El servidor ya no identifica el archivo como eliminado. No se efectuó el borrado definitivo.';
  }
  if(error==='drime_restore_identity_unverified')return name+'Drime no pudo confirmar la identidad del archivo o existe un borrado pendiente. No se restauró.';
  if(error==='drime_permanent_delete_not_ready')return name+'Drime no tiene habilitado el borrado definitivo. El archivo sigue en Papelera.';
  if(error==='drime_delete_identity_unverified')return name+'Drime no pudo verificar el archivo original y sus derivados. No se confirmó el borrado.';
  if(error==='drime_delete_catalog_pending')return name+'Drime aún debe reconciliar el registro de eliminación. No se ha confirmado la operación completa.';
  if(error==='drime_thumbnail_delete_unconfirmed'||error==='drime_display_delete_unconfirmed'||error==='drime_delete_unconfirmed')return name+'Drime no confirmó la eliminación remota. Se conserva el registro para reconciliarlo sin repetir un borrado incierto.';
  const googleStatus = /^google_(?:restore|delete)_http_(\d{3})$/.exec(error);
  if (googleStatus) {
    const status = Number(googleStatus[1]);
    if (status === 401 || status === 403) return name + 'Google Drive rechazó ' + operation + ' (autorización/permisos ' + status + '). No se confirmó el cambio.';
    if (status === 404 || status === 410) return name + 'Google Drive ya no encuentra el archivo original (' + status + '). No se pudo restaurar.';
    if (status === 429 || status >= 500) return name + 'Google Drive no pudo procesar ' + operation + ' temporalmente (' + status + '). No se confirmó el cambio.';
    return name + 'Google Drive rechazó ' + operation + ' (' + status + '). El archivo sigue en Papelera.';
  }
  if (error === 'google_restore_failed' || error === 'google_delete_failed') {
    return name + 'Google Drive no confirmó ' + operation + '. Puede ser un problema de vínculo, autorización o permisos antiguos.';
  }
  if (error === 'restore_failed' || error === 'delete_failed') {
    return name + 'No se pudo contactar correctamente con el servidor para confirmar ' + operation + '. El archivo sigue en Papelera.';
  }
  return name + 'No se confirmó ' + operation + ' (código: ' + error.replace(/[^a-z0-9_-]/gi, '').slice(0, 45) + '). El archivo sigue en Papelera.';
}
