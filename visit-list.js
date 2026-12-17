(() => {
  'use strict';
  const tab=document.querySelector('.tab[data-view="visitView"]'),view=document.getElementById('visitView'),body=document.getElementById('visitListBody'),status=document.getElementById('visitStatus');
  if(!tab||!view||!body||!status)return;
  const key=()=>localStorage.getItem(KEY_STORAGE)||'';
  let owner='',items=null,savedAt=0,flight=null,rendered='';
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
  function message(text){rendered='';body.replaceChildren(el('p','city-message',text));}
  function valid(data){return data?.ok===true&&data.version===1&&Array.isArray(data.items)&&data.items.every(i=>i&&typeof i.id==='string'&&i.id&&['city','country','continent','status','returnStatus','category','notes'].every(k=>typeof i[k]==='string'))&&new Set(data.items.map(i=>i.id)).size===data.items.length;}
  function notice(text){status.textContent=text;status.hidden=!text;status.setAttribute('aria-hidden',String(!text));}
  function ensureAccount(){
    const k=key();if(k===owner)return;
    owner=k;items=null;savedAt=0;flight=null;rendered='';body.replaceChildren();notice('');
    const cached=window.lexiTravelReadCachedCityList?.(k);
    if(valid(cached)){items=cached.items;render();}
  }
  function render(){
    if(!view.classList.contains('active'))return;
    if(items===null){message(owner?'Loading city notes…':'Open Settings and connect Travel first.');return;}
    if(!items.length){message('No city notes yet.');return;}
    const signature=JSON.stringify(items);if(signature===rendered&&body.querySelector('.city-group'))return;rendered=signature;
    const groups=new Map();
    for(const i of items){const k=JSON.stringify([i.city,i.country]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i);}
    const sections=[];
    for(const rows of groups.values()){
      const first=rows[0],section=el('details','city-group'),heading=el('summary','city-heading',[first.city,first.country].filter(Boolean).join(' · '));
      section.append(heading);
      for(const i of rows){
        const card=el('article','city-record');card.dataset.id=i.id;
        if(i.category)card.append(el('h3','city-category',i.category));
        const meta=[i.continent,i.status,i.returnStatus?'Return: '+i.returnStatus:''].filter(Boolean).join(' · ');
        if(meta)card.append(el('div','city-meta',meta));
        if(i.notes)card.append(el('div','city-notes',i.notes));
        section.append(card);
      }
      sections.push(section);
    }
    // Preserve expanded cities across background refresh.
    const expanded=new Set([...body.querySelectorAll('.city-group[open] .city-heading')].map(n=>n.textContent));
    body.replaceChildren(...sections);
    for(const section of sections)if(expanded.has(section.querySelector('summary').textContent))section.open=true;
  }
  async function load(force=false){
    ensureAccount();if(!view.classList.contains('active')||!owner){render();return;}
    render();
    if(flight||(!force&&savedAt&&Date.now()-savedAt<60000))return flight;
    const started=owner;
    const task=(async()=>{
      try{
        const response=await fetch(API_URL,{method:'POST',body:new URLSearchParams({key:started,action:'citylist'}),cache:'no-store',redirect:'follow'});
        const data=await response.json();
        if(!response.ok||!valid(data))throw Error('City reference unavailable');
        if(key()!==started||owner!==started)return;
        const changed=JSON.stringify(items)!==JSON.stringify(data.items);
        items=data.items;savedAt=data.__lexiOffline?0:Date.now();
        if(changed||!body.querySelector('.city-group'))render();
        notice(data.__lexiOffline?'Offline · saved city notes':'');
      }catch(_){
        if(key()!==started||owner!==started)return;
        if(items!==null){render();notice('Showing saved city notes · refresh unavailable');}
        else{message('City notes unavailable. Tap refresh to retry.');notice('');}
      }
    })();
    flight=task;try{await task;}finally{if(flight===task)flight=null;}
  }
  window.lexiVisitRefresh=()=>load(true);
  tab.addEventListener('click',()=>void load());
  window.addEventListener('online',()=>void load(true));
  window.addEventListener('pageshow',()=>void load());
  window.addEventListener('focus',()=>void load());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void load();});
  window.addEventListener('storage',()=>{ensureAccount();void load();});
  document.getElementById('saveKeyBtn')?.addEventListener('click',()=>{setTimeout(()=>{ensureAccount();void load();},0);});
  ensureAccount();if(view.classList.contains('active'))void load();
})();
