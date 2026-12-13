'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const recipe=JSON.parse(fs.readFileSync('scripts/travel-backend-release.json','utf8'));
const moduleSource=fs.readFileSync('apps-script-visit-records.gs','utf8');
function canon(k,s){if(k==='appsscript'){const sort=x=>Array.isArray(x)?x.map(sort):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x;return JSON.stringify(sort(JSON.parse(s)));}return s.replace(/\r\n/g,'\n').replace(/\n$/,'');}
const hash=(k,s)=>crypto.createHash('sha256').update(canon(k,s)).digest('hex');
function hashes(files){return Object.fromEntries(Object.entries(files).map(([k,v])=>[k,hash(k,v)]));}
function same(a,b){return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);}
let wanted=null;
function once(s,a,b){if(s.split(a).length!==2)throw Error('Exact patch anchor mismatch');return s.replace(a,b);}
function patch(files){
  if(!same(hashes(files),recipe.baseline))throw Error('Live baseline hash mismatch');
  const c={...files};
  c.NotesSync=once(c.NotesSync.replace(/\r\n/g,'\n'),"    if (action === 'visitcapabilities') {","    if (action === 'visitrecordlist') {\n      return json_(visitRecordList_());\n    }\n    if (action === 'visitrecordupsert') {\n      return json_(visitRecordUpsert_(e.parameter || {}));\n    }\n    if (action === 'visitrecorddelete') {\n      return json_(visitRecordDelete_(e.parameter || {}));\n    }\n\n    if (action === 'visitcapabilities') {");
  let v=c.VisitList.replace(/\r\n/g,'\n');
  v=once(v,"      visited: noteBool_(row[columns.visited - 1])","      visited: noteBool_(row[columns.visited - 1]),\n      _deleted: width >= 9 && noteBool_(row[8])");
  v=once(v,"    .filter(item => item.place);","    .filter(item => item.place && !item._deleted)\n    .map(({_deleted,...item})=>item);");
  v=once(v,"    if (String(places[i][0] || '').trim() !== wanted) continue;","    if (String(places[i][0] || '').trim() !== wanted) continue;\n    if (sheet.getLastColumn() >= 9 && noteBool_(sheet.getRange(i+2,9).getValue())) continue;");
  c.VisitList=v.trimEnd()+'\n\n'+moduleSource;
  wanted=hashes(c);
  for(const k of Object.keys(recipe.baseline))if(!['NotesSync','VisitList'].includes(k))assert.equal(wanted[k],recipe.baseline[k]);
  return c;
}
function deployment(out,id){const lines=out.split(/\r?\n/).map(x=>x.trim()).filter(x=>x.startsWith('- '+id+' @')||x.startsWith(id+' @'));if(lines.length!==1)throw Error('Existing deployment not uniquely identified');const m=lines[0].match(/@(\d+)(?:\s|$)/);if(!m||Number(m[1])<1)throw Error('No numeric deployment version');return {version:Number(m[1]),line:lines[0]};}
function read(dir){const files={},paths={};for(const e of fs.readdirSync(dir,{withFileTypes:true}).filter(e=>!e.name.startsWith('.'))){const m=e.name.match(/^(Code|NotesSync|CalendarSync|PlanSync|FlightLegs|FlightHardening|VisitList|Notebook)\.(?:gs|js)$|^(appsscript)\.json$/),k=m&&(m[1]||m[2]);if(!e.isFile()||!k||Object.hasOwn(files,k))throw Error('Unexpected or duplicate installed file');files[k]=fs.readFileSync(path.join(dir,e.name),'utf8');paths[k]=e.name;}if(!Object.keys(recipe.baseline).every(k=>Object.hasOwn(files,k)))throw Error('Missing installed file');return {files,paths};}
function testCandidate(files){
  const source=Object.entries(files).filter(([k])=>k!=='appsscript').map(([k,v])=>v).join('\n;\n');
  new vm.Script(source);
  const counts={};for(const match of source.matchAll(/^function\s+([A-Za-z_$][\w$]*)\s*\(/gm)){counts[match[1]]=(counts[match[1]]||0)+1;}
  if(Object.values(counts).some(n=>n!==1))throw Error('Duplicate top-level function in combined source');
  const props={getProperty:k=>k==='LEXI_API_KEY'?'fixture-key':null};
  const context={PropertiesService:{getScriptProperties:()=>props},console:{warn(){}},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},Date,JSON,Object,String,Array,Number,Boolean};
  vm.createContext(context);vm.runInContext(source,context);
  context.readTable_=name=>{assert.notEqual(name,'NOTES');return [{fixture:name}];};
  context.travelThyroidProjection_=()=>({ID:'thyroid-labs',Category:'read-only'});
  const get=p=>context.doGet({parameter:p}),post=p=>context.doPost({parameter:p}),key='fixture-key';
  assert.equal(get({action:'noteslist',key:'wrong'}).ok,false);assert.equal(post({action:'notesupsert',key:'wrong'}).ok,false);
  assert.equal(get({action:'ping',key}).ok,true);assert.equal(get({action:'data',key,includeNotes:'0'}).notes.length,0);
  assert.deepEqual(JSON.parse(JSON.stringify(get({action:'data',key,includeNotes:'1'}).notes)),[{ID:'thyroid-labs',Category:'read-only'}]);
  assert.equal(post({action:'noteupsert',key}).ok,false);assert.equal(post({action:'eventcapabilities',key}).eventWrite,true);assert.equal(post({action:'plancapabilities',key}).planWrite,true);assert.equal(post({action:'visitcapabilities',key}).visitWrite,true);
  context.travelNotebookDispatch_=(a,p,m)=>({ok:true,a,m});
  assert.equal(get({action:'noteslist',key}).m,'GET');assert.equal(post({action:'notesupsert',key}).m,'POST');
  assert.equal(post({action:'visitrecordupsert',key:'wrong'}).ok,false);
  context.visitRecordList_=()=>({ok:true,version:2,items:[]});context.visitRecordUpsert_=p=>({ok:true,id:p.id});context.visitRecordDelete_=p=>({ok:true,id:p.id,deleted:true});
  assert.equal(post({action:'visitrecordlist',key}).version,2);assert.equal(post({action:'visitrecordupsert',key,id:'fixture'}).id,'fixture');assert.equal(post({action:'visitrecorddelete',key,id:'fixture'}).deleted,true);
  console.log('PASS actual staged source syntax, Visit v2 authorization and routing, projection isolation and unchanged capabilities');
}
function selfTest(){
  assert.equal(deployment('- AKfyabc @25 - release','AKfyabc').version,25);assert.throws(()=>deployment('- AKfyother @25','AKfyabc'));
  assert.throws(()=>patch({Code:'wrong'}));assert.throws(()=>once('aaa','a','b'));assert.equal(once('abc','b','d'),'adc');
  assert.equal(hash('Code','x\r\n'),hash('Code','x'));assert.equal(hash('appsscript','{"a":1,"b":2}'),hash('appsscript','{"b":2,"a":1}'));
  new vm.Script(moduleSource);console.log('PASS deployment identity, exact baseline, anchor refusal, source normalization and module syntax');
}
function run(cmd,args,cwd,env){const p=spawnSync(cmd,args,{cwd,env,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});if(p.error||p.status!==0)throw Error('Command failed: '+cmd+' '+args[0]);return p.stdout;}
const sleep=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
function main(){
  if(process.argv.includes('--self-test')){selfTest();return;}
  const {SCRIPT_ID,DEPLOYMENT_ID,CLASPRC_JSON,GITHUB_SHA,DEPLOY_ENABLED}=process.env;
  if(DEPLOY_ENABLED!=='true'){console.log('Write deployment disabled');return;}
  if(!CLASPRC_JSON||!SCRIPT_ID||!DEPLOYMENT_ID||!/^[a-f0-9]{40}$/.test(GITHUB_SHA||''))throw Error('Missing required deployment configuration');
  if(!/^[A-Za-z0-9_-]+$/.test(SCRIPT_ID)||!/^AKfy[A-Za-z0-9_-]+$/.test(DEPLOYMENT_ID))throw Error('Invalid project identifier');
  JSON.parse(CLASPRC_JSON);
  const root=process.cwd(),env={...process.env};delete env.CLASPRC_JSON;delete env.SCRIPT_ID;delete env.DEPLOYMENT_ID;
  if(!fs.readFileSync('app.js','utf8').includes('/s/'+DEPLOYMENT_ID+'/exec'))throw Error('Deployment does not match frontend');
  const git=(...args)=>run('git',args,root,env).trim();
  const checkMain=()=>{if(git('rev-parse','HEAD')!==GITHUB_SHA||git('ls-remote','origin','refs/heads/main').split(/\s+/)[0]!==GITHUB_SHA)throw Error('Not exact current main');};
  checkMain();const dir=fs.mkdtempSync(path.join(os.tmpdir(),'travel-clasp-deploy-')),cred=path.join(os.homedir(),'.clasprc.json');let created=false;
  try{
    fs.writeFileSync(cred,CLASPRC_JSON,{mode:0o600,flag:'wx'});created=true;
    const project=label=>{const d=path.join(dir,label);fs.mkdirSync(d,{mode:0o700});fs.writeFileSync(path.join(d,'.clasp.json'),JSON.stringify({scriptId:SCRIPT_ID}),{mode:0o600});return d;};
    const clasp=(cwd,...args)=>run('clasp',args,cwd,env),live=project('live'),old=project('selected');
    const readMeta=()=>deployment(clasp(live,'list-deployments'),DEPLOYMENT_ID);
    const before=readMeta();clasp(live,'pull');clasp(old,'pull','--versionNumber',String(before.version));const cur=read(live),published=read(old),currentHashes=hashes(cur.files);
    if(!same(currentHashes,hashes(published.files)))throw Error('Editor differs from deployed source; no push');
    if(readMeta().version!==before.version)throw Error('Deployment changed during inspection');
    // One-shot release: never overwrite an unexpected newer baseline.
    if(before.version!==recipe.version)throw Error('Unexpected baseline version; no push');
    const candidate=patch(cur.files);testCandidate(candidate);
    checkMain();const stage=project('stage');
    for(const [k,v]of Object.entries(candidate))fs.writeFileSync(path.join(stage,cur.paths[k]||k+'.js'),v);
    const refresh=project('prepush');clasp(refresh,'pull');if(!same(hashes(read(refresh).files),currentHashes)||readMeta().version!==before.version)throw Error('Live source changed before push');
    checkMain();console.log('Verified exact baseline; changing only NotesSync and VisitList; all other files preserved.');
    clasp(stage,'push','--force');
    const verify=project('verify');clasp(verify,'pull');if(!same(hashes(read(verify).files),wanted))throw Error('Push readback mismatch; deployment unchanged');
    checkMain();if(readMeta().version!==before.version)throw Error('Deployment changed; refusing update');
    const description='lexi-travel '+GITHUB_SHA;clasp(verify,'update-deployment',DEPLOYMENT_ID,'--description',description);
    let result=null;
    for(let i=0;i<6;i++){try{const d=readMeta();if(d.version>before.version&&d.line.includes(description)){const selected=project('after-'+i);clasp(selected,'pull','--versionNumber',String(d.version));if(same(hashes(read(selected).files),wanted)){result=d;break;}}}catch(_){}if(i<5)sleep(Math.min(2000*2**i,15000));}
    if(!result)throw Error('Selected deployment readback did not pass; inspect before retry');
    for(const [k,v]of Object.entries(wanted))console.log(k+' verified='+v);
    console.log('Verified existing deployment updated to Version '+result.version+'; previous Version '+before.version+' retained for rollback.');
  }finally{if(created)fs.rmSync(cred,{force:true});fs.rmSync(dir,{recursive:true,force:true});}
}
try{main();}catch(e){console.error('Deployment stopped: '+(e instanceof SyntaxError?'Invalid configuration or staged syntax':e.message));process.exitCode=1;}
