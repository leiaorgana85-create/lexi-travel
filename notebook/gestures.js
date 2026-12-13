(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const noteView=$('noteView'),linkedView=$('linkedNoteView'),noteContent=$('noteContent'),readMode=$('readMode'),readBody=$('readBody'),editMode=$('editMode');
  if(!noteView||!linkedView||!noteContent||!readMode||!readBody||!editMode)return;
  const element=t=>t?.nodeType===1?t:t?.parentElement;
  const interactive=t=>Boolean(t?.closest('button,a,input,textarea,select,dialog,[contenteditable="true"]'));
  function checkboxHit(target,x){
    const row=target?.closest('.read-line.check');
    if(!row||readMode.hidden||!readMode.contains(row))return null;
    const button=row.querySelector('.check-toggle');
    if(!button)return null;
    // Direct hits and the existing forgiving checkbox lane share this handler.
    if(target.closest('.check-toggle'))return button;
    return x<=row.getBoundingClientRect().left+52?button:null;
  }
  let gesture=null,blockClickUntil=0;
  // A new physical pointer press is never the compatibility click from a prior swipe.
  document.addEventListener('pointerdown',()=>{blockClickUntil=0;},{capture:true,passive:true});
  // Claim an unmistakably horizontal rightward drag early, but never permanently
  // classify a gesture as vertical from its first few pixels of finger jitter.
  function classify(dx,dy,state){
    if(state.horizontal)return;
    if(Math.abs(dx)>=6&&Math.abs(dx)>Math.abs(dy)*1.1)state.horizontal=true;
  }
  function selected(target){
    if(target?.matches('input,textarea')&&target.selectionStart!==target.selectionEnd)return true;
    return Boolean(window.getSelection?.()?.toString());
  }
  function start(view,back,e){
    gesture=null;blockClickUntil=0;
    if(view.hidden||e.touches.length!==1)return;
    const target=element(e.target);
    if(!target||target.closest('select,dialog,[contenteditable="true"],.format-bar'))return;
    const editing=view===noteView&&!editMode.hidden;
    if(target.closest('input,textarea')&&!editing)return;
    const t=e.touches[0];
    gesture={view,back,target,x:t.clientX,y:t.clientY,id:t.identifier,horizontal:false,editing,started:Date.now(),hadSelection:editing&&selected(target),
      checkbox:view===noteView?checkboxHit(target,t.clientX):null,
      tapEdit:view===noteView&&!readMode.hidden&&editMode.hidden&&noteContent.contains(target)&&!interactive(target)};
    view.dispatchEvent(new Event('lexi-note-touch-start'));
  }
  function move(e){
    const s=gesture;
    if(!s)return;
    if(e.touches.length!==1){gesture=null;return;}
    const t=e.touches[0];
    if(t.identifier!==s.id){gesture=null;return;}
    if(s.editing)return; // Leave cursor positioning, selection and vertical scrolling native.
    classify(t.clientX-s.x,t.clientY-s.y,s);
    if(s.horizontal&&e.cancelable)e.preventDefault();
  }
  function end(e){
    const s=gesture;gesture=null;
    if(!s||s.view.hidden)return;
    const t=Array.from(e.changedTouches).find(t=>t.identifier===s.id);
    if(!t)return;
    const dx=t.clientX-s.x,dy=t.clientY-s.y;
    if(s.editing){
      if(dx>=60&&Math.abs(dy)<dx/2&&Date.now()-s.started<=400&&!s.hadSelection&&!selected(s.target)){
        if(e.cancelable)e.preventDefault();e.stopPropagation();blockClickUntil=Date.now()+350;s.back.click();
      }
      return;
    }
    classify(dx,dy,s);
    const back=dx>=40&&dx>Math.abs(dy)*1.15;
    const tap=!s.horizontal&&Math.abs(dx)<12&&Math.abs(dy)<12;
    if(back||s.horizontal||(tap&&(s.checkbox||s.tapEdit))){
      if(e.cancelable)e.preventDefault();
      e.stopPropagation();
      // Prevent a synthesized click from checking a row, opening a link or editing
      // after a handled swipe. Programmatic back/checkbox clicks remain valid.
      blockClickUntil=Date.now()+350;
      if(back)s.back.click();
      else if(tap&&s.checkbox)s.checkbox.click();
      else if(tap&&s.tapEdit&&!readMode.hidden)readBody.click();
    }
  }
  for(const [view,back]of [[noteView,$('backBtn')],[linkedView,$('linkedBackBtn')]]){
    if(!back)continue;
    view.addEventListener('touchstart',e=>start(view,back,e),{capture:true,passive:true});
    view.addEventListener('touchmove',move,{capture:true,passive:false});
    view.addEventListener('touchend',end,{capture:true,passive:false});
    view.addEventListener('touchcancel',()=>{gesture=null;},{capture:true,passive:true});
    view.addEventListener('click',e=>{
      if(e.isTrusted&&Date.now()<blockClickUntil){e.preventDefault();e.stopImmediatePropagation();}
    },true);
  }
  // Keep mouse/trackpad checkbox hit area and click-to-edit on blank read surfaces.
  readMode.addEventListener('click',e=>{
    const t=element(e.target);
    if(!t||t.closest('button,a')||!e.isTrusted)return;
    const button=checkboxHit(t,e.clientX);
    if(button){e.preventDefault();e.stopImmediatePropagation();button.click();}
  },true);
  noteContent.addEventListener('click',e=>{
    const t=element(e.target);
    if(readMode.hidden||!editMode.hidden||interactive(t)||!t||!noteContent.contains(t))return;
    // readBody's ordinary click handler already opened edit mode when the click bubbled.
    if(!readBody.contains(t))readBody.click();
  });
})();
