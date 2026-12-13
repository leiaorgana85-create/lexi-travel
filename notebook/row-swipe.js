(() => {
  'use strict';
  // Shared Visit/Notes row gesture; the editor flick remains optional.
  window.LexiRowSwipe = function ({root,body,shellSelector,surfaceSelector,deleteSelector,excludeSelector,isEditing=()=>false,editorExclude='select,input[type=date]',onEditorBack=()=>{},onStart=()=>{}}) {
    let revealedId='',touch=null,blockClickUntil=0;
    function closeReveal(){revealedId='';body.querySelectorAll(shellSelector+'.revealed').forEach(row=>row.classList.remove('revealed'))}
    function reveal(id){closeReveal();revealedId=id;for(const row of body.querySelectorAll(shellSelector))if(row.dataset.rowId===id)row.classList.add('revealed')}
  function selected(target){return Boolean((target?.matches('input,textarea')&&target.selectionStart!==target.selectionEnd)||window.getSelection?.()?.toString())}
  const SWIPE_WIDTH=76,SWIPE_LOCK=10,SWIPE_COMMIT=30;
  function resetRowDrag(s){
    if(!s?.row)return;
    s.row.classList.remove('dragging');
    s.row.querySelector(surfaceSelector)?.style.removeProperty('transform');
  }
  function cancelTouch(){resetRowDrag(touch);touch=null}
  root.addEventListener('touchstart',e=>{
    cancelTouch();blockClickUntil=0;if(e.touches.length!==1)return;
    const target=e.target?.closest?e.target:e.target?.parentElement,t=e.touches[0];if(!target)return;
    const editing=isEditing(),row=target.closest(shellSelector);
    if(!editing&&(!row||target.closest(excludeSelector)))return;
    if(editing&&target.closest(editorExclude))return;
    onStart();touch={id:t.identifier,x:t.clientX,y:t.clientY,start:Date.now(),editing,row,rowId:row?.dataset.rowId,target,hadSelection:selected(target),axis:'',offset:row?.classList.contains('revealed')?-SWIPE_WIDTH:0};
  },{passive:true,capture:true});
  root.addEventListener('touchmove',e=>{
    const s=touch;if(!s)return;
    if(e.touches.length!==1){cancelTouch();return}
    if(s.editing)return; // Editor Back keeps its existing quick-flick rules.
    const t=Array.from(e.touches).find(t=>t.identifier===s.id);
    if(!t||!s.row?.isConnected||isEditing()){cancelTouch();return}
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
    s.row.querySelector(surfaceSelector).style.transform='translateX('+Math.max(-SWIPE_WIDTH,Math.min(0,s.offset+dx))+'px)';
  },{passive:false,capture:true});
  root.addEventListener('touchcancel',cancelTouch,{passive:true,capture:true});
  root.addEventListener('touchend',e=>{
    const s=touch;touch=null;if(!s)return;const t=Array.from(e.changedTouches).find(t=>t.identifier===s.id);
    if(!t){resetRowDrag(s);return}
    const dx=t.clientX-s.x,dy=t.clientY-s.y;
    if(s.editing){
      if(dx<60||Math.abs(dy)>=Math.abs(dx)/2||Date.now()-s.start>400||s.hadSelection||selected(s.target)||!isEditing())return;
      if(e.cancelable)e.preventDefault();e.stopPropagation();blockClickUntil=Date.now()+350;onEditorBack();return;
    }
    if(s.axis!=='horizontal'||!s.row?.isConnected||isEditing()){resetRowDrag(s);return}
    if(e.cancelable)e.preventDefault();e.stopPropagation();blockClickUntil=Date.now()+350;
    // No duration limit: settle based on distance, not velocity.
    const open=s.offset===0?dx<=-SWIPE_COMMIT:dx<SWIPE_COMMIT;
    if(open)reveal(s.rowId);else closeReveal();
    resetRowDrag(s);
  },{passive:false,capture:true});
  document.addEventListener('pointerdown',()=>{blockClickUntil=0},{passive:true,capture:true});
  document.addEventListener('click',e=>{if(e.isTrusted&&Date.now()<blockClickUntil&&root.contains(e.target)){e.preventDefault();e.stopImmediatePropagation();return}if(revealedId&&!e.target.closest?.(deleteSelector))closeReveal()},true);
    return {closeReveal,cancelTouch,get revealedId(){return revealedId}};
  };
})();
