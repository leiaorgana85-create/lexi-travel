(() => {
  'use strict';
  const API='https://script.google.com/macros/s/AKfycbxeJRgEegJlc7kmtstRJtF0X-b4-0QBk-9dqBpCooDOs4NfPomi4_Kptb0CDSIAqqDw/exec';
  const READS='lexiTravelOfflineReadsV1', QUEUE='lexiTravelOfflineChecksV1';
  const nativeFetch=window.fetch.bind(window);
  try{localStorage.removeItem('lexiLifecycleV1:Lexi Travel')}catch(_){}
  const readActions=new Set(['data','shoppinglist','visitlist','planlist','notecapabilities','eventcapabilities','plancapabilities','shoppingcapabilities','visitcapabilities']);
  const checkActions=new Set(['shoppingsetbought','visitsetvisited']);
  let flight=null, badge=null, revision=0;
  const readFlights=new Map();
  const checkWrites=new Map();
  async function boundedFetch(input,init={},action=''){
    const list=action==='shoppinglist'||action==='visitlist';
    const controller=typeof AbortController==='function'?new AbortController():null;
    const timeout=list?10000:init.method==='POST'?25000:15000;
    let timer;
    const abort=()=>controller?.abort();
    if(init.signal?.aborted)abort();
    init.signal?.addEventListener?.('abort',abort,{once:true});
    try{return await Promise.race([
      (async()=>{
        const result=await nativeFetch(input,controller?{...init,signal:controller.signal}:init);
        // Keep every API deadline active through the complete response body,
        // including Calendar/Notes reads, capabilities, and writes.
        const text=await result.text();
        try{window.lexiTravelSyncStatus?.contact(result.ok&&JSON.parse(text).ok===true)}catch(_){window.lexiTravelSyncStatus?.contact(false)}
        return new Response([204,205,304].includes(result.status)?null:text,{status:result.status,statusText:result.statusText,headers:{'Content-Type':result.headers?.get?.('Content-Type')||'application/json'}});
      })(),
      new Promise((_,reject)=>{timer=setTimeout(()=>{reject(new Error('Connection timed out; saved changes will retry'));abort()},timeout)})
    ])}catch(error){window.lexiTravelSyncStatus?.contact(false);throw error}finally{clearTimeout(timer);init.signal?.removeEventListener?.('abort',abort)}
  }
  function read(key){try{return JSON.parse(localStorage.getItem(key)||'{}')||{}}catch(_){return {}}}
  function write(key,value){localStorage.setItem(key,JSON.stringify(value));if(key===QUEUE)window.lexiTravelSyncStatus?.update()}
  // One-time cutover: these two lists were intentionally cleared by the owner.
  // Preserve Calendar, Plan, credentials and all note drafts.
  try{
    const marker='lexiTravelListsClearedV111';
    if(localStorage.getItem(marker)!=='1'){
      for(const key of ['lexiTravelShoppingCacheV1','lexiTravelVisitCacheV1','lexiTravelVisitDatesV1'])localStorage.removeItem(key);
      const reads=read(READS),queue=read(QUEUE);
      for(const id of Object.keys(reads))if(/:(shoppinglist|visitlist)$/.test(id))delete reads[id];
      for(const [id,record] of Object.entries(queue))if(['shoppingsetbought','visitsetvisited'].includes(record.action))delete queue[id];
      write(READS,reads);write(QUEUE,queue);localStorage.setItem(marker,'1');
    }
  }catch(_){}
  function updateStatus(){if(!badge)return;const n=Object.keys(read(QUEUE)).length;badge.textContent=navigator.onLine===false?'Offline · saved data':n?`${n} waiting to sync`:'';badge.hidden=!badge.textContent}
  function json(data){return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}})}
  function fingerprint(key){let hash=2166136261;for(const ch of key){hash^=ch.charCodeAt(0);hash=Math.imul(hash,16777619)}return (hash>>>0).toString(16)}
  function cacheKey(p){return fingerprint(p.get('key')||'')+':'+JSON.stringify([...p].filter(([k])=>!['key','_','includeNotes','action'].includes(k)).sort())+':'+String(p.get('action')||'data').toLowerCase()}
  function queuedId(p){return String(p.get('action')).toLowerCase()+':'+String(p.get('product')||p.get('place')||'')}
  function overlay(data,p){
    const action=String(p.get('action')||'').toLowerCase();
    if(!['shoppinglist','visitlist'].includes(action)||!Array.isArray(data.items))return data;
    const shopping=action==='shoppinglist',writeAction=shopping?'shoppingsetbought':'visitsetvisited',field=shopping?'bought':'visited',name=shopping?'product':'place';
    data=JSON.parse(JSON.stringify(data));
    for(const record of Object.values(read(QUEUE))){
      if(record.account!==fingerprint(p.get('key')||'')||record.action!==writeAction)continue;
      for(const item of data.items)if(String(item[name])===record.fields[name])item[field]=record.fields[field]==='true';
    }
    return data;
  }
  function cached(p){const record=read(READS)[cacheKey(p)];if(!record)throw new Error('This section has not been saved online yet');return json({...overlay(record.data,p),__lexiOffline:true})}
  function storeResult(p,data){
    const all=read(READS),id=cacheKey(p),previous=all[id];
    // Lightweight calendar reads omit Notes; retain the last complete Notes snapshot.
    if(String(p.get('action')||'data').toLowerCase()==='data'&&p.get('includeNotes')==='0'&&previous?.data?.notes){data={...data,notes:previous.data.notes}}
    all[id]={savedAt:Date.now(),data};try{write(READS,all)}catch(_){/* Existing snapshots remain available. */}
  }
  function queueCheck(p){
    const fields=Object.fromEntries([...p].filter(([k])=>k!=='key'));
    const record={action:String(p.get('action')).toLowerCase(),fields,account:fingerprint(p.get('key')||''),token:Date.now()+':'+Math.random()};
    revision++;const queue=read(QUEUE);queue[queuedId(p)]=record;write(QUEUE,queue);updateStatus();return record;
  }
  function acknowledge(p,record){
    const queue=read(QUEUE);if(queue[queuedId(p)]?.token!==record.token)return;
    revision++;
    // Patch saved read snapshots before removing the pending overlay.
    const all=read(READS),shopping=record.action==='shoppingsetbought',name=shopping?'product':'place',field=shopping?'bought':'visited';
    for(const [id,entry] of Object.entries(all))if(id.startsWith(record.account+':')&&id.endsWith(':'+(shopping?'shoppinglist':'visitlist'))){for(const item of entry.data.items||[])if(String(item[name])===record.fields[name])item[field]=record.fields[field]==='true'}
    write(READS,all);delete queue[queuedId(p)];write(QUEUE,queue);updateStatus();
  }
  function sendCheck(p,record,input,init){
    // Direct edits and background retries must use the same per-row lane.
    // Persisting a newer choice does not let its network write overtake an old one.
    const lane=record.account+':'+queuedId(p);
    const previous=checkWrites.get(lane)||Promise.resolve();
    const next=previous.catch(()=>{}).then(async()=>{
      if(read(QUEUE)[queuedId(p)]?.token!==record.token)return json({ok:true,superseded:true});
      if(navigator.onLine===false)return json({ok:true,queued:true});
      try{
        const response=await boundedFetch(input,init);
        if(response.ok){
          const data=await response.clone().json();
          if(data.ok){acknowledge(p,record);return response}
          if(data.error){
            const queue=read(QUEUE);
            if(queue[queuedId(p)]?.token===record.token){delete queue[queuedId(p)];write(QUEUE,queue)}
            updateStatus();return response;
          }
        }
        if(response.status>=400&&response.status<500)return response;
      }catch(_){/* The durable choice remains available for the next retry. */}
      updateStatus();return json({ok:true,queued:true});
    });
    checkWrites.set(lane,next);
    const cleanup=()=>{if(checkWrites.get(lane)===next)checkWrites.delete(lane)};
    next.then(cleanup,cleanup);
    return next;
  }
  window.fetch=async function travelOfflineFetch(input,init={}){
    const raw=typeof input==='string'?input:input instanceof URL?input.href:input?.url;let url;
    try{url=new URL(raw,location.href)}catch(_){return nativeFetch(input,init)}
    if(url.href.split('?')[0]!==API)return nativeFetch(input,init);
    const method=String(init.method||input?.method||'GET').toUpperCase();
    const p=method==='GET'?new URLSearchParams(url.search):new URLSearchParams(init.body);
    const action=String(p.get('action')||(method==='GET'?'data':'')).toLowerCase();
    if(readActions.has(action)){
      if(navigator.onLine===false)return cached(p);
      let response;const started=revision;
      const requestKey=cacheKey(p)+':'+p.get('includeNotes')+':'+started;
      try{
        let request=readFlights.get(requestKey);
        if(!request){request=boundedFetch(input,init,action).finally(()=>{if(readFlights.get(requestKey)===request)readFlights.delete(requestKey)});readFlights.set(requestKey,request)}
        response=(await request).clone();
      }catch(error){try{return cached(p)}catch(_){throw error}}
      if(response.ok){try{const data=await response.clone().json();if(data.ok){if(started===revision)storeResult(p,data);return json(overlay(data,p))}}catch(_){}}
      if(response.status>=500){try{return cached(p)}catch(_){}}
      return response;
    }
    if(method==='POST'&&checkActions.has(action)){
      // Persist before network access; completion only clears its own version.
      const record=queueCheck(p);
      if(navigator.onLine===false)return json({ok:true,queued:true});
      return sendCheck(p,record,input,init);
    }
    if(navigator.onLine===false)throw new Error('Offline · changes saved on this device will retry online');
    return boundedFetch(input,init);
  };
  function retry(){
    if(flight||navigator.onLine===false)return flight||Promise.resolve();
    flight=(async()=>{
      const key=localStorage.getItem('lexiTravelApiKey');if(!key)return;
      for(const [id,entry] of Object.entries(read(QUEUE))){
        if(entry.account!==fingerprint(key))continue;
        if(read(QUEUE)[id]?.token!==entry.token)continue;
        const p=new URLSearchParams({key,...entry.fields});
        try{const response=await sendCheck(p,entry,API,{method:'POST',body:p,cache:'no-store',redirect:'follow'});const data=await response.json();if(!response.ok||!data.ok||data.queued)break}catch(_){break}
      }
    })().finally(()=>{flight=null;updateStatus()});return flight;
  }
  window.lexiTravelRetryOfflineChecks=retry;
  function retryAll(){
    if(navigator.onLine===false)return;
    retry();
    window.lexiTravelRetryPendingDeletes?.();
    window.lexiCalendarRetryPendingWrites?.(true);
    window.lexiNotesRetryPendingWrites?.(true);
    window.lexiPlanRetryPendingWrites?.();
  }
  window.addEventListener('online',()=>{updateStatus();retryAll()});window.addEventListener('offline',updateStatus);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)retryAll()});
  window.addEventListener('pageshow',retryAll);
  setInterval(()=>{if(!document.hidden)retryAll()},30000);
  document.addEventListener('DOMContentLoaded',()=>{
    badge=document.createElement('div');badge.id='offlineStatus';badge.setAttribute('role','status');badge.style.cssText='font-size:11px;color:var(--muted,#8992a3);padding:0 16px 4px;text-align:right';
    // notes-ui already warms the complete Notes snapshot. A second full data
    // request here competes with first-screen reads without adding coverage.
    document.querySelector('.topbar')?.after(badge);updateStatus();retry();
    if ('serviceWorker' in navigator) {
      // A new service worker controls future requests, but an already-open
      // page keeps running its old JS until navigation. Apply upgrades safely.
      const hadController = Boolean(navigator.serviceWorker.controller);
      let handledUpgrade = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || handledUpgrade) return;
        handledUpgrade = true;
        const active = document.activeElement;
        const editing = Boolean(
          active?.matches?.('input, textarea, select, [contenteditable="true"]') ||
          document.querySelector('.calendar-event-editor, #planAddRow:not([hidden]), .lexi-plain-editor, [contenteditable="true"]') ||
          (document.getElementById("notesView")?.classList.contains("active") && document.getElementById("editMode")?.hidden === false)
        );
        if (!editing) {
          window.location.reload();
          return;
        }
        // Never discard an open editor just to upgrade the app shell.
        if (document.getElementById('lexiTravelUpdateReady')) return;
        const notice = document.createElement('div');
        notice.id = 'lexiTravelUpdateReady';
        notice.setAttribute('role', 'status');
        notice.style.cssText = 'padding:6px 12px;font-size:12px;text-align:center';
        notice.append(document.createTextNode('Update ready. Finish editing, then '));
        const apply = document.createElement('button');
        apply.type = 'button';
        apply.textContent = 'Apply update';
        apply.addEventListener('click', () => window.location.reload());
        notice.append(apply);
        const topbar = document.querySelector('.topbar');
        if (topbar) topbar.after(notice);
        else document.body?.prepend(notice);
      });
      navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then(registration => registration.update().catch(() => {}))
        .catch(() => {
          window.lexiTravelSyncStatus?.setupFailed();
          badge.textContent = 'Offline setup needs another online visit';
          badge.hidden = false;
        });
    }
  });
})();
