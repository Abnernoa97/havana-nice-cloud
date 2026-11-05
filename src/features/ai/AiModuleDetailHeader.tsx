type AiModuleDetailHeaderProps = {
  eyebrow: string;
  title: string;
  onBack: () => void;
};

/** Single exact One UI header for the three expanded AI modules.
 * Preserve the click stopPropagation because each header is nested inside
 * the parent clickable aiModuleCard.
 */
export default function AiModuleDetailHeader({
  eyebrow, title, onBack,
}: AiModuleDetailHeaderProps) {
  return (
    <header className="aiModuleDetailHeader">
      <button
        type="button"
        className="galleryBack"
        aria-label="Volver al Centro IA"
        onClick={(event) => {
          event.stopPropagation();
          onBack();
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 4.5 7.5 12 15 19.5" />
        </svg>
      </button>
      <div>
        <small>{eyebrow}</small>
        <h1>{title}</h1>
      </div>
      <span>IA</span>
    </header>
  );
}
