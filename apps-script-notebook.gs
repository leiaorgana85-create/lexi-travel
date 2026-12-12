// Unified Travel notebook: install only with the authenticated router and schema cutover.
// Reuses the existing Travel ScriptLock and never handles its own API key.
const TRAVEL_NOTEBOOK_SHEET='NOTES';
const TRAVEL_NOTEBOOK_HEADERS=['ID','Created At','Updated At','Title','Body','Pinned','Locked','Archived','Sort Order'];
const TRAVEL_NOTEBOOK_SEEN_PREFIX='LEXI_TRAVEL_NOTEBOOK_SEEN_';
function travelNotebookDispatch_(action,p,method) {
  const key=PropertiesService.getScriptProperties().getProperty('LEXI_API_KEY');
  if(!key||String(p.key||'')!==key)return {ok:false,error:'Unauthorized'};
  try{
    travelNotebook_notesSheet_();
    if(p.id==='thyroid-labs'||p.id==='linked-thyroid-labs')return {ok:false,error:'Read-only projection'};
    if(method==='GET'){
      if(action==='noteslist'){const state=travelNotebook_listState_();return {ok:true,notes:state.notes,deletedIds:state.deletedIds,pinConfigured:travelNotebook_pinConfigured_()};}
      if(action==='notesping'){travelNotebook_notesSheet_();return {ok:true,pinConfigured:travelNotebook_pinConfigured_()};}
      if(action==='notesget')return travelNotebook_getNote_(p.id,p.pin);
      if(action==='notessearch')return {ok:true,notes:travelNotebook_searchNotes_(p.q,p.pin),pinConfigured:travelNotebook_pinConfigured_()};
    }
    if(method==='POST'){
      if(action==='notessetpin')return travelNotebook_setPin_(p.pin,p.currentPin);
      if(action==='notesupsert')return travelNotebook_upsertNote_(p);
      if(action==='notespin')return travelNotebook_setPinned_(p);
      if(action==='noteslock')return travelNotebook_setLocked_(p);
      if(action==='notesdelete')return travelNotebook_deleteNote_(p);
    }
    return {ok:false,error:'Unknown notebook action'};
  }catch(error){return {ok:false,error:error&&error.message?error.message:String(error)};}
}
function travelNotebook_notesSheet_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TRAVEL_NOTEBOOK_SHEET);
  if (!sheet) throw new Error('Missing NOTES sheet');
  const headers = sheet.getRange(1,1,1,TRAVEL_NOTEBOOK_HEADERS.length).getDisplayValues()[0];
  if (headers.join('|') !== TRAVEL_NOTEBOOK_HEADERS.join('|')) throw new Error('NOTES schema does not match Lexi Notes backend');
  return sheet;
}

function travelNotebook_bool_(value) { return value === true || String(value || '').trim().toLowerCase() === 'true'; }
function travelNotebook_hash_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text || ''), Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + ((b < 0 ? b + 256 : b).toString(16))).slice(-2)).join('');
}
function travelNotebook_iso_(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value)) return value.toISOString();
  return String(value);
}
function travelNotebook_pinConfigured_() { return Boolean(PropertiesService.getScriptProperties().getProperty('LEXI_TRAVEL_NOTEBOOK_PIN_HASH')); }
function travelNotebook_validPin_(pin) {
  const saved = PropertiesService.getScriptProperties().getProperty('LEXI_TRAVEL_NOTEBOOK_PIN_HASH');
  return Boolean(saved && pin && travelNotebook_hash_(pin) === saved);
}
function travelNotebook_requirePin_(pin) { if (!travelNotebook_validPin_(pin)) throw new Error('Invalid PIN'); }
function travelNotebook_withWriteLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function travelNotebook_seenKey_(id) { return TRAVEL_NOTEBOOK_SEEN_PREFIX + travelNotebook_hash_(String(id || '').trim()); }
function travelNotebook_rememberIds_(ids) {
  const values = (Array.isArray(ids) ? ids : []).map(id=>String(id||'').trim()).filter(Boolean);
  if (!values.length) return;
  const props = PropertiesService.getScriptProperties();
  const existing = props.getProperties();
  const additions = {};
  values.forEach(id=>{ const key=travelNotebook_seenKey_(id); if (!existing[key]) additions[key]='1'; });
  if (Object.keys(additions).length) props.setProperties(additions, false);
}
function travelNotebook_rememberId_(id) { travelNotebook_rememberIds_([id]); }
function travelNotebook_wasSeenId_(id) {
  const value=String(id||'').trim();
  if(!value) return false;
  return PropertiesService.getScriptProperties().getProperty(travelNotebook_seenKey_(value)) === '1';
}

