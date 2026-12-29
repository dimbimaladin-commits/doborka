import { calculate } from './cutting.mjs';
import { COATINGS as BASE_COATINGS } from './catalog.mjs';
import { catalogChoice, numberChoice, CUSTOM } from './catalog-ui.mjs';
import { loadConfig, SETTINGS_KEY } from './admin-config.mjs';
import { mountAdmin } from './admin-ui.mjs';
import { mountProfileConstructor } from './profile-constructor.mjs';
import { mountWorkshopNavigation } from './stages.mjs';
import { photoInfo } from './photo-catalog.mjs';

const $ = id => document.getElementById(id);
const settings=loadConfig();
const {metals:METALS,coatings:COATINGS,colors:COLORS,thicknesses:THICKNESSES,locations:LOCATIONS,numberPresets:NUMBER_PRESETS,products:PRODUCTS}=settings.config.catalogs;
function productName(id,variant=''){
  const p=PRODUCTS.find(p=>p.id===id);
  return p?`${p.name}${variant?` · ${variant}`:''}`:'';
}
function colorsFor(coating){
  if(coating===BASE_COATINGS[0])return ['Без окраски — цинк'];
  if(coating===BASE_COATINGS[4])return ['Под дерево','Под камень'];
  return COLORS;
}
function applySettings(){
  const t=settings.config.texts;
  document.querySelector('.page-heading h1').textContent=t.pageTitle;
  document.querySelector('.page-heading .subtitle').textContent=t.subtitle;
  $('calculator-title').textContent=t.calculatorTitle;$('stock-title').textContent=t.stockTitle;
  $('product-heading').textContent=t.productHeading;$('receive-title').textContent=t.receiveTitle;
  for(const [name,value] of Object.entries(settings.config.theme))document.documentElement.style.setProperty(`--${name}`,value);
  const target=document.querySelector('.preset-buttons');target.replaceChildren();
  NUMBER_PRESETS['blank-width'].slice(0,8).forEach(width=>{
    const button=document.createElement('button');button.type='button';button.className='preset-button';button.dataset.blankPreset=width;
    button.setAttribute('aria-label',`Развёртка ${width} мм, длина 2000 мм`);button.setAttribute('aria-pressed','false');
    const strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=`${fmt(width,2)} мм`;small.textContent='Расчёт по текущему листу';button.append(strong,small);target.append(button);
  });
  target.closest('.quick-presets').hidden=!target.children.length;
  if(settings.error){const warning=document.createElement('p');warning.className='error-box';warning.setAttribute('role','alert');warning.textContent=settings.error;document.querySelector('main').prepend(warning);}
}
const STORAGE_KEY = 'doborka.sheet.workbench.v1';
const fmt = (n, digits=0) => Number(n).toLocaleString('ru-RU',{maximumFractionDigits:digits});
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const freshState = () => ({version:1,inventory:[],log:[],lastUndo:null});
let state=freshState(), activeId=null, filter='all', currentResult=null, currentParams=null, importedState=null, toastTimer;
let knownRaw=null, stale=false, damaged=false;
let profile=null,profileEdited=false;
const choices={},numberSync=[];
const syncNumbers=()=>numberSync.forEach(sync=>sync());
const choiceValue=id=>choices[id]?.get()??$(id).value.trim();
function selectedProduct(){
  const id=$('product-type').value,variant=choiceValue('product-variant');
  const result=id===CUSTOM?[choiceValue('product-type'),variant].filter(Boolean).join(' · '):productName(id,variant);
  const p=profile?.getProfile();
  return result&&profileEdited&&(!p?.modelName||p.modelDirty)?`${result} (эскиз или кромки изменены)`:result;
}
function configuredProductWidth(){
  if(profileEdited)return null;
  const product=PRODUCTS.find(p=>p.id===$('product-type').value),variant=choiceValue('product-variant');
  return product?(variant?(Object.hasOwn(product.variantWidths||{},variant)?product.variantWidths[variant]:null):product.blankWidth):null;
}
function hemDescription(){
  if(!selectedProduct()||!profile)return '';
  const hems=profile.getProfile().hems;
  const part=h=>h.enabled?`${String(h.length).replace('.',',')} мм`:'нет';
  return `Завальцовка: первая кромка — ${part(hems.start)}, вторая — ${part(hems.end)}`;
}
function profileDescription(){
  if(!profile||!selectedProduct())return '';
  const p=profile.getProfile();if(!p.valid||p.curved||!p.hasSketch)return '';
  return `Сечение: ${p.segments.map((s,i)=>`${fmt(s.length,2)} мм${i?` (поворот ${fmt(s.turn,2)}°)`:''}`).join('; ')}`;
}
function renderProductHelp(){
  const hasProduct=Boolean($('product-type').value),width=configuredProductWidth(),current=Number($('blank-width').value);
  if(!hasProduct)$('product-help').textContent='Выберите изделие, для которого нужны заготовки. Развёртку задают отдельно по чертежу цеха.';
  else if(profileEdited)$('product-help').textContent='Эскиз изменён. Укажите развёртку по чертежу с учётом выбранных завальцовок.';
  else if(width&&current===width)$('product-help').textContent=`Развёртка ${fmt(width,2)} мм взята из настроек и включает завальцовку. Сверьте эскиз и размеры по чертежу цеха.`;
  else if(width)$('product-help').textContent=`В настройках указана развёртка ${fmt(width,2)} мм с завальцовкой. Проверьте выбранный размер по наряду.`;
  else $('product-help').textContent='Выберите подтверждённую развёртку по чертежу с учётом завальцовок.';
  const item=PRODUCTS.find(p=>p.id===$('product-type').value);
  const info=photoInfo(item,choiceValue('product-variant'));
  if(info && Number($('part-length').value)>Math.max(Number($('sheet-width').value),Number($('sheet-length').value))) $('product-help').textContent+=` Длина заготовки ${fmt(Number($('part-length').value))} мм больше обеих сторон листа — она не поместится.`;
}
function refreshLocations(){
  const locations=LOCATIONS;
  ['receive-location','fact-location'].forEach(id=>choices[id].options(locations));
}
function refreshColors(reset=false){
  const coating=choiceValue('receive-coating'),current=choiceValue('receive-color');
  const values=colorsFor(coating);
  const zinc=coating===BASE_COATINGS[0];
  choices['receive-color'].options(zinc?[values[0]]:values,{value:zinc?values[0]:!reset||values.includes(current)?current:'',allowCustom:!zinc});
}
function setupCatalog(){
  for(const [id,values] of Object.entries(NUMBER_PRESETS))numberSync.push(numberChoice(id,values));
  const fieldOptions={
    'receive-metal':{placeholder:'Выберите металл',customLabel:'Другой металл…'},
    'receive-coating':{placeholder:'Выберите покрытие',customLabel:'Другое покрытие…'},
    'receive-color':{placeholder:'Выберите цвет',customLabel:'Другой цвет / рисунок…'},
    'receive-thickness':{placeholder:'Выберите толщину',customLabel:'Другая толщина…',numeric:true},
    'receive-location':{placeholder:'Не указано',customLabel:'Другое место…'},
    'fact-location':{placeholder:'Выберите место хранения',customLabel:'Другое место…'},
    'product-type':{placeholder:'Пока только заготовки',customLabel:'Другое изделие…'},
    'product-variant':{placeholder:'По чертежу цеха',customLabel:'Другие размеры / чертёж…'}
  };
  Object.entries(fieldOptions).forEach(([id,options])=>choices[id]=catalogChoice(id,options));
  choices['receive-metal'].options(METALS);
  choices['receive-coating'].options(COATINGS);
  choices['receive-thickness'].options(THICKNESSES);
  refreshColors();refreshLocations();
  const productSelect=$('product-type');
  for(const group of [...new Set(PRODUCTS.map(p=>p.group))]){
    const optgroup=document.createElement('optgroup');optgroup.label=group;
    PRODUCTS.filter(p=>p.group===group).forEach(p=>optgroup.append(new Option(p.name,p.id)));
    productSelect.append(optgroup);
  }
  productSelect.add(new Option('Другое изделие…',CUSTOM));
  function updateProduct(){
    const product=PRODUCTS.find(p=>p.id===productSelect.value);
    choices['product-variant'].options(product?.variants||[],{value:''});
    $('product-variant').disabled=!productSelect.value;
    profileEdited=false;
    profile?.setProduct(product || (productSelect.value===CUSTOM?{id:CUSTOM,name:'Своё изделие'}:null));
    const info=photoInfo(product);
    if(info){$('part-length').value=info.length;syncNumbers();}
    applyProductWidth();
    recalculate();
  }
  function applyProductWidth(){
    if(productSelect.value){$('blank-width').value=configuredProductWidth()??'';syncNumbers();}
    renderProductHelp();
  }
  productSelect.addEventListener('change',updateProduct);
  $('product-variant').addEventListener('change',()=>{
    profileEdited=false;
    const product=PRODUCTS.find(p=>p.id===productSelect.value)||(productSelect.value===CUSTOM?{id:CUSTOM,name:'Своё изделие'}:null);
    profile?.setProduct(product,choiceValue('product-variant'));
    applyProductWidth();recalculate();
  });
  $('receive-coating').addEventListener('change',()=>refreshColors(true));
  choices['product-variant'].options([]);$('product-variant').disabled=true;
}
const dimensions = item => `${fmt(item.width,2)} × ${fmt(item.length,2)} мм`;
const material = item => `${item.metal} · ${fmt(item.thickness,2)} мм · ${item.coating} · ${item.color}`;
const str = (v,max=120) => typeof v==='string' && v.length<=max;
const positive = (v,max=100000) => typeof v==='number' && Number.isFinite(v) && v>0 && v<=max;

