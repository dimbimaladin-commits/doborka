// Separate from inventory, journal and administrator settings. A model never
// implies a confirmed flat blank width.
const KEY='doborka.workbench.models.v1';
const LIMIT=150;
function normalized(value){
  if(!value||typeof value!=='object'||typeof value.name!=='string')throw new Error('В модели не указано название.');
  const name=value.name.trim();if(!name||name.length>80)throw new Error('Название модели должно содержать от 1 до 80 символов.');
  const p=value.profile;
  if(!p||!Array.isArray(p.segments)||!p.segments.length||p.segments.length>10||!p.hems)throw new Error('В модели не указаны полки или кромки.');
  const segments=p.segments.map((s,i)=>{
    if(typeof s.length!=='number'||typeof s.turn!=='number')throw new Error('В модели длины и углы должны быть числами.');
    const length=s.length,turn=s.turn;
    if(!Number.isFinite(length)||length<1||length>10000||!Number.isFinite(turn)||turn < -180||turn > 180)throw new Error('Проверьте длины полок и углы модели.');
    return {length,turn:i?turn:0};
  });
  const hems={};
  for(const key of ['start','end']){
    const h=p.hems[key];if(!h||typeof h.enabled!=='boolean')throw new Error('Проверьте завальцовку модели.');
    if(typeof h.length!=='number')throw new Error('Проверьте длину завальцовки.');const length=h.length;if(!Number.isFinite(length)||length<0||length>10000||(h.enabled&&length<1))throw new Error('Проверьте длину завальцовки.');
    hems[key]={enabled:h.enabled,length};
  }
  const angle=p.initialAngle;if(typeof angle!=='number'||!Number.isFinite(angle)||angle < -360||angle > 360)throw new Error('Некорректный угол модели.');
  const partLength=p.partLength==null?null:p.partLength;
  if(partLength!==null&&(typeof partLength!=='number'||!Number.isFinite(partLength)||partLength<1||partLength>100000))throw new Error('Проверьте длину изделия.');
  return {name,profile:{segments,hems,initialAngle:angle,partLength}};
}
function read(){
  const raw=localStorage.getItem(KEY);if(raw===null)return [];
  const parsed=JSON.parse(raw);if(!parsed||parsed.version!==1||!Array.isArray(parsed.models)||parsed.models.length>LIMIT)throw new Error('Файл моделей повреждён.');
  return parsed.models.map(normalized);
}
function write(models){localStorage.setItem(KEY,JSON.stringify({version:1,models}));}
function elt(tag,attrs={},text=''){const node=document.createElement(tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);if(text)node.textContent=text;return node;}
export function mountSavedModels(container,{getProfile,onLoad}){
  const root=elt('section',{class:'saved-models','aria-label':'Свои модели'});
  const title=elt('h4',{},'Мои модели');
  const help=elt('p',{class:'saved-models-help'},'Модель с длиной изделия сохраняется на этом устройстве. После загрузки заново укажите проверенную ширину развёртки.');
  const row=elt('div',{class:'saved-models-row'}),name=elt('input',{type:'text',maxlength:'80',placeholder:'Название модели','aria-label':'Название модели'}),save=elt('button',{type:'button'},'Сохранить модель');row.append(name,save);
  const status=elt('p',{class:'saved-models-status','aria-live':'polite'}),list=elt('div',{class:'saved-models-list'});
  const tools=elt('div',{class:'saved-models-tools'}),download=elt('button',{type:'button'},'Скачать модели'),label=elt('label',{class:'saved-models-import'},'Загрузить модели');
  const file=elt('input',{type:'file',accept:'application/json,.json','aria-label':'Выбрать файл моделей'});label.append(file);tools.append(download,label);root.append(title,help,row,status,list,tools);container.append(root);
  let models=[],available=true;
  function refresh(){
    list.replaceChildren();if(!models.length){list.append(elt('p',{class:'saved-models-empty'},'Сохранённых моделей пока нет.'));return;}
    models.forEach((model,index)=>{
      const item=elt('div',{class:'saved-models-item'}),load=elt('button',{type:'button',class:'saved-models-load'},model.name),remove=elt('button',{type:'button',class:'saved-models-remove','aria-label':`Удалить модель ${model.name}`},'×');
      load.addEventListener('click',()=>{onLoad(model);name.value=model.name;status.textContent=`Модель «${model.name}» загружена. Проверьте ширину развёртки.`;});
      remove.addEventListener('click',()=>{if(!confirm(`Удалить модель «${model.name}»?`))return;try{const next=read();if(JSON.stringify(next[index])!==JSON.stringify(model))throw new Error('Список моделей изменён в другой вкладке. Обновите страницу.');next.splice(index,1);write(next);models=next;refresh();status.textContent='Модель удалена.';}catch(e){status.textContent=e.message;}});
      item.append(load,remove);list.append(item);
    });
  }
  try{models=read();}catch(e){available=false;download.textContent='Скачать исходные данные';status.textContent='Не удалось прочитать модели. Скачайте исходные данные и восстановите их из сохранённого файла.';}refresh();
  save.addEventListener('click',()=>{try{
    if(!available)throw new Error('Сохранение недоступно: сначала восстановите список моделей.');
    const profile=getProfile();if(!profile.valid||profile.curved)throw new Error('Перед сохранением укажите размеры и углы прямых полок.');
    if(profile.partLength===null||!Number.isFinite(profile.partLength)||profile.partLength<1||profile.partLength>100000)throw new Error('Перед сохранением укажите длину изделия от 1 до 100 000 мм.');
    const value=normalized({name:name.value,profile});const next=read();if(next.length>=LIMIT)throw new Error(`Можно сохранить до ${LIMIT} моделей.`);
    next.push(value);write(next);models=next;refresh();status.textContent=`Модель «${value.name}» сохранена.`;
  }catch(e){status.textContent=e.message||'Не удалось сохранить модель.';}});
  download.addEventListener('click',()=>{try{const body=available?JSON.stringify({type:'doborka-models',version:1,models:read()},null,2):localStorage.getItem(KEY);const blob=new Blob([body??''],{type:'application/json'});const url=URL.createObjectURL(blob),a=elt('a',{href:url,download:available?'doborka-modeli.json':'doborka-modeli-original.json'});a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{status.textContent='Не удалось скачать модели.';}});
  file.addEventListener('change',async()=>{try{
    const selected=file.files?.[0];if(!selected)return;if(selected.size>1024*1024)throw new Error('Файл моделей слишком большой.');
    const data=JSON.parse(await selected.text());if(data?.type!=='doborka-models'||data.version!==1||!Array.isArray(data.models))throw new Error('Выберите файл моделей «Доборки».');
    const incoming=data.models.map(normalized);let existing=[];try{existing=read();}catch{if(!confirm('Сохранённые модели повреждены. Заменить их данными из выбранного файла? Сначала можно скачать исходные данные.'))return;}
    if(existing.length+incoming.length>LIMIT)throw new Error(`Можно хранить до ${LIMIT} моделей.`);
    const next=[...existing,...incoming];write(next);models=next;available=true;download.textContent='Скачать модели';refresh();status.textContent=`Добавлено моделей: ${incoming.length}.`;
  }catch(e){status.textContent=e.message||'Не удалось прочитать файл моделей.';}finally{file.value='';}});
  window.addEventListener('storage',e=>{if(e.key===KEY){try{models=read();available=true;refresh();}catch{available=false;status.textContent='Список моделей изменён или повреждён в другой вкладке.';}}});
  return root;
}
