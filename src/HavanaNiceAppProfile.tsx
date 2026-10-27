import './havana-nice-app-profile.css';

// A reserved, read-only place for HAVANA NICE APP inside the existing
// authenticated HAVANA CLOUD Profile. No new account, Drive folder, stored
// media, cloud requests or permissions are created by rendering this panel.
export default function HavanaNiceAppProfile() {
  return (
    <section className="galaxyProfileSection hnAppProfileSection" aria-label="HAVANA NICE APP">
      <h2>Aplicaciones</h2>
      <details className="hnAppProfileCard">
        <summary className="hnAppProfileEntry">
          <span className="hnAppProfileIcon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
              strokeLinecap="round" strokeLinejoin="round">
              <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
              <circle cx="9" cy="10" r="1.5" />
              <path d="m5 17 5.5-5 3.2 2.8 2.6-2.4 3.2 3.3" />
            </svg>
          </span>
          <span className="hnAppProfileTitle">
            <strong>HAVANA NICE APP</strong>
            <small>Espacio privado para las fotos y videos del Chat</small>
          </span>
          <span className="hnAppProfileArrow" aria-hidden="true">⌄</span>
        </summary>
        <div className="hnAppProfileBody">
          <div className="hnAppProfileStatus" role="status">
            <span className="hnAppProfileStatusDot" aria-hidden="true" />
            <span>Integración privada en preparación</span>
          </div>
          <p>
            Aquí se administrarán únicamente los archivos que HAVANA NICE APP envíe
            a través de HAVANA CLOUD. No se mezclan con tu biblioteca personal.
          </p>
          <div className="hnAppProfileCategories" aria-label="Tipos de archivo reservados">
            <div>
              <span aria-hidden="true">▧</span>
              <strong>Fotografías</strong>
              <small>Pendiente de conectar</small>
            </div>
            <div>
              <span aria-hidden="true">▹</span>
              <strong>Videos</strong>
              <small>Pendiente de conectar</small>
            </div>
          </div>
          <div className="hnAppProfileUsage">
            <span>Espacio utilizado por HAVANA NICE APP</span>
            <strong>Aún sin medición</strong>
          </div>
          <small className="hnAppProfileDisclaimer">
            Las subidas, la lectura y el borrado desde la aplicación siguen
            desactivados hasta completar y validar la conexión privada.
            Este apartado no crea carpetas ni modifica archivos de Google Drive.
          </small>
        </div>
      </details>
    </section>
  );
}
