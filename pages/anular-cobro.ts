import {round,type Entry,type State} from '../lib/model';

export function motivoNoAnulable(s:State,e:Entry){
 if(e.excluded)return 'Ya anulado';
 if(e.kind!=='venta'||e.amount<=0||!['efectivo','yape'].includes(e.method))return 'No es un cobro de Efectivo o Yape';
 if(e.cashCountAuto||e.sourceId?.startsWith('cash-close:')||e.sourceId?.startsWith('worker-count:'))return 'Se calcula desde el cierre del turno';
 if(e.yapeId||s.yape.some(y=>y.linkedEntryId===e.id))return 'El cobro está vinculado a un registro Yape';
 const sh=s.shifts.find(v=>v.date===e.date&&v.shift===e.shift);
 if(sh?.closed||(e.method==='efectivo'&&sh?.counted!=null)||(e.method==='yape'&&sh?.yapeClosing!=null))return 'Corrige primero el cierre del turno';
 return '';
}
export function anularCobro(s:State,id:string,motivo:string,at:string,auditId:string):State{
 const e=s.entries.find(v=>v.id===id);
 if(!e)throw new Error('No encontré ese cobro. Actualiza Caja.');
 const barrier=motivoNoAnulable(s,e);
 if(barrier)throw new Error(barrier+'.');
 if(!motivo.trim()||motivo.trim().length>220)throw new Error('Escribe un motivo de hasta 220 caracteres.');
 const source=e.sourceId?.startsWith('a6:')?e.sourceId.slice(3):'';
 const event=(s as State & {a6Events?:Record<string,{debtId?:string|null;amount?:number;method?:string}>}).a6Events?.[source];
 let debts=s.a6Receivables;
 if(source&&(!event||event.amount!==e.amount||event.method!==e.method))throw new Error('El cobro A6 no coincide con su registro original.');
 if(event?.debtId){
  const old=debts?.[event.debtId];
  if(!old||round(old.paid-e.amount)<0)throw new Error('El abono no coincide con el saldo. No se anuló el cobro.');
  debts={...debts,[event.debtId]:{...old,paid:round(old.paid-e.amount)}};
 }
 const next={...e,excluded:true,editedAt:at};
 return {...s,a6Receivables:debts,entries:s.entries.map(v=>v.id===id?next:v),audit:[{id:auditId,at,action:'anular',entity:'cobro',recordId:id,before:e,after:next,note:motivo.trim()},...s.audit]};
}
