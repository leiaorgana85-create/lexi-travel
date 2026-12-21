// Unified Travel notebook: install only with the authenticated router and schema cutover.
// Reuses the existing Travel ScriptLock and never handles its own API key.
const TRAVEL_NOTEBOOK_SHEET='NOTES';
const TRAVEL_NOTEBOOK_HEADERS=['ID','Created At','Updated At','Title','Body','Pinned','Sort Order'];
const TRAVEL_NOTEBOOK_ARCHIVED_HEADERS=['ID','Created At','Updated At','Title','Body','Pinned','Archived','Sort Order'];
const TRAVEL_NOTEBOOK_LEGACY_HEADERS=['ID','Created At','Updated At','Title','Body','Pinned','Locked','Archived','Sort Order'];
const TRAVEL_NOTEBOOK_SEEN_PREFIX='LEXI_TRAVEL_NOTEBOOK_SEEN_';
function travelNotebookDispatch_(action,p,method) {
  const key=PropertiesService.getScriptProperties().getProperty('LEXI_API_KEY');
  if(!key||String(p.key||'')!==key)return {ok:false,error:'Unauthorized'};
  try{
    if(p.id==='thyroid-labs'||p.id==='linked-thyroid-labs')return {ok:false,error:'Read-only projection'};
    if(method==='GET'||method==='POST'){
      if(action==='noteslist'){const state=travelNotebook_listState_();return {ok:true,notes:state.notes,deletedIds:state.deletedIds,pinConfigured:false};}
      if(action==='notesping'){travelNotebook_notesSheet_();return {ok:true,pinConfigured:false};}
      if(action==='notesget')return travelNotebook_getNote_(p.id);
      if(action==='notessearch')return {ok:true,notes:travelNotebook_searchNotes_(p.q),pinConfigured:false};
    }
    if(method==='POST'){
      if(action==='notesupsert')return travelNotebook_upsertNote_(p);
      if(action==='notespin')return travelNotebook_setPinned_(p);
      if(action==='notesdelete')return travelNotebook_deleteNote_(p);
    }
    return {ok:false,error:'Unknown notebook action'};
  }catch(error){return {ok:false,error:error&&error.message?error.message:String(error)};}
}
function travelNotebook_notesSheet_(validate = true) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TRAVEL_NOTEBOOK_SHEET);
  if (!sheet) throw new Error('Missing NOTES sheet');
  if(validate) travelNotebook_schema_(sheet);
  return sheet;
}
function travelNotebook_schema_(sheet) {
  const width=sheet.getLastColumn();
  const headers=sheet.getRange(1,1,1,width).getDisplayValues()[0];
  const legacy=headers.join('|')===TRAVEL_NOTEBOOK_LEGACY_HEADERS.join('|');
  const archived=headers.join('|')===TRAVEL_NOTEBOOK_ARCHIVED_HEADERS.join('|');
  if(!legacy&&!archived&&headers.join('|')!==TRAVEL_NOTEBOOK_HEADERS.join('|'))throw new Error('NOTES schema does not match Lexi Notes backend');
  return {width,legacy,archived:legacy?7:archived?6:-1,order:width-1};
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
function travelNotebook_withWriteLock_(fn) { return travelWriteLock_(fn); }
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
function travelNotebook_rememberId_(id) {
  const key=travelNotebook_seenKey_(id), props=PropertiesService.getScriptProperties();
  if(props.getProperty(key)!=='1')props.setProperty(key,'1');
  if(props.getProperty(key)!=='1')throw Error('Note ID registry verification failed');
}
function travelNotebook_wasSeenId_(id) {
  const value=String(id||'').trim();
  if(!value) return false;
  return PropertiesService.getScriptProperties().getProperty(travelNotebook_seenKey_(value)) === '1';
}

function travelNotebook_rowObject_(row) {
  const headers=row.length===9?TRAVEL_NOTEBOOK_LEGACY_HEADERS:row.length===8?TRAVEL_NOTEBOOK_ARCHIVED_HEADERS:TRAVEL_NOTEBOOK_HEADERS;
  const o = {}; headers.forEach((h,i)=>o[h]=row[i]); return o;
}
function travelNotebook_displayObject_(row) {
  const o = travelNotebook_rowObject_(row);
  // Fail closed during the dual-schema window if an old client created a locked row after preflight.
  if(travelNotebook_bool_(o.Locked))throw new Error('Legacy Locked migration incomplete');
  return {
    ID:String(o.ID||''),
    'Created At':travelNotebook_iso_(o['Created At']),
    'Updated At':travelNotebook_iso_(o['Updated At']),
    Title:String(o.Title||'Untitled Note'),
    Body:String(o.Body||''),
    Pinned:travelNotebook_bool_(o.Pinned),
    Locked:false,
    Archived:travelNotebook_bool_(o.Archived),
    'Sort Order':o['Sort Order']||''
  };
}
function travelNotebook_allRows_() {
  const s=travelNotebook_notesSheet_(false), c=travelNotebook_schema_(s), last=s.getLastRow();
  if(last<2) return [];
  return s.getRange(2,1,last-1,c.width).getValues();
}
function travelNotebook_findRow_(id,s=travelNotebook_notesSheet_(),last=s.getLastRow()) {
  if(last<2) return 0;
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
function travelNotebook_getNote_(id) {
  return travelNotebook_withWriteLock_(()=>{
    id=String(id||'').trim();
    const s=travelNotebook_notesSheet_(false), c=travelNotebook_schema_(s), row=travelNotebook_findRow_(id,s);
    if(!row) return {ok:false,error:'Note not found',permanentlyDeleted:travelNotebook_wasSeenId_(id)};
    travelNotebook_rememberId_(id);
    const raw=s.getRange(row,1,1,c.width).getValues()[0];
    if(String(raw[0])!==id)throw Error('Note changed during read; retry');
    const note=travelNotebook_displayObject_(raw); if(note.Archived) return {ok:false,error:'Note not found'};
    return {ok:true,note:note};
  });
}
function travelNotebook_searchNotes_(q) {
  const needle=String(q||'').trim().toLowerCase();
  if(!needle)return travelNotebook_listState_().notes;
  const rows=travelNotebook_allRows_();
  travelNotebook_rememberIds_(rows.map(row=>row[0]));
  return rows.map(travelNotebook_displayObject_).filter(n=>n.ID&&!n.Archived&&`${n.Title}\n${n.Body}`.toLowerCase().includes(needle));
}
function travelNotebook_upsertNote_(p) {
  return travelNotebook_withWriteLock_(()=>{
    const id=String(p.id||'').trim(); if(!id) return {ok:false,error:'Missing note ID'};
    const s=travelNotebook_notesSheet_(false), c=travelNotebook_schema_(s), last=s.getLastRow(), row=travelNotebook_findRow_(id,s,last), now=new Date();
    if(!row&&travelNotebook_wasSeenId_(id)) return {ok:false,error:'Note was permanently deleted'};
    if(!row&&!/^travel-note-[a-z0-9]+-[a-z0-9]+$/i.test(id)) return {ok:false,error:'Legacy note not in migrated source; saved draft requires review'};
    const existing=row?s.getRange(row,1,1,c.width).getValues()[0]:null;
    if(existing&&c.archived>=0&&travelNotebook_bool_(existing[c.archived])) return {ok:false,error:'Note is deleted'};
    if(existing&&c.legacy&&travelNotebook_bool_(existing[6]))return {ok:false,error:'Legacy Locked migration incomplete'};
    if(travelNotebook_bool_(p.locked))return {ok:false,error:'Note locking retired'};
    const values=existing||Array(c.width).fill('');
    values[0]=travelLiteralText_(id); if(!values[1]) values[1]=now; values[2]=now;
    values[3]=travelLiteralText_(String(p.title||'').trim()||'Untitled Note');
    values[4]=travelLiteralText_(String(p.body||''));
    values[5]=travelNotebook_bool_(p.pinned); if(c.legacy)values[6]=false; if(c.archived>=0)values[c.archived]=false; if(!values[c.order]) values[c.order]=9999;
    const target=row||Math.max(2,last+1);
    if(!row&&target>s.getMaxRows())s.insertRowsAfter(s.getMaxRows(),1);
    travelSetFreeTextFormats_(s,target,[4,5]);
    s.getRange(target,1,1,values.length).setValues([values]);
    travelNotebook_rememberId_(id);
    travelVerifyFreeTextFormats_(s,target,[4,5]);
    SpreadsheetApp.flush(); return {ok:true,id:id,updatedAt:now.toISOString(),locked:false};
  });
}
function travelNotebook_setPinned_(p) {
  return travelNotebook_withWriteLock_(()=>{
    const s=travelNotebook_notesSheet_(false), c=travelNotebook_schema_(s), row=travelNotebook_findRow_(p.id,s);
    if(!row) return {ok:false,error:'Note not found'};
    travelNotebook_rememberId_(p.id);
    if(c.archived>=0){
      const flags=s.getRange(row,7,1,c.legacy?2:1).getValues()[0];
      if(c.legacy&&travelNotebook_bool_(flags[0]))return {ok:false,error:'Legacy Locked migration incomplete'};
      if(travelNotebook_bool_(flags[c.legacy?1:0]))return {ok:false,error:'Note not found'};
    }
    const pinned=travelNotebook_bool_(p.pinned), now=new Date();
    s.getRange(row,6).setValue(pinned); s.getRange(row,3).setValue(now); SpreadsheetApp.flush();
    return {ok:true,id:String(p.id),pinned:pinned};
  });
}
function travelNotebook_deleteNote_(p) {
  return travelNotebook_withWriteLock_(()=>{
    const id=String(p.id||'').trim();
    if(!id)return {ok:false,error:'Missing note ID'};
    const s=travelNotebook_notesSheet_(false), c=travelNotebook_schema_(s), last=s.getLastRow();
    const matches=last<2?[]:s.getRange(2,1,last-1,1).getDisplayValues().map((r,i)=>String(r[0])===id?i+2:0).filter(Boolean);
    if(matches.length>1)throw Error('Duplicate note ID; deletion stopped');
    const row=matches[0]||0;
    if(row&&c.legacy&&travelNotebook_bool_(s.getRange(row,7).getValue()))return {ok:false,error:'Legacy Locked migration incomplete'};
    // Persist and read back the existing hashed registry BEFORE any physical deletion,
    // including an already-missing ID whose create may still be in an offline queue.
    travelNotebook_rememberId_(id);
    if(row){
      s.deleteRow(row);
      SpreadsheetApp.flush();
      if(travelNotebook_findRow_(id,s))throw Error('Note deletion verification failed');
    }
    // archived is only an old-client response alias; no note body or row is retained.
    return {ok:true,id,archived:true,permanentlyDeleted:true,alreadyMissing:!row};
  });
}

