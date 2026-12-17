const fs=require('fs'),vm=require('vm'),assert=require('assert');
const root=require('path').resolve(__dirname,'..');
const API='https://script.google.com/macros/s/AKfycbxeJRgEegJlc7kmtstRJtF0X-b4-0QBk-9dqBpCooDOs4NfPomi4_Kptb0CDSIAqqDw/exec';
const source=fs.readFileSync(root+'/offline.js','utf8');
const memory=new Map([['lexiTravelApiKey','synthetic']]);let requests=[],failure=false,rejected=false,serverFailure=false,resolveWrite=null,holdWrite=null,holdRead=null,releaseRead=null;
const warnings=[];
function env(){const listeners={};const c={console:{warn:msg=>warnings.push(msg)},URL,URLSearchParams,Response,AbortController,setTimeout,clearTimeout,Math,JSON,Date,Promise,Set,Map,location:{href:'https://example.test/lexi-travel/'},navigator:{onLine:true},localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},document:{hidden:false,addEventListener(){},querySelector(){return null}},setInterval(){},addEventListener(k,f){listeners[k]=f},fetch:async(input,init={})=>{requests.push({input,init});if(failure)throw Error('Synthetic offline');const p=init.method==='POST'?new URLSearchParams(init.body):new URL(input).searchParams;const action=(p.get('action')||'data').toLowerCase();if(action.endsWith('setbought')||action.endsWith('setvisited')){if(holdWrite)await holdWrite;if(serverFailure)return Response.json({ok:false,error:'temporary'},{status:503});return Response.json(rejected?{ok:false,error:"fixture rejection"}:{ok:true})}if(action==='data')return Response.json({ok:true,locations:[{ID:'location'}],events:[],notes:p.get('includeNotes')==='0'?[]:[{ID:'note',Category:'read-only',Body:'Offline reference'}]});if(action==='shoppinglist'&&holdRead)await holdRead;return Response.json({ok:true,items:action==='shoppinglist'?[{product:'Synthetic product',bought:false}]:[{place:'Synthetic place',visited:false}]})}};c.window=c;vm.createContext(c);vm.runInContext(source,c);return {c,listeners}}
function post(c,action,fields={}){return c.fetch(API,{method:'POST',body:new URLSearchParams({key:'synthetic',action,...fields})}).then(r=>r.json())}
(async()=>{
 let {c}=env();
 await c.fetch(API+'?key=synthetic&action=data&includeNotes=1').then(r=>r.json());await c.fetch(API+'?key=synthetic&action=data&includeNotes=0').then(r=>r.json());
 c.navigator.onLine=false;const before=requests.length;
 const data=await c.fetch(API+'?key=synthetic&action=data&_=123').then(r=>r.json());assert.equal(data.notes[0].Body,'Offline reference');assert.equal(requests.length,before);
 assert.equal((await post(c,'shoppingSetBought',{product:'Synthetic product',bought:'true'})).queued,true);
 assert.equal((await post(c,'visitSetVisited',{place:'Synthetic place',visited:'true'})).queued,true);
 memory.set('lexiTravelShoppingCacheV1','old');memory.set('lexiTravelVisitCacheV1','old');memory.set('lexiTravelNoteDraftsV1',JSON.stringify({n:{savedAt:2,_syncedAt:1}}));memory.set('lexiNotesPendingUpsertsV1','active');
 ({c}=env());assert.equal(memory.get('lexiTravelShoppingCacheV1'),'old');assert.equal(memory.get('lexiTravelVisitCacheV1'),'old');
 const countBefore=requests.length;await assert.rejects(post(c,'shoppingList'),/Retired/);await assert.rejects(post(c,'visitList'),/Retired/);assert.equal(requests.length,countBefore);
 failure=true;await c.lexiTravelRetryOfflineChecks();assert.equal(Object.keys(JSON.parse(memory.get('lexiTravelOfflineChecksV1'))).length,2);
 failure=false;serverFailure=true;await c.lexiTravelRetryOfflineChecks();assert.equal(Object.keys(JSON.parse(memory.get('lexiTravelOfflineChecksV1'))).length,2);serverFailure=false;
 // Actual shared sync status must recover after terminal rejection.
 memory.delete('lexiNotesPendingUpsertsV1');memory.delete('lexiTravelNoteDraftsV1');
 const label={textContent:'',title:''};c.document.getElementById=id=>id==='travelSyncStatus'?label:null;
 vm.runInContext(fs.readFileSync(root+'/travel-sync-status.js','utf8'),c);assert.equal(label.textContent,'Sync pending');
 rejected=true;await c.lexiTravelRetryOfflineChecks();assert.equal(label.textContent,'Synced');assert.equal(warnings.length,2);
 await c.lexiTravelRetryOfflineChecks();assert.equal(warnings.length,2,'terminal rejection logged only once');
 memory.set('lexiTravelNoteDraftsV1',JSON.stringify({n:{savedAt:2,_syncedAt:1}}));memory.set('lexiNotesPendingUpsertsV1','active');
 rejected=false;assert.equal(memory.get('lexiTravelOfflineChecksV1'),undefined);assert.equal(memory.get('lexiTravelShoppingCacheV1'),undefined);assert.equal(memory.get('lexiTravelVisitCacheV1'),undefined);assert(memory.has('lexiTravelNoteDraftsV1'));assert.equal(memory.get('lexiNotesPendingUpsertsV1'),'active');
 c.navigator.onLine=false;
 await post(c,'shoppingSetBought',{product:'Synthetic product',bought:'false'});c.navigator.onLine=true;holdWrite=new Promise(r=>resolveWrite=r);const retry=c.lexiTravelRetryOfflineChecks();await new Promise(resolve=>setImmediate(resolve));c.navigator.onLine=false;await post(c,'shoppingSetBought',{product:'Synthetic product',bought:'true'});holdWrite=null;resolveWrite();await retry;assert.equal(Object.values(JSON.parse(memory.get('lexiTravelOfflineChecksV1')))[0].fields.bought,'true');
 c.navigator.onLine=true;await c.lexiTravelRetryOfflineChecks();assert(!memory.has('lexiTravelOfflineChecksV1'));
 // Reconnect fans out to every owning queue without another tap or tab visit.
 const retried=[];for(const name of ['lexiTravelRetryPendingDeletes','lexiCalendarRetryPendingWrites','lexiNotesRetryPendingWrites','lexiPlanRetryPendingWrites'])c[name]=()=>retried.push(name);
 const online=env();online.c.navigator.onLine=true;for(const name of ['lexiTravelRetryPendingDeletes','lexiCalendarRetryPendingWrites','lexiNotesRetryPendingWrites','lexiPlanRetryPendingWrites'])online.c[name]=()=>retried.push(name);
 online.listeners.online();assert.equal(new Set(retried).size,4);await online.c.lexiTravelRetryOfflineChecks();
 // Other apps and third-party links do not receive API snapshots.
 c.navigator.onLine=true;const count=requests.length;await c.fetch('https://example.test/lexi-notes/');assert.equal(requests.length,count+1);
 console.log('PASS: offline data, legacy recovery without retired reads, failed retry retention, active and unresolved Notes preservation, reconnect and newer-edit race, app isolation');
 const sw=fs.readFileSync(root+'/sw.js','utf8');const shell=JSON.parse(sw.match(/const SHELL=(.*);/)[1]);for(const asset of shell){if(asset==='./')continue;assert(fs.existsSync(root+'/'+asset.replace(/^\.\//,'').split('?')[0]),asset)}const html=fs.readFileSync(root+'/index.html','utf8');for(const file of ['offline.js','notebook/app.js','notebook/native.css','travel-sync-status.js']){const asset=shell.find(x=>x.startsWith(file+'?v='));assert(asset&&html.includes(asset),file+' shell/HTML version parity');}assert(!shell.some(x=>/^notes-|^shopping-list\.js/.test(x)));assert(!shell.some(x=>x.includes('notes-app/')));console.log('PASS: all service-worker shell assets exist; legacy Notes excluded');
})().catch(e=>{console.error(e);process.exitCode=1});
