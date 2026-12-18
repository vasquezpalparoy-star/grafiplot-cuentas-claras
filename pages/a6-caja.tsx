import {useState} from 'react';
import {Banknote, ClipboardList, FileText, RefreshCcw, Smartphone} from 'lucide-react';
import {fmt,round,sales,type State} from '../lib/model';
import {INICIO_CAJA,enPeriodoCaja,registrosA6} from './caja-periodo';

export function A6Caja({data,date,turno,busy,refresh}:{data:State;date:string;turno:1|2|null;busy:boolean;refresh:()=>Promise<void>}) {
 const [message,setMessage]=useState(''),[refreshing,setRefreshing]=useState(false),[scope,setScope]=useState<'fecha'|'periodo'|'todas'>('periodo');
 const historic=enPeriodoCaja(date,true);
 const all=Object.values(data.a6Receivables||{}).filter(x=>round(x.total-x.paid)>0);
 const debts=all.filter(d=>scope==='todas'||(scope==='fecha'?d.date===date:enPeriodoCaja(d.date,historic)&&d.date<=date)).sort((a,b)=>b.date.localeCompare(a.date));
 const received=sales(data,(d,s)=>d===date&&(turno===null||s===turno));
 const recent=registrosA6(data,date,turno);
 const pending=debts.reduce((n,d)=>n+round(d.total-d.paid),0);
 return <>
  <div className="cc-kpis">
   <div className="cc-kpi cc-green"><Banknote/><div><span>Efectivo recibido</span><strong>{fmt(received.by.efectivo)}</strong></div></div>
   <div className="cc-kpi cc-violet"><Smartphone/><div><span>Yape recibido</span><strong>{fmt(received.by.yape)}</strong></div></div>
   <div className="cc-kpi cc-amber"><FileText/><div><span>Por cobrar</span><strong>{fmt(pending)}</strong><small>No suma a caja · {scope==='todas'?'todas las fechas':scope==='fecha'?'fecha elegida':historic?'historial':'nuevo período'}</small></div></div>
  </div>
  <section className="card cc-a6">
   <div className="section-head"><div><h2>Últimos registros de Notas A6</h2><p>Fecha seleccionada · {turno?'Turno '+turno:'Ambos turnos'} · {recent.length} registro(s)</p></div>
    <button className="cc-control" type="button" disabled={busy||refreshing} onClick={async()=>{setRefreshing(true);try{await refresh()}finally{setRefreshing(false)}}}><RefreshCcw size={16}/>{refreshing?'Actualizando…':'Actualizar'}</button>
   </div>
   {recent.length?<div className="table-wrap"><table><thead><tr><th>Hora</th><th>Turno</th><th>Registro</th><th>Medio</th><th className="right">Monto</th></tr></thead><tbody>{recent.slice(0,12).map(e=><tr key={e.id}><td>{e.hora}</td><td>{e.shift}</td><td>{e.kind}</td><td>{e.label}</td><td className="right amount">{fmt(e.amount)}</td></tr>)}</tbody></table></div>:<div className="cc-empty"><ClipboardList size={34}/><p>Aún no hay registros de Notas A6 para esta fecha y turno.</p></div>}
   <p className="subtle">En los campos manuales anota solo cobros que no registraste desde Notas A6.</p>
  </section>
  <section className="card">
   <div className="section-head"><div><h2>Cuentas por cobrar</h2><p>Las deudas anteriores al {INICIO_CAJA.split('-').reverse().join('/')} siguen disponibles en el historial.</p></div>
    <label className="cc-filter">Mostrar <select value={scope} onChange={e=>setScope(e.target.value as typeof scope)}><option value="periodo">Período de la fecha</option><option value="fecha">Solo esta fecha</option><option value="todas">Todas las pendientes</option></select></label>
   </div>
   {!debts.length&&<p className="subtle">No hay cuentas pendientes con este filtro.</p>}
   {debts.map(d=><div key={d.id} className="reminder-row">
    <div><b>{d.customer||'Cliente'}</b><small>{d.date} · Nota {fmt(d.total)} · Abonado {fmt(d.paid)}</small></div><strong>{fmt(round(d.total-d.paid))}</strong>
    <button className="text-button" onClick={async()=>{try{await navigator.clipboard.writeText(d.id);setMessage('Referencia copiada. Pégala en Registrar cobro, en Notas A6.')}catch{setMessage('No se pudo copiar. Referencia: '+d.id)}}}>Copiar referencia</button>
   </div>)}
   <p role="status">{message}</p>
  </section>
 </>;
}
