import fs from 'node:fs';import assert from 'node:assert/strict';
const {Window}=await import(process.env.HAPPY_DOM_MODULE||'happy-dom');
const root=new URL('../',import.meta.url).pathname,html=fs.readFileSync(root+'index.html','utf8'),source=fs.readFileSync(root+'visit-list.js','utf8');
const cache='lexiTravelVisitRecordsV2',turn=()=>new Promise(r=>setTimeout(r,35)),wins=[];let online=true,fail=false,hold=null,release=null,requests=[],server=new Map();
const today=(n=0)=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function fixture(saved=null){const w=new Window({url:'https://fixture.test/lexi-travel/',settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});wins.push(w);w.confirm=()=>true;w.document.write(html.replace(/<script[^>]*>[\s\S]*?<\/script>/g,''));w.document.getElementById('calendarView').classList.remove('active');w.document.getElementById('visitView').classList.add('active');w.localStorage.setItem('lexiTravelApiKey','fixture');if(saved)w.localStorage.setItem(cache,saved);Object.defineProperty(w.navigator,'onLine',{configurable:true,get:()=>online});
w.fetch=async(_,init)=>{const p=Object.fromEntries(new URLSearchParams(init.body));requests.push(p);if(!online||fail)throw Error('The data you entered violates validation in cell H173');let data={ok:true};if(p.action==='visitRecordList'){const items=[...server.values()].map(x=>({...x}));if(hold==='read')await new Promise(r=>release=r);data={ok:true,version:2,items}}else if(p.action==='visitRecordDelete'){server.delete(p.id)}else if(p.action==='visitRecordUpsert'){if(hold==='write')await new Promise(r=>release=r);server.set(p.id,{...p,visited:p.visited==='true'});}return new w.Response(JSON.stringify(data),{status:200})};
w.eval("const KEY_STORAGE='lexiTravelApiKey',API_URL='https://fixture.test/api';\n"+source);return w}
const $=(w,s)=>w.document.querySelector(s),click=(w,s)=>{$(w,s).click()},saved=w=>JSON.parse(w.localStorage.getItem(cache)),pending=w=>Object.keys(saved(w).pending).length;
const edit=(w,id)=>click(w,'[data-id="'+id+'"] .visit-action'),submit=w=>$(w,'#visitForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
try{
 let w=fixture();await turn();assert.equal(saved(w).items.length,0);assert($(w,'#visitAddBtn'));assert.equal(requests.length,1);
 click(w,'.tab[data-view="visitView"]');await turn();assert.equal(requests.length,1,'fresh reopen coalesces');
 online=false;w.dispatchEvent(new w.Event('offline'));click(w,'#visitAddBtn');submit(w);assert.match($(w,'#visitEditorError').textContent,/required/i);
 $(w,'[name=place]').value='A today';click(w,'#visitDateToday');submit(w);assert.equal(pending(w),1);const id=saved(w).items[0].id;assert.equal($(w,'[data-group=Today]').textContent.includes('A today'),true);
 click(w,'#visitAddBtn');$(w,'[name=place]').value='B tomorrow';click(w,'#visitDateTomorrow');submit(w);
 click(w,'#visitAddBtn');$(w,'[name=place]').value='C later';$(w,'[name=plannedDate]').value=today(3);submit(w);
 click(w,'#visitAddBtn');$(w,'[name=place]').value='D past';$(w,'[name=plannedDate]').value=today(-1);submit(w);
 assert.deepEqual([...w.document.querySelectorAll('.visit-group')].map(x=>x.dataset.group),['Today','Upcoming','Unscheduled']);
 assert.deepEqual([...w.document.querySelectorAll('[data-group=Upcoming] .shopping-item-name')].map(x=>x.textContent),['B tomorrow','C later']);
 edit(w,id);$(w,'[name=place]').value='A renamed';$(w,'[name=purpose]').value='Fixture notes';submit(w);assert.equal(saved(w).items.find(x=>x.id===id).place,'A renamed');assert.equal(pending(w),4);
 const snapshot=w.localStorage.getItem(cache);let reopened=fixture(snapshot);assert($(reopened,'[data-group=Today]').textContent.includes('A renamed'),'offline cold relaunch');assert.equal(pending(reopened),4);
 const cb=$(reopened,'[data-id="'+id+'"] input[type=checkbox]');cb.checked=true;cb.dispatchEvent(new reopened.Event('change'));assert.equal($(reopened,'[data-group=Visited]').open,false);assert.equal(saved(reopened).items.find(x=>x.id===id).visited,true);
 edit(reopened,id);click(reopened,'#visitEditorDelete');assert(!saved(reopened).items.some(x=>x.id===id));assert.equal(pending(reopened),4);assert.equal(requests.length,1,'offline writes never touch network');
 online=true;fail=true;reopened.dispatchEvent(new reopened.Event('online'));await turn();assert.equal(pending(reopened),4,'failed retry retained');assert.equal($(reopened,'#visitStatus').textContent,'Sync pending');assert(!reopened.document.body.textContent.includes('H173'));
 fail=false;reopened.dispatchEvent(new reopened.Event('online'));await turn();await turn();assert.equal(pending(reopened),0);assert.equal(server.size,3);assert(!server.has(id));
 let row=saved(reopened).items.find(i=>i.place==='B tomorrow');const rid=row.id;hold='read';release=null;click(reopened,'#visitRefreshBtn');await turn();assert(release);const releaseRead=release;hold=null;edit(reopened,rid);$(reopened,'[name=place]').value='B changed';submit(reopened);await turn();releaseRead();await turn();assert.equal(saved(reopened).items.find(i=>i.id===rid).place,'B changed','stale read cannot erase acknowledged edit');assert.equal(server.get(rid).place,'B changed');
 const select=$(reopened,'[data-id="'+rid+'"] select');select.value='today';select.dispatchEvent(new reopened.Event('change'));await turn();assert($(reopened,'[data-group=Today]').textContent.includes('B changed'));assert.equal(server.get(rid).plannedDate,today());assert(![...reopened.document.querySelectorAll('.visit-group')].some(s=>s.dataset.group==='Overdue'));
 console.log('PASS Visit v2 add/edit/delete, required place only, local dates, sorted groups, collapsed Visited, offline restart, durable reconnect, stale reads and date edits');
}finally{for(const w of wins)await w.happyDOM.close()}
