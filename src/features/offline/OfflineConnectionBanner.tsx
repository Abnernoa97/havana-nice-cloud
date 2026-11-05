import CloudStatus from '../../components/common/CloudStatus';

/** Display only. Does not authorize, save, or clear private offline data. */
export default function OfflineConnectionBanner({
  offlineMode, info,
}: {
  offlineMode: boolean;
  info: string;
}) {
  if (!offlineMode) return null;
  return (
    <CloudStatus variant="success">
      Biblioteca local · mostrando fotos guardadas mientras se recupera el acceso a HAVANA CLOUD
      {info && (
        <small style={{display:'block', marginTop:6}} role="status">Conexión privada: {info}</small>
      )}
    </CloudStatus>
  );
}
