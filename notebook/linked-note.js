(() => {
  'use strict';
  const ID='linked-thyroid-labs';
  const view=document.getElementById('linkedNoteView'),body=document.getElementById('linkedNoteBody');
  const API="https://script.google.com/macros/s/AKfycbxeJRgEegJlc7kmtstRJtF0X-b4-0QBk-9dqBpCooDOs4NfPomi4_Kptb0CDSIAqqDw/exec";
  let requestId=0;
  function noteDisplayBlocks(note, blocks) {
    if (String(note?.ID || '') !== 'thyroid-labs' ||
        !/\bread[- ]?only\b/i.test(String(note?.Category || ''))) return blocks;
    return blocks.filter(block => !(
      block?.type === 'schedule' &&
      String(block.heading || '').trim().toLowerCase() === 'medication timeline'
    ));
  }
  function visible(){return !view.hidden}
  function hide(){requestId++;view.hidden=true}
  function appendCard(target,q,open){
    if(q&&!('thyroid labs linked read-only'.includes(q)))return false;
    const section=document.createElement('section');section.className='note-list-section';
    const heading=document.createElement('div');heading.className='note-list-heading';heading.textContent='Linked';
    const list=document.createElement('div');list.className='note-section-list';
    const card=document.createElement('div');card.className='note-card';
    const inner=document.createElement('div');inner.className='note-card-inner';
    const button=document.createElement('button');button.type='button';button.className='note-main note-open-btn';
    const row=document.createElement('div');row.className='note-title-row';
    const title=document.createElement('div');title.className='note-title';title.textContent='Thyroid Labs';
    const preview=document.createElement('div');preview.className='note-preview';preview.textContent='Linked spreadsheet · Read-only';
    row.append(title);button.append(row,preview);button.addEventListener('click',open);
    inner.append(button);card.append(inner);list.append(card);section.append(heading,list);target.append(section);return true;
  }
  function render(note){
    const parsed=JSON.parse(String(note.Body||''));
    if(!Array.isArray(parsed.blocks))throw Error('Linked data format unavailable');
    body.replaceChildren();
    for(const block of noteDisplayBlocks(note,parsed.blocks)){
      if(block.type==='schedule'){
        if(block.heading){const heading=document.createElement('h3');heading.textContent=String(block.heading);body.append(heading)}
        const table=document.createElement('table');table.className='linked-labs-table';
        const tr=document.createElement('tr');
        for(const col of block.columns||[]){const th=document.createElement('th');th.textContent=String(col??'');tr.append(th)}
        const thead=document.createElement('thead');thead.append(tr);table.append(thead);
        const tbody=document.createElement('tbody');
        for(const row of block.rows||[]){const tr=document.createElement('tr');for(const cell of row){const td=document.createElement('td');td.textContent=String(cell??'');tr.append(td)}tbody.append(tr)}
        table.append(tbody);body.append(table);
      }else if(block.type==='paragraph'){const p=document.createElement('p');p.textContent=String(block.text||'');body.append(p)}
    }
    if(!body.children.length)body.textContent='No linked data available.';
  }
  async function open(){
    const seq=++requestId;view.hidden=false;body.textContent='Loading linked data…';
    try{
      const key=localStorage.getItem('lexiTravelApiKey');if(!key)throw Error('Connect Lexi Travel in Settings first.');
      const url=new URL(API);url.searchParams.set('key',key);url.searchParams.set('action','data');url.searchParams.set('includeNotes','1');url.searchParams.set('_',String(Date.now()));
      const response=await fetch(url.toString(),{cache:'no-store',redirect:'follow'});if(!response.ok)throw Error('Linked source unavailable');
      const data=await response.json();if(!data.ok)throw Error('Linked source unavailable');
      const note=(data.notes||[]).find(n=>String(n.ID)==='thyroid-labs'&&/\bread[- ]?only\b/i.test(String(n.Category||'')));
      if(!note)throw Error('Linked source unavailable');
      if(seq===requestId&&visible())render(note);
    }catch(e){if(seq===requestId&&visible())body.textContent=e.message==='Connect Lexi Travel in Settings first.'?e.message:'Thyroid Labs unavailable. Reopen this note when connected.'}
  }
  window.LexiLinkedNote={id:ID,visible,hide,appendCard,open};
})();