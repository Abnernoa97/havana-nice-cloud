/** Profile header retaining the same back button; App owns browser history. */
export function ProfileHeader({onBack}: {onBack: () => void}) {
  return (
    <header className="galaxyProfileHeader">
      <button className="galaxyProfileBack" onClick={onBack} aria-label="Volver">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 7.5 12 15 19.5" /></svg>
      </button>
      <h1>Perfil</h1>
    </header>
  );
}
