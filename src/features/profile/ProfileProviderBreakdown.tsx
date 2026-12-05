import { formatStorage } from '../../services/media-utilities';
import type { GoogleAccount } from '../../services/drive-types';
import type { DrimeQuota } from '../../services/drime-types';
import type { StorageTotals } from './unifiedStorage';

/** Read-only presentation. The existing profile owns all quota observations. */
function Amounts({total,used,free}:{total:number;used:number;free:number}) {
  return <div className="hnProviderAmounts">
    <span><b>{formatStorage(total)}</b><small>Total</small></span>
    <span><b>{formatStorage(used)}</b><small>Usado</small></span>
    <span><b>{formatStorage(free)}</b><small>Disponible</small></span>
  </div>;
}
function GoogleMark() {
  return <svg className="hnProviderMark" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#00832d" d="M8 3h8l8 14h-8z" />
    <path fill="#ffba00" d="M8 3 0 17l4 7 8-14z" />
    <path fill="#2684fc" d="M4 24h16l4-7H8z" />
    <path fill="#00ac47" d="M8 3h8l-4 7z" />
    <path fill="#ea4335" d="M0 17h8l-4 7z" />
    <path fill="#0066da" d="M16 17h8l-4 7z" />
  </svg>;
}
export default function ProfileProviderBreakdown({google,accounts,drime,checkingDrime}:{
  google:StorageTotals;accounts:GoogleAccount[];drime:Extract<DrimeQuota,{connected:true}>|null;checkingDrime:boolean;
}) {
  return <details className="hnProviderBreakdown">
    <summary><span>Almacenamiento por proveedor</span><span className="hnProviderChevron" aria-hidden="true" /></summary>
    <section className="hnProviderGroup" aria-label="Google Drive">
      <h3><GoogleMark /> Google Drive</h3>
      <Amounts total={google.connectedBytes} used={google.usedBytes} free={google.availableBytes}/>
      <div className="hnProviderAccounts">
        {accounts.length===0&&<small>No hay cuentas conectadas.</small>}
        {accounts.map(account=>{
          const total=account.quotaLimit,used=account.quotaUsage;
          const valid=typeof total==='number'&&typeof used==='number'&&Number.isSafeInteger(total)&&Number.isSafeInteger(used)&&total>=0&&used>=0;
          return <div className="hnProviderAccount" key={account.id}>
            <b>{account.email || account.displayName}</b>
            {valid?<Amounts total={total} used={used} free={Math.max(0,total-used)}/>:<small>Capacidad sin confirmar</small>}
          </div>;
        })}
      </div>
    </section>
    <section className="hnProviderGroup" aria-label="Drime Cloud">
      <h3><span className="hnProviderMark hnDrimeMark" aria-hidden="true">D</span> Drime Cloud</h3>
      {drime?<Amounts total={drime.totalBytes} used={drime.usedBytes} free={drime.availableBytes}/>:<small>{checkingDrime?'Consultando capacidad…':'Capacidad sin confirmar'}</small>}
    </section>
  </details>;
}
