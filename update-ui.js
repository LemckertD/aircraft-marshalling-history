(()=>{
let reg, status='Nog niet gecontroleerd', waiting=false, applying=false, checking=false, refreshAvailable=false;
const watched=new WeakSet();
const auto=()=>localStorage.getItem('amh_auto_update')!=='0';
function paint(){
 const el=document.getElementById('amhStatus');if(el&&el.textContent!==status)el.textContent=status;
 const b=document.getElementById('amhApply');if(b)b.hidden=!(waiting||refreshAvailable);
 const c=document.getElementById('amhAuto');if(c)c.checked=auto();
 let banner=document.getElementById('amhUpdateBanner');
 if(!(waiting||refreshAvailable)&&banner)banner.remove();
 if((waiting||refreshAvailable)&&!banner){banner=document.createElement('div');banner.id='amhUpdateBanner';banner.style.cssText='position:fixed;top:0;left:0;right:0;z-index:9999;background:#FFD229;color:#071421;padding:10px;text-align:center';banner.textContent='Nieuwe versie beschikbaar ';const btn=document.createElement('button');btn.id='amhBannerApply';btn.textContent='Nu bijwerken';banner.append(btn);document.body.append(banner)}
}
function ready(){
 waiting=!!reg?.waiting;
 if(refreshAvailable||waiting)status='Nieuwe versie beschikbaar.';
 else if(reg?.installing)status='Update wordt gedownload…';
 else status='Geen update beschikbaar.';
 paint();
}
function watch(w){
 if(!w||watched.has(w))return;
 watched.add(w);
 w.addEventListener('statechange',()=>{
   if(w.state==='redundant'&&!reg?.waiting&&!refreshAvailable){status='Download mislukt. Controleer opnieuw.';paint();return}
   ready();
   if(w.state==='installed')setTimeout(ready,100);
 });
}
async function check(){
 if(!reg){status='Updatefunctie wordt gestart. Probeer zo opnieuw.';paint();return}
 if(checking)return;
 checking=true;
 try{status='Controleren…';paint();await reg.update();watch(reg.installing);ready()}
 catch{status='Geen verbinding of updatecontrole mislukt.';paint()}
 finally{checking=false}
}
function apply(){
 if(!reg?.waiting&&!refreshAvailable)return;
 if(!confirm('App nu vernieuwen? Sla een eventuele open docking eerst op.'))return;
 applying=true;
 if(reg?.waiting)reg.waiting.postMessage({type:'SKIP_WAITING'});
 else location.reload()
}
document.addEventListener('click',e=>{if(e.target.closest('#amhCheck'))check();if(e.target.closest('#amhApply,#amhBannerApply'))apply()});
document.addEventListener('change',e=>{if(e.target.id==='amhAuto'){localStorage.setItem('amh_auto_update',e.target.checked?'1':'0');if(e.target.checked)check()}});
new MutationObserver(paint).observe(document.getElementById('view'),{childList:true});
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost')){
 let hadController=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(applying){location.reload();return}if(hadController){refreshAvailable=true;ready()}hadController=true});
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>{reg=r;r.addEventListener('updatefound',()=>{watch(r.installing);ready()});watch(r.installing);ready();if(auto())check()}).catch(()=>{status='Offline-installatie niet beschikbaar.';paint()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(auto())check();else ready()}});
 window.addEventListener('online',()=>{if(auto())check()});
 setInterval(()=>{if(auto()&&!document.hidden)check()},300000)
}else{status='Open de online app voor updates.';paint()}
})();
function showDockingNote(){const w=document.getElementById('noteWrap'), t=document.getElementById('noteToggle');if(w&&t){w.hidden=false;t.hidden=true;}}
document.addEventListener('change',e=>{if(e.target.form?.id==='parking'&&((e.target.name==='event'&&e.target.value!=='Geen')||(e.target.name==='reason'&&e.target.value==='Other')))showDockingNote();});
document.addEventListener('click',e=>{if(e.target.closest('#addDockingNote')){showDockingNote();document.querySelector('#parking [name=notes]')?.focus();}});
