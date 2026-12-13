'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const recipe=JSON.parse(fs.readFileSync('scripts/travel-backend-release.json','utf8'));
const publicSource=()=>Object.values(recipe.publicFiles).map(p=>fs.readFileSync(p,'utf8')).join('\n;\n');
// A small Sheets model distinguishes formula input, escaped literal input and typed dates.
// It is not a substitute for the pre-release real temporary-sheet Apps Script probe.
function fixture(source=publicSource(),legacy=true){
  const noteHeader=['ID','Created At','Updated At','Title','Body','Pinned',...(legacy?['Locked']:[]),'Archived','Sort Order'];
  const note=(id,title,body,archived=false)=>[id,new Date(),new Date(),title,body,false,...(legacy?[false]:[]),archived,1];
  const tables={NOTES:[noteHeader,note('note-old-1','Existing','private fixture'),note('note-dead-1','Archived','retired fixture',true)],VISIT_LIST:[['Place','Area','Purpose','Approx. price (THB; USD)','Source','Visited','Planned Date','ID','Deleted']],PLAN_ITEMS:[['ID','Month','Text','Due Date','Completed','Sort Order','Updated At','Archived']],EVENTS:[['ID','Date','Title','Time','Category','Details','Link','Status','Travel Time','Flight Plan','Location ID']],CHECKS:[['Check','Count'],...Array.from({length:6},(_,i)=>['Check '+i,0])]};
  const formats={},formulaWrites=[],properties=new Map([['LEXI_API_KEY','fixture-key']]);let lockDepth=0,uuid=0;
  function input(v){if(typeof v==='string'&&v.startsWith("'"))return v.slice(1);if(typeof v==='string'&&/^[=+\-@]/.test(v)){formulaWrites.push(v);throw Error('Unsafe unescaped text');}return v;}
  const book={getSheetByName:n=>sheets[n]||null,getSpreadsheetTimeZone:()=> 'Etc/GMT',toast(){}};
  const sheets=Object.fromEntries(Object.entries(tables).map(([name,rows])=>{
    const style=(row,col)=>formats[name+':'+row+':'+col]||'';
    const display=(v,row,col)=>typeof v==='number'&&style(row,col)==='yyyy-mm-dd'?new Date((v-25569)*86400000).toISOString().slice(0,10):String(v??'');
    const range=(r,c,n=1,w=1)=>({getSheet:()=>sheets[name],getRow:()=>r,getColumn:()=>c,getNumRows:()=>n,getNumColumns:()=>w,getLastColumn:()=>c+w-1,getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>rows[r+i-1]?.[c+j-1]??'')),getValue(){return this.getValues()[0][0]},getDisplayValues(){return this.getValues().map((row,i)=>row.map((v,j)=>display(v,r+i,c+j)))},getDisplayValue(){return this.getDisplayValues()[0][0]},setValues(a){assert.equal(a.length,n);for(let i=0;i<n;i++){assert.equal(a[i].length,w);rows[r+i-1]??=[];for(let j=0;j<w;j++)rows[r+i-1][c+j-1]=input(a[i][j]);}return this;},setValue(v){return this.setValues([[v]])},setNumberFormat(v){for(let i=0;i<n;i++)for(let j=0;j<w;j++)formats[name+':'+(r+i)+':'+(c+j)]=v;return this},sort(){return this},clearContent(){return this.setValues(Array.from({length:n},()=>Array(w).fill('')))}});
    return [name,{getName:()=>name,getParent:()=>book,getLastRow:()=>rows.length,getLastColumn:()=>rows[0].length,getMaxRows:()=>1000,getRange:range,appendRow:r=>rows.push(r.map(input)),deleteRow:r=>rows.splice(r-1,1),insertRowsAfter(){}}];
  }));
  const props={getProperty:k=>properties.get(k)||null,getProperties:()=>Object.fromEntries(properties),setProperty:(k,v)=>properties.set(k,v),setProperties:o=>Object.entries(o).forEach(([k,v])=>properties.set(k,v))};
  const ctx={SpreadsheetApp:{getActiveSpreadsheet:()=>book,flush(){}},PropertiesService:{getScriptProperties:()=>props},LockService:{getScriptLock:()=>({waitLock(){assert.equal(lockDepth++,0)},releaseLock(){assert.equal(--lockDepth,0)}})},Utilities:{getUuid:()=>String(++uuid).padStart(8,'0')+'-1234-1234-1234-123456789abc',DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'utf8'},computeDigest:(_,s)=>[...crypto.createHash('sha256').update(s).digest()],formatDate:d=>d.toISOString().slice(0,10)},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},console:{warn(){}},Date,JSON,Object,String,Array,Number,Boolean};
  vm.createContext(ctx);vm.runInContext(source,ctx);return {ctx,tables,formats,sheets,formulaWrites,lockDepth:()=>lockDepth};
}
function testRouters(source){
 const {ctx}=fixture(source);const get=p=>ctx.doGet({parameter:p}),post=p=>ctx.doPost({parameter:p}),key='fixture-key';
 ctx.readTable_=name=>{assert.notEqual(name,'NOTES');return [{fixture:name}]};ctx.travelThyroidProjection_=()=>({ID:'fixture-linked',Category:'read-only'});
 if(typeof ctx.json_!=='function')ctx.json_=d=>JSON.parse(JSON.stringify(d));
 if(typeof ctx.doGet!=='function')ctx.doGet=e=>{const p=e.parameter;if(p.key!==key)return {ok:false};if(p.action==='ping')return {ok:true};if(p.action==='data')return {ok:true,notes:p.includeNotes==='0'?[]:[{ID:'fixture-linked',Category:'read-only'}]};return ctx.travelNotebookDispatch_(p.action,p,'GET')};
 for(const action of ['ping','data','noteslist','notesget','notessearch','notesping']){
   const args={action,key,id:'note-old-1',q:'private fixture',includeNotes:'0'};
   assert.equal(get({...args,key:'wrong'}).ok,false);assert.equal(post({...args,key:'wrong'}).ok,false);assert.equal(get(args).ok,true,action);assert.equal(post(args).ok,true,action);if(action!=='ping'&&action!=='data')assert.deepEqual(JSON.parse(JSON.stringify(post(args))),JSON.parse(JSON.stringify(get(args))),action+' old GET parity');
 }
 assert.equal(post({action:'data',key,includeNotes:'0'}).notes.length,0);assert.equal(post({action:'data',key,includeNotes:'1'}).notes.length,1);
 for(const action of ['eventcapabilities','plancapabilities','planlist','visitcapabilities','visitrecordlist'])assert.equal(post({action,key}).ok,true,action);
 for(const action of ['shoppingcapabilities','shoppinglist','shoppingsetbought','shoppingupsert','shoppingdelete','visitlist','visitsetvisited','notessetpin','noteslock','noteupsert','notepin','noteorder','notedelete','notecapabilities'])assert.equal(post({action,key}).ok,false,action);
 assert.equal(get({action:'notesdelete',key,id:'note-old-1'}).ok,false);assert.equal(post({action:'notesdelete',key:'wrong',id:'note-old-1'}).ok,false);
 console.log('PASS read POST/old GET parity, projection isolation, unauthorized read/write and retired routes');
}
function testNotebook(source=publicSource()){
 for(const legacy of [true,false]){
  const {ctx,tables,formulaWrites,lockDepth}=fixture(source,legacy);const rows=tables.NOTES,call=(a,p={},m='GET')=>ctx.travelNotebookDispatch_(a,{key:'fixture-key',...p},m);
  assert.equal(call('noteslist',{key:'wrong'}).ok,false);assert.equal(call('noteslist').notes.length,1);assert.equal(call('noteslist').deletedIds[0],'note-dead-1');assert.equal(call('noteslist',{},'POST').ok,true);
  assert.equal(call('notessetpin',{pin:'fixture'},'POST').ok,false);assert.equal(call('noteslock',{id:'note-old-1'},'POST').ok,false);
  if(legacy){rows[1][6]=true;assert.equal(call('notesget',{id:'note-old-1'}).ok,false);assert.equal(call('noteslist').ok,false);rows[1][6]=false;}
  for(const v of ['=1+1','+1','- item','@home',"'literal"]){const id='travel-note-new-123';assert.equal(call('notesupsert',{id,title:v,body:v,locked:'false'},'POST').ok,true);const n=call('notesget',{id}).note;assert.equal(n.Title,v);assert.equal(n.Body,v);assert(n['Created At']);assert(n['Updated At']);assert.equal(call('notessearch',{q:v},'POST').notes.length,1);}
  const id='travel-note-new-123';assert.equal(rows.filter(r=>r[0]===id).length,1);assert.equal(call('notespin',{id,pinned:'true'},'POST').ok,true);assert.equal(call('notesget',{id}).note.Pinned,true);assert.equal(call('notesdelete',{id},'POST').ok,true);assert.equal(call('notesget',{id}).ok,false);assert.equal(call('notesupsert',{id,body:'bad'},'POST').ok,false);rows.splice(rows.findIndex(r=>r[0]===id),1);assert.equal(call('notesupsert',{id,body:'bad'},'POST').ok,false);assert.equal(call('notesupsert',{id:'thyroid-labs',body:'bad'},'POST').ok,false);assert.match(call('notesupsert',{id:'note-missing-123',body:'old'},'POST').error,/requires review/);assert.equal(call('notesdelete',{id:'note-old-1'},'GET').ok,false);assert.equal(formulaWrites.length,0);rows[0]=['wrong'];assert.equal(call('noteslist').ok,false);assert.equal(lockDepth(),0);
 }
 console.log('PASS both NOTES layouts, retired PIN/lock, literal title/body, ordinary Pin, timestamps, archive and permanent-purge tombstones');
}
function testVisit(source=publicSource()){
 const {ctx,tables,formulaWrites}=fixture(source),rows=tables.VISIT_LIST,id='visit-fixture-1234';const up=p=>ctx.visitRecordUpsert_({id,place:'Fixture',create:'true',...p});
 assert.throws(()=>up({place:''}));assert.throws(()=>up({plannedDate:'2026-02-30'}));assert.equal(ctx.visitRecordList_().items.length,0);up({plannedDate:'2026-12-12'});up({plannedDate:'2026-12-12'});assert.equal(rows.length,2);assert.equal(ctx.visitRecordList_().items[0].plannedDate,'2026-12-12');up({place:'Renamed',visited:'true',create:'false'});assert.equal(ctx.visitRecordList_().items[0].place,'Renamed');assert(ctx.visitRecordList_().items[0].visited);ctx.visitRecordDelete_({id});ctx.visitRecordDelete_({id});assert.equal(ctx.visitRecordList_().items.length,0);assert.throws(()=>up({}));assert.throws(()=>up({id:'visit-missing-1234',create:'false'}));ctx.visitRecordDelete_({id:'visit-missing-1234'});assert.throws(()=>up({id:'visit-missing-1234'}));rows.push(['Manual place']);assert.match(ctx.visitRecordList_().items[0].id,/^visit-/);
 for(const compact of [false,true]){
  if(compact)for(const row of rows){row.splice(3,1);row.splice(1,1)}
  const fid='visit-literal-'+(compact?'compact':'legacy');for(const v of ['=1+1','+1','- item','@home',"'literal"]){up({id:fid,place:v,purpose:v,source:v,area:v,price:v,plannedDate:'2026-12-13'});const i=ctx.visitRecordList_().items.find(i=>i.id===fid);assert.equal(i.place,v);assert.equal(i.purpose,v);assert.equal(i.source,v);assert.equal(i.plannedDate,'2026-12-13');if(!compact){const row=rows.find(r=>r[7]===fid);assert.equal(row[1],v);assert.equal(row[3],v);up({id:fid,place:v});assert.equal(row[1],v);assert.equal(row[3],v);}}
  ctx.visitRecordDelete_({id:fid});assert(!ctx.visitRecordList_().items.some(i=>i.id===fid));assert.throws(()=>up({id:fid}));
 }
 assert.equal(formulaWrites.length,0);console.log('PASS Visit both layouts, all literal fields, ISO text date contract, stable IDs and tombstones');
}
function testPlanEventFlight(source=publicSource()){
 const {ctx,tables,formats,sheets,formulaWrites}=fixture(source);for(const v of ['=1+1','+1','- item','@home',"'literal"]){
  assert.equal(ctx.planUpsert_({id:v,month:'2027-01',text:v,dueDate:'2027-01-02'}).ok,true);const p=ctx.planList_({month:'2027-01'}).items.find(i=>i.ID===v);assert.equal(p.Text,v);assert.equal(p['Due Date'],'2027-01-02');const pr=tables.PLAN_ITEMS.findIndex(r=>r[0]===v);assert.equal(tables.PLAN_ITEMS[pr][3],46389);assert.equal(formats['PLAN_ITEMS:'+(pr+1)+':4'],'yyyy-mm-dd');assert.equal(ctx.planDelete_({id:v}).ok,true);assert.equal(tables.PLAN_ITEMS[pr][2],v);
  assert.equal(ctx.eventUpsert_({id:v,date:'2027-01-02',title:v,time:v,category:v,details:v,link:v,status:v}).ok,true);const er=tables.EVENTS.findIndex(r=>r[0]===v);assert.equal(tables.EVENTS[er][1],46389);assert.equal(formats['EVENTS:'+(er+1)+':2'],'yyyy-mm-dd');assert.deepEqual(Array.from(tables.EVENTS[er].slice(2,8)),Array(6).fill(v));
 }
 assert.equal(ctx.planUpsert_({id:'bad',text:'text',dueDate:'2027-02-30'}).ok,false);assert.equal(ctx.eventUpsert_({id:'bad',title:'text',date:'2027-02-30'}).ok,false);
 // Real rebuild code receives a synthetic complete leg with an absent airport mapping.
 ctx.flightLegsSheet_=()=>({});ctx.eventsSheet_=()=>sheets.EVENTS;ctx.flightHeaders_=()=>({'From TZ':14,'To TZ':15,'Segment Time':16,'Layover After':17,'Depart Date':6});ctx.flightAirportTimezones_=()=>({AAA:'Etc/UTC'});ctx.flightLegRowsForEvent_=()=>[{rowNumber:2,legNumber:1,flightNumber:'XX1',from:'AAA',to:'ZZZ',departDate:'2027-01-02',departTime:'09:00',arriveDate:'2027-01-02',arriveTime:'10:00'}];
 assert.throws(()=>ctx.rebuildFlightEvent_('evt_flight_fixture'),/Missing airport timezone mapping: ZZZ/);assert.match(tables.CHECKS[8][1],/Missing airport timezone mapping: ZZZ/);assert(tables.CHECKS[9][1] instanceof Date);
 ctx.flightHardeningOnEdit_=()=>{};ctx.flightLegsOnEdit_=()=>ctx.rebuildFlightEvent_('evt_flight_fixture');assert.throws(()=>ctx.onEdit({range:{getSheet:()=>({getName:()=> 'AIRPORT_TZ'})}}),/Missing airport timezone mapping: ZZZ/);assert.match(tables.CHECKS[10][1],/Missing airport timezone mapping: ZZZ/);assert(tables.CHECKS[11][1] instanceof Date);assert(tables.CHECKS.slice(1,7).every(r=>r[1]===0));assert.equal(formulaWrites.length,0);console.log('PASS Events/Plan all text fields, native date serials, invalid dates, flight rebuild and onEdit CHECKS error/time in simulated sheet');
}
module.exports={testRouters,testNotebook,testVisit,testPlanEventFlight,publicSource};
if(require.main===module){testRouters(publicSource());testNotebook();testVisit();testPlanEventFlight();}
