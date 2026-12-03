import { formatStorage } from '../../services/media-utilities';
import type { GoogleAccount } from '../../services/drive-types';
import type { ReactNode } from 'react';

/** Real Google Drive account and OAuth setup UI; auth, local/session storage
 * and navigation remain exclusively owned by App via stable callbacks.
 */
export default function DriveAccountsSection({
  googleAccounts, driveSyncing, configured, showAddDriveSetup,
  driveLinkConfirmed, oauthError, linkInProgress, onAuthorize,
  onToggleSetup, onStartOAuth, onFinishSetup, additionalAccounts,
}: {
  additionalAccounts?: ReactNode;
  googleAccounts: GoogleAccount[];
  driveSyncing: boolean;
  configured: boolean;
  showAddDriveSetup: boolean;
  driveLinkConfirmed: boolean;
  oauthError: boolean;
  linkInProgress: boolean;
  onAuthorize: (account: GoogleAccount) => void | Promise<void>;
  onToggleSetup: () => void;
  onStartOAuth: () => void;
  onFinishSetup: () => void;
}) {
  return (
                <section className="galaxyProfileSection">
                  <h2>Almacenamiento por cuenta</h2>
                  <details className="galaxyAccountsAccordion" open={showAddDriveSetup}>
                    <summary className="galaxyRenewSummary">
                      <strong>
                        {googleAccounts.filter((account) => account.fullDriveAccess && account.lastOAuthAuthorizationAt).length}
                        {' de '}
                        {googleAccounts.filter((account) => account.fullDriveAccess).length}
                        {' autorizaciones registradas'}
                      </strong>
                      <small>Google Drive y Drime Cloud · almacenamiento y autorizaciones.</small>
                      <span className="galaxyAccountsAccordionChevron" aria-hidden="true">⌄</span>
                    </summary>
                    <div className="galaxyAccountsCard">
                    {additionalAccounts}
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
                          <small>Vincula tu cuenta de Google Drive directamente con HAVANA NICE CLOUD.</small>
                        </div>

                        <div className="hnDriveSetupStep">
                          <div className="hnDriveSetupStepHead">
                            <span className="hnDriveSetupNumber" aria-hidden="true">{driveLinkConfirmed ? '✓' : '2'}</span>
                            <div>
                              <b>Vincular Google Drive</b>
                              <small>Autorizar almacenamiento en HAVANA NICE CLOUD</small>
                            </div>
                          </div>
                          <p>Conecta tu cuenta de Google Drive para autorizar su almacenamiento en HAVANA NICE CLOUD.</p>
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
                    <p className="galaxyRenewSummaryNote">Solo se puede confirmar automáticamente una autorización realizada desde esta actualización. Las anteriores pueden estar funcionando aunque no tengan fecha registrada.</p>
                    </div>
                  </details>
                </section>
  );
}
