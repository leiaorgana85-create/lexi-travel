import fs from 'node:fs';import assert from 'node:assert/strict';import http from 'node:http';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{webkit,chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=new URL('../',import.meta.url).pathname;
const html=fs.readFileSync(root+'index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,m=>/src="(?:notebook\/|notebook-host\.js)/.test(m)?m:'');
const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;if(p==='/'){res.setHeader('Content-Type','text/html');return res.end(html)}const file=root+p.slice(1);if(!file.startsWith(root)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end()}res.setHeader('Content-Type',p.endsWith('.css')?'text/css':p.endsWith('.js')?'application/javascript':'application/octet-stream');res.end(fs.readFileSync(file));});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port+'/';
let browser;
try{
for(const [name,engine]of [['WebKit',webkit],['Chromium',chromium]]){
 browser=await engine.launch({headless:true});const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const now=new Date().toISOString();const note={ID:'fixture-note',Title:'Fixture',Body:Array.from({length:90},(_,i)=>i%3===0?'[ ] Item '+i:i%3===1?'Ordinary line '+i:'https://example.com').join('\n'),Pinned:false,Locked:false,Archived:false,'Updated At':now,'Created At':now};
 await page.addInitScript(({note})=>{localStorage.setItem('lexiTravelApiKey','fixture');window.fetch=async(input,init={})=>{const u=new URL(String(input),location.href);const action=u.searchParams.get('action');return new Response(JSON.stringify(action==='data'?{ok:true,notes:[{ID:'thyroid-labs',Category:'read-only',Body:JSON.stringify({blocks:[{type:'schedule',columns:['A','B','C','D','E'],rows:[['1','2','3','4','5']]}]})}]}:{ok:true,notes:[note],deletedIds:[],pinConfigured:false}),{status:200,headers:{'Content-Type':'application/json'}})}} ,{note});
 await page.goto(url);await page.evaluate(()=>{document.querySelector('#calendarView').classList.remove('active');document.querySelector('#notesView').classList.add('active')});await page.locator('#notesList .note-main').first().waitFor();
 const nav=()=>page.locator('.tabbar').boundingBox();
 const open=async()=>{await page.locator('#notesList .note-main').first().click();await page.locator('#readBody').waitFor({state:'visible'});};
 await open();const a=await nav();const style=await page.evaluate(()=>{const q=s=>getComputedStyle(document.querySelector(s));return {position:q('.tabbar').position,body:q('#readBody').fontSize,title:q('#readTitle').fontSize,check:q('.check-toggle').height,nested:q('#noteView').overflowY,surface:q('.notebook-surface').overflowY,scroll:document.querySelector('#notesView').scrollHeight-document.querySelector('#notesView').clientHeight}});
 assert.equal(style.position,'fixed',name);assert.equal(style.body,'13px');assert.equal(style.title,'18px');assert.equal(style.check,'22px');assert.equal(style.nested,'visible');assert.equal(style.surface,'visible');assert(style.scroll>500);
 await page.locator('#notesView').evaluate(e=>e.scrollTop=500);await page.waitForTimeout(100);const b=await nav();assert(Math.abs(a.y-b.y)<1,name+' nav moved');assert.equal(await page.evaluate(()=>window.scrollY),0);await page.locator('#notesView').evaluate(e=>e.scrollTop=0);
 const swipe=async(selector,real)=>{const box=await page.locator(selector).first().boundingBox();assert(box,selector);const x=Math.max(15,Math.min(box.x+Math.min(box.width/2,45),250)),y=box.y+box.height/2;
 if(real){const cdp=await context.newCDPSession(page);const send=async(type,px,py)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:px,y:py,id:1}]});await send('touchStart',x,y);for(let i=1;i<=6;i++){await send('touchMove',x+15*i,y+2);await page.waitForTimeout(18)}await send('touchEnd',x+90,y+2);await cdp.detach();}
 else await page.locator(selector).first().evaluate((el,{x,y})=>{for(const [type,dx,dy]of [['touchstart',0,0],['touchmove',3,10],['touchmove',25,10],['touchmove',65,11],['touchend',85,11]]){const t={identifier:1,target:el,clientX:x+dx,clientY:y+dy};const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:type==='touchend'?[]:[t]},changedTouches:{value:[t]}});el.dispatchEvent(e);}},{x,y});
 await page.locator('#listView').waitFor({state:'visible',timeout:2000});};
 for(const selector of ['.check-toggle','.read-line:nth-child(2)','.read-line a','#readTitle']){await swipe(selector,name==='Chromium');await open();}
 await page.locator('#backBtn').click();await page.locator('#listView').waitFor({state:'visible',timeout:2000});await page.locator('#notesList .note-main').filter({hasText:'Thyroid Labs'}).click();await page.locator('#linkedNoteBody table').waitFor();assert.equal(await page.locator('#linkedNoteBody').evaluate(e=>getComputedStyle(e).fontSize),'13px');assert.equal(await page.locator('#linkedNoteBody td').first().evaluate(e=>getComputedStyle(e).fontSize),'12px');
 assert.deepEqual(errors,[]);console.log('PASS '+name+' mobile viewport: fixed navigation, independent scrolling, compact ordinary notes, unchanged linked lab sizes, '+(name==='Chromium'?'native touch':'browser-dispatched touch')+' swipes');
 await browser.close();browser=null;
}
}finally{if(browser)await browser.close();server.close();}
