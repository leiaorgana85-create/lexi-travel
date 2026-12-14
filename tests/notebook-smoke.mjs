const {Window}=await import(process.env.HAPPY_DOM_MODULE||'happy-dom');
import fs from 'node:fs';import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url).pathname;
const win=new Window({url:'https://fixture.test/lexi-travel/index.html',settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
const errors=[],writes=[];win.addEventListener('error',e=>errors.push(e.message));win.confirm=()=>true;
win.localStorage.setItem('lexiTravelApiKey','fixture');win.sessionStorage.setItem('lexiNotesPinSessionV1','fixture-only');
const now=new Date().toISOString();let notes=[{ID:'fixture-note',Title:'Daily',Body:'[ ] Task\nOrdinary line\nhttps://example.com\n[ ] Second task',Pinned:false,Locked:false,Archived:false,'Updated At':now,'Created At':now}];
win.fetch=async(input,init={})=>{const url=new URL(String(input));if(init.method!=='POST'||url.search||url.hash)errors.push('Expected a clean POST endpoint');const p=new URLSearchParams(init.body);const rawAction=p.get('action');const action=String(rawAction||'').replace(/^notes/,'');let d={ok:true};if(rawAction!=='data'){assert(!p.has('pin'));assert(!['lock','setpin','ping'].includes(action));assert.match(rawAction,/^notes/);assert.equal(p.get('key'),'fixture')}
if(p.get('includeNotes')==='1'){d.notes=[{ID:'thyroid-labs',Category:'read-only',Title:'Thyroid Labs',Body:JSON.stringify({blocks:[{type:'schedule',heading:'Lab history',columns:['A','B','C','D','E'],rows:[['1','2','3','4','5']]},{type:'schedule',heading:'Medication Timeline',columns:['Date','Detail'],rows:[['1','Fixture']]}]})}];}
else if(action==='list'){d.notes=notes.filter(n=>!n.Archived);d.deletedIds=notes.filter(n=>n.Archived).map(n=>n.ID);d.pinConfigured=false;}
else if(action==='get'){d.note=notes.find(n=>n.ID===p.get('id'));}
else if(init.method==='POST'){writes.push({action,id:p.get('id')});const id=p.get('id');let note=notes.find(n=>n.ID===id);if(action==='upsert'){if(!note){note={ID:id};notes.push(note)}Object.assign(note,{Title:p.get('title'),Body:p.get('body'),Pinned:p.get('pinned')==='true',Locked:false,Archived:false,'Updated At':now,'Created At':now});d.id=id;d.updatedAt=now;}else if(action==='pin')note.Pinned=p.get('pinned')==='true';else if(action==='delete')note.Archived=true;}
return new win.Response(JSON.stringify(d),{status:200,headers:{'Content-Type':'application/json'}})};
const html=fs.readFileSync(root+'index.html','utf8');const scripts=[...html.matchAll(/<script src="([^"?]+)[^"]*"><\/script>/g)].map(m=>m[1]);
win.document.write(html.replace(/<script[^>]*>[\s\S]*?<\/script>/g,''));
for(const file of scripts.filter(f=>f.startsWith('notebook/')||f==='notebook-host.js'))win.eval(fs.readFileSync(root+file,'utf8'));
win.document.getElementById('calendarView').classList.remove('active');win.document.getElementById('notesView').classList.add('active');
win.document.dispatchEvent(new win.Event('DOMContentLoaded'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));const click=s=>{const e=win.document.querySelector(s);assert(e,s);e.click()};
await wait(300);assert.equal(win.sessionStorage.getItem('lexiNotesPinSessionV1'),null);assert(!win.document.querySelector('#lockedGate,#pinDialog,.lock-card-btn,.delete-card-btn'));assert.equal(errors.length,0,errors.join('\n'));assert.equal(win.localStorage.getItem('lexiNotesApiKey'),null);assert(win.document.querySelector('#connectView').hidden);assert(win.document.querySelector('#notesList').textContent.includes('Daily'));assert(win.document.querySelector('#notesList').textContent.includes('Thyroid Labs'));

assert.equal(win.document.querySelectorAll('#notesView .note-list-heading').length,0);
assert.equal(win.document.querySelector('#searchInput').getAttribute('placeholder'),null);
assert.equal(win.document.querySelector('#syncStatus').closest('.topbar'),win.document.querySelector('.app-shell>.topbar'));
assert.equal(win.document.querySelector('#refreshBtn').closest('.topbar'),win.document.querySelector('.app-shell>.topbar'));
assert.equal(win.document.querySelector('#notesView .brand-title'),null);
const touch=(node,type,x,y)=>{const t={identifier:1,clientX:x,clientY:y};const e=new win.Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:type==='touchend'||type==='touchcancel'?[]:[t]},changedTouches:{value:[t]}});node.dispatchEvent(e);return e;};
const swipe=async(node,x=24,y=80,dx=92,dy=5)=>{touch(node,'touchstart',x,y);touch(node,'touchmove',x+dx/2,y+dy/2);touch(node,'touchend',x+dx,y+dy);await wait(40);};
const openDaily=async()=>{click('#notesList .note-main');await wait(40);assert.equal(win.document.querySelector('#noteView').hidden,false);};
const beforeSwipeWrites=writes.length;
for(const [selector,x] of [['.check-toggle',18],['.read-line.check span',40],['.read-line:nth-child(2)',120],['.read-line a',100],['#readTitle',65]]){
 await openDaily();const target=win.document.querySelector(selector);assert(target,selector);await swipe(target,x);assert(win.document.querySelector('#noteView').hidden,selector);assert(!win.document.querySelector('#listView').hidden,selector);
}
await openDaily();const jitter=win.document.querySelector('.read-line:nth-child(2)');touch(jitter,'touchstart',100,100);touch(jitter,'touchmove',103,113);touch(jitter,'touchmove',124,114);touch(jitter,'touchmove',150,115);touch(jitter,'touchend',152,115);await wait(40);assert(win.document.querySelector('#noteView').hidden,'initial finger jitter must not veto a clear back swipe');
assert.equal(writes.length,beforeSwipeWrites,'swipes never change notes');
await openDaily();
const cb=win.document.querySelector('.check-toggle');
await swipe(cb,18,80,5,95);assert(!win.document.querySelector('#noteView').hidden,'vertical scroll must remain in note');assert.equal(writes.length,beforeSwipeWrites);
touch(cb,'touchstart',18,80);touch(cb,'touchend',18,80);await wait(500);assert(notes[0].Body.includes('[x] Task'),'tap still checks');
click('.check-toggle');await wait(500);assert(notes[0].Body.includes('[ ] Task'),'ordinary click still checks');
click('#backBtn');

