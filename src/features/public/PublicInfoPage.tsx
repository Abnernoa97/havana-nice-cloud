export type PublicPage = 'ABOUT' | 'PRIVACY' | 'TERMS';

export default function PublicInfoPage({ page }: { page: PublicPage }) {
  const content = {
    ABOUT: {
      eyebrow: 'HAVANA NICE CLOUD',
      title: 'Almacenamiento privado en múltiples proveedores.',
      body: (
        <>
          <p>
            HAVANA NICE CLOUD is a private storage application that lets authorized users
            connect selected cloud-storage accounts and manage HAVANA NICE media from one place.
          </p>
          <p>
            Google Drive access is used only for accounts explicitly authorized by the user so
            HAVANA NICE CLOUD can index, display, organize, restore, upload, move, rename, and delete
            media from one private interface.
          </p>
        </>
      ),
    },
    PRIVACY: {
      eyebrow: 'POLÍTICA DE PRIVACIDAD',
      title: 'Cómo HAVANA NICE CLOUD maneja los datos.',
      body: (
        <>
          <p>
            HAVANA NICE CLOUD uses Google OAuth to connect Google Drive accounts that the user
            explicitly authorizes. To show and manage existing photos and videos across those accounts,
            the application requests the Google Drive <code>drive</code> scope. This access is used only
            to provide the private storage and media-management features requested by the user.
          </p>
          <p>
            To operate the service, HAVANA NICE CLOUD may store the connected account email address,
            display name, Google Drive account identifier, storage quota information, connection date,
            and an OAuth refresh token on the application backend. OAuth refresh tokens are kept
            server-side and are not intentionally exposed to the browser after connection.
          </p>
          <p>
            Google user data is used only to provide the storage features requested by the user.
            It is not sold, used for advertising, or shared with third parties except infrastructure
            providers required to operate the application or when required by law.
          </p>
          <p>
            Users can revoke Google access at any time from their Google Account permissions.
            Questions about privacy can be sent to <a href="mailto:havananice.cu@gmail.com">havananice.cu@gmail.com</a>.
          </p>
        </>
      ),
    },
    TERMS: {
      eyebrow: 'CONDICIONES DEL SERVICIO',
      title: 'Condiciones para usar HAVANA NICE CLOUD.',
      body: (
        <>
          <p>
            HAVANA NICE CLOUD is a private application intended for authorized HAVANA NICE users.
            Users are responsible for the content they connect, upload, organize, or store through the service.
          </p>
          <p>
            The service depends on third-party platforms, including Google Drive and Cloudflare,
            and availability can be affected by changes or interruptions in those services.
          </p>
          <p>
            Users must not use HAVANA NICE CLOUD to store unlawful content or content they do not
            have the right to use. Access may be suspended when needed to protect the service or its data.
          </p>
          <p>
            Las preguntas sobre estas condiciones pueden enviarse a <a href="mailto:havananice.cu@gmail.com">havananice.cu@gmail.com</a>.
          </p>
        </>
      ),
    },
  }[page];

  return (
    <main className="publicPage">
      <header className="publicHeader">
        <a href="/about" className="brandLink">HAVANA NICE CLOUD</a>
        <a href="/" className="privateLink">APP PRIVADA</a>
      </header>
      <section className="publicHero">
        <small>{content.eyebrow}</small>
        <h1>{content.title}</h1>
        <div className="publicBody">{content.body}</div>
      </section>
      <footer className="publicFooter">
        <a href="/about">ACERCA DE</a>
        <a href="/privacy">PRIVACIDAD</a>
        <a href="/terms">CONDICIONES</a>
      </footer>
    </main>
  );
}


