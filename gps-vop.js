/* Optional, local-only GPS suggestions. Map reference points are not marshalling positions. */
const gpsVop=(()=>{
  'use strict';
  const preference='amh-gps-vop-v1', maxDistance=120, maxAccuracy=25, maxWait=10000;
  let active=null, enabled=false;
  try{enabled=localStorage.getItem(preference)==='1'}catch{}
  const finitePoint=(lon,lat)=>Number.isFinite(lon)&&Number.isFinite(lat)&&lon>=4.68&&lon<=4.84&&lat>=52.275&&lat<=52.365;
  const normalGate=v=>String(v||'').trim().toUpperCase().replace(/^(AIRCRAFT STAND|STAND|GATE)\s+/,'').replace(/\s+/g,'');
  function references(osm,official,approx,allowed){
    const points=new Map();
    function add(g,lon,lat,source){
      if(allowed(g)&&finitePoint(lon,lat))points.set(g,{gate:g,lon,lat,source});
    }
    // Only aircraft parking positions, never passenger gate nodes or the schematic map.
    for(const e of (Array.isArray(osm?.elements)?osm.elements:[])){
      const tags=e.tags||{};
      if(tags.aeroway!=='parking_position')continue;
      let c=e.type==='node'?e:e.center;
      if(!c&&Array.isArray(e.geometry)){
        const valid=e.geometry.filter(p=>finitePoint(p.lon,p.lat));
        if(valid.length)c={lon:valid.reduce((s,p)=>s+p.lon,0)/valid.length,lat:valid.reduce((s,p)=>s+p.lat,0)/valid.length};
      }
      if(!c)continue;
      for(const raw of String(tags.ref||tags['ref:stand']||tags.name||'').split(/[;,/]/)){
        const g=normalGate(raw);
        if(!points.has(g))add(g,c.lon,c.lat,'OSM');
      }
    }
    for(const [g,[lon,lat]] of Object.entries(approx||{}))if(!points.has(g))add(g,lon,lat,'Kaart (geschat)');
    for(const [g,[lon,lat]] of Object.entries(official||{}))add(g,lon,lat,/^U1[0-8]$/.test(g)?'LVNL (middenpunt)':'LVNL');
    return [...points.values()];
  }
  function distance(lat,lon,bLat,bLon){
    const rad=Math.PI/180, a=Math.sin((bLat-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(bLat*rad)*Math.sin((bLon-lon)*rad/2)**2;
    return 6371000*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))));
  }
  function analyse(coords,points){
    const {latitude:lat,longitude:lon,accuracy}=coords||{};
    if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180||!Number.isFinite(accuracy)||accuracy<=0)return null;
    const nearest=points.map(p=>({gate:p.gate,source:p.source,dist:distance(lat,lon,p.lat,p.lon)}))
      .sort((a,b)=>a.dist-b.dist||a.gate.localeCompare(b.gate,'nl',{numeric:true})).slice(0,3);
    const candidates=accuracy<=maxAccuracy?nearest.filter(p=>p.dist<=maxDistance):[];
    return {accuracy,nearest,candidates,count:points.length};
  }
  function stop(message=''){
    const run=active;
    if(!run)return;
    active=null;
    clearTimeout(run.timer);
    if(run.watch!=null)try{navigator.geolocation.clearWatch(run.watch)}catch{}
    if(message&&run.valid())run.done(null,message,Math.round((performance.now()-run.started)/100)/10);
  }
  function start(points,valid,done){
    stop();
    if(!valid())return;
    if(!globalThis.isSecureContext||!navigator.geolocation){done(null,'GPS niet beschikbaar. Open de app via HTTPS.',0);return}
    if(!points.length){done(null,'Geen geografische VOP-punten beschikbaar. Gebruik handmatige invoer.',0);return}
    const run={valid,done,started:performance.now(),watch:null,timer:null,best:null};
    active=run;
    const finish=(message='')=>{
      if(active!==run)return;
      const result=run.best, seconds=Math.round((performance.now()-run.started)/100)/10;
      stop();
      if(valid())done(result,message,seconds);
    };
    run.timer=setTimeout(()=>finish(run.best?'':'Geen GPS-positie ontvangen. Probeer opnieuw.'),maxWait);
    try{
      const watch=navigator.geolocation.watchPosition(pos=>{
        if(active!==run)return;
        if(!valid()){stop();return}
        // Ignore invalid or stale fixes even if the device returns one.
        if(!Number.isFinite(pos.timestamp)||Math.abs(Date.now()-pos.timestamp)>maxWait)return;
        const result=analyse(pos.coords,points);
        if(!result)return;
        if(!run.best||result.accuracy<run.best.accuracy)run.best=result;
        if(result.accuracy<=maxAccuracy)finish();
      },err=>{
        if(active!==run)return;
        finish(err?.code===1?'Locatietoestemming geweigerd. Controleer je browserinstellingen.':err?.code===2?'GPS-positie niet beschikbaar.':'Geen GPS-positie ontvangen. Probeer opnieuw.');
      },{enableHighAccuracy:true,maximumAge:0,timeout:maxWait});
      run.watch=watch;
      if(active!==run)navigator.geolocation.clearWatch(watch);
    }catch{finish('GPS niet beschikbaar. Controleer je locatietoestemming.')}
  }
  const glyph='<span class="gps-crosshair" aria-hidden="true">⌖</span>';
  function fieldMarkup(){
    return '<div id="gpsVopField" class="gps-vop" hidden><div class="gps-vop-head"><small id="gpsVopStatus" role="status">'+glyph+' GPS</small><button type="button" class="gps-action" id="gpsVopRetry">GPS gebruiken</button></div><div id="gpsVopSuggestions" class="gps-vop-suggestions" hidden></div></div>';
  }
  function settingsMarkup(){
    return '<section id="gpsVopSettings"><h2>GPS / VOP-herkenning <small class="gps-test-label">Testfase</small></h2><label class="gps-toggle"><input id="gpsVopEnabled" type="checkbox" '+(enabled?'checked':'')+'> <span>Automatische VOP-herkenning</span></label><p class="muted">Vraag GPS alleen op bij een nieuwe actuele docking. Kies altijd zelf de juiste VOP. Je locatie wordt niet bewaard of door deze app verstuurd.</p><details id="gpsVopDiagnosis"><summary>GPS-diagnose</summary><p class="muted">Test eenmalig je GPS en de dichtstbijzijnde bestaande kaartpunten. Ook beschikbaar als de automatische herkenning uitstaat.</p><button id="gpsVopTest" type="button">GPS testen</button><div id="gpsVopTestResult" class="gps-test-results" role="status"></div><small>Afstand tot kaartreferentie, niet tot de marshallingpositie. Ontbrekende VOP’s worden niet geschat. Laad zo nodig kaartdata via Kaart.</small></details></section>';
  }
  function accuracyText(a){return 'GPS ± '+Math.ceil(a)+' m'}
  function distanceText(d){return Math.round(d)+' m'}
  function clearSuggestions(field){
    const box=field.querySelector('#gpsVopSuggestions');box.replaceChildren();box.hidden=true;
  }
  const mounted=new WeakMap();
  function mountDocking(form,eligible,getPoints,auto=true){
    if(!form)return;
    const field=form.querySelector('#gpsVopField'),gate=form.elements.gate;
    if(!field||!gate)return;
    const prior=mounted.get(form);
    if(prior){prior.update(auto);return}
    const status=field.querySelector('#gpsVopStatus'),retry=field.querySelector('#gpsVopRetry'),box=field.querySelector('#gpsVopSuggestions');
    const valid=()=>form.isConnected&&!document.hidden&&enabled&&eligible();
    const say=(txt,state='')=>{status.textContent=txt;status.dataset.state=state};
    const idle=(text='GPS beschikbaar')=>{clearSuggestions(field);retry.disabled=false;retry.textContent='GPS gebruiken';say(text)};
    function doStart(){
      if(!valid())return;
      clearSuggestions(field);say('GPS zoeken…');retry.disabled=false;retry.textContent='Stop';
      start(getPoints(),valid,(result,message)=>{
        retry.disabled=false;retry.textContent='Opnieuw';
        if(!result){say(message||'GPS niet beschikbaar.','warn');return}
        if(result.accuracy>maxAccuracy){say(accuracyText(result.accuracy)+' · te onnauwkeurig. Voer VOP handmatig in.','warn');return}
        say(accuracyText(result.accuracy),result.accuracy<=10?'good':'warn');
        if(!result.candidates.length){say(accuracyText(result.accuracy)+' · geen bekend kaartpunt in de buurt. Voer VOP handmatig in.','warn');return}
        const hint=document.createElement('small');hint.textContent='VOP’s in de buurt · kies en controleer';
        const buttons=document.createElement('div');buttons.className='gps-vop-options';
        const initialGate=gate.value, validUntil=Date.now()+60000;
        for(const [i,p] of result.candidates.entries()){
          const b=document.createElement('button');b.type='button';b.className='gps-vop-option';
          if(i===0)b.classList.add('gps-nearest');
          const name=document.createElement('strong');name.textContent=p.gate;
          const detail=document.createElement('small');detail.textContent=distanceText(p.dist)+(i===0?' · dichtstbij':'');
          if(p.source.includes('geschat'))detail.textContent+=' · geschat';
          b.setAttribute('aria-label','Gebruik VOP '+p.gate+', '+distanceText(p.dist)+' tot kaartpunt, '+p.source);
          b.append(name,detail);b.addEventListener('click',()=>{
            if(!valid()||gate.value!==initialGate)return;
            if(Date.now()>validUntil){idle('GPS-suggesties verlopen. Meet opnieuw.');return}
            gate.value=p.gate;
            gate.dispatchEvent(new Event('input',{bubbles:true}));
            gate.dispatchEvent(new Event('change',{bubbles:true}));
            stop();idle('GPS-keuze: '+p.gate+' · bevestigd');
          });
          buttons.append(b);
        }
        box.replaceChildren(hint,buttons);box.hidden=false;
      });
    }
    function update(runAutomatically=false){
      stop();field.hidden=!valid();idle(gate.value?'VOP handmatig gekozen':'GPS beschikbaar');
      if(valid()&&runAutomatically&&!gate.value.trim())doStart();
    }
    retry.addEventListener('click',()=>{if(retry.textContent==='Stop'){stop();idle('GPS gestopt')}else doStart()});
    // User input always wins, and historical dates opt out immediately.
    gate.addEventListener('input',()=>{stop();idle(gate.value?'VOP handmatig gekozen':'GPS beschikbaar')});
    gate.addEventListener('change',()=>{stop();idle(gate.value?'VOP handmatig gekozen':'GPS beschikbaar')});
    form.elements.date?.addEventListener('input',()=>update(false));
    form.elements.date?.addEventListener('change',()=>update(false));
    form.addEventListener('submit',()=>{stop();idle('GPS gestopt')});
    mounted.set(form,{update});
    update(auto);
  }
  function bindSettings(getPoints){
    const section=document.getElementById('gpsVopSettings');
    if(!section)return;
    const checkbox=section.querySelector('#gpsVopEnabled'),button=section.querySelector('#gpsVopTest'),details=section.querySelector('#gpsVopDiagnosis'),out=section.querySelector('#gpsVopTestResult');
    const valid=()=>section.isConnected&&details.open&&!document.hidden;
    checkbox.addEventListener('change',()=>{
      try{localStorage.setItem(preference,checkbox.checked?'1':'0');enabled=checkbox.checked}
      catch{checkbox.checked=enabled;out.textContent='GPS-voorkeur kon niet worden opgeslagen.'}
      if(!enabled){stop('GPS gestopt.');button.textContent='GPS testen'}
    });
    details.addEventListener('toggle',()=>{if(!details.open){stop();button.textContent='GPS testen';out.replaceChildren()}});
    button.addEventListener('click',()=>{
      if(button.textContent==='Stop'){stop();button.textContent='GPS testen';out.textContent='GPS gestopt.';return}
      if(!valid())return;
      button.textContent='Stop';out.textContent='GPS zoeken…';
      start(getPoints(),valid,(result,message,seconds)=>{
        button.textContent='GPS opnieuw testen';out.replaceChildren();
        const p=document.createElement('p');p.textContent=result?accuracyText(result.accuracy)+' · '+seconds.toFixed(1)+' sec · '+result.count+' kaartpunten':message;
        out.append(p);
        if(!result)return;
        const list=document.createElement('ul');
        for(const n of result.nearest){
          const li=document.createElement('li');li.textContent=n.gate+' · '+distanceText(n.dist)+' · '+n.source;list.append(li);
        }
        out.append(list);
        const note=document.createElement('small');
        note.textContent=result.accuracy>maxAccuracy?'Onvoldoende nauwkeurig voor VOP-suggesties.':result.candidates.length?'Vergelijk de suggesties met de werkelijke VOP.':'Geen bekend kaartpunt binnen '+maxDistance+' m.';
        out.append(note);
      });
    });
  }
  // Release the device even if the document is suspended or closed.
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)return;
    stop();
    const field=document.querySelector('#gpsVopField:not([hidden])');
    if(field){clearSuggestions(field);field.querySelector('#gpsVopStatus').textContent='GPS gepauzeerd';field.querySelector('#gpsVopRetry').textContent='GPS gebruiken'}
    const out=document.getElementById('gpsVopTestResult'),btn=document.getElementById('gpsVopTest');
    if(out&&btn){out.replaceChildren();btn.textContent='GPS testen'}
  });
  window.addEventListener('pagehide',()=>stop());
  return Object.freeze({references,analyse,distance,fieldMarkup,settingsMarkup,mountDocking,bindSettings,stop});
})();
