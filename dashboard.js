/* Personal, offline-first dashboard. No changes to the logbook data model. */
let dashboardTab = 'stats', dashboardArea = 'Alles', dashboardZoom = 1;
let dashboardMapCenter=null, dashboardMapBounds=null;
let dashboardPhotos = false, dashboardMatches = new Map(), dashboardMatchId = 0;
const dashNumber = n => Number(n).toLocaleString('nl-NL');
const dashType = p => displayType(recordType(p));
const dashGate = p => hangarGate(p.gate,p);
const dashReg = p => p.registration ? formatRegistration(p.registration) : '';
const dashDuties = ps => new Set(ps.map(shiftInfo).filter(x=>x.k!=='Unknown').map(x=>x.d+'|'+x.k)).size;
const dashboardAll = () => recapRows(['0000-01-01','9999-12-31'],'Alles');
function dashPeriodControls(){
  return `<div class="recap-tabs" aria-label="Periode">${['Alles','Jaar','Maand','Week','Dienst'].map(k=>`<button data-recapperiod="${k}" aria-pressed="${k===recapPeriod}" class="${k===recapPeriod?'primary':''}">${k}</button>`).join('')}</div>
  ${recapPeriod==='Alles'?'':`<div class="recap-date-field"><label for="recapDateToggle">Referentiedatum</label><button type="button" id="recapDateToggle" aria-expanded="false" aria-controls="recapDateCalendar">${esc(recapDate.split('-').reverse().join('-'))}<span aria-hidden="true">▾</span></button><div id="recapDateCalendar" hidden></div></div>`}
  ${recapPeriod==='Dienst'?'<label>Dienst<select id="recapduty">'+dutyOptions(recapDuty,false,true).replace('<option value="All" >Alle diensten</option>','')+'</select></label>':''}`;
}
function dashData(activities){
  const modes={manual:[],takeover:[],stop:[],none:[],unknown:[]};
  // A manual docking explicitly tagged as an afstopper belongs in the Afgestopt bucket.
  // Retain the saved manual status; only the dashboard grouping changes.
  for(const p of activities){const mode=marshallingMode(p);modes[mode==='manual'&&isAfstopper(p)?'stop':mode].push(p);}
  const ps=activities.filter(isDocking),aanpikkers=activities.filter(isAanpikker),followMe=activities.filter(isFollowMe),monitor=activities.filter(p=>reasonOf(p)==='VDGS Monitoring'),nonManualFaults=modes.none.filter(vdgsFailure),other=modes.none.filter(p=>!isFollowMe(p)&&!isAanpikker(p)&&reasonOf(p)!=='VDGS Monitoring'&&!vdgsFailure(p));
  return {activities,modes,ps,aanpikkers,followMe,monitor,nonManualFaults,other,unknownActivity:activities.filter(p=>reasonOf(p)==='Not specified'),n:ps.length,regs:tallyRec(ps,dashReg),types:tallyRec(ps,dashType),air:tallyRec(ps,p=>canonicalAirline(p.airline)),gates:tallyRec(ps,dashGate),piers:tallyRec(ps,p=>pierOf(p)),reasons:tallyRec(activities,p=>reasonLabel(reasonOf(p))),countries:tallyRec(ps,p=>flagCountry(p.registration)),cats:tallyRec(ps,p=>recognize(recordType(p))?.[4]||'Onbekend'),fail:activities.filter(vdgsFailure),medical:activities.filter(isMedical),technical:activities.filter(isTechnical),afstop:ps.filter(p=>marshallingMode(p)==='stop'||isAfstopper(p)),diversion:activities.filter(isDiversion)};
}
function dashMatch(rows,label){const id=String(++dashboardMatchId);dashboardMatches.set(id,{rows,label});return id;}
function dashRank(ps,entries,fn,{limit=3,photo=false}={}){
  if(!entries.length)return '<p class="muted">Geen registraties in deze periode.</p>';
  const total=ps.length||1,max=entries[0][1]||1;
  return '<div class="dash-ranklist">'+entries.slice(0,limit).map(([k,n],i)=>{
    const matching=ps.filter(p=>String(fn(p)??'').trim()===k),id=dashMatch(matching,k),r=photo?tallyRec(matching,dashReg)[0]?.[0]:null;
    const rank=entries.findIndex(x=>x[1]===n)+1, pct=Math.round(n/total*100);
    return `<div class="dash-rankitem"><button type="button" data-dash-match="${id}" class="dash-rank" aria-label="${esc(k)}, ${n} gemarshald, bekijk registraties"><span class="dash-medal medal-${rank}">${rank}</span><span class="dash-rank-body"><strong>${esc(k)}</strong><span class="dash-bar"><i style="width:${100*n/max}%"></i></span></span><span class="dash-rank-count"><b>${dashNumber(n)}×</b><small>${pct}%</small></span><span aria-hidden="true">›</span></button>${r&&dashboardPhotos?'<div class="dash-rankphoto"><small>Voorbeeldregistratie: '+esc(r)+'</small><div class="photo recap-aircraft-photo" data-reg="'+esc(r)+'"></div></div>':''}</div>`;
  }).join('')+'</div>';
}
function dashSection(title,content,open=false){return `<section class="dash-section"><details ${open?'open':''}><summary>${esc(title)}</summary><div class="dash-section-body">${content}</div></details></section>`;}
function dashRecords(d){
  const bestDay=tallyRec(d.ps,p=>p.date)[0],bestMonth=tallyRec(d.ps,p=>p.date?.slice(0,7))[0];
  const largest=d.ps.map(p=>({p,t:recognize(recordType(p))||recognize(p.type)||recognize(p.typeRaw)})).filter(x=>Number.isFinite(Number(x.t?.[3]))&&Number(x.t[3])>0).sort((a,b)=>Number(b.t[3])-Number(a.t[3]))[0];
  const bestDuty=dashBestDuty(d.ps);
  const record=(label,value,sub='')=>`<div class="dash-record"><small>${esc(label)}</small><b>${esc(value)}</b><small>${esc(sub)}</small></div>`;
  return '<div class="dash-recordgrid">'+record('Drukste dienst',bestDuty?dashNumber(bestDuty.n)+' dockings':'—',bestDuty?historyDateLabel(bestDuty.d)+' · '+dutyNames[bestDuty.k]:'')+record('Drukste kalenderdag',bestDay?dashNumber(bestDay[1])+' dockings':'—',bestDay?historyDateLabel(bestDay[0]):'')+record('Drukste maand',bestMonth?dashNumber(bestMonth[1])+' dockings':'—',bestMonth?.[0]||'')+record('Breedste spanwijdte',largest?Number(largest.t[3]).toLocaleString('nl-NL')+' m':'—',largest?shortLabel(largest.t):'')+record('Meest bezochte VOP',d.gates[0]?.[0]||'—',d.gates[0]?dashNumber(d.gates[0][1])+' dockings':'')+'</div>';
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
  const stops=d.reasons.map(([,n],i)=>{const a=pos;pos+=100*n/Math.max(1,d.activities.length);return colors[i%colors.length]+' '+a+'% '+pos+'%';});
  return `<div class="dash-reasons"><div class="dash-ring" style="--ring:${stops.length?'conic-gradient('+stops.join(',')+')':'var(--dash-line)'}"><div><b>${dashNumber(d.activities.length)}</b><small>Registraties</small></div></div><div class="dash-reasonlegend">${d.reasons.map(([k,n],i)=>`<button data-dash-match="${dashMatch(d.activities.filter(p=>reasonLabel(reasonOf(p))===k),k)}"><i style="background:${colors[i%colors.length]}"></i><span>${esc(k)}</span><b>${n}</b></button>`).join('')||'<p class="muted">Geen gegevens.</p>'}</div></div>`;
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
  const byGate=new Map();for(const p of d.ps){const gate=dashGate(p);if(!byGate.has(gate))byGate.set(gate,[]);byGate.get(gate).push(p)}
  const points=Object.entries(osmPoints),counts=new Map(d.gates),areas=['Alles',...new Set(points.map(([g])=>g.match(/^[A-Z]+/)?.[0]).filter(Boolean).sort())];
  if(!areas.includes(dashboardArea))dashboardArea='Alles';
  const visible=points.filter(([g])=>dashboardArea==='Alles'||g.match(/^[A-Z]+/)?.[0]===dashboardArea),project=([lon,lat])=>[(lon-4.728)*68000,(52.326-lat)*111000],coords=visible.map(([g,p])=>[g,...project(p)]);
  const xs=coords.map(x=>x[1]),ys=coords.map(x=>x[2]),pad=dashboardArea==='Alles'?180:100;
  let w=Math.max(200,Math.max(...xs,0)-Math.min(...xs,0)+2*pad),h=Math.max(200,Math.max(...ys,0)-Math.min(...ys,0)+2*pad),cx=0,cy=0;
  if(coords.length){cx=(Math.max(...xs)+Math.min(...xs))/2;cy=(Math.max(...ys)+Math.min(...ys))/2;w=Math.max(200,Math.max(...xs)-Math.min(...xs)+2*pad);h=Math.max(200,Math.max(...ys)-Math.min(...ys)+2*pad);}
  // Keep the map view readable even when a single pier is long and narrow.
  w=Math.max(w,h*1.1);h=Math.max(h,w*.72);
  dashboardMapBounds={cx,cy,w,h};
  const box=dashMapBox();
  const r=Math.max(5,w/135),max=Math.max(1,...d.gates.map(x=>x[1]));
  const color=n=>n===0?'#687788':n/max<=.25?'#5ea7eb':n/max<=.5?'#69cba2':n/max<=.75?'#f2ce67':'#ff885d';
  const known=d.gates.filter(([g])=>Object.hasOwn(osmPoints,g)).reduce((sum,x)=>sum+x[1],0);
  const runs=runwayData.map(([, ,x1,y1,x2,y2,width])=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#4a5967" stroke-width="${width}"/>`).join('');
  return `<p class="muted">Dockings per VOP in de gekozen periode. ${dashNumber(known)} van ${dashNumber(d.n)} dockings hebben een bekende kaartpositie.</p><div class="dash-mapcontrols"><label>Platform<select id="dashArea">${areas.map(a=>`<option value="${esc(a)}" ${dashboardArea===a?'selected':''}>${esc(a==='K'?'K-apron':a==='M'?'M-apron':a==='U'?'Uniform':a)}</option>`).join('')}</select></label><div><button data-dash-zoom="out" aria-label="Uitzoomen" ${dashboardZoom<=1?'disabled':''}>−</button><button data-dash-zoom="in" aria-label="Inzoomen" ${dashboardZoom>=4?'disabled':''}>+</button><button data-dash-zoom="reset" aria-label="Kaart centreren" title="Kaart centreren">↺</button></div></div><svg class="dash-map" viewBox="${box.join(' ')}" role="group" aria-label="Kaart met bekende VOP-posities van Schiphol">${runs}${coords.map(([g,x,y])=>{const n=counts.get(g)||0,id=dashMatch(byGate.get(g)||[],g);return `<g role="button" tabindex="0" data-dash-match="${id}" aria-label="${esc(g)}, ${n} dockings"><title>${esc(g)} · ${n} dockings</title>${n?`<circle cx="${x}" cy="${y}" r="${r*2.7}" fill="${color(n)}" opacity=".17"/>`:''}<circle cx="${x}" cy="${y}" r="${n?r*1.15:r*.62}" fill="${color(n)}" stroke="#0a1528" stroke-width="${r*.2}"/>${dashboardArea!=='Alles'?`<text x="${x+r*1.3}" y="${y-r}" font-size="${r*1.9}" fill="#f3f6fa" stroke="#0a1528" stroke-width="${r*.25}" paint-order="stroke">${esc(g)}</text>`:''}</g>`;}).join('')}</svg><div class="dash-maplegend">${[['#687788','0'],['#5ea7eb','Laag'],['#69cba2','Middel'],['#f2ce67','Hoog'],['#ff885d','Meeste']].map(([c,t])=>`<span><i style="background:${c}"></i>${t}</span>`).join('')}</div><small>Kleuren zijn relatief ten opzichte van de drukste VOP in deze periode. Kaartposities uit de bestaande logboekkaart; niet voor operationeel gebruik. OSM-bijdragers / LVNL, zie de kaartpagina.</small><h3>Top 5 VOP’s</h3>${dashRank(d.ps,d.gates,dashGate,{limit:5})}<button class="wide" data-dash-fullmap>Volledige kaart · alle datums ›</button>`;
}
// Keep the viewport between renders and update it directly while dragging/pinching.
function dashMapBox(){
 const {cx,cy,w,h}=dashboardMapBounds, c=dashboardMapCenter||[cx,cy];
 return [c[0]-w/dashboardZoom/2,c[1]-h/dashboardZoom/2,w/dashboardZoom,h/dashboardZoom];
}
function dashMapPaint(m){
 if(!m||!dashboardMapBounds)return;
 m.setAttribute('viewBox',dashMapBox().join(' '));
 document.querySelectorAll('[data-dash-zoom]').forEach(b=>{if(b.dataset.dashZoom!=='reset')b.disabled=b.dataset.dashZoom==='out'?dashboardZoom<=1:dashboardZoom>=4});
}
let dashGesture=null,dashSuppressTap=false;
function dashGestureSnapshot(g){
 const pts=[...g.points.values()], n=pts.length;
 return {x:pts.reduce((a,p)=>a+p.x,0)/n,y:pts.reduce((a,p)=>a+p.y,0)/n,d:n>1?Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y):0,box:dashMapBox(),zoom:dashboardZoom};
}
document.addEventListener('pointerdown',e=>{
 const m=e.target.closest('.dash-map');
 if(!m||(e.pointerType==='mouse'&&e.button!==0))return;
 if(!dashGesture||dashGesture.m!==m){dashGesture={m,points:new Map()};dashSuppressTap=false;}
 const g=dashGesture;
 g.points.set(e.pointerId,{x:e.clientX,y:e.clientY});
 g.start=dashGestureSnapshot(g);
 if(g.points.size>1)dashSuppressTap=true;
});
document.addEventListener('pointermove',e=>{
 const g=dashGesture;
 if(!g||!g.m.isConnected||!g.points.has(e.pointerId))return;
 g.points.set(e.pointerId,{x:e.clientX,y:e.clientY});
 const s=g.start,now=dashGestureSnapshot(g),rect=g.m.getBoundingClientRect();
 if(!rect.width||!rect.height)return;
 if(Math.hypot(now.x-s.x,now.y-s.y)>5||g.points.size>1)dashSuppressTap=true;
 if(!dashSuppressTap)return;
 const [x,y,w,h]=s.box,k=Math.max(w/rect.width,h/rect.height);
 dashboardZoom=Math.max(1,Math.min(4,s.zoom*(s.d&&now.d?now.d/s.d:1)));
 const f=s.zoom/dashboardZoom, ox=rect.left+rect.width/2,oy=rect.top+rect.height/2;
 const ax=x+w/2+(s.x-ox)*k,ay=y+h/2+(s.y-oy)*k;
 const b=dashboardMapBounds, clamp=(q,c,size)=>Math.max(c-size/2,Math.min(c+size/2,q));
 dashboardMapCenter=[clamp(ax-(now.x-ox)*k*f,b.cx,b.w),clamp(ay-(now.y-oy)*k*f,b.cy,b.h)];
 dashMapPaint(g.m);
});
function dashGestureEnd(e){
 const g=dashGesture;if(!g||!g.points.has(e.pointerId))return;
 g.points.delete(e.pointerId);
 if(g.points.size)g.start=dashGestureSnapshot(g);else dashGesture=null;
}
document.addEventListener('pointerup',dashGestureEnd);
document.addEventListener('pointercancel',dashGestureEnd);
document.addEventListener('click',e=>{
 if(dashSuppressTap&&e.detail!==0&&e.target.closest('.dash-map')){e.preventDefault();e.stopImmediatePropagation();dashSuppressTap=false;}
},true);

