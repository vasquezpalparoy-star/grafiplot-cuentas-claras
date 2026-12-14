export type ClockMark = {workerId:string; shift:number; event:string; time:string; date?:string; at?:string; correctionReason?:string};
export type ClockRun = {workerId:string; shift:number; date:string; entry?:ClockMark; exit?:ClockMark; minutes:number|null};
function minuteOfDay(time:string){
  const m=/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(time);
  return m ? Number(m[1])*60+Number(m[2]) : NaN;
}
export function elapsedMinutes(entry?:ClockMark,exit?:ClockMark):number|null {
  if(!entry||!exit)return null;
  const bothTimestamps=!!(entry.at&&exit.at);
  const value=bothTimestamps?(Math.floor(Date.parse(exit.at!)/60000)-Math.floor(Date.parse(entry.at!)/60000)):minuteOfDay(exit.time)-minuteOfDay(entry.time);
  return Number.isFinite(value)&&value>=0&&value<=1440 ? Math.round(value) : null;
}
export function clockRuns(marks:ClockMark[],fallbackDate=''):ClockRun[]{
  const grouped=new Map<string,ClockRun>();
  const ordered=[...marks].sort((a,b)=>(a.at||a.time).localeCompare(b.at||b.time));
  for(const m of ordered){
    if(!m.workerId||![1,2].includes(m.shift)||!['entrada','salida'].includes(m.event))continue;
    const date=m.date||fallbackDate;
    const key=JSON.stringify([m.workerId,date,m.shift]);
    const row=grouped.get(key)||{workerId:m.workerId,shift:m.shift,date,minutes:null};
    if(m.event==='entrada'&&!row.entry)row.entry=m;
    if(m.event==='salida'&&!row.exit&&row.entry&&elapsedMinutes(row.entry,m)!==null)row.exit=m;
    grouped.set(key,row);
  }
  return [...grouped.values()].filter(r=>r.entry).map(r=>({...r,minutes:elapsedMinutes(r.entry,r.exit)}));
}
export function formatMinutes(minutes:number){
  return `${Math.floor(minutes/60)} h ${String(minutes%60).padStart(2,'0')} min`;
}

export function pendingExitWorkers(marks:ClockMark[],shift:number):string[]{
  return [...new Set(clockRuns(marks.filter(m=>m.shift===shift)).filter(r=>r.minutes===null).map(r=>r.workerId))];
}
