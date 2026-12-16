(() => {
  'use strict';
  const API_URL = 'https://script.google.com/macros/s/AKfycbxeJRgEegJlc7kmtstRJtF0X-b4-0QBk-9dqBpCooDOs4NfPomi4_Kptb0CDSIAqqDw/exec';
  const KEY_STORAGE = 'lexiTravelApiKey';
  const CACHE_STORAGE = 'lexiNotesIndexCacheV1';
  const PENDING_STORAGE = 'lexiNotesPendingUpsertsV1';
  const DELETE_STORAGE = 'lexiNotesPendingDeletesV1';
  const VIEW_STORAGE = 'lexiNotesLastViewV1';
  // Remove only the obsolete PIN session, never the note caches or queues.
  try{if(sessionStorage.getItem('lexiNotesPinSessionV1')!==null)sessionStorage.removeItem('lexiNotesPinSessionV1')}catch(_){}

  const $ = id => document.getElementById(id);
  const topbar=$('topbar'), connectView=$('connectView'), listView=$('listView'), noteView=$('noteView');
  const searchInput=$('searchInput'), clearSearchBtn=$('clearSearchBtn'), notesList=$('notesList'), emptyState=$('emptyState'), syncStatus=$('syncStatus');
  const connectBtn=$('connectBtn'), connectError=$('connectError'), refreshBtn=$('refreshBtn'), newNoteBtn=$('newNoteBtn');
  const backBtn=$('backBtn'), editBtn=$('editBtn'), emailBtn=$('emailBtn'), shareBtn=$('shareBtn'), deleteBtn=$('deleteBtn'), saveBtn=$('saveBtn');
  const noteContent=$('noteContent'), readMode=$('readMode'), readTitle=$('readTitle'), readBody=$('readBody');
  const editMode=$('editMode'), titleInput=$('titleInput'), bodyInput=$('bodyInput'), formatBar=$('formatBar'), saveStatus=$('saveStatus'), toast=$('toast');

  let notes=[], activeId='', activeNote=null, dirty=false, toastTimer=0, interactionRevision=0;
  const isTrue=v=>v===true||String(v||'').toLowerCase()==='true';
  const cleanTitle=v=>String(v||'').trim()==='Untitled Note'?'':String(v||'');
  const isBlankNote=(title,body)=>!cleanTitle(title).trim()&&!String(body||'').trim();
  const noteId=()=>`travel-note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`;

  const ICONS={
    star:`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>`,
  };

  function apiReady(){return /^https:\/\/script\.google\.com\/macros\/s\//.test(API_URL)}
  function readCache(){try{return JSON.parse(localStorage.getItem(CACHE_STORAGE)||'null')}catch(_){return null}}
  function readViewState(){try{return JSON.parse(localStorage.getItem(VIEW_STORAGE)||'null')}catch(_){return null}}
  function rememberView(view,id=''){try{localStorage.setItem(VIEW_STORAGE,JSON.stringify(view==='note'&&id?{view:'note',id:String(id)}:{view:'list'}))}catch(_){}}
  function readPending(){try{return JSON.parse(localStorage.getItem(PENDING_STORAGE)||'{}')||{}}catch(_){return {}}}
  function writePending(p){localStorage.setItem(PENDING_STORAGE,JSON.stringify(p))}
  function pendingToken(){return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`}
  function queuePending(payload){
    if(payload.locked)return '';
    const p=readPending(),token=pendingToken(),record={...payload,_pendingToken:token,pin:undefined};
    delete record.pin;p[payload.id]=record;writePending(p);return token;
  }
  // Transfer old Travel drafts into the native durable queue before removing
  // legacy storage. No network call occurs until the synchronous handoff ends.
  function recoverLegacyDrafts(){
    const legacyKey='lexiTravelNoteDraftsV1';
    if(!localStorage.getItem(KEY_STORAGE))return false;
    const raw=localStorage.getItem(legacyKey);if(raw===null)return false;
    let changed=false;
    try{
      const drafts=JSON.parse(raw);
      if(!drafts||typeof drafts!=='object'||Array.isArray(drafts))return false;
      const cacheRaw=localStorage.getItem('lexiTravelNotesCacheV1');
      const cached=cacheRaw===null?[]:JSON.parse(cacheRaw);
      const base=Array.isArray(cached)?cached:[];
      const protectedIds=JSON.parse(localStorage.getItem('lexiTravelProtectedNotesV1')||'[]');
      if(!Array.isArray(protectedIds))return false;
      const protectedSet=new Set(protectedIds.map(String));
      // Do not overwrite corrupt native queue storage during recovery.
      for(const storage of [PENDING_STORAGE,DELETE_STORAGE]){
        const pending=JSON.parse(localStorage.getItem(storage)||'{}');
        if(!pending||typeof pending!=='object'||Array.isArray(pending))return false;
      }
      for(const [oldId,draft] of Object.entries(drafts)){
        if(!draft||typeof draft!=='object')continue;
        if(draft._syncedAt&&Number(draft.savedAt||0)<=Number(draft._syncedAt)&&!draft._localDeleted)continue;
        const source={...base.find(n=>String(n.ID)===oldId),...draft};
        if(draft._localDeleted){
          // A queued deletion is not a note to resurrect. Native delete is
          // idempotent, including an ID that never reached the server.
          const deletes=readPendingDeletes();
          if(!deletes[oldId]){deletes[oldId]={token:pendingToken(),locked:isTrue(source.Locked)};localStorage.setItem(DELETE_STORAGE,JSON.stringify(deletes))}
        }else{
          if(protectedSet.has(oldId)||typeof source.Title!=='string'||typeof source.Body!=='string'||isTrue(source.Locked)||/\bread[- ]?only\b/i.test(String(source.Category||'')))continue;
          const id=draft._nativeRecoveryId||noteId();
          if(!draft._nativeRecoveryId){
            draft._nativeRecoveryId=id;
            localStorage.setItem(legacyKey,JSON.stringify(drafts));
          }
          // Reuse the persisted ID on interruption; do not overwrite a newer
          // native edit if the handoff already populated this queue.
          if(!readPending()[id]){
            const now=new Date().toISOString();
            queuePending({id,title:source.Title,body:source.Body,pinned:isTrue(source.Pinned),locked:false,localUpdatedAt:now,createdAt:now});
          }
        }
        delete drafts[oldId];localStorage.setItem(legacyKey,JSON.stringify(drafts));changed=true;
      }
      window.lexiTravelCleanupRetired?.();
    }catch(_){/* Keep the original draft if any durable handoff step fails. */}
    return changed;
  }
  function pendingPayload(record){const clean={...record};delete clean._pendingToken;delete clean.pin;return clean}
  function clearPending(id,token=''){
    const p=readPending(),current=p[id];
    if(!current)return false;
    if(token&&current._pendingToken&&current._pendingToken!==token)return false;
    delete p[id];writePending(p);return true;
  }
  function readPendingDeletes(){try{return JSON.parse(localStorage.getItem(DELETE_STORAGE)||'{}')||{}}catch(_){return {}}}
  function locallyDeleted(id){return Boolean(readPendingDeletes()[id]||window.lexiNotesIsDeleted?.(id))}
  function noteInteraction(){interactionRevision+=1}
  function saveCache(){const safe=notes.filter(n=>!locallyDeleted(n.ID)).map(n=>({...n,Body:isTrue(n.Locked)?'':String(n.Body||'')}));localStorage.setItem(CACHE_STORAGE,JSON.stringify({savedAt:Date.now(),notes:safe}))}
  function mergePending(serverNotes){
    const merged=Array.isArray(serverNotes)?serverNotes.map(n=>({...n,Title:cleanTitle(n.Title)})):[];
    const pending=readPending(),serverIds=new Set(merged.map(n=>String(n.ID))),entries=Object.entries(pending);let changed=false;
    entries.forEach(([id,p])=>{
      if(locallyDeleted(id)){delete pending[id];changed=true;return}
      if(!serverIds.has(String(id))&&isBlankNote(p.title,p.body)){delete pending[id];changed=true;return}
      const i=merged.findIndex(n=>String(n.ID)===String(p.id));
      if(i>=0&&isTrue(merged[i].Locked))return;
      const local={ID:p.id,Title:p.title,Body:p.body,Pinned:isTrue(p.pinned),Locked:false,Archived:false,'Updated At':p.localUpdatedAt||new Date().toISOString(),'Created At':p.createdAt||p.localUpdatedAt||new Date().toISOString(),'Sort Order':9999};
      if(i>=0)merged[i]={...merged[i],...local};else merged.unshift(local);
    });
    if(changed)writePending(pending);
    return merged.filter(n=>!locallyDeleted(n.ID));
  }
  let pendingFlight=null, syncing=false, lastSyncError='';
  function setSyncStatus(full,short=full){syncStatus.textContent=short;window.lexiTravelSyncStatus?.update()}
  function updateSyncStatus(){
    const count=Object.keys(readPending()).length+Object.keys(readPendingDeletes()).length;
    const full=navigator.onLine===false
      ?(count?`Offline · ${count} saved on device · sync pending`:'Offline · saved notes available')
      :count
        ?syncing?`Syncing · ${count} change${count===1?'':'s'} remaining`
          :lastSyncError?`Saved on device · ${count} pending · ${lastSyncError}`:`Saved on device · ${count} pending`
        :'Synced';
    const short=navigator.onLine===false?'Offline':count?(syncing?'Syncing…':`${count} pending`):'Synced';
    setSyncStatus(full,short);
  }
  function flushPending(){
    if(navigator.onLine===false){updateSyncStatus();return Promise.resolve()}
    if(pendingFlight)return pendingFlight;
    syncing=true;lastSyncError='';updateSyncStatus();
    pendingFlight=drainPending().finally(()=>{pendingFlight=null;syncing=false;updateSyncStatus()});
    return pendingFlight;
  }
  async function drainPending(){
    for(const [id,entry] of Object.entries(readPendingDeletes())){
      if(navigator.onLine===false)return;
      try{
        // Preserve any unexpected protected legacy deletion for manual recovery.
        if(entry.locked)throw new Error('Legacy deletion requires recovery');
        await requestPost('delete',{id});
        const latest=readPendingDeletes();
        if(latest[id]?.token===entry.token){delete latest[id];localStorage.setItem(DELETE_STORAGE,JSON.stringify(latest))}
        updateSyncStatus();
      }catch(error){lastSyncError=String(error.message||'Connection failed')}
    }
    const pending=readPending(), entries=Object.entries(pending);
    if(!entries.length)return;
    for(const [id] of entries){
      // Re-read after each await: typing may have replaced a queued version.
      while(navigator.onLine!==false){
        if(locallyDeleted(id)){clearPending(id);break}
        const p=readPending()[id];if(!p)break;
        const token=p._pendingToken||'';
        try{await requestPost('upsert',pendingPayload(p));clearPending(id,token);updateSyncStatus()}
        catch(error){lastSyncError=String(error.message||'Connection failed');break}

      }
    }
  }
  function formatDate(v){const t=Date.parse(v||'');if(!Number.isFinite(t))return'';return new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:new Date(t).getFullYear()===new Date().getFullYear()?undefined:'numeric'}).format(new Date(t))}
  function current(){return notes.find(n=>String(n.ID)===String(activeId))||activeNote}
  function setToolbarMode(mode){const editing=mode==='edit';editBtn.hidden=editing;emailBtn.hidden=editing;shareBtn.hidden=editing;deleteBtn.hidden=editing;saveBtn.hidden=!editing}
  function showToast(message,error=false){clearTimeout(toastTimer);toast.textContent=message;toast.classList.toggle('error',error);toast.hidden=false;toastTimer=setTimeout(()=>{toast.hidden=true},2200)}

  async function requestPost(action,params={}){
    if(!apiReady()) throw new Error('Backend not deployed yet');
    const key=localStorage.getItem(KEY_STORAGE);if(!key)throw new Error('Not connected');
    const body=new URLSearchParams({key,action:'notes'+action});Object.entries(params).forEach(([k,v])=>body.set(k,v==null?'':String(v)));
    const r=await window.lexiNotebookFetch(API_URL,{method:'POST',body,cache:'no-store',redirect:'follow'});if(!r.ok)throw new Error(`HTTP ${r.status}`);const d=await r.json();if(!d.ok)throw new Error(d.error||'Request failed');return d;
  }

  function showConnect(message=''){window.LexiLinkedNote.hide();topbar.hidden=false;connectView.hidden=false;listView.hidden=true;noteView.hidden=true;newNoteBtn.hidden=true;connectError.textContent=message}
  function showList(remember=true){window.LexiLinkedNote.hide();connectView.hidden=true;noteView.hidden=true;listView.hidden=false;topbar.hidden=false;newNoteBtn.hidden=false;activeId='';activeNote=null;if(remember)rememberView('list');renderList()}
  function restoreLastView(){const state=readViewState();if(state?.view==='note'&&state.id===window.LexiLinkedNote.id){openLinkedNote(false);return}if(state?.view==='note'&&state.id){const note=notes.find(n=>String(n.ID)===String(state.id)&&!isTrue(n.Archived));if(note){openNote(note.ID,false);return}}showList()}
  function openLinkedNote(remember=true){
    if(remember){noteInteraction();rememberView('note',window.LexiLinkedNote.id)}
    activeId='';activeNote=null;topbar.hidden=true;listView.hidden=true;connectView.hidden=true;noteView.hidden=true;newNoteBtn.hidden=true;
    window.LexiLinkedNote.open();
  }
  document.getElementById('linkedBackBtn').addEventListener('click',()=>{noteInteraction();showList()});
  function previewFor(note){return String(note.Body||'').replace(/\s+/g,' ').trim()||'Empty note'}
  function iconButton(name,classes,label,title){const b=document.createElement('button');b.type='button';b.className=classes;b.innerHTML=ICONS[name];b.setAttribute('aria-label',label);b.title=title;return b}
  function appendNoteCard(note,target){
    const card=document.createElement('div');card.className='note-card';
    const inner=document.createElement('div');inner.className='note-card-inner';
    const main=document.createElement('button');main.type='button';main.className='note-main note-open-btn';
    const titleRow=document.createElement('div');titleRow.className='note-title-row';
    const title=document.createElement('div');title.className='note-title';title.textContent=cleanTitle(note.Title);
    const date=document.createElement('div');date.className='note-date';date.textContent=formatDate(note['Updated At']);
    const preview=document.createElement('div');preview.className='note-preview';preview.textContent=previewFor(note);
    titleRow.append(title,date);main.append(titleRow,preview);main.addEventListener('click',()=>openNote(note.ID));
    const controls=document.createElement('div');controls.className='note-card-controls';
    const pin=iconButton('star','card-action-btn pin-card-btn'+(isTrue(note.Pinned)?' pinned':''),isTrue(note.Pinned)?'Unpin note':'Pin note',isTrue(note.Pinned)?'Unpin':'Pin');
    if(isTrue(note.Pinned))pin.querySelector('svg').style.fill='currentColor';
    pin.addEventListener('click',()=>togglePin(note));
    const shell=document.createElement('div');shell.className='note-row-shell';shell.dataset.rowId=String(note.ID);
    const del=document.createElement('button');del.type='button';del.className='note-row-delete';del.textContent='Delete';del.setAttribute('aria-label','Delete '+(cleanTitle(note.Title).trim()||'this note'));del.addEventListener('click',()=>deleteNote(note,false));
    controls.append(pin);inner.append(main,controls);card.append(inner);shell.append(del,card);target.append(shell);
  }
  const noteSwipe=window.LexiRowSwipe({root:listView,body:notesList,shellSelector:'.note-row-shell',surfaceSelector:'.note-card',deleteSelector:'.note-row-delete',excludeSelector:'select,input,a,.pin-card-btn,.note-row-delete',onStart:noteInteraction});
  function renderList(){
    noteSwipe.cancelTouch();noteSwipe.closeReveal();
    const q=searchInput.value.trim().toLowerCase();clearSearchBtn.hidden=!q;
    const data=notes.filter(n=>!isTrue(n.Archived)&&!locallyDeleted(n.ID)).filter(n=>!q||`${n.Title||''}\n${isTrue(n.Locked)?'':n.Body||''}`.toLowerCase().includes(q)).sort((a,b)=>Date.parse(b['Updated At']||0)-Date.parse(a['Updated At']||0));
    const pinned=data.filter(n=>isTrue(n.Pinned)),regular=data.filter(n=>!isTrue(n.Pinned));
    notesList.replaceChildren();emptyState.hidden=data.length>0;emptyState.textContent=q?'No notes match your search.':'No notes yet.';
    [...pinned,...regular].forEach(note=>appendNoteCard(note,notesList));
    if(window.LexiLinkedNote.appendCard(notesList,q,()=>openLinkedNote()))emptyState.hidden=true;
  }

  function linkify(target,text){const re=/(?:https?:\/\/|www\.)[^\s<]+/gi;let last=0,m;while((m=re.exec(text))){let shown=m[0],url=shown.startsWith('www.')?`https://${shown}`:shown,trailing='';while(/[),.;!?]$/.test(shown)){trailing=shown.slice(-1)+trailing;shown=shown.slice(0,-1);url=url.slice(0,-1)}if(m.index>last)target.append(document.createTextNode(text.slice(last,m.index)));const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=shown;target.append(a);if(trailing)target.append(document.createTextNode(trailing));last=m.index+m[0].length}if(last<text.length)target.append(document.createTextNode(text.slice(last)))}
  function checkIcon(checked){return checked?'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 2.6 2.6L16.5 9"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/></svg>'}
  function renderBody(text){readBody.replaceChildren();String(text||'').split('\n').forEach((line,lineIndex)=>{const row=document.createElement('div');row.className='read-line';const c=line.match(/^(\s*)\[( |x|X)\]\s*(.*)$/),b=line.match(/^(\s*)[•*-]\s+(.*)$/),n=line.match(/^(\s*)(\d+)\.\s+(.*)$/);if(c){row.classList.add('check');const checked=String(c[2]).toLowerCase()==='x';const mark=document.createElement('button');mark.type='button';mark.className='marker check-toggle';mark.dataset.checkLine=String(lineIndex);mark.innerHTML=checkIcon(checked);mark.setAttribute('aria-label',checked?'Mark incomplete':'Mark complete');mark.setAttribute('aria-pressed',String(checked));const t=document.createElement('span');linkify(t,c[3]||'');row.append(mark,t)}else if(b){const mark=document.createElement('span');mark.className='marker';mark.textContent='•';const t=document.createElement('span');linkify(t,b[2]||'');row.append(mark,t)}else if(n){const mark=document.createElement('span');mark.className='marker';mark.textContent=`${n[2]}.`;const t=document.createElement('span');linkify(t,n[3]||'');row.append(mark,t)}else if(line==='---'){row.append(document.createElement('hr'))}else linkify(row,line||' ');readBody.append(row)})}
  function paintNote(note){activeNote=note;readTitle.textContent=cleanTitle(note.Title);readTitle.hidden=!cleanTitle(note.Title).trim();renderBody(note.Body||'');noteContent.hidden=false;readMode.hidden=false;editMode.hidden=true;dirty=false;setToolbarMode('read')}

  async function openNote(id,remember=true){if(remember)noteInteraction();activeId=id;const indexNote=notes.find(n=>String(n.ID)===String(id)&&!isTrue(n.Archived));if(!indexNote)return false;if(isTrue(indexNote.Locked)){showToast('Refresh Notes before opening this record.',true);return false}topbar.hidden=true;listView.hidden=true;connectView.hidden=true;noteView.hidden=false;newNoteBtn.hidden=true;if(remember)rememberView('note',id);paintNote(indexNote);return true}
  function enterEdit(focusTarget='body'){const n=current();if(!n)return;noteInteraction();readMode.hidden=true;editMode.hidden=false;setToolbarMode('edit');titleInput.value=cleanTitle(n.Title);bodyInput.value=n.Body||'';dirty=false;saveStatus.textContent='';setTimeout(()=>{if(focusTarget==='title'){titleInput.focus();titleInput.setSelectionRange(0,titleInput.value.length)}else{bodyInput.focus();const end=bodyInput.value.length;bodyInput.setSelectionRange(end,end)}},20)}
  function markDirty(){
    dirty=true;noteInteraction();
    const n=current();
    if(!n||isTrue(n.Locked)){saveStatus.textContent='Unsaved';return}
    const title=titleInput.value.trim(),body=bodyInput.value.replace(/\r/g,'');
    if(n._localOnly&&isBlankNote(title,body)){saveStatus.textContent='';return}
    const now=new Date().toISOString();
    n.Title=title;n.Body=body;n['Updated At']=now;delete n._localOnly;
    try{queuePending(payloadForNote(n,now));saveCache();saveStatus.textContent='Saved on device';updateSyncStatus()}
    catch(_){saveStatus.textContent='Device storage full · keep this note open'}
  }
  function payloadForNote(n,now){return{id:n.ID,title:String(n.Title||''),body:String(n.Body||''),pinned:isTrue(n.Pinned),locked:false,localUpdatedAt:now,createdAt:n['Created At']||now}}
  function captureDraft(){
    const n=current();if(!n||editMode.hidden)return null;
    const now=new Date().toISOString(),title=titleInput.value.trim(),body=bodyInput.value.replace(/\r/g,'');
    if(n._localOnly&&isBlankNote(title,body)){
      const i=notes.findIndex(note=>String(note.ID)===String(n.ID));if(i>=0)notes.splice(i,1);
      clearPending(n.ID);saveCache();dirty=false;return {discarded:true};
    }
    n.Title=title;n.Body=body;n['Updated At']=now;delete n._localOnly;
    const payload=payloadForNote(n,now);
    saveCache();dirty=false;return {note:n,payload};
  }
  function syncDraft(note,payload){
    if(!payload)return;
    queuePending(payload);updateSyncStatus();
    showToast(navigator.onLine===false?'Saved on device · will sync online':'Saved on device');
    flushPending();
  }
  function saveAndStay(){const draft=captureDraft();if(!draft)return;if(draft.discarded){showList();showToast('Blank note discarded');return}paintNote(draft.note);syncDraft(draft.note,draft.payload)}
  function goBack(){noteInteraction();if(!editMode.hidden){const draft=captureDraft();showList();if(draft&&!draft.discarded)syncDraft(draft.note,draft.payload)}else showList()}
  function toggleChecklistLine(lineIndex){
    const n=current();if(!n||readMode.hidden)return;noteInteraction();
    const lines=String(n.Body||'').split('\n'),line=lines[lineIndex]||'';
    const m=line.match(/^(\s*)\[( |x|X)\](\s*.*)$/);if(!m)return;
    const checked=String(m[2]).toLowerCase()==='x';lines[lineIndex]=`${m[1]}[${checked?' ':'x'}]${m[3]}`;
    const now=new Date().toISOString();n.Body=lines.join('\n');n['Updated At']=now;renderBody(n.Body);saveCache();syncDraft(n,payloadForNote(n,now));
  }

  async function createNote(){noteInteraction();const id=noteId(),now=new Date().toISOString(),n={ID:id,'Created At':now,'Updated At':now,Title:'',Body:'',Pinned:false,Locked:false,Archived:false,'Sort Order':9999,_localOnly:true};notes.unshift(n);activeId=id;topbar.hidden=true;listView.hidden=true;noteView.hidden=false;newNoteBtn.hidden=true;rememberView('note',id);paintNote(n);enterEdit('title');markDirty()}
  async function togglePin(note){if(!note)return;noteInteraction();const previous=isTrue(note.Pinned),next=!previous;note.Pinned=next;saveCache();renderList();try{await requestPost('pin',{id:note.ID,pinned:next})}catch(e){note.Pinned=previous;saveCache();renderList();showToast(e.message,true)}}
  async function deleteNote(note,fromDetail=false){
    if(!note||isTrue(note.Locked)||!confirm(`Delete ${cleanTitle(note.Title).trim()||'this note'}?`))return;noteInteraction();
    const index=notes.findIndex(n=>String(n.ID)===String(note.ID));if(index<0)return;
    const deletes=readPendingDeletes();
    deletes[note.ID]={token:pendingToken(),locked:false};
    localStorage.setItem(DELETE_STORAGE,JSON.stringify(deletes));
    clearPending(note.ID);
    notes.splice(index,1);saveCache();if(fromDetail)showList();else renderList();
    updateSyncStatus();
    await flushPending();
    showToast(readPendingDeletes()[note.ID]?'Deleted on device · sync pending':'Deleted');
  }

  function deleteCurrent(){const n=current();if(n)deleteNote(n,true)}
  function exportText(n){return [cleanTitle(n.Title).trim(),String(n.Body||'').trim()].filter(Boolean).join('\n\n')}
  function emailCurrent(){const n=current();if(n)location.href=`mailto:?subject=${encodeURIComponent(cleanTitle(n.Title)||'Lexi Note')}&body=${encodeURIComponent(exportText(n))}`}
  async function shareCurrent(){const n=current();if(!n)return;const p={title:cleanTitle(n.Title)||'Lexi Note',text:exportText(n)};if(navigator.share){try{await navigator.share(p);return}catch(e){if(e.name==='AbortError')return}}try{await navigator.clipboard.writeText(p.text);showToast('Copied note')}catch(_){emailCurrent()}}

  function stripPrefix(line){return line.replace(/^(\s*)(?:•\s+|[-*]\s+|\[(?: |x|X)\]\s+|\d+\.\s+)/,'$1')}
  function replaceLines(fn){const v=bodyInput.value,s=bodyInput.selectionStart,e=bodyInput.selectionEnd,ls=v.lastIndexOf('\n',Math.max(0,s-1))+1,nb=v.indexOf('\n',e),le=nb===-1?v.length:nb,r=v.slice(ls,le).split('\n').map(fn).join('\n');bodyInput.setRangeText(r,ls,le,'end');bodyInput.focus();markDirty()}
  function applyTool(t){if(t==='bullet')return replaceLines(l=>`• ${stripPrefix(l)}`);if(t==='number')return replaceLines((l,i)=>`${i+1}. ${stripPrefix(l)}`);if(t==='check')return replaceLines(l=>`[ ] ${stripPrefix(l)}`);if(t==='indent')return replaceLines(l=>`  ${l}`);if(t==='outdent')return replaceLines(l=>l.startsWith('  ')?l.slice(2):l.startsWith(' ')?l.slice(1):l);if(t==='undo'||t==='redo'){bodyInput.focus();try{document.execCommand(t)}catch(_){}markDirty()}}
  function listContinue(e){if((e.type==='beforeinput'?e.inputType!=='insertLineBreak'&&e.inputType!=='insertParagraph':e.key!=='Enter')||e.isComposing||e.shiftKey||e.metaKey||e.ctrlKey||e.altKey||bodyInput.selectionStart!==bodyInput.selectionEnd)return;const text=bodyInput.value,caret=bodyInput.selectionStart,ls=text.lastIndexOf('\n',Math.max(0,caret-1))+1,line=text.slice(ls,caret),m=line.match(/^(\s*)([•*-]\s+|\[(?: |x|X)\]\s+|(\d+)\.\s+)(.*)$/);if(!m)return;e.preventDefault();const ind=m[1]||'',p=m[2]||'',c=m[4]||'';if(!c.trim())bodyInput.setRangeText(ind,ls,caret,'end');else{let np=p;if(/^\[(?: |x|X)\]\s+/.test(p))np='[ ] ';if(m[3])np=`${Number(m[3])+1}. `;bodyInput.setRangeText(`\n${ind}${np}`,caret,caret,'end')}markDirty()}

  let loadFlight=null;
  function load(show=true){
    if(loadFlight)return loadFlight;
    loadFlight=loadNow(show).finally(()=>{loadFlight=null});
    return loadFlight;
  }
  async function loadNow(show=true){
    const key=localStorage.getItem(KEY_STORAGE);if(!key){showConnect('Connect Lexi Travel in Settings first.');return}
    if(navigator.onLine===false){updateSyncStatus();return}
    const startedRevision=interactionRevision;
    if(show)setSyncStatus('Refreshing…');
    try{
      const d=await requestPost('list');
      if(interactionRevision!==startedRevision||!editMode.hidden){updateSyncStatus();await flushPending();return}
      notes=mergePending(Array.isArray(d.notes)?d.notes:[]);saveCache();restoreLastView();updateSyncStatus();await flushPending();
    }catch(e){
      if(e.message==='Unauthorized'){showConnect('Travel connection not accepted. Check Settings.');return}
      if(interactionRevision!==startedRevision){setSyncStatus(`Sync delayed · ${e.message}`,'Sync delayed');return}
      const c=readCache();if(c?.notes){notes=mergePending(c.notes);restoreLastView();setSyncStatus('Saved notes · connection unavailable','Unavailable')}else showConnect(e.message);
    }
  }

  searchInput.addEventListener('input',renderList);
  clearSearchBtn.addEventListener('click',()=>{searchInput.value='';renderList();searchInput.focus()});
  refreshBtn.addEventListener('click',()=>{if(document.getElementById('notesView').classList.contains('active'))load(true)});
  newNoteBtn.addEventListener('click',createNote);
  backBtn.addEventListener('click',goBack);
  // A background list read must not replace the active touch target mid-gesture.
  noteView.addEventListener('lexi-note-touch-start',noteInteraction);
  $('linkedNoteView').addEventListener('lexi-note-touch-start',noteInteraction);
  editBtn.addEventListener('click',()=>enterEdit('body'));
  saveBtn.addEventListener('click',saveAndStay);
  emailBtn.addEventListener('click',emailCurrent);
  shareBtn.addEventListener('click',shareCurrent);
  deleteBtn.addEventListener('click',deleteCurrent);
  readBody.addEventListener('click',e=>{const check=e.target.closest('button[data-check-line]');if(check){e.preventDefault();e.stopPropagation();toggleChecklistLine(Number(check.dataset.checkLine));return}if(e.target.closest('a'))return;enterEdit('body')});
  titleInput.addEventListener('input',markDirty);
  bodyInput.addEventListener('input',markDirty);
  bodyInput.addEventListener('keydown',listContinue);
  bodyInput.addEventListener('beforeinput',listContinue);
  const sizeToggle=$('noteSizeToggle'), sizes=$('noteSizes');
  if(sizeToggle && sizes){
    const key='lexiTravelNoteTextSize';
    function applySize(value){
      const size=['14','15','16','18'].includes(value)?value:'15';
      noteView.dataset.textSize=size;
      sizes.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.size===size)));
    }
    function showSizes(open){
      sizes.hidden=!open;
      sizeToggle.setAttribute('aria-expanded',String(open));
    }
    let saved;
    try{saved=localStorage.getItem(key)}catch(_){}
    applySize(saved);
    sizeToggle.addEventListener('click',()=>showSizes(sizes.hidden));
    sizes.addEventListener('pointerdown',e=>e.preventDefault());
    sizes.addEventListener('click',e=>{
      const b=e.target.closest('button[data-size]');
      if(!b)return;
      applySize(b.dataset.size);
      try{localStorage.setItem(key,b.dataset.size)}catch(_){}
      if(sizes.contains(document.activeElement))sizeToggle.focus();
      showSizes(false);
    });
    document.addEventListener('pointerdown',e=>{
      if(!sizes.hidden && !sizes.contains(e.target) && !sizeToggle.contains(e.target))showSizes(false);
    });
    noteView.addEventListener('keydown',e=>{
      if(e.key==='Escape' && !sizes.hidden){showSizes(false);sizeToggle.focus()}
    });
  }
  formatBar.addEventListener('pointerdown',e=>e.preventDefault());
  formatBar.addEventListener('click',e=>{const b=e.target.closest('button[data-tool]');if(b)applyTool(b.dataset.tool)});
  connectBtn.addEventListener('click',()=>{if(!localStorage.getItem(KEY_STORAGE))document.getElementById('settingsBtn').click();else load(true)});

  const notebookView=document.getElementById('notesView');
  const isVisible=()=>notebookView.classList.contains('active');
  let initialized=false;
  function start(){
    if(!initialized){
      initialized=true;
      if(localStorage.getItem(KEY_STORAGE)){
        const cached=readCache();if(cached?.notes){notes=mergePending(cached.notes);restoreLastView();updateSyncStatus()}
      }
    }
    if(window.LexiLinkedNote.visible()){window.LexiLinkedNote.open();return}
    if(editMode.hidden)load(false);
  }
  notebookView.addEventListener('lexi-notebook-visibility',e=>{
    if(e.detail.active)start();
    else if(dirty)markDirty();
  });
  window.lexiNotesRetryPendingWrites=()=>{
    const recovered=recoverLegacyDrafts();
    if(recovered&&initialized&&editMode.hidden){notes=mergePending(notes);saveCache();renderList()}
    if(!localStorage.getItem(KEY_STORAGE)||!Object.keys(readPending()).length&&!Object.keys(readPendingDeletes()).length)return Promise.resolve();
    return flushPending();
  };
  document.getElementById('saveKeyBtn')?.addEventListener('click',()=>setTimeout(()=>window.lexiNotesRetryPendingWrites(),0));
  // Recover on launch even if Notes has not yet been opened. Clean launches
  // have no pending payload and send no additional request.
  void window.lexiNotesRetryPendingWrites();
  if(isVisible())start();
  window.addEventListener('online',()=>{if(initialized)load(false)});
  window.addEventListener('offline',()=>{if(initialized)updateSyncStatus()});
  document.addEventListener('visibilitychange',()=>{
    if(!initialized)return;
    if(document.visibilityState==='hidden'&&dirty)markDirty();
    if(document.visibilityState==='visible'&&isVisible()&&editMode.hidden)start();
  });
  window.addEventListener('pagehide',()=>{if(initialized&&dirty)markDirty()});
  setInterval(()=>{if(initialized&&document.visibilityState!=='hidden'&&navigator.onLine!==false&&(Object.keys(readPending()).length||Object.keys(readPendingDeletes()).length))load(false)},30000);
})();
