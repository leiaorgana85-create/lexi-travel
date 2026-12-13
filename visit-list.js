(() => {
  'use strict';
  const visitTab=document.querySelector('.tab[data-view="visitView"]'),visitView=document.getElementById('visitView'),visitBody=document.getElementById('visitListBody'),visitStatus=document.getElementById('visitStatus');
  if(!visitTab||!visitView||!visitBody||!visitStatus)return;
  const CACHE_KEY='lexiTravelVisitRecordsV2';
  const editor=document.getElementById('visitEditor'),form=document.getElementById('visitForm'),add=document.getElementById('visitAddBtn'),fields=['place','purpose','source','plannedDate'];
  const input=k=>form?.querySelector('[name="'+k+'"]');
  const key=()=>localStorage.getItem(KEY_STORAGE)||'';
  const account=()=>{let h=2166136261;for(const ch of key()){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return (h>>>0).toString(16)};
  const dateKey=(offset=0)=>{const d=new Date();d.setDate(d.getDate()+offset);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
  const bool=v=>v===true||String(v).toLowerCase()==='true';
  const validId=id=>/^visit-[a-z0-9-]{8,100}$/i.test(String(id||''));
  const validDate=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
  const normalize=i=>({id:String(i.id||''),place:String(i.place||''),purpose:String(i.purpose||''),source:String(i.source||''),visited:bool(i.visited),plannedDate:validDate(i.plannedDate)?i.plannedDate:''});
  function empty(){return {account:account(),items:[],pending:{},savedAt:0}}
  function read(){try{const v=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');if(v&&v.account===account()&&Array.isArray(v.items)&&v.pending&&typeof v.pending==='object')return {...v,items:v.items.map(normalize),pending:Object.fromEntries(Object.entries(v.pending).map(([id,p])=>[id,{...p,item:normalize(p.item)}]))}}catch(_){}return empty()}
  let state=read(),revision=0,loading=false,lastLoadedAt=0,renderedSignature='',flushFlight=null,editId='',visitedOpen=false,editorOriginal=null,listScroll=null,revealedId='',touch=null,blockClickUntil=0;
  function persist(next){localStorage.setItem(CACHE_KEY,JSON.stringify(next));state=next;window.lexiTravelSyncStatus?.localSaved()}
  function ensureAccount(){if(state.account!==account()){state=read();revision++;lastLoadedAt=0;renderedSignature='';closeEditor();revealedId='';}}
  function status(message){visitStatus.textContent=message;window.lexiTravelSyncStatus?.update()}
  function syncStatus(){const n=Object.keys(state.pending).length;status(n?(navigator.onLine===false?'Offline · '+n+' pending':'Saved on device · '+n+' pending'):(navigator.onLine===false?'Offline · saved list':'Synced'))}
  function showMessage(s){visitBody.innerHTML='';const el=document.createElement('div');el.className='shopping-message';el.textContent=s;visitBody.append(el)}
  function id(){return 'visit-'+(window.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12))}
  function token(){return Date.now()+':'+Math.random()}
  async function postVisit(action,fields={}){
    const k=key();if(!k)throw Error('Not connected');
    const body=new URLSearchParams({key:k,action,...Object.fromEntries(Object.entries(fields).map(([n,v])=>[n,v==null?'':String(v)]))});
    const controller=new AbortController();let timer;
    try{return await Promise.race([(async()=>{const res=await fetch(API_URL,{method:'POST',body,cache:'no-store',redirect:'follow',signal:controller.signal});if(!res.ok)throw Error('HTTP '+res.status);const d=await res.json();if(!d.ok)throw Error(d.error||'Visit sync failed');return d})(),new Promise((_,reject)=>{timer=setTimeout(()=>{reject(Error('Connection timed out. Tap Visit to retry.'));controller.abort()},action.toLowerCase().endsWith('list')?12000:30000)})])}finally{clearTimeout(timer)}
  }
  function change(next,deleted=false){
    ensureAccount();if(!key())throw Error('Connect Travel in Settings first');
    const record=normalize(next),old=state.pending[record.id],exists=state.items.some(x=>x.id===record.id);
    const p={...state.pending,[record.id]:{token:token(),deleted,create:!deleted&&(!exists||Boolean(old?.create)),item:record}};
    const items=state.items.filter(i=>i.id!==record.id);
    if(!deleted)items.push(record);
    persist({...state,items,pending:p});revision++;render();syncStatus();void flush();
  }
  function safeChange(item,deleted=false){try{change(item,deleted);return true}catch(e){status('Save failed');window.lexiTravelSyncStatus?.localFailure();renderedSignature='';render();return false}}
  async function flush(){
    if(flushFlight||navigator.onLine===false||!key()||!Object.keys(state.pending).length)return flushFlight;
    const owner=state.account;
    flushFlight=(async()=>{while(navigator.onLine!==false&&owner===account()){
      const entry=Object.values(state.pending)[0];if(!entry)break;
      try{
        const action=entry.deleted?'visitRecordDelete':'visitRecordUpsert';
        await postVisit(action,entry.deleted?{id:entry.item.id}:{...normalize(entry.item),create:entry.create});
        if(owner!==account())return;
        if(state.pending[entry.item.id]?.token===entry.token){
          const p={...state.pending};delete p[entry.item.id];persist({...state,pending:p});
        }else if(entry.create&&state.pending[entry.item.id]&&!state.pending[entry.item.id].deleted){
          // The server acknowledged the create; later queued edits target its ID.
          const p={...state.pending,[entry.item.id]:{...state.pending[entry.item.id],create:false}};persist({...state,pending:p});
        }
        revision++;syncStatus();
      }catch(e){status('Sync pending');break}
    }})().finally(()=>{flushFlight=null});
    return flushFlight;
  }
  function group(item,today){return item.visited?'Visited':item.plannedDate===today?'Today':item.plannedDate>today?'Upcoming':'Unscheduled'}
  function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
  function action(label,fn,cls='visit-action'){const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b}
  function openEditor(item=null,chooseDate=false){
    if(!editor||!form)return;
    if(!editor.hidden)return;
    closeReveal();listScroll=captureScroll();editId=item?.id||'';editorOriginal=Object.fromEntries(fields.map(k=>[k,item?.[k]||'']));fields.forEach(k=>{input(k).value=editorOriginal[k]});
    editor.hidden=false;visitBody.hidden=true;visitView.classList.add('visit-editor-open');if(add)add.hidden=true;
    document.getElementById('visitEditorTitle').textContent=item?'Edit place':'New place';editor.scrollTop=0;
    const remove=document.getElementById('visitEditorDelete');if(remove)remove.hidden=!item;
    document.getElementById('visitEditorError').textContent='';
    if(chooseDate){input('plannedDate').focus();try{input('plannedDate').showPicker?.()}catch(_){/* Native date input remains usable. */}}
  }
  function captureScroll(){return {view:visitView.scrollTop,content:visitView.closest('.content')?.scrollTop||0,page:window.scrollY||0}}
  function restoreScroll(pos){if(!pos)return;visitView.scrollTop=pos.view;const content=visitView.closest('.content');if(content)content.scrollTop=pos.content;window.scrollTo?.(0,pos.page)}
  function closeEditor(){if(editor)editor.hidden=true;visitBody.hidden=false;visitView.classList.remove('visit-editor-open');if(add)add.hidden=false;editId='';editorOriginal=null;restoreScroll(listScroll);listScroll=null}
  function closeReveal(){revealedId='';visitBody.querySelectorAll('.visit-row-shell.revealed').forEach(row=>row.classList.remove('revealed'))}
  function reveal(id){closeReveal();revealedId=id;for(const row of visitBody.querySelectorAll('.visit-row-shell'))if(row.dataset.rowId===id)row.classList.add('revealed')}
  function leaveEditor(){saveForm({preventDefault(){}},true)}
  function saveForm(event,leaving=false){
    event.preventDefault();ensureAccount();const old=state.items.find(i=>i.id===editId),error=document.getElementById('visitEditorError');
    if(editId&&!old){error.textContent='This place no longer exists';return}
    const next={id:old?.id||id(),visited:old?.visited||false,...Object.fromEntries(fields.map(k=>[k,input(k).value.trim()]))};
    if(!next.place){if(leaving){closeEditor();return}error.textContent='Place is required';input('place').focus();return}
    if(next.plannedDate&&!validDate(next.plannedDate)){error.textContent='Choose a valid date';return}
    if(old&&fields.every(k=>next[k]===editorOriginal?.[k])){closeEditor();return}
    if(safeChange(next))closeEditor();else error.textContent='Could not save on device';
  }
  function removeItem(item){if(!item)return;if(window.confirm('Delete '+item.place+'?')){const pos=captureScroll();if(safeChange(item,true)){if(!editor.hidden)closeEditor();else{closeReveal();restoreScroll(pos)}}}}
  if(form){form.addEventListener('submit',saveForm);document.getElementById('visitEditorBack')?.addEventListener('click',leaveEditor);document.getElementById('visitEditorDelete')?.addEventListener('click',()=>removeItem(state.items.find(i=>i.id===editId)));

  }
  add?.addEventListener('click',()=>{ensureAccount();openEditor()});
  window.lexiVisitRefresh=()=>{lastLoadedAt=0;void flush();return loadVisit()};
  function renderRow(item,today){
    const row=el('div','shopping-item visit-record');row.dataset.id=item.id;
    row.classList.toggle('shopping-bought',item.visited);row.classList.toggle('visit-planned-today',!item.visited&&item.plannedDate===today);
    row.classList.toggle('visit-planned-tomorrow',!item.visited&&item.plannedDate===dateKey(1));
    const cb=el('input','shopping-buy-check');cb.type='checkbox';cb.checked=item.visited;cb.setAttribute('aria-label','Mark '+item.place+' visited');
    cb.addEventListener('change',()=>{const old=state.items.find(i=>i.id===item.id);if(old)safeChange({...old,visited:cb.checked})});
    const content=el('div','shopping-item-content');
    const name=action(item.place,()=>openEditor(state.items.find(i=>i.id===item.id)),'shopping-item-name visit-place-name');
    const details=el('div','visit-record-details');
    if(item.purpose)details.append(el('span','shopping-item-meta visit-purpose',item.purpose));
    if(item.source){if(/^https?:\/\//i.test(item.source)){const link=el('a','shopping-item-meta visit-source',item.source);link.href=item.source;link.target='_blank';link.rel='noopener noreferrer';details.append(link)}else details.append(el('span','shopping-item-meta',item.source))}
    content.append(name);if(details.childElementCount)content.append(details);
    const controls=el('div','visit-row-controls'),select=el('select','visit-plan-select');select.setAttribute('aria-label','Plan visit to '+item.place);
    const choices=[['','Unscheduled'],['today','Today'],['tomorrow','Tomorrow'],['custom','Choose date']];
    const choice=item.plannedDate===today?'today':item.plannedDate===dateKey(1)?'tomorrow':item.plannedDate>today?'dated':'';
    if(choice==='dated')choices.splice(3,0,['dated',item.plannedDate]);
    choices.forEach(([value,label])=>{const opt=el('option','',label);opt.value=value;select.append(opt)});select.value=choice;
    select.addEventListener('change',()=>{const old=state.items.find(i=>i.id===item.id);if(!old)return;const value=select.value;if(value==='custom'){select.value=choice;window.lexiRefreshCompactSelect?.(select);openEditor(old,true);return}if(value==='dated')return;safeChange({...old,plannedDate:value==='today'?dateKey():value==='tomorrow'?dateKey(1):''})});
    controls.append(select);
    row.append(cb,content,controls);const shell=el('div','visit-row-shell');shell.dataset.rowId=item.id;const del=action('Delete',()=>removeItem(state.items.find(i=>i.id===item.id)),'visit-row-delete');del.setAttribute('aria-label','Delete '+item.place);shell.append(del,row);shell.classList.toggle('revealed',revealedId===item.id);return shell;
  }
  function selected(target){return Boolean((target?.matches('input,textarea')&&target.selectionStart!==target.selectionEnd)||window.getSelection?.()?.toString())}
  const SWIPE_WIDTH=76,SWIPE_LOCK=10,SWIPE_COMMIT=30;
  function resetRowDrag(s){
    if(!s?.row)return;
    s.row.classList.remove('dragging');
    s.row.querySelector('.visit-record')?.style.removeProperty('transform');
  }
  function cancelTouch(){resetRowDrag(touch);touch=null}
  visitView.addEventListener('touchstart',e=>{
    cancelTouch();blockClickUntil=0;if(e.touches.length!==1)return;
    const target=e.target?.closest?e.target:e.target?.parentElement,t=e.touches[0];if(!target)return;
    const editing=!editor.hidden,row=target.closest('.visit-row-shell');
    if(!editing&&(!row||target.closest('select,input,a,.lexi-select-button,.visit-row-delete')))return;
    if(editing&&target.closest('select,input[type=date]'))return;
    touch={id:t.identifier,x:t.clientX,y:t.clientY,start:Date.now(),editing,row,rowId:row?.dataset.rowId,target,hadSelection:selected(target),axis:'',offset:row?.classList.contains('revealed')?-SWIPE_WIDTH:0};
  },{passive:true,capture:true});
  visitView.addEventListener('touchmove',e=>{
    const s=touch;if(!s)return;
    if(e.touches.length!==1){cancelTouch();return}
    if(s.editing)return; // Editor Back keeps its existing quick-flick rules.
    const t=Array.from(e.touches).find(t=>t.identifier===s.id);
    if(!t||!s.row?.isConnected||!editor.hidden){cancelTouch();return}
    const dx=t.clientX-s.x,dy=t.clientY-s.y;
    if(!s.axis){
      if(Math.abs(dy)>=SWIPE_LOCK&&Math.abs(dy)>=Math.abs(dx)){s.axis='vertical';return}
      if(Math.abs(dx)<SWIPE_LOCK||Math.abs(dx)<=Math.abs(dy)*1.5)return;
      if(s.hadSelection||selected(s.target)){s.axis='vertical';return}
      s.axis='horizontal';
      if(revealedId&&revealedId!==s.rowId)closeReveal();
      s.row.classList.add('dragging');
    }
    if(s.axis!=='horizontal')return;
    if(e.cancelable)e.preventDefault();
    s.row.querySelector('.visit-record').style.transform='translateX('+Math.max(-SWIPE_WIDTH,Math.min(0,s.offset+dx))+'px)';
  },{passive:false,capture:true});
  visitView.addEventListener('touchcancel',cancelTouch,{passive:true,capture:true});
  visitView.addEventListener('touchend',e=>{
    const s=touch;touch=null;if(!s)return;const t=Array.from(e.changedTouches).find(t=>t.identifier===s.id);
    if(!t){resetRowDrag(s);return}
    const dx=t.clientX-s.x,dy=t.clientY-s.y;
    if(s.editing){
      if(dx<60||Math.abs(dy)>=Math.abs(dx)/2||Date.now()-s.start>400||s.hadSelection||selected(s.target)||editor.hidden)return;
      if(e.cancelable)e.preventDefault();e.stopPropagation();blockClickUntil=Date.now()+350;leaveEditor();return;
    }
    if(s.axis!=='horizontal'||!s.row?.isConnected||!editor.hidden){resetRowDrag(s);return}
    if(e.cancelable)e.preventDefault();e.stopPropagation();blockClickUntil=Date.now()+350;
    // No duration limit: settle based on distance, not velocity.
    const open=s.offset===0?dx<=-SWIPE_COMMIT:dx<SWIPE_COMMIT;
    if(open)reveal(s.rowId);else closeReveal();
    resetRowDrag(s);
  },{passive:false,capture:true});
  document.addEventListener('pointerdown',()=>{blockClickUntil=0},{passive:true,capture:true});
  document.addEventListener('click',e=>{if(e.isTrusted&&Date.now()<blockClickUntil&&visitView.contains(e.target)){e.preventDefault();e.stopImmediatePropagation();return}if(revealedId&&!e.target.closest?.('.visit-row-delete'))closeReveal()},true);
  function render(){
    if(!visitView.classList.contains('active'))return;
    const today=dateKey(),signature=JSON.stringify([today,state.items]);
    if(signature===renderedSignature&&visitBody.childElementCount)return;
    cancelTouch();renderedSignature=signature;visitBody.innerHTML='';
    if(!state.items.length){showMessage('No places yet. Tap + Add place.');return}
    const order=['Today','Upcoming','Unscheduled','Visited'];
    for(const name of order){
      const items=state.items.filter(i=>group(i,today)===name).sort((a,b)=>(name==='Upcoming'?a.plannedDate.localeCompare(b.plannedDate):0)||a.place.localeCompare(b.place)||a.id.localeCompare(b.id));
      if(!items.length)continue;
      const section=el(name==='Visited'?'details':'section','shopping-section visit-group');section.dataset.group=name;
      const heading=el(name==='Visited'?'summary':'h3','shopping-section-title',name+' ('+items.length+')');
      if(name==='Visited'){section.open=visitedOpen;section.addEventListener('toggle',()=>{visitedOpen=section.open})}
      const list=el('div','shopping-items');items.forEach(i=>list.append(renderRow(i,today)));section.append(heading,list);visitBody.append(section);
    }
  }
  async function loadVisit({showCached=true,allowInactive=false}={}){
    ensureAccount();const active=visitView.classList.contains('active');if(!active&&!allowInactive)return;
    if(!key()){if(active){status('');showMessage('Open Settings and connect Travel first.')}return}
    if(active){if(showCached&&(state.savedAt||state.items.length||Object.keys(state.pending).length)){render();syncStatus()}else if(!state.savedAt&&!state.items.length){status('Loading…');showMessage('Loading visit list…')}}
    if(navigator.onLine===false){if(active){render();syncStatus()}return}
    if(loading||(!Object.keys(state.pending).length&&lastLoadedAt&&Date.now()-lastLoadedAt<60000))return;
    loading=true;const started=revision,owner=state.account;
    try{
      const data=await postVisit('visitRecordList');
      if(owner!==account())return;
      if(data.version!==2||!Array.isArray(data.items)||data.items.some(i=>!validId(i.id))||new Set(data.items.map(i=>i.id)).size!==data.items.length)throw Error('Visit backend version unavailable');
      // A response that predates local changes must never replace them.
      if(started===revision){
        const merged=new Map(data.items.map(i=>[i.id,normalize(i)]));
        for(const p of Object.values(state.pending)){if(p.deleted)merged.delete(p.item.id);else merged.set(p.item.id,p.item)}
        persist({...state,items:[...merged.values()],savedAt:Date.now()});lastLoadedAt=Date.now();
      }
      if(active||visitView.classList.contains('active')){render();syncStatus()}
    }catch(e){if(visitView.classList.contains('active')){if(state.savedAt||state.items.length||Object.keys(state.pending).length){render();status('Showing saved list · refresh failed')}else{showMessage('Visit list unavailable. Tap refresh to retry.');status('Sync unavailable')}}}
    finally{loading=false;void flush()}
  }
  function resume(){ensureAccount();render();void flush();void loadVisit()}
  visitTab.addEventListener('click',()=>void loadVisit());
  window.addEventListener('pageshow',resume);window.addEventListener('focus',resume);
  window.addEventListener('online',()=>{lastLoadedAt=0;resume()});window.addEventListener('offline',()=>{if(visitView.classList.contains('active'))syncStatus()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});
  setInterval(()=>{if(!document.hidden){render();void flush()}},30000);
  if(visitView.classList.contains('active')){render();void loadVisit()}else if(key())setTimeout(()=>void loadVisit({showCached:false,allowInactive:true}),1800);
})();
