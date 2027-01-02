const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
class E{
 constructor(){this.listeners={};this.nodes={};this.children=[];this.hidden=false;this.isConnected=true;this.value='';this.textContent='';this.dataset={};this.classList={add(){}};this.checked=false;this.open=true}
 addEventListener(n,fn){(this.listeners[n]??=[]).push(fn)}
 dispatchEvent(e){for(const fn of this.listeners[e.type]||[])fn(e);return true}
 click(){this.dispatchEvent({type:'click'})}
 querySelector(s){return this.nodes[s]||null}
 replaceChildren(...c){this.children=c;this.textContent=''}
 append(...c){this.children.push(...c)}
 setAttribute(){}
}
const doc=new E(),win=new E(),storage=new Map(),calls={n:0,clear:0,active:0,mode:'good'};
doc.hidden=false;doc.createElement=()=>new E();doc.getElementById=id=>doc.nodes['#'+id];
const timers=new Map();let seq=0;
const nav={geolocation:{watchPosition(ok,err,opts){calls.n++;calls.active++;calls.opts=opts;const id=++seq,t=setTimeout(()=>{
 if(calls.mode==='denied')err({code:1});
 else if(calls.mode!=='pending')ok({coords:{latitude:calls.mode==='far'?52.2:52.309127778,longitude:4.771122222,accuracy:calls.mode==='poor'?50:4},timestamp:Date.now()});
},5);timers.set(id,t);return id},clearWatch(id){if(timers.has(id)){clearTimeout(timers.get(id));timers.delete(id);calls.clear++;calls.active--}}}};
const context=vm.createContext({document:doc,window:win,navigator:nav,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},isSecureContext:true,performance,Date,Map,Math,setTimeout:(fn,ms)=>setTimeout(fn,ms>=10000?40:ms),clearTimeout,Event:class{constructor(type){this.type=type}}});
vm.runInContext(fs.readFileSync('gps-vop.js','utf8')+'\nglobalThis.g=gpsVop;',context);
const g=context.g, allowed=v=>/^[DF]\d+$/.test(v);
const points=g.references({elements:[
{type:'node',tags:{aeroway:'gate',ref:'F8'},lon:4.771122222,lat:52.309127778},
{type:'node',tags:{aeroway:'parking_position',ref:'F7'},lon:4.772,lat:52.3094},
{type:'node',tags:{aeroway:'parking_position',ref:'D44'},lon:4.773,lat:52.3095}
]}, {D44:[4.771122222,52.309127778],D45:[4.7719,52.3091],D2:[4.71,52.31]}, {D47:[4.7715,52.31]}, allowed);
assert.equal(points.length,5);assert(!points.some(p=>p.gate==='F8'));assert.equal(points.find(p=>p.gate==='D44').source,'LVNL');
assert.equal(g.analyse({latitude:52.309127778,longitude:4.771122222,accuracy:4},points).candidates[0].gate,'D44');
assert.equal(g.analyse({latitude:52.309127778,longitude:4.771122222,accuracy:40},points).candidates.length,0);
assert.equal(g.analyse({latitude:0,longitude:0,accuracy:4},points).candidates.length,0);
assert.equal(g.analyse({latitude:0,longitude:0,accuracy:NaN},points),null);
const setting=new E(),checkbox=new E(),test=new E(),details=new E(),output=new E();
Object.assign(setting.nodes,{'#gpsVopEnabled':checkbox,'#gpsVopTest':test,'#gpsVopDiagnosis':details,'#gpsVopTestResult':output});doc.nodes['#gpsVopSettings']=setting;
g.bindSettings(()=>points);
function makeForm(){const f=new E(),gate=new E(),date=new E(),field=new E(),status=new E(),retry=new E(),box=new E();f.elements={gate,date};f.nodes['#gpsVopField']=field;Object.assign(field.nodes,{'#gpsVopStatus':status,'#gpsVopRetry':retry,'#gpsVopSuggestions':box});return {f,gate,date,field,status,retry,box}}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 let {f,gate,date,field,status,retry,box}=makeForm(),isCurrent=true;
 g.mountDocking(f,()=>isCurrent,()=>points);assert.equal(calls.n,0);assert(field.hidden);
 checkbox.checked=true;checkbox.dispatchEvent({type:'change'});assert.equal(storage.get('amh-gps-vop-v1'),'1');assert.equal(calls.n,0);
 g.mountDocking(f,()=>isCurrent,()=>points);await pause(15);
 assert.equal(gate.value,'');assert.equal(calls.active,0);assert.equal(calls.opts.enableHighAccuracy,true);assert.match(status.textContent,/± 4 m/);
 assert.equal(box.children[1].children[0].children[0].textContent,'D44');assert(box.children[1].children.length<=3);
 let gateEvents=0;gate.addEventListener('change',()=>gateEvents++);
 box.children[1].children[0].click();assert.equal(gate.value,'D44');assert.equal(gateEvents,1);assert(box.hidden);
 gate.value='F7';gate.dispatchEvent({type:'input'});assert.equal(gate.value,'F7');
 isCurrent=false;date.dispatchEvent({type:'change'});assert(field.hidden);
 isCurrent=true;date.dispatchEvent({type:'change'});assert(!field.hidden);
 calls.mode='denied';retry.click();await pause(15);assert.match(status.textContent,/geweigerd/);assert.equal(gate.value,'F7');
 calls.mode='poor';retry.click();await pause(60);assert.match(status.textContent,/te onnauwkeurig/);assert(box.hidden);assert.equal(calls.active,0);
 calls.mode='far';retry.click();await pause(20);assert.match(status.textContent,/geen bekend kaartpunt/);assert(box.hidden);
 calls.mode='pending';retry.click();assert.equal(calls.active,1);g.stop();assert.equal(calls.active,0);
 calls.mode='good';test.click();await pause(20);assert.match(output.children[0].textContent,/GPS ± 4 m/);assert.match(output.children[1].children[0].textContent,/D44.*LVNL/);assert.equal(calls.active,0);
 assert.equal(storage.size,1);checkbox.checked=false;checkbox.dispatchEvent({type:'change'});assert.equal(storage.get('amh-gps-vop-v1'),'0');
 console.log('PASS: location matching, local map source priority, gate-only exclusion, opt-in, no location persisted, explicit confirmation, historical dates, manual entry, denied, poor, out-of-range, cancellation, diagnosis, settings.');
})().catch(e=>{console.error(e);process.exit(1)});
