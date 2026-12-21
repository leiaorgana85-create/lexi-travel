(() => {
  'use strict';
  const label=document.getElementById('travelSyncStatus');
  if(!label)return;
  let contactState='unknown',connectedKey='',localError=false,offlineSetupError=false;
  const key=()=>localStorage.getItem('lexiTravelApiKey')||'';
  const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'{}')||{}}catch(_){return {}}};
  const nonempty=k=>Object.keys(read(k)).length>0;
  const fingerprint=k=>{let h=2166136261;for(const ch of k){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return (h>>>0).toString(16)};
  function legacyPending(){
    try{
      const raw=localStorage.getItem('lexiTravelOfflineChecksV1');
      const queue=raw===null?{}:JSON.parse(raw);
      if(!queue||typeof queue!=='object'||Array.isArray(queue)||Object.keys(queue).length)return true;
      const d=localStorage.getItem('lexiTravelNoteDraftsV1');
      const drafts=d===null?{}:JSON.parse(d);
      return !drafts||typeof drafts!=='object'||Array.isArray(drafts)||Object.values(drafts).some(x=>!x||!x._syncedAt||x._localDeleted||Number(x.savedAt||0)>Number(x._syncedAt));
    }catch(_){return true}
  }
  function retiredVisitPending(){
    const visit=read('lexiTravelVisitRecordsV2');
    return visit.account===fingerprint(key())&&Object.keys(visit.pending||{}).length>0;
  }
  function pending(){
    return nonempty('lexiNotesPendingUpsertsV1')||nonempty('lexiNotesPendingDeletesV1')
      ||Object.values(read('lexiTravelEventDraftsV1')).some(d=>d&&typeof d==='object'&&(d._localDeleted||!d._syncedAt||Number(d.savedAt||0)>Number(d._syncedAt||0)))
      ||Object.values(read('lexiTravelMonthlyPlanV1')).some(rows=>Array.isArray(rows)&&rows.some(i=>i._dirty))
      ||nonempty('lexiTravelMonthlyPlanDeletedV1')||nonempty('lexiTravelDeleteRetryV1')
      ||legacyPending();
  }
  function update(){
    const k=key();
    if(k!==connectedKey){connectedKey=k;contactState='unknown';localError=false;}
    const waiting=pending();
    const s=!k?'Not connected':localError?'Save failed':navigator.onLine===false?'Offline':waiting?'Sync pending':retiredVisitPending()?'Recovery needed':offlineSetupError?'Offline setup':contactState==='ok'?'Synced':contactState==='failed'?'Sync unavailable':'Connecting…';
    if(label.textContent!==s)label.textContent=s;
    label.title=s==='Synced'?'Last backend contact succeeded; no pending local writes':s==='Sync pending'?'Saved changes will retry automatically':s==='Recovery needed'?'Retired place edits remain on this device for recovery; no live writer':s==='Offline'?(waiting?'Offline; changes waiting to sync':'Offline; saved data available'):s;
  }
  window.lexiTravelSyncStatus={update,contact(ok){update();contactState=ok?'ok':'failed';update()},localFailure(){localError=true;update()},localSaved(){localError=false;update()},setupFailed(){offlineSetupError=true;update()}};
  window.addEventListener('online',()=>{contactState='unknown';update()});
  window.addEventListener('offline',update);window.addEventListener('pageshow',update);window.addEventListener('storage',update);
  document.addEventListener('visibilitychange',update);
  document.getElementById('saveKeyBtn')?.addEventListener('click',()=>setTimeout(update,0));
  document.addEventListener('lexi-plan-change',update);
  document.getElementById('refreshBtn')?.addEventListener('click',()=>{
    const active=document.querySelector('.view.active')?.id;
    if(active==='visitView')window.lexiVisitRefresh?.();
    else if(active==='calendarView'){window.lexiCalendarRetryPendingWrites?.(true);if(typeof loadCalendarData==='function')void loadCalendarData();}
    else if(active==='countryView'){if(typeof loadCountryRules==='function')void loadCountryRules();window.lexiPlanRefreshCurrent?.();window.lexiPlanRetryPendingWrites?.();}
    // Notes retains its own refresh handler and in-flight/draft protections.
  });
  update();
})();
