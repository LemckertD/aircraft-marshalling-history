/* Pure reconciliation logic: no network or access to local storage. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.amhSyncCore=api;
})(globalThis,()=>{
  'use strict';
  const fields={
    parkings:'id registration date time gate airline type typeCode typeRaw reason notes event duty shiftId marshalMode vdgsMoment activity followMeReason vdgsIncident vdgsSystem vdgsIssue vdgsIssueChoice vdgsIssueNote vdgsManual vdgsSource flight origin destination callsign flightSource task medical technical afstopper diversion originalReason createdAt',
    archive:'id registration date time gate airline type special specialReason notes createdAt',
    shifts:'id date time duty start end type notes createdAt'
  };
  Object.keys(fields).forEach(k=>fields[k]=fields[k].split(' '));
  const kinds=Object.keys(fields);
  const flags=new Set(['vdgsIncident','vdgsManual','medical','technical','afstopper','diversion','special']);
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function keyFor(kind,id){
    if(!kinds.includes(kind)||typeof id!=='string'||!id.trim())throw Error('Ongeldige registratie-ID.');
    const key=kind+'~'+encodeURIComponent(id);
    if(key.length>600)throw Error('Registratie-ID te lang.');
    return key;
  }
  function clean(kind,row){
    keyFor(kind,row?.id);
    const data={};
    for(const k of fields[kind]){
      if(!own(row,k)||row[k]==null)continue;
      const v=row[k];
      if(!(typeof v==='string'||(flags.has(k)&&typeof v==='boolean'))||(typeof v==='string'&&v.length>16384))throw Error('Niet-ondersteund veld: '+k);
      data[k]=v;
    }
    if(kind!=='shifts'&&(typeof data.registration!=='string'||typeof data.date!=='string'))throw Error('Registratie of datum ontbreekt.');
    if(kind==='parkings'){
      if(!own(data,'time'))data.time='';
      if(typeof data.time!=='string')throw Error('Ongeldige tijd.');
    }
    if(JSON.stringify(data).length>60000)throw Error('Registratie te groot voor synchronisatie.');
    return data;
  }
  function collect(db){
    const map=new Map();
    for(const kind of kinds)for(const row of db[kind]||[]){
      const data=clean(kind,row), key=keyFor(kind,data.id);
      if(map.has(key))throw Error('Dubbele registratie-ID; maak een back-up en corrigeer deze vóór synchronisatie.');
      map.set(key,{kind,data});
    }
    return map;
  }
  function checkedRemote(key,doc){
    if(!doc||typeof doc.deleted!=='boolean'||!Number.isSafeInteger(doc.rev)||doc.rev<1||!kinds.includes(doc.kind))throw Error('Onbekend cloudrecord.');
    const data=clean(doc.kind,doc.data);
    if(keyFor(doc.kind,data.id)!==key||Object.keys(doc.data).some(k=>!fields[doc.kind].includes(k)))throw Error('Ongeldig cloudrecord.');
    return {kind:doc.kind,data,deleted:doc.deleted,rev:doc.rev};
  }
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const active=x=>x&&!x.deleted?{kind:x.kind,data:x.data}:null;
  // Baseline represents the last acknowledged cloud revision, NOT the last local value.
  function decide(local,remote,base){
    local=local||null; remote=remote||null; base=base||null;
    if(base&&!remote)return 'missing'; // remote hard deletes never imply local deletion or recreation
    if(eq(local,active(remote)))return 'ack';
    if(!base){
      if(!local)return 'pull';
      if(!remote)return 'push';
      return 'conflict'; // same ID from two sources, including a tombstone
    }
    if(eq(local,active(base)))return 'pull';
    if(remote.rev===base.rev&&eq(remote,base))return 'push';
    return 'conflict';
  }
  function nextDoc(local,remote){
    if(!local&&!remote)throw Error('Geen record om te verwijderen.');
    return {kind:(local||remote).kind,data:(local||remote).data,deleted:!local,rev:(remote?.rev||0)+1};
  }
  function applyRecord(db,key,record){
    const kind=record.kind, rows=db[kind]||[], idx=rows.findIndex(x=>keyFor(kind,x.id)===key);
    if(record.deleted){
      db[kind]=rows.filter((_,i)=>i!==idx);
      if(kind==='shifts'&&db.activeShift===record.data.id)db.activeShift=null;
    }else{
      // Retain device-only fields; clear allowlisted fields removed on another device.
      const prior=idx<0?{}:{...rows[idx]};
      for(const field of fields[kind])delete prior[field];
      const row={...prior,...record.data};
      db[kind]=idx<0?[...rows,row]:rows.map((r,i)=>i===idx?row:r);
    }
    return db;
  }
  return {fields,kinds,keyFor,clean,collect,checkedRemote,eq,active,decide,nextDoc,applyRecord};
});
