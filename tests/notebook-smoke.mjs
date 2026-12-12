const {Window}=await import(process.env.HAPPY_DOM_MODULE||'happy-dom');
import fs from 'node:fs';import assert from 'node:assert/strict';
const root=new URL('../notebook/',import.meta.url).pathname;
const win=new Window({url:'https://fixture.test/lexi-travel/notebook/index.html',settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
const errors=[],writes=[];win.addEventListener('error',e=>errors.push(e.message));win.confirm=()=>true;
win.localStorage.setItem('lexiNotesApiKey','fixture');win.localStorage.setItem('lexiTravelApiKey','fixture');
const now=new Date().toISOString();let notes=[{ID:'fixture-note',Title:'Daily',Body:'[ ] Task',Pinned:false,Locked:false,Archived:false,'Updated At':now,'Created At':now}];
win.fetch=async(input,init={})=>{const url=new URL(String(input));const p=init.method==='POST'?new URLSearchParams(init.body):url.searchParams;const action=p.get('action');let d={ok:true};
if(p.get('includeNotes')==='1'){d.notes=[{ID:'thyroid-labs',Category:'read-only',Title:'Thyroid Labs',Body:JSON.stringify({blocks:[{type:'schedule',heading:'Lab history',columns:['A','B','C','D','E'],rows:[['1','2','3','4','5']]},{type:'schedule',heading:'Medication Timeline',columns:['Date','Detail'],rows:[['1','Fixture']]}]})}];}
else if(action==='list'){d.notes=notes.filter(n=>!n.Archived);d.archivedIds=notes.filter(n=>n.Archived).map(n=>n.ID);d.pinConfigured=false;}
else if(action==='get'){d.note=notes.find(n=>n.ID===p.get('id'));}
else if(init.method==='POST'){writes.push({action,id:p.get('id')});const id=p.get('id');let note=notes.find(n=>n.ID===id);if(action==='upsert'){if(!note){note={ID:id};notes.push(note)}Object.assign(note,{Title:p.get('title'),Body:p.get('body'),Pinned:p.get('pinned')==='true',Locked:false,Archived:false,'Updated At':now,'Created At':now});d.id=id;d.updatedAt=now;}else if(action==='pin')note.Pinned=p.get('pinned')==='true';else if(action==='delete')note.Archived=true;}
return new win.Response(JSON.stringify(d),{status:200,headers:{'Content-Type':'application/json'}})};
const html=fs.readFileSync(root+'index.html','utf8');const scripts=[...html.matchAll(/<script src="([^"?]+)[^"]*"><\/script>/g)].map(m=>m[1]);
win.document.write(html.replace(/<script[^>]*>[\s\S]*?<\/script>/g,''));
for(const file of scripts)win.eval(fs.readFileSync(root+file,'utf8'));
win.document.dispatchEvent(new win.Event('DOMContentLoaded'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));const click=s=>{const e=win.document.querySelector(s);assert(e,s);e.click()};
await wait(300);assert.equal(errors.length,0,errors.join('\n'));assert(win.document.querySelector('#notesList').textContent.includes('Daily'));assert(win.document.querySelector('#notesList').textContent.includes('Thyroid Labs'));
const card=[...win.document.querySelectorAll('.note-card')].find(e=>e.textContent.includes('Thyroid Labs'));assert(card);assert.equal(card.querySelector('.note-card-controls'),null);card.querySelector('button').click();await wait(100);assert.equal(win.document.querySelector('#linkedNoteView').hidden,false);assert.equal(win.document.querySelector('#linkedNoteBody table tr').children.length,5);assert.equal(win.document.querySelectorAll('#linkedNoteBody table').length,1);assert.equal(win.document.querySelector('#noteView').hidden,true);assert.equal(writes.length,0);
click('#linkedBackBtn');click('.note-main');await wait(100);click('.check-toggle');await wait(500);assert(notes[0].Body.includes('[x] Task'));click('#editBtn');const body=win.document.querySelector('#bodyInput');body.value='[x] Task\nNew text';body.dispatchEvent(new win.Event('input',{bubbles:true}));click('#saveBtn');await wait(500);assert(notes[0].Body.includes('New text'));click('#backBtn');click('.pin-card-btn');await wait(200);assert(notes[0].Pinned);assert(!writes.some(w=>w.id==='linked-thyroid-labs'));assert.equal(errors.length,0,errors.join('\n'));await win.happyDOM.close();console.log('PASS integrated Notes UI, checklist, edit, pin, protected linked projection');
