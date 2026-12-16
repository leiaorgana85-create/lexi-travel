import fs from 'node:fs';import assert from 'node:assert/strict';import http from 'node:http';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{webkit,chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=new URL('../',import.meta.url).pathname;
const html=fs.readFileSync(root+'index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,m=>/src="(?:notebook\/|notebook-host\.js|travel-sync-status\.js|visit-list\.js|compact-select\.js)/.test(m)?m:'');
const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;if(p==='/'){res.setHeader('Content-Type','text/html');return res.end(html)}const file=root+p.slice(1);if(!file.startsWith(root)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end()}res.setHeader('Content-Type',p.endsWith('.css')?'text/css':p.endsWith('.js')?'application/javascript':'application/octet-stream');res.end(fs.readFileSync(file));});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port+'/';
let browser;
try{
for(const [name,engine]of [['WebKit',webkit],['Chromium',chromium]]){
 browser=await engine.launch({headless:true});const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const now=new Date().toISOString();const note={ID:'fixture-note',Title:'Fixture',Body:Array.from({length:90},(_,i)=>i%3===0?'[ ] Item '+i:i%3===1?'Ordinary line '+i:'https://example.com').join('\n'),Pinned:false,Locked:false,Archived:false,'Updated At':now,'Created At':now};
 await page.addInitScript(({note})=>{localStorage.setItem('lexiTravelApiKey','fixture');window.KEY_STORAGE='lexiTravelApiKey';window.API_URL='https://fixture.test/api';window.fetch=async(input,init={})=>{const u=new URL(String(input),location.href);const action=u.searchParams.get('action')||new URLSearchParams(init.body||'').get('action');if(action==='visitRecordList')return new Response(JSON.stringify({ok:true,version:2,items:[{id:'visit-fixture-1234',place:'Fixture visit',purpose:'Fixture details',source:'https://example.com/fixture',visited:false,plannedDate:''}]}),{status:200,headers:{'Content-Type':'application/json'}});return new Response(JSON.stringify(action==='data'?{ok:true,notes:[{ID:'thyroid-labs',Category:'read-only',Body:JSON.stringify({blocks:[{type:'schedule',columns:['A','B','C','D','E'],rows:[['1','2','3','4','5']]}]})}]}:{ok:true,notes:[note],deletedIds:[],pinConfigured:false}),{status:200,headers:{'Content-Type':'application/json'}})}} ,{note});
 await page.goto(url);await page.evaluate(()=>{document.querySelector('#calendarView').classList.remove('active');document.querySelector('#notesView').classList.add('active')});await page.locator('#notesList .note-main').first().waitFor();
 assert.equal(await page.locator('#notesList .note-title').first().evaluate(e=>getComputedStyle(e).fontSize),'15px');
 const nav=()=>page.locator('.tabbar').boundingBox();
 const open=async()=>{await page.locator('#notesList .note-main').first().click();await page.locator('#readBody').waitFor({state:'visible'});};
 await open();const a=await nav();const style=await page.evaluate(()=>{const q=s=>getComputedStyle(document.querySelector(s));return {position:q('.tabbar').position,body:q('#readBody').fontSize,title:q('#readTitle').fontSize,check:q('.check-toggle').height,nested:q('#noteView').overflowY,surface:q('.notebook-surface').overflowY,scroll:document.querySelector('#notesView').scrollHeight-document.querySelector('#notesView').clientHeight}});
 assert.equal(style.position,'fixed',name);assert.equal(style.body,'15px');assert.equal(style.title,'18px');assert.equal(style.check,'22px');assert.equal(style.nested,'visible');assert.equal(style.surface,'visible');assert(style.scroll>500);
 await page.locator('#notesView').evaluate(e=>e.scrollTop=500);await page.waitForTimeout(100);const b=await nav();assert(Math.abs(a.y-b.y)<1,name+' nav moved');assert.equal(await page.evaluate(()=>window.scrollY),0);await page.locator('#notesView').evaluate(e=>e.scrollTop=0);
 const swipe=async(selector,real)=>{const box=await page.locator(selector).first().boundingBox();assert(box,selector);const x=Math.max(15,Math.min(box.x+Math.min(box.width/2,45),250)),y=box.y+box.height/2;
 if(real){const cdp=await context.newCDPSession(page);const send=async(type,px,py)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:px,y:py,id:1}]});await send('touchStart',x,y);for(let i=1;i<=6;i++){await send('touchMove',x+15*i,y+2);await page.waitForTimeout(18)}await send('touchEnd',x+90,y+2);await cdp.detach();}
 else await page.locator(selector).first().evaluate((el,{x,y})=>{for(const [type,dx,dy]of [['touchstart',0,0],['touchmove',3,10],['touchmove',25,10],['touchmove',65,11],['touchend',85,11]]){const t={identifier:1,target:el,clientX:x+dx,clientY:y+dy};const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:type==='touchend'?[]:[t]},changedTouches:{value:[t]}});el.dispatchEvent(e);}},{x,y});
 await page.locator('#listView').waitFor({state:'visible',timeout:2000});};
 for(const selector of ['.check-toggle','.read-line:nth-child(2)','.read-line a','#readTitle']){await swipe(selector,name==='Chromium');await open();}
 // Actual mobile browser layout: a long editor scrolls internally; the outer
 // Notes panel has no extra scrollable blank viewport and navigation stays fixed.
 await page.locator('#editBtn').click();await page.locator('#bodyInput').waitFor({state:'visible'});
 await page.waitForTimeout(80);
 const measure=()=>page.evaluate(()=>{const a=document.querySelector('#notesView'),t=document.querySelector('#bodyInput'),foot=document.querySelector('.edit-footer'),nav=document.querySelector('.tabbar'),edit=document.querySelector('#editMode');const b=t.getBoundingClientRect(),f=foot.getBoundingClientRect(),e=edit.getBoundingClientRect();return {bodyFont:getComputedStyle(t).fontSize,visualFont:parseFloat(getComputedStyle(t).fontSize)*b.width/t.offsetWidth,bodyWithin:Math.abs(b.width-t.parentElement.clientWidth)<2&&Math.abs(b.height-t.parentElement.clientHeight)<2,titleFont:getComputedStyle(document.querySelector('#titleInput')).fontSize,outerOverflow:getComputedStyle(a).overflowY,outerRange:a.scrollHeight-a.clientHeight,innerRange:t.scrollHeight-t.clientHeight,editorHeight:e.height,bodyHeight:b.height,bottomGap:e.bottom-b.bottom,footerHeight:f.height,navY:nav.getBoundingClientRect().y,bodyBottom:b.bottom,navTop:nav.getBoundingClientRect().top}});
 assert.deepEqual(await page.locator('#formatBar [data-tool]').evaluateAll(bs=>bs.map(b=>b.dataset.tool)),['bullet','number','check','outdent','indent','undo','redo']);
 assert.equal(await page.locator('#notesList').evaluate(e=>getComputedStyle(e).rowGap),'8px');
 assert.equal(await page.locator('#noteView').getAttribute('data-text-size'),'15');
 const beforeSizing=await page.locator('#bodyInput').inputValue();
 for(const size of [14,16,18,15]){
   await page.locator('#noteSizeToggle').click();
   await page.locator('#noteSizes [data-size="'+size+'"]').click();
   const m=await measure();
   assert(Math.abs(m.visualFont-size)<.08 && m.bodyWithin,JSON.stringify(m));
   assert.equal(await page.evaluate(()=>localStorage.getItem('lexiTravelNoteTextSize')),String(size));
   assert.equal(await page.locator('#bodyInput').inputValue(),beforeSizing);
   // Measure rendered text after switching modes. Hidden subtrees can retain old computed styles.
   await page.locator('#saveBtn').click();
   await page.locator('#readBody').waitFor({state:'visible'});
   assert.equal(await page.locator('#readBody').evaluate(e=>getComputedStyle(e).fontSize),size+'px');
   await page.locator('#editBtn').click();
   await page.locator('#bodyInput').waitFor({state:'visible'});
 }
 let editor=await measure();assert.equal(editor.bodyFont,'16px');assert(Math.abs(editor.visualFont-15)<.05);assert(editor.bodyWithin,JSON.stringify(editor));assert.equal(editor.titleFont,'18px');assert.equal(editor.outerOverflow,'hidden');assert(editor.outerRange<=2,name+' editor has an extra outer scroll range '+JSON.stringify(editor));assert(editor.innerRange>500);assert(editor.bodyHeight>300);assert(editor.bottomGap<=32,name+' excessive static footer '+JSON.stringify(editor));assert(editor.bodyBottom<=editor.navTop+1);
 await page.locator('#bodyInput').tap();assert(await page.locator('#saveBtn').isVisible());assert.equal(await page.evaluate(()=>window.visualViewport?.scale||1),1);await page.locator('#bodyInput').evaluate(e=>{e.scrollTop=0});await page.waitForTimeout(30);await page.locator('#bodyInput').evaluate(e=>{e.scrollTop=e.scrollHeight});await page.waitForTimeout(50);
 let end=await measure();assert(Math.abs(end.navY-editor.navY)<1);assert(Math.abs(end.bodyHeight-editor.bodyHeight)<1);assert(await page.locator('#bodyInput').evaluate(e=>e.scrollTop>500));
 // Short notes must use the same bounded editor with no scrolling surplus.
 const original=await page.locator('#bodyInput').inputValue();await page.locator('#bodyInput').fill('Short fixture');await page.waitForTimeout(30);const short=await measure();assert(short.outerRange<=2);assert(short.innerRange<=2);assert(short.bottomGap<=32);assert(Math.abs(short.bodyHeight-editor.bodyHeight)<32);await page.locator('#bodyInput').fill(original);
 await page.locator('#saveBtn').click();await page.locator('#readBody').waitFor({state:'visible'});
 assert.equal(await page.locator('#readBody').evaluate(e=>getComputedStyle(e).fontSize),'15px');
 console.log('PASS '+name+' long/short Notes editor, 15px matching content, single bounded scroll area, no extra footer, fixed nav and save');

 await page.locator('#backBtn').click();await page.locator('#listView').waitFor({state:'visible',timeout:2000});await page.locator('#notesList .note-main').filter({hasText:'Thyroid Labs'}).click();await page.locator('#linkedNoteBody table').waitFor();assert.equal(await page.locator('#linkedNoteBody').evaluate(e=>getComputedStyle(e).fontSize),'13px');assert.equal(await page.locator('#linkedNoteBody td').first().evaluate(e=>getComputedStyle(e).fontSize),'12px');
 // Shared header is identical on every tab; all three buttons stay aligned.
 await page.locator('#linkedBackBtn').click();
 const headers=[];
 for(const tab of ['calendarView','countryView','notesView','visitView']){
   await page.evaluate(tab=>{document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===tab));window.lexiTravelSyncStatus.contact(true)},tab);
   await page.waitForTimeout(30);
   headers.push(await page.evaluate(()=>{const q=s=>document.querySelector(s),r=s=>{const b=q(s).getBoundingClientRect();return [b.x,b.y,b.width,b.height]};return ['#travelSyncStatus','#refreshBtn','#todayBtn','#settingsBtn'].map(r)}));
 }
 for(const h of headers){assert(h.every(r=>r[2]>0&&r[3]>0));for(const r of h.slice(1)){assert.equal(r[2],27);assert.equal(r[3],26);assert(Math.abs(r[1]-h[1][1])<1)}assert(h[0][0]<h[1][0]&&h[1][0]<h[2][0]&&h[2][0]<h[3][0]);}
 for(const h of headers.slice(1))for(let i=0;i<4;i++)for(let j=0;j<4;j++)assert(Math.abs(h[i][j]-headers[0][i][j])<=1,name+' header changed between tabs '+JSON.stringify(headers));
 assert.equal(await page.locator('#visitRefreshBtn').count(),0);
 await page.locator('#refreshBtn').click();await page.locator('.visit-place-name').first().waitFor();
 const row=page.locator('.visit-record').first();assert.equal(await row.locator('a[href*="google.com/maps"]').count(),0);assert.equal(await row.locator('.visit-record-details').isVisible(),true);assert.equal(await row.locator('.visit-place-name').evaluate(e=>e.tagName),'BUTTON');assert.equal(await row.locator('.lexi-select-visit').evaluate(e=>e.getBoundingClientRect().height),25);
 const beforeURL=page.url();assert(await row.locator('.visit-record-details').isVisible());assert.equal(await row.locator('.visit-source').count(),1);assert.equal(await row.locator('.visit-source').getAttribute('href'),'https://example.com/fixture');
 await row.locator('.visit-place-name').click();assert.equal(page.url(),beforeURL);await page.locator('#visitForm [name=place]').waitFor({state:'visible'});
 assert.equal(await page.locator('#visitForm [name=place]').evaluate(e=>document.activeElement===e),false,'Edit must not autofocus');
 await page.locator('#visitForm [name=plannedDate]').fill('2026-12-13');
 await page.locator('#visitForm [name=place]').tap();assert.equal(await page.evaluate(()=>window.visualViewport?.scale||1),1);
 const visitLayout=await page.evaluate(()=>{const q=s=>document.querySelector(s),rect=s=>q(s).getBoundingClientRect(),form=rect('#visitForm'),date=rect('#visitForm [name=plannedDate]'),head=rect('.visit-head'),add=rect('#visitAddBtn');return {font:getComputedStyle(q('#visitForm [name=place]')).fontSize,contained:date.left>=form.left-1&&date.right<=form.right+1,addHidden:q('#visitAddBtn').hidden,visibleButtons:[...q('#visitEditor').querySelectorAll('button')].filter(e=>!e.hidden).length,compact:[...q('#visitForm').querySelectorAll('input,textarea')].every(e=>{const b=e.getBoundingClientRect(),w=e.parentElement.getBoundingClientRect();return Math.abs(b.width-w.width)<2&&Math.abs(b.height-w.height)<2&&Math.abs(parseFloat(getComputedStyle(e).fontSize)*b.width/e.offsetWidth-13)<.06}),heading:!!q('#visitEditorTitle'),star:q('#visitForm label').textContent.includes('*'),fields:[...q('#visitForm').querySelectorAll('input,textarea')].map(e=>e.name),sync:q('#travelSyncStatus').getBoundingClientRect().width>0&&q('#travelSyncStatus').closest('.topbar')!==null,duplicate:getComputedStyle(q('#visitStatus')).display!=='none'}});
 assert.equal(visitLayout.font,'16px');assert(visitLayout.contained,JSON.stringify(visitLayout));assert(visitLayout.addHidden&&visitLayout.visibleButtons===3&&visitLayout.compact,JSON.stringify(visitLayout));assert(visitLayout.heading&&!visitLayout.star);assert.deepEqual(visitLayout.fields,['place','purpose','source','plannedDate']);assert(visitLayout.sync&&!visitLayout.duplicate);
 await page.locator('#visitEditorBack').click();assert(await page.locator('#visitAddBtn').isVisible());await page.locator('#visitAddBtn').click();assert.equal(await page.locator('#visitEditor button:visible').count(),2);assert(!await page.locator('#visitAddBtn').isVisible());await page.locator('#visitEditorBack').click();
 console.log('PASS '+name+' visible Visit details, explicit links, compact 25px date selector, 13px visual/16px native controls, two/three form buttons and shared aligned header');
 assert.deepEqual(errors,[]);console.log('PASS '+name+' mobile viewport: fixed navigation, independent scrolling, compact ordinary notes, unchanged linked lab sizes, '+(name==='Chromium'?'native touch':'browser-dispatched touch')+' swipes');
 await browser.close();browser=null;
}
}finally{if(browser)await browser.close();server.close();}
