const {Window}=await import(process.env.HAPPY_DOM_MODULE || 'happy-dom');
import fs from 'node:fs';import assert from 'node:assert/strict';
const root=process.env.TRAVEL_SOURCE_ROOT || new URL('../',import.meta.url).pathname;
const htmlRoot=process.env.TRAVEL_HTML_ROOT || root;
const win=new Window({url:'https://fixture.test/lexi-travel/',settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
const errors=[],calls=[];win.addEventListener('error',e=>errors.push(e.message));win.confirm=()=>true;
// Match browser DOMTokenList.toggle(force): an unchanged forced state is a no-op.
const tokens=Object.getPrototypeOf(win.document.documentElement.classList);const toggle=tokens.toggle;tokens.toggle=function(token,force){if(force!==undefined&&this.contains(token)===Boolean(force))return Boolean(force);return toggle.call(this,token,force)};

const now=new Date(),m=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
const next=new Date(now.getFullYear(),now.getMonth()+1,1),nm=`${next.getFullYear()}-${String(next.getMonth()+1).padStart(2,'0')}`;
const previous=new Date(now.getFullYear(),now.getMonth()-1,1),pm=`${previous.getFullYear()}-${String(previous.getMonth()+1).padStart(2,'0')}`;
let events=[{ID:'event-old',Date:`${m}-24`,Title:'Ordinary fixture',Time:'9:00 AM',Category:'Appointment'},{ID:'evt_flight_fixture',Date:`${m}-24`,Title:'AAA→BBB',Time:'10:00 AM → 12:00 PM',Category:'Flight'},{ID:'legacy_todo_fixture',Date:`${m}-24`,Title:'Legacy Calendar To Do',Time:'',Category:'To Do'}];
let plan=[{ID:'todo1',Month:nm,Text:'Next month task','Due Date':`${nm}-10`,Completed:false},{ID:'overdue-dental',Month:pm,Text:'Dental Cleaning','Due Date':'',Completed:false},{ID:'done-last-month',Month:pm,Text:'Completed old task','Due Date':'',Completed:true}];
let notes=[{ID:'fixture-note',Title:'Reference note',Category:'Checklist',Body:JSON.stringify({version:1,blocks:[{type:'paragraph',text:'## Fixture heading\n- Normal note body\n[ ] Fixture task'}]}),Archived:false},{ID:'fixture-projection',Title:'Derived reference',Category:'read-only',Body:JSON.stringify({version:1,blocks:[{type:'schedule',heading:'Source history',columns:['Date','A','B','C','D'],rows:[['1','2','3','4','5']]},{type:'schedule',heading:'Source timeline',columns:['Date','Detail'],rows:[['1','Example']]}]}),Archived:false}];
win.localStorage.setItem('lexiTravelApiKey','fixture');
// A warm country-rules cache must render the two year headings synchronously,
// before any startup fetch, promise continuation or timer can run.
win.localStorage.setItem('lexiTravelCountryRulesCacheV1',JSON.stringify({savedAt:Date.now(),countries:[{Country:'Example',Code:'EX','Calendar Year Limit':160,Enabled:true}]}));
win.fetch=async(input,init={})=>{const url=new URL(String(input));if(url.origin==='https://fixture.test')return new win.Response(fs.readFileSync(htmlRoot+'index.html','utf8'));
 if(init.method!=='POST'||url.search||url.hash)errors.push('Expected a clean POST endpoint');
 const p=new URLSearchParams(String(init.body));
 if(p.get('key')!=='fixture')errors.push('Missing form credential');
 const a=(p.get('action')||'data').toLowerCase();calls.push({action:a,month:p.get('month'),includeNotes:p.get('includeNotes')});let data={ok:true};
 if(a==='noteslist')data={ok:true,notes:[],deletedIds:[],pinConfigured:false};else if(a==='data')data={ok:true,events:structuredClone(events),locations:[],countries:[{Country:'Example',Code:'EX','Calendar Year Limit':160,Enabled:true}],dayOverrides:[],notes:p.get('includeNotes')==='0'?[]:structuredClone(notes)};
 else if(a.endsWith('capabilities'))data={ok:true,eventWrite:true,planWrite:true,noteWrite:true,noteOrder:true};
 else if(a==='planlist')data={ok:true,items:plan.filter(x=>!p.get('month')||x.Month===p.get('month'))};
 else if(a==='citylist')data={ok:true,version:1,items:[{id:'city-a',city:'Example City',country:'Example Country',continent:'',status:'',returnStatus:'',category:'Overview',notes:'Fixture city notes'}]};
 else if(a==='eventupsert'){events=events.filter(x=>x.ID!==p.get('id'));events.push({ID:p.get('id'),Date:p.get('date'),Title:p.get('title'),Time:p.get('time'),Category:p.get('category')});}
 else if(a==='eventdelete')events=events.filter(x=>x.ID!==p.get('id'));
 else if(a==='planupsert'){plan=plan.filter(x=>x.ID!==p.get('id'));plan.push({ID:p.get('id'),Month:p.get('month'),Text:p.get('text'),'Due Date':p.get('dueDate'),Completed:p.get('completed')==='true'});}
 else if(a==='plandelete')plan=plan.filter(x=>x.ID!==p.get('id'));
 else if(a==='noteupsert'){notes=notes.filter(x=>x.ID!==p.get('id'));notes.push({ID:p.get('id'),Title:p.get('title'),Body:p.get('body'),Pinned:p.get('pinned')==='true',Archived:false});}
 else if(a==='notepin'){notes=notes.map(x=>x.ID===p.get('id')?{...x,Pinned:p.get('pinned')==='true'}:x);}
 else if(a==='notedelete'){notes=notes.map(x=>x.ID===p.get('id')?{...x,Archived:true}:x);}
 return new win.Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
};
let html=fs.readFileSync(htmlRoot+'index.html','utf8');const scripts=[...html.matchAll(/<script src="([^"?]+)[^"]*"><\/script>/g)].map(m=>m[1]);win.document.write(html.replace(/<script[^>]*>[\s\S]*?<\/script>/g,''));
const firstCountryChildren=[],countryListBefore=win.document.querySelector('#countryList'),originalAppend=countryListBefore.append.bind(countryListBefore);
countryListBefore.append=(...nodes)=>{for(const n of nodes)firstCountryChildren.push({className:n.className,text:n.textContent});return originalAppend(...nodes)};
try{win.eval(scripts.map(file=>fs.readFileSync(root+file,'utf8')).join('\n;\n')+'\n;window.fixtureData=()=>appData;window.fixtureRenderCountries=()=>renderCountries(appData.countries);');}catch(e){errors.push(e.stack)}
assert.equal(errors.length,0,errors.join('\n'));
const initialYear=new Date().getUTCFullYear(),expectedInitialYears=[String(initialYear),String(initialYear+1)];
assert.deepEqual([...countryListBefore.querySelectorAll('.country-year-heading')].map(e=>e.textContent),expectedInitialYears,'Cached first render must show both years before any timers run');
assert.equal(firstCountryChildren[0]?.className,'country-year-heading','First appended Country Days child must be a year heading');
assert.deepEqual(firstCountryChildren.filter(n=>n.className==='country-year-heading').map(n=>n.text),expectedInitialYears,'Exactly one synchronous two-year cached render');
countryListBefore.append=originalAppend;
console.log('PASS first cached Country Days render before timers: '+expectedInitialYears.join(' / '));
win.document.dispatchEvent(new win.Event('DOMContentLoaded'));win.dispatchEvent(new win.Event('pageshow'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));const click=s=>{const e=win.document.querySelector(s);assert(e,s);if(e.matches('.tab')){win.document.elementFromPoint=()=>e;e.dispatchEvent(new win.PointerEvent('pointerdown',{bubbles:true,isPrimary:true,pointerId:1,clientX:1,clientY:1}));e.dispatchEvent(new win.PointerEvent('pointerup',{bubbles:true,isPrimary:true,pointerId:1,clientX:1,clientY:1}));}e.click()};
await wait(600);assert.equal(errors.length,0,errors.join('\n'));assert.equal(win.document.querySelectorAll('.day-cell').length>=28,true);
click('.tab[data-view="notesView"]');await wait(100);assert.equal(win.document.querySelector('#lexiNotebook'),null);assert(win.document.body.classList.contains('lexi-notebook-active'));assert(win.document.querySelector('#notesList'));assert.equal(win.document.querySelector('.tab[data-view="shoppingView"]'),null);assert.equal(win.document.querySelectorAll('.tab').length,4);
click('.tab[data-view="calendarView"]');await wait(100);
assert(![...win.document.querySelectorAll('.day-cell')].some(cell=>cell.textContent.includes('Legacy Calendar To Do')),'Legacy To Do events must not appear in calendar');
click('.day-cell[aria-label="'+m+'-24"]');await wait(50);
assert(!win.document.querySelector('#paneDayDetails').textContent.includes('Legacy Calendar To Do'),'Legacy To Do event must be hidden from calendar day details');
click('#nextMonthBtn');await wait(150);
assert(!win.document.querySelector('.day-plan-todo'),'Plan tasks must not appear on Calendar day cells');
assert(!win.document.querySelector('.pane-plan-todo'),'Plan tasks must not appear in Calendar day details');
assert(!win.document.querySelector('.day-cell[aria-label="'+nm+'-10"]').textContent.includes('Next month task'),'Dated Plan item must be Plan-only');
click('.tab[data-view="visitView"]');await wait(100);assert(win.document.querySelector('#visitListBody').textContent.includes('Example City'));
const globalSync=win.document.querySelector('#travelSyncStatus');assert(globalSync?.closest('.topbar'));assert.equal(win.document.querySelector('#visitStatus').hidden,true);assert.equal(win.document.querySelector('#syncStatus').hidden,true);
win.lexiTravelSyncStatus.contact(true);assert.equal(globalSync.textContent,'Synced');
for(const [fixtureQueue,value] of [['lexiNotesPendingUpsertsV1',{fixture:{}}],['lexiNotesPendingDeletesV1',{fixture:{}}],['lexiTravelEventDraftsV1',{fixture:{savedAt:2,_syncedAt:1}}],['lexiTravelMonthlyPlanV1',{'2026-12':[{_dirty:true}]}],['lexiTravelMonthlyPlanDeletedV1',{fixture:'2026-12'}],['lexiTravelDeleteRetryV1',{fixture:{}}]]){const priorQueue=win.localStorage.getItem(fixtureQueue);win.localStorage.setItem(fixtureQueue,JSON.stringify(value));win.lexiTravelSyncStatus.update();assert.equal(globalSync.textContent,'Sync pending',fixtureQueue);if(priorQueue===null)win.localStorage.removeItem(fixtureQueue);else win.localStorage.setItem(fixtureQueue,priorQueue)}
win.lexiTravelSyncStatus.update();assert.equal(globalSync.textContent,'Synced');
for(const tab of ['calendarView','countryView','notesView','visitView']){click('.tab[data-view="'+tab+'"]');assert.equal(win.document.querySelector('#travelSyncStatus'),globalSync);}

if (win.lexiRefreshCompactSelect && htmlRoot === root) {
 assert.equal(win.document.querySelector('#visitEditor,#visitAddBtn,#visitListBody select'),null);
 assert.equal(win.document.querySelectorAll('#visitListBody .city-group').length,1);
 assert.equal(win.document.querySelector('#visitListBody .city-notes').textContent,'Fixture city notes');
 click('.tab[data-view="calendarView"]');click('.day-cell[aria-label="'+nm+'-10"]');await wait(50);click('#calendarAddEventBtn');await wait(100);
 const form=win.document.querySelector('.calendar-event-editor');assert(form);const category=form.querySelector('.lexi-select-button');assert(category);category.click();
assert(![...win.document.querySelectorAll('.lexi-select-option')].some(option=>option.textContent.trim()==='To Do'),'Calendar editor must not offer Plan to-dos');
 [...win.document.querySelectorAll('.lexi-select-option')].find(e=>e.textContent==='Event').click();assert.equal(new win.FormData(form).get('category'),'Event');
 form.querySelector('[name="title"]').value='Dropdown save fixture';form.dispatchEvent(new win.Event('submit',{bubbles:true,cancelable:true}));await wait(100);
 assert(events.some(e=>e.Title==='Dropdown save fixture'&&e.Category==='Event'));assert(calls.some(c=>c.action==='eventupsert'));
}
click('.tab[data-view="countryView"]');await wait(150);
assert(!win.document.querySelector('#countryList').textContent.includes('Example'),'Enabled zero-day country must be hidden');assert.equal([...win.document.querySelectorAll('#countryList .country-stay-row.empty')].filter(e=>e.textContent==='No stays recorded').length,2,'Both empty years display the empty state');
const year=new Date().getUTCFullYear(), futureYear=year+1;
const fixture=win.fixtureData();
fixture.countries.push({Country:'Excluded',Code:'XX',Enabled:false});
fixture.locations=[
 {Country:'Example','Start Date':year+'-12-29','End Date':futureYear+'-01-02'},
 {Country:'Example','Start Date':year+'-12-30','End Date':year+'-12-31'},
 {Country:'Other','Start Date':futureYear+'-02-01','End Date':futureYear+'-02-01'},
 {Country:'Excluded','Start Date':futureYear+'-02-01','End Date':futureYear+'-02-02'},
 {Country:'Far Future','Start Date':(year+2)+'-01-01','End Date':(year+2)+'-01-01'}
];
fixture.dayOverrides=[
 {'Country Code':'EX',Date:year+'-12-30','Count Override':false},
 {'Country Code':'EX',Date:futureYear+'-01-03','Count Override':1}
];
win.fixtureRenderCountries();
await wait(50);
const grouped=[...win.document.querySelector('#countryList').children];
const headings=grouped.filter(el=>el.classList.contains('country-year-heading'));
assert.deepEqual(headings.map(el=>el.textContent),[String(year),String(futureYear)]);
assert(headings.every(el=>!el.style.fontSize),'Year heading must use the shared CSS size');
const countryCSS=fs.readFileSync(root+'ui-system.css','utf8');
const cssRule=selector=>{const i=countryCSS.indexOf(selector+' {');assert(i>=0,selector);return countryCSS.slice(i,countryCSS.indexOf('}',i));};
const headingRule=cssRule('#countryView .country-year-heading');
const dividerRule=cssRule('#countryView .country-year-heading:not(:first-child)');
const cardRule=cssRule('#countryView .country-card.country-days-card');
const nameRule=cssRule('#countryView .country-days-card .country-name');
const totalRule=cssRule('#countryView .country-days-total');
for(const rule of [headingRule,nameRule,totalRule])assert(rule.includes('font-size: var(--ui-text-secondary)'));
assert(cardRule.includes('border: 0;')&&!cardRule.includes('border-bottom:'),'No separators between country rows');
assert(dividerRule.includes('border-top: 1px solid var(--line)'),'Divider only before later years');

const split=grouped.indexOf(headings[1]);
const first=grouped.slice(1,split).map(el=>el.textContent).join(' ');
const second=grouped.slice(split+1).map(el=>el.textContent).join(' ');
assert(first.includes('2/160')&&first.includes('Dec 29 · 1 day')&&first.includes('Dec 31 · 1 day'),'Current-year dates deduplicate and respect exclusion');
assert(second.includes('3/160')&&second.includes('Jan 1–Jan 3 · 3 days'),'Next-year dates include standalone override and clip at year end');
assert(second.includes('Other')&&second.includes('1 day · no limit set'),'Unconfigured country with stay appears without invented limit');
assert(!second.includes('Excluded'),'Explicitly disabled country must be excluded despite recorded stay');
assert(!second.includes('Far Future'),'Only current and next year are displayed');
const dayAt=offset=>new Date(Date.UTC(year,0,1)+offset*86400000).toISOString().slice(0,10);
fixture.countries.push({Country:'Rolling Fixture',Code:'RF',Enabled:true,'Calendar Year Limit':0,'Rolling 12 Limit':2});
for(const offset of [0,364,365])fixture.locations.push({Country:'Rolling Fixture','Start Date':dayAt(offset),'End Date':dayAt(offset)});
win.fixtureRenderCountries();
const rolling=[...win.document.querySelectorAll('#countryList .country-days-card')].filter(c=>c.querySelector('.country-name')?.textContent==='Rolling Fixture');
assert(rolling.length>0);assert(rolling.every(c=>c.querySelector('.country-rolling-limit')?.textContent==='Rolling 12m peak 2/2'),'364-day inclusion and 365-day exclusion must remain exact');
fixture.dayOverrides.push({'Country Code':'RF',Date:dayAt(366),'Count Override':true});
win.fixtureRenderCountries();
const afterRolling=[...win.document.querySelectorAll('#countryList .country-days-card')].filter(c=>c.querySelector('.country-name')?.textContent==='Rolling Fixture');
assert(afterRolling.every(c=>c.querySelector('.country-rolling-limit')?.textContent==='Rolling 12m peak 3/2'&&c.querySelector('.country-days-total')?.classList.contains('over')),'Rolling limit must detect an added exception crossing the annual boundary');
console.log('PASS country annual and rolling-boundary semantics with overlapping stays, exclusions and overrides');


assert(calls.some(c=>c.action==='planlist'&&c.month===null),'Unfiltered Plan request must load prior months');
const rows=[...win.document.querySelectorAll('#planChecklist .plan-check-row')];
const dental=rows.find(row=>row.textContent.includes('Dental Cleaning'));
assert(dental,'Open task from previous month must be shown in current Plan');
assert(!rows.some(row=>row.textContent.includes('Completed old task')),'Completed previous-month task must stay hidden');
assert(dental.textContent.includes(previous.toLocaleDateString('en-US',{month:'short',year:'numeric'})),'Undated carried task shows source month');
dental.querySelector('input.plan-check').click();
await wait(150);
assert.equal(plan.find(item=>item.ID==='overdue-dental')?.Completed,true,'Completion saves against original record');
assert.equal(plan.find(item=>item.ID==='overdue-dental')?.Month,pm,'Completion keeps original month');
assert(![...win.document.querySelectorAll('#planChecklist .plan-check-row')].some(row=>row.textContent.includes('Dental Cleaning')),'Completed carried task disappears');
assert.equal(errors.length,0,errors.join('\n'));
console.log(JSON.stringify({fullDomSmoke:'passed',tabs:4,nativeNotebook:true,calendarMonthFetch:'passed',scriptCount:scripts.length,errors,calls:calls.length}));await win.happyDOM.close();
