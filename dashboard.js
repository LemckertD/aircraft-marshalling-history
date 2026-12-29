/* Personal, offline-first dashboard. No changes to the logbook data model. */
let dashboardTab = 'stats', dashboardArea = 'Alles', dashboardZoom = 1;
let dashboardPhotos = false, dashboardMatches = new Map(), dashboardMatchId = 0;
const dashNumber = n => Number(n).toLocaleString('nl-NL');
const dashType = p => displayType(recordType(p));
const dashGate = p => hangarGate(p.gate,p);
const dashReg = p => p.registration ? formatRegistration(p.registration) : '';
const dashboardAll = () => recapRows(['0000-01-01','9999-12-31'],'Alles');
function dashPeriodControls(){
  return `<div class="recap-tabs" aria-label="Periode">${['Dienst','Week','Maand','Jaar','Alles'].map(k=>`<button data-recapperiod="${k}" aria-pressed="${k===recapPeriod}" class="${k===recapPeriod?'primary':''}">${k}</button>`).join('')}</div>
  ${recapPeriod==='Alles'?'':`<div class="recap-date-field"><label for="recapDateToggle">Referentiedatum</label><button type="button" id="recapDateToggle" aria-expanded="false" aria-controls="recapDateCalendar">${esc(recapDate.split('-').reverse().join('-'))}<span aria-hidden="true">▾</span></button><div id="recapDateCalendar" hidden></div></div>`}
  ${recapPeriod==='Dienst'?'<label>Dienst<select id="recapduty">'+dutyOptions(recapDuty,false,true).replace('<option value="All" >Alle diensten</option>','')+'</select></label>':''}`;
}
function dashData(ps){
  return {ps,n:ps.length,regs:tallyRec(ps,dashReg),types:tallyRec(ps,dashType),air:tallyRec(ps,p=>canonicalAirline(p.airline)),gates:tallyRec(ps,dashGate),piers:tallyRec(ps,p=>pierOf(p)),reasons:tallyRec(ps,p=>reasonLabel(reasonOf(p))),countries:tallyRec(ps,p=>flagCountry(p.registration)),cats:tallyRec(ps,p=>recognize(recordType(p))?.[4]||'Onbekend'),fail:ps.filter(vdgsFailure),medical:ps.filter(isMedical),technical:ps.filter(isTechnical),afstop:ps.filter(isAfstopper)};
}
function dashMatch(rows,label){const id=String(++dashboardMatchId);dashboardMatches.set(id,{rows,label});return id;}
function dashRank(ps,entries,fn,{limit=3,photo=false}={}){
  if(!entries.length)return '<p class="muted">Geen registraties in deze periode.</p>';
  const total=ps.length||1,max=entries[0][1]||1;
  return '<div class="dash-ranklist">'+entries.slice(0,limit).map(([k,n],i)=>{
    const matching=ps.filter(p=>String(fn(p)??'').trim()===k),id=dashMatch(matching,k),r=photo?tallyRec(matching,dashReg)[0]?.[0]:null;
    const rank=entries.findIndex(x=>x[1]===n)+1, pct=Math.round(n/total*100);
    return `<div class="dash-rankitem"><button type="button" data-dash-match="${id}" class="dash-rank" aria-label="${esc(k)}, ${n} dockings, bekijk registraties"><span class="dash-medal medal-${rank}">${rank}</span><span class="dash-rank-body"><strong>${esc(k)}</strong><span class="dash-bar"><i style="width:${100*n/max}%"></i></span></span><span class="dash-rank-count"><b>${dashNumber(n)}×</b><small>${pct}%</small></span><span aria-hidden="true">›</span></button>${r&&dashboardPhotos?'<div class="dash-rankphoto"><small>Voorbeeldregistratie: '+esc(r)+'</small><div class="photo recap-aircraft-photo" data-reg="'+esc(r)+'"></div></div>':''}</div>`;
  }).join('')+'</div>';
}
function dashSection(title,content,open=false){return `<section class="dash-section"><details ${open?'open':''}><summary>${esc(title)}</summary><div class="dash-section-body">${content}</div></details></section>`;}
function dashRecords(d){
  const bestDay=tallyRec(d.ps,p=>p.date)[0],bestMonth=tallyRec(d.ps,p=>p.date?.slice(0,7))[0];
  const largest=d.ps.map(p=>({p,t:recognize(recordType(p))})).filter(x=>Number(x.t?.[3])>0).sort((a,b)=>Number(b.t[3])-Number(a.t[3]))[0];
  const record=(label,value,sub='')=>`<div class="dash-record"><small>${esc(label)}</small><b>${esc(value)}</b><small>${esc(sub)}</small></div>`;
  return '<div class="dash-recordgrid">'+record('Drukste kalenderdag',bestDay?dashNumber(bestDay[1])+' dockings':'—',bestDay?historyDateLabel(bestDay[0]):'')+record('Drukste maand',bestMonth?dashNumber(bestMonth[1])+' dockings':'—',bestMonth?.[0]||'')+record('Grootste bekende spanwijdte',largest?Number(largest.t[3]).toLocaleString('nl-NL')+' m':'—',largest?dashType(largest.p):'')+record('Meest bezochte VOP',d.gates[0]?.[0]||'—',d.gates[0]?dashNumber(d.gates[0][1])+' dockings':'')+'</div>';
}
function dashTrend(d){
  if(!d.n)return '<p class="muted">Nog geen activiteit in deze periode.</p>';
  let bins=[];
  const [a,b]=recapRange();
  if(recapPeriod==='Dienst')return '<p class="muted">Kies Week, Maand of Jaar voor het activiteitsoverzicht.</p>';
  if(recapPeriod==='Week'||recapPeriod==='Maand'){
    for(let day=a;day<=b;day=dayAdd(day,1))bins.push([day,Number(day.slice(-2))]);
  }else if(recapPeriod==='Jaar'){
    for(let m=1;m<=12;m++){const key=recapDate.slice(0,4)+'-'+String(m).padStart(2,'0');bins.push([key,new Date(+key.slice(0,4),m-1,1).toLocaleDateString('nl-NL',{month:'short'})]);}
  }else{
    const dates=d.ps.map(p=>p.date).filter(v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')).sort();
    if(!dates.length)return '<p class="muted">Geen geldige datums.</p>';
    const years=Number(dates.at(-1).slice(0,4))-Number(dates[0].slice(0,4));
    if(years>1){for(let y=+dates[0].slice(0,4);y<=+dates.at(-1).slice(0,4);y++)bins.push([String(y),String(y)]);}
    else {let dt=new Date(dates[0].slice(0,7)+'-01T12:00:00Z');while(dt.toISOString().slice(0,7)<=dates.at(-1).slice(0,7)){const key=dt.toISOString().slice(0,7);bins.push([key,key.slice(5)+'/'+key.slice(2,4)]);dt.setUTCMonth(dt.getUTCMonth()+1);}}
  }
  const counts=bins.map(([k,label])=>[k,label,d.ps.filter(p=>p.date?.startsWith(k))]),max=Math.max(1,...counts.map(x=>x[2].length));
  return `<div class="dash-chart-scroll"><div class="dash-chart" style="--bins:${bins.length}">${counts.map(([k,label,rows])=>`<button class="dash-chart-col" data-dash-match="${dashMatch(rows,k)}" aria-label="${esc(k)}, ${rows.length} dockings"><b>${rows.length}</b><span><i style="height:${rows.length/max*100}%"></i></span><small>${esc(label)}</small></button>`).join('')}</div></div><small class="muted">Tik op een balk voor de dockings op die datum of in die maand.</small>`;
}
function dashReasons(d){
  const colors=['#d7c873','#6db0ea','#68c9ab','#ac9be8','#ff9273','#51cbd1','#a5b2bf','#7c8798'];let pos=0;
  const stops=d.reasons.map(([,n],i)=>{const a=pos;pos+=100*n/Math.max(1,d.n);return colors[i%colors.length]+' '+a+'% '+pos+'%';});
  return `<div class="dash-reasons"><div class="dash-ring" style="--ring:${stops.length?'conic-gradient('+stops.join(',')+')':'var(--dash-line)'}"><div><b>${dashNumber(d.n)}</b><small>Dockings</small></div></div><div class="dash-reasonlegend">${d.reasons.map(([k,n],i)=>`<button data-dash-match="${dashMatch(d.ps.filter(p=>reasonLabel(reasonOf(p))===k),k)}"><i style="background:${colors[i%colors.length]}"></i><span>${esc(k)}</span><b>${n}</b></button>`).join('')||'<p class="muted">Geen gegevens.</p>'}</div></div>`;
}
function dashAchievements(){
  const all=dashData(dashboardAll());
  const milestones=[[1,'Eerste docking',all.n],[100,'100 Club',all.n],[500,'500 Club',all.n],[1000,'1.000 Club',all.n],[50,'50 registraties',all.regs.length],[500,'Fleet Collector',all.regs.length],[25,'Airline Explorer',all.air.length],[50,'Apron Explorer',all.gates.length]];
  return '<p class="muted">Persoonlijke mijlpalen over je volledige logboek.</p><div class="dash-achievements">'+milestones.map(([target,label,n])=>`<div class="dash-achievement ${n>=target?'unlocked':''}"><span class="dash-ach-symbol" aria-hidden="true">${n>=target?'★':'◇'}</span><b>${esc(label)}</b><small>${dashNumber(Math.min(n,target))} / ${dashNumber(target)}</small><span class="dash-bar"><i style="width:${Math.min(100,n/target*100)}%"></i></span><small>${n>=target?'Behaald':'Nog niet behaald'}</small></div>`).join('')+'</div>';
}
function dashFleet(d){
  const groups=tallyRec(d.ps,p=>{const t=recognize(recordType(p));if(!t)return 'Onbekend';const name=t[1]||'';if(/747|767|777|787|A300|A310|A330|A340|A350|A380|DC-10|MD-11|IL-96|L-1011/i.test(name))return 'Widebody';if(/A31[89]|A32[01]|737|757|717|MD-8|MD-9|DC-9|A220|Embraer|CRJ|ATR|Dash 8|Fokker|BAe|Avro|SSJ/i.test(name))return 'Narrowbody / regionaal';return 'Overig / onbekend';});
  const all=dashboardAll(),[start]=recapRange(),previous=new Set(all.filter(p=>p.date<start).map(dashReg).filter(Boolean));
  const novel=recapPeriod==='Dienst'?null:d.regs.filter(([r])=>!previous.has(r));
  const countryNames=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames(['nl'],{type:'region'}):null;
  const countries=d.countries.map(([code,n])=>[countryNames?.of(code)||code,n]);
  return `<h3>Vliegtuigverdeling</h3>${groups.map(([k,n])=>`<div class="dash-simplebar"><span>${esc(k)}</span><b>${n}</b><span class="dash-bar"><i style="width:${100*n/Math.max(1,d.n)}%"></i></span></div>`).join('')||'<p class="muted">Geen gegevens.</p>'}<small class="muted">Afgeleid van bekende types in je logboek; onherkende types blijven onbekend.</small><h3>Vliegtuigcategorieën</h3>${dashRank(d.ps,d.cats,p=>recognize(recordType(p))?.[4]||'Onbekend',{limit:8})}<h3>Registratielanden</h3>${countries.slice(0,10).map(([k,n])=>`<div class="dash-simplebar"><span>${esc(k)}</span><b>${n}</b><span class="dash-bar"><i style="width:${100*n/Math.max(1,d.n)}%"></i></span></div>`).join('')||'<p class="muted">Geen bekende registratielanden.</p>'}<small class="muted">Aantal dockings per registratieland, niet noodzakelijk het land van de maatschappij.</small>${novel?'<h3>Nieuwe registraties in je collectie</h3><p><strong>'+dashNumber(novel.length)+'</strong> registraties zonder eerdere docking vóór deze periode.</p>':''}<h3>Eenmalig gemarshallede types in deze periode</h3>${dashRank(d.ps,d.types.filter(([,n])=>n===1),dashType,{limit:8})}`;
}
function dashMap(d){
  const points=Object.entries(osmPoints),counts=new Map(d.gates),areas=['Alles',...new Set(points.map(([g])=>g.match(/^[A-Z]+/)?.[0]).filter(Boolean).sort())];
  if(!areas.includes(dashboardArea))dashboardArea='Alles';
  const visible=points.filter(([g])=>dashboardArea==='Alles'||g.match(/^[A-Z]+/)?.[0]===dashboardArea),project=([lon,lat])=>[(lon-4.728)*68000,(52.326-lat)*111000],coords=visible.map(([g,p])=>[g,...project(p)]);
  const xs=coords.map(x=>x[1]),ys=coords.map(x=>x[2]),pad=dashboardArea==='Alles'?180:100;
  let w=Math.max(200,Math.max(...xs,0)-Math.min(...xs,0)+2*pad),h=Math.max(200,Math.max(...ys,0)-Math.min(...ys,0)+2*pad),cx=0,cy=0;
  if(coords.length){cx=(Math.max(...xs)+Math.min(...xs))/2;cy=(Math.max(...ys)+Math.min(...ys))/2;w=Math.max(200,Math.max(...xs)-Math.min(...xs)+2*pad);h=Math.max(200,Math.max(...ys)-Math.min(...ys)+2*pad);}
  // Keep the map view readable even when a single pier is long and narrow.
  w=Math.max(w,h*1.1);h=Math.max(h,w*.72);w/=dashboardZoom;h/=dashboardZoom;
  const r=Math.max(5,w/135),max=Math.max(1,...d.gates.map(x=>x[1]));
  const color=n=>n===0?'#687788':n/max<=.25?'#5ea7eb':n/max<=.5?'#69cba2':n/max<=.75?'#f2ce67':'#ff885d';
  const known=d.gates.filter(([g])=>Object.hasOwn(osmPoints,g)).reduce((sum,x)=>sum+x[1],0);
  const runs=runwayData.map(([, ,x1,y1,x2,y2,width])=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#4a5967" stroke-width="${width}"/>`).join('');
  return `<p class="muted">Dockings per VOP in de gekozen periode. ${dashNumber(known)} van ${dashNumber(d.n)} dockings hebben een bekende kaartpositie.</p><div class="dash-mapcontrols"><label>Platform<select id="dashArea">${areas.map(a=>`<option value="${esc(a)}" ${dashboardArea===a?'selected':''}>${esc(a)}</option>`).join('')}</select></label><div><button data-dash-zoom="out" aria-label="Uitzoomen" ${dashboardZoom<=1?'disabled':''}>−</button><button data-dash-zoom="in" aria-label="Inzoomen" ${dashboardZoom>=4?'disabled':''}>+</button></div></div><svg class="dash-map" viewBox="${cx-w/2} ${cy-h/2} ${w} ${h}" role="group" aria-label="Kaart met bekende VOP-posities van Schiphol">${runs}${coords.map(([g,x,y])=>{const n=counts.get(g)||0,id=dashMatch(d.ps.filter(p=>dashGate(p)===g),g);return `<g role="button" tabindex="0" data-dash-match="${id}" aria-label="${esc(g)}, ${n} dockings"><title>${esc(g)} · ${n} dockings</title>${n?`<circle cx="${x}" cy="${y}" r="${r*2.7}" fill="${color(n)}" opacity=".17"/>`:''}<circle cx="${x}" cy="${y}" r="${n?r*1.15:r*.62}" fill="${color(n)}" stroke="#0a1528" stroke-width="${r*.2}"/>${dashboardArea!=='Alles'?`<text x="${x+r*1.3}" y="${y-r}" font-size="${r*1.9}" fill="#f3f6fa" stroke="#0a1528" stroke-width="${r*.25}" paint-order="stroke">${esc(g)}</text>`:''}</g>`;}).join('')}</svg><div class="dash-maplegend">${[['#687788','0'],['#5ea7eb','Laag'],['#69cba2','Middel'],['#f2ce67','Hoog'],['#ff885d','Meeste']].map(([c,t])=>`<span><i style="background:${c}"></i>${t}</span>`).join('')}</div><small>Kleuren zijn relatief ten opzichte van de drukste VOP in deze periode. Kaartposities uit de bestaande logboekkaart; niet voor operationeel gebruik. OSM-bijdragers / LVNL, zie de kaartpagina.</small><h3>Top 5 VOP’s</h3>${dashRank(d.ps,d.gates,dashGate,{limit:5})}<button class="wide" data-dash-fullmap>Volledige kaart · alle datums ›</button>`;
}
function dashSpecials(d){
  return '<div class="dash-specials">'+[['Medical Emergency',d.medical,'medical'],['Vliegtuig Technisch',d.technical,'technical'],['VDGS-storing',d.fail,'warning'],['Afstoppers',d.afstop,'afstopper']].map(([label,rows,icon])=>`<button data-dash-match="${dashMatch(rows,label)}" class="dash-special"><span class="recap-special-icon ${icon}">${recapIcon(icon)}</span><span>${label}</span><b class="${icon}">${dashNumber(rows.length)}</b><span aria-hidden="true">›</span></button>`).join('')+'</div>';
}
function dashStory(d){
  const top=(entries,fn)=>dashRank(d.ps,entries,fn,{limit:3});
  const slides=[
    ['Jouw airside-avontuur',`<div class="dash-story-mark">${paddles()}</div><div class="dash-story-number">${dashNumber(d.n)}</div><h3>Dockings</h3><p>${esc(recapTitle())}</p>`],
    ['Jouw collectie',`<div class="dash-story-number">${dashNumber(d.regs.length)}</div><h3>Unieke registraties</h3><div class="dash-story-pair"><div><b>${d.air.length}</b><small>Maatschappijen</small></div><div><b>${d.types.length}</b><small>Vliegtuigtypes</small></div></div>`],
    ['Top 3 vliegtuigtypes',top(d.types,dashType)],
    ['Top 3 registraties',top(d.regs,dashReg)],
    ['Jouw marshallinggebied',`<div class="dash-story-number">${dashNumber(d.gates.length)}</div><h3>Unieke VOP’s</h3>${top(d.gates,dashGate)}`],
    ['Bijzondere dockings',dashSpecials(d)],
    ['Persoonlijke records',dashRecords(d)]
  ];
  return `<section class="dash-story-section"><div class="dash-story-header"><h2>Marshalling Wrapped</h2><small>Swipe of gebruik de pijlen</small></div><div class="dash-story-track" id="dashStory" tabindex="0" aria-label="Swipebare recap">${slides.map(([title,html],i)=>`<div class="dash-story-slide story-${i}" aria-label="Scherm ${i+1} van ${slides.length}"><small class="dash-story-kicker">${esc(recapTitle())}</small><h2>${esc(title)}</h2><div class="dash-story-content">${html}</div><span class="dash-story-index">${i+1} / ${slides.length}</span></div>`).join('')}</div><div class="dash-story-nav"><button data-dash-story="-1" aria-label="Vorige kaart">‹</button><div class="dash-story-dots">${slides.map((_,i)=>`<button type="button" data-dash-story-index="${i}" aria-label="Kaart ${i+1}" aria-current="${i===0}"></button>`).join('')}</div><button data-dash-story="1" aria-label="Volgende kaart">›</button></div></section>`;
}
function dashStats(d){
  const metrics=[[d.n,'Dockings'],[d.regs.length,'Unieke registraties'],[d.air.length,'Maatschappijen'],[d.types.length,'Vliegtuigtypes'],[d.gates.length,'Unieke VOP’s'],[d.fail.length,'VDGS-storingen']];
  const cmp=recapComparison(d.n);
  return `<section class="dash-hero"><h2>Jouw marshalling dashboard</h2>${dashPeriodControls()}<div class="dash-hero-banner"><span>${esc(recapTitle())}</span><div class="dash-big">${dashNumber(d.n)}</div><strong>Dockings geregistreerd</strong>${cmp?`<small>Vorige periode: ${dashNumber(cmp.old)} · ${esc(cmp.display+cmp.unit)} (${esc(cmp.label)})</small>`:''}</div><div class="dash-metrics">${metrics.slice(1).map(([n,k])=>`<div><b>${dashNumber(n)}</b><small>${esc(k)}</small></div>`).join('')}</div></section>
  ${dashSection('Activiteit per datum',dashTrend(d),recapPeriod!=='Dienst')}
  ${dashSection('Top 3 ranglijsten',`<div class="dash-rankhead"><h3>Vliegtuigtypes</h3><button data-dash-photos aria-pressed="${dashboardPhotos}">${dashboardPhotos?'Foto’s verbergen':'Foto’s laden'}</button></div>${dashRank(d.ps,d.types,dashType,{photo:true})}<h3>Registraties</h3>${dashRank(d.ps,d.regs,dashReg,{photo:true})}<h3>Maatschappijen</h3>${dashRank(d.ps,d.air,p=>canonicalAirline(p.airline))}<h3>VOP’s</h3>${dashRank(d.ps,d.gates,dashGate)}`,true)}
  ${dashSection('Schiphol heatmap',dashMap(d))}
  ${dashSection('Persoonlijke records',dashRecords(d))}
  ${dashSection('Vliegtuigstatistieken',dashFleet(d))}
  ${dashSection('Dockingsredenen · '+d.n,dashReasons(d))}
  ${dashSection('Bijzondere dockings',dashSpecials(d))}
  ${vdgsStats(d.ps)}
  ${dashSection('Mijlpalen',dashAchievements())}`;
}
function dashboardView(){
  dashboardMatches=new Map();dashboardMatchId=0;
  const d=dashData(recapRows());
  const tabs=`<section class="dash-tabs"><div role="group" aria-label="Statistieken of recap"><button data-dash-tab="stats" aria-pressed="${dashboardTab==='stats'}">${navIcon('Dashboard')} Statistieken</button><button data-dash-tab="recap" aria-pressed="${dashboardTab==='recap'}">${navIcon('Collection')} Recap</button></div></section>`;
  let content;
  if(dashboardTab==='stats')content=dashStats(d);
  else content=recapView().replace('</section>','</section>'+dashStory(d))+vdgsStats(d.ps);
  return '<div class="dash-page">'+tabs+content+'</div><dialog id="dashMatchDialog" class="dash-dialog" aria-label="Bijbehorende dockings"></dialog>';
}
function dashOpenMatch(id){
  const m=dashboardMatches.get(id),dialog=document.getElementById('dashMatchDialog');if(!m||!dialog)return;
  dialog.innerHTML=`<div class="dash-dialog-head"><div><small>${dashNumber(m.rows.length)} dockings</small><h2>${esc(m.label)}</h2></div><button type="button" data-dash-close aria-label="Sluiten">×</button></div><div class="dash-dialog-list">${m.rows.map(p=>`<div class="dash-dialog-row"><div><b>${esc(p.registration||'—')}</b><small>${esc([p.airline,dashType(p)].filter(Boolean).join(' · '))}</small><small>${esc(historyDateLabel(p.date))} ${esc(p.time||'')} · ${esc(reasonLabel(reasonOf(p)))}</small></div><div class="dash-dialog-gate"><strong>${esc(dashGate(p)||'—')}</strong>${p.registration?'<button data-history-filter-reg="'+esc(p.registration)+'" aria-label="Bekijk alle dockings van '+esc(p.registration)+'">Historie ›</button>':''}</div></div>`).join('')||'<p class="muted">Geen dockings in deze periode.</p>'}</div>`;
  if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
}
function dashRenderKeep(selector){
  const scroll=window.scrollY,open=[...document.querySelectorAll('.dash-section details')].map(x=>x.open);
  render();document.querySelectorAll('.dash-section details').forEach((el,i)=>{if(i<open.length)el.open=open[i]});window.scrollTo(0,scroll);
  if(dashboardPhotos)loadPhotos();
  if(selector)document.querySelector(selector)?.focus({preventScroll:true});
}
document.addEventListener('click',e=>{
  const target=e.target.closest('[data-dash-tab],[data-dash-match],[data-dash-close],[data-dash-photos],[data-dash-zoom],[data-dash-fullmap],[data-dash-story],[data-dash-story-index]');
  if(!target||page!=='Dashboard')return;
  const d=target.dataset;
  if(d.dashTab){dashboardTab=d.dashTab;render();window.scrollTo(0,0);if(dashboardPhotos&&dashboardTab==='stats')loadPhotos();}
  else if(d.dashMatch)dashOpenMatch(d.dashMatch);
  else if('dashClose' in d){const dlg=document.getElementById('dashMatchDialog');if(dlg.close)dlg.close();else dlg.removeAttribute('open');}
  else if('dashPhotos' in d){dashboardPhotos=!dashboardPhotos;dashRenderKeep('[data-dash-photos]');}
  else if(d.dashZoom){dashboardZoom=Math.max(1,Math.min(4,dashboardZoom*(d.dashZoom==='in'?1.5:1/1.5)));dashRenderKeep();}
  else if('dashFullmap' in d){mode='Heatmap';reasonFilter='All';osmGroup='Alles';osmBox=null;selected='';archiveMapMode='Actueel';go('Map');window.scrollTo(0,0);}
  else if('dashStory' in d||'dashStoryIndex' in d){const track=document.getElementById('dashStory');if(!track)return;const w=track.clientWidth,i=Math.round(track.scrollLeft/w),next='dashStoryIndex'in d?+d.dashStoryIndex:i+Number(d.dashStory);track.scrollTo({left:Math.max(0,next)*w,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
});
document.addEventListener('change',e=>{if(e.target.id==='dashArea'){dashboardArea=e.target.value;dashboardZoom=1;dashRenderKeep('#dashArea');}});
document.addEventListener('keydown',e=>{const t=e.target.closest('g[data-dash-match]');if(t&&['Enter',' '].includes(e.key)){e.preventDefault();dashOpenMatch(t.dataset.dashMatch);}});
document.addEventListener('scroll',e=>{if(e.target.id!=='dashStory')return;const el=e.target,i=Math.round(el.scrollLeft/Math.max(1,el.clientWidth));document.querySelectorAll('[data-dash-story-index]').forEach((b,j)=>b.setAttribute('aria-current',String(i===j)));},true);
