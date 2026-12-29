import { calculate } from './cutting.mjs';

// A partial last source is cut in the same guillotine order as cutting.mjs:
// first vertical strips, then blanks from each strip. A separating cut is
// charged only if material remains after the last requested part.
const EPS=1e-7;
const clean=n=>Math.round(n*1e6)/1e6;
function consumed(dimension,part,count,kerf){
  if(!count)return 0;
  const occupied=count*part+(count-1)*kerf;
  const gap=dimension-occupied;
  const separation=gap>EPS?Math.min(kerf,gap):0;
  return clean(occupied+separation);
}
function partialRemainder(one,count){
  const complete=Math.floor(count/one.rows),remainder=count%one.rows;
  const columns=complete+(remainder?1:0);
  const usedWidth=consumed(one.usableWidth,one.partWidth,columns,one.kerf);
  const remnants=[];
  const right=clean(one.usableWidth-usedWidth);
  if(right>EPS)remnants.push({width:right,height:one.usableLength});
  const fullHeight=consumed(one.usableLength,one.partHeight,one.rows,one.kerf);
  const tail=clean(one.usableLength-fullHeight);
  for(let c=0;c<complete;c++)if(tail>EPS)remnants.push({width:one.partWidth,height:tail});
  if(remainder){
    const partHeight=consumed(one.usableLength,one.partHeight,remainder,one.kerf);
    const tailHeight=clean(one.usableLength-partHeight);
    if(tailHeight>EPS)remnants.push({width:one.partWidth,height:tailHeight});
  }
  const remnantArea=clean(remnants.reduce((total,r)=>total+r.width*r.height,0));
  const blankArea=clean(count*one.partWidth*one.partHeight);
  const cutLossArea=Math.max(0,clean(one.usableWidth*one.usableLength-blankArea-remnantArea));
  return {count,remnants,remnantArea,cutLossArea};
}
export function calculateBatch(params, requested, {partialLast=true}={}) {
  const target=Number(requested);
  if (!Number.isSafeInteger(target)||target<1||target>100000) throw new Error('Укажите количество изделий целым числом от 1 до 100 000.');
  const one=calculate(params);
  if (!one.count) return {requested:target,perSheet:0,sheets:0,produced:0,extra:0,one,remnants:[],remnantArea:0,cutLossArea:0,trimLossArea:0,partialSheet:null};
  const fullSheets=partialLast?Math.floor(target/one.count):Math.ceil(target/one.count);
  const remaining=partialLast?target%one.count:0;
  const partialSheet=remaining?partialRemainder(one,remaining):null;
  const sheets=fullSheets+(partialSheet?1:0);
  const produced=fullSheets*one.count+(partialSheet?.count||0);
  const bySize=new Map();
  const addRemnant=(item,quantity)=>{
    const key=`${item.width}|${item.height}`;
    if(!bySize.has(key))bySize.set(key,{width:item.width,height:item.height,quantity:0});
    bySize.get(key).quantity+=quantity;
  };
  if(fullSheets)for(const item of one.remnants)addRemnant(item,fullSheets);
  if(partialSheet)for(const item of partialSheet.remnants)addRemnant(item,1);
  return {requested:target,perSheet:one.count,sheets,fullSheets,produced,extra:produced-target,one,partialSheet,remnants:[...bySize.values()],
    remnantArea:clean(one.remnantArea*fullSheets+(partialSheet?.remnantArea||0)),
    cutLossArea:clean(one.cutLossArea*fullSheets+(partialSheet?.cutLossArea||0)),trimLossArea:clean(one.trimLossArea*sheets)};
}

