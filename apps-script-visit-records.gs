// Visit records v2. Existing VISIT_LIST is the only durable source.
function visitRecordSchema_(sheet){
  const expected=['Place','Area','Purpose','Approx. price (THB; USD)','Source','Visited','Planned Date','ID','Deleted'];
  const got=sheet.getRange(1,1,1,9).getDisplayValues()[0];
  if(expected.some((h,i)=>got[i]!==h))throw Error('Visit record schema unavailable');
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
  if(value instanceof Date)return Utilities.formatDate(value,SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(),'yyyy-MM-dd');
  if(typeof value==='number'&&Number.isFinite(value))return new Date(Date.UTC(1899,11,30)+Math.round(value)*86400000).toISOString().slice(0,10);
  return visitRecordDate_(value);
}
function visitRecordId_(value){
  const id=String(value||'').trim();
  if(!/^visit-[a-z0-9-]{8,100}$/i.test(id))throw Error('Invalid visit ID');
  return id;
}
function visitRecordRows_(sheet){
  visitRecordSchema_(sheet);
  const last=sheet.getLastRow();
  if(last<2)return [];
  const rows=sheet.getRange(2,1,last-1,9).getValues();
  const seen=new Set();
  for(let i=0;i<rows.length;i++){
    const row=rows[i],place=String(row[0]||'').trim();
    let id=String(row[7]||'').trim();
    if(!id&&place&&!noteBool_(row[8])){
      id='visit-'+Utilities.getUuid();sheet.getRange(i+2,8).setValue(id);row[7]=id;
    }
    if(id){visitRecordId_(id);if(seen.has(id))throw Error('Duplicate visit ID');seen.add(id);}
  }
  return rows;
}
function visitRecordItem_(row){
  return {id:String(row[7]||''),place:String(row[0]||''),area:String(row[1]||''),purpose:String(row[2]||''),price:String(row[3]||''),source:String(row[4]||''),visited:noteBool_(row[5]),plannedDate:visitRecordReadDate_(row[6])};
}
function visitRecordList_(){
  return travelWriteLock_(function(){
    const sheet=visitSheet_(),rows=visitRecordRows_(sheet);
    return {ok:true,version:2,items:rows.filter(r=>String(r[0]||'').trim()&&r[7]&&!noteBool_(r[8])).map(visitRecordItem_)};
  });
}
function visitRecordText_(value){
  const s=String(value==null?'':value).trim();
  if(s.length>20000)throw Error('Visit field too long');
  return s.startsWith('=')?"'"+s:s;
}
function visitRecordUpsert_(p){
  return travelWriteLock_(function(){
    const id=visitRecordId_(p.id),place=String(p.place||'').trim();
    if(!place)throw Error('Place required');
    const date=visitRecordDate_(p.plannedDate);
    const sheet=visitSheet_(),rows=visitRecordRows_(sheet),i=rows.findIndex(r=>String(r[7])===id);
    if(i>=0&&noteBool_(rows[i][8]))throw Error('Visit was deleted');
    if(i<0&&String(p.create)!=='true')throw Error('Visit no longer exists');
    const values=[visitRecordText_(place),visitRecordText_(p.area),visitRecordText_(p.purpose),visitRecordText_(p.price),visitRecordText_(p.source),noteBool_(p.visited),date,id,false];
    const target=i>=0?i+2:Math.max(2,sheet.getLastRow()+1);
    if(target>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),1);
    sheet.getRange(target,7).setNumberFormat('@');
    sheet.getRange(target,1,1,9).setValues([values]);SpreadsheetApp.flush();
    return {ok:true,id};
  });
}
function visitRecordDelete_(p){
  return travelWriteLock_(function(){
    const id=visitRecordId_(p.id),sheet=visitSheet_(),rows=visitRecordRows_(sheet),i=rows.findIndex(r=>String(r[7])===id);
    if(i>=0)sheet.getRange(i+2,9).setValue(true);
    else{
      const target=Math.max(2,sheet.getLastRow()+1);
      if(target>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),1);
      sheet.getRange(target,8,1,2).setValues([[id,true]]);
    }
    SpreadsheetApp.flush();return {ok:true,id,deleted:true};
  });
}