function validateBackup(data){
  if(!data || typeof data!=='object' || data.version!==1 || !Array.isArray(data.inventory) || !Array.isArray(data.log)) throw new Error('Неизвестный формат копии. Нужен JSON-файл «Доборки», версия 1.');
  if(data.inventory.length>3000 || data.log.length>3000) throw new Error('В копии слишком много записей.');
  const ids=new Set();
  const inventory=data.inventory.map(item=>{
    if(!item || !str(item.id,100) || !item.id || ids.has(item.id) || !['sheet','remnant'].includes(item.type) || !positive(item.width) || !positive(item.length) || !positive(item.thickness,100) || item.thickness<0.01 || !Number.isInteger(item.quantity) || item.quantity<1 || item.quantity>100000 || !str(item.metal) || !item.metal.trim() || !str(item.coating) || !str(item.color) || !str(item.note) || (item.location!==undefined&&!str(item.location)) || !str(item.createdAt,40) || !Number.isFinite(Date.parse(item.createdAt))) throw new Error('Некорректные данные материала. Импорт отменён.');
    ids.add(item.id);
    return {id:item.id,type:item.type,width:item.width,length:item.length,thickness:item.thickness,quantity:item.quantity,metal:item.metal,coating:item.coating,color:item.color,note:item.note,location:item.location||'',createdAt:item.createdAt};
  });
  const log=data.log.map(entry=>{
    if(!entry || !str(entry.id,100) || !str(entry.time,40) || !Number.isFinite(Date.parse(entry.time)) || !str(entry.title,200) || !str(entry.detail,4000)) throw new Error('Некорректная запись журнала. Импорт отменён.');
    return {id:entry.id,time:entry.time,title:entry.title,detail:entry.detail};
  });
  return {version:1,inventory,log,lastUndo:null};
}

