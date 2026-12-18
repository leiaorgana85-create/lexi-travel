const fs=require('fs'),vm=require('vm'),assert=require('assert');
const root=process.env.TRAVEL_SOURCE_ROOT || require('path').resolve(__dirname,'..')+'/';
const src=f=>fs.readFileSync(root+f,'utf8');
const out=[];
function func(file,name,indent=2){const s=src(file),start=s.indexOf(' '.repeat(indent)+(s.includes(' '.repeat(indent)+'async function '+name+'(')?'async ':'')+'function '+name+'(');assert(start>=0,name);const end=s.indexOf('\n'+' '.repeat(indent)+'}',start);assert(end>=0,name);return s.slice(start,end+indent+2).trim();}
function storage(seed={}){let m=new Map(Object.entries(seed));return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),all:()=>Object.fromEntries(m)}}
(async()=>{
 // Reconnect drains pending tasks across every month, not only the visible month.
 const allMonthCalls=[];const allMonth={window:{},navigator:{onLine:true},readAll:()=>({'2030-01':[{_dirty:true}],'2030-02':[{_dirty:true}],'2030-03':[{_dirty:false}]}),readDeleted:()=>({deleted:'2030-04'}),refreshMonthFromSheets:async month=>allMonthCalls.push(month)};
 vm.createContext(allMonth);const planSource=src('plan-ui.js');vm.runInContext(planSource.slice(planSource.indexOf('  let offlineRetryFlight'),planSource.indexOf('  window.lexiPlanRefreshMonth')),allMonth);
 await Promise.all([allMonth.window.lexiPlanRetryPendingWrites(),allMonth.window.lexiPlanRetryPendingWrites()]);assert.deepEqual(allMonthCalls,['2030-01','2030-02','2030-04']);out.push({test:'reconnect-all-dirty-months-and-deletes-single-flight',passed:true});
 // An authoritative empty response removes clean cached records.
 let saved=[{id:'previously-synced',text:'Removed in Sheet',_dirty:false}],uploads=[];
 const planCtx={refreshPromises:new Map(),localStorage:storage({key:'fixture'}),KEY_STORAGE:'key',setSyncState:()=>{},ensureSyncCapability:async()=>true,readPlanSnapshot:async()=>({ok:true,items:[]}),itemsForMonth:()=>saved,remoteItemToLocal:x=>x,readDeleted:()=>({}),readConfirmedDeletes:()=>({}),writeMonth:(m,x)=>saved=x,syncUpsert:async(m,id)=>{uploads.push(id);return true},syncDelete:async()=>true};
 vm.createContext(planCtx);vm.runInContext(func('plan-ui.js','refreshMonthFromSheets'),planCtx);await planCtx.refreshMonthFromSheets('2026-10');
 assert.equal(uploads.length,0);assert.equal(saved.length,0);out.push({test:'plan-remote-removal-stays-removed',passed:true,remoteItems:0,localDirty:false,upserted:uploads});
 // Unsaved offline tasks must remain retryable.
 saved=[{id:'offline-new',text:'Unsent task',_dirty:true}];uploads=[];await planCtx.refreshMonthFromSheets('2026-10');assert.deepEqual(uploads,['offline-new']);assert.equal(saved.length,1);out.push({test:'dirty-offline-plan-is-preserved',passed:true});
 // A confirmed Plan deletion must survive a stale pre-delete list response.
 let pendingPlanDeletes={ghost:'2026-11'},confirmedPlanDeletes={},resolveEarlierWrite;
 const earlierWrite=new Promise(resolve=>{resolveEarlierWrite=resolve});
 const planDeleteCalls=[];
 const deleteCtx={
  upsertsInFlight:new Map([['ghost',earlierWrite]]),
  ensureSyncCapability:async()=>true,
  postAction:async(action,args)=>{planDeleteCalls.push({action,args});return {ok:true}},
  readDeleted:()=>({...pendingPlanDeletes}),
  writeDeleted:value=>{pendingPlanDeletes=value},
  readConfirmedDeletes:()=>({...confirmedPlanDeletes}),
  writeConfirmedDeletes:value=>{confirmedPlanDeletes=value},
  syncCapability:true
 };
 vm.createContext(deleteCtx);vm.runInContext(func('plan-ui.js','syncDelete'),deleteCtx);
 const deleting=deleteCtx.syncDelete('ghost');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(planDeleteCalls.length,0,'Delete must await an earlier upsert');
 resolveEarlierWrite();assert.equal(await deleting,true);
 assert.equal(planDeleteCalls[0].action,'planDelete');
 assert.equal(pendingPlanDeletes.ghost,undefined);
 assert.equal(confirmedPlanDeletes.ghost,'2026-11');
 out.push({test:'plan-deletion-after-inflight-upsert-leaves-confirmed-tombstone',passed:true});

 let visibleGhost=[{id:'ghost',text:'Deleted task',_dirty:false}],ghostUpserts=[];
 const staleCtx={
  refreshPromises:new Map(),localStorage:storage({key:'fixture'}),KEY_STORAGE:'key',
  setSyncState:()=>{},ensureSyncCapability:async()=>true,
  readPlanSnapshot:async()=>({ok:true,items:[{Month:'2026-11',id:'ghost',text:'Deleted task',_dirty:false}]}),
  itemsForMonth:()=>visibleGhost,remoteItemToLocal:x=>x,
  readDeleted:()=>({...pendingPlanDeletes}),readConfirmedDeletes:()=>({...confirmedPlanDeletes}),
  writeMonth:(month,items)=>{visibleGhost=items},
  syncUpsert:async(month,id)=>{ghostUpserts.push(id);return true},syncDelete:async()=>true
 };
 vm.createContext(staleCtx);vm.runInContext(func('plan-ui.js','refreshMonthFromSheets'),staleCtx);
 await staleCtx.refreshMonthFromSheets('2026-11');
 assert.equal(visibleGhost.length,0,'Stale list must not reinsert deleted item');
 assert.equal(ghostUpserts.length,0,'Stale item must not be written back');
 out.push({test:'stale-plan-list-does-not-resurrect-confirmed-delete',passed:true});
 assert(!src('index.html').includes('<script src="plan-calendar.'+'js'), 'Calendar must not load Plan to-do presentation');
 out.push({test:'plan-to-dos-not-loaded-in-calendar',passed:true});
 // Current notebook merge: canonical clean data, pending edits and deletion tombstones.
 let draft={},removed=false;const noteCtx={cleanTitle:x=>x,readPending:()=>draft,locallyDeleted:()=>removed,isBlankNote:()=>false,isTrue:x=>x===true,writePending:p=>draft=p};
 vm.createContext(noteCtx);vm.runInContext(func('notebook/app.js','mergePending'),noteCtx);
 const canonical=[{ID:'fixture',Title:'Canonical',Body:'Sheet'}];assert.equal(noteCtx.mergePending(canonical)[0].Title,'Canonical');
 draft={fixture:{id:'fixture',title:'Pending',body:'Local'}};assert.equal(noteCtx.mergePending(canonical)[0].Title,'Pending');removed=true;assert.equal(noteCtx.mergePending(canonical).length,0);out.push({test:'live-notebook-merge-preserves-pending-and-tombstone',passed:true});
 // Display-only thyroid projection: medication sections omitted only from the read-only Thyroid Labs note.
 const thyroidCtx={};
 vm.createContext(thyroidCtx);
 vm.runInContext(func('notebook/linked-note.js','noteDisplayBlocks'),thyroidCtx);
 const labs={type:'schedule',heading:'Thyroid hormone history',columns:['Date','TSH'],rows:[['sample-date','sample-value']]};
 const meds={type:'schedule',heading:'Medication Timeline',columns:['Date','Details'],rows:[['sample-date','sample-medication']]};
 const readOnly={ID:'thyroid-labs',Category:'read-only'};
 const project=blocks=>JSON.parse(JSON.stringify(blocks));
 assert.deepEqual(project(thyroidCtx.noteDisplayBlocks(readOnly,[labs,meds])),[labs]);
 assert.deepEqual(project(thyroidCtx.noteDisplayBlocks({ID:'another-note',Category:'read-only'},[labs,meds])),[labs,meds]);
 assert.deepEqual(project(thyroidCtx.noteDisplayBlocks({ID:'thyroid-labs',Category:'Regular'},[labs,meds])),[labs,meds]);
 assert(src('notebook/linked-note.js').includes('noteDisplayBlocks(note,parsed.blocks)'));
 out.push({test:'thyroid-labs-note-excludes-medication-table-only',passed:true});
 // A retry for one ID must preserve a newly queued second ID.
 let release;const store2=storage({key:'fixture',lexiTravelDeleteRetryV1:JSON.stringify({'eventdelete:A':{action:'eventDelete',id:'A'}})});
 const native=async(url,init)=>{const p=new URLSearchParams(init?.body);if(p.get('id')==='A')return new Promise(r=>release=()=>r(new Response(JSON.stringify({ok:true}))));throw new Error('fixture offline');};
 const ctx={window:{fetch:native,location:{href:'https://fixture.test/'},setTimeout:()=>1,addEventListener:()=>{}},document:{addEventListener:()=>{}},localStorage:store2,API_URL:'https://api.fixture.test/exec',KEY_STORAGE:'key',Response,Headers,URL,URLSearchParams,Element:class{},setTimeout:()=>1,Date};vm.createContext(ctx);vm.runInContext(src('travel-api-transport.js'),ctx);
 const retry=ctx.window.lexiTravelRetryPendingDeletes();await new Promise(r=>setImmediate(r));assert(release);
 await ctx.window.fetch(ctx.API_URL,{method:'POST',body:new URLSearchParams({action:'eventDelete',id:'B'})});let during=JSON.parse(store2.getItem('lexiTravelDeleteRetryV1'));assert(during['eventdelete:B']);release();await retry;let after=JSON.parse(store2.getItem('lexiTravelDeleteRetryV1'));assert(after['eventdelete:B']);assert(!after['eventdelete:A']);out.push({test:'delete-retry-preserves-concurrent-new-id',passed:true,queuedBeforeCompletion:Object.keys(during),queuedAfterCompletion:Object.keys(after)});
 let releasePlan,planCalls=0;const readCtx={planReadFlight:null,postAction:()=>{planCalls++;return new Promise(r=>releasePlan=r)}};
 vm.createContext(readCtx);vm.runInContext(func('plan-ui.js','readPlanSnapshot'),readCtx);const first=readCtx.readPlanSnapshot(),second=readCtx.readPlanSnapshot();assert.equal(planCalls,1);releasePlan({items:[]});await Promise.all([first,second]);out.push({test:'selected-month-and-carry-share-plan-read',passed:true});
 // Date validation accepts real leap dates and rejects impossible dates.
 const p={};vm.createContext(p);vm.runInContext(src('apps-script-plan-sync.gs'),p);assert.equal(p.planNormalizeDueDate_('2026-02-31'),'');assert.equal(p.planNormalizeDueDate_('2028-02-29'),'2028-02-29');assert.equal(p.planNormalizeDueDate_('2026-02-29'),'');out.push({test:'backend-rejects-impossible-date-string',passed:true,accepted:p.planNormalizeDueDate_('2026-02-31')});
 // Calendar event saves must use real Sheets dates, not invisible text dates.
 const eventCells = { value: null, appended: 0 };
 const eventSheet = {
  getLastRow:()=>eventCells.value?2:1,
  getLastColumn:()=>8,
  getMaxRows:()=>1000,
  getRange:()=>({
   getDisplayValues:()=>[[eventCells.value?.[0]||'']],
   setValues:rows=>{if(!eventCells.value)eventCells.appended++;eventCells.value=rows[0];},
   setNumberFormat:()=>{},
   setNumberFormats:()=>{},
   getNumberFormats:()=>[['@','','','@','@','@']],
   sort:()=>{}
  })
 };
 const eventCtx={LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:()=>eventSheet}),flush:()=>{}}};
 vm.createContext(eventCtx);
 vm.runInContext(src('apps-script-write-router-v2.gs'),eventCtx);
 vm.runInContext(src('apps-script-calendar-sync.gs'),eventCtx);
 const fixture={id:'event-date-regression',date:'2026-11-17',title:'Pest control',category:'Appointment'};
 assert.equal(eventCtx.eventUpsert_(fixture).ok,true);
 assert.equal(eventCells.value[1],Date.UTC(2026,10,17)/86400000+25569);
 assert.equal(eventCells.appended,1);
 assert.equal(eventCtx.eventUpsert_({...fixture,title:'Updated'}).ok,true);
 assert.equal(eventCells.value[1],Date.UTC(2026,10,17)/86400000+25569);
 assert.equal(eventCells.appended,1);
 assert.equal(eventCtx.eventUpsert_({...fixture,date:'2026-02-30'}).ok,false);
 out.push({test:'event-upsert-persists-native-date-and-rejects-invalid-date',passed:true});
 // An ambiguous Notes write must be checked by a credential-free URL without another create.
 {
  const api=src('app.js').match(/const API_URL = '([^']+)'/)[1];
  const key='fixture +&?=', seen=[], id='fixture-note';
  const window={fetch:async(input,init)=>{
   const body=new URLSearchParams(init.body), action=body.get('action');
   seen.push([String(input)===api,init.method,body.get('key')===key,action]);
   if(action==='notesupsert')throw Error('Lost write response');
   const note={ID:id,Title:'Example',Body:'Body'};
   return Response.json(action==='notesget'?{ok:true,note}:{ok:true,notes:[note],deletedIds:[id]});
  }};
  const context=vm.createContext({window,URL,URLSearchParams,Response,localStorage:storage({}),location:{href:api},setTimeout});
  for(const file of ['notebook/write-transport.js','notebook/sync-guard.js'])vm.runInContext(src(file),context);
  const post=async(action,fields={})=>(await window.lexiNotebookFetch(api,{method:'POST',body:new URLSearchParams({key,action,...fields})})).json();
  assert.equal((await post('notesupsert',{id,title:'Example',body:'Body'})).ok,true);
  assert.equal((await post('noteslist')).notes.length,0);
  assert.equal((await post('notesget',{id})).ok,false);
  assert.deepStrictEqual(seen,['notesupsert','notesget','noteslist'].map(a=>[true,'POST',true,a]));
  out.push({test:'notes-post-verification-and-deletion-filter',passed:true});
 }
 // A lost delete response must not succeed on absence without a persisted fingerprint.
 {
  const api=src('app.js').match(/const API_URL = '([^']+)'/)[1],id='travel-note-fixture-123';
  for(const confirmed of [false,true]){
   let deletes=0,reads=0;
   const window={fetch:async(input,init)=>{
    assert.equal(String(input),api);assert.equal(init.method,'POST');
    const p=new URLSearchParams(init.body);assert.equal(p.get('id'),id);
    if(p.get('action')==='notesdelete'){deletes++;throw Error('Lost delete response');}
    assert.equal(p.get('action'),'notesget');reads++;
    return Response.json({ok:false,error:'Note not found',permanentlyDeleted:confirmed});
   }};
   const context=vm.createContext({window,URL,URLSearchParams,Response,setTimeout:fn=>{fn();}});
   vm.runInContext(src('notebook/write-transport.js'),context);
   const request=window.lexiNotebookWriteFetch(api,{method:'POST',body:new URLSearchParams({action:'notesdelete',key:'fixture',id})});
   if(confirmed){assert.equal((await (await request).json()).permanentlyDeleted,true);assert.equal(deletes,1);}
   else{await assert.rejects(request,/Lost delete response/);assert.equal(deletes,2);}
   assert(reads>0);
  }
  out.push({test:'notes-delete-verification-requires-persisted-fingerprint',passed:true});
 }
 console.log(JSON.stringify({passed:out.length,cases:out},null,2));
})().catch(e=>{console.error(e);process.exit(1)});