const card=[...win.document.querySelectorAll('.note-card')].find(e=>e.textContent.includes('Thyroid Labs'));assert(card);assert.equal(card.querySelector('.note-card-controls'),null);card.querySelector('button').click();await wait(100);assert.equal(win.document.querySelector('#linkedNoteView').hidden,false);assert.equal(win.document.querySelector('#linkedNoteBody table tr').children.length,5);assert.equal(win.document.querySelectorAll('#linkedNoteBody table').length,1);assert.equal(win.document.querySelector('#noteView').hidden,true);const beforeLinkedWrites=writes.length;await swipe(win.document.querySelector('#linkedNoteBody td'),80);assert(win.document.querySelector('#linkedNoteView').hidden);assert.equal(writes.length,beforeLinkedWrites);
click('.note-main');await wait(100);click('.check-toggle');await wait(500);assert(notes[0].Body.includes('[x] Task'));click('#editBtn');const body=win.document.querySelector('#bodyInput');body.value='[x] Task\nNew text';body.dispatchEvent(new win.Event('input',{bubbles:true}));click('#saveBtn');await wait(500);assert(notes[0].Body.includes('New text'));click('#backBtn');click('.pin-card-btn');await wait(200);assert(notes[0].Pinned);assert.equal(win.document.querySelectorAll('#notesList .note-list-heading').length,0);assert(!writes.some(w=>w.id==='linked-thyroid-labs'));click('#newNoteBtn');await wait(100);const title=win.document.querySelector('#titleInput');title.value='New fixture';title.dispatchEvent(new win.Event('input',{bubbles:true}));click('#saveBtn');await wait(500);assert(notes.some(n=>/^travel-note-/.test(n.ID)&&n.Title==='New fixture'));assert.equal(errors.length,0,errors.join('\n'));
// Recovery uses the native queue, preserves exact text and cannot duplicate
// after a second run. Simulate a partially stored draft using the old cache.
const originalTitle='Recovered fixture',originalBody='  Exact body\n- item\n';
win.localStorage.setItem('lexiTravelNotesCacheV1',JSON.stringify([{ID:'old-fixture',Title:originalTitle,Body:'old'}]));
win.localStorage.setItem('lexiTravelNoteDraftsV1',JSON.stringify({'old-fixture':{Body:originalBody,savedAt:2,_syncedAt:1}}));
const beforeRecovery=notes.length;
await win.lexiNotesRetryPendingWrites();assert.equal(notes.length,beforeRecovery+1);
const recovered=notes.find(n=>n.Title===originalTitle);assert(recovered&&/^travel-note-/.test(recovered.ID));assert.equal(recovered.Body,originalBody);
await win.lexiNotesRetryPendingWrites();assert.equal(notes.length,beforeRecovery+1);assert.equal(writes.filter(w=>w.action==='upsert'&&w.id===recovered.ID).length,1);
assert.deepEqual(JSON.parse(win.localStorage.getItem('lexiTravelNoteDraftsV1')||'{}'),{});
// A protected legacy draft must not be exposed as a new unlocked note.
win.localStorage.setItem('lexiTravelProtectedNotesV1',JSON.stringify(['protected-fixture']));
win.localStorage.setItem('lexiTravelNoteDraftsV1',JSON.stringify({'protected-fixture':{Title:'Protected fixture',Body:'Private fixture',savedAt:2,_syncedAt:1}}));
await win.lexiNotesRetryPendingWrites();assert.equal(notes.length,beforeRecovery+1);assert(JSON.parse(win.localStorage.getItem('lexiTravelNoteDraftsV1'))['protected-fixture']);
win.localStorage.removeItem('lexiTravelProtectedNotesV1');
// A restart between recording the recovery ID and clearing the legacy source
// must reuse the already durable native entry.
const restartId='travel-note-fixture-restart';
win.localStorage.setItem('lexiTravelNoteDraftsV1',JSON.stringify({'restart-fixture':{Title:'Restart fixture',Body:'Exact restart body',savedAt:2,_syncedAt:1,_nativeRecoveryId:restartId}}));
win.localStorage.setItem('lexiNotesPendingUpsertsV1',JSON.stringify({[restartId]:{id:restartId,title:'Restart fixture',body:'Exact restart body',pinned:false,locked:false,_pendingToken:'fixture-token'}}));
await win.lexiNotesRetryPendingWrites();await win.lexiNotesRetryPendingWrites();assert.equal(notes.filter(n=>n.ID===restartId).length,1);assert.equal(writes.filter(w=>w.action==='upsert'&&w.id===restartId).length,1);
assert.deepEqual(JSON.parse(win.localStorage.getItem('lexiTravelNoteDraftsV1')||'{}'),{});
click('#backBtn');const shell=win.document.querySelector('.note-row-shell');const titleToDelete=shell.querySelector('.note-title').textContent;const rowId=shell.dataset.rowId;const rowTitle=shell.querySelector('.note-main');await swipe(rowTitle,120,80,-80,0);assert(shell.classList.contains('revealed'));let prompt='';win.confirm=s=>{prompt=s;return false};shell.querySelector('.note-row-delete').click();assert.equal(prompt,'Delete '+titleToDelete+'?');assert(!notes.find(n=>n.ID===rowId).Archived);win.confirm=()=>true;shell.querySelector('.note-row-delete').click();await wait(300);assert.equal(notes.filter(n=>n.ID===rowId&&n.Archived).length,1);assert.equal(writes.filter(w=>w.action==='delete'&&w.id===rowId).length,1);assert(!win.document.querySelector('.note-row-shell[data-row-id="'+rowId+'"]'));assert.equal(Object.keys(JSON.parse(win.localStorage.getItem('lexiNotesPendingDeletesV1')||'{}')).length,0);
await win.happyDOM.close();console.log('PASS native single-key Notes UI, checklist, edit, pin, protected linked projection');
