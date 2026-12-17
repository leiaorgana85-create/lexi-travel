'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const recipe=JSON.parse(fs.readFileSync('scripts/travel-backend-release.json','utf8'));
const publicSource=()=>Object.values(recipe.publicFiles).map(p=>fs.readFileSync(p,'utf8')).join('\n;\n');
const literalCases=['=1+1','+1','- item','@home',"'literal","'90s",'12/25','1.5','3','10%','$5','2027-01-02'];
// Model formula input, escaped literal input and automatic number/date coercion.
// It is not a substitute for the pre-release real temporary-sheet Apps Script probe.
function fixture(source=publicSource(),legacy=true){
  const compact=legacy==='compact'; legacy=legacy===true;
  const noteHeader=['ID','Created At','Updated At','Title','Body','Pinned',...(legacy?['Locked']:[]),...(compact?[]:['Archived']),'Sort Order'];
  const note=(id,title,body,archived=false)=>[id,new Date(),new Date(),title,body,false,...(legacy?[false]:[]),...(compact?[]:[archived]),1];
  const tables={NOTES:[noteHeader,note('note-old-1','Existing','private fixture'),...(compact?[]:[note('note-dead-1','Archived','retired fixture',true)])],VISIT_LIST_CITIES:[['ID','City','Country','Continent','Status','Return?','Category','Notes'],['city-a','Example City','Example Country','Example Continent','Visited','Yes','Overview','Fixture city notes']],PLAN_ITEMS:[['ID','Month','Text','Due Date','Completed','Sort Order','Updated At','Archived']],EVENTS:[['ID','Date','Title','Time','Category','Details','Link','Status','Travel Time','Flight Plan','Location ID']],CHECKS:[['Check','Count'],...Array.from({length:6},(_,i)=>['Check '+i,0])]};
  const formats={},formulas={},formulaWrites=[],formatReads=[],triggers=[],properties=new Map([['LEXI_API_KEY','fixture-key']]);let lockDepth=0,uuid=0,zone='Etc/GMT';
  function input(v,format){if(typeof v==='string'&&v.startsWith("'"))return v.slice(1);if(typeof v==='string'&&/^[=+\-@]/.test(v)){formulaWrites.push(v);throw Error('Unsafe unescaped text');}if(typeof v==='string'&&format!=='@'){if(/^\d+(?:\.\d+)?$/.test(v))return Number(v);if(/^\d+%$/.test(v))return Number(v.slice(0,-1))/100;if(/^\$\d+$/.test(v))return Number(v.slice(1));if(/^\d{1,2}\/\d{1,2}$|^\d{4}-\d{2}-\d{2}$/.test(v))return new Date(v.includes('/')?'2027/'+v:v+'T00:00:00Z');if(v==='9:30 AM')return 9.5/24;}return v;}
  const book={getSheetByName:n=>sheets[n]||null,getSpreadsheetTimeZone:()=>zone,getId:()=> 'fixture-book',toast(){}};
  const sheets=Object.fromEntries(Object.entries(tables).map(([name,rows])=>{
    const style=(row,col)=>formats[name+':'+row+':'+col]||'';
    const display=(v,row,col)=>typeof v==='number'&&style(row,col)==='yyyy-mm-dd'?new Date((v-25569)*86400000).toISOString().slice(0,10):String(v??'');
    const range=(r,c,n=1,w=1)=>({getSheet:()=>sheets[name],getRow:()=>r,getColumn:()=>c,getNumRows:()=>n,getNumColumns:()=>w,getLastColumn:()=>c+w-1,getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>{const key=name+':'+(r+i)+':'+(c+j);if(formulas[key]){assert.equal(key,'CHECKS:8:2');const stamp=rows[12]?.[1];if(rows[13]?.[1]==='ERROR')return 'ERROR';return typeof stamp==='number'&&Date.now()/86400000+25569-stamp<=1.125?(rows[13]?.[1]??''):'STALE';}return rows[r+i-1]?.[c+j-1]??'';})),getValue(){return this.getValues()[0][0]},getFormula(){return formulas[name+':'+r+':'+c]||''},setFormula(v){assert.equal(name+':'+r+':'+c,'CHECKS:8:2');assert.equal(v,'=IF(B14="ERROR","ERROR",IF(IFERROR(AND(ISNUMBER(B13),NOW()-B13<=1.125),FALSE),B14,"STALE"))');formulas[name+':'+r+':'+c]=v;return this},getDisplayValues(){return this.getValues().map((row,i)=>row.map((v,j)=>display(v,r+i,c+j)))},getDisplayValue(){return this.getDisplayValues()[0][0]},getNumberFormats(){formatReads.push({name,r,c,n,w});return Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>style(r+i,c+j)))},setValues(a){assert.equal(a.length,n);for(let i=0;i<n;i++){assert.equal(a[i].length,w);rows[r+i-1]??=[];for(let j=0;j<w;j++){delete formulas[name+':'+(r+i)+':'+(c+j)];rows[r+i-1][c+j-1]=input(a[i][j],style(r+i,c+j));}}return this;},setValue(v){return this.setValues([[v]])},setNumberFormats(a){assert.equal(a.length,n);for(let i=0;i<n;i++){assert.equal(a[i].length,w);for(let j=0;j<w;j++)formats[name+':'+(r+i)+':'+(c+j)]=a[i][j];}return this},setNumberFormat(v){for(let i=0;i<n;i++)for(let j=0;j<w;j++)formats[name+':'+(r+i)+':'+(c+j)]=v;return this},sort(){return this},clearContent(){return this.setValues(Array.from({length:n},()=>Array(w).fill('')))}});
    return [name,{getName:()=>name,getParent:()=>book,getLastRow:()=>rows.length,getLastColumn:()=>rows[0].length,getMaxRows:()=>1000,getRange:range,appendRow:r=>rows.push(r.map((v,i)=>input(v,style(rows.length+1,i+1)))),deleteRow:r=>rows.splice(r-1,1),insertRowsAfter(){}}];
  }));
  const props={getProperty:k=>properties.get(k)||null,getProperties:()=>Object.fromEntries(properties),setProperty:(k,v)=>properties.set(k,v),setProperties:o=>Object.entries(o).forEach(([k,v])=>properties.set(k,v))};
  const ctx={SpreadsheetApp:{getActiveSpreadsheet:()=>book,openById:id=>{assert.equal(id,book.getId());return book},flush(){}},PropertiesService:{getScriptProperties:()=>props},LockService:{getScriptLock:()=>({waitLock(){assert.equal(lockDepth++,0)},releaseLock(){assert.equal(--lockDepth,0)}})},Utilities:{getUuid:()=>String(++uuid).padStart(8,'0')+'-1234-1234-1234-123456789abc',DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'utf8'},computeDigest:(_,s)=>[...crypto.createHash('sha256').update(s).digest()],formatDate:(d,z,pattern)=>{if(!z)throw Error('Invalid argument: timeZone');const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:z,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(p=>[p.type,p.value]));return pattern.replace(/yyyy|MM|dd|HH|mm/g,k=>parts[({yyyy:'year',MM:'month',dd:'day',HH:'hour',mm:'minute'})[k]])}},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},ScriptApp:{EventType:{CLOCK:'CLOCK'},getProjectTriggers:()=>triggers.slice(),newTrigger:name=>({timeBased(){return this},everyDays(n){assert.equal(n,1);return this},atHour(n){assert.equal(n,2);return this},inTimezone(z){assert.equal(z,'Etc/GMT');return this},create(){const t={getHandlerFunction:()=>name,getEventType:()=> 'CLOCK'};triggers.push(t);return t}})},console:{warn(){},error(){}},Date,JSON,Object,String,Array,Number,Boolean};
  vm.createContext(ctx);vm.runInContext(source,ctx);return {ctx,tables,formats,sheets,formulaWrites,formatReads,triggers,setZone:z=>{zone=z},lockDepth:()=>lockDepth};
}
function testRouters(source){
 const {ctx}=fixture(source);const get=p=>ctx.doGet({parameter:p}),post=p=>ctx.doPost({parameter:p}),key='fixture-key';
 ctx.readTable_=name=>{assert.notEqual(name,'NOTES');return [{fixture:name}]};ctx.travelThyroidProjection_=()=>({ID:'fixture-linked',Category:'read-only'});
 if(typeof ctx.json_!=='function')ctx.json_=d=>JSON.parse(JSON.stringify(d));
 if(typeof ctx.travelRead_!=='function')ctx.travelRead_=e=>{const p=e.parameter;if(p.key!==key)return {ok:false};if(p.action==='ping')return {ok:true};if(p.action==='data')return {ok:true,notes:p.includeNotes==='0'?[]:[{ID:'fixture-linked',Category:'read-only'}]};return ctx.travelNotebookDispatch_(p.action,p,'GET')};
 for(const action of ['ping','data','noteslist','notesget','notessearch','notesping']){
   const args={action,key,id:'note-old-1',q:'private fixture',includeNotes:'0'};
   assert.equal(get({...args,key:'wrong'}).ok,false);assert.equal(post({...args,key:'wrong'}).ok,false);assert.equal(get(args).error,'POST required',action);
   assert.equal(ctx.doPost({parameter:args,queryString:'key=fixture-key'}).error,'Use POST body only');
   assert.equal(post(args).ok,true,action);if(action!=='ping'&&action!=='data')assert.deepEqual(JSON.parse(JSON.stringify(post(args))),JSON.parse(JSON.stringify(ctx.travelRead_({parameter:args}))),action+' private read parity');
 }
 assert.equal(post({action:'data',key,includeNotes:'0'}).notes.length,0);assert.equal(post({action:'data',key,includeNotes:'1'}).notes.length,1);
 for(const action of ['eventcapabilities','plancapabilities','planlist','citylist'])assert.equal(post({action,key}).ok,true,action);
 for(const action of ['shoppingcapabilities','shoppinglist','shoppingsetbought','shoppingupsert','shoppingdelete','visitlist','visitsetvisited','visitcapabilities','visitrecordlist','visitrecordupsert','visitrecorddelete','notessetpin','noteslock','noteupsert','notepin','noteorder','notedelete','notecapabilities'])assert.equal(post({action,key}).ok,false,action);
 assert.equal(get({action:'notesdelete',key,id:'note-old-1'}).ok,false);assert.equal(post({action:'notesdelete',key:'wrong',id:'note-old-1'}).ok,false);
 console.log('PASS POST reads, GET and URL credential refusal, private read parity, projection isolation, unauthorized read/write and retired routes');
}
function testNotebook(source=publicSource()){
 for(const legacy of [true,false,'compact']){
  const {ctx,tables,formats,sheets,formulaWrites,lockDepth}=fixture(source,legacy);const rows=tables.NOTES,call=(a,p={},m='GET')=>ctx.travelNotebookDispatch_(a,{key:'fixture-key',...p},m);
  assert.equal(call('noteslist',{key:'wrong'}).ok,false);assert.equal(call('noteslist').notes.length,1);assert.equal(call('noteslist').deletedIds[0],legacy==='compact'?undefined:'note-dead-1');assert.equal(call('noteslist',{},'POST').ok,true);
  assert.equal(call('notessetpin',{pin:'fixture'},'POST').ok,false);assert.equal(call('noteslock',{id:'note-old-1'},'POST').ok,false);
  if(legacy===true){rows[1][6]=true;assert.equal(call('notesget',{id:'note-old-1'}).ok,false);assert.equal(call('noteslist').ok,false);rows[1][6]=false;}
  for(const v of literalCases){const id='travel-note-new-123';const old=rows.findIndex(r=>r[0]===id);if(old>=0)sheets.NOTES.getRange(old+1,4,1,2).setNumberFormat('General');assert.equal(call('notesupsert',{id,title:v,body:v,locked:'false'},'POST').ok,true);const n=call('notesget',{id}).note;assert.equal(n.Title,v);assert.equal(n.Body,v);const ri=rows.findIndex(r=>r[0]===id)+1;assert.equal(formats['NOTES:'+ri+':4'],'@');assert.equal(formats['NOTES:'+ri+':5'],'@');assert(n['Created At']);assert(n['Updated At']);assert.equal(call('notessearch',{q:v},'POST').notes.length,1);}
  const id='travel-note-new-123';assert.equal(rows.filter(r=>r[0]===id).length,1);assert.equal(call('notespin',{id,pinned:'true'},'POST').ok,true);assert.equal(call('notesget',{id}).note.Pinned,true);const deleteRow=sheets.NOTES.deleteRow;let deleted=0;sheets.NOTES.deleteRow=row=>{assert(ctx.travelNotebook_wasSeenId_(rows[row-1][0]));deleted++;deleteRow(row);};const neighbor=JSON.stringify(rows.find(r=>r[0]==='note-old-1'));assert.equal(call('notesdelete',{id},'POST').permanentlyDeleted,true);assert.equal(deleted,1);assert(!rows.some(r=>r[0]===id));assert.equal(JSON.stringify(rows.find(r=>r[0]==='note-old-1')),neighbor);assert.equal(call('notesget',{id}).permanentlyDeleted,true);assert.equal(call('notesdelete',{id},'POST').alreadyMissing,true);assert.equal(deleted,1);assert.equal(call('notesupsert',{id,body:'bad'},'POST').ok,false);const missing='travel-note-missing-123';assert.equal(call('notesget',{id:missing}).permanentlyDeleted,false);assert.equal(call('notesdelete',{id:missing},'POST').permanentlyDeleted,true);assert.equal(call('notesupsert',{id:missing,body:'stale'},'POST').ok,false);const props=ctx.PropertiesService.getScriptProperties();const setProperty=props.setProperty;props.setProperty=()=>{throw Error('registry unavailable');};rows.push(['travel-note-manual-456',new Date(),new Date(),'Preserve','Content',false,...(legacy===true?[false]:[]),...(legacy==='compact'?[]:[false]),1]);assert.equal(call('notesdelete',{id:'travel-note-manual-456'},'POST').ok,false);assert(rows.some(r=>r[0]==='travel-note-manual-456'));assert.equal(deleted,1);props.setProperty=setProperty;assert.equal(call('notesdelete',{id:'travel-note-manual-456'},'POST').permanentlyDeleted,true);if(legacy!=='compact'){assert.equal(call('notesdelete',{id:'note-dead-1'},'POST').permanentlyDeleted,true);assert(!rows.some(r=>r[0]==='note-dead-1'));}assert.equal(call('notesdelete',{id:''},'POST').ok,false);assert.equal(call('notesupsert',{id:'thyroid-labs',body:'bad'},'POST').ok,false);assert.match(call('notesupsert',{id:'note-missing-123',body:'old'},'POST').error,/requires review/);assert.equal(call('notesdelete',{id:'note-old-1'},'GET').ok,false);assert.equal(formulaWrites.length,0);rows[0]=['wrong'];assert.equal(call('noteslist').ok,false);assert.equal(lockDepth(),0);
 }
 console.log('PASS all three NOTES layouts, literal title/body, Pin, physical deletion, missing-ID tombstones, registry failure, idempotent retries and neighbor preservation');
}
function testVisit(source=publicSource()){
 const {ctx,tables,sheets}=fixture(source),rows=tables.VISIT_LIST_CITIES;
 if(typeof ctx.json_!=='function')ctx.json_=d=>JSON.parse(JSON.stringify(d));
 const post=(action,p={})=>ctx.doPost({parameter:{key:'fixture-key',action,...p}});
 const before=JSON.stringify(rows);
 assert.equal(post('citylist',{key:'wrong'}).ok,false);
 assert.equal(post('citylist').items[0].notes,'Fixture city notes');
 assert.equal(post('citylist').items[0].id,'city-a');
 for(const action of ['visitlist','visitsetvisited','visitcapabilities','visitrecordlist','visitrecordupsert','visitrecorddelete','cityupsert','citydelete'])assert.equal(post(action,{id:'visit-test-1234',place:'Stale',create:'true'}).ok,false,action);
 assert.equal(JSON.stringify(rows),before);
 assert(!sheets.VISIT_LIST);
 rows.push(rows[1].slice());assert.equal(post('citylist').ok,false);rows.pop();
 rows.push(['','Example City','','','','','','Missing ID']);assert.equal(post('citylist').ok,false);rows.pop();
 const old=rows[0][7];rows[0][7]='Wrong';assert.equal(post('citylist').ok,false);rows[0][7]=old;
 assert.equal(JSON.stringify(rows),before);
 console.log('PASS city reference authorization, stable IDs, schema drift, retired stale-client routes and no write or tab recreation');
}
function testAirportReference(source=publicSource()){
 const {ctx}=fixture(source);
 const headers=['Event ID','Leg #','Flight #','From','Depart Date','Depart Time','To','Arrive Date','Arrive Time','Display Route','Leg Details','Trip Details','Link','Status','From TZ','To TZ','Segment Time','Layover After'];
 const refHeaders=['IATA','IANA Time Zone','Airport / City'];
 const leg=['evt_fixture',1,'XX1','AAA','2027-01-02','09:00','BBB','2027-01-02','10:00'];
 const grid=[[...headers,'',...refHeaders],[...leg,...Array(18-leg.length).fill(''),'','AAA','Etc/UTC','City A'],[...Array(19).fill(''),'BBB','Asia/Bangkok','City B']];
 const seen=[];
 function sheet(name,rows){return {getName:()=>name,getLastColumn:()=>rows[0].length,getLastRow:()=>rows.length,getRange:(r,c,n=1,w=1)=>({getDisplayValues:()=>{seen.push({name,r,c,n,w});return Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>String(rows[r+i-1]?.[c+j-1]??'')))}})};}
 const legs=sheet('FLIGHT_LEGS',grid),legacy=sheet('AIRPORT_TZ',[refHeaders,['AAA','Etc/UTC','City A'],['BBB','Asia/Bangkok','City B']]);let hasLegacy=true;
 ctx.SpreadsheetApp.getActiveSpreadsheet=()=>({getSheetByName:n=>n==='FLIGHT_LEGS'?legs:n==='AIRPORT_TZ'&&hasLegacy?legacy:null});
 assert.equal(ctx.flightAirportTimezones_().AAA,'Etc/UTC');assert(seen.every(r=>r.name==='AIRPORT_TZ'));
 hasLegacy=false;seen.length=0;assert.equal(ctx.flightAirportTimezones_().BBB,'Asia/Bangkok');assert(seen.every(r=>r.c===20));
 seen.length=0;assert.equal(ctx.flightAllLegRows_().length,1);assert(seen.every(r=>r.c===1&&r.w===18));assert(!ctx.flightHeaders_(legs).IATA);
 const event=(c,end=c)=>({range:{getSheet:()=>legs,getColumn:()=>c,getLastColumn:()=>end,getRow:()=>2,getNumRows:()=>1}});
 assert.equal(ctx.flightEditScope_(event(20)).legs,false);assert.equal(ctx.flightEditScope_(event(20)).airports,true);assert.equal(ctx.flightEditScope_(event(19)).airports,false);assert.equal(ctx.flightEditScope_(event(19)).legs,false);assert.equal(ctx.flightEditScope_(event(4,20)).legs,true);assert.equal(ctx.flightEditScope_(event(4,20)).airports,true);
 let rebuilt=0;ctx.rebuildAllFlightCalculations_=()=>{rebuilt++;};ctx.flightReadRowObject_=()=>{throw Error('Airport edit reached flight-leg writer');};ctx.flightHardeningOnEdit_(event(20));ctx.flightLegsOnEdit_(event(20));assert.equal(rebuilt,1);ctx.flightLegsOnEdit_(event(19));assert.equal(rebuilt,1);
 grid.push([...Array(19).fill(''),'AAA','Asia/Bangkok','Duplicate']);assert.throws(()=>ctx.flightAirportTimezones_(),/duplicate airport/);grid.pop();grid[0][19]='Wrong';assert.throws(()=>ctx.flightAirportTimezones_(),/schema mismatch/);
 console.log('PASS legacy and consolidated airport reads, 18-column flight isolation, reference edits, separator, duplicate/schema failures');
}
function testPlanEventFlight(source=publicSource()){
 testAirportReference(source);
 const {ctx,tables,formats,sheets,formulaWrites,formatReads,triggers,setZone}=fixture(source);for(const v of ['=1+1','+1','- item','@home',"'literal"]){
  assert.equal(ctx.planUpsert_({id:v,month:'2027-01',text:v,dueDate:'2027-01-02'}).ok,true);const p=ctx.planList_({month:'2027-01'}).items.find(i=>i.ID===v);assert.equal(p.Text,v);assert.equal(p['Due Date'],'2027-01-02');const pr=tables.PLAN_ITEMS.findIndex(r=>r[0]===v);assert.equal(tables.PLAN_ITEMS[pr][3],46389);assert.equal(formats['PLAN_ITEMS:'+(pr+1)+':4'],'yyyy-mm-dd');assert.equal(ctx.planDelete_({id:v}).ok,true);assert.equal(tables.PLAN_ITEMS[pr][2],v);
  assert.equal(ctx.eventUpsert_({id:v,date:'2027-01-02',title:v,time:v,category:v,details:v,link:v,status:v}).ok,true);const er=tables.EVENTS.findIndex(r=>r[0]===v);assert.equal(tables.EVENTS[er][1],46389);assert.equal(formats['EVENTS:'+(er+1)+':2'],'yyyy-mm-dd');assert.deepEqual(Array.from(tables.EVENTS[er].slice(2,8)),Array(6).fill(v));
 }
 for(const v of literalCases){
  const pid='plan-literal-test',eid='event-literal-test',due='2027-01-02';
  const priorPlan=tables.PLAN_ITEMS.findIndex(r=>r[0]===pid);if(priorPlan>=0)sheets.PLAN_ITEMS.getRange(priorPlan+1,3).setNumberFormat('General');
  const priorEvent=tables.EVENTS.findIndex(r=>r[0]===eid);if(priorEvent>=0)for(const c of [3,6,7,8])sheets.EVENTS.getRange(priorEvent+1,c).setNumberFormat('General');
  assert.equal(ctx.planUpsert_({id:pid,month:'2027-01',text:v,dueDate:due}).ok,true);const pr=tables.PLAN_ITEMS.findIndex(r=>r[0]===pid)+1;
  assert.equal(tables.PLAN_ITEMS[pr-1][2],v);assert.equal(ctx.planList_({month:'2027-01'}).items.find(i=>i.ID===pid).Text,v);assert.equal(formats['PLAN_ITEMS:'+pr+':3'],'@');assert.equal(tables.PLAN_ITEMS[pr-1][3],46389);
  assert.equal(ctx.eventUpsert_({id:eid,date:due,title:v,time:'9:30 AM',category:'Appointment',details:v,link:v,status:v}).ok,true);const er=tables.EVENTS.findIndex(r=>r[0]===eid)+1;
  for(const c of [3,6,7,8]){assert.equal(tables.EVENTS[er-1][c-1],v);assert.equal(formats['EVENTS:'+er+':'+c],'@');}
  assert.equal(tables.EVENTS[er-1][1],46389);assert.equal(tables.EVENTS[er-1][3],9.5/24);assert.notEqual(formats['EVENTS:'+er+':4'],'@');
 }
 // Normal app writes must not physically sort the EVENTS table. Manual sort remains available.
 const originalSort=ctx.sortEventsByDate_;let sortCalls=0;
 ctx.sortEventsByDate_=()=>{sortCalls++;return originalSort();};
 assert.equal(ctx.eventUpsert_({id:'nosort-test',date:'2027-01-01',title:'test'}).ok,true);
 assert.equal(ctx.eventUpsert_({id:'nosort-test',date:'2027-01-02',title:'updated'}).ok,true);
 assert.equal(ctx.eventDelete_({id:'nosort-test'}).ok,true);assert.equal(sortCalls,0);
 assert(!/\bsortEventsByDate_\s*\(/.test(String(ctx.calendarViewAppointmentOnEdit_)));
 ctx.sortEventsByDate();assert.equal(sortCalls,1);ctx.sortEventsByDate_=originalSort;
 // Generated flight writes also use the same formatting guard before writing.
 const flightRow=ctx.flightCreateEvent_('evt_flight_text_fixture',{displayRoute:'12/25',from:'AAA',to:'BBB'});assert.equal(tables.EVENTS[flightRow-1][2],'12/25');assert.equal(formats['EVENTS:'+flightRow+':3'],'@');
 // The CHECKS guard counts failing columns over used rows only, not cells or spare rows.
 for(const [name,columns] of [['EVENTS',[3,6,7,8]],['PLAN_ITEMS',[3]],['NOTES',[4,5]]])for(const c of columns)sheets[name].getRange(2,c,999,1).setNumberFormat('@');
 assert.equal(ctx.travelRefreshFreeTextChecks(),0);assert.equal(sheets.CHECKS.getRange(8,2).getValue(),0);
 sheets.EVENTS.getRange(999,3,2,1).setNumberFormat('General');assert.equal(ctx.travelRefreshFreeTextChecks(),0);
 sheets.EVENTS.getRange(2,3).setNumberFormat('General');sheets.PLAN_ITEMS.getRange(2,3).setNumberFormat('General');formatReads.length=0;assert.equal(ctx.travelRefreshFreeTextChecks(),2);assert.equal(sheets.CHECKS.getRange(8,2).getValue(),2);
 assert(formatReads.every(x=>x.n===tables[x.name].length-1));assert(formatReads.filter(x=>x.name==='EVENTS').every(x=>(x.c===3&&x.w===1)||(x.c===6&&x.w===3)));
 sheets.EVENTS.getRange(2,3).setNumberFormat('@');sheets.PLAN_ITEMS.getRange(2,3).setNumberFormat('@');assert.equal(ctx.travelRefreshFreeTextChecks(),0);
 // Date formatting must not use script timezone; explicit airport timezone must win.
 setZone('');assert.equal(ctx.travelSheetTz_(),'Etc/GMT');const midnight=new Date('2027-01-02T00:00:00Z');
 assert.equal(ctx.travelFormatDate_(midnight,'yyyy-MM-dd'),'2027-01-02');assert.equal(ctx.travelFormatDate_(new Date('1899-12-30T09:30:00Z'),'HH:mm'),'09:30');
 setZone('America/New_York');assert.equal(ctx.travelFormatDate_(midnight,'yyyy-MM-dd'),'2027-01-01');setZone('');
 assert.throws(()=>ctx.travelFormatDate_(midnight,'yyyy-MM-dd',''),/Missing explicit timezone/);
 assert.equal(ctx.flightLocalToUtcMs_('2027-01-02','09:30','Asia/Bangkok'),Date.parse('2027-01-02T02:30:00Z'));
 assert.equal(ctx.flightLocalToUtcMs_('2027-01-02','09:30','America/New_York'),Date.parse('2027-01-02T14:30:00Z'));
 assert.equal(ctx.flightLocalToUtcMs_('2027-07-02','09:30','America/New_York'),Date.parse('2027-07-02T13:30:00Z'));
 assert.throws(()=>ctx.flightLocalToUtcMs_('2027-03-14','02:30','America/New_York'),/does not resolve cleanly/);
 assert.throws(()=>ctx.flightLocalToUtcMs_('2027-11-07','01:30','America/New_York'),/Ambiguous DST/);
 // Every app write is bounded; full-scan timestamp and unrelated drift are not hidden.
 const check=sheets.CHECKS.getRange(8,2),stamp=sheets.CHECKS.getRange(13,2);
 const actions=[()=>ctx.planUpsert_({id:'auto-plan',month:'2027-01',text:'test'}),()=>ctx.planDelete_({id:'auto-plan'}),()=>ctx.eventUpsert_({id:'auto-event',date:'2027-01-02',title:'test'}),()=>ctx.eventDelete_({id:'auto-event'}),()=>ctx.travelNotebook_upsertNote_({id:'travel-note-auto-123',title:'test',body:'test'}),()=>ctx.travelNotebook_setPinned_({id:'travel-note-auto-123',pinned:'true'}),()=>ctx.travelNotebook_deleteNote_({id:'travel-note-auto-123'})];
 const drift=sheets.EVENTS.getRange(2,3);drift.setNumberFormat('General');stamp.setValue(1);for(const [i,write] of actions.entries()){formatReads.length=0;assert.equal(check.getValue(),'STALE');assert.equal(write().ok,true);assert.equal(check.getValue(),'STALE');assert.equal(stamp.getValue(),1);assert(formatReads.every(x=>x.n===1));assert.equal(formatReads.length,[0,2,4].includes(i)?1:0);}
 // Inject a real format mismatch at verification: flag error, never advance scan timestamp.
 assert.throws(()=>ctx.travelVerifyFreeTextFormats_(sheets.EVENTS,2,[3]),/verification failed/);assert.equal(check.getValue(),'ERROR');assert.equal(stamp.getValue(),1);drift.setNumberFormat('@');assert.equal(ctx.travelRefreshFreeTextChecks(),0);
 assert.equal(ctx.travelInstallFreeTextCheckTrigger(),'Daily format-check trigger verified');assert.equal(ctx.travelInstallFreeTextCheckTrigger(),'Daily format-check trigger verified');assert.equal(triggers.length,1);
 drift.setNumberFormat('General');assert.equal(ctx.travelDailyFreeTextCheck(),1);assert.equal(check.getValue(),1);drift.setNumberFormat('@');assert.equal(ctx.travelDailyFreeTextCheck(),0);
 stamp.setValue(1);assert.equal(check.getValue(),'STALE');ctx.travelRefreshFreeTextChecks();assert.equal(check.getValue(),0);
 // Failed scan cannot leave an old fresh zero.
 const originalHeader=tables.EVENTS[0][2];tables.EVENTS[0][2]='Bad';assert.throws(()=>ctx.travelRefreshFreeTextChecks(),/Missing or duplicate/);assert.equal(check.getValue(),'ERROR');tables.EVENTS[0][2]=originalHeader;assert.equal(ctx.travelRefreshFreeTextChecks(),0);
 console.log('PASS blank Sheet zone/native Event date/time, airport UTC and DST, seven bounded write paths, daily trigger idempotence, stale/error detection and restoration');
 console.log('PASS 12 string cases, pre-write format reset, generated flight title, native event time and format CHECKS drift/restore');
 assert.equal(ctx.planUpsert_({id:'bad',text:'text',dueDate:'2027-02-30'}).ok,false);assert.equal(ctx.eventUpsert_({id:'bad',title:'text',date:'2027-02-30'}).ok,false);
 // Real rebuild code receives a synthetic complete leg with an absent airport mapping.
 ctx.flightLegsSheet_=()=>({});ctx.eventsSheet_=()=>sheets.EVENTS;ctx.flightHeaders_=()=>({'From TZ':14,'To TZ':15,'Segment Time':16,'Layover After':17,'Depart Date':6});ctx.flightAirportTimezones_=()=>({AAA:'Etc/UTC'});ctx.flightLegRowsForEvent_=()=>[{rowNumber:2,legNumber:1,flightNumber:'XX1',from:'AAA',to:'ZZZ',departDate:'2027-01-02',departTime:'09:00',arriveDate:'2027-01-02',arriveTime:'10:00'}];
 assert.throws(()=>ctx.rebuildFlightEvent_('evt_flight_fixture'),/Missing airport timezone mapping: ZZZ/);assert.match(tables.CHECKS[8][1],/Missing airport timezone mapping: ZZZ/);assert(tables.CHECKS[9][1] instanceof Date);
 ctx.flightHardeningOnEdit_=()=>{};ctx.flightLegsOnEdit_=()=>ctx.rebuildFlightEvent_('evt_flight_fixture');assert.throws(()=>ctx.onEdit({range:{getSheet:()=>({getName:()=> 'AIRPORT_TZ'})}}),/Missing airport timezone mapping: ZZZ/);assert.match(tables.CHECKS[10][1],/Missing airport timezone mapping: ZZZ/);assert(tables.CHECKS[11][1] instanceof Date);assert(tables.CHECKS.slice(1,7).every(r=>r[1]===0));assert.equal(formulaWrites.length,0);console.log('PASS Events/Plan all text fields, native date serials, invalid dates, flight rebuild and onEdit CHECKS error/time in simulated sheet');
}
module.exports={testRouters,testNotebook,testVisit,testPlanEventFlight,publicSource};
if(require.main===module){testRouters(publicSource());testNotebook();testVisit();testPlanEventFlight();}