function travelNotebook_rowObject_(row) {
  const o = {}; TRAVEL_NOTEBOOK_HEADERS.forEach((h,i)=>o[h]=row[i]); return o;
}
function travelNotebook_displayObject_(row) {
  const o = travelNotebook_rowObject_(row);
  const locked = travelNotebook_bool_(o.Locked);
  return {
    ID:String(o.ID||''),
    'Created At':travelNotebook_iso_(o['Created At']),
    'Updated At':travelNotebook_iso_(o['Updated At']),
    Title:String(o.Title||'Untitled Note'),
    Body:locked ? '' : String(o.Body||''),
    Pinned:travelNotebook_bool_(o.Pinned),
    Locked:locked,
    Archived:travelNotebook_bool_(o.Archived),
    'Sort Order':o['Sort Order']||''
  };
}
function travelNotebook_allRows_() {
  const s=travelNotebook_notesSheet_(), last=s.getLastRow();
  if(last<2) return [];
  return s.getRange(2,1,last-1,TRAVEL_NOTEBOOK_HEADERS.length).getValues();
}
function travelNotebook_findRow_(id) {
  const s=travelNotebook_notesSheet_(), last=s.getLastRow(); if(last<2) return 0;
  const ids=s.getRange(2,1,last-1,1).getDisplayValues();
  for(let i=0;i<ids.length;i++) if(String(ids[i][0])===String(id)) return i+2;
  return 0;
}

