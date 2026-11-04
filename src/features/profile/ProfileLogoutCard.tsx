/** Single profile logout card; the actual logout/auth cleanup stay in App. */
export default function ProfileLogoutCard({onLogout}: {onLogout: () => void}) {
  return (
    <section className="galaxyProfileSection galaxyProfileBottomSection">
      <div className="galaxySettingsCard">
        <button className="galaxySettingsRow logout" onClick={onLogout}>
          <span className="galaxySettingsText"><b>Cerrar sesión</b></span>
        </button>
      </div>
    </section>
  );
}
