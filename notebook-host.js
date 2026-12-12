(() => {
  const frame=document.getElementById('lexiNotebook'), view=document.getElementById('notesView');
  if(!frame||!view)return;
  let wasActive=false;
  function sync() {
    const active=view.classList.contains('active');
    document.body.classList.toggle('lexi-notebook-active',active);
    if(active&&!frame.getAttribute('src'))frame.setAttribute('src','notebook/index.html');
    else if(active&&!wasActive)frame.contentWindow?.postMessage({type:'lexi-notebook-resume'},location.origin);
    wasActive=active;
  }
  document.querySelectorAll('.tab').forEach(tab=>tab.addEventListener('click',sync));
  new MutationObserver(sync).observe(view,{attributes:true,attributeFilter:['class']});
  sync();
})();