function travelNotebook_listState_() {
  const rows=travelNotebook_allRows_();
  travelNotebook_rememberIds_(rows.map(row=>row[0]));
  const displayed=rows.map(travelNotebook_displayObject_).filter(n=>n.ID);
  return {
    notes: displayed.filter(n=>!n.Archived).sort((a,b)=>Number(b.Pinned)-Number(a.Pinned)||Number(a['Sort Order']||9999)-Number(b['Sort Order']||9999)||String(b['Updated At']).localeCompare(String(a['Updated At']))),
    deletedIds: displayed.filter(n=>n.Archived).map(n=>String(n.ID))
  };
}
function travelNotebook_getNote_(id,pin) {
  const row=travelNotebook_findRow_(id); if(!row) return {ok:false,error:'Note not found'};
  travelNotebook_rememberId_(id);
  const raw=travelNotebook_notesSheet_().getRange(row,1,1,TRAVEL_NOTEBOOK_HEADERS.length).getValues()[0];
  const note=travelNotebook_displayObject_(raw); if(note.Archived) return {ok:false,error:'Note not found'};
  if(note.Locked) { travelNotebook_requirePin_(pin); note.Body=String(raw[4]||''); }
  return {ok:true,note:note};
}
function travelNotebook_searchNotes_(q,pin) {
  const needle=String(q||'').trim().toLowerCase(); if(!needle) return travelNotebook_listState_().notes;
  const allowLocked=travelNotebook_validPin_(pin), rows=travelNotebook_allRows_();
  travelNotebook_rememberIds_(rows.map(row=>row[0]));
  return rows.map(raw=>({raw,note:travelNotebook_displayObject_(raw)})).filter(({raw,note})=>{
    if(!note.ID||note.Archived) return false;
    const body=(!note.Locked||allowLocked)?String(raw[4]||''):'';
    return `${note.Title}\n${body}`.toLowerCase().includes(needle);
  }).map(({raw,note})=>{ if(note.Locked&&allowLocked) note.Body=String(raw[4]||''); return note; });
}
function travelNotebook_setPin_(pin,currentPin) {
  const value=String(pin||''); if(value.length<4) return {ok:false,error:'PIN must be at least 4 characters'};
  return travelNotebook_withWriteLock_(()=>{
    if(travelNotebook_pinConfigured_()) travelNotebook_requirePin_(currentPin);
    PropertiesService.getScriptProperties().setProperty('LEXI_TRAVEL_NOTEBOOK_PIN_HASH',travelNotebook_hash_(value));
    return {ok:true,pinConfigured:true};
  });
}
function travelNotebook_upsertNote_(p) {
  return travelNotebook_withWriteLock_(()=>{
    const id=String(p.id||'').trim(); if(!id) return {ok:false,error:'Missing note ID'};
    const s=travelNotebook_notesSheet_(), row=travelNotebook_findRow_(id), now=new Date();
    if(!row&&travelNotebook_wasSeenId_(id)) return {ok:false,error:'Note was permanently deleted'};
    if(!row&&!/^travel-note-[a-z0-9]+-[a-z0-9]+$/i.test(id)) return {ok:false,error:'Legacy note not in migrated source; saved draft requires review'};
    const existing=row?s.getRange(row,1,1,TRAVEL_NOTEBOOK_HEADERS.length).getValues()[0]:null;
    if(existing&&travelNotebook_bool_(existing[7])) return {ok:false,error:'Note is deleted'};
    if(existing&&travelNotebook_bool_(existing[6])) travelNotebook_requirePin_(p.pin);
    const locked=Object.prototype.hasOwnProperty.call(p,'locked')?travelNotebook_bool_(p.locked):(existing?travelNotebook_bool_(existing[6]):false);
    if(locked&&!travelNotebook_validPin_(p.pin)) throw new Error('PIN required for locked note');
    const values=existing||[id,now,now,'','',false,false,false,9999];
    values[0]=id; if(!values[1]) values[1]=now; values[2]=now;
    values[3]=String(p.title||'').trim()||'Untitled Note';
    values[4]=String(p.body||'');
    values[5]=travelNotebook_bool_(p.pinned); values[6]=locked; if(!values[8]) values[8]=9999;
    if(row) s.getRange(row,1,1,values.length).setValues([values]); else s.appendRow(values);
    travelNotebook_rememberId_(id);
    SpreadsheetApp.flush(); return {ok:true,id:id,updatedAt:now.toISOString(),locked:locked};
  });
}
function travelNotebook_setPinned_(p) {
  return travelNotebook_withWriteLock_(()=>{
    const row=travelNotebook_findRow_(p.id); if(!row) return {ok:false,error:'Note not found'};
    travelNotebook_rememberId_(p.id);
    const s=travelNotebook_notesSheet_(), state=s.getRange(row,6,1,3).getValues()[0];
    if(travelNotebook_bool_(state[2])) return {ok:false,error:'Note not found'};
    const pinned=travelNotebook_bool_(p.pinned), now=new Date();
    s.getRange(row,6).setValue(pinned); s.getRange(row,3).setValue(now); SpreadsheetApp.flush();
    return {ok:true,id:String(p.id),pinned:pinned};
  });
}
function travelNotebook_setLocked_(p) {
  if(!travelNotebook_pinConfigured_()) return {ok:false,error:'PIN not configured'};
  travelNotebook_requirePin_(p.pin);
  return travelNotebook_withWriteLock_(()=>{
    const row=travelNotebook_findRow_(p.id); if(!row) return {ok:false,error:'Note not found'};
    travelNotebook_rememberId_(p.id);
    const s=travelNotebook_notesSheet_(), state=s.getRange(row,7,1,2).getValues()[0];
    if(travelNotebook_bool_(state[1])) return {ok:false,error:'Note not found'};
    const locked=travelNotebook_bool_(p.locked), now=new Date();
    s.getRange(row,7).setValue(locked); s.getRange(row,3).setValue(now); SpreadsheetApp.flush();
    return {ok:true,id:String(p.id),locked:locked};
  });
}
function travelNotebook_deleteNote_(p) {
  return travelNotebook_withWriteLock_(()=>{
    const row=travelNotebook_findRow_(p.id); if(!row) return {ok:true,id:String(p.id),alreadyMissing:true};
    travelNotebook_rememberId_(p.id);
    const s=travelNotebook_notesSheet_(), state=s.getRange(row,7,1,2).getValues()[0];
    if(travelNotebook_bool_(state[0])) travelNotebook_requirePin_(p.pin);
    if(travelNotebook_bool_(state[1])) return {ok:true,id:String(p.id),archived:true,alreadyDeleted:true};
    const now=new Date();
    s.getRange(row,8).setValue(true); s.getRange(row,3).setValue(now); SpreadsheetApp.flush();
    return {ok:true,id:String(p.id),archived:true};
  });
}

