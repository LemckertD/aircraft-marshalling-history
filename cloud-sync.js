/* Logbook integration. Kept out of app.js; core local storage remains authoritative.
   A separate journal records acknowledged remote revisions, never pending secrets. */
(()=>{
'use strict';
const core=window.amhSyncCore, cfg=window.amhFirebaseConfig;
const PREF='amh-cloud-sync-v1', JOURNAL='amh-cloud-journal-v1';
const configured=cfg?.enabled===true&&cfg.location==='europe-west4'&&cfg.firebase?.apiKey&&cfg.firebase.projectId&&cfg.firebase.authDomain;
let prefs={};try{prefs=JSON.parse(localStorage.getItem(PREF)||'{}')||{}}catch{}
let sdkPromise;
let auth, authSDK, fsSDK, firestore, user, unsubscribe, authUnsubscribe;
let remote=new Map(), baseline=new Map(), conflicts=new Map(), received=false, busy=false, loading=false, stopped=false, retryAt=0, last='', status='Niet verbonden', remoteChanged=false;
let generation=0, timer, lastLocal='', cachedPanelSignature='', session=0, journalDB;
const panelId='amhCloudPanel';
const persistPrefs=next=>{localStorage.setItem(PREF,JSON.stringify(next));prefs=next};
const scope=()=>cfg.firebase.projectId+':'+user.uid;
const active=()=>Boolean(configured&&prefs.enabled&&!prefs.mergeOnResume&&user&&prefs.binding===scope()&&!stopped);
const setStatus=s=>{status=s;paint()};
const errorText=e=>e?.code==='permission-denied'?'Geen toegang. Laat je Firebase UID door de beheerder toelaten.':e?.code==='resource-exhausted'?'Gratis limiet bereikt. Lokale gegevens blijven beschikbaar.':e?.code==='unavailable'?'Geen cloudverbinding. Lokale gegevens blijven beschikbaar.':'Synchronisatie gepauzeerd wegens een fout. Je lokale gegevens blijven beschikbaar.';
function openJournal(){
 if(journalDB)return Promise.resolve(journalDB);
 return new Promise((ok,no)=>{
   const req=indexedDB.open(JOURNAL,1);
   req.onupgradeneeded=()=>req.result.createObjectStore('baseline');
   req.onerror=()=>no(req.error);req.onsuccess=()=>{journalDB=req.result;ok(journalDB)};
 });
}
async function loadJournal(name){
 const d=await openJournal();
 return new Promise((ok,no)=>{
   const r=d.transaction('baseline').objectStore('baseline').get(name);
   r.onsuccess=()=>ok(new Map(r.result||[]));r.onerror=()=>no(r.error);
 });
}
async function storeJournal(name,map){
 const d=await openJournal();
 return new Promise((ok,no)=>{
   const t=d.transaction('baseline','readwrite');
   t.objectStore('baseline').put([...map],name);
   t.oncomplete=ok;t.onerror=()=>no(t.error);t.onabort=()=>no(t.error||Error('Opslag mislukt'));
 });
}
function readLocal(){
 const raw=localStorage.getItem(key);
 if(!raw)throw Error('Geen opgeslagen lokaal logboek.');
 const saved=JSON.parse(raw);
 const records=core.collect(saved);
 // Unsaved changes (e.g. after quota errors) must never be replaced remotely.
 if(!core.eq([...records],[...core.collect(db)]))throw Error('Lokale invoer nog niet opgeslagen of ander tabblad actief.');
 return {raw,records};
}
function canPull(){
 return !onboardingPending&&!editing&&page!=='Archive'&&!restoreBackupBusy;
}
function applyLocal(k,record){return applyBatch([[k,record]])}
function applyBatch(entries){
 if(!canPull())return false;
 const snapshot=readLocal();
 const next=JSON.parse(JSON.stringify(db));
 for(const [k,record] of entries)core.applyRecord(next,k,record);
 next.legacyImportComplete=true;
 // Never overwrite another browser tab's last saved logbook.
 if(localStorage.getItem(key)!==snapshot.raw)throw Error('Lokaal logboek gewijzigd.');
 localStorage.setItem(key,JSON.stringify(next));db=next;
 // Don't destroy an in-progress docking form or settings editor.
 if(['Home','Historie','Collection','Dashboard','Map'].includes(page)&&!document.activeElement?.matches('input,textarea,select'))render();
 return true;
}
function initSDK(){
 if(auth)return Promise.resolve();
 if(!sdkPromise)sdkPromise=loadSDK().catch(e=>{sdkPromise=null;throw e});
 return sdkPromise;
}
async function loadSDK(){
 if(!configured)throw Error('Cloud is niet ingericht.');
 // Imported only after explicit account consent (or resumption of previously granted consent).
 const url='https://www.gstatic.com/firebasejs/11.10.0/';
 const [appSDK,a,f]=await Promise.all([import(url+'firebase-app.js'),import(url+'firebase-auth.js'),import(url+'firebase-firestore.js')]);
 const app=appSDK.initializeApp(cfg.firebase,'amh-cloud');
 authSDK=a; fsSDK=f;
 auth=a.getAuth(app);
 await a.setPersistence(auth,a.browserLocalPersistence);
 firestore=f.getFirestore(app); // memory cache only; offline queue is the existing local logbook + IDB baseline
 authUnsubscribe=a.onAuthStateChanged(auth,async account=>{
   user=account;
   if(!account){detach();setStatus('Niet verbonden');return}
   if(prefs.binding&&prefs.binding!==scope()){
     detach();setStatus('Dit lokale logboek is aan een ander account gekoppeld. Wissel niet van account in dit browserprofiel.');
     return;
   }
   if(active())await attach();
   else {setStatus('Ingelogd · synchronisatie uit');paint()}
 });
}
function detach(){
 session++;unsubscribe?.();unsubscribe=null;received=false;remote=new Map();conflicts=new Map();generation++;
}
async function attach(){
 if(!active()||unsubscribe||loading)return;
 if(!navigator.locks){setStatus('Deze browser ondersteunt geen veilige synchronisatievergrendeling. Gebruik een actuele browser.');return}
 loading=true;const cur=++session;
 try{
   baseline=await loadJournal(scope());
   if(!active()||cur!==session)return;
   setStatus('Verbinden met persoonlijke database…');
   unsubscribe=fsSDK.onSnapshot(fsSDK.collection(firestore,'users',user.uid,'records'),{includeMetadataChanges:true},snap=>{
     if(cur!==session||!active()||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
     try{
       const next=new Map();for(const d of snap.docs)next.set(d.id,core.checkedRemote(d.id,d.data()));
       remote=next;received=true;remoteChanged=true;generation++;retryAt=0;schedule();
     }catch{stopped=true;detach();setStatus('Onbekend cloudrecord. Synchronisatie gestopt; lokale data ongewijzigd.')}
   },e=>{detach();retryAt=e?.code==='permission-denied'?Infinity:Date.now()+30000;setStatus(errorText(e))});
 }catch(e){setStatus(errorText(e));retryAt=Date.now()+30000}
 finally{loading=false}
}
function schedule(){
 clearTimeout(timer);timer=setTimeout(()=>cycle(),350);
}
async function put(k,local,expected,uid){
 const ref=fsSDK.doc(firestore,'users',uid,'records',k);
 return fsSDK.runTransaction(firestore,async tx=>{
   if(!active()||user.uid!==uid)throw Error('Synchronisatie uit');
   const snap=await tx.get(ref);
   const current=snap.exists()?core.checkedRemote(k,snap.data()):null;
   if(!active()||user.uid!==uid)throw Error('Synchronisatie uit');
   if(!core.eq(current,expected||null))return {race:true};
   const next=core.nextDoc(local,current);
   tx.set(ref,next);
   return {next};
 },{maxAttempts:3});
}
async function ack(k,r){
 if(r)baseline.set(k,r);else baseline.delete(k);
 await storeJournal(scope(),baseline);
}
async function cycle(){
 if(!active()||busy||!received||!navigator.onLine||Date.now()<retryAt)return;
 busy=true;const cur=session;let deferred=false,writes=0,journalDirty=false;
 try{
  await navigator.locks.request('amh-cloud-logbook',{ifAvailable:true},async lock=>{
   if(!lock){setStatus('Synchronisatie actief in een ander tabblad.');return}
   if(cur!==session||!active())return;
   const snapshot=readLocal(), startGeneration=generation, journalKey=scope();
   // An account's journal is read again under the lock, so another tab cannot use a stale revision.
   baseline=await loadJournal(journalKey);
   if(cur!==session||!active())return;
   const ids=new Set([...snapshot.records.keys(),...remote.keys(),...baseline.keys()]);
   conflicts=new Map();const pulls=[];
   for(const k of ids){
     if(cur!==session||!active())return;
     const l=snapshot.records.get(k)||null,r=remote.get(k)||null,b=baseline.get(k)||null;
     if(r&&b&&r.rev<b.rev){deferred=true;continue}
     const action=core.decide(l,r,b);
     if(action==='ack'){
       if(!core.eq(r,b)){if(r)baseline.set(k,r);else baseline.delete(k);journalDirty=true}
       continue;
     }
     if(action==='missing'||action==='conflict'){conflicts.set(k,{local:l,remote:r,base:b,missing:action==='missing'});continue}
     if(action==='pull'){
       if(!canPull()){deferred=true;continue}
       pulls.push([k,r,l]);
       continue;
     }
     if(action==='push'){
       if(writes>=30){deferred=true;continue}
       // Re-read before uploading: don't upload a stale snapshot after a local change.
       if(!core.eq(readLocal().records.get(k)||null,l)){deferred=true;continue}
       const out=await put(k,l,r,user.uid);writes++;
       if(out.race){deferred=true;continue}
       if(cur!==session||!active())return;
       remote.set(k,out.next);baseline.set(k,out.next);journalDirty=true;
       // Commit each acknowledged write immediately (offers idempotent crash recovery).
       await storeJournal(journalKey,baseline);journalDirty=false;
     }
   }
   if(pulls.length&&cur===session&&active()){
      const current=readLocal();
      const safePulls=pulls.filter(([k,r,l])=>core.eq(current.records.get(k)||null,l)&&core.eq(remote.get(k)||null,r));
      if(safePulls.length!==pulls.length)deferred=true;
      if(safePulls.length&&applyBatch(safePulls)){
        for(const [k,r] of safePulls)baseline.set(k,r);
        journalDirty=true;
      }else if(safePulls.length)deferred=true;
   }
   if(cur!==session||!active())return;
   if(journalDirty)await storeJournal(journalKey,baseline);
   lastLocal=snapshot.raw;remoteChanged=deferred||generation!==startGeneration;
   last=new Date().toLocaleString('nl-NL');
   if(conflicts.size)setStatus(conflicts.size+' record(s) vragen je aandacht.');
   else if(deferred)setStatus('Synchronisatie in behandeling. Sluit een open bewerking of wacht even.');
   else setStatus('Alles gesynchroniseerd');
  });
 }catch(e){retryAt=Date.now()+30000;remoteChanged=true;setStatus(errorText(e))}
 finally{busy=false;paint()}
}
async function login(){
 if(loading||busy||!configured)return;
 if(!confirm('Doorgaan naar Google-inloggen? Je accountgegevens worden met Firebase verwerkt. Je logboek wordt nog niet verstuurd.'))return;
 try{
   await initSDK();
   const provider=new authSDK.GoogleAuthProvider();
   provider.setCustomParameters({prompt:'select_account'});
   await authSDK.signInWithPopup(auth,provider);
 }catch(e){setStatus(e?.code==='auth/popup-blocked'?'Sta pop-ups toe en probeer opnieuw in Chrome of Safari.':'Inloggen niet gelukt. Probeer opnieuw.')}
}
async function enable(){
 if(!user||busy||loading||!configured)return;
 if(prefs.binding&&prefs.binding!==scope()){setStatus('Verkeerd account voor dit lokale logboek.');return}
 if(!confirm('Synchronisatie aanzetten voor dit Google-account? Dockings, storingen, archiefregistraties en diensten, inclusief opmerkingen, worden met jouw persoonlijke cloud samengevoegd. GPS-coördinaten, foto’s en persoonlijke instellingen blijven lokaal. Maak eerst een JSON-back-up en gebruik alleen gegevens waarvoor cloudopslag is toegestaan.'))return;
 try{
   // Persist the already-imported legacy data once, preventing resurrection after deletion.
   if(!localStorage.getItem(key))throw Error('Geen logboek');
   readLocal();await openJournal();
   const before=db;db={...db,legacyImportComplete:true};if(!save()){db=before;throw Error('Opslaan mislukt');}
   if(prefs.mergeOnResume)await storeJournal(scope(),new Map());
   persistPrefs({...prefs,binding:scope(),enabled:true,mergeOnResume:false});
   stopped=false;retryAt=0;await attach();schedule();
 }catch(e){setStatus('Lokale opslag niet beschikbaar of gegevens ongeschikt. Maak een back-up.')}
}
function pause(){
 try{persistPrefs({...prefs,enabled:false})}catch{}
 stopped=true;detach();setStatus('Synchronisatie uit · lokaal logboek behouden.');
}
async function logout(){
 if(busy||loading)return;
 if(!confirm('Uitloggen? Je lokale logboek blijft op dit apparaat staan. Gebruik dit niet als gedeeld browserprofiel.'))return;
 pause();try{await authSDK.signOut(auth);user=null;paint()}catch{setStatus('Uitloggen mislukt. Synchronisatie blijft uit.')}
}
async function resolve(k,choice){
 if(!active()||busy||!received||!navigator.onLine)return;
 const item=conflicts.get(k);if(!item||item.missing)return;
 if(!confirm(choice==='cloud'?'Cloudversie gebruiken? De lokale versie wordt vervangen. Maak eerst een JSON-back-up als je die wilt bewaren.':'Lokale versie gebruiken? De cloudversie wordt vervangen.'))return;
 busy=true;
 try{
  await navigator.locks.request('amh-cloud-logbook',{ifAvailable:true},async lock=>{
   if(!lock||!active())return;
   const l=readLocal().records.get(k)||null,r=remote.get(k)||null;
   if(!core.eq(l,item.local)||!core.eq(r,item.remote))throw Error('Record is gewijzigd; controleer opnieuw.');
   if(choice==='cloud'){if(!r||!applyLocal(k,r))throw Error('Sluit eerst de geopende bewerking.');await ack(k,r)}
   else{
     const out=await put(k,l,r,user.uid);if(out.race)throw Error('Record gewijzigd; controleer opnieuw.');
     remote.set(k,out.next);await ack(k,out.next);
   }
   conflicts.delete(k);remoteChanged=true;
  });
 }catch{setStatus('Keuze niet opgeslagen. Controleer de actuele versies opnieuw.')}
 finally{busy=false;paint();schedule()}
}
async function restore(k){
 if(!active()||busy||!received||!navigator.onLine)return;
 const r=remote.get(k);
 if(!r?.deleted||conflicts.has(k)||!confirm('Deze verwijderde registratie herstellen?'))return;
 busy=true;
 try{
  await navigator.locks.request('amh-cloud-logbook',{ifAvailable:true},async lock=>{
   if(!lock||!active())return;
   if(readLocal().records.has(k)||!core.eq(remote.get(k),r))throw Error('Record gewijzigd');
   // Write local first: any interruption leaves a recoverable conflict, never data loss.
   if(!applyLocal(k,{...r,deleted:false}))throw Error('Sluit open bewerking');
   await ack(k,r);remoteChanged=true;
  });
 }catch{setStatus('Herstellen niet afgerond; controleer je lokale logboek.')}
 finally{busy=false;paint();schedule()}
}
const label=r=>r?([r.data.registration||'Dienst',r.data.date,r.data.gate].filter(Boolean).join(' · ')):'Verwijderd / niet lokaal';
const safe=v=>esc(String(v??''));
function markup(){
 if(!configured)return '<h2>Account &amp; synchronisatie</h2><p>Cloudsynchronisatie is voorbereid, maar nog niet ingericht. Je logboek blijft lokaal opgeslagen.</p>';
 const member=user?'<p>Account: <strong>'+safe(user.email||'Google')+'</strong></p><details><summary>Account-ID voor beheerder</summary><p style="overflow-wrap:anywhere">'+safe(user.uid)+'</p></details>':'';
 let pending='';
 for(const [k,c] of conflicts){
   pending+='<article><strong>'+safe(label(c.local||c.remote||c.base))+'</strong>'+ (c.missing?'<p>Cloudrecord ontbreekt. Geen automatische wijziging; neem contact op met de beheerder.</p>':'<details><summary>Versies vergelijken</summary><p>Lokaal</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+safe(JSON.stringify(c.local?.data||null,null,2))+'</pre><p>Cloud '+(c.remote?.deleted?'(verwijderd)':'')+'</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+safe(JSON.stringify(c.remote?.data||null,null,2))+'</pre></details><div class="actions"><button type="button" data-sync-local="'+safe(k)+'">Lokaal behouden</button><button type="button" data-sync-cloud="'+safe(k)+'">Cloud gebruiken</button></div>')+'</article>';
 }
 let trash='';for(const [k,r] of remote)if(r.deleted&&!conflicts.has(k))trash+='<article>'+safe(label(r))+' <button type="button" data-sync-restore="'+safe(k)+'">Herstellen</button></article>';
 return '<h2>Account &amp; synchronisatie</h2>'+member+'<p role="status">'+safe(navigator.onLine?status:'Offline · lokaal opgeslagen')+'</p>'+(last?'<small>Laatste controle: '+safe(last)+'</small>':'')+
   (!user?'<button type="button" data-sync-action="login">Inloggen met Google</button>':(!active()?'<button type="button" data-sync-action="enable">Synchronisatie aanzetten</button>':'<div class="actions"><button type="button" data-sync-action="now">Nu synchroniseren</button><button type="button" data-sync-action="pause">Synchronisatie uitzetten</button></div>')+'<button type="button" data-sync-action="logout">Uitloggen</button>')+
   '<p><small>Dockings, VDGS, diensten en archief. GPS, foto’s, banner, kleurthema en andere instellingen blijven lokaal. Handmatige back-ups blijven beschikbaar.</small></p>'+
   (pending?'<h3>Verschillen oplossen</h3>'+pending:'')+(trash?'<details><summary>Verwijderde registraties</summary>'+trash+'</details>':'');
}
function paint(){
 if(page!=='Beheer')return;
 const view=document.getElementById('view');if(!view)return;
 let el=document.getElementById(panelId);
 if(!el){el=document.createElement('section');el.id=panelId;view.prepend(el);cachedPanelSignature=''}
 const html=markup();
 if(html!==cachedPanelSignature){const opened=[...el.querySelectorAll('details')].map(d=>d.open);el.innerHTML=html;[...el.querySelectorAll('details')].forEach((d,i)=>{if(opened[i])d.open=true});cachedPanelSignature=html}
 for(const btn of el.querySelectorAll('button'))btn.disabled=busy||loading;
}
document.addEventListener('click',e=>{
 const b=e.target.closest('#'+panelId+' button');if(!b)return;
 const action=b.dataset.syncAction;
 if(action==='login')login();if(action==='enable')enable();if(action==='logout')logout();
 if(action==='pause')pause();if(action==='now'){retryAt=0;remoteChanged=true;if(!unsubscribe)attach();schedule()}
 if(b.dataset.syncLocal)resolve(b.dataset.syncLocal,'local');
 if(b.dataset.syncCloud)resolve(b.dataset.syncCloud,'cloud');
 if(b.dataset.syncRestore)restore(b.dataset.syncRestore);
});
// Replacement backup is not interpreted as a cloud mass-delete. Reset the baseline
// only after pausing, so resumption does a conservative merge (same-ID conflicts).
document.addEventListener('change',e=>{
 if(e.target.id!=='restoreBackup'||!configured||!prefs.binding)return;
 pause();
 try{persistPrefs({...prefs,enabled:false,mergeOnResume:true});setStatus('Cloud uit na back-upherstel. Bij inschakelen worden gegevens samengevoegd.')}
 catch{setStatus('Cloud uit. Schakel niet opnieuw in voordat de lokale opslag is hersteld.')}
},true);
window.addEventListener('storage',e=>{
 if(e.key===key||e.key===PREF){stopped=true;detach();setStatus('Een ander tabblad heeft het logboek gewijzigd. Herlaad voordat je verder synchroniseert.')}
});
new MutationObserver(paint).observe(document.getElementById('view'),{childList:true});
window.addEventListener('online',()=>{if(configured&&prefs.enabled&&!auth)initSDK().catch(()=>setStatus('Verbinding mislukt.'));if(active()){retryAt=0;attach();remoteChanged=true;schedule()}paint()});
window.addEventListener('offline',paint);
setInterval(()=>{
 if(!active()||!navigator.onLine||busy)return;
 if(!unsubscribe&&!loading&&Date.now()>=retryAt)attach();
 if(received&&(remoteChanged||lastLocal!==(localStorage.getItem(key)||'')))schedule();
},2500);
if(configured&&prefs.enabled&&navigator.onLine)initSDK().catch(()=>setStatus('Cloud niet bereikbaar. Je logboek blijft lokaal.'));
paint();
})();
