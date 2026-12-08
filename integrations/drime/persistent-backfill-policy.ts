// Explicit pilot limits. Analytics are delayed estimates, NOT a billing
// guarantee. A missing or invalid current-day sample never admits migration.
export const DRIME_BACKFILL_MAX_PAGES=10;
export const DRIME_BACKFILL_MAX_ROWS=50;
const CURSOR=/^media:drime:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function validDrimeBackfillCursor(value:unknown):value is string|null{
 return value===null||typeof value==='string'&&CURSOR.test(value);
}
export function drimeBackfillBudget(usage:{status:string;days:readonly {date:string;accountRowsRead:number;accountRowsWritten:number}[]},today:string){
 if(usage.status!=='ready')return false;
 const d=usage.days.find(x=>x.date===today);
 return !!d&&Number.isSafeInteger(d.accountRowsRead)&&d.accountRowsRead>=0&&d.accountRowsRead<3_750_000&&
 Number.isSafeInteger(d.accountRowsWritten)&&d.accountRowsWritten>=0&&d.accountRowsWritten<75_000;
}
