const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const c=require('../cloud-sync-core.js');
const fake=(id,extra={})=>({id,registration:'TEST-'+id,date:'2027-01-01',time:'',gate:'FICTIEF',...extra});
const local=(id,extra={})=>({kind:'parkings',data:c.clean('parkings',fake(id,extra))});
const cloud=(l,rev=1,deleted=false)=>({...l,rev,deleted});
test('migration unions disjoint records and never duplicates same ID',()=>{
 const a=local('a'),b=local('b');
 assert.equal(c.decide(a,null,null),'push');
 assert.equal(c.decide(null,cloud(b),null),'pull');
 assert.equal(c.decide(a,cloud(a),null),'ack');
 assert.equal(c.decide(a,cloud(local('a',{notes:'anders'})),null),'conflict');
});
test('offline new record is uploaded after restart, existing record is not re-sent',()=>{
 const a=local('a'),b=local('b'), base=cloud(a);
 const journal=JSON.parse(JSON.stringify(base));
 assert.equal(c.decide(a,base,journal),'ack');
 assert.equal(c.decide(b,null,null),'push');
 assert.equal(c.decide(local('a',{reason:'Follow-Me'}),base,journal),'push');
});
test('concurrent edits are conflicts, not last-write-wins',()=>{
 const base=cloud(local('a')),l=local('a',{notes:'offline'}),r=cloud(local('a',{notes:'andere telefoon'}),2);
 assert.equal(c.decide(l,r,base),'conflict');
 assert.equal(c.decide(c.active(base),r,base),'pull');
 assert.equal(c.decide(l,base,base),'push');
});
test('deletion creates a revisioned tombstone and restore is explicit',()=>{
 const a=local('a'),base=cloud(a),t=c.nextDoc(null,base);
 assert.equal(c.decide(null,base,base),'push');
 assert.deepEqual(t,{...base,rev:2,deleted:true});
 assert.equal(c.decide(a,t,base),'pull');
 assert.equal(c.decide(a,t,null),'conflict'); // never resurrect via import
 assert.equal(c.decide(null,t,base),'ack');
 assert.equal(c.decide(a,t,t),'push'); // explicit restore against acknowledged tombstone
 assert.deepEqual(c.nextDoc(a,t),cloud(a,3));
});
test('concurrent delete and edit is a conflict, hard delete is never inferred',()=>{
 const a=local('a'),base=cloud(a),edit=cloud(local('a',{notes:'changed'}),2);
 assert.equal(c.decide(null,edit,base),'conflict');
 assert.equal(c.decide(local('a',{notes:'changed'}),c.nextDoc(null,base),base),'conflict');
 assert.equal(c.decide(a,null,base),'missing');
});
test('GPS, images, unexpected nested payloads are not transferred',()=>{
 const record=fake('a',{latitude:52,longitude:4,coords:{latitude:52},gps:{accuracy:3},image:'abc',notes:'test',vdgsIncident:true,vdgsIssue:'VIEW BLOCKED'});
 const d=c.collect({parkings:[record],banner:{image:'x'},gps:{lat:52},theme:'indigo'}).get('parkings~a').data;
 assert.equal(d.notes,'test');assert.equal(d.vdgsIssue,'VIEW BLOCKED');assert.equal(d.vdgsIncident,true);
 for(const k of ['latitude','longitude','coords','gps','image','banner','theme'])assert.equal(Object.hasOwn(d,k),false);
 assert.throws(()=>c.clean('parkings',fake('a',{notes:{lat:52}})));
 assert.throws(()=>c.checkedRemote('parkings~a',{...cloud(local('a')),data:{...d,lat:52}}));
});
test('apply preserves all other local data, including unknown local-only fields',()=>{
 const db={parkings:[fake('a',{gps:{local:true},notes:'old'})],archive:[fake('x')],shifts:[{id:'z'}],custom:['ABC'],marshallerName:'Tester',banner:{image:'x'},aircraftMeta:{A:{photo:'x'}},vdgsOverrides:{A:'x'}};
 const original=JSON.stringify(db);
 const changed=c.applyRecord(structuredClone(db),'parkings~a',cloud(local('a',{notes:'new'}),2));
 assert.equal(changed.parkings[0].notes,'new');assert.deepEqual(changed.parkings[0].gps,{local:true});
 for(const k of Object.keys(db).filter(k=>k!=='parkings'))assert.deepEqual(changed[k],db[k]);
 assert.equal(JSON.stringify(db),original);
 const deleted=c.applyRecord(changed,'parkings~a',c.nextDoc(null,cloud(local('a'))));
 assert.equal(deleted.parkings.length,0);assert.equal(deleted.archive.length,1);
});
test('stable separate record identities for archive, shifts and dockings',()=>{
 const r=c.collect({parkings:[fake('a/b')],archive:[fake('a/b')],shifts:[{id:'a/b',duty:'Early'}]});
 assert.equal(r.size,3); assert.ok(r.has('parkings~a%2Fb'));
 assert.throws(()=>c.collect({parkings:[fake('a'),fake('a')]}));
 assert.throws(()=>c.checkedRemote('parkings~b',cloud(local('a'))));
});
test('disabled cloud integration does not touch storage, auth or network',()=>{
 const config={enabled:false,location:'europe-west4',firebase:null};
 let writes=0,reads=0;const window={amhSyncCore:c,amhFirebaseConfig:config,addEventListener(){}};
 const html={innerHTML:'',id:'',querySelectorAll:()=>[]};
 const context={window,page:'Beheer',navigator:{onLine:true},localStorage:{getItem(){reads++;return null},setItem(){writes++}},document:{getElementById(id){return id==='view'?{prepend(){}}:null},createElement(){return html},addEventListener(){}},MutationObserver:class{observe(){}},setInterval(){},esc:s=>s,console};
 vm.runInNewContext(fs.readFileSync(require.resolve('../cloud-sync.js'),'utf8'),context);
 assert.match(html.innerHTML,/nog niet ingericht/);assert.equal(writes,0);assert.equal(reads,1);
});
