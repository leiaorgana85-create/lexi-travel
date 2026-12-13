// LEXI Travel Visit List backend.
// Add this file to the bound Apps Script project and route the three Visit
// actions from doPost in NotesSync.gs / apps-script-write-router-v2.gs.

function visitSheet_() {
  const sheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName('VISIT_LIST');

  if (!sheet) throw new Error('Missing sheet: VISIT_LIST');
  return sheet;
}

// Visit records v2. Existing VISIT_LIST is the only durable source.
function visitRecordSchema_(sheet){
  const legacy=['Place','Area','Purpose','Approx. price (THB; USD)','Source','Visited','Planned Date','ID','Deleted'],compact=['Place','Purpose','Source','Visited','Planned Date','ID','Deleted'];
  const got=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
  if(![legacy,compact].some(expected=>got.length===expected.length&&expected.every((h,i)=>got[i]===h)))throw Error('Visit record schema unavailable');
  return {width:got.length,place:0,purpose:got.indexOf('Purpose'),source:got.indexOf('Source'),visited:got.indexOf('Visited'),date:got.indexOf('Planned Date'),id:got.indexOf('ID'),deleted:got.indexOf('Deleted'),area:got.indexOf('Area'),price:got.indexOf('Approx. price (THB; USD)')};
}
function visitRecordDate_(value){
  const s=String(value==null?'':value).trim();
  if(!s)return '';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('Invalid planned date');
  const d=new Date(s+'T00:00:00Z');
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)throw Error('Invalid planned date');
  return s;
}
function visitRecordReadDate_(value){
  if(value instanceof Date)return travelFormatDate_(value,'yyyy-MM-dd');
  if(typeof value==='number'&&Number.isFinite(value))return new Date(Date.UTC(1899,11,30)+Math.round(value)*86400000).toISOString().slice(0,10);
  return visitRecordDate_(value);
}
function visitRecordId_(value){
  const id=String(value||'').trim();
  if(!/^visit-[a-z0-9-]{8,100}$/i.test(id))throw Error('Invalid visit ID');
  return id;
}
function visitRecordRows_(sheet,c=visitRecordSchema_(sheet)){
  const last=sheet.getLastRow();
  if(last<2)return [];
  const rows=sheet.getRange(2,1,last-1,c.width).getValues();
  const seen=new Set();
  for(let i=0;i<rows.length;i++){
    const row=rows[i],place=String(row[0]||'').trim();
    let id=String(row[c.id]||'').trim();
    if(!id&&place&&!noteBool_(row[c.deleted])){
      id='visit-'+Utilities.getUuid();sheet.getRange(i+2,c.id+1).setValue(id);row[c.id]=id;
    }
    if(id){visitRecordId_(id);if(seen.has(id))throw Error('Duplicate visit ID');seen.add(id);}
  }
  return rows;
}
function visitRecordItem_(row,c){
  return {id:String(row[c.id]||''),place:String(row[0]||''),purpose:String(row[c.purpose]||''),source:String(row[c.source]||''),visited:noteBool_(row[c.visited]),plannedDate:visitRecordReadDate_(row[c.date])};
}
function visitRecordList_(){
  return travelWriteLock_(function(){
    const sheet=visitSheet_(),c=visitRecordSchema_(sheet),rows=visitRecordRows_(sheet,c);
    return {ok:true,version:2,items:rows.filter(r=>String(r[0]||'').trim()&&r[c.id]&&!noteBool_(r[c.deleted])).map(r=>visitRecordItem_(r,c))};
  },false);
}
function visitRecordText_(value){
  const s=String(value==null?'':value).trim();
  if(s.length>20000)throw Error('Visit field too long');
  return travelLiteralText_(s);
}
function visitRecordUpsert_(p){
  return travelWriteLock_(function(){
    const id=visitRecordId_(p.id),place=String(p.place||'').trim();
    if(!place)throw Error('Place required');
    const date=visitRecordDate_(p.plannedDate);
    const sheet=visitSheet_(),c=visitRecordSchema_(sheet),rows=visitRecordRows_(sheet,c),i=rows.findIndex(r=>String(r[c.id])===id);
    if(i>=0&&noteBool_(rows[i][c.deleted]))throw Error('Visit was deleted');
    if(i<0&&String(p.create)!=='true')throw Error('Visit no longer exists');
    const values=Array(c.width).fill('');
    values[0]=visitRecordText_(place);values[c.purpose]=visitRecordText_(p.purpose);values[c.source]=visitRecordText_(p.source);values[c.visited]=noteBool_(p.visited);values[c.date]=date;values[c.id]=id;values[c.deleted]=false;
    if(c.area>=0)values[c.area]=p.area===undefined?travelLiteralText_(rows[i]?.[c.area]||''):visitRecordText_(p.area);
    if(c.price>=0)values[c.price]=p.price===undefined?travelLiteralText_(rows[i]?.[c.price]||''):visitRecordText_(p.price);
    const target=i>=0?i+2:rows.length+2;
    if(i<0&&target>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),1);
    const textColumns=[c.place,c.purpose,c.source,c.area,c.price].filter(i=>i>=0).map(i=>i+1);
    travelSetFreeTextFormats_(sheet,target,textColumns);
    sheet.getRange(target,c.date+1).setNumberFormat('@');
    sheet.getRange(target,1,1,c.width).setValues([values]);
    travelVerifyFreeTextFormats_(sheet,target,textColumns);
    return {ok:true,id};
  });
}
function visitRecordDelete_(p){
  return travelWriteLock_(function(){
    const id=visitRecordId_(p.id),sheet=visitSheet_(),c=visitRecordSchema_(sheet),rows=visitRecordRows_(sheet,c),i=rows.findIndex(r=>String(r[c.id])===id);
    if(i>=0)sheet.getRange(i+2,c.deleted+1).setValue(true);
    else{
      const target=Math.max(2,sheet.getLastRow()+1);
      if(target>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),1);
      const textColumns=[c.place,c.purpose,c.source].map(i=>i+1);
      travelSetFreeTextFormats_(sheet,target,textColumns);
      sheet.getRange(target,c.id+1,1,2).setValues([[id,true]]);
      travelVerifyFreeTextFormats_(sheet,target,textColumns);
    }
    SpreadsheetApp.flush();return {ok:true,id,deleted:true};
  });
}
