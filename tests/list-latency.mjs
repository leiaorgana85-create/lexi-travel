import fs from 'node:fs';
import assert from 'node:assert/strict';
const {Window}=await import(process.env.HAPPY_DOM_MODULE || 'happy-dom');
const source=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const API='https://script.google.com/macros/s/AKfycbxeJRgEegJlc7kmtstRJtF0X-b4-0QBk-9dqBpCooDOs4NfPomi4_Kptb0CDSIAqqDw/exec';
const windows=[];
try {
 for(const family of ['visit']) {
  const w=new Window({url:'https://fixture.test/lexi-travel/'});windows.push(w);
  const body='visitListBody',cache='lexiTravelOfflineReadsV1';
  w.document.write(source('index.html').replace(/<script[^>]*>[\s\S]*?<\/script>/g,''));
  const timers=new Map();let id=0,clock=100000,calls=0,release,mode='hold';
  w.testNow=()=>clock;w.setTimeout=(fn,ms)=>{timers.set(++id,{fn,ms});return id};w.clearTimeout=id=>timers.delete(id);w.setInterval=()=>0;
  w.localStorage.setItem('lexiTravelApiKey','synthetic-secret');
  const items=[{id:'city-a',city:'Example City',country:'Example Country',continent:'',status:'',returnStatus:'',category:'Overview',notes:'Fixture'}];
  w.fetch=async()=>{calls++;if(mode==='headers')return new Promise(()=>{});return {status:200,statusText:'OK',ok:true,text:()=>mode==='body'?new Promise(()=>{}):mode==='hold'?new Promise(resolve=>release=()=>resolve(JSON.stringify({ok:true,version:1,items}))):Promise.resolve(JSON.stringify({ok:true,version:1,items}))}};
  w.eval(source('offline.js'));
  w.eval(`const KEY_STORAGE='lexiTravelApiKey',API_URL=${JSON.stringify(API)};`+source('visit-list.js').replaceAll('Date.now()', 'window.testNow()'));
  // The first open shares a single in-flight request.
  w.document.getElementById(family+'View').classList.add('active');
  const tab=w.document.querySelector('.tab[data-view="visitView"]');tab.click();tab.click();await turn();assert.equal(calls,1);
  release();await turn();await turn();assert(w.document.getElementById(body).querySelector('.city-heading'));
  const checkbox=w.document.querySelector('#visitListBody .city-heading');tab.click();await turn();assert.equal(calls,1);assert.equal(w.document.querySelector('#visitListBody .city-heading'),checkbox);
  // Background/resume within freshness window causes no extra traffic.
  w.dispatchEvent(new w.Event('pageshow'));await turn();assert.equal(calls,1);
  // Once stale, a resume revalidates once, retaining visible rows.
  clock+=61000;mode='ok';w.dispatchEvent(new w.Event('pageshow'));w.dispatchEvent(new w.Event('pageshow'));await turn();await turn();assert.equal(calls,2);assert(w.document.querySelector('#visitListBody .city-heading'));
  // A saved snapshot remains visible when the complete network body stalls.
  clock+=61000;mode='body';tab.click();await turn();assert(w.document.querySelector('#visitListBody .city-heading'));assert.equal(calls,3);
  [...timers.values()].find(t=>t.ms===15000).fn();await turn();await turn();
  assert.match(w.document.getElementById(family+'Status').textContent,/saved city notes/i);
  // A fallback is not labelled fresh: the next tap can retry immediately.
  mode='ok';tab.click();await turn();await turn();assert.equal(calls,4);
  assert(Object.values(JSON.parse(w.localStorage.getItem(cache))).some(v=>v.data?.items?.length===1));
  // A new document restores saved rows before any first-launch network response.
  const reopened=new Window({url:'https://fixture.test/lexi-travel/'});windows.push(reopened);
  reopened.document.write(source('index.html').replace(/<script[^>]*>[\s\S]*?<\/script>/g,''));reopened.document.getElementById('visitView').classList.add('active');
  reopened.localStorage.setItem('lexiTravelApiKey','synthetic-secret');
  reopened.localStorage.setItem(cache,w.localStorage.getItem(cache));
  reopened.fetch=async()=>new reopened.Response(JSON.stringify({ok:true,version:1,items}),{status:200});
  reopened.eval(source('offline.js'));
  reopened.eval(`const KEY_STORAGE='lexiTravelApiKey',API_URL=${JSON.stringify(API)};`+source('visit-list.js'));
  assert(reopened.document.querySelector('#visitListBody .city-heading'),'saved rows must exist synchronously on relaunch');
  await turn();
  console.log('PASS '+family+': cold open, repeated taps, warm body coalescing, cached display, fresh/stale resume, timeout fallback, immediate retry');
 }
} finally { for(const w of windows)await w.happyDOM.close() }
