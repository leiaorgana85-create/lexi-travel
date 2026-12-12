(() => {
  const view=document.getElementById('notesView');
  if(!view)return;
  let previous=false;
  function sync(){
    const active=view.classList.contains('active');
    document.body.classList.toggle('lexi-notebook-active',active);
    if(active!==previous){previous=active;view.dispatchEvent(new CustomEvent('lexi-notebook-visibility',{detail:{active}}))}
  }
  new MutationObserver(sync).observe(view,{attributes:true,attributeFilter:['class']});
  sync();
})();