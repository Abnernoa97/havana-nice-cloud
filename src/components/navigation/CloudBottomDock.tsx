import '../../styles/audio/library.css';
/** The only bottom navigation DOM. App stays sole owner of browser history. */
export default function CloudBottomDock({
  plusOpen, onProfile, onAudio, onPlus, onAi,
}: {
  plusOpen: boolean;
  onProfile: () => void;
  onAudio: () => void;
  onPlus: () => void;
  onAi: () => void;
}) {
  return (
    <nav className="bottomDock hnAudioDock" aria-label="Navegación principal">
      <button className="dockItem" onClick={onProfile} aria-label="Perfil y almacenamiento">
        <span className="dockIcon" aria-hidden="true">○</span>
        <small>PERFIL</small>
      </button>
      <button className="dockItem dockAudio" onClick={onAudio} aria-label="Biblioteca de audio">
        <span className="dockIcon" aria-hidden="true">♫</span>
        <small>AUDIO</small>
      </button>
      <button
        className={`dockAdd ${plusOpen ? 'open' : ''}`}
        onClick={onPlus}
        aria-label="Crear carpeta o subir foto y video"
      >
        +
      </button>
      <button className="dockItem" onClick={onAi} aria-label="IA">
        <span className="dockIcon dockAi" aria-hidden="true">✦</span>
        <small>IA</small>
      </button>
    </nav>
  );
}
