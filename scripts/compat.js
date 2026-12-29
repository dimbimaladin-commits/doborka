// Fallbacks for older embedded browsers. Only plain application data is cloned.
if(!window.globalThis)window.globalThis=window;
if(!window.structuredClone)window.structuredClone=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
if(!window.queueMicrotask)window.queueMicrotask=fn=>Promise.resolve().then(fn);
if(!Object.hasOwn)Object.hasOwn=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
if(!Array.prototype.at)Object.defineProperty(Array.prototype,'at',{configurable:true,writable:true,value:function(i){
  i=Math.trunc(i)||0;return this[i<0?this.length+i:i];
}});
if(!Element.prototype.replaceChildren)Element.prototype.replaceChildren=function(...children){
  this.textContent='';this.append(...children);
};
if(!Blob.prototype.text)Blob.prototype.text=function(){return new Response(this).text()};
if(!document.createElement('dialog').showModal){
  const css=document.createElement('style');
  css.textContent='dialog:not([open]){display:none!important}dialog[open]{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);margin:0;max-height:90vh;overflow:auto;z-index:9999;box-shadow:0 0 0 100vmax #14222b99}';
  document.head.append(css);
  const init=dialog=>{
    if(dialog.showModal)return;
    if(!('open' in dialog))Object.defineProperty(dialog,'open',{get(){return this.hasAttribute('open')}});
    dialog.showModal=function(){this.setAttribute('open','');this.setAttribute('role','dialog')};
    dialog.close=function(){this.removeAttribute('open');this.dispatchEvent(new Event('close'))};
  };
  document.querySelectorAll('dialog').forEach(init);
  new MutationObserver(()=>document.querySelectorAll('dialog').forEach(init)).observe(document.body,{subtree:true,childList:true});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){
    const dialog=Array.from(document.querySelectorAll('dialog[open]')).pop();
    if(dialog&&dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close();
  }});
}