function dashSpecials(d){
  return '<div class="dash-specials">'+[['Medical Emergency',d.medical,'medical'],['Vliegtuig Technisch',d.technical,'technical'],['VDGS-storing',d.fail,'warning'],['Afstoppers',d.afstop,'afstopper'],['Uitwijkers',d.diversion,'diversion']].map(([label,rows,icon])=>`<button data-dash-match="${dashMatch(rows,label)}" class="dash-special"><span class="recap-special-icon ${icon}">${recapIcon(icon)}</span><span>${label}</span><b class="${icon}">${dashNumber(rows.length)}</b><span aria-hidden="true">›</span></button>`).join('')+'</div>';
}
function dashBestDuty(ps){
  const groups=new Map();
  for(const p of ps){const info=shiftInfo(p);if(info.k==='Unknown')continue;const key=info.d+'|'+info.k;const entry=groups.get(key)||{d:info.d,k:info.k,n:0};entry.n++;groups.set(key,entry)}
  return [...groups.values()].sort((a,b)=>b.n-a.n||b.d.localeCompare(a.d)||a.k.localeCompare(b.k))[0];
}
function dashPeriodName(){
  if(recapPeriod==='Alles')return 'Je volledige logboek';
  if(recapPeriod==='Maand')return new Date(recapDate+'T12:00:00').toLocaleDateString('nl-NL',{month:'long',year:'numeric'});
  if(recapPeriod==='Jaar')return recapDate.slice(0,4);
  if(recapPeriod==='Dienst')return historyDateLabel(recapDate)+' · '+(dutyNames[recapDuty]||'Dienst');
  const [a,b]=recapRange();return historyDateLabel(a)+' – '+historyDateLabel(b);
}
function dashRecapHighlights(d){
  const type=d.types[0],topReg=d.regs[0],leadGate=d.gates[0],bestDuty=dashBestDuty(d.ps);
  const liveries=d.regs.filter(([r])=>aircraftMeta(r).livery);
  const featured=liveries[0]||topReg;
  const featuredDocking=featured?d.ps.find(p=>dashReg(p)===featured[0]):null;
  const topRegDocking=topReg?d.ps.find(p=>dashReg(p)===topReg[0]):null;
  const topRegTies=topReg?d.regs.filter(([,n])=>n===topReg[1]).map(([r])=>r):[];
  const typeRows=type?d.ps.filter(p=>dashType(p)===type[0]&&dashReg(p)):[];
  const typeDocking=typeRows.find(p=>dashReg(p)!==featured?.[0])||typeRows[0];
  const [start]=recapRange(),all=recapPeriod==='Dienst'?[]:dashboardAll();
  const before=all.filter(p=>p.date<start);
  const previousRegs=new Set(before.map(dashReg).filter(Boolean));
  const novel=recapPeriod==='Dienst'?null:d.regs.filter(([r])=>!previousRegs.has(r)).length;
  return {type,topReg,topRegDocking,topRegTies,leadGate,bestDuty,featured,featuredDocking,typeDocking,isLivery:!!liveries.length,novel};
}
function dashRecapPhoto(p){
  if(!p||!dashReg(p))return '';
  const r=dashReg(p);
  return `<figure class="dash-recap-figure"><div class="dash-recap-photo" data-recap-photo="${esc(r)}" data-reg="${esc(r)}"><span class="dash-recap-photo-placeholder">${recapIcon('aircraft')}<small>${esc(r)}</small></span></div><figcaption>${registrationFlag(r)} ${esc(r)}${p.airline?' · '+esc(canonicalAirline(p.airline)):''}</figcaption></figure>`;
}
function dashStory(d,h){
  const period=dashPeriodName();
  const pair=(a,label,b,label2)=>`<div class="dash-story-pair"><div><b>${dashNumber(a)}</b><small>${esc(label)}</small></div><div><b>${dashNumber(b)}</b><small>${esc(label2)}</small></div></div>`;
  const cmp=recapComparison(d.n);
  const change=cmp?`<span class="dash-story-change"><strong class="${cmp.delta>0?'recap-up':cmp.delta<0?'recap-down':''}">${esc(cmp.display+cmp.unit)}</strong> · ${esc(cmp.label.toLowerCase())}: ${dashNumber(cmp.old)}</span>`:'';
  const slides=[];
  const add=(style,label,body)=>slides.push({style,label,body});
  if(!d.n){
    add('empty','Je recap begint hier',`<div class="dash-story-mark">${paddles()}</div><h3>Geen handmatig gemarshallede toestellen in deze periode</h3><p>Kies een andere periode of registreer je volgende docking.</p>`);
  }else{
    add('intro','Jouw marshallingverhaal',`<div class="dash-story-brand"><img src="vest-exact-symbol-192.png" alt="" width="58" height="58"><span>MARSHALLING<br>LOGBOOK</span></div><div class="dash-story-number">${dashNumber(d.n)}</div><h3>Handmatig gemarshald</h3>${change}<p>${esc(period)}</p>`);
    add('record','Hoe je de toestellen hebt gemarshald',`<div class="dash-story-pair"><div><b>${dashNumber(d.modes.manual.length)}</b><small>Volledig handmatig</small></div><div><b>${dashNumber(d.modes.takeover.length)}</b><small>Overgenomen van VDGS</small></div></div><div class="dash-story-callout"><b>${dashNumber(d.modes.stop.length)}</b><span>Handmatig afgestopt</span></div>`);
    add('collection','Jouw collectie',`<div class="dash-story-mark">${recapIcon('types')}</div><div class="dash-story-number">${dashNumber(d.regs.length)}</div><h3>Unieke registraties</h3>${pair(d.types.length,'Vliegtuigtypes',d.air.length,'Maatschappijen')}${h.novel===null?'':`<div class="dash-story-callout"><b>+${dashNumber(h.novel)}</b><span>Nieuwe registraties in je collectie</span></div>`}`);
    if(h.topReg&&h.topRegDocking)add('aircraft','Meest gemarshalde registratie',`${dashRecapPhoto(h.topRegDocking)}<h3 class="dash-story-aircraft">${esc(h.topReg[0])}</h3><p>${esc([canonicalAirline(h.topRegDocking.airline),dashType(h.topRegDocking)].filter(Boolean).join(' · '))}</p><div class="dash-story-number compact">${dashNumber(h.topReg[1])}×</div><p>Handmatig gemarshald in deze periode.</p>${h.topRegTies.length>1?`<small>Gedeelde eerste plaats${h.topRegTies.length<=4?': '+esc(h.topRegTies.filter(r=>r!==h.topReg[0]).join(', ')):' met '+dashNumber(h.topRegTies.length-1)+' andere registraties'}</small>`:''}${h.isLivery&&h.featured?.[0]===h.topReg[0]?'<small>Door jou als speciale livery gemarkeerd.</small>':''}`);
    if(d.regs.length)add('registrations','Jouw vliegtuigregistraties',`<p><strong>${dashNumber(d.regs.length)}</strong> unieke handmatig gemarshalde toestellen</p><div class="dash-story-reglist" tabindex="0" role="region" aria-label="Alle gemarshalde registraties">${[...d.regs].sort(([a],[b])=>a.localeCompare(b,'nl')).map(([reg,n])=>`<div class="dash-story-reg"><b>${esc(reg)}</b><span>${dashNumber(n)}×</span></div>`).join('')}</div>`);
    if(h.type)add('aircraft','Meest gemarshald type',`${dashRecapPhoto(h.typeDocking)}<h3 class="dash-story-aircraft">${esc(h.type[0])}</h3><div class="dash-story-number compact">${dashNumber(h.type[1])}×</div><p>${Math.round(h.type[1]/d.n*100)}% van jouw dockings in deze periode.</p>`);
    if(h.isLivery&&h.featuredDocking&&h.featured[0]!==h.topReg?.[0])add('aircraft','Bijzondere livery',`${dashRecapPhoto(h.featuredDocking)}<h3 class="dash-story-aircraft">${esc(h.featured[0])}</h3><p>${esc([canonicalAirline(h.featuredDocking.airline),dashType(h.featuredDocking)].filter(Boolean).join(' · '))}</p><div class="dash-story-number compact">${dashNumber(h.featured[1])}×</div><small>Door jou als speciale livery gemarkeerd.</small>`);
    if(h.leadGate)add('apron','Jouw marshallinggebied',`<div class="dash-story-mark">${recapIcon('gate')}</div><span class="dash-story-gate">${esc(h.leadGate[0])}</span><h3>Meest bezochte VOP</h3><p>${dashNumber(h.leadGate[1])} dockings op deze stand.</p>${pair(d.gates.length,'Unieke VOP’s',d.piers.length,'Platforms / pieren')}`);
    if(h.bestDuty)add('record','Jouw drukste dienst',`<div class="dash-story-mark">${recapIcon('record')}</div><div class="dash-story-number">${dashNumber(h.bestDuty.n)}</div><h3>Dockings in één dienst</h3><p>${esc(historyDateLabel(h.bestDuty.d))} · ${esc(dutyNames[h.bestDuty.k]||h.bestDuty.k)}</p>`);
    if(d.medical.length||d.technical.length||d.fail.length||d.afstop.length||d.diversion.length){
      const specials=[['Medical',d.medical.length,'medical'],['Technisch',d.technical.length,'technical'],['VDGS-storing',d.fail.length,'warning'],['Afstoppers',d.afstop.length,'afstopper'],['Uitwijkers',d.diversion.length,'diversion']];
      add('moments','Bijzondere registraties',`<div class="dash-story-specials">${specials.map(([label,n,icon])=>`<div><span class="recap-special-icon ${icon}">${recapIcon(icon)}</span><b class="${icon}">${dashNumber(n)}</b><small>${esc(label)}</small></div>`).join('')}</div><p>De aantallen kunnen elkaar overlappen.</p>`);
    }
    add('finish','Een periode om op terug te kijken',`<div class="dash-story-mark">${paddles()}</div><div class="dash-story-number">${dashNumber(d.n)}</div><h3>Handmatig gemarshald · ${esc(period)}</h3>${pair(d.regs.length,'Registraties',dashDuties(d.ps),'Diensten')}<p>Bewaar je terugblik als afbeelding.</p>`);
  }
  if(d.modes.none.length||d.modes.unknown.length||d.followMe.length||d.aanpikkers.length||d.monitor.length){add('record','Overige werkzaamheden',`${pair(d.followMe.length,'Follow-Me',d.aanpikkers.length,'Aanpikkers')}${pair(d.monitor.length,'VDGS monitoren',d.modes.none.length,'Niet handmatig')}${d.modes.unknown.length?`<p>${dashNumber(d.modes.unknown.length)} historische registraties nog niet vastgesteld.</p>`:''}<small>Werkzaamheden kunnen elkaar overlappen.</small>`)}
  return `<section class="dash-story-section">
    <div class="dash-story-header"><h2>Jouw Recap</h2><small>Swipe of gebruik de pijlen</small></div>
    <div class="dash-story-track" id="dashStory" tabindex="0" role="region" aria-label="Swipebare marshalling recap">${slides.map(({style,label,body},i)=>`<article class="dash-story-slide story-${style}" aria-label="Kaart ${i+1} van ${slides.length}"><small class="dash-story-kicker">${esc(period)}</small><h2>${esc(label)}</h2><div class="dash-story-content">${body}</div><span class="dash-story-index">${i+1} / ${slides.length}</span></article>`).join('')}</div>
    <div class="dash-story-progress" aria-hidden="true"><i id="dashStoryProgress" style="width:${100/slides.length}%"></i></div>
    <div class="dash-story-nav"><button type="button" data-dash-story="-1" aria-label="Vorige kaart" ${slides.length===1?'disabled':''}>‹</button><div class="dash-story-dots">${slides.map((_,i)=>`<button type="button" data-dash-story-index="${i}" aria-label="Kaart ${i+1}" aria-current="${i===0}"></button>`).join('')}</div><button type="button" data-dash-story="1" aria-label="Volgende kaart" ${slides.length===1?'disabled':''}>›</button></div>
    <p id="dashStoryStatus" class="dash-story-status" aria-live="polite">Kaart 1 van ${slides.length}</p>
    <button type="button" class="primary wide dash-recap-download" id="recapdownload" ${d.n?'':'disabled'}>Recap als PNG opslaan</button>
    <small class="dash-share-note">De afbeelding bevat totalen, hoogtepunten en de meest gemarshalde registratie; geen VOP’s, foto’s of storingsmeldingen.</small>
  </section>`;
}
function dashRecap(d){
  return `<section class="dash-recap-select"><h2>Marshalling Recap</h2>${dashPeriodControls()}</section>${dashStory(d,dashRecapHighlights(d))}`;
}
function dashStoryIndex(track){
  return Math.max(0,Math.min(track.children.length-1,Math.round(track.scrollLeft/Math.max(1,track.clientWidth))));
}
function dashStoryGo(track,next){
  const i=Math.max(0,Math.min(track.children.length-1,next));
  track.scrollTo({left:i*track.clientWidth,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  if(i===dashStoryIndex(track))dashUpdateStory(track);
}
function dashUpdateStory(track){
  if(!track?.isConnected||!track.children.length)return;
  const i=dashStoryIndex(track),n=track.children.length;
  if(track.dataset.activeStory===String(i))return;track.dataset.activeStory=String(i);
  document.querySelectorAll('[data-dash-story-index]').forEach((b,j)=>b.setAttribute('aria-current',String(i===j)));
  const progress=document.getElementById('dashStoryProgress');if(progress)progress.style.width=100*(i+1)/n+'%';
  const status=document.getElementById('dashStoryStatus');if(status&&status.textContent!==`Kaart ${i+1} van ${n}`)status.textContent=`Kaart ${i+1} van ${n}`;
  const prev=document.querySelector('[data-dash-story="-1"]'),next=document.querySelector('[data-dash-story="1"]');if(prev)prev.disabled=i===0;if(next)next.disabled=i===n-1;
  const photo=track.children[i]?.querySelector('[data-recap-photo]');
  // Use the existing photo provider/credits; only request the visible slide.
  if(photo&&!photo.dataset.photoStarted){
    photo.classList.add('photo');photo.dataset.photoStarted='1';
    fillPhoto(photo).catch(()=>{if(photo.isConnected)photo.textContent='Geen foto beschikbaar'});
  }
}
function dashCalendar(d){
  const month=recapDate.slice(0,7),first=month+'-01',y=+month.slice(0,4),m=+month.slice(5,7),days=new Date(y,m,0).getDate(),offset=(new Date(y,m-1,1).getDay()+6)%7;
  const counts=new Map();for(const p of d.ps)counts.set(p.date,(counts.get(p.date)||0)+1);
  let cells=['Ma','Di','Wo','Do','Vr','Za','Zo'].map(x=>`<small>${x}</small>`).join('')+'<span></span>'.repeat(offset);
  for(let i=1;i<=days;i++){const date=month+'-'+String(i).padStart(2,'0'),v=counts.get(date)||0;cells+=`<button data-recapday="${date}" class="${v?'recap-day-active':''} ${v>=10?'recap-day-busy':''}" aria-label="${historyDateLabel(date)}, ${v} dockings">${i}<small>${v||'–'}</small></button>`}
  return `<p class="muted">${esc(new Date(y,m-1,1).toLocaleDateString('nl-NL',{month:'long',year:'numeric'}))} · tik op een datum voor de historie.</p><div class="recap-calendar">${cells}</div>`;
}
function dashModeBreakdown(d){
 const parts=[['Volledig handmatig',d.modes.manual],['Overgenomen van VDGS',d.modes.takeover],['Afgestopt',d.modes.stop]];
 return '<div class="dash-mode-grid">'+parts.map(([label,rows])=>'<button type="button" class="dash-mode-item" data-dash-match="'+dashMatch(rows,label)+'"><b>'+dashNumber(rows.length)+'</b><small>'+esc(label)+'</small></button>').join('')+'</div>';
}
function dashActivities(d){
 const rows=[['Follow-Me / voorrijden',d.followMe],['Aanpikkers',d.aanpikkers],['VDGS monitoren',d.monitor],['VDGS-storing zonder handmatig marshallen',d.nonManualFaults],['Overige niet-handmatige werkzaamheden',d.other]];
 const line=(label,list)=>'<button type="button" class="dash-activity-row" data-dash-match="'+dashMatch(list,label)+'"><span>'+esc(label)+'</span><b>'+dashNumber(list.length)+'</b><span aria-hidden="true">›</span></button>';
 return '<div class="dash-activity-total"><span>Totaal logboekregistraties</span><b>'+dashNumber(d.activities.length)+'</b></div>'+line('Niet handmatig gemarshald',d.modes.none)+(d.modes.unknown.length?'<div class="dash-unknown"><b>Historie controleren</b>'+line('Handmatige status nog onbekend',d.modes.unknown)+'<small>Niet meegeteld als handmatig gemarshald. Open een registratie om dit aan te geven.</small></div>':line('Handmatige status nog onbekend',d.modes.unknown))+(d.unknownActivity.length?line('Werkzaamheid nog onbekend',d.unknownActivity):'')+'<h3>Aanvullende werkzaamheden</h3>'+rows.map(([label,list])=>line(label,list)).join('')+(d.followMe.length?'<h3>Redenen Follow-Me</h3>'+[...followMeReasonOptions.filter(([k])=>k),['','Niet opgegeven']].map(([key,label])=>[label,d.followMe.filter(p=>key?p.followMeReason===key:!followMeReasonLabel(p.followMeReason))]).filter(([,list])=>list.length).map(([label,list])=>line(label,list)).join(''):'')+'<small class="muted">Een combinatie, zoals voorrijden én marshallen, kan in meerdere werkzaamheden voorkomen. Het toestel telt maar één keer mee als handmatig gemarshald.</small>';
}
function dashStats(d){
  const metrics=[[d.regs.length,'Registraties'],[d.types.length,'Vliegtuigtypes'],[d.air.length,'Maatschappijen'],[d.gates.length,'VOP’s'],[dashDuties(d.activities),'Diensten'],[d.fail.length,'VDGS-storingen']];
  const cmp=recapComparison(d.n);
  const comparison=cmp?`<div class="dash-hero-comparison"><strong class="${cmp.delta>0?'recap-up':cmp.delta<0?'recap-down':''}">${esc(cmp.display+cmp.unit)}</strong><small>${esc(cmp.label)}: ${dashNumber(cmp.old)}</small></div>`:'';
  return `<section class="dash-hero"><h2>Marshalling Dashboard</h2>${dashPeriodControls()}<div class="dash-hero-banner"><span>${esc(dashPeriodName())}</span><div class="dash-hero-total"><div><div class="dash-big">${dashNumber(d.n)}</div><strong>Handmatig gemarshald</strong></div><div class="dash-hero-icon" aria-hidden="true">${paddles()}</div></div>${comparison}</div>${dashModeBreakdown(d)}<div class="dash-metrics">${metrics.map(([n,k])=>`<div><b>${dashNumber(n)}</b><small>${esc(k)}</small></div>`).join('')}</div></section>
  ${dashSection('Overige werkzaamheden',dashActivities(d))}
  ${dashSection('Handmatig gemarshald per datum',dashTrend(d))}
  ${dashSection('Top 3 ranglijsten',`<div class="dash-rankhead"><h3>Vliegtuigtypes</h3><button data-dash-photos aria-pressed="${dashboardPhotos}">${dashboardPhotos?'Foto’s verbergen':'Foto’s laden'}</button></div>${dashRank(d.ps,d.types,dashType,{photo:true})}<h3>Registraties</h3>${dashRank(d.ps,d.regs,dashReg,{photo:true})}<h3>Maatschappijen</h3>${dashRank(d.ps,d.air,p=>canonicalAirline(p.airline))}<h3>VOP’s</h3>${dashRank(d.ps,d.gates,dashGate)}`)}
  ${dashSection('Uitgebreide ranglijsten',`<h3>Top 5 vliegtuigtypes</h3>${dashRank(d.ps,d.types,dashType,{limit:5})}<h3>Top 10 registraties</h3>${dashRank(d.ps,d.regs,dashReg,{limit:10})}<h3>Top 5 maatschappijen</h3>${dashRank(d.ps,d.air,p=>canonicalAirline(p.airline),{limit:5})}<h3>Top 5 VOP’s</h3>${dashRank(d.ps,d.gates,dashGate,{limit:5})}`)}
  ${dashSection('Persoonlijke records',dashRecords(d))}
  ${dashSection('Vliegtuigstatistieken',dashFleet(d))}
  ${dashSection('Werkzaamheden · '+d.activities.length,dashReasons(d))}
  ${dashSection('Bijzondere registraties',dashSpecials(d))}
  ${vdgsStats(d.activities)}
  ${dashSection('Kalender',dashCalendar(d))}
  ${dashSection('Mijlpalen',dashAchievements())}`;
}
function dashboardView(){
  dashboardMatches=new Map();dashboardMatchId=0;
  const d=dashData(recapActivityRows());
  const tabs=`<section class="dash-tabs"><div role="group" aria-label="Dashboard of recap"><button data-dash-tab="stats" aria-pressed="${dashboardTab==='stats'}">${navIcon('Dashboard')} Dashboard</button><button data-dash-tab="recap" aria-pressed="${dashboardTab==='recap'}">${navIcon('Collection')} Recap</button></div></section>`;
  let content;
  if(dashboardTab==='stats')content=dashStats(d);
  else content=dashRecap(d);
  return '<div class="dash-page">'+tabs+content+'</div><dialog id="dashMatchDialog" class="dash-dialog" aria-label="Bijbehorende registraties"></dialog>';
}
function dashOpenMatch(id){
  const m=dashboardMatches.get(id),dialog=document.getElementById('dashMatchDialog');if(!m||!dialog)return;
  dialog.innerHTML=`<div class="dash-dialog-head"><div><small>${esc(activityCountLabel(m.rows))}</small><h2>${esc(m.label)}</h2></div><button type="button" data-dash-close aria-label="Sluiten">×</button></div><div class="dash-dialog-list">${m.rows.map(p=>`<div class="dash-dialog-row"><div><b>${esc(p.registration||'—')}</b><small>${esc([p.airline,dashType(p)].filter(Boolean).join(' · '))}</small><small>${esc(historyDateLabel(p.date))} ${esc(p.time||'')} · ${esc(reasonLabel(reasonOf(p)))}${vdgsFailure(p)?' · VDGS-storing':''}</small>${isFollowMe(p)&&followMeReasonLabel(p.followMeReason)?'<small>'+esc(followMeReasonLabel(p.followMeReason))+'</small>':''}<small>${marshalHistoryLabel(p)}</small></div><div class="dash-dialog-gate"><strong>${esc(dashGate(p)||'—')}</strong>${(marshallingMode(p)==='unknown'||reasonOf(p)==='Not specified')?'<button type="button" data-edit="'+esc(p.id)+'">Bewerken ›</button>':p.registration?'<button data-history-filter-reg="'+esc(p.registration)+'" aria-label="Bekijk alle registraties van '+esc(p.registration)+'">Historie ›</button>':''}</div></div>`).join('')||'<p class="muted">Geen registraties in deze periode.</p>'}</div>`;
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
  else if(d.dashZoom){if(d.dashZoom==='reset'){dashboardMapCenter=null;dashboardZoom=1}else dashboardZoom=Math.max(1,Math.min(4,dashboardZoom*(d.dashZoom==='in'?1.5:1/1.5)));dashMapPaint(document.querySelector('.dash-map'));}
  else if('dashFullmap' in d){mode='Heatmap';reasonFilter='All';osmGroup='Alles';osmBox=null;selected='';archiveMapMode='Actueel';go('Map');window.scrollTo(0,0);}
  else if('dashStory' in d||'dashStoryIndex' in d){const track=document.getElementById('dashStory');if(!track)return;dashStoryGo(track,'dashStoryIndex' in d?Number(d.dashStoryIndex):dashStoryIndex(track)+Number(d.dashStory));}
});
document.addEventListener('change',e=>{if(e.target.id==='dashArea'){dashboardArea=e.target.value;dashboardZoom=1;dashboardMapCenter=null;dashRenderKeep('#dashArea');}});
document.addEventListener('keydown',e=>{const t=e.target.closest('g[data-dash-match]');if(t&&['Enter',' '].includes(e.key)){e.preventDefault();dashOpenMatch(t.dataset.dashMatch);}if(e.target.id==='dashStory'&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const track=e.target;dashStoryGo(track,e.key==='Home'?0:e.key==='End'?track.children.length-1:dashStoryIndex(track)+(e.key==='ArrowRight'?1:-1));}});
document.addEventListener('scroll',e=>{if(e.target.id==='dashStory')dashUpdateStory(e.target)},true);

/* Export the chosen period as a local, theme-matched story poster. No external photos,
   stand positions, or special/technical/medical events in the PNG. Only the top registration is included. */
function dashRecapPNG(){
  const d=dashData(recapActivityRows());if(!d.n)return;
  const h=dashRecapHighlights(d),c=document.createElement('canvas');c.width=1080;c.height=1920;
  const x=c.getContext('2d');if(!x){alert('De Recap-afbeelding kan niet worden gemaakt.');return}
  const css=getComputedStyle(document.documentElement),theme=(k,fallback)=>css.getPropertyValue('--amh-'+k).trim()||fallback;
  const bg=theme('071421','#071421'),panel=theme('142638','#142638'),line=theme('385064','#385064'),ink=theme('edf4ff','#edf4ff'),muted=theme('a8bdce','#a8bdce'),accent=theme('brand-accent','#ffd229');
  const fill=(color,left,top,w,h)=>{x.fillStyle=color;x.fillRect(left,top,w,h)};
  const text=(value,left,y,size,color=ink,weight=700,max=940)=>{
    const str=String(value);x.fillStyle=color;x.font=`${weight} ${size}px system-ui, sans-serif`;
    while(size>20&&x.measureText(str).width>max){size-=2;x.font=`${weight} ${size}px system-ui, sans-serif`}
    x.fillText(str,left,y,max);
  };
  const rect=(left,top,w,height,r=24)=>{x.fillStyle=panel;x.beginPath();if(x.roundRect)x.roundRect(left,top,w,height,r);else x.rect(left,top,w,height);x.fill();x.strokeStyle=line;x.lineWidth=2;x.stroke()};
  const grad=x.createLinearGradient(0,0,1080,1920);grad.addColorStop(0,panel);grad.addColorStop(.55,bg);grad.addColorStop(1,panel);x.fillStyle=grad;x.fillRect(0,0,1080,1920);
  x.save();x.globalAlpha=.12;x.translate(760,90);x.rotate(.43);for(let i=0;i<6;i++)fill(accent,i*70,-100,16,650);x.restore();
  fill(accent,70,72,112,9);text('MARSHALLING LOGBOOK',70,128,30,muted,750);text('Mijn Recap',70,225,78,ink,850);
  text(dashPeriodName(),70,286,38,muted,600);
  text(dashNumber(d.n),70,510,190,accent,850);text('Handmatig gemarshald',70,582,47,ink,750);
  const cmp=recapComparison(d.n);if(cmp)text(`${cmp.display+cmp.unit} · ${cmp.label.toLowerCase()}: ${dashNumber(cmp.old)}`,70,642,34,muted,650);
  text(`${dashNumber(d.modes.manual.length)} volledig · ${dashNumber(d.modes.takeover.length)} overgenomen · ${dashNumber(d.modes.stop.length)} afgestopt`,70,678,27,muted,650);
  const metrics=[[d.regs.length,'Unieke registraties'],[d.types.length,'Vliegtuigtypes'],[d.air.length,'Maatschappijen'],[dashDuties(d.activities),'Diensten']];
  metrics.forEach(([n,k],i)=>{const left=70+(i%2)*480,top=700+Math.floor(i/2)*164;rect(left,top,460,146);text(dashNumber(n),left+24,top+69,58,accent,800,412);text(k,left+24,top+120,32,ink,650,412)});
  const highlights=[['MEEST GEMARSHALDE TYPE',h.type? h.type[0]+' · '+dashNumber(h.type[1])+'×':'—'],['MEEST GEMARSHALDE REGISTRATIE',h.topReg?h.topReg[0]+' · '+dashNumber(h.topReg[1])+'×'+(h.topRegTies.length>1?' (gedeeld)':''):'—']];
  if(h.bestDuty)highlights.push(['DRUKSTE DIENST',dashNumber(h.bestDuty.n)+' dockings']);
  else highlights.push(['UNIEKE VOP’S',dashNumber(d.gates.length)]);
  highlights.forEach(([label,value],i)=>{const top=1070+i*183;rect(70,top,940,160);fill(accent,70,top+24,8,112);text(label,102,top+51,27,muted,650,865);text(value,102,top+114,46,ink,800,865)});
  text('Amsterdam Airport Schiphol',70,1780,38,ink,750);
  text('Persoonlijke terugblik · Marshalling Logbook',70,1835,29,muted,500);
  c.toBlob(blob=>{if(blob)download('marshalling-recap-'+recapPeriod.toLowerCase()+'-'+(recapPeriod==='Alles'?'alles':recapDate)+'.png',blob,'image/png');else alert('De afbeelding kon niet worden opgeslagen.')},'image/png');
}
