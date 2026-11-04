import { formatStorage } from '../../services/media-utilities';
import type { GoogleAccount } from '../../services/drive-types';

/** Real Google Drive account and OAuth setup UI; auth, local/session storage
 * and navigation remain exclusively owned by App via stable callbacks.
 */
export default function DriveAccountsSection({
  googleAccounts, driveSyncing, configured, showAddDriveSetup,
  driveConsoleLink, validDriveConsoleLink, driveLinkConfirmed,
  oauthError, linkInProgress, onAuthorize, onToggleSetup,
  onConsoleLinkChange, onOpenConsole, onStartOAuth, onFinishSetup,
}: {
  googleAccounts: GoogleAccount[];
  driveSyncing: boolean;
  configured: boolean;
  showAddDriveSetup: boolean;
  driveConsoleLink: string;
  validDriveConsoleLink: boolean;
  driveLinkConfirmed: boolean;
  oauthError: boolean;
  linkInProgress: boolean;
  onAuthorize: (account: GoogleAccount) => void | Promise<void>;
  onToggleSetup: () => void;
  onConsoleLinkChange: (value: string) => void;
  onOpenConsole: () => void;
  onStartOAuth: () => void;
  onFinishSetup: () => void;
}) {
  return (
                <section className="galaxyProfileSection">
                  <h2>Almacenamiento por cuenta</h2>
                  <div className="galaxyRenewSummary" role="status">
                    <strong>
                      {googleAccounts.filter((account) => account.fullDriveAccess && account.lastOAuthAuthorizationAt).length}
                      {' de '}
                      {googleAccounts.filter((account) => account.fullDriveAccess).length}
                      {' autorizaciones registradas'}
                    </strong>
                    <small>Solo se puede confirmar automáticamente una autorización realizada desde esta actualización. Las anteriores pueden estar funcionando aunque no tengan fecha registrada.</small>
                  </div>
                  <div className="galaxyAccountsCard">
                    {googleAccounts.map((account) => {
                      const total = account.quotaLimit ?? 0;
                      const used = account.quotaUsage ?? 0;
                      const free = Math.max(0, total - used);
                      const percent = total > 0 ? Math.min(100, (used / total) * 100) : 0;
                      return (
                        <article className="galaxyAccountRow" key={account.id}>
                          <div className="galaxyAccountAvatar">{(account.displayName || account.email).trim().charAt(0).toUpperCase()}</div>
                          <div className="galaxyAccountBody">
                            <div className="galaxyAccountTitle">
                              <div><b>{account.displayName || account.email}</b><small>{account.email}</small></div>
                              <span>{formatStorage(free)} libres</span>
                            </div>
                            <div className="galaxyAccountTrack"><span style={{ width: `${percent}%` }} /></div>
                            <small>{formatStorage(used)} de {formatStorage(total)} usados</small>
                            <div className="galaxyAccountAccess">
                              <span className={account.fullDriveAccess ? 'ready' : 'limited'}>
                                {account.fullDriveAccess ? 'Acceso completo' : 'Acceso limitado'}
                              </span>
                              {account.fullDriveAccess ? (
                                <small>
                                  {account.lastSyncAt
                                    ? `Sincronizado ${new Date(account.lastSyncAt).toLocaleString('es-MX')}`
                                    : 'Lista para sincronizar'}
                                </small>
                              ) : (
                                <button onClick={() => onAuthorize(account)} disabled={driveSyncing}>
                                  AUTORIZAR
                                </button>
                              )}
                            </div>
                            {account.fullDriveAccess && (
                              <>
                                <div className={`galaxyRenewIndicator ${account.lastOAuthAuthorizationAt ? 'confirmed' : 'unconfirmed'}`}>
                                  <b>{account.lastOAuthAuthorizationAt ? '✓ AUTORIZACIÓN RENOVADA' : 'RENOVACIÓN SIN REGISTRO'}</b>
                                  <small>
                                    {account.lastOAuthAuthorizationAt
                                      ? `Confirmada por Google el ${new Date(account.lastOAuthAuthorizationAt).toLocaleString('es-MX')}`
                                      : 'Esta cuenta puede estar renovada; aún no hay fecha guardada.'}
                                  </small>
                                </div>
                                <button
                                  type="button"
                                  className={`galaxyAccountRenewAccess ${account.lastOAuthAuthorizationAt ? 'isRenewed' : ''}`}
                                  aria-label={`Renovar autorización de Google Drive para ${account.email}`}
                                  onClick={() => onAuthorize(account)}
                                  disabled={driveSyncing}
                                >
                                  {account.lastOAuthAuthorizationAt ? 'RENOVAR NUEVAMENTE' : 'RENOVAR ACCESO DE GOOGLE'}
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                    <button
                      type="button"
                      className={`galaxyAddDrive ${showAddDriveSetup ? 'opened' : ''}`}
                      disabled={!configured}
                      aria-expanded={showAddDriveSetup}
                      aria-controls="hn-drive-setup"
                      onClick={onToggleSetup}
                    >
                      <span>＋</span>
                      <span>Añadir cuenta</span>
                      <span className="hnDriveSetupChevron" aria-hidden="true">{showAddDriveSetup ? '⌃' : '⌄'}</span>
                    </button>

                    {showAddDriveSetup && (
                      <section id="hn-drive-setup" className="hnDriveSetup" aria-label="Añadir una cuenta Google Drive">
                        <div className="hnDriveSetupIntro">
                          <b>Conectar una nueva cuenta</b>
                          <small>Pega tu enlace de Google Cloud y después vincula el correo con HAVANA NICE CLOUD.</small>
                        </div>

                        <div className="hnDriveSetupStep">
                          <div className="hnDriveSetupStepHead">
                            <span className="hnDriveSetupNumber" aria-hidden="true">1</span>
                            <div>
                              <b>Enlace de autorización</b>
                              <small>Google Cloud · Pega tu propio enlace</small>
                            </div>
                          </div>
                          <label className="hnDriveSetupUrlLabel" htmlFor="hn-drive-console-url">
                            ENLACE DE GOOGLE CLOUD
                          </label>
                          <input
                            id="hn-drive-console-url"
                            className="hnDriveSetupUrlInput"
                            type="url"
                            inputMode="url"
                            autoComplete="url"
                            autoCapitalize="off"
                            spellCheck={false}
                            placeholder="https://console.cloud.google.com/..."
                            value={driveConsoleLink}
                            onChange={(event) => onConsoleLinkChange(event.target.value)}
                          />
                          <small className="hnDriveSetupUrlHelp">
                            {driveConsoleLink.trim() && !validDriveConsoleLink
                              ? 'Pega un enlace HTTPS de console.cloud.google.com.'
                              : 'Se guarda en este dispositivo y podrás cambiarlo cuando quieras.'}
                          </small>
                          <button
                            type="button"
                            className="hnDriveSetupAction"
                            disabled={!validDriveConsoleLink}
                            onClick={onOpenConsole}
                          >
                            <span>Abrir mi enlace</span>
                            <span aria-hidden="true">↗</span>
                          </button>
                        </div>

                        <div className="hnDriveSetupStep">
                          <div className="hnDriveSetupStepHead">
                            <span className="hnDriveSetupNumber" aria-hidden="true">{driveLinkConfirmed ? '✓' : '2'}</span>
                            <div>
                              <b>Vincular Google Drive</b>
                              <small>Autorizar almacenamiento en HAVANA NICE CLOUD</small>
                            </div>
                          </div>
                          <p>Después de autorizar tu correo en Google Cloud, regresa aquí para conectarlo.</p>
                          {driveLinkConfirmed ? (
                            <div className="hnDriveSetupSuccess" role="status">✓ Cuenta vinculada a HAVANA NICE CLOUD</div>
                          ) : (
                            <button
                              type="button"
                              className="hnDriveSetupAction hnDriveSetupConnect"
                              disabled={!configured}
                              onClick={onStartOAuth}
                            >
                              <span>Vincular cuenta</span>
                              <span aria-hidden="true">→</span>
                            </button>
                          )}
                          {oauthError && linkInProgress && (
                            <small className="hnDriveSetupError">Google no completó la vinculación. Puedes intentarlo de nuevo.</small>
                          )}
                        </div>
                        {driveLinkConfirmed && (
                          <button
                            type="button"
                            className="hnDriveSetupFinish"
                            onClick={onFinishSetup}
                          >
                            LISTO
                          </button>
                        )}
                      </section>
                    )}
                  </div>
                </section>
  );
}
