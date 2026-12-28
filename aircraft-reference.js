/* Shared aircraft reference data only: never uploads registrations, dockings or assessments. */
const aircraftReference=(()=>{
 const url='https://raw.githubusercontent.com/LemckertD/aircraft-marshalling-history/main/aircraft-reference.json';
 const key='amh-shared-aircraft-reference-v1';let table, current, pending, lastCheck=0, started=false;
 function validate(x){
  if(!x||x.schemaVersion!==1||!Number.isSafeInteger(x.version)||x.version<1||!Array.isArray(x.types)||x.types.length<1||x.types.length>1000||!x.registrationVariants||typeof x.registrationVariants!=='object'||Array.isArray(x.registrationVariants))throw Error('Ongeldige vliegtuigdatabase');
  const codes=new Set();
  for(const t of x.types){if(!Array.isArray(t)||t.length!==6||t.some(v=>typeof v!=='string')||!/^\w{2,5}$/.test(t[0])||!t[1]||codes.has(t[0]))throw Error('Ongeldig vliegtuigtype');codes.add(t[0])}
  for(const [reg,v] of Object.entries(x.registrationVariants)){if(!/^[A-Z0-9]{4,12}$/.test(reg)||!v||!Array.isArray(v.from)||!v.from.length||!v.from.every(c=>codes.has(c))||!codes.has(v.to))throw Error('Ongeldige registratievariant')}
  return x;
 }
 function apply(x){const changed=JSON.stringify(current)!==JSON.stringify(x);if(!changed)return false;current=x;table.splice(0,table.length,...x.types);return true;}
 function attach(types,registrationVariants){table=types;current={schemaVersion:1,version:1,updatedAt:'2026-12-28',types:types.map(t=>[...t]),registrationVariants};try{const cached=validate(JSON.parse(localStorage.getItem(key)));if(cached.version>=current.version)apply(cached)}catch{}}
 function variant(reg,code){const v=current?.registrationVariants?.[reg];return v?.from.includes(code)?v.to:null}
 function refresh(force=false){if(pending)return pending;if(!table||(!force&&Date.now()-lastCheck<60000)||navigator.onLine===false)return Promise.resolve(false);lastCheck=Date.now();
  pending=(async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
   try{const response=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);const next=validate(await response.json());
    if(current&&next.version<current.version)return false;
    if(current&&next.version===current.version&&JSON.stringify(current)!==JSON.stringify(next))return false;
    const changed=apply(next);try{localStorage.setItem(key,JSON.stringify(next))}catch{}if(changed)document.dispatchEvent(new Event('aircraft-reference-sync'));return changed;
   }catch{return false}finally{clearTimeout(timer)}})().finally(()=>{pending=null});return pending;
 }
 function start(){if(started)return;started=true;refresh(true);window.addEventListener('online',()=>refresh(true));document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});setInterval(()=>{if(!document.hidden)refresh()},300000)}
 return {attach,variant,refresh,start};
})();
