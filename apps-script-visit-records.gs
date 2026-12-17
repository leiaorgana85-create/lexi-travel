// Read-only city reference. VISIT_LIST_CITIES is the sole source.
// Retired place routes have no reader, writer, or sheet-creation fallback.
function travelCityList_(){
  const s=SpreadsheetApp.getActiveSpreadsheet().getSheetByName('VISIT_LIST_CITIES');
  if(!s)throw Error('Missing city reference sheet');
  const headers=['ID','City','Country','Continent','Status','Return?','Category','Notes'];
  if(s.getLastColumn()!==headers.length||s.getRange(1,1,1,headers.length).getDisplayValues()[0].join('|')!==headers.join('|'))throw Error('City reference schema mismatch');
  const last=s.getLastRow(),ids=new Set(),items=[];
  if(last>1)for(const row of s.getRange(2,1,last-1,headers.length).getDisplayValues()){
    if(row.every(value=>String(value).trim()===''))continue;
    const id=String(row[0]).trim();
    if(!id||ids.has(id))throw Error('Missing or duplicate city ID');
    ids.add(id);
    items.push({id,city:row[1],country:row[2],continent:row[3],status:row[4],returnStatus:row[5],category:row[6],notes:row[7]});
  }
  return {ok:true,version:1,items};
}