let loadError='';
try{
  const raw=localStorage.getItem(STORAGE_KEY);knownRaw=raw;
  if(raw){const parsed=JSON.parse(raw);state=validateBackup(parsed);if(parsed.lastUndo){try{const undo=validateBackup({...parsed.lastUndo,version:1});state.lastUndo={inventory:undo.inventory,log:undo.log};}catch{state.lastUndo=null;}}}
}catch(error){damaged=true;loadError='Не удалось прочитать сохранённые данные. Запись заблокирована, исходные данные не изменены. Восстановите склад из проверенной JSON-копии.';}

function writeWarning(message){
  let warning=$('write-warning');
  if(!warning){warning=document.createElement('p');warning.id='write-warning';warning.className='error-box';warning.setAttribute('role','alert');document.querySelector('main').prepend(warning);}
  warning.textContent=message;
  ['receive-open','receive-open-bottom','mobile-receive','fact-open','undo-last'].forEach(id=>$(id).disabled=true);
}
function markStale(){stale=true;writeWarning('Данные изменились в другой вкладке. Запись заблокирована: обновите страницу перед следующей операцией.');}
function save(allowRecovery=false){
  if(stale){markStale();return false;}
  if(damaged&&!allowRecovery){writeWarning(loadError);return false;}
  try{
    if(localStorage.getItem(STORAGE_KEY)!==knownRaw){markStale();return false;}
    const nextRaw=JSON.stringify(state);localStorage.setItem(STORAGE_KEY,nextRaw);knownRaw=nextRaw;return true;
  }catch{showToast('Не удалось сохранить данные. Скачайте JSON-копию; память браузера недоступна или заполнена.');return false;}
}
function mutate(title,detail,action){
  if(stale||damaged){writeWarning(stale?'Данные изменились в другой вкладке. Обновите страницу перед следующей операцией.':loadError);return false;}
  const before={inventory:structuredClone(state.inventory),log:structuredClone(state.log)};
  const previous=structuredClone(state);
  action();
  state.log.unshift({id:uid(),time:new Date().toISOString(),title,detail});
  state.log=state.log.slice(0,3000);
  state.lastUndo=before;
  if(!save()){state=previous;return false;}
  renderInventory();renderJournal();recalculate();return true;
}
function showToast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,5000);}
function showError(id,message){$(id).textContent=message;$(id).hidden=!message;}
function openDialog(id){$(id).showModal();}
function activeItem(){return state.inventory.find(item=>item.id===activeId && item.quantity>0);}
function readNumber(id){return Number($(id).value);}

