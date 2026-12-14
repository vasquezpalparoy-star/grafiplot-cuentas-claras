import {useRef,useState} from 'react';
import {type ClockRun,elapsedMinutes,formatMinutes} from '@/lib/clock-hours';
import {type Worker} from '@/lib/model';
import {apiFetch} from './api';

export function StaffPin({workers}:{workers:Worker[]}){
 const [id,setId]=useState(''),[digits,setDigits]=useState(''),[label,setLabel]=useState(''),[busy,setBusy]=useState(false);
 async function save(e:React.FormEvent){
  e.preventDefault();if(!id||!/^\d{4}$/.test(digits)||busy)return;
  setBusy(true);setLabel('');
  try{
   const r=await apiFetch('/api/staff-pin',{method:'POST',body:JSON.stringify({worker:id,pin:digits})});
   if(!r.ok)throw Error();
   setLabel('PIN guardado. Se pedirá en el celular del local.');
  }catch{setLabel('No se pudo guardar el PIN. Comprueba que el panel esté conectado.');}
  finally{setDigits('');setBusy(false);}
 }
 return <details className="clock-week">
  <summary>Configurar PIN de trabajadores</summary>
  <form className="attendance-form" onSubmit={save}>
   <p>Configura el PIN uno por uno. El celular lo solicitará en los próximos marcajes de ese trabajador.</p>
   <label>Trabajador<select required value={id} disabled={busy} onChange={e=>{setId(e.target.value);setDigits('');setLabel('')}}><option value="">Seleccionar nombre</option>{workers.filter(w=>w.active).map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
   <label>PIN de cuatro dígitos<input type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} required value={digits} onChange={e=>setDigits(e.target.value.replace(/\D/g,''))} disabled={busy}/></label>
   <button type="submit" disabled={!id||digits.length!==4||busy}>Guardar PIN</button>
   {label&&<p role="status">{label}</p>}
  </form>
 </details>;
}

export function ExitCorrection({row,name,refresh}:{row:ClockRun;name:string;refresh:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [time,setTime]=useState(''),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
 const min=elapsedMinutes(row.entry&&{...row.entry,at:undefined},time?{workerId:row.workerId,shift:row.shift,event:'salida',time}:undefined);
 async function save(e:React.FormEvent){
  e.preventDefault();if(min===null||reason.trim().length<5||busy)return;
  setBusy(true);setError('');
  try{
   const r=await apiFetch('/api/staff-correction',{method:'POST',body:JSON.stringify({worker:row.workerId,date:row.date,shift:row.shift,time,reason})});
   if(!r.ok)throw Error();
   dialog.current?.close();setDone(true);refresh();
  }catch{setError('No se pudo guardar. La salida debe ser válida y no puede estar en el futuro.');}
  finally{setBusy(false);}
 }
 return <><button type="button" className="attendance-correct" onClick={()=>{setTime(row.exit?.time??'');setReason('');setError('');setDone(false);dialog.current?.showModal()}}>Corregir salida</button>
 {done&&<small role="status">Corrección guardada.</small>}
 <dialog className="attendance-editor" ref={dialog} aria-label="Corrección de asistencia" onCancel={e=>{if(busy)e.preventDefault()}}>
  <form className="attendance-form" onSubmit={save}>
   <h3>Corrección de asistencia</h3>
   <p><strong>{name}</strong> · {row.date} · Turno {row.shift}</p>
   <p>Entrada registrada: <strong>{row.entry?.time}</strong></p>
   <label>Salida corregida<input autoFocus required type="time" value={time} disabled={busy} onChange={e=>setTime(e.target.value)}/></label>
   <label>Motivo<textarea required minLength={5} maxLength={240} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
   {min!==null&&<p className="clock-ok">Horas trabajadas: {formatMinutes(min)}</p>}
   {error&&<p role="alert">{error}</p>}
   <div className="attendance-actions"><button type="submit" disabled={busy||min===null||reason.trim().length<5}>Guardar corrección</button><button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Cancelar</button></div>
  </form>
 </dialog></>;
}
