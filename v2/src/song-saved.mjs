const clients = new WeakMap();
const valid = id => /^[a-f0-9]{32}$/.test(id || "");
export function songScope(session) { const u=session?.state?.user; return u&&!u.isAnonymous&&u.uid ? "user:"+u.uid : "device"; }
export function configureSongSync(session, api) { const store=clients.get(session)?.store || songStore(session); const client=clients.get(session); client.api=api; session.subscribe(()=>store.sync()); globalThis.addEventListener?.("online",()=>store.sync()); globalThis.document?.addEventListener("visibilitychange",()=>{if(!globalThis.document.hidden)void store.sync();}); void store.sync(); return store; }
export function songStore(session, storage=globalThis.localStorage, notify=()=>globalThis.dispatchEvent?.(new Event("lightcity-song-saved"))) {
  const existing=clients.get(session); if(existing && existing.storage===storage) return existing.store;
  const client={storage,api:null,inflight:null};
  const key=(name,scope=songScope(session)) => name=== "saved" ? "lc-saved-songs:v1:"+scope : name==="history" ? "lc-song-history:v1:"+scope : name==="plays" ? "lc-song-plays:v1:"+scope : "lc-song-sync:v1:"+scope;
  const read=(name,scope)=>{try {const v=JSON.parse(storage.getItem(key(name,scope))||"[]");return Array.isArray(v)?v.filter(r=>valid(r.id)):[];}catch{return [];}};
  const write=(name,rows,scope)=>storage.setItem(key(name,scope),JSON.stringify(rows));
  const queue=(id,action,title,progress)=>{const scope=songScope(session);if(scope==='device')return;const operations=read('outbox',scope), group=action==='play'?'plays':['save','unsave'].includes(action)?'saved':'history';write('outbox',[...operations.filter(o=>group==='plays'||o.id!==id||o.group!==group),{id,action,title,group,...progress,...(action==='play'?{eventId:crypto.randomUUID().replaceAll('-','')}:{ }),operationId:Date.now()+':'+Math.random()}],scope);void sync();};
  async function sync(){const scope=songScope(session);if(scope==='device'||!client.api?.getMySongActivity||!client.api?.updateMySongActivity)return;if(client.inflight)return client.inflight;const uid=scope.slice(5);client.inflight=(async()=>{try {
    const migrationKey='lc-song-migrated:v1:'+scope;
    if(storage.getItem(migrationKey)!=='1') {const out=read('outbox',scope);for(const [view,action] of [['saved','save'],['history','record']])for(const row of read(view,scope))if(!out.some(o=>o.id===row.id&&o.group===view))out.push({...row,action,group:view,operationId:Date.now()+':'+Math.random()});write('outbox',out,scope);storage.setItem(migrationKey,'1');}
    while(songScope(session)===scope){const pending=read('outbox',scope);if(!pending.length)break;const op=pending[0];await client.api.updateMySongActivity({id:op.id,action:op.action,eventId:op.eventId,accountUid:uid,...(op.duration ? {seconds:op.seconds,duration:op.duration} : {})});write('outbox',read('outbox',scope).filter(o=>o.operationId!==op.operationId),scope);}
    if(songScope(session)!==scope)return;const remote=await client.api.getMySongActivity({accountUid:uid});if(songScope(session)!==scope)return;
    for(const view of ['saved','history','plays']) {const pending=read('outbox',scope).filter(o=>o.group===view);const records=(Array.isArray(remote?.[view])?remote[view]:[]).filter(r=>valid(r.id));const current=read(view,scope);
      if(view==="history") for(const row of records){
        const local=current.find(r=>r.id===row.id);
        if(!row.duration && local?.duration) Object.assign(row,{seconds:local.seconds,duration:local.duration,completed:local.completed});
      }
      for(const op of pending){const index=records.findIndex(r=>r.id===op.id);if(index>=0)records.splice(index,1);if(op.action==='save'||op.action==='record'||op.action==='play'){const row=current.find(r=>r.id===op.id);if(row)records.unshift(row);}}write(view,records,scope);}notify();
  } catch {} finally {client.inflight=null; if(songScope(session)!==scope) queueMicrotask(()=>void sync()); else if(read('outbox',scope).length) setTimeout(()=>void sync(),15000); } })(); return client.inflight; }
  const store={rows:()=>read('saved'),history:()=>read('history'),plays:()=>read('plays'),playCount:id=>Number(read('plays').find(r=>r.id===id)?.count)||0,play(id,title){if(!valid(id))throw Error('Invalid song');const rows=read('plays'),old=rows.find(r=>r.id===id);write('plays',[{id,title:String(title||id).slice(0,300),count:(Number(old?.count)||0)+1,updatedAt:Date.now()},...rows.filter(r=>r.id!==id)]);queue(id,'play',title);notify();},saved:id=>read('saved').some(r=>r.id===id),sync,
   record(id,title,seconds,duration){
     if(!valid(id))throw Error('Invalid song');
     const rows=read('history'), previous=rows.find(r=>r.id===id);
     let progress;
     if(Number.isFinite(duration)&&duration>0&&Number.isFinite(seconds)){
       seconds=Math.max(0,Math.min(seconds,duration));
       progress={seconds,duration,completed:seconds>=duration-Math.min(5,duration*.05)};
     } else if(previous?.duration){
       progress={seconds:previous.seconds,duration:previous.duration,completed:previous.completed};
     }
     const row={id,title:String(title||id).slice(0,300),updatedAt:Date.now(),...progress};
     write('history',[row,...rows.filter(r=>r.id!==id)].slice(0,500));
     queue(id,'record',title,progress);
     notify();
   },
   removeHistory(id){write('history',read('history').filter(r=>r.id!==id));queue(id,'removeHistory');notify();},
   set(id,title,wanted){if(!valid(id))throw Error('Invalid song');const rows=read('saved').filter(r=>r.id!==id);if(wanted)rows.unshift({id,title:String(title||id).slice(0,300),updatedAt:Date.now()});write('saved',rows);queue(id,wanted?'save':'unsave',title);notify();return wanted;}};
  client.store=store;clients.set(session,client);return store;
}
