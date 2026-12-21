'use strict';
// The only write mode installs reviewed source in the editor. The existing
// deployment is selected manually in Manage deployments; never create a new one.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const recipe=JSON.parse(fs.readFileSync('scripts/travel-backend-release.json','utf8'));
function canon(k,s){if(k==='appsscript'){const sort=x=>Array.isArray(x)?x.map(sort):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x;return JSON.stringify(sort(JSON.parse(s)));}return s.replace(/\r\n/g,'\n').replace(/\n$/,'');}
const hash=(k,s)=>crypto.createHash('sha256').update(canon(k,s)).digest('hex');
const hashes=files=>Object.fromEntries(Object.entries(files).map(([k,v])=>[k,hash(k,v)]));
const same=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
const countryAnchor="  const sheet = SpreadsheetApp\n    .getActiveSpreadsheet()\n    .getSheetByName(sheetName);\n\n  if (!sheet) {\n    throw new Error('Missing sheet: ' + sheetName);\n  }\n\n  const lastRow = sheet.getLastRow();\n  const lastColumn = sheet.getLastColumn();\n\n  if (lastRow < 1 || lastColumn < 1) {\n    return [];\n  }\n\n  const values = sheet\n    .getRange(1, 1, lastRow, lastColumn)\n    .getDisplayValues();";
const countryReplacement="  const book = SpreadsheetApp.getActiveSpreadsheet();\n  let sheet = book.getSheetByName(sheetName);\n  let startRow = 1, startColumn = 1, width;\n  let expectedHeaders;\n  if (!sheet && (sheetName === 'COUNTRIES' || sheetName === 'DAY_OVERRIDES')) {\n    sheet = book.getSheetByName('COUNTRY_DAYS');\n    startRow = 4;\n    startColumn = sheetName === 'COUNTRIES' ? 20 : 27;\n    width = 6;\n    expectedHeaders = sheetName === 'COUNTRIES'\n      ? ['Country','Code','Calendar Year Limit','Rolling 12 Limit','Rule Notes','Enabled']\n      : ['ID','Date','Country Code','Count Override','Reason','Notes'];\n  }\n  if (!sheet) throw new Error('Missing sheet: ' + sheetName);\n  const lastRow = sheet.getLastRow();\n  const lastColumn = width || sheet.getLastColumn();\n  if (lastRow < startRow || lastColumn < 1) {\n    if (expectedHeaders) throw new Error('Missing country section: ' + sheetName);\n    return [];\n  }\n  const values = sheet.getRange(startRow, startColumn, lastRow - startRow + 1, lastColumn).getDisplayValues();\n  if (expectedHeaders && JSON.stringify(values[0]) !== JSON.stringify(expectedHeaders)) {\n    throw new Error('Unexpected country section headers: ' + sheetName);\n  }";
function patchCountry(source){
  if(source.split(countryAnchor).length!==2)throw Error('Private country reader anchor mismatch');
  return source.replace(countryAnchor,countryReplacement);
}
function testCountryReader(source){
  const context=vm.createContext({});
  vm.runInContext(source,context);
  const rules=['Country','Code','Calendar Year Limit','Rolling 12 Limit','Rule Notes','Enabled'];
  const overrides=['ID','Date','Country Code','Count Override','Reason','Notes'];
  const r=[['Example','EX','160','','Rule','TRUE']],o=[['id','2027-01-02','EX','0','Reason','']];
  const blank=Array(6).fill('');
  const tables={COUNTRIES:[rules,...r],DAY_OVERRIDES:[overrides,...o]};
  const calls=[];
  const legacy=name=>({getLastRow:()=>tables[name].length,getLastColumn:()=>6,getRange:(a,b,c,d)=>{calls.push([name,a,b,c,d]);return {getDisplayValues:()=>tables[name]}}});
  let combinedHeaders=rules;
  const combined={getLastRow:()=>7,getLastColumn:()=>32,getRange:(a,b,c,d)=>{calls.push(['combined',a,b,c,d]);return {getDisplayValues:()=>b===20?[combinedHeaders,...r,blank,blank]:[overrides,...o,blank,blank]}}};
  let legacyPresent=true;
  context.SpreadsheetApp={getActiveSpreadsheet:()=>({getSheetByName:name=>name==='COUNTRY_DAYS'?combined:legacyPresent&&tables[name]?legacy(name):null})};
  const read=name=>JSON.stringify(context.readTable_(name));
  const originals=[read('COUNTRIES'),read('DAY_OVERRIDES')];
  assert.deepEqual(calls,[['COUNTRIES',1,1,2,6],['DAY_OVERRIDES',1,1,2,6]]);
  legacyPresent=false;calls.length=0;
  assert.deepEqual([read('COUNTRIES'),read('DAY_OVERRIDES')],originals);
  assert.deepEqual(calls,[['combined',4,20,4,6],['combined',4,27,4,6]]);
  combinedHeaders=['wrong',...rules.slice(1)];assert.throws(()=>read('COUNTRIES'),/Unexpected country section headers/);
  assert.throws(()=>read('EVENTS'),/Missing sheet/);
  console.log('PASS legacy precedence, consolidated country display-value parity, isolation and header guard');
}
function publicParity(){
  assert.equal(recipe.version,30);assert.equal(recipe.targetVersion,31);
  const actual=[];function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(e.name.startsWith('.')||e.name==='node_modules')continue;const f=path.join(dir,e.name);if(e.isDirectory())walk(f);else if(e.name.endsWith('.gs'))actual.push(f);}}
  walk('.');assert.deepEqual(actual.sort(),Object.values(recipe.publicFiles).sort(),'Unmapped public Apps Script source');
  const files={};for(const [k,p]of Object.entries(recipe.publicFiles)){files[k]=fs.readFileSync(p,'utf8');assert.equal(hash(k,files[k]),recipe.target[k],'Public source hash mismatch: '+k);new vm.Script(files[k]);}
  for(const k of Object.keys(recipe.baseline))if(!Object.hasOwn(files,k)&&k!=='Code')assert.equal(recipe.target[k],recipe.baseline[k],'Other private source must remain unchanged');
  console.log('PASS all '+actual.length+' public .gs files match reviewed Version 31 hashes; manifest unchanged');return files;
}
function patch(files){if(!same(hashes(files),recipe.baseline))throw Error('Live Version 30 baseline hash mismatch');const candidate={...files,...publicParity(),Code:patchCountry(files.Code)};if(!same(hashes(candidate),recipe.target))throw Error('Candidate target hash mismatch');return candidate;}
function deployment(out,id){const lines=out.split(/\r?\n/).map(x=>x.trim()).filter(x=>x.startsWith('- '+id+' @')||x.startsWith(id+' @'));if(lines.length!==1)throw Error('Existing deployment not uniquely identified');const m=lines[0].match(/@(\d+)(?:\s|$)/);if(!m||Number(m[1])<1)throw Error('No numeric deployment version');return Number(m[1]);}
function read(dir){const files={},paths={};for(const e of fs.readdirSync(dir,{withFileTypes:true}).filter(e=>!e.name.startsWith('.'))){const m=e.name.match(/^(Code|NotesSync|CalendarSync|PlanSync|FlightLegs|FlightHardening|VisitList|Notebook)\.(?:gs|js)$|^(appsscript)\.json$/),k=m&&(m[1]||m[2]);if(!e.isFile()||!k||Object.hasOwn(files,k))throw Error('Unexpected or duplicate installed file');files[k]=fs.readFileSync(path.join(dir,e.name),'utf8');paths[k]=e.name;}if(!Object.keys(recipe.baseline).every(k=>Object.hasOwn(files,k)))throw Error('Missing installed file');return {files,paths};}
function testCandidate(files){
  assert(!/\b(?:formatDate|getSpreadsheetTimeZone|getScriptTimeZone)\s*\(/.test(files.Code),'Private Code date/time call-site review required');
  assert.equal(JSON.parse(files.appsscript).timeZone,'America/New_York','Unexpected script timezone');
  const source=Object.entries(files).filter(([k])=>k!=='appsscript').map(([k,v])=>v).join('\n;\n');new vm.Script(source);
  const counts={};for(const m of source.matchAll(/^function\s+([A-Za-z_$][\w$]*)\s*\(/gm))counts[m[1]]=(counts[m[1]]||0)+1;assert(Object.values(counts).every(n=>n===1),'Duplicate top-level function');
  const tests=require('../tests/phase29-backend.cjs');testCountryReader(files.Code);tests.testRouters(source);tests.testNotebook(source);tests.testVisit(source);tests.testPlanEventFlight(source);console.log('PASS exact staged combined source syntax, routing, authorization and write regressions');
}
function selfTest(){publicParity();assert.notEqual(recipe.baseline.Code,recipe.target.Code);assert.throws(()=>patchCountry('missing anchor'));assert.throws(()=>patchCountry(countryAnchor+countryAnchor));assert.equal(patchCountry(countryAnchor),countryReplacement);assert.equal(recipe.baseline.appsscript,recipe.target.appsscript);assert.equal(deployment('- AKfyabc @28 - release','AKfyabc'),28);assert.throws(()=>deployment('- AKfyother @28','AKfyabc'));assert.throws(()=>patch({Code:'wrong'}));assert.equal(hash('Code','x\r\n'),hash('Code','x'));assert.equal(hash('appsscript','{"a":1,"b":2}'),hash('appsscript','{"b":2,"a":1}'));console.log('PASS deployment identity, exact baseline and normalization');}
function run(cmd,args,cwd,env){const p=spawnSync(cmd,args,{cwd,env,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});if(p.error||p.status!==0)throw Error('Command failed: '+cmd+' '+args[0]);return p.stdout;}
function main(){
  if(process.argv.includes('--self-test')){selfTest();return;}
  if(process.argv.includes('--local-baseline')){const d=process.argv[process.argv.indexOf('--local-baseline')+1];const files=patch(read(d).files);testCandidate(files);console.log('PASS local exact Version 30 reconstruction → reviewed Version 31');return;}
  const {SCRIPT_ID,DEPLOYMENT_ID,CLASPRC_JSON,GITHUB_SHA,DEPLOY_ENABLED,RELEASE_MODE,APPROVED_MAIN}=process.env;
  if(DEPLOY_ENABLED==='true')throw Error('Automatic deployment disabled; use explicit approved install then existing deployment UI');
  if(!RELEASE_MODE){publicParity();console.log('No write mode selected');return;}
  if(!['inspect','install-editor','verify-selected'].includes(RELEASE_MODE)||APPROVED_MAIN!==GITHUB_SHA||!/^[a-f0-9]{40}$/.test(GITHUB_SHA||''))throw Error('Invalid or unapproved exact main');
  if(!CLASPRC_JSON||!SCRIPT_ID||!DEPLOYMENT_ID||!/^[A-Za-z0-9_-]+$/.test(SCRIPT_ID)||!/^AKfy[A-Za-z0-9_-]+$/.test(DEPLOYMENT_ID))throw Error('Missing required private configuration');JSON.parse(CLASPRC_JSON);
  const root=process.cwd(),env={...process.env};delete env.CLASPRC_JSON;delete env.SCRIPT_ID;delete env.DEPLOYMENT_ID;
  if(!fs.readFileSync('app.js','utf8').includes('/s/'+DEPLOYMENT_ID+'/exec'))throw Error('Deployment does not match frontend');
  const git=(...args)=>run('git',args,root,env).trim();const checkMain=()=>{if(git('rev-parse','HEAD')!==GITHUB_SHA||git('ls-remote','origin','refs/heads/main').split(/\s+/)[0]!==GITHUB_SHA)throw Error('Not exact current main');};
  checkMain();publicParity();const dir=fs.mkdtempSync(path.join(os.tmpdir(),'travel-clasp-v31-')),cred=path.join(os.homedir(),'.clasprc.json');let created=false;
  try{
    fs.writeFileSync(cred,CLASPRC_JSON,{mode:0o600,flag:'wx'});created=true;
    const project=label=>{const d=path.join(dir,label);fs.mkdirSync(d,{mode:0o700});fs.writeFileSync(path.join(d,'.clasp.json'),JSON.stringify({scriptId:SCRIPT_ID}),{mode:0o600});return d;};
    const clasp=(cwd,...args)=>run('clasp',args,cwd,env),live=project('live'),old=project('selected');const readMeta=()=>deployment(clasp(live,'list-deployments'),DEPLOYMENT_ID);
    const before=readMeta();clasp(live,'pull');clasp(old,'pull','--versionNumber',String(before));const cur=read(live),published=read(old),current=hashes(cur.files);
    if(readMeta()!==before)throw Error('Deployment changed during inspection');
    if(RELEASE_MODE==='verify-selected'){
      if(before!==recipe.targetVersion||!same(current,recipe.target)||!same(hashes(published.files),recipe.target))throw Error('Selected Version 31 source mismatch');
      for(const [k,v]of Object.entries(current))console.log(k+' verified='+v);console.log('Verified existing deployment Version '+before+'; selected and installed hashes equal; no writes');return;
    }
    if(before!==recipe.version||!same(current,recipe.baseline)||!same(hashes(published.files),recipe.baseline))throw Error('Version 30 installed/selected source baseline mismatch; no push');
    const candidate=patch(cur.files);testCandidate(candidate);checkMain();
    if(RELEASE_MODE==='inspect'){console.log('PASS authenticated staged Version 31; no writes');return;}
    // This mode is expressly dispatched only after exact-head auditor approval,
    // old client writes are quiescent, and the disposable-copy runtime tests pass.
    const stage=project('stage');for(const [k,v]of Object.entries(candidate))fs.writeFileSync(path.join(stage,cur.paths[k]),v);
    const refresh=project('prepush');clasp(refresh,'pull');if(!same(hashes(read(refresh).files),recipe.baseline)||readMeta()!==recipe.version)throw Error('Live source changed before install');checkMain();
    clasp(stage,'push','--force');const verify=project('verify');clasp(verify,'pull');if(!same(hashes(read(verify).files),recipe.target)||readMeta()!==recipe.version)throw Error('Editor install readback mismatch; stop, inspect before retry');
    console.log('Editor source installed and verified. Existing deployment remains Version 30. Use Manage deployments → existing deployment → New version only after approval.');
  }finally{if(created)fs.rmSync(cred,{force:true});fs.rmSync(dir,{recursive:true,force:true});}
}
try{main();}catch(e){console.error('Release stopped: '+(e instanceof SyntaxError?'Invalid configuration or staged syntax':e.message));process.exitCode=1;}
