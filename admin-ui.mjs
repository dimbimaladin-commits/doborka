import { defaults, validateConfig, loadConfig, saveConfig, exportConfig, parseConfig, PRE_PHOTO_SETTINGS_BACKUP_KEY, PRE_PDF_SETTINGS_BACKUP_KEY } from './admin-config.mjs';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const texts = [
  ['pageTitle','Заголовок страницы'],['subtitle','Описание под заголовком'],
  ['calculatorTitle','Заголовок карты раскроя'],['stockTitle','Заголовок склада'],
  ['productHeading','Вопрос над выбором изделия'],['receiveTitle','Заголовок приёмки']
];
const themes = [['paper','Фон приложения'],['ink','Цвет текста и кнопок'],['amber','Цвет акцента'],['green','Дополнительный цвет']];
const lists = [
  ['metals','Металлы','text'],['coatings','Покрытия','text'],['colors','Цвета материала','text'],
  ['thicknesses','Толщина металла, мм','number'],['locations','Места хранения','text']
];
const sizes = [
  ['sheet-width','Ширина листа при расчёте'],['sheet-length','Длина листа при расчёте'],
  ['receive-width','Ширина при приёмке'],['receive-length','Длина при приёмке'],
  ['blank-width','Ширина развёртки'],['part-length','Длина заготовки'],
  ['kerf','Ширина реза'],['trim','Обрезка каждого края']
];
const uid = () => globalThis.crypto?.randomUUID?.() || `product-${Date.now()}-${Math.random().toString(36).slice(2)}`;

// SHA-256 fallback for local HTTP previews where SubtleCrypto is unavailable.
// A local PIN prevents accidental edits; it is not server-side authentication.
export function sha256Fallback(bytes){
  const primes=[];
  for(let n=2;primes.length<64;n++)if(primes.every(p=>n%p!==0))primes.push(n);
  const k=primes.map(p=>(Math.cbrt(p)%1*4294967296)>>>0);
  const h=primes.slice(0,8).map(p=>(Math.sqrt(p)%1*4294967296)>>>0);
  const length=bytes.length, padded=Math.ceil((length+9)/64)*64, data=new Uint8Array(padded);
  data.set(bytes);data[length]=0x80;
  const view=new DataView(data.buffer), bits=length*8;
  view.setUint32(padded-8,Math.floor(bits/4294967296));view.setUint32(padded-4,bits>>>0);
  const rr=(v,n)=>(v>>>n)|(v<<(32-n));
  for(let pos=0;pos<padded;pos+=64){
    const w=new Uint32Array(64);for(let i=0;i<16;i++)w[i]=view.getUint32(pos+i*4);
    for(let i=16;i<64;i++){
      const a=w[i-15],b=w[i-2],s0=rr(a,7)^rr(a,18)^(a>>>3),s1=rr(b,17)^rr(b,19)^(b>>>10);
      w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0;
    }
    let [a,b,c,d,e,f,g,hh]=h;
    for(let i=0;i<64;i++){
      const s1=rr(e,6)^rr(e,11)^rr(e,25),ch=(e&f)^(~e&g),t1=(hh+s1+ch+k[i]+w[i])>>>0;
      const s0=rr(a,2)^rr(a,13)^rr(a,22),maj=(a&b)^(a&c)^(b&c),t2=(s0+maj)>>>0;
      hh=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
    }
    [a,b,c,d,e,f,g,hh].forEach((v,i)=>h[i]=(h[i]+v)>>>0);
  }
  return h.map(v=>v.toString(16).padStart(8,'0')).join('');
}

