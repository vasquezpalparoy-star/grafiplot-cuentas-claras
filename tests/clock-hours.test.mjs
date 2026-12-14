import test from 'node:test';
import assert from 'node:assert/strict';
import {clockRuns,elapsedMinutes,formatMinutes,pendingExitWorkers} from '../lib/clock-hours.ts';
const m=(event,time,more={})=>({date:'2026-12-14',workerId:'demo',shift:1,event,time,...more});
test('8:10 to 13:25 produces exactly 5 h 15 min',()=>{
  const [run]=clockRuns([m('salida','13:25'),m('entrada','08:10')]);
  assert.equal(run.minutes,315);
  assert.equal(formatMinutes(run.minutes),'5 h 15 min');
});
test('missing exit stays pending and an exit by itself is excluded',()=>{
  assert.equal(clockRuns([m('entrada','08:10')])[0].minutes,null);
  assert.deepEqual(clockRuns([m('salida','13:25')]),[]);
  assert.equal(elapsedMinutes(m('entrada','15:00'),m('salida','07:00')),null);
});
test('does not mix workers, days or shifts',()=>{
  const runs=clockRuns([m('entrada','08:10'),m('salida','13:25',{workerId:'other'}),m('salida','15:00',{shift:2}),m('salida','13:25',{date:'2026-12-15'})]);
  assert.equal(runs.length,1);
  assert.equal(runs[0].minutes,null);
});
test('server timestamps calculate elapsed minutes over midnight when both belong to the same shift record',()=>{
  const [run]=clockRuns([m('entrada','23:40',{at:'2026-12-15T04:40:00Z'}),m('salida','00:20',{at:'2026-12-15T05:20:00Z'})]);
  assert.equal(run.minutes,40);
});

test('cash warning includes only missing departures for the chosen shift',()=>{
  const marks=[m('entrada','08:10'),m('entrada','13:00',{workerId:'B',shift:2}),m('entrada','08:00',{workerId:'C'}),m('salida','13:25',{workerId:'C'})];
  assert.deepEqual(pendingExitWorkers(marks,1),['demo']);
  assert.deepEqual(pendingExitWorkers(marks,2),['B']);
  assert.deepEqual(pendingExitWorkers([],1),[]);
});
