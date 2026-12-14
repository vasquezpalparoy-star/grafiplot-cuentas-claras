import {useEffect,useState} from 'react';
import {CalendarDays,Clock3,LogIn,LogOut} from 'lucide-react';
import {type State,periodStart,todayLima} from '@/lib/model';
import {clockRuns,formatMinutes,type ClockMark} from '@/lib/clock-hours';
import {apiFetch} from './api';
import {ExitCorrection,StaffPin} from './AttendanceAdmin';
import './hours.css';

type HoursData = {marks:ClockMark[];openShifts:number[]};
export default function HoursToday({data,date}:{data:State;date:string}){
  const [refreshCount,setRefreshCount]=useState(0);
  const since=periodStart(date,data.settings.weekStart);
  const [result,setResult]=useState<{key:string;value:HoursData|null}|null>(null);
  useEffect(()=>{
    let disposed=false, busy=false;
    async function refresh(){
      if(busy)return;busy=true;
      try{
        const r=await apiFetch('/api/clock-hours',{method:'POST',body:JSON.stringify({since,date})});
        if(!r.ok)throw Error();
        const value=await r.json() as HoursData;
        if(!disposed)setResult({key:date,value});
      }catch{if(!disposed)setResult({key:date,value:null});}
      finally{busy=false;}
    }
    const onVisible=()=>{if(document.visibilityState==='visible')void refresh();};
    void refresh();
    const timer=setInterval(onVisible,20000);
    document.addEventListener('visibilitychange',onVisible);
    return()=>{disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
  },[since,date,refreshCount]);
  const current=result?.key===date?result:null;
  const value=current?.value;
  const runs=clockRuns(value?.marks||[]);
  const day=runs.filter(r=>r.date===date).sort((a,b)=>a.shift-b.shift||(a.entry?.at||'').localeCompare(b.entry?.at||''));
  const pending=day.filter(r=>r.minutes===null).length;
  const sum=(rows:typeof runs)=>rows.reduce((n,r)=>n+(r.minutes??0),0);
  const names=new Map(data.workers.map(w=>[w.id,w.name]));
  const week=Array.from(new Set(runs.map(r=>r.workerId))).map(id=>({id,name:names.get(id)||'Trabajador archivado',minutes:sum(runs.filter(r=>r.workerId===id)),pending:runs.filter(r=>r.workerId===id&&r.minutes===null).length})).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  const open=value?.openShifts||[];
  return <section className="clock-summary" aria-label="Horas trabajadas">
    <div className="clock-head"><div><small>CONTROL DEL LOCAL · SOLO ADMINISTRACIÓN</small><h2>{date===todayLima()?'Hoy':'Resumen del día'}</h2></div><span><CalendarDays size={17}/>{date}</span></div>
    <h3>Horas trabajadas</h3>
    {!current?<p role="status">Cargando marcaciones…</p>:!value?<p role="status">No se pudieron consultar las marcaciones del celular. No se muestran horas estimadas.</p>:<>
    <div className="clock-metrics">
      <div><Clock3/><strong>{formatMinutes(sum(day))}</strong><span>Horas trabajadas</span></div>
      <div><LogIn/><strong>{day.length}</strong><span>Entradas registradas</span></div>
      <div><LogOut/><strong>{pending}</strong><span>{pending===1?'Salida pendiente':'Salidas pendientes'}</span></div>
      <div><CalendarDays/><strong>{open.length}</strong><span>{open.length===1?'Turno sin cerrar':'Turnos sin cerrar'}</span></div>
    </div>
    {day.length>0?<div className="clock-table"><table><thead><tr><th>Trabajador</th><th>Turno</th><th>Entrada</th><th>Salida</th><th>Horas trabajadas</th><th>Acción</th></tr></thead><tbody>{day.map(r=><tr key={r.workerId+':'+r.shift}><td>{names.get(r.workerId)||'Trabajador archivado'}</td><td>{r.shift}</td><td>{r.entry?.time}</td><td>{r.exit?.time??'—'}</td><td><span className={r.minutes===null?'clock-pending':'clock-ok'}>{r.minutes===null?'Salida pendiente':formatMinutes(r.minutes)}</span>{r.exit?.correctionReason&&<small className="clock-correction-note">Corregida: {r.exit.correctionReason}</small>}</td><td><ExitCorrection row={r} name={names.get(r.workerId)||'Trabajador archivado'} refresh={()=>setRefreshCount(n=>n+1)}/></td></tr>)}</tbody></table></div>:<p>No hay entradas marcadas desde el celular para este día.</p>}
    {!!open.length&&<p className="clock-pending clock-alert">Cierre pendiente: {open.map(n=>'Turno '+n).join(' y ')}.</p>}
    {week.length>0&&<details className="clock-week"><summary>Horas de esta semana hasta el día seleccionado</summary><ul>{week.map(w=><li key={w.id}><strong>{w.name}</strong><span>{formatMinutes(w.minutes)}{w.pending?' · '+w.pending+' sin salida':''}</span></li>)}</ul></details>}
    <StaffPin workers={data.workers}/>
    <p className="clock-foot">Solo se suman turnos con entrada y salida válidas. No modifica pagos ni adelantos.</p>
    </>}
  </section>;
}
