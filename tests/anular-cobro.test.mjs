import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const url=(p,replace=(x)=>x)=>'data:text/javascript;base64,'+Buffer.from(replace(ts.transpileModule(readFileSync(new URL(p,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText)).toString('base64');
const modelUrl=url('../lib/model.ts');
const {emptyState,sales,cashExpected}=await import(modelUrl);
const {anularCobro}=await import(url('../pages/anular-cobro.ts',x=>x.replace("'../lib/model'",JSON.stringify(modelUrl))));
const day='2026-12-18', at=day+'T14:00:00Z';
const build=(method='efectivo')=>{
 const d=emptyState();d.entries.push({id:'p',date:day,shift:1,kind:'venta',amount:8,method,concept:'Pago ficticio',sourceId:'a6:p'});
 d.a6Events={p:{type:'cobro',amount:8,method,at,debtId:'d'}};
 d.a6Receivables={d:{id:'d',date:day,customer:'Prueba',total:22,paid:8}};
 return d;
};
for(const method of ['efectivo','yape'])test('Anula '+method+' sin borrar el evento ni perder el saldo',()=>{
 const s=build(method);
 const next=anularCobro(s,'p','Prueba',at,'audit-1');
 assert.equal(sales(next,()=>true).total,0);
 if(method==='efectivo')assert.equal(cashExpected(next,day,1),0);
 assert.equal(next.a6Receivables.d.paid,0);
 assert.equal(s.a6Receivables.d.paid,8);
 assert.deepEqual(next.a6Events,s.a6Events);
 assert.equal(next.audit[0].note,'Prueba');
 assert.throws(()=>anularCobro(next,'p','doble',at,'audit-2'),/Ya anulado/);
});
test('Protege cierres, importaciones y cobros automáticos',()=>{
 const s=build();
 s.shifts=[{date:day,shift:1,opening:0,counted:8,closed:false,explanation:''}];
 assert.throws(()=>anularCobro(s,'p','prueba',at,'a'),/cierre/);
 s.shifts=[];s.entries[0].yapeId='yape-prueba';
 assert.throws(()=>anularCobro(s,'p','prueba',at,'a'),/vinculado/);
 s.entries[0].yapeId=undefined;s.entries[0].sourceId='cash-close:'+day+':1';
 assert.throws(()=>anularCobro(s,'p','prueba',at,'a'),/calcula/);
});
