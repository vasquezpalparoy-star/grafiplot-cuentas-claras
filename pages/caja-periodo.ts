import {round, type State} from '../lib/model';

// Separate reporting windows. Never rewrite or delete any recorded transaction.
export const INICIO_CAJA = '2026-12-17';
export const diaAnterior = (date:string) => {
 const d=new Date(date+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()-1); return d.toISOString().slice(0,10);
};
export const enPeriodoCaja = (date:string,historial:boolean) => historial ? date<INICIO_CAJA : date>=INICIO_CAJA;
export const saldoPendiente = (data:State,desde:string,hasta?:string) =>
 round(Object.values(data.a6Receivables||{}).filter(d=>d.date>=desde&&(!hasta||d.date<=hasta))
 .reduce((n,d)=>n+Math.max(0,round(d.total-d.paid)),0));
type EventoA6={type:string;method:string|null;amount:number;at:string;customer?:string;debtId?:string|null};

export function registrosA6(data:State,date:string,turno:1|2|null){
 const eventos=(data as State & {a6Events?:Record<string,EventoA6>}).a6Events||{};
 const byId=new Map(data.entries.filter(e=>!e.excluded&&e.sourceId?.startsWith('a6:')).map(e=>[e.sourceId!.slice(3),e]));
 const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Lima',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'});
 const limit=data.settings.shift2Start||'16:00';
 return Object.entries(eventos).flatMap(([id,event])=>{
  const at=new Date(event.at);
  if(!Number.isFinite(at.valueOf())||day.format(at)!==date)return [];
  const hora=clock.format(at);
  const shift=byId.get(id)?.shift||(hora>=limit?2:1);
  if(turno!==null&&turno!==shift)return [];
  const label=event.method==='efectivo'?'Efectivo':event.method==='yape'?'Yape':'Por cobrar';
  const kind=event.debtId?'Abono':event.type==='nota'?'Nota':'Cobro';
  return [{id,at:at.valueOf(),hora,shift,label,kind,amount:event.amount}];
 }).sort((a,b)=>b.at-a.at);
}
