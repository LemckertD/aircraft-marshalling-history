/* ADSBDB / PlaneBase: on-demand aircraft metadata only; never route data or photos. */
const onlineAircraft = (() => {
  const storageKey = 'amh-adsbdb-cache-v1';
  const ttl = 7 * 86400000, maxEntries = 250, delay = 750;
  const states = new WeakMap(), pending = new Map(), misses = new Map();
  let cache = Object.create(null);
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    for (const [k,v] of Object.entries(saved || {}))
      if (/^[A-Z0-9]{4,10}$/.test(k) && v && Number.isFinite(v.at) && Date.now()-v.at < ttl &&
          typeof v.registration === 'string' && typeof v.owner === 'string' &&
          typeof v.icao === 'string' && typeof v.model === 'string' && typeof v.operator === 'string') cache[k]=v;
  } catch {}
  const clean = v => typeof v === 'string' ? v.trim().slice(0,160) : '';
  function persist(k, v) {
    cache[k] = v;
    const entries = Object.entries(cache).filter(([,x]) => Date.now()-x.at < ttl)
      .sort((a,b) => b[1].at-a[1].at).slice(0,maxEntries);
    cache = Object.assign(Object.create(null), Object.fromEntries(entries));
    try { localStorage.setItem(storageKey, JSON.stringify(cache)); } catch {}
  }
  async function lookup(reg, k) {
    if (cache[k] && Date.now()-cache[k].at < ttl) return {data:cache[k],source:'cache'};
    if (navigator.onLine === false) return {source:'offline'};
    if ((misses.get(k)||0) > Date.now()) return {source:'missing'};
    if (pending.has(k)) return pending.get(k);
    const task = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6500);
      try {
        const response = await fetch('https://api.adsbdb.com/v0/aircraft/'+encodeURIComponent(reg),
          {signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});
        if (response.status === 404) {
          if(misses.size>=maxEntries) misses.delete(misses.keys().next().value);
          misses.set(k,Date.now()+600000); return {source:'missing'};
        }
        if (!response.ok) return {source:'error'};
        const json = await response.json(), a=json?.response?.aircraft;
        if (!a || regKey(a.registration)!==k) return {source:'missing'};
        const data = {at:Date.now(),registration:clean(a.registration),owner:clean(a.registered_owner),
          operator:clean(a.registered_owner_operator_flag_code),icao:clean(a.icao_type),model:clean(a.type)};
        if (!data.owner && !data.icao && !data.model) return {source:'missing'};
        persist(k,data);
        return {data,source:'online'};
      } catch { return {source:'error'}; }
      finally { clearTimeout(timeout); }
    })();
    pending.set(k,task);
    try { return await task; } finally { pending.delete(k); }
  }
  const missing = (field) => !field.value.trim();
  function sameRegistration(f) {
    return states.get(f)?.key === regKey(f.elements.registration.value);
  }
  function schedule(f, immediate=false) {
    if (f?.id !== 'parking') return;
    const reg=formatRegistration(f.elements.registration.value), k=regKey(reg), old=states.get(f);
    if (old?.key===k) {
      if(immediate && old.timer) {clearTimeout(old.timer); old.timer=null; run(f,old);}
      return;
    }
    if (old?.timer) clearTimeout(old.timer);
    const s={key:k,reg,timer:null,manual:new Set()};
    states.set(f,s);
    if (!/^[A-Z0-9-]{4,12}$/.test(reg) || !/^[A-Z0-9]{4,10}$/.test(k) ||
        !/[A-Z]/.test(k) || (!missing(f.elements.airline)&&!missing(f.elements.type))) return;
    if(immediate) run(f,s);
    else s.timer=setTimeout(()=>{s.timer=null;run(f,s)},delay);
  }
  function hint(f,message) {
    const h=f.querySelector('#localmatch'); if(h) h.textContent=message;
  }
  async function run(f,s) {
    const active=()=>f.isConnected && states.get(f)===s && regKey(f.elements.registration.value)===s.key;
    if (!active()) return;
    const eligible=name=>!s.manual.has(name) && missing(f.elements[name]);
    if (!eligible('airline')&&!eligible('type')) return;
    if (!cache[s.key] || Date.now()-cache[s.key].at>=ttl)
      hint(f,'ADSBDB: online gegevens zoeken…');
    const {data,source}=await lookup(s.reg,s.key);
    if(!active()) return;
    if(!data) {
      hint(f,source==='offline'?'Offline · ontbrekende gegevens zelf invullen.':
        source==='missing'?'ADSBDB: geen resultaat · ontbrekende gegevens zelf invullen.':
        'ADSBDB tijdelijk niet bereikbaar · ontbrekende gegevens zelf invullen.');
      return;
    }
    const filled=[];
    if(eligible('airline') && canonicalAirline(data.owner)) {
      // The registered owner is a suggestion, not proof of the operating airline.
      f.elements.airline.value=canonicalAirline(data.owner);
      filled.push('Maatschappij: geregistreerde eigenaar (controleer)');
    }
    if(eligible('type') && (data.icao || data.model)) {
      const base=recognize(data.icao)||recognize(data.model);const t=recognize(registrationVariant(s.reg,base?.[0]||data.model||data.icao));
      f.elements.type.value=t?shortLabel(t):displayType(data.model||data.icao);
      const info=f.querySelector('#typeinfo'); if(info) info.textContent=specs(f.elements.type.value);
      filled.push('Type');
    }
    hint(f, 'ADSBDB / PlaneBase'+(source==='cache'?' · lokaal opgeslagen':' · online')+
      (filled.length?' · '+filled.join(' · '):' · handmatige invoer behouden')+
      ((missing(f.elements.airline)||missing(f.elements.type))?' · ontbrekende gegevens zelf invullen.':''));
  }
  function manual(e) {
    const f=e.target.form;
    if(f?.id==='parking' && ['airline','type'].includes(e.target.name))
      states.get(f)?.manual.add(e.target.name);
  }
  document.addEventListener('input',manual);
  document.addEventListener('change',manual);
  document.addEventListener('focusout',e=>{
    if(e.target.name==='registration'&&e.target.form?.id==='parking') schedule(e.target.form,true);
  });
  return {schedule,sameRegistration};
})();