function renderInventory(){
  $('stock-total').textContent=fmt(state.inventory.reduce((sum,item)=>sum+item.quantity,0));
  const list=$('stock-list');
  const items=state.inventory.filter(item=>filter==='all'||item.type===filter);
  if(!items.length){list.innerHTML=`<div class="empty-stock"><svg viewBox="0 0 70 65" aria-hidden="true"><path d="m9 24 25-14 28 13-26 15zM9 24v9l27 14 26-14v-10M9 33v9l27 14 26-14v-9M36 38v18"/><path d="m21 17 27 14" stroke-dasharray="2 3"/></svg><strong>${state.inventory.length?'Здесь пока пусто':'Склад пока пуст'}</strong><p>${state.inventory.length?'Материалов этого типа ещё нет.':'Добавьте листы или измеренные остатки.<br>Они появятся здесь и будут доступны<br>для раскроя.'}</p></div>`;return;}
  list.innerHTML=items.map(item=>`<button class="stock-card ${item.id===activeId?'active':''}" data-item-id="${escapeHtml(item.id)}" aria-pressed="${item.id===activeId}"><div class="stock-card-top"><span class="stock-kind">${item.type==='sheet'?'ЛИСТ':'ОСТАТОК'}</span><span class="stock-qty">${fmt(item.quantity)} шт.</span></div><strong>${dimensions(item)}</strong><p class="stock-details">${escapeHtml(item.metal)} · ${fmt(item.thickness,2)} мм<br>${escapeHtml(item.coating)} · ${escapeHtml(item.color)}</p><p class="stock-location">${item.location?`Где: ${escapeHtml(item.location)}`:'Место хранения не указано'}</p><div class="stock-foot"><span>${escapeHtml(item.note||'Без пометки')}</span><span>Выбрать →</span></div></button>`).join('');
  list.querySelectorAll('[data-item-id]').forEach(button=>button.addEventListener('click',()=>selectItem(button.dataset.itemId)));
}
function renderJournal(){
  $('log-count').textContent=fmt(state.log.length);$('undo-last').disabled=!state.lastUndo||stale||damaged;
  if(!state.log.length){$('journal-list').innerHTML='<div class="journal-empty"><span>↳</span><div><strong>Первые операции появятся здесь</strong>Приёмка, раскрой и возврат остатков — с датой и количеством.</div></div>';return;}
  $('journal-list').innerHTML=state.log.slice(0,30).map(entry=>`<div class="journal-entry"><span class="journal-time">${escapeHtml(new Date(entry.time).toLocaleString('ru-RU',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}))}</span><div><strong>${escapeHtml(entry.title)}</strong><p>${escapeHtml(entry.detail)}</p></div></div>`).join('');
}
function selectItem(id){
  activeId=id;const item=activeItem();if(!item){setManual();return;}
  $('sheet-width').value=item.width;$('sheet-length').value=item.length;
  $('sheet-width').disabled=true;$('sheet-length').disabled=true;
  syncNumbers();
  $('source-banner').classList.add('accepted');$('source-title').textContent=`${item.type==='sheet'?'Лист':'Остаток'} со склада · ${fmt(item.quantity)} шт.`;
  $('source-description').textContent=`${item.color} · ${fmt(item.thickness,2)} мм · ${item.coating}${item.location?` · ${item.location}`:''}`;
  $('source-state').textContent='ПРИНЯТ НА СКЛАД';
  renderInventory();recalculate();
  if(window.matchMedia('(max-width:760px)').matches)document.querySelector('.calculator-panel').scrollIntoView({behavior:'smooth',block:'start'});
}
function setManual(){
  activeId=null;$('sheet-width').disabled=false;$('sheet-length').disabled=false;$('source-banner').classList.remove('accepted');
  syncNumbers();
  $('source-title').textContent='Ручной расчёт';$('source-description').textContent='Размеры можно менять. Склад не списывается.';$('source-state').textContent='ПРЕДПРОСМОТР';renderInventory();recalculate();
}
function recalculate(){
  const params={sheetWidth:readNumber('sheet-width'),sheetLength:readNumber('sheet-length'),blankWidth:readNumber('blank-width'),partLength:readNumber('part-length'),kerf:readNumber('kerf'),trim:readNumber('trim'),allowRotation:$('allow-rotation').checked};
  currentParams=params;currentResult=null;
  profile?.refreshView();
  renderProductHelp();
  const product=selectedProduct();
  $('product-summary').hidden=!product;
  $('product-summary').textContent=product?`Заготовки для: ${product}. После раскроя — гибка и контроль изделия.`:'';
  renderPresets(params);
  $('settings-summary').textContent=`Рез ${fmt(params.kerf,2)} мм · кромка ${fmt(params.trim,2)} мм`;
  $('sheet-summary').querySelector('strong').textContent=Number.isFinite(params.sheetWidth*params.sheetLength)?`${fmt(params.sheetWidth*params.sheetLength/1e6,2)} м²`:'—';
  try{
    if(profileEdited&&!profile.getProfile().valid)throw new Error('Проверьте размеры и повороты полок в эскизе изделия.');
    if($('product-type').value===CUSTOM&&!choiceValue('product-type'))throw new Error('Укажите название своего изделия или выберите позицию из списка.');
    if($('product-variant').value===CUSTOM&&!choiceValue('product-variant'))throw new Error('Укажите размеры или обозначение чертежа своего варианта.');
    const result=calculate(params);currentResult=result;
    showError('calculation-error','');$('result-block').hidden=false;
    $('result-count').textContent=fmt(result.count);$('result-count-label').textContent=plural(result.count,['заготовка с листа','заготовки с листа','заготовок с листа']);
    $('result-size').textContent=`${fmt(result.partWidth,2)} × ${fmt(result.partHeight,2)} мм`;
    $('result-yield').textContent=`${fmt(result.yieldPercent,1)}%`;
    const remArea=result.remnants.reduce((sum,r)=>sum+r.width*r.height,0);
    $('result-remnant').textContent=`${fmt(remArea/1e6,3)} м²`;
    $('rotation-status').textContent=result.rotated?'Поворот на 90°':'Без поворота';
    const limitText=Array.isArray(result.limitations)?result.limitations.join(' '):result.limitations||'';
    $('limitations').textContent=`Рез ${fmt(params.kerf,2)} мм; подрезка каждого края ${fmt(params.trim,2)} мм. ${limitText}${result.rectangles.length<result.count?` На схеме показаны первые ${fmt(result.rectangles.length)} из ${fmt(result.count)} заготовок.`:''} Потери: рез ${fmt(result.cutLossArea/1e6,4)} м² · кромка ${fmt(result.trimLossArea/1e6,4)} м². Какие остатки сохранить, вы выберете при подтверждении раскроя.`;
    $('print-note').textContent=`${activeItem()?material(activeItem()):'Ручной расчёт — металл не выбран со склада'}. Лист ${fmt(params.sheetWidth,2)} × ${fmt(params.sheetLength,2)} мм. Развёртка ${fmt(params.blankWidth,2)} мм, длина ${fmt(params.partLength,2)} мм. ${product?`Для изделия: ${product}. ${hemDescription()}. ${profileDescription()?`${profileDescription()}. `:''}`:''}Развёртку подтвердить у гибщика.`;
    renderMap(result,params);renderRemnants(result);
  }catch(error){showError('calculation-error',error.message||'Проверьте размеры.');$('result-block').hidden=true;}
  const source=activeItem();
  $('fact-open').disabled=!source||!currentResult||currentResult.count<1||stale||damaged;
  if(source){$('fact-hint-title').textContent='Списание одного листа после подтверждения';$('fact-hint').textContent='Укажите годные заготовки, брак и проверьте размеры остатков.';}
  else{$('fact-hint-title').textContent='Сначала примите лист на склад';$('fact-hint').textContent='Расчёт можно проверить и распечатать уже сейчас.';}
}
function plural(n,forms){const r=n%100;return forms[r>=11&&r<=19?2:n%10===1?0:n%10>=2&&n%10<=4?1:2];}
function renderPresets(params){
  document.querySelectorAll('[data-blank-preset]').forEach(button=>{
    const width=Number(button.dataset.blankPreset);
    button.setAttribute('aria-pressed',String(params.blankWidth===width&&params.partLength===2000));
    try{
      const r=calculate({...params,blankWidth:width,partLength:2000});
      let tail=r.remnants.length?`остатки ${fmt(r.remnantArea/1e6,3)} м²`:'без остатка';
      if(r.remnants.length===1&&r.remnants[0].height===r.usableLength)tail=`остаток ${fmt(r.remnants[0].width,2)} мм`;
      button.querySelector('small').textContent=`${fmt(r.count)} шт. · ${tail}`;
    }catch{button.querySelector('small').textContent='Уточните размеры листа';}
  });
}
function renderRemnants(result){
  const grouped=new Map();result.remnants.forEach(r=>{const key=`${fmt(r.width,2)} × ${fmt(r.height,2)} мм`;grouped.set(key,(grouped.get(key)||0)+1);});
  $('remnants-summary').innerHTML=grouped.size?`<strong>Остатки по раскладке:</strong>${[...grouped].map(([size,qty])=>`<span class="remnant-tag">${size}${qty>1?` · ${qty} шт.`:''}</span>`).join('')}`:'<strong>Без свободных остатков</strong><span>Весь полезный лист занят заготовками.</span>';
}
function renderMap(result,p){
  const svg=$('cut-map'),sw=p.sheetWidth,sl=p.sheetLength,margin=Math.max(sw,sl)*.10,scale=Math.max(sw,sl)/2000,font=Math.max(sw,sl)*.025;
  svg.setAttribute('viewBox',`${-margin} ${-margin} ${sw+2*margin} ${sl+2*margin}`);
  const partLabels=result.count<=60;
  let markup=`<title>Лист ${fmt(sw,2)} на ${fmt(sl,2)} миллиметров. ${result.count} заготовок.</title><defs><pattern id="loss-hatch" patternUnits="userSpaceOnUse" width="${18*scale}" height="${18*scale}" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${18*scale}" stroke="#d5d9cd" stroke-width="${3*scale}"/></pattern></defs><rect x="0" y="0" width="${sw}" height="${sl}" fill="url(#loss-hatch)" stroke="#93a088" stroke-width="${3*scale}"/>`;
  result.remnants.forEach(r=>{markup+=`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" fill="#e3e9df" stroke="#aebca3" stroke-width="${2*scale}"/>`;if(r.width>font*5&&r.height>font*2){markup+=`<text x="${r.x+r.width/2}" y="${r.y+r.height/2}" text-anchor="middle" dominant-baseline="middle" fill="#839674" font-size="${font*.8}" font-family="Arial,sans-serif">ОСТАТОК</text>`;}});
  result.rectangles.forEach((r,i)=>{markup+=`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" fill="${i===0?'#edc376':'#f6dcaa'}" stroke="#c69c56" stroke-width="${2*scale}"/>`;if(partLabels){markup+=`<text x="${r.x+r.width/2}" y="${r.y+r.height/2}" dominant-baseline="middle" text-anchor="middle" fill="#9e7b3c" font-size="${Math.min(font,r.width*.5,r.height*.5)}" font-family="Arial,sans-serif">${i+1}</text>`;}});
  markup+=`<path d="M0 ${-margin*.42}H${sw}M0 ${-margin*.55}v${margin*.26}M${sw} ${-margin*.55}v${margin*.26}" fill="none" stroke="#a4af99" stroke-width="${2*scale}"/><text x="${sw/2}" y="${-margin*.60}" text-anchor="middle" fill="#8d9c7e" font-size="${font}" font-family="Arial,sans-serif">${fmt(sw,2)} мм</text><path d="M${-margin*.42} 0V${sl}M${-margin*.55} 0h${margin*.26}M${-margin*.55} ${sl}h${margin*.26}" fill="none" stroke="#a4af99" stroke-width="${2*scale}"/><text x="${-margin*.6}" y="${sl/2}" transform="rotate(-90 ${-margin*.6} ${sl/2})" text-anchor="middle" fill="#8d9c7e" font-size="${font}" font-family="Arial,sans-serif">${fmt(sl,2)} мм</text>`;
  svg.innerHTML=markup;
}

