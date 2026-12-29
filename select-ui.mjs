// A single accessible menu for the app's existing select elements. The native
// controls remain the source of truth, including form validation and events.
export function enhanceSelects() {
  const controls = [];
  let opened = null;
  let serial = 0;
  let invalidFirst = null;
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  function close(restore = false) {
    if (!opened) return;
    const c = opened;
    opened = null;
    c.menu.hidden = true;
    c.trigger.setAttribute('aria-expanded', 'false');
    c.trigger.removeAttribute('aria-activedescendant');
    if (restore && c.trigger.isConnected && !c.trigger.disabled) c.trigger.focus();
  }
  function refresh(c) {
    const selected = c.select.selectedOptions[0];
    c.triggerText.textContent = selected?.textContent || 'Выберите вариант';
    c.trigger.disabled = c.select.disabled;
    c.trigger.classList.toggle('select-placeholder', !c.select.value);
    if (c.select.disabled && opened === c) close();
    if (c.select.validity.valid) {
      c.trigger.removeAttribute('aria-invalid');
      c.validation.hidden = true;
    }
  }
  function position(c) {
    const r = c.trigger.getBoundingClientRect();
    const dialog = c.select.closest('dialog');
    const bounds = dialog?.open ? dialog.getBoundingClientRect() : {top:0,bottom:innerHeight,left:0,right:innerWidth};
    const topLimit = Math.max(8,bounds.top + 8), bottomLimit = Math.min(innerHeight - 8,bounds.bottom - 8);
    if (r.bottom < topLimit || r.top > bottomLimit) { close(); return; }
    const below = bottomLimit - r.bottom - 5, above = r.top - topLimit - 5;
    const useAbove = below < 180 && above > below;
    const height = Math.max(70, Math.min(300, useAbove ? above : below));
    c.menu.style.maxHeight = `${height}px`;
    c.menu.style.width = `${Math.min(Math.max(r.width, 230), innerWidth - 16, bounds.right - bounds.left - 16)}px`;
    c.menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - parseFloat(c.menu.style.width) - 8, bounds.right - parseFloat(c.menu.style.width) - 8))}px`;
    c.menu.style.top = useAbove ? 'auto' : `${r.bottom + 5}px`;
    c.menu.style.bottom = useAbove ? `${innerHeight - r.top + 5}px` : 'auto';
  }
  function render(c) {
    c.menu.replaceChildren();
    c.items = [];
    function addOption(option) {
      if (option.hidden) return;
      const item = document.createElement('div');
      item.id = `doborka-option-${++serial}`;
      item.className = 'select-option';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(option.selected));
      item.textContent = option.textContent;
      const disabled = option.disabled || option.parentElement?.disabled;
      if (disabled) item.setAttribute('aria-disabled', 'true');
      else {
        item.addEventListener('pointerdown', event => { if (event.pointerType === 'mouse') event.preventDefault(); });
        item.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); choose(c, option); });
        c.items.push({option, item});
      }
      c.menu.append(item);
    }
    for (const child of c.select.children) {
      if (child.tagName === 'OPTGROUP') {
        const heading = document.createElement('div');
        heading.className = 'select-group';
        heading.textContent = child.label;
        heading.setAttribute('role','presentation');
        c.menu.append(heading);
        for (const option of child.children) if (option.tagName === 'OPTION') addOption(option);
      } else if (child.tagName === 'OPTION') addOption(child);
    }
    c.index = Math.max(0,c.items.findIndex(x => x.option === c.select.selectedOptions[0]));
    activate(c);
  }
  function activate(c) {
    c.items.forEach((x,i)=>x.item.classList.toggle('is-active', i === c.index));
    const active = c.items[c.index];
    if (active) {
      c.trigger.setAttribute('aria-activedescendant', active.item.id);
      const box=c.menu.getBoundingClientRect(), row=active.item.getBoundingClientRect();
      if(row.top<box.top)c.menu.scrollTop-=box.top-row.top;
      else if(row.bottom>box.bottom)c.menu.scrollTop+=row.bottom-box.bottom;
    }
  }
  function open(c) {
    if (c.select.disabled) return;
    if (opened === c) { close(); return; }
    close(); refresh(c);
    opened = c;
    c.menu.hidden = false;
    c.trigger.setAttribute('aria-expanded','true');
    position(c);
    if (opened === c) render(c);
  }
  function choose(c, option) {
    close();
    c.select.value = option.value;
    c.select.dispatchEvent(new Event('input',{bubbles:true}));
    c.select.dispatchEvent(new Event('change',{bubbles:true}));
    refresh(c);
  }
  for (const select of document.querySelectorAll('select')) {
    const label = select.closest('label');
    if (!label) continue;
    const wrapper = document.createElement('span'); wrapper.className='select-control';
    select.before(wrapper); wrapper.append(select);
    select.classList.add('select-native');
    select.tabIndex=-1; select.setAttribute('aria-hidden','true');
    const trigger = document.createElement('button');
    trigger.type='button'; trigger.className='select-trigger';
    trigger.setAttribute('role','combobox'); trigger.setAttribute('aria-haspopup','listbox'); trigger.setAttribute('aria-expanded','false');
    if(select.required)trigger.setAttribute('aria-required','true');
    trigger.setAttribute('aria-label',select.getAttribute('aria-label') || label.childNodes[0]?.textContent.trim() || 'Выберите вариант');
    const text = document.createElement('span'); text.className='select-trigger-text'; trigger.append(text);
    const arrow = document.createElement('span'); arrow.className='select-chevron'; arrow.setAttribute('aria-hidden','true'); trigger.append(arrow);
    wrapper.append(trigger);
    const menu = document.createElement('div'); menu.className='select-menu'; menu.hidden=true;
    menu.id=`doborka-select-menu-${++serial}`; menu.setAttribute('role','listbox');
    menu.setAttribute('aria-label',trigger.getAttribute('aria-label'));
    trigger.setAttribute('aria-controls',menu.id);
    (select.closest('dialog') || document.body).append(menu);
    const validation=document.createElement('span');validation.className='select-validation';validation.hidden=true;validation.textContent='Выберите вариант';validation.setAttribute('role','alert');
    wrapper.after(validation);
    const c={select,trigger,triggerText:text,menu,validation,items:[],index:0}; controls.push(c);
    // Programmatic writes such as a quick preset must update the closed label.
    if (nativeValue?.get && nativeValue?.set) Object.defineProperty(select,'value',{
      configurable:true, get(){return nativeValue.get.call(this);},
      set(v){nativeValue.set.call(this,v); refresh(c);}
    });
    select.addEventListener('invalid', event=>{
      event.preventDefault();close();c.validation.hidden=false;c.trigger.setAttribute('aria-invalid','true');
      if(!invalidFirst){invalidFirst=c.trigger;queueMicrotask(()=>{invalidFirst?.focus();invalidFirst=null;});}
    });
    select.addEventListener('change',()=>refresh(c));
    trigger.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();open(c);});
    trigger.addEventListener('keydown',event=>{
      if (event.key==='Escape' && opened===c){event.preventDefault();event.stopPropagation();close(true);return;}
      if (event.key==='Tab'){if(opened===c)close();return;}
      if (['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(event.key)) {
        event.preventDefault(); event.stopPropagation();
        if (opened!==c){open(c);return;}
        if (event.key==='Enter'||event.key===' '){const item=c.items[c.index];if(item)choose(c,item.option);return;}
        if (event.key==='Home')c.index=0;
        else if(event.key==='End')c.index=c.items.length-1;
        else c.index=Math.max(0,Math.min(c.items.length-1,c.index+(event.key==='ArrowDown'?1:-1)));
        activate(c);
      }
    });
    new MutationObserver(()=>{refresh(c);if(opened===c){render(c);position(c);}}).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','label','hidden','selected']});
    refresh(c);
  }
  document.addEventListener('pointerdown',event=>{if(opened&&!opened.menu.contains(event.target)&&!opened.trigger.contains(event.target))close();});
  document.addEventListener('scroll',event=>{if(opened&&!opened.menu.contains(event.target))position(opened);},true);
  window.addEventListener('resize',()=>{if(opened)position(opened);});
  for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close',()=>{if(opened&&dialog.contains(opened.select))close();});
  // Selection can be changed by other controls (preset buttons, source selection).
  document.addEventListener('click',()=>queueMicrotask(()=>controls.forEach(refresh)));
  document.addEventListener('input',()=>queueMicrotask(()=>controls.forEach(refresh)));
  document.addEventListener('change',()=>queueMicrotask(()=>controls.forEach(refresh)));
}
