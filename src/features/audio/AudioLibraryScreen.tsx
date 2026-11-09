import '../../styles/audio/library.css';

/**
 * Phase 1: isolated presentational AUDIO screen.
 * No Drive calls, media catalog, uploads, offline cache or player.
 */
export default function AudioLibraryScreen({ onBack }: { onBack: () => void }) {
  return (
    <section className="hnAudioLibrary" aria-label="Biblioteca de audio">
      <header className="hnAudioLibraryHeader">
        <button
          type="button"
          className="hnAudioLibraryBack"
          onClick={onBack}
          aria-label="Volver a la galería"
        >
          <span aria-hidden="true">‹</span>
          <span>VOLVER</span>
        </button>
        <span className="hnAudioLibraryBrand">HAVANA CLOUD</span>
      </header>
      <div className="hnAudioLibraryContent">
        <p className="hnAudioLibraryEyebrow">BIBLIOTECA PRIVADA</p>
        <h1>AUDIO</h1>
        <div className="hnAudioLibraryEmpty">
          <span className="hnAudioLibrarySymbol" aria-hidden="true">♫</span>
          <h2>Tu espacio para audios</h2>
          <p>Esta sección está separada de las fotografías y los videos. La subida y reproducción de audios se habilitarán en el siguiente paso.</p>
        </div>
      </div>
    </section>
  );
}