function openReceive(){
  choices['receive-metal'].options(METALS);
  choices['receive-coating'].options(COATINGS);
  choices['receive-thickness'].options(THICKNESSES);
  refreshColors();refreshLocations();syncNumbers();showError('receive-error','');openDialog('receive-dialog');
}
applySettings();
['receive-open','receive-open-bottom','mobile-receive'].forEach(id=>$(id).addEventListener('click',openReceive));
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.close).close()));
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}}));
$('calculator-form').addEventListener('submit',e=>e.preventDefault());
$('calculator-form').addEventListener('input',recalculate);
document.querySelectorAll('[data-blank-preset]').forEach(button=>button.addEventListener('click',()=>{
  $('blank-width').value=button.dataset.blankPreset;$('part-length').value=2000;syncNumbers();recalculate();
}));
$('manual-mode').addEventListener('click',setManual);
document.querySelectorAll('[data-stock-tab]').forEach(button=>button.addEventListener('click',()=>{filter=button.dataset.stockTab;document.querySelectorAll('[data-stock-tab]').forEach(tab=>{tab.classList.toggle('active',tab===button);tab.setAttribute('aria-selected',String(tab===button));});renderInventory();}));
$('receive-form').addEventListener('submit',event=>{
  event.preventDefault();
  const item={id:uid(),type:$('receive-type').value,width:readNumber('receive-width'),length:readNumber('receive-length'),quantity:readNumber('receive-quantity'),metal:choiceValue('receive-metal'),coating:choiceValue('receive-coating'),color:choiceValue('receive-color'),thickness:Number(choiceValue('receive-thickness')),note:$('receive-note').value.trim(),location:choiceValue('receive-location'),createdAt:new Date().toISOString()};
  try{validateBackup({version:1,inventory:[item],log:[]});}catch{showError('receive-error','Укажите размеры от 1 до 100 000 мм, целое количество от 1 до 100 000, металл, покрытие, цвет и толщину от 0,01 до 100 мм.');return;}
  if(!item.coating||!item.color){showError('receive-error','Укажите покрытие и цвет. Для металла без покрытия можно написать «Без покрытия».');return;}
  if(state.inventory.length>=3000){showError('receive-error','Достигнут лимит 3000 записей склада.');return;}
  const ok=mutate(`Принят ${item.type==='sheet'?'лист':'остаток'} · ${fmt(item.quantity)} шт.`,`${dimensions(item)} · ${material(item)}${item.note?` · ${item.note}`:''}${item.location?` · Где: ${item.location}`:''}`,()=>state.inventory.push(item));
  if(ok){$('receive-dialog').close();filter='all';document.querySelector('[data-stock-tab="all"]').click();selectItem(item.id);showToast('Материал принят на склад и выбран для раскроя.');}
});
$('fact-open').addEventListener('click',()=>{
  const item=activeItem();if(!item||!currentResult||!currentResult.count)return;
  $('fact-profile-row').hidden=!selectedProduct();$('fact-profile-checked').checked=false;
  showError('fact-error','');$('fact-good').value=currentResult.count;$('fact-bad').value=0;$('fact-good').max=currentResult.count;$('fact-bad').max=currentResult.count;$('fact-complete').checked=false;$('fact-measured').checked=false;
  $('fact-description').textContent=`${item.type==='sheet'?'Лист':'Остаток'} ${dimensions(item)} · ${material(item)}.${selectedProduct()?` Заготовки для: ${selectedProduct()}. ${hemDescription()}. ${profileDescription()?`${profileDescription()}.`:''}`:''}`;$('fact-plan-count').textContent=`${fmt(currentResult.count)} шт.`;
  refreshLocations();choices['fact-location'].set('');
  $('fact-remnants').innerHTML=currentResult.remnants.length?`<strong>Какие остатки сохранить?</strong><p class="remnant-policy">Отметьте пригодные куски. Невыбранные полосы будут записаны как отход.</p><div class="fact-remnant-options">${groupRemnants(currentResult.remnants).map((r,i)=>`<label class="fact-remnant-option"><input type="checkbox" data-remnant-index="${i}"><span>${fmt(r.width,2)} × ${fmt(r.length,2)} мм${r.quantity>1?` · ${r.quantity} шт.`:''}</span></label>`).join('')}</div>`:'<strong>Свободных остатков нет</strong>Весь полезный лист занят заготовками.';
  updateRemnantChoice();
  openDialog('fact-dialog');
});
function groupRemnants(remnants){const map=new Map();remnants.forEach(r=>{const key=`${r.width}|${r.height}`;if(map.has(key))map.get(key).quantity++;else map.set(key,{width:r.width,length:r.height,quantity:1});});return [...map.values()];}
function updateRemnantChoice(){
  const selected=$('fact-remnants').querySelectorAll('[data-remnant-index]:checked').length>0;
  $('measured-row').hidden=!selected;$('fact-location-row').hidden=!selected;
  if(!selected)$('fact-measured').checked=false;
}
$('fact-remnants').addEventListener('change',updateRemnantChoice);
$('fact-form').addEventListener('submit',event=>{
  event.preventDefault();const item=activeItem(),result=currentResult;
  if(!item||!result||result.count<1){showError('fact-error','Исходный материал больше не доступен.');return;}
  if(selectedProduct()&&!$('fact-profile-checked').checked){showError('fact-error','Сверьте форму изделия и ширину развёртки с чертежом цеха и подтвердите проверку.');return;}
  const good=readNumber('fact-good'),bad=readNumber('fact-bad');
  if(!Number.isInteger(good)||!Number.isInteger(bad)||good<0||bad<0||good+bad!==result.count){showError('fact-error',`Годные заготовки и брак должны в сумме дать ${fmt(result.count)} шт.`);return;}
  if(!$('fact-complete').checked){showError('fact-error','Подтвердите полный раскрой одного листа.');return;}
  const allRemnants=groupRemnants(result.remnants);
  const selected=new Set([...$('fact-remnants').querySelectorAll('[data-remnant-index]:checked')].map(input=>Number(input.dataset.remnantIndex)));
  const remnants=allRemnants.filter((r,i)=>selected.has(i));
  const discarded=allRemnants.filter((r,i)=>!selected.has(i));
  if(remnants.length&&!$('fact-measured').checked){showError('fact-error','Измерьте выбранные остатки и подтвердите совпадение с картой. При других размерах сначала исправьте расчёт.');return;}
  const location=choiceValue('fact-location');
  if(remnants.length&&!location){showError('fact-error','Укажите место хранения выбранных остатков: стеллаж, полка или зона.');return;}
  if(state.inventory.length+remnants.length>3000){showError('fact-error','Слишком много записей остатков. Факт не сохранён.');return;}
  const now=new Date().toISOString(),sourceCopy=structuredClone(item),paramsCopy={...currentParams};
  const describeRemnants=items=>items.map(r=>`${fmt(r.width,2)} × ${fmt(r.length,2)} мм (${r.quantity} шт.)`).join('; ');
  const product=selectedProduct();
  const detail=`Списан 1 ${item.type==='sheet'?'лист':'остаток'} ${dimensions(item)}. ${material(item)}. ${product?`Заготовки для: ${product}. ${hemDescription()}. ${profileDescription()?`${profileDescription()}. `:''}`:''}Заготовка ${fmt(paramsCopy.blankWidth,2)} × ${fmt(paramsCopy.partLength,2)} мм. Годных: ${good}; брак: ${bad}. Рез ${fmt(paramsCopy.kerf,2)} мм, подрезка ${fmt(paramsCopy.trim,2)} мм. ${remnants.length?`Сохранены остатки: ${describeRemnants(remnants)}. Где: ${location}.`:'Остатки на склад не возвращались.'}${discarded.length?` В отход: ${describeRemnants(discarded)}.`:''}`;
  const ok=mutate(`Полный раскрой · ${fmt(good)} годных / ${fmt(bad)} брак`,detail,()=>{
    item.quantity--;state.inventory=state.inventory.filter(i=>i.quantity>0);
    remnants.forEach(r=>state.inventory.push({...sourceCopy,...r,id:uid(),type:'remnant',location,note:`После раскроя ${new Date().toLocaleDateString('ru-RU')}`,createdAt:now}));
  });
  if(ok){$('fact-dialog').close();if(activeItem())selectItem(activeId);else setManual();showToast('Лист списан. Факт раскроя сохранён.');}
});
$('undo-last').addEventListener('click',()=>{
  if(!state.lastUndo||stale||damaged)return;
  const previous=structuredClone(state),undo=state.lastUndo;
  state.inventory=structuredClone(undo.inventory);state.log=structuredClone(undo.log);state.lastUndo=null;
  if(!save()){state=previous;return;}
  if(activeId&&!activeItem())activeId=null;
  renderInventory();renderJournal();if(activeItem())selectItem(activeId);else setManual();showToast('Последняя операция отменена. Склад и журнал восстановлены.');
});
$('print-map').addEventListener('click',()=>window.print());
$('backup-open').addEventListener('click',()=>{showError('import-error','');$('import-preview').hidden=true;$('import-confirm').hidden=true;$('import-file').value='';importedState=null;openDialog('backup-dialog');});
$('export-data').addEventListener('click',()=>{
  const blob=new Blob([JSON.stringify({version:1,exportedAt:new Date().toISOString(),inventory:state.inventory,log:state.log},null,2)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`doborka-backup-${new Date().toISOString().slice(0,10)}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);showToast('Копия подготовлена к скачиванию.');
});
$('import-file').addEventListener('change',async()=>{
  importedState=null;showError('import-error','');$('import-confirm').hidden=true;$('import-preview').hidden=true;
  const file=$('import-file').files[0];if(!file)return;
  if(file.size>10*1024*1024){showError('import-error','Файл слишком большой. Максимум — 10 МБ.');return;}
  try{
    importedState=validateBackup(JSON.parse(await file.text()));
    $('import-preview').textContent=`Проверка пройдена. Материалов: ${fmt(importedState.inventory.reduce((n,i)=>n+i.quantity,0))} шт., записей в журнале: ${fmt(importedState.log.length)}. Текущие данные будут заменены.`;
    $('import-preview').hidden=false;$('import-confirm').hidden=false;
  }catch(error){showError('import-error',error instanceof SyntaxError?'Файл не является корректным JSON.':error.message);}
});
$('import-confirm').addEventListener('click',()=>{
  if(!importedState)return;
  const previous=state;state=importedState;
  if(!save(true)){state=previous;return;}
  damaged=false;loadError='';$('write-warning')?.remove();$('receive-open').disabled=false;$('receive-open-bottom').disabled=false;$('mobile-receive').disabled=false;
  importedState=null;activeId=null;filter='all';document.querySelector('[data-stock-tab="all"]').click();renderJournal();setManual();$('backup-dialog').close();showToast('Склад и журнал восстановлены из копии.');
});
window.addEventListener('storage',event=>{
  if((event.key===STORAGE_KEY||event.key===null)&&event.newValue!==knownRaw)markStale();
  if(event.key===SETTINGS_KEY){stale=true;writeWarning('Настройки приложения изменились в другой вкладке. Обновите страницу, чтобы продолжить работу с актуальными справочниками.');}
});
setupCatalog();renderInventory();renderJournal();recalculate();if(loadError)writeWarning(loadError);else if(settings.error){stale=true;writeWarning('Настройки не удалось прочитать. Восстановите их в админке и обновите страницу, прежде чем проводить операции.');}

profile=mountProfileConstructor($('profile-constructor'),{onModelSelected:(name)=>{
  $('product-type').value=CUSTOM;$('product-type-custom').value=name;
  $('product-type').dispatchEvent(new Event('change',{bubbles:true}));
},onChange:(state)=>{
  if(!state.userEdited)return;
  if(state.reason!=='hem')choices['product-variant'].set('');
  profileEdited=true;$('blank-width').value='';syncNumbers();recalculate();
}});
mountWorkshopNavigation();

import { enhanceSelects } from './select-ui.mjs';
enhanceSelects();
const admin=mountAdmin({onSave:()=>location.reload()});
$('admin-open').addEventListener('click',()=>admin.open());