const fmt=(n,d=0)=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:d}).format(n);
const area=n=>fmt(n/1e6,4);
const n=id=>Number(document.getElementById(id).value);
export function mountBatchPlan(){
  const form=document.getElementById('calculator-form'),result=document.getElementById('result-block');
  if(!form||!result)return;
  const box=document.createElement('section');box.className='batch-plan';box.setAttribute('aria-labelledby','batch-plan-title');
  box.innerHTML=`<div class="batch-head"><div><span class="batch-kicker">ПЛАН ПРОИЗВОДСТВА</span><h3 id="batch-plan-title">Сколько листов нужно?</h3><p>Расчёт партии одинаковых изделий из материала с выбранными выше размерами.</p></div><label class="batch-quantity">Нужно изделий, шт.<input id="batch-quantity" type="number" min="1" max="100000" step="1" value="1" inputmode="numeric"></label></div><label class="batch-mode">Последний лист<select id="batch-mode"><option value="partial">Резать до нужного количества</option><option value="full">Раскроить полностью</option></select></label><div class="batch-message" role="status" aria-live="polite"></div><div class="batch-result"></div>`;
  result.before(box);
  const q=box.querySelector('#batch-quantity'),mode=box.querySelector('#batch-mode'),message=box.querySelector('.batch-message'),output=box.querySelector('.batch-result');
  function update(){
    try{
      if(result.hidden){message.textContent='Чтобы рассчитать партию, заполните размеры и проверьте параметры изделия.';output.replaceChildren();return;}
      if(!q.value.trim())throw new Error('Укажите количество изделий.');
      const p={sheetWidth:n('sheet-width'),sheetLength:n('sheet-length'),blankWidth:n('blank-width'),partLength:n('part-length'),kerf:n('kerf'),trim:n('trim'),allowRotation:document.getElementById('allow-rotation').checked};
      const partial=mode.value==='partial';const b=calculateBatch(p,q.value,{partialLast:partial});
      if(!b.perSheet){message.textContent='Заготовка не помещается на лист выбранного размера. Проверьте длину, ширину, подрезку и поворот.';output.replaceChildren();return;}
      message.textContent=(partial?(b.partialSheet?`С последнего листа: ${fmt(b.partialSheet.count)} шт.; остальные листы режутся полностью.`:'Заказ кратен выходу с листа: все листы режутся полностью.'):'Каждый лист, включая последний, режется полностью.')+' Одна заготовка — одно изделие, без учёта брака. Наличие на складе не проверяется.';
      const rem=b.remnants.length?b.remnants.map(r=>`<li><strong>${fmt(r.width,2)} × ${fmt(r.height,2)} мм</strong><span>${fmt(r.quantity)} шт.</span></li>`).join(''):'<li>Свободных прямоугольных остатков нет</li>';
      output.innerHTML=`<div class="batch-stats"><div><strong>${fmt(b.sheets)}</strong><span>листов / одинаковых кусков</span></div><div><strong>${fmt(b.perSheet)}</strong><span>заготовок с одного</span></div><div><strong>${fmt(b.produced)}</strong><span>заготовок всего</span></div><div><strong>${fmt(b.extra)}</strong><span>сверх заказа</span></div></div><div class="batch-remnants"><div><strong>Остатки со всей партии</strong><span>${area(b.remnantArea)} м² · измерьте перед использованием</span></div><ul>${rem}</ul></div><p class="batch-loss">Потери на рез: ${area(b.cutLossArea)} м² · обрезка краёв: ${area(b.trimLossArea)} м². Сверх заказа — готовые заготовки, не отход. Ширина развёртки уже включает выбранную завальцовку.</p><p class="batch-foot">Предварительный расчёт без смешивания разных изделий. Схема ниже показывает полный лист, не частичный последний. Учёт склада подтверждает только полный раскрой одного листа; частичный последний лист пока нельзя провести в учёте.</p>`;
    }catch(error){message.textContent=error.message||'Проверьте параметры раскроя.';output.replaceChildren();}
  }
  q.addEventListener('input',update);mode.addEventListener('change',update);
  form.addEventListener('input',()=>queueMicrotask(update));
  form.addEventListener('change',()=>queueMicrotask(update));
  document.addEventListener('click',()=>queueMicrotask(update));
  update();
}
if(typeof document!=='undefined'){
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountBatchPlan,{once:true});
  else mountBatchPlan();
}
