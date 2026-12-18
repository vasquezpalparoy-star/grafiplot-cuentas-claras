import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const asJs=(path)=>ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const dataModule=(js)=>'data:text/javascript;base64,'+Buffer.from(js).toString('base64');
const modelUrl=dataModule(asJs('../lib/model.ts'));
const model=await import(modelUrl);
const {INICIO_CAJA,diaAnterior,enPeriodoCaja,saldoPendiente,registrosA6}=await import(dataModule(asJs('../pages/caja-periodo.ts').replace("'../lib/model'",JSON.stringify(modelUrl))));
const fixture=()=>{
 const estado=model.emptyState();
 const anterior=diaAnterior(INICIO_CAJA);
 estado.entries=[{id:'ante',date:anterior,shift:1,kind:'venta',amount:40,method:'efectivo',concept:'Prueba anterior'},{id:'nuevo',date:INICIO_CAJA,shift:2,kind:'venta',amount:23,method:'yape',concept:'Prueba A6',sourceId:'a6:nuevo'}];
 estado.a6Receivables={vieja:{id:'vieja',date:anterior,customer:'Prueba',total:45,paid:15},nueva:{id:'nueva',date:INICIO_CAJA,customer:'Prueba',total:20,paid:0}};
 estado.a6Events={nueva:{amount:20,type:'nota',method:null,at:INICIO_CAJA+'T14:00:00Z'},nuevo:{amount:23,type:'cobro',method:'yape',at:INICIO_CAJA+'T21:00:00Z',debtId:'vieja'}};
 return estado;
};
test('La separación del nuevo período no borra ventas ni cuentas anteriores',()=>{
 const state=fixture();const before=structuredClone(state);
 assert.equal(model.sales(state,d=>enPeriodoCaja(d,false)).total,23);
 assert.equal(model.sales(state,d=>enPeriodoCaja(d,true)).total,40);
 assert.equal(saldoPendiente(state,INICIO_CAJA),20);
 assert.equal(saldoPendiente(state,'',diaAnterior(INICIO_CAJA)),30);
 assert.deepEqual(state,before);
});
test('La lista incluye cobros y deudas, con hora Lima y filtro por turno',()=>{
 const fila=registrosA6(fixture(),INICIO_CAJA,null);
 assert.deepEqual(fila.map(r=>[r.hora,r.shift,r.label,r.kind]),[['16:00',2,'Yape','Abono'],['09:00',1,'Por cobrar','Nota']]);
 assert.equal(registrosA6(fixture(),INICIO_CAJA,1).length,1);
 assert.equal(registrosA6(fixture(),diaAnterior(INICIO_CAJA),null).length,0);
});
