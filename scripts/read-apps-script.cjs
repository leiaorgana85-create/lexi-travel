'use strict';
// Read-only bootstrap. Never emit credentials, private source, provider errors or artifacts.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const recipe=JSON.parse(fs.readFileSync('scripts/travel-backend-release.json','utf8'));
const names={...Object.fromEntries(Object.keys(recipe.baseline).map(k=>[k,null])),...recipe.publicFiles};
function canon(k,s){if(k==='appsscript'){const sort=x=>Array.isArray(x)?x.map(sort):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x;return JSON.stringify(sort(JSON.parse(s)));}return s.replace(/\r\n/g,'\n').replace(/\n$/,'');}
const digest=(k,s)=>crypto.createHash('sha256').update(canon(k,s)).digest('hex');
function deployment(out,id){const lines=out.split(/\r?\n/).map(x=>x.trim()).filter(x=>x.startsWith('- '+id+' @')||x.startsWith(id+' @'));if(lines.length!==1)throw Error('Existing deployment not uniquely identified');const m=lines[0].match(/@(\d+)(?:\s|$)/);if(!m||Number(m[1])<1)throw Error('No numeric deployment version');return Number(m[1]);}
function read(dir){const result={};for(const e of fs.readdirSync(dir,{withFileTypes:true}).filter(e=>!e.name.startsWith('.'))){const m=e.name.match(/^(Code|NotesSync|CalendarSync|PlanSync|FlightLegs|FlightHardening|VisitList|Notebook)\.(?:gs|js)$|^(appsscript)\.json$/),k=m&&(m[1]||m[2]);if(!e.isFile()||!k||Object.hasOwn(result,k))throw Error('Unknown or duplicate remote project file; reconcile privately');result[k]=fs.readFileSync(path.join(dir,e.name),'utf8');}if(!Object.keys(names).every(k=>Object.hasOwn(result,k)))throw Error('Missing remote project file');return result;}
function gate(e){if(!e.CLASPRC_JSON||!e.SCRIPT_ID||!e.DEPLOYMENT_ID)throw Error('Required repository secret missing');if(!/^[A-Za-z0-9_-]+$/.test(e.SCRIPT_ID)||!/^AKfy[A-Za-z0-9_-]+$/.test(e.DEPLOYMENT_ID))throw Error('Invalid project identifier');let j;try{j=JSON.parse(e.CLASPRC_JSON)}catch(_){throw Error('Invalid credentials JSON')}const t=j.tokens?.default;if(!t||!t.client_id||!t.client_secret||!t.refresh_token)throw Error('Required clasp credential fields missing');}
// Inspect only known schema-related call shapes in the already authenticated
// private module. Never print source fragments, literal values or error details.
function countryReadContract(source){
  const known=['COUNTRIES','DAY_OVERRIDES','COUNTRY_DAYS_HISTORY','AIRPORT_TZ','VISIT_LIST'];
  const report={};
  for(const name of known){
    const literal=new RegExp("['\"]"+name+"['\"]","g");
    const call=new RegExp("\\breadTable_\\s*\\(\\s*['\"]"+name+"['\"]\\s*\\)","g");
    const lookup=new RegExp("\\bgetSheetByName\\s*\\(\\s*['\"]"+name+"['\"]\\s*\\)","g");
    report[name]={literals:(source.match(literal)||[]).length,readCalls:(source.match(call)||[]).length,directSheetLookups:(source.match(lookup)||[]).length};
  }
  const head=source.match(/^function\s+readTable_\s*\(\s*([A-Za-z_$][\w$]*)\s*\)\s*\{/m);
  const body=head?source.slice(head.index+head[0].length).split(/^function\s+/m)[0]:'';
  // The report describes generic reader structure, not its implementation text.
  return {tables:report,oneArgumentReader:!!head,
    dataRangeValueCalls:(body.match(/\.getDataRange\(\)\.getValues\(\)/g)||[]).length,
    dataRangeDisplayCalls:(body.match(/\.getDataRange\(\)\.getDisplayValues\(\)/g)||[]).length,
    explicitRangeCalls:(body.match(/\.getRange\(/g)||[]).length,
    nativeDateHandling:/instanceof\s+Date/.test(body),
    formatterCalls:(body.match(/\btravelFormatDate_\s*\(/g)||[]).length,
    filtersBlankRows:/\.filter\s*\(/.test(body)};
}
function selfTest(){const sample=countryReadContract("function readTable_(name) { return sh.getDataRange().getValues(); }\nfunction x(){return readTable_('COUNTRIES');}");assert.equal(sample.tables.COUNTRIES.readCalls,1);assert.equal(sample.dataRangeValueCalls,1);assert.throws(()=>gate({}));assert.throws(()=>gate({CLASPRC_JSON:'{}',SCRIPT_ID:'abc',DEPLOYMENT_ID:'AKfyabc'}));gate({CLASPRC_JSON:JSON.stringify({tokens:{default:{client_id:'x',client_secret:'x',refresh_token:'x'}}}),SCRIPT_ID:'abc',DEPLOYMENT_ID:'AKfyabc'});assert.equal(deployment('- AKfyabc @3 - release','AKfyabc'),3);assert.throws(()=>deployment('- AKfyother @3','AKfyabc'));assert.equal(digest('Code','x\r\n'),digest('Code','x'));assert.equal(digest('appsscript','{"y":2,"x":1}'),digest('appsscript','{"x":1,"y":2}'));const dir=fs.mkdtempSync(path.join(os.tmpdir(),'read-only-test-'));try{for(const k of Object.keys(names))fs.writeFileSync(path.join(dir,k+(k==='appsscript'?'.json':'.js')),k==='appsscript'?'{}':'fixture');assert.equal(Object.keys(read(dir)).length,9);fs.writeFileSync(path.join(dir,'Unknown.js'),'fixture');assert.throws(()=>read(dir));}finally{fs.rmSync(dir,{recursive:true,force:true});}console.log('PASS: credential structure, deployment identity, normalization, complete inventory and unknown-file refusal');}
function main(){if(process.argv.includes('--self-test')){selfTest();return;}gate(process.env);const {SCRIPT_ID,DEPLOYMENT_ID,CLASPRC_JSON}=process.env;
const frontend=fs.readFileSync('app.js','utf8');if(!frontend.includes('/s/'+DEPLOYMENT_ID+'/exec'))throw Error('Selected deployment does not match current frontend endpoint');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'travel-clasp-read-'));const cred=path.join(os.homedir(),'.clasprc.json');let created=false;
try{fs.writeFileSync(cred,CLASPRC_JSON,{mode:0o600,flag:'wx'});created=true;
const project=label=>{const d=path.join(dir,label);fs.mkdirSync(d,{mode:0o700});fs.writeFileSync(path.join(d,'.clasp.json'),JSON.stringify({scriptId:SCRIPT_ID}),{mode:0o600});return d;};
const clasp=(cwd,...args)=>{const env={...process.env};delete env.CLASPRC_JSON;delete env.SCRIPT_ID;delete env.DEPLOYMENT_ID;const p=spawnSync('clasp',args,{cwd,env,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});if(p.error||p.status!==0)throw Error('Read-only clasp '+args[0]+' failed; check credential access');return p.stdout;};
const editor=project('editor'),published=project('deployed');const version=deployment(clasp(editor,'list-deployments'),DEPLOYMENT_ID);clasp(editor,'pull');clasp(published,'pull','--versionNumber',String(version));const a=read(editor),b=read(published);
if(deployment(clasp(editor,'list-deployments'),DEPLOYMENT_ID)!==version)throw Error('Deployment changed during read; no baseline established');
console.log('Authenticated existing deployment Version '+version+'; current frontend endpoint matches.');
let parity=true;
for(const [k,p] of Object.entries(names)){const ea=digest(k,a[k]),eb=digest(k,b[k]);if(ea!==eb)parity=false;console.log(k+' editor='+ea+' deployed='+eb+' repo='+(p&&fs.existsSync(p)?digest(k,fs.readFileSync(p,'utf8')):'not mapped'));}
console.log('Editor/deployed parity: '+(parity?'PASS':'MISMATCH — reconcile before any push'));
if(parity){const expected=recipe.targetVersion===version?recipe.target:recipe.version===version?recipe.baseline:null;if(!expected||Object.keys(expected).some(k=>digest(k,a[k])!==expected[k]))throw Error('Source differs from reviewed baseline; contract inspection refused');console.log('Country/retired-sheet read contract: '+JSON.stringify(countryReadContract(a.Code)));}
console.log('READ ONLY COMPLETE. No Apps Script or Sheet writes.');
if(!parity)process.exitCode=1;
}finally{if(created)fs.rmSync(cred,{force:true});fs.rmSync(dir,{recursive:true,force:true});}}
try{main();}catch(e){console.error('Read-only inspection stopped: '+(e instanceof SyntaxError?'Invalid source manifest':e.message));process.exitCode=1;}
