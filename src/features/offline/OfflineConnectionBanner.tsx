import CloudStatus from '../../components/common/CloudStatus';

/** Display only. Does not authorize, save, or clear private offline data. */
export default function OfflineConnectionBanner({
  offlineMode, catalogRecovery, info,
}: {
  offlineMode: boolean;
  catalogRecovery: boolean;
  info: string;
}) {
  if (!offlineMode && catalogRecovery) return <CloudStatus variant="success" detail={info}>Conexión disponible · catálogo en recuperación{info && <small style={{display:'block',marginTop:6}} role="status">{info}</small>}</CloudStatus>;
  if (!offlineMode && (!info || info.startsWith('Sesión confirmada'))) return null;
  if (!offlineMode) return <CloudStatus variant="error" detail={info}>{info}</CloudStatus>;
  return (
    <CloudStatus variant="success" detail={info}>
      Biblioteca local · sin conexión confirmada con HAVANA CLOUD
      {info && (
        <small style={{display:'block', marginTop:6}} role="status">Conexión privada: {info}</small>
      )}
    </CloudStatus>
  );
}
