/* Shared reference data only. No logbook or assessment data is transmitted. */
const vdgsSync = (() => {
  const url='https://raw.githubusercontent.com/LemckertD/aircraft-marshalling-history/main/vdgs-systems.json';
  const editUrl='https://github.com/LemckertD/aircraft-marshalling-history/edit/main/vdgs-systems.json';
  // New reference-cache key avoids comparing older cached v7 snapshots that omitted buffer metadata.
  const key='amh-vdgs-central-v2';
  const codes=new Set(['t23','t24','hw','agnis','none','unknown']);
  const parkingCodes=new Set(['selfparking','marshaller']);
  let current=null, pending=null, checkedAt=0, message='Nog niet gecontroleerd';
  function validate(x){
    if(!x||x.schemaVersion!==1||!Number.isSafeInteger(x.version)||x.version<1||
      typeof x.updatedAt!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.updatedAt)||
      !x.systems||typeof x.systems!=='object'||Array.isArray(x.systems))throw Error('Ongeldige database');
    const entries=Object.entries(x.systems);
    if(!entries.length||entries.length>5000||entries.some(([g,v])=>!(/^[A-Z]{1,3}\d{1,3}[A-Z]?$/.test(g))||!codes.has(v)))throw Error('Ongeldige koppelingen');
    // The optional parkingModes extension keeps the existing assessor schema compatible.
    if(x.parkingModes!==undefined&&(!x.parkingModes||typeof x.parkingModes!=='object'||Array.isArray(x.parkingModes)))throw Error('Ongeldige parkeerwijzen');
    const modes=Object.entries(x.parkingModes||{});
    if(modes.length>entries.length||modes.some(([g,v])=>!Object.hasOwn(x.systems,g)||x.systems[g]!=='none'||!parkingCodes.has(v)))throw Error('Ongeldige parkeerwijzen');
    // Optional additive metadata: older assessor versions still read systems: 'none'.
    const buffers=x.bufferPositions===undefined?[]:x.bufferPositions;
    if(!Array.isArray(buffers)||buffers.length>entries.length||new Set(buffers).size!==buffers.length||buffers.some(g=>typeof g!=='string'||!Object.hasOwn(x.systems,g)||x.systems[g]!=='none'||Object.hasOwn(x.parkingModes||{},g)))throw Error('Ongeldige bufferposities');
    return {schemaVersion:1,version:x.version,updatedAt:x.updatedAt,systems:Object.fromEntries(entries.sort(([a],[b])=>a.localeCompare(b))),parkingModes:Object.fromEntries(modes.sort(([a],[b])=>a.localeCompare(b))),bufferPositions:buffers.slice().sort((a,b)=>a.localeCompare(b))};
  }
  try{const cached=localStorage.getItem(key);if(cached){current=validate(JSON.parse(cached));message='Laatst opgeslagen database';}}catch{}
  const notify=()=>document.dispatchEvent(new Event('vdgs-sync'));
  const info=()=>current?'Database v'+current.version+' · '+current.updatedAt+' · '+message:'Ingebouwde lijst · '+message;
  function refresh(force=false){
    if(pending)return pending;
    if(!force&&Date.now()-checkedAt<60000)return Promise.resolve(false);
    checkedAt=Date.now();
    if(navigator.onLine===false){message='Offline';notify();return Promise.resolve(false)}
    message='Synchroniseren…';notify();
    pending=(async()=>{
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
      try{
        const r=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
        if(!r.ok)throw Error('HTTP '+r.status);
        const next=validate(await r.json());
        if(current&&next.version<current.version)throw Error('Oudere database');
        if(current&&next.version===current.version&&JSON.stringify(current)!==JSON.stringify(next))throw Error('Versienummer verhogen');
        current=next;
        try{localStorage.setItem(key,JSON.stringify(current));message='Gesynchroniseerd'}catch{message='Gesynchroniseerd (offline-cache niet opgeslagen)'}
        return true;
      }catch{message='Synchronisatie niet gelukt; vorige lijst behouden';return false}
      finally{clearTimeout(timeout);notify();}
    })().finally(()=>{pending=null});
    return pending;
  }
  let started=false;
  function start(){
    if(started)return;started=true;
    refresh(true);
    window.addEventListener('online',()=>refresh(true));
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
    setInterval(()=>{if(!document.hidden)refresh()},300000);
  }
  return {snapshot:()=>current,info,refresh,start,editUrl};
})();
