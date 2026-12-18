import {useEffect,useMemo,useState} from 'react';
import {Button} from '@/components/ui/button';
import {clockRuns,formatMinutes,type ClockMark} from '../lib/clock-hours';
import {periodStart,todayLima,type Worker} from '../lib/model';
import {apiFetch} from './api';

const plusDays=(d:string,n:number)=>{const date=new Date(d+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+n);return date.toISOString().slice(0,10)};
const readable=(d:string)=>new Intl.DateTimeFormat('es-PE',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
type Result={status:'loading'|'ready'|'error';marks:ClockMark[];week:string;attempt:number};

export function PersonalSemana({date,start,workers,onDate}:{date:string;start:number;workers:Worker[];onDate:(s:string)=>void}){
 const from=periodStart(date,start),to=plusDays(from,6),current=periodStart(todayLima(),start);
 const [worker,setWorker]=useState(''),[attempt,setAttempt]=useState(0);
 const [result,setResult]=useState<Result>({week:'',status:'loading',marks:[],attempt:-1});
 useEffect(()=>{
  let ignore=false;
  void (async()=>{
   try{
    const r=await apiFetch('/api/personal/semana',{method:'POST',body:JSON.stringify({p_from:from,p_to:to})});
    if(!r.ok)throw new Error('No se pudo consultar la semana');
    const value=await r.json() as ClockMark[];
    if(!Array.isArray(value))throw new Error('Respuesta inválida');
    if(!ignore)setResult({week:from,status:'ready',marks:value.filter(x=>x.date&&x.date>=from&&x.date<=to),attempt});
   }catch{if(!ignore)setResult({week:from,status:'error',marks:[],attempt})}
  })();
  return ()=>{ignore=true};
 },[from,to,attempt]);
 const status=result.week===from&&result.attempt===attempt?result.status:'loading';
 const runs=useMemo(()=>status==='ready'?clockRuns(result.marks):[],[status,result.marks]);
 const names=useMemo(()=>new Map(workers.map(w=>[w.id,w.name])),[workers]);
 const options=workers.filter(w=>w.active||runs.some(x=>x.workerId===w.id));
 const shown=runs.filter(x=>!worker||x.workerId===worker).sort((a,b)=>a.date.localeCompare(b.date)||a.shift-b.shift||(names.get(a.workerId)||'').localeCompare(names.get(b.workerId)||'','es'));
 const totals=new Map<string,{minutes:number;pending:number;completed:number}>();
 for(const row of shown){
  const n=totals.get(row.workerId)||{minutes:0,pending:0,completed:0};
  if(row.minutes===null)n.pending++;else{n.minutes+=row.minutes;n.completed++}
  totals.set(row.workerId,n);
 }
 const totalsRows=Array.from(totals).sort((a,b)=>(names.get(a[0])||'').localeCompare(names.get(b[0])||'','es'));
 return <section className="card">
  <div className="section-head"><div><h2>Resumen semanal de marcaciones</h2><p>{readable(from)} al {readable(to)} · Horario de Perú</p></div><Button variant="outline" disabled={status==='loading'} onClick={()=>setAttempt(n=>n+1)}>{status==='loading'?'Cargando…':'Actualizar'}</Button></div>
  <div className="cc-segments cc-turns"><button type="button" onClick={()=>onDate(plusDays(from,-7))}>Semana anterior</button><button type="button" onClick={()=>onDate(todayLima())}>Esta semana</button><button type="button" disabled={from>=current} onClick={()=>onDate(plusDays(from,7))}>Semana siguiente</button><label className="cc-filter">Trabajador <select value={worker} onChange={e=>setWorker(e.target.value)}><option value="">Todos</option>{options.map(w=><option value={w.id} key={w.id}>{w.name}</option>)}</select></label></div>
  {status==='error'&&<p role="alert">No pude cargar las marcaciones. Pulsa Actualizar; si sigue igual, vuelve a ingresar a Cuentas Claras.</p>}
  {status==='loading'&&<p role="status">Consultando marcaciones del celular…</p>}
  {status==='ready'&&(!shown.length?<p>No hay marcaciones con estos filtros.</p>:<>
   <div className="shift-list">{totalsRows.map(([id,total])=><div className="shift-row" key={id}><div><b>{names.get(id)||'Trabajador sin ficha'}</b><small>{total.completed} turno(s) completos · {total.pending} con salida pendiente</small></div><b>{formatMinutes(total.minutes)}</b></div>)}</div>
   <div className="table-wrap"><table><thead><tr><th>Fecha</th><th>Trabajador</th><th>Turno</th><th>Entrada</th><th>Salida</th><th>Horas</th></tr></thead><tbody>{shown.map(r=><tr key={JSON.stringify([r.workerId,r.date,r.shift])}><td>{readable(r.date)}</td><td>{names.get(r.workerId)||'Trabajador sin ficha'}</td><td>{r.shift}</td><td>{r.entry?.time||'—'}</td><td>{r.exit?.time||'Pendiente'}</td><td>{r.minutes===null?<span className="badge">Sin sumar</span>:formatMinutes(r.minutes)}</td></tr>)}</tbody></table></div>
  </>)}
  <p className="subtle">Solo suma turnos con entrada y salida. Este resumen no cambia tus pagos ni reemplaza la asistencia anotada para planilla.</p>
 </section>
}