// The working draft is separate from stock, journal and saved configuration.
export function mountAdmin({onSave = () => {}} = {}) {
  let draft, initialRaw, damaged=false, recovery=false, dirty=false, pendingImport=null;
  const prepareDraft=value=>{const copy=structuredClone(value);copy.catalogs.products.forEach(p=>p.variantWidths=Object.assign(Object.create(null),p.variantWidths||{}));return copy;};
  const dialog = document.createElement('dialog');
  dialog.id = 'admin-dialog'; dialog.className = 'admin-dialog';
  dialog.setAttribute('aria-labelledby','admin-title');
  dialog.innerHTML = `<div class="admin-header"><div><p class="eyebrow">НАСТРОЙКИ ПРИЛОЖЕНИЯ</p><h2 id="admin-title">Админка</h2><p>Справочники, тексты и оформление</p></div><button type="button" class="close-button" data-admin-close aria-label="Закрыть настройки">×</button></div>
  <div class="admin-body"><div class="admin-intro"><strong>Настройки этого устройства</strong><span>Изменения сохраняются в этом браузере. Для переноса используйте файл настроек.</span></div><div class="admin-error" role="alert" hidden></div><div id="admin-content"></div>
  <section class="admin-section admin-transfer"><h3>Файл настроек</h3><p>Сохраните копию или перенесите настройки на другое устройство. Склад и журнал остаются отдельно.</p><div class="admin-transfer-actions"><button type="button" class="admin-secondary" data-admin-export>Скачать настройки</button><label class="admin-file">Выбрать файл<input type="file" accept="application/json,.json" data-admin-import hidden></label></div><div class="admin-import-preview" hidden></div><div class="admin-previous-settings" hidden><p>Перед заменой ассортимента сохранена копия прежних настроек этого устройства. Её можно скачать и при необходимости загрузить через «Выбрать файл». Восстановятся все настройки из копии, включая прежний ассортимент; склад и журнал не изменятся.</p><button type="button" class="admin-secondary" data-export-previous>Скачать прежние настройки</button></div></section>
  <section class="admin-section admin-pdf-backup" hidden><h3>Копия до обновления каталога из PDF</h3><p>Можно скачать настройки до добавления новых изделий и восстановить их через импорт. Склад и журнал не меняются.</p><button type="button" class="admin-secondary" data-export-pre-pdf>Скачать копию настроек</button></section>
  <section class="admin-section"><h3>PIN-код админки</h3><p>Код помогает избежать случайного изменения настроек на этом устройстве. Его можно сбросить на этом же устройстве.</p><button type="button" class="admin-secondary" data-change-pin>Изменить PIN-код</button></section><section class="admin-section admin-reset"><h3>Начальные настройки</h3><p>Восстановить справочники, тексты и цвета, с которых началась работа.</p><button type="button" class="admin-danger" data-admin-reset>Вернуть первоначальные настройки</button></section></div>
  <div class="admin-footer"><span>Изменения вступят в силу после сохранения.</span><div><button type="button" class="admin-secondary" data-admin-close>Отмена</button><button type="button" class="admin-primary" data-admin-save>Сохранить изменения</button></div></div>`;
  document.body.append(dialog);
  const body=dialog.querySelector('#admin-content'),errorBox=dialog.querySelector('.admin-error');
  const importPreview=dialog.querySelector('.admin-import-preview');
  const showError=message=>{errorBox.textContent=message;errorBox.hidden=!message;if(message)errorBox.scrollIntoView({block:'nearest'});};
  const clearImport=()=>{pendingImport=null;importPreview.hidden=true;importPreview.replaceChildren();dialog.querySelector('[data-admin-import]').value='';};
  function listRows(key, values, numeric, size=false) {
    return `<div class="admin-list" data-list="${escapeHtml(key)}" data-size="${size?'1':'0'}">${values.map((v,i)=>`<div class="admin-row"><label><span class="sr-only">Вариант ${i+1}</span><input data-row="${i}" type="${numeric?'number':'text'}" ${numeric?'step="any" inputmode="decimal"':'maxlength="120"'} value="${escapeHtml(v)}" placeholder="${numeric?'Размер, мм':'Название'}"></label><button type="button" class="admin-remove" data-remove="${i}" aria-label="Удалить ${escapeHtml(v || 'пустую строку')}">×</button></div>`).join('')}<button type="button" class="admin-add" data-add>+ Добавить вариант</button></div>`;
  }
  function render(){
    const textFields=texts.map(([key,label])=>`<label class="admin-field"><span>${label}</span><input maxlength="160" data-text="${key}" value="${escapeHtml(draft.texts[key])}"></label>`).join('');
    const themeFields=themes.map(([key,label])=>`<label class="admin-color-field"><span>${label}</span><span class="admin-color-input"><input type="color" data-theme="${key}" value="${escapeHtml(draft.theme[key])}"><code>${escapeHtml(draft.theme[key])}</code></span></label>`).join('');
    const catalogFields=lists.map(([key,label,type])=>`<details class="admin-card"><summary>${label}<span>${draft.catalogs[key].length} вариантов</span></summary>${listRows(key,draft.catalogs[key],type==='number')}</details>`).join('');
    const sizeFields=sizes.map(([key,label])=>`<details class="admin-card"><summary>${label}<span>мм · ${draft.catalogs.numberPresets[key].length} вариантов</span></summary>${listRows(key,draft.catalogs.numberPresets[key],true,true)}</details>`).join('');
    const products=draft.catalogs.products.map((p,i)=>`<details class="admin-product"><summary><span>${escapeHtml(p.name || 'Новое изделие')}</span><small>${escapeHtml(p.group || 'Укажите группу')}</small></summary><div class="admin-product-fields"><label class="admin-field"><span>Название изделия</span><input type="text" maxlength="120" data-product="${i}" data-field="name" value="${escapeHtml(p.name)}" placeholder="Например, угол наружный"></label><label class="admin-field"><span>Группа</span><input type="text" maxlength="120" data-product="${i}" data-field="group" value="${escapeHtml(p.group)}" placeholder="Например, фасад"></label><label class="admin-field"><span>Общая подтверждённая развёртка, мм</span><input type="number" min="1" max="100000" step="any" inputmode="decimal" data-product="${i}" data-field="blankWidth" value="${escapeHtml(p.blankWidth ?? '')}" placeholder="Не подтверждена"></label><p class="admin-variant-help">Укажите развёртку только после проверки чертежа цехом. Общая ширина используется при выборе изделия без варианта; для выбранного варианта нужна своя ширина.</p><div class="admin-variants"><strong>Варианты изделия</strong>${(p.variants||[]).map((name,j)=>`<div class="admin-variant-row"><label class="admin-field"><span>Вариант</span><input type="text" maxlength="120" data-product="${i}" data-variant-name="${j}" value="${escapeHtml(name)}" placeholder="Например, 50 × 50 мм"></label><label class="admin-field"><span>Развёртка, мм</span><input type="number" min="1" max="100000" step="any" inputmode="decimal" data-product="${i}" data-variant-width="${j}" value="${escapeHtml(p.variantWidths?.[name] ?? '')}" placeholder="Не задана"></label><button type="button" class="admin-remove" data-remove-variant="${j}" data-product-index="${i}" aria-label="Удалить вариант ${escapeHtml(name)}">×</button></div>`).join('')}<button type="button" class="admin-add" data-add-variant="${i}">+ Добавить вариант изделия</button></div><button type="button" class="admin-remove-product" data-remove-product="${i}">Удалить изделие</button></div></details>`).join('');
    body.innerHTML=`<section class="admin-section"><div class="admin-section-head"><div><span>01</span><h3>Тексты</h3></div><p>Заголовки и пояснения на рабочем экране</p></div><div class="admin-fields">${textFields}</div></section>
    <section class="admin-section"><div class="admin-section-head"><div><span>02</span><h3>Цвета приложения</h3></div><p>Выберите цвета для оформления</p></div><div class="admin-colors">${themeFields}</div></section>
    <section class="admin-section"><div class="admin-section-head"><div><span>03</span><h3>Материалы и места</h3></div><p>Откройте нужный список, чтобы изменить варианты</p></div>${catalogFields}</section>
    <section class="admin-section"><div class="admin-section-head"><div><span>04</span><h3>Размеры в списках</h3></div><p>Значения в миллиметрах. Свой размер всегда можно ввести вручную.</p></div>${sizeFields}</section>
    <section class="admin-section"><div class="admin-section-head"><div><span>05</span><h3>Изделия</h3></div><p>Название, группа и варианты размера. Развёртка подтверждается отдельно.</p></div><div class="admin-products">${products}</div><button type="button" class="admin-add admin-add-product" data-add-product>+ Добавить изделие</button></section>`;
  }
  function validatedDraft(){
    const copy=prepareDraft(draft);
    copy.catalogs.products.forEach(p=>{p.variantWidths=Object.fromEntries(Object.entries(p.variantWidths).map(([name,width])=>[name.trim(),width]));});
    return validateConfig(copy);
  }
  function save(){
    try{
      const validated=validatedDraft();
      saveConfig(validated,{expectedRaw:initialRaw,force:recovery});
      dirty=false;dialog.close();onSave(validated);
    }catch(error){showError(error.message || 'Не удалось сохранить настройки. Проверьте поля.');}
  }
  function close(){
    if(dirty && !window.confirm('Закрыть настройки без сохранения изменений?'))return;
    dirty=false;dialog.close();
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-admin-close')){close();return;}
    if(button.hasAttribute('data-admin-save')){save();return;}
    if(button.hasAttribute('data-change-pin')){showPin('change');return;}
    if(button.hasAttribute('data-admin-reset')){
      if(!window.confirm('Вернуть первоначальные настройки в редактор? После сохранения текущие справочники, тексты и цвета будут заменены. Склад и журнал не изменятся.'))return;
      draft=prepareDraft(defaults());recovery=damaged;dirty=true;clearImport();showError('');render();return;
    }
    if(button.hasAttribute('data-admin-export')){
      try{
        const data=exportConfig(validatedDraft());
        const blob=new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
        const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='doborka-nastroiki.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);showError('');
      }catch(error){showError(error.message||'Перед выгрузкой проверьте настройки.');}return;
    }
    if(button.hasAttribute('data-export-previous')){
      try{
        const raw=localStorage.getItem(PRE_PHOTO_SETTINGS_BACKUP_KEY);
        if(!raw)throw new Error('Прежняя копия настроек на этом устройстве не найдена.');
        const blob=new Blob([exportConfig(JSON.parse(raw))],{type:'application/json;charset=utf-8'});
        const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='doborka-prezhnie-nastroiki.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);showError('');
      }catch(error){showError(error.message||'Не удалось скачать прежние настройки.');}return;
    }
    if(button.hasAttribute('data-export-pre-pdf')){
      try{
        const raw=localStorage.getItem(PRE_PDF_SETTINGS_BACKUP_KEY);
        if(!raw)throw new Error('Копия до обновления каталога не найдена.');
        const blob=new Blob([exportConfig(JSON.parse(raw))],{type:'application/json;charset=utf-8'});
        const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='doborka-nastroiki-do-pdf.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);showError('');
      }catch(error){showError(error.message||'Не удалось скачать копию настроек.');}return;
    }
    if(button.hasAttribute('data-apply-import')){
      if(!pendingImport)return;
      if(!window.confirm('Загрузить настройки из файла в редактор? Текущие несохранённые изменения будут заменены.'))return;
      draft=prepareDraft(pendingImport);dirty=true;recovery=damaged;clearImport();showError('');render();return;
    }
    if(button.hasAttribute('data-add-product')){
      draft.catalogs.products.push({id:uid(),name:'',group:'',variants:[],blankWidth:null,variantWidths:Object.create(null)});dirty=true;render();const item=body.querySelector('.admin-product:last-child');if(item){item.open=true;item.querySelector('input').focus();}return;
    }
    if(button.hasAttribute('data-add-variant')){
      const i=Number(button.dataset.addVariant);draft.catalogs.products[i].variants.push('');dirty=true;render();const item=body.querySelectorAll('.admin-product')[i];item.open=true;[...item.querySelectorAll('[data-variant-name]')].pop()?.focus();return;
    }
    if(button.hasAttribute('data-remove-variant')){
      const i=Number(button.dataset.productIndex),j=Number(button.dataset.removeVariant),product=draft.catalogs.products[i],old=product.variants[j];
      if(!window.confirm(`Убрать вариант «${old || 'без названия'}» и его развёртку из справочника?`))return;
      product.variants.splice(j,1);delete product.variantWidths[old];dirty=true;render();body.querySelectorAll('.admin-product')[i].open=true;return;
    }
    if(button.hasAttribute('data-remove-product')){
      const i=Number(button.dataset.removeProduct),name=draft.catalogs.products[i]?.name||'новое изделие';
      if(!window.confirm(`Убрать «${name}» из списка изделий? Записи в журнале сохранятся.`))return;
      draft.catalogs.products.splice(i,1);dirty=true;render();return;
    }
    const list=button.closest('[data-list]');if(!list)return;
    const values=list.dataset.size==='1'?draft.catalogs.numberPresets[list.dataset.list]:draft.catalogs[list.dataset.list];
    if(button.hasAttribute('data-add')){
      values.push('');dirty=true;
      const key=list.dataset.list,size=list.dataset.size;
      render(); const rebuilt=body.querySelector(`[data-list="${CSS.escape(key)}"][data-size="${size}"]`)?.closest('details');
      if(rebuilt){rebuilt.open=true;[...rebuilt.querySelectorAll('input[data-row]')].pop()?.focus();}return;
    }
    if(button.hasAttribute('data-remove')){
      const i=Number(button.dataset.remove), value=values[i];
      if(!window.confirm(`Убрать «${value||'пустую строку'}» из списка? Склад и журнал не изменятся.`))return;
      values.splice(i,1);dirty=true;
      const listKey=list.dataset.list,size=list.dataset.size;render();const rebuilt=body.querySelector(`[data-list="${CSS.escape(listKey)}"][data-size="${size}"]`)?.closest('details');if(rebuilt)rebuilt.open=true;return;
    }
  });
  body.addEventListener('input',event=>{
    const input=event.target;
    if(input.dataset.text){draft.texts[input.dataset.text]=input.value;dirty=true;}
    if(input.dataset.theme){draft.theme[input.dataset.theme]=input.value;input.nextElementSibling.textContent=input.value;dirty=true;}
    if(input.hasAttribute('data-row')){
      const list=input.closest('[data-list]'),values=list.dataset.size==='1'?draft.catalogs.numberPresets[list.dataset.list]:draft.catalogs[list.dataset.list];
      values[Number(input.dataset.row)]=input.type==='number'?(input.value===''?'':Number(input.value)):input.value;dirty=true;
    }
    if(input.hasAttribute('data-product')){
      const product=draft.catalogs.products[Number(input.dataset.product)],key=input.dataset.field;
      if(input.hasAttribute('data-variant-name')){
        const j=Number(input.dataset.variantName),old=product.variants[j];
        if(old!==input.value){delete product.variantWidths[old];product.variants[j]=input.value;input.closest('.admin-variant-row').querySelector('[data-variant-width]').value='';}
      } else if(input.hasAttribute('data-variant-width')){
        const name=product.variants[Number(input.dataset.variantWidth)];
        if(input.value==='')delete product.variantWidths[name];else product.variantWidths[name]=Number(input.value);
      } else if(key==='blankWidth')product.blankWidth=input.value===''?null:Number(input.value);
      else product[key]=input.value;
      dirty=true;
      if(key==='name')input.closest('details').querySelector('summary span').textContent=input.value||'Новое изделие';
      if(key==='group')input.closest('details').querySelector('summary small').textContent=input.value||'Укажите группу';
    }
  });
  dialog.querySelector('[data-admin-import]').addEventListener('change',async event=>{
    pendingImport=null;importPreview.hidden=true;const file=event.target.files[0];if(!file)return;
    try{
      if(file.size>2*1024*1024)throw new Error('Файл больше 2 МБ.');
      pendingImport=parseConfig(await file.text());
      importPreview.innerHTML=`<strong>Файл проверен</strong><p>Изделий: ${pendingImport.catalogs.products.length}; материалов: ${pendingImport.catalogs.metals.length}. После загрузки проверьте и сохраните настройки.</p><button type="button" class="admin-secondary" data-apply-import>Загрузить в редактор</button>`;
      importPreview.hidden=false;showError('');
    }catch(error){showError(error.message||'Не удалось прочитать файл настроек.');}
  });
  function openEditor(){
    const loaded=loadConfig();draft=prepareDraft(loaded.config);initialRaw=loaded.raw;damaged=Boolean(loaded.error);recovery=false;dirty=false;clearImport();render();
    try{dialog.querySelector('.admin-previous-settings').hidden=!localStorage.getItem(PRE_PHOTO_SETTINGS_BACKUP_KEY);}catch{dialog.querySelector('.admin-previous-settings').hidden=true;}
    try{dialog.querySelector('.admin-pdf-backup').hidden=!localStorage.getItem(PRE_PDF_SETTINGS_BACKUP_KEY);}catch{dialog.querySelector('.admin-pdf-backup').hidden=true;}
    showError(loaded.error?'Сохранённые настройки повреждены. Импортируйте проверенный файл или восстановите первоначальные настройки. Исходные данные пока не изменены.':'');
    dialog.showModal();
  }
  const pinDialog=document.createElement('dialog');pinDialog.className='admin-pin-dialog';pinDialog.setAttribute('aria-labelledby','admin-pin-title');document.body.append(pinDialog);
  const PIN_KEY='doborka.admin.pin.v1';
  let pinMode='unlock';
  const toHex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  async function hashPin(pin,salt){
    const bytes=new TextEncoder().encode(`${salt}:${pin}`);
    if(globalThis.crypto?.subtle)return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
    return sha256Fallback(bytes);
  }
  function pinStored(){const raw=localStorage.getItem(PIN_KEY);if(!raw)return null;try{return JSON.parse(raw);}catch{return {invalid:true};}}
  function showPin(mode){
    pinMode=mode;
    let stored;try{stored=pinStored();}catch{stored={invalid:true};}
    if(mode==='unlock'&&!stored)pinMode='setup';
    const setup=pinMode==='setup',change=pinMode==='change';
    pinDialog.innerHTML=`<div class="admin-header-pin"><h2 id="admin-pin-title">${setup?'Создайте PIN-код':change?'Изменить PIN-код':'Вход в админку'}</h2><p>${setup?'Придумайте код из 4–8 цифр для этого устройства.':'Введите PIN-код этого устройства.'} Код ограничивает случайные изменения. Его можно сбросить на этом устройстве.</p></div>
      <div class="admin-error" role="alert" hidden></div><form id="admin-pin-form"><div class="admin-fields">
      ${!setup?'<label class="admin-field"><span>Текущий PIN-код</span><input type="password" inputmode="numeric" autocomplete="off" maxlength="8" data-pin-current required></label>':''}
      ${setup||change?'<label class="admin-field"><span>Новый PIN-код</span><input type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" data-pin-new required></label><label class="admin-field"><span>Повторите PIN-код</span><input type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" data-pin-repeat required></label>':''}</div>
      <div class="admin-pin-actions"><button type="button" class="admin-secondary" data-pin-cancel>Отмена</button><button type="submit" class="admin-primary">${setup?'Создать код':change?'Сохранить код':'Войти'}</button></div></form>
      ${!setup?'<p><button type="button" class="admin-danger" data-pin-reset>Сбросить PIN на устройстве</button></p>':''}`;
    pinDialog.showModal();pinDialog.querySelector('input')?.focus();
  }
  pinDialog.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-pin-cancel'))pinDialog.close();
    if(button.hasAttribute('data-pin-reset')){
      if(!window.confirm('Сбросить PIN на этом устройстве? Любой, у кого есть доступ к этому браузеру, сможет создать новый код. Настройки, склад и журнал сохранятся.'))return;
      try{localStorage.removeItem(PIN_KEY);pinDialog.close();showPin('setup');}
      catch{const e=pinDialog.querySelector('.admin-error');e.textContent='Не удалось сбросить PIN в этом браузере.';e.hidden=false;}
    }
  });
  pinDialog.addEventListener('submit',async event=>{
    event.preventDefault();const err=pinDialog.querySelector('.admin-error');err.hidden=true;
    try{
      const stored=pinStored();
      if(pinMode!=='setup'){
        const current=pinDialog.querySelector('[data-pin-current]').value;
        if(!stored?.salt||!stored?.hash||await hashPin(current,stored.salt)!==stored.hash)throw new Error('Неверный PIN-код. Попробуйте ещё раз или сбросьте его на устройстве.');
      }
      if(pinMode==='setup'||pinMode==='change'){
        const pin=pinDialog.querySelector('[data-pin-new]').value,repeat=pinDialog.querySelector('[data-pin-repeat]').value;
        if(!/^\d{4,8}$/.test(pin))throw new Error('PIN-код должен содержать от 4 до 8 цифр.');
        if(pin!==repeat)throw new Error('PIN-коды не совпадают.');
        const saltBytes=new Uint8Array(16);
        if(globalThis.crypto?.getRandomValues)crypto.getRandomValues(saltBytes);
        else for(let i=0;i<saltBytes.length;i++)saltBytes[i]=Math.floor(Math.random()*256);
        const salt=toHex(saltBytes),hash=await hashPin(pin,salt);
        localStorage.setItem(PIN_KEY,JSON.stringify({version:1,algorithm:'sha256',salt,hash}));
      }
      const mode=pinMode;pinDialog.close();if(mode!=='change'&&!dialog.open)openEditor();
    }catch(error){err.textContent=error.message||'Не удалось проверить PIN-код.';err.hidden=false;}
  });
  return {open(){showPin('unlock');}};
}
