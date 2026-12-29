import { METALS, COATINGS, COLORS, THICKNESSES, LOCATIONS, NUMBER_PRESETS, PRODUCTS } from './catalog.mjs';

// Separate from the inventory/journal store. Settings never contain stock data.
export const SETTINGS_KEY = 'doborka.workbench.settings.v1';
export const PRE_PHOTO_SETTINGS_BACKUP_KEY = 'doborka.workbench.pre-photo-catalog.settings.v1';
export const PRE_PDF_SETTINGS_BACKUP_KEY = 'doborka.workbench.pre-pdf-catalog.settings.v1';
const CATALOG_REVISION = 3;
const clone = value => JSON.parse(JSON.stringify(value));
const TEXT_KEYS = ['pageTitle','subtitle','calculatorTitle','stockTitle','productHeading','receiveTitle'];
const THEME_KEYS = ['paper','ink','amber','green'];
const LIST_KEYS = ['metals','coatings','colors','locations'];
const PRESET_KEYS = Object.keys(NUMBER_PRESETS);
const validObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function fail(message){ throw new Error(message); }
function cleanText(value, label, max=120){
  if(typeof value!=='string' || !value.trim() || value.trim().length>max) fail(`${label}: укажите текст длиной до ${max} символов.`);
  return value.trim();
}
function strings(value,label,maxItems=200){
  if(!Array.isArray(value)||value.length>maxItems)fail(`${label}: неверный список (максимум ${maxItems} позиций).`);
  const seen=new Set();
  return value.map((v,i)=>{
    const item=cleanText(v,`${label}, строка ${i+1}`);
    const key=item.toLocaleLowerCase('ru-RU');
    if(item==='__custom__'||seen.has(key))fail(`${label}: повтор или недопустимое значение «${item}».`);
    seen.add(key);return item;
  });
}
function numbers(value,label,min,max){
  if(!Array.isArray(value)||value.length>200)fail(`${label}: неверный список размеров.`);
  const seen=new Set();
  return value.map((v,i)=>{
    if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail(`${label}, строка ${i+1}: укажите число от ${min} до ${max}.`);
    if(seen.has(v))fail(`${label}: повтор значения ${v}.`);
    seen.add(v);return v;
  });
}
export function defaults(){
  return {
    version:1,catalogRevision:CATALOG_REVISION,
    texts:{pageTitle:'Раскрой и доборка',subtitle:'Выберите металл и изделие, рассчитайте заготовки и сохраните остатки.',calculatorTitle:'Карта раскроя',stockTitle:'На складе',productHeading:'Для какого изделия режем?',receiveTitle:'Новый материал'},
    theme:{paper:'#f4f3ef',ink:'#222e36',amber:'#eaa544',green:'#526c60'},
    catalogs:{metals:clone(METALS),coatings:clone(COATINGS),colors:clone(COLORS),thicknesses:clone(THICKNESSES),locations:clone(LOCATIONS),numberPresets:clone(NUMBER_PRESETS),products:PRODUCTS.map(p=>({id:p.id,group:p.group,name:p.name,variants:clone(p.variants||[]),blankWidth:null,variantWidths:{}}))}
  };
}
export function validateConfig(value){
  if(!validObject(value)||value.version!==1||!validObject(value.texts)||!validObject(value.theme)||!validObject(value.catalogs))fail('Неверный формат настроек приложения.');
  const texts={},theme={},catalogs={};
  TEXT_KEYS.forEach(key=>{texts[key]=cleanText(value.texts[key],`Текст «${key}»`,key==='subtitle'?300:120);});
  THEME_KEYS.forEach(key=>{
    if(typeof value.theme[key]!=='string'||!/^#[0-9a-fA-F]{6}$/.test(value.theme[key]))fail(`Цвет «${key}»: используйте формат #RRGGBB.`);
    theme[key]=value.theme[key].toLowerCase();
  });
  LIST_KEYS.forEach(key=>{catalogs[key]=strings(value.catalogs[key],`Справочник «${key}»`);});
  catalogs.thicknesses=numbers(value.catalogs.thicknesses,'Толщины',0.01,100);
  if(!validObject(value.catalogs.numberPresets))fail('Не указаны списки типовых размеров.');
  catalogs.numberPresets={};
  PRESET_KEYS.forEach(key=>{
    const min=key==='kerf'||key==='trim'?0:1;
    const max=key==='kerf'?100:key==='trim'?10000:100000;
    catalogs.numberPresets[key]=numbers(value.catalogs.numberPresets[key],`Размеры «${key}»`,min,max);
  });
  if(!Array.isArray(value.catalogs.products)||value.catalogs.products.length>300)fail('Неверный список изделий (максимум 300).');
  const ids=new Set(),names=new Set();
  catalogs.products=value.catalogs.products.map((p,i)=>{
    if(!validObject(p))fail(`Изделие ${i+1}: неверная запись.`);
    const id=cleanText(p.id,`Изделие ${i+1}: идентификатор`,100);
    if(!/^[a-zA-Z0-9_-]+$/.test(id)||id==='__custom__'||ids.has(id))fail(`Изделие ${i+1}: идентификатор повторяется или некорректен.`);
    ids.add(id);
    const name=cleanText(p.name,`Изделие ${i+1}: название`),group=cleanText(p.group,`Изделие ${i+1}: группа`);
    const nameKey=`${group.toLocaleLowerCase('ru-RU')}\0${name.toLocaleLowerCase('ru-RU')}`;
    if(names.has(nameKey))fail(`Повтор изделия «${name}» в группе «${group}».`);
    names.add(nameKey);
    const variants=strings(p.variants??[],`Варианты «${name}»`,100);
    const blankWidth=p.blankWidth??null;
    if(blankWidth!==null && (typeof blankWidth!=='number'||!Number.isFinite(blankWidth)||blankWidth<1||blankWidth>100000||Math.abs(blankWidth*100-Math.round(blankWidth*100))>1e-7))fail(`Изделие «${name}»: ширина развёртки от 1 до 100 000 мм, не более двух знаков после запятой.`);
    const inputWidths=p.variantWidths??{};
    if(!validObject(inputWidths))fail(`Изделие «${name}»: неверные развёртки вариантов.`);
    const variantWidths=Object.create(null);
    for(const [variant,width] of Object.entries(inputWidths)){
      if(!variants.includes(variant))fail(`Изделие «${name}»: развёртка задана для неизвестного варианта «${variant}».`);
      if(typeof width!=='number'||!Number.isFinite(width)||width<1||width>100000||Math.abs(width*100-Math.round(width*100))>1e-7)fail(`Изделие «${name}», вариант «${variant}»: ширина развёртки от 1 до 100 000 мм, не более двух знаков после запятой.`);
      variantWidths[variant]=width;
    }
    return {id,group,name,variants,blankWidth,variantWidths};
  });
  const result={version:1,texts,theme,catalogs};
  if([2,CATALOG_REVISION].includes(value.catalogRevision))result.catalogRevision=value.catalogRevision;
  return result;
}
export function loadConfig(){
  let raw;
  try{raw=localStorage.getItem(SETTINGS_KEY);}catch{ return {config:defaults(),error:'Память браузера недоступна. Сохранить настройки пока невозможно.',raw:undefined}; }
  if(raw===null)return {config:defaults(),error:'',raw};
  let config;
  try{config=validateConfig(JSON.parse(raw));}
  catch{return {config:defaults(),error:'Не удалось прочитать сохранённые настройки. Исходные данные сохранены. Восстановите настройки из файла.',raw};}
  if(config.catalogRevision!==CATALOG_REVISION){
    // Add only five newly transcribed PDF entries. Preserve all prior user
    // edits/deletions and avoid collisions by both ID and group+name.
    const products=clone(config.catalogs.products);
    const key=p=>`${p.group.trim().toLocaleLowerCase('ru-RU')}\0${p.name.trim().toLocaleLowerCase('ru-RU')}`;
    const ids=new Set(products.map(p=>p.id)), names=new Set(products.map(key));
    // Install the full photo catalog for browsers that never received it;
    // for revision 2 add only the five new PDF entries, respecting deletions.
    const newIds=config.catalogRevision===2?/^photo-(27|28|29|30|31)$/:/^photo-\d\d$/;
    const additions=defaults().catalogs.products.filter(p=>newIds.test(p.id)&&!ids.has(p.id)&&!names.has(key(p)));
    if(products.length+additions.length>300)return {config,error:'Ассортимент не обновлён: превышен предел в 300 изделий. Удалите ненужные позиции в настройках.',raw};
    products.push(...additions);
    const updated={...config,catalogRevision:CATALOG_REVISION,catalogs:{...config.catalogs,products}};
    try{
      if(localStorage.getItem(PRE_PDF_SETTINGS_BACKUP_KEY)===null)localStorage.setItem(PRE_PDF_SETTINGS_BACKUP_KEY,raw);
      const migratedRaw=JSON.stringify(updated);
      localStorage.setItem(SETTINGS_KEY,migratedRaw);
      return {config:updated,error:'',raw:migratedRaw};
    }catch{return {config,error:'Не удалось обновить ассортимент: память браузера недоступна или заполнена. Прежние настройки сохранены.',raw};}
  }
  return {config,error:'',raw};
}
export function saveConfig(value,{expectedRaw,force=false}={}){
  const checked=validateConfig(value);
  // Saving or importing is an explicit user choice. Do not overwrite a restored
  // older assortment again on the next load.
  checked.catalogRevision=CATALOG_REVISION;
  let raw;
  try{raw=localStorage.getItem(SETTINGS_KEY);}catch{fail('Память браузера недоступна. Настройки не сохранены.');}
  if(expectedRaw!==undefined && raw!==expectedRaw)fail('Настройки изменились в другой вкладке. Обновите страницу и повторите.');
  if(raw!==null&&!force){try{validateConfig(JSON.parse(raw));}catch{fail('Сохранённые настройки повреждены. Для восстановления импортируйте проверенный файл настроек.');}}
  try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(checked));}catch{fail('Не удалось сохранить настройки: память браузера недоступна или заполнена.');}
  return checked;
}
export function exportConfig(value){
  return JSON.stringify({format:'doborka-settings',version:1,config:validateConfig(value)},null,2);
}
export function parseConfig(text){
  if(typeof text!=='string'||text.length>2*1024*1024)fail('Файл настроек слишком большой или недоступен.');
  let data;try{data=JSON.parse(text);}catch{fail('Файл настроек содержит неверный JSON.');}
  if(!validObject(data)||data.format!=='doborka-settings'||data.version!==1)fail('Это не файл настроек «Доборки» версии 1.');
  return validateConfig(data.config);
}
