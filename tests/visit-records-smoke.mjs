import fs from 'node:fs';import assert from 'node:assert/strict';
const {Window}=await import(process.env.HAPPY_DOM_MODULE||'happy-dom');
const root=new URL('../',import.meta.url).pathname,read=f=>fs.readFileSync(root+f,'utf8');
const api=read('app.js').match(/const API_URL = '([^']+)'/)[1],cache='lexiTravelOfflineReadsV1',legacy='lexiTravelVisitRecordsV2';
const items=[{id:'city-a',city:'Example City',country:'Example Country',continent:'Example Region',status:'Visited',returnStatus:'Yes',category:'Overview',notes:'Literal <script>fixture</script>\nSecond line'},{id:'city-b',city:'Example City',country:'Example Country',continent:'',status:'',returnStatus:'',category:'Food',notes:'Another reference'},{id:'city-c',city:'Other City',country:'Example Country',continent:'',status:'Planned',returnStatus:'',category:'Overview',notes:'Different city'}];
const wins=[],calls=[];let online=true,fail=false,bad=false;const turn=()=>new Promise(r=>setTimeout(r,40));
function fingerprint(k){let h=2166136261;for(const ch of k){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return (h>>>0).toString(16)}
function fixture(saved,old,key='fixture'){
 const w=new Window({url:'https://fixture.test/lexi-travel/',settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});wins.push(w);
 w.document.write(read('index.html').replace(/<script[^>]*>[\s\S]*?<\/script>/g,''));w.document.getElementById('calendarView').classList.remove('active');w.document.getElementById('visitView').classList.add('active');w.localStorage.setItem('lexiTravelApiKey',key);if(saved)w.localStorage.setItem(cache,saved);if(old)w.localStorage.setItem(legacy,old);
 Object.defineProperty(w.navigator,'onLine',{configurable:true,get:()=>online});
 w.fetch=async(input,init)=>{assert.equal(input,api);assert.equal(init.method,'POST');const p=new URLSearchParams(init.body);assert.equal(p.get('action'),'citylist');calls.push(p.get('key'));if(!online||fail)throw Error('Synthetic transport error');return new w.Response(JSON.stringify({ok:true,version:1,items:bad?[items[0],items[0]]:items}),{status:200});};
 w.eval(read('offline.js'));w.eval(read('travel-sync-status.js'));w.eval("const KEY_STORAGE='lexiTravelApiKey',API_URL="+JSON.stringify(api)+";"+read('visit-list.js'));return w;
}
try{
 const old=JSON.stringify({account:fingerprint('fixture'),items:[],pending:{'visit-old-1234':{item:{id:'visit-old-1234',place:'Pending recovery'}}}});
 const w=fixture(null,old);await turn();assert.equal(calls.length,1);assert.equal(w.document.querySelectorAll('.city-group').length,2);assert.equal(w.document.querySelectorAll('.city-record').length,3);assert.equal(w.document.querySelector('#visitView script'),null);assert.equal(w.document.querySelector('.city-notes').textContent,items[0].notes);assert.equal(w.document.querySelector('#visitEditor,#visitForm,#visitAddBtn'),null);
 w.document.querySelector('.city-group').open=true;await w.lexiVisitRefresh();assert(w.document.querySelector('.city-group').open);assert.equal(w.localStorage.getItem(legacy),old);assert.equal(w.document.querySelector('#travelSyncStatus').textContent,'Recovery needed');
 const saved=w.localStorage.getItem(cache);assert(saved);online=false;
 const reopened=fixture(saved,old);assert.equal(reopened.document.querySelectorAll('.city-record').length,3,'cold cached city read');await turn();assert.match(reopened.document.querySelector('#visitStatus').textContent,/saved city notes/);assert.equal(reopened.localStorage.getItem(legacy),old);
 const other=fixture(saved,null,'other');await turn();assert.equal(other.document.querySelectorAll('.city-record').length,0,'different account must not read cached private data');
 online=true;fail=true;await reopened.lexiVisitRefresh();assert.equal(reopened.document.querySelectorAll('.city-record').length,3);fail=false;bad=true;await reopened.lexiVisitRefresh();assert.equal(reopened.document.querySelectorAll('.city-record').length,3,'invalid duplicate response does not replace visible rows');
 assert(calls.every(k=>k==='fixture'));console.log('PASS city grouping, literal display, no place editor/writes, cached restart, account isolation, stale recovery preserved');
}finally{for(const w of wins)await w.happyDOM.close()}
