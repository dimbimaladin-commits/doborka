const $=id=>document.getElementById(id);
export const CUSTOM='__custom__';
export function catalogChoice(id,{placeholder='Выберите вариант',customLabel='Другой вариант…',numeric=false}={}){
  const select=$(id),input=$(`${id}-custom`);
  function visibility(){
    const custom=select.value===CUSTOM;
    input.hidden=!custom;input.disabled=!custom;input.required=custom&&select.required;
  }
  function get(){return select.value===CUSTOM?input.value.trim():select.value;}
  function set(value){
    const text=String(value??'');
    if([...select.options].some(o=>o.value===text))select.value=text;
    else if(text&&[...select.options].some(o=>o.value===CUSTOM)){select.value=CUSTOM;input.value=text;}
    else select.value='';
    visibility();
  }
  function options(values,{value=get(),allowCustom=true}={}){
    select.replaceChildren(new Option(placeholder,''));
    [...new Set(values.filter(v=>v!==''&&v!=null).map(String))].forEach(v=>select.add(new Option(numeric?`${Number(v).toLocaleString('ru-RU')} мм`:v,v)));
    if(allowCustom)select.add(new Option(customLabel,CUSTOM));
    set(value);
  }
  select.addEventListener('change',()=>{visibility();if(select.value===CUSTOM)input.focus();});
  return {get,set,options};
}
export function numberChoice(id,values){
  const input=$(id),select=$(`${id}-choice`),wrap=input.closest('.input-wrap')||input;
  [...new Set(values)].forEach(n=>select.add(new Option(`${Number(n).toLocaleString('ru-RU')} мм`,String(n))));
  // Numeric choices never need an empty state: the current value is shown.
  select.options[0]?.remove();select.add(new Option('Свой размер…',CUSTOM));
  function sync(){
    const same=[...select.options].find(o=>o.value!==CUSTOM&&input.value!==''&&Number(o.value)===Number(input.value));
    select.value=same?same.value:CUSTOM;
    wrap.hidden=Boolean(same);select.disabled=input.disabled;
  }
  select.addEventListener('change',()=>{
    const custom=select.value===CUSTOM;wrap.hidden=!custom;
    if(custom)input.focus();
    else{input.value=select.value;input.dispatchEvent(new Event('input',{bubbles:true}));}
  });
  sync();return sync;
}
