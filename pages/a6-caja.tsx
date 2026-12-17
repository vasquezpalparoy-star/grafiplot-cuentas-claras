import {useState} from 'react';
import {fmt,round,type State} from '../lib/model';
export function A6Caja({data,date,busy,refresh}:{data:State;date:string;busy:boolean;refresh:()=>Promise<void>}) {
 const [message,setMessage]=useState(''),[refreshing,setRefreshing]=useState(false);
 const a6=data.entries.filter(e=>!e.excluded&&e.date===date&&e.sourceId?.startsWith('a6:'));
 const debts=Object.values(data.a6Receivables||{}).filter(x=>round(x.total-x.paid)>0).sort((a,b)=>b.date.localeCompare(a.date));
 const amount=(method:'efectivo'|'yape')=>fmt(a6.filter(e=>e.method===method).reduce((n,e)=>n+e.amount,0));
 return <section className="card">
  <div className="section-head"><div><h2>Notas A6 y cuentas por cobrar</h2>
  <p>Los cobros A6 ya se suman a Caja. En los campos manuales anota solo lo que no registraste desde A6. El dinero por cobrar no suma.</p></div>
  <button className="text-button" disabled={busy||refreshing} onClick={async()=>{setRefreshing(true);try{await refresh()}finally{setRefreshing(false)}}}>{refreshing?'Actualizando…':'Actualizar'}</button></div>
  <p><b>{date}:</b> Efectivo {amount('efectivo')} · Yape {amount('yape')} · {a6.length} cobro(s)</p>
  <h3>Por cobrar: {fmt(debts.reduce((n,x)=>n+round(x.total-x.paid),0))}</h3>
  {!debts.length&&<p>No hay notas A6 por cobrar.</p>}
  {debts.map(d=><div key={d.id} className="reminder-row">
   <div><b>{d.customer||'Cliente'}</b><small>{d.date} · Nota {fmt(d.total)} · Abonado {fmt(d.paid)}</small></div>
   <strong>{fmt(round(d.total-d.paid))}</strong>
   <button className="text-button" onClick={async()=>{try{await navigator.clipboard.writeText(d.id);setMessage('Referencia copiada. Pégala en Registrar cobro, en Notas A6.')}catch{setMessage('No se pudo copiar. Referencia: '+d.id)}}}>Copiar referencia</button>
  </div>)}
  <p role="status">{message}</p>
 </section>;
}
