import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {todayLima} from '../../lib/model';
import {clockRuns,formatMinutes,pendingExitWorkers,type ClockMark} from '../../lib/clock-hours';
import './style.css';
const base='https://gyvztqpvgtinxoqhyfbw.supabase.co/rest/v1/rpc/grafiplot_worker_';
const apiKey='sb_publishable_m5tDCWoaiu-xP-lezwd3Lg_rlUfq118';
type Status={authorized:boolean;workers?:{id:string;name:string}[];shifts?:{shift:number;opening:number|null;counted:number|null}[];attendance?:ClockMark[];pinWorkers?:string[]};
const makeToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
function deviceToken(){let raw=localStorage.getItem('grafiplot-worker-phone');try{const old=JSON.parse(raw||'null');if(old?.token)raw=old.token}catch{}if(!raw||!/^[a-f0-9]{64}$/.test(raw)){raw=makeToken();localStorage.setItem('grafiplot-worker-phone',raw)}return raw}
async function rpc(method:string,body:object,access?:string){
 const response=await fetch(base+method,{method:'POST',headers:{apikey:apiKey,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},body:JSON.stringify(body),cache:'no-store'});
 const value=await response.json();if(!response.ok){const detail=value as {message?:string}|null;throw Error(detail?.message||'No se pudo guardar')}return value;
}
function App(){
 const [token]=useState(deviceToken),[shift,setShift]=useState(1),[status,setStatus]=useState<Status>({authorized:false});
 const [section,setSection]=useState('asistencia'),[worker,setWorker]=useState(''),[opening,setOpening]=useState(''),[counted,setCounted]=useState('');
 const [concept,setConcept]=useState(''),[amount,setAmount]=useState(''),[method,setMethod]=useState('efectivo');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const pinDialog=useRef<HTMLDialogElement>(null);
 const [pinEvent,setPinEvent]=useState<'entrada'|'salida'>('entrada');
 const [pin,setPin]=useState(''),[pinError,setPinError]=useState('');
 const closeDialog=useRef<HTMLDialogElement>(null);
 const [pendingExits,setPendingExits]=useState<string[]>([]);
 const [pending,setPending]=useState<{id:string;label:string}[]>([]);
 const admin=new URLSearchParams(location.search).has('activar');
 async function refresh(quiet=false){try{const s=await rpc('status',{p_token:token}) as Status;setStatus(s);setWorker(w=>s.workers?.some(x=>x.id===w)?w:'');if(!s.authorized)await rpc('register',{p_token:token});if(!quiet)setError('')}catch(e){if(!quiet)setError('No se pudo actualizar la pantalla. Comprueba tu conexión y vuelve a intentarlo.')}}
 useEffect(()=>{void refresh();const t=setInterval(()=>void refresh(true),15000);return()=>clearInterval(t)},[]);
 function adminToken(){try{return JSON.parse(localStorage.getItem('grafiplot-pages-session')||'{}').access_token||''}catch{return ''}}
 async function requests(){try{setError('');setPending(await rpc('pending',{},adminToken()) as {id:string;label:string}[])}catch(e){setError('Inicia sesión como administrador en este navegador para aprobar el teléfono.')}}
 useEffect(()=>{if(admin)void requests()},[admin]);
 async function approve(id:string){try{setBusy(true);await rpc('approve',{p_device_hash:id},adminToken());setNotice('Celular autorizado');await requests()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function send(action:string,payload:object){
  setBusy(true);setError('');setNotice('');
  try{
   const result=await rpc('action',{p_token:token,p_action:action,p_payload:{date:todayLima(),shift,...payload}}) as {pinError?:string}|null;
   if(result?.pinError){if(pinDialog.current?.open)setPinError(result.pinError);else setError(result.pinError);void refresh(true);return false;}
   setNotice('Guardado correctamente en el sistema');
   if(action==='gasto'){setConcept('');setAmount('')}
   await refresh(true);return true;
  }catch(e){const msg=(e as Error).message;if(pinDialog.current?.open)setPinError(msg);else setError(msg);return false;}finally{setBusy(false)}
 }
 function mark(event:'entrada'|'salida'){
  if(!worker||busy)return;
  if(!status.pinWorkers?.includes(worker)){void send('asistencia',{workerId:worker,event});return;}
  setPinEvent(event);setPin('');setPinError('');pinDialog.current?.showModal();
 }
 async function confirmPin(){
  if(!/^\d{4}$/.test(pin)||busy)return;
  setPinError('');const ok=await send('asistencia',{workerId:worker,event:pinEvent,pin});setPin('');
  if(ok)pinDialog.current?.close();
 }
 async function close(confirmed=false){
  if(busy||counted===''||!Number.isFinite(Number(counted))||Number(counted)<0)return;
  setBusy(true);setError('');setNotice('');
  try{
   if(!confirmed){
    const current=await rpc('status',{p_token:token}) as Status;
    if(!current.authorized)throw Error('Este celular ya no está autorizado.');
    setStatus(current);
    const missing=pendingExitWorkers(current.attendance||[],shift);
    if(missing.length){
     setPendingExits(missing.map(id=>current.workers?.find(w=>w.id===id)?.name||'Trabajador archivado'));
     closeDialog.current?.showModal();
     return;
    }
   }
   await rpc('submit',{p_token:token,p_report:{date:todayLima(),shift,counted:Number(counted)}});
   closeDialog.current?.close();
   setNotice('Cierre registrado correctamente');setCounted('');await refresh(true);
  }catch(e){closeDialog.current?.close();setError((e as Error).message)}finally{setBusy(false)}
 }
 const sh=status.shifts?.find(x=>x.shift===shift);
 const marks=status.attendance?.filter(x=>x.workerId===worker&&x.shift===shift)||[];
 const run=clockRuns(marks,todayLima())[0];
 const entered=marks.some(x=>x.event==='entrada'),left=marks.some(x=>x.event==='salida');
 return <main><header><span className="brand">Grafiplot Local</span><h1>{admin?'Autorizar celular del local':'Celular del personal'}</h1><p>{todayLima()}</p></header>
 {error&&<div className="error" role="alert">{error}</div>}{notice&&<div className="success" role="status">{notice}</div>}
 {admin?<section><h2>Solicitudes de celulares</h2><button onClick={()=>void requests()}>Actualizar</button>{pending.length===0?<p>No hay solicitudes pendientes.</p>:pending.map(d=><p key={d.id}>{d.label}<button disabled={busy} onClick={()=>void approve(d.id)}>Autorizar celular</button></p>)}<p>Por seguridad, aprobar un nuevo celular reemplaza la autorización anterior.</p></section>
 :!status.authorized?<section><h2>Esperando autorización</h2><p>No necesitas código ni contraseña. El administrador autoriza este celular una sola vez desde el sistema.</p><button onClick={()=>void refresh()}>Comprobar autorización</button><p>Administrador: abre trabajador.html?activar=1 en tu navegador donde iniciaste sesión.</p></section>
 :<><section className="work-pickers"><label>Trabajador<select value={worker} disabled={busy} onChange={e=>setWorker(e.target.value)}><option value="">Seleccionar nombre</option>{status.workers?.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
 <label>Turno<select value={shift} disabled={busy} onChange={e=>{setShift(Number(e.target.value));setOpening('');setCounted('')}}><option value={1}>Turno 1 · Mañana</option><option value={2}>Turno 2 · Tarde</option></select></label></section>
 <nav className="tabs work-tabs" aria-label="Registro del local">{['asistencia','gastos','caja'].map(x=><button key={x} aria-pressed={section===x} className={section===x?'active':''} onClick={()=>setSection(x)}>{x==='gastos'?'Anotar gasto':x==='caja'?'Cierre de turno':'Asistencia'}</button>)}</nav>
 {section==='asistencia'&&<section><h2>Asistencia</h2>{!status.workers?.length?<p>El administrador debe registrar al trabajador primero.</p>:<><div className="mark-buttons"><button disabled={busy||!worker||entered} onClick={()=>mark('entrada')}>Marcar entrada</button><button className="mark-exit" disabled={busy||!worker||!entered||left} onClick={()=>mark('salida')}>Marcar salida</button></div>
 {!worker?<p className="help">Selecciona tu nombre para marcar.</p>:<div className="work-hours" aria-live="polite"><span>Entrada: <strong>{run?.entry?.time??'—'}</strong></span><span>Salida: <strong>{run?.exit?.time??'—'}</strong></span><strong>{run?.minutes!=null?'Horas trabajadas: '+formatMinutes(run.minutes):entered?'Salida pendiente':'Aún no hay marcaciones'}</strong></div>}</>}</section>}
 {section==='gastos'&&<section><h2>Anotar gasto</h2><label>Descripción<input value={concept} onChange={e=>setConcept(e.target.value)} maxLength={160}/></label><label>Monto S/<input type="number" inputMode="decimal" step="0.01" min="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Forma de pago<select value={method} onChange={e=>setMethod(e.target.value)}><option value="efectivo">Efectivo</option><option value="yape">Yape</option><option value="transferencia">Transferencia</option></select></label><button disabled={busy||concept.trim().length<3||Number(amount)<=0} onClick={()=>void send('gasto',{id:crypto.randomUUID(),concept,amount,method})}>Guardar gasto en el sistema</button></section>}
 {section==='caja'&&<section><h2>Cierre de turno {shift}</h2><p>Caja inicial: {sh?.opening==null?'Sin registrar':'S/ '+Number(sh.opening).toFixed(2)}</p>{sh?.opening==null?<><label>Efectivo inicial<input type="number" step="0.01" min="0" value={opening} onChange={e=>setOpening(e.target.value)}/></label><button disabled={busy||opening===''} onClick={()=>void send('apertura',{opening})}>Guardar caja inicial</button></>:<><p>Caja final: {sh.counted==null?'Sin registrar':'S/ '+Number(sh.counted).toFixed(2)}</p>{sh.counted==null&&<><label>Todo el efectivo al cierre<input type="number" step="0.01" min="0" value={counted} onChange={e=>setCounted(e.target.value)}/></label><button disabled={busy||counted===''||!Number.isFinite(Number(counted))||Number(counted)<0} onClick={()=>void close()}>Registrar cierre</button></>}</>}</section>}
 </>}
 <dialog ref={pinDialog} className="close-warning pin-dialog" aria-labelledby="pin-title"
  onClose={()=>{setPin('');setPinError('')}} onCancel={e=>{if(busy)e.preventDefault()}}>
  <h2 id="pin-title">Marcar {pinEvent}</h2>
  <p>{status.workers?.find(w=>w.id===worker)?.name} · Turno {shift}</p>
  <form onSubmit={e=>{e.preventDefault();void confirmPin()}}>
   <label>Ingresa tu PIN<input autoFocus type="password" aria-label="PIN de cuatro dígitos" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} disabled={busy}/></label>
   <div className="pin-keys" aria-label="Teclado de PIN">{['1','2','3','4','5','6','7','8','9','0','Borrar'].map(key=><button type="button" key={key} disabled={busy} onClick={()=>setPin(old=>key==='Borrar'?old.slice(0,-1):(old+key).slice(0,4))}>{key}</button>)}</div>
   {pinError&&<p className="error" role="alert">{pinError}</p>}
   <button type="submit" disabled={busy||pin.length!==4}>Confirmar {pinEvent}</button>
   <button type="button" className="warning-continue" disabled={busy} onClick={()=>pinDialog.current?.close()}>Cancelar</button>
  </form>
 </dialog>
 <dialog ref={closeDialog} className="close-warning" aria-labelledby="close-warning-title">
  <div className="warning-icon" aria-hidden="true">!</div>
  <h2 id="close-warning-title">{pendingExits.length===1?'Falta marcar la salida de '+pendingExits[0]:'Faltan '+pendingExits.length+' salidas'}</h2>
  {pendingExits.length>1&&<ul>{pendingExits.map((name,i)=><li key={i}>{name}</li>)}</ul>}
  <p>Puedes cerrar caja. Las horas sin salida quedan pendientes.</p>
  <button autoFocus onClick={()=>{closeDialog.current?.close();setSection('asistencia');if(pendingExits.length===1){const match=status.workers?.find(w=>w.name===pendingExits[0]);if(match)setWorker(match.id)}}}>Volver a asistencia</button>
  <button className="warning-continue" disabled={busy} onClick={()=>void close(true)}>Continuar con el cierre</button>
 </dialog>
 <footer>GRAFIPLOT · Los registros se guardan en Supabase.</footer></main>
}
createRoot(document.getElementById('root')!).render(<App/>);
