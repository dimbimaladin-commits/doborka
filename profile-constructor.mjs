import { createCustomProfileDraw } from './custom-profile-draw.mjs';
import { createPhotoTrace } from './photo-trace.mjs';
import { photoInfo } from './photo-catalog.mjs';
import { getPdfPreset } from './pdf-product-presets.mjs';
import { mountSavedModels } from './saved-models.mjs';
import { drawPreview3D } from './profile-preview-3d.mjs';
// This is a drafting sketch, not a bending or blank-development calculation.
const MAX_SEGMENTS = 10;
const MAX_LENGTH = 10000;
const SVG_NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, text = '') {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key,value]) => node.setAttribute(key,value));
  if (text) node.textContent = text;
  return node;
}
function svgEl(tag, attrs = {}, text = '') {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key,value]) => node.setAttribute(key,value));
  if(text) node.textContent = text;
  return node;
}
function sample(product){
  const id = product?.id || '';
  // Illustrative straight-segment outlines; manufacturer profiles differ.
  if (id==='outer-complex'||id==='inner-complex') {const d=id==='inner-complex'?-1:1; return [{length:20,turn:0},{length:50,turn:90*d},{length:50,turn:-90*d},{length:20,turn:90*d}];}
  if (id==='outer-angle'||id==='inner-angle') return [{length:50,turn:0},{length:50,turn:id==='inner-angle' ? -90 : 90}];
  if (id==='window-receiver'||id==='j-profile')return [{length:15,turn:0},{length:50,turn:90},{length:20,turn:90},{length:12,turn:90}];
  if (id==='h-profile')return [{length:20,turn:0},{length:25,turn:90},{length:30,turn:-90},{length:25,turn:-90},{length:20,turn:90}];
  if (id==='window-complex')return [{length:15,turn:0},{length:80,turn:-90},{length:20,turn:90},{length:12,turn:-90}];
  if (id==='window-trim'||id==='cover-strip')return [{length:15,turn:0},{length:100,turn:-90},{length:15,turn:-90}];
  if (id==='finish'||id==='start')return [{length:20,turn:0},{length:35,turn:90},{length:15,turn:-90}];
  if (id==='eaves')return [{length:70,turn:0},{length:60,turn:-90},{length:10,turn:-90}];
  if (id==='drip')return [{length:55,turn:0},{length:35,turn:-90},{length:10,turn:45}];
  if (id==='abutment')return [{length:70,turn:0},{length:50,turn:90},{length:12,turn:-90}];
  if (id==='window-sill'||id==='base-sill'||/отлив/i.test(product?.name||''))return [{length:20,turn:0},{length:120,turn:-90},{length:20,turn:90}];
  if (id==='ridge'||/конёк|конек/i.test(product?.name||''))return [{length:100,turn:0},{length:100,turn:-90}];
  if (id==='valley'||/ендова/i.test(product?.name||''))return [{length:100,turn:0},{length:100,turn:90}];
  if (id==='window-slope'||id==='window-complex'||id==='wind'||/откос|ветров|торцевая/i.test(product?.name||''))return [{length:25,turn:0},{length:100,turn:-90},{length:25,turn:90}];
  if (id==='h-profile'||id==='j-profile')return [{length:20,turn:0},{length:70,turn:90},{length:20,turn:90}];
  return [{length:100,turn:0},{length:50,turn:90}];
}
// Dimensions copied from the source catalog. The angles of the L and U
// contours are visual estimates: the photographed drawings do not specify
// their exact numerical values. Hems are managed separately by the operator.
export function photoPreset(product,variant=''){
  return getPdfPreset(product,variant);
}
export function mountProfileConstructor(container, {onChange=()=>{},onModelSelected=()=>{}}={}) {
  let currentProduct=null, currentVariant='', segments=[], initialAngle=0, activeModelName='', modelDirty=false, loadedPartLength=null;
  let zoom=1, panX=0, panY=0;
  let hems={start:{enabled:true,length:15},end:{enabled:true,length:15}};
  const root=el('section',{class:'profile-editor','aria-label':'Эскиз изделия'});
  const heading=el('div',{class:'profile-heading'});
  const headingBody=el('div');
  headingBody.append(el('span',{class:'profile-eyebrow'},'ФОРМА ИЗДЕЛИЯ'),el('h3',{},'Эскиз сечения'));
  heading.append(headingBody);
  const note=el('p',{class:'profile-help'},'Это условный эскиз по осевой линии: проверьте размеры, гибы и ширину развёртки по чертежу цеха.');
  const productName=el('p',{class:'profile-name'});
  const photoReference=el('div',{hidden:''});
  const photoHeading=el('p',{class:'profile-list-heading'},'Схема из каталога АЗПТС');
  const photoImage=el('img',{alt:'Схема изделия и размеры из каталога АЗПТС',loading:'lazy'});
  Object.assign(photoImage.style,{display:'block',width:'100%',maxWidth:'400px',height:'auto',margin:'10px auto',borderRadius:'8px',border:'1px solid #dce5d9'});
  const photoNote=el('p',{class:'profile-help'});const photoWarning=el('p',{class:'profile-round',hidden:''});
  photoReference.append(photoHeading,photoImage,photoNote,photoWarning);
  const showEditor=el('button',{type:'button',class:'profile-draw-open',hidden:''},'Открыть редактор полок');
  const editorDisclaimer=el('p',{class:'profile-round',hidden:''});
  const roundNotice=el('p',{class:'profile-round',hidden:''},'Полукруглая форма содержит кривую и не может быть точно изображена прямыми полками. Уточните чертёж и возможность изготовления в цехе.');
  const map=el('div',{class:'profile-map'});
  const svg=svgEl('svg',{role:'img','aria-label':'Условный эскиз сечения изделия',viewBox:'0 0 300 170'});
  const view3d=svgEl('svg',{role:'img','aria-label':'Условный объёмный вид изделия',viewBox:'0 0 300 180',hidden:''});
  const viewModes=el('div',{class:'profile-view-modes','aria-label':'Вид изделия'});
  const sectionView=el('button',{type:'button',class:'profile-view-button active','aria-pressed':'true'},'Сечение');
  const volumeView=el('button',{type:'button',class:'profile-view-button','aria-pressed':'false'},'Объёмный вид');
  viewModes.append(sectionView,volumeView);
  function showView(volume){svg.toggleAttribute('hidden',volume);view3d.toggleAttribute('hidden',!volume);viewportControls.hidden=volume;sectionView.classList.toggle('active',!volume);volumeView.classList.toggle('active',volume);sectionView.setAttribute('aria-pressed',String(!volume));volumeView.setAttribute('aria-pressed',String(volume));}
  sectionView.addEventListener('click',()=>showView(false));volumeView.addEventListener('click',()=>showView(true));
  const viewportControls=el('div',{class:'profile-viewport-controls','aria-label':'Масштаб эскиза'});
  const zoomOut=el('button',{type:'button',class:'profile-zoom-button','aria-label':'Уменьшить эскиз'},'−');
  const zoomIn=el('button',{type:'button',class:'profile-zoom-button','aria-label':'Увеличить эскиз'},'+');
  const resetView=el('button',{type:'button',class:'profile-zoom-button'},'По размеру');
  viewportControls.append(zoomOut,zoomIn,resetView);
  map.append(viewModes,svg,view3d,viewportControls,el('p',{class:'profile-map-legend'},'Перемещайте сечение пальцем · завальцовки отмечены оранжевым'));
  function updateViewport(){const width=300/zoom,height=170/zoom;svg.setAttribute('viewBox',`${150-width/2+panX} ${85-height/2+panY} ${width} ${height}`);}
  function changeZoom(factor){zoom=Math.max(0.5,Math.min(4,zoom*factor));updateViewport();}
  zoomIn.addEventListener('click',()=>changeZoom(1.35));zoomOut.addEventListener('click',()=>changeZoom(1/1.35));
  resetView.addEventListener('click',()=>{zoom=1;panX=0;panY=0;updateViewport();});
  let drag=null;
  svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};svg.setPointerCapture(e.pointerId);});
  svg.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const rect=svg.getBoundingClientRect();const unit=Math.max((300/zoom)/rect.width,(170/zoom)/rect.height);panX-=(e.clientX-drag.x)*unit;panY-=(e.clientY-drag.y)*unit;drag.x=e.clientX;drag.y=e.clientY;updateViewport();});
  const stopDrag=e=>{if(drag?.id===e.pointerId)drag=null;};svg.addEventListener('pointerup',stopDrag);svg.addEventListener('pointercancel',stopDrag);svg.addEventListener('lostpointercapture',stopDrag);
  const list=el('div',{class:'profile-segments'});
  const labels=el('p',{class:'profile-list-heading'},'Полки и изгибы');
  const instruction=el('p',{class:'profile-turn-help'},'Поворот каждой следующей полки: 0° — прямо, +90° и −90° — загибы в разные стороны.');
  const add=el('button',{type:'button',class:'profile-add'},'+ Добавить полку');
  const drawOwn=el('button',{type:'button',class:'profile-draw-open'},'Нарисовать своё сечение');
  const tracePhoto=el('button',{type:'button',class:'profile-draw-open'},'Обвести загруженный чертёж');
  const hemSection=el('div',{class:'profile-hems'});
  hemSection.append(el('p',{class:'profile-list-heading'},'Завальцовка кромок'));
  hemSection.append(el('p',{class:'profile-turn-help'},'По умолчанию по 15 мм с обеих сторон. На схеме показан условный загиб на 180°; направление и радиус уточните в цехе.'));
  const hemControls={};
  for(const [side,label] of [['start','Первая кромка'],['end','Вторая кромка']]){
    const row=el('div',{class:'profile-hem-row'});
    const toggleLabel=el('label',{class:'profile-hem-toggle'});
    const checkbox=el('input',{type:'checkbox','aria-label':`Завальцовка: ${label}`});
    toggleLabel.append(checkbox,el('span',{},label));
    const numberLabel=el('label',{class:'profile-field'});numberLabel.append(el('span',{},'Длина, мм'));
    const input=el('input',{type:'number',inputmode:'decimal',step:'any',min:'1',max:String(MAX_LENGTH),'aria-label':`Длина завальцовки: ${label}`});
    numberLabel.append(input);row.append(toggleLabel,numberLabel);hemSection.append(row);
    hemControls[side]={checkbox,input};
    checkbox.addEventListener('change',()=>{hems[side].enabled=checkbox.checked;input.disabled=!checkbox.checked;draw('hem');});
    input.addEventListener('input',()=>{hems[side].length=input.value;draw('hem');});
  }
  const error=el('p',{class:'profile-error',role:'alert',hidden:''});
  const foot=el('p',{class:'profile-foot'},'Эскиз не меняет развёртку автоматически и сбрасывается при смене изделия или обновлении страницы.');
  root.append(heading,note,productName,photoReference,showEditor,editorDisclaimer,roundNotice,map,drawOwn,tracePhoto,labels,instruction,list,add,hemSection,error,foot);
  container.append(root);
  const getProfile=()=>{
    const curved=/полукруг/i.test(currentVariant);
    const segmentsValid=curved||(segments.length>0&&segments.every((s,i)=>Number.isFinite(Number(s.length))&&Number(s.length)>=1&&Number(s.length)<=MAX_LENGTH&&(i===0||Number.isFinite(Number(s.turn))&&Number(s.turn)>=-180&&Number(s.turn)<=180)&&s.length!==''&&(i===0||s.turn!=='')));
    const hemsValid=Object.values(hems).every(h=>!h.enabled||(h.length!==''&&Number.isFinite(Number(h.length))&&Number(h.length)>=1&&Number(h.length)<=MAX_LENGTH));
    const lengthInput=document.getElementById('part-length')?.value;
    const partLength=lengthInput==null||lengthInput===''?null:Number(lengthInput);
    return {productId:currentProduct?.id || null,modelName:activeModelName,modelDirty:modelDirty||Boolean(activeModelName&&partLength!==loadedPartLength),initialAngle,partLength,hasSketch:!map.hidden,curved,segments:curved?[]:segments.map(s=>({length:Number(s.length),turn:Number(s.turn)})),hems:Object.fromEntries(Object.entries(hems).map(([side,h])=>[side,{enabled:h.enabled,length:Number(h.length)}])),valid:segmentsValid&&hemsValid};
  };
  function announce(reason){
    if(activeModelName&&['edit','add','remove','hem','draw'].includes(reason))modelDirty=true;
    if(['edit','add','remove','hem'].includes(reason)){
      editorDisclaimer.textContent='Эскиз или кромки изменены. Проверьте форму и заново укажите ширину развёртки по чертежу цеха.';editorDisclaimer.hidden=false;
    }
    onChange({...getProfile(),userEdited:['edit','add','remove','hem','draw','load'].includes(reason),reason},{reason});
  }
  function draw(reason='template'){
    svg.replaceChildren();const profile=getProfile();
    if(profile.curved){error.textContent='Укажите длину включённой завальцовки от 1 до 10 000 мм.';error.hidden=profile.valid;announce(reason);return;}
    if(!profile.valid){view3d.replaceChildren();error.textContent='Укажите длины полок и включённой завальцовки от 1 до 10 000 мм; поворот полки — от −180° до 180°.';error.hidden=false;svg.append(svgEl('text',{x:'150',y:'85','text-anchor':'middle',class:'profile-svg-empty'},'Укажите размеры полок и кромок'));announce(reason);return;}
    error.hidden=true;
    const points=[[0,0]];let theta=initialAngle*Math.PI/180;
    profile.segments.forEach((s,i)=>{if(i)theta+=s.turn*Math.PI/180;const last=points[points.length-1];points.push([last[0]+s.length*Math.cos(theta),last[1]-s.length*Math.sin(theta)]);});
    const extensions=[];
    for(const [side,index,next] of [['start',0,1],['end',points.length-1,points.length-2]]){
      const hem=profile.hems[side];if(!hem.enabled)continue;
      const [x,y]=points[index],[nx,ny]=points[next],dist=Math.hypot(nx-x,ny-y);
      extensions.push({side,start:[x,y],end:[x+(nx-x)/dist*hem.length,y+(ny-y)/dist*hem.length],length:hem.length});
    }
    const bounds=points.concat(extensions.map(x=>x.end));
    const xs=bounds.map(p=>p[0]),ys=bounds.map(p=>p[1]),w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
    const scale=Math.min(220/Math.max(w,1),95/Math.max(h,1),5),mx=(Math.max(...xs)+Math.min(...xs))/2,my=(Math.max(...ys)+Math.min(...ys))/2;
    const p=points.map(([x,y])=>[150+(x-mx)*scale,85+(y-my)*scale]);
    const previewHems=extensions.map(hem=>[hem.start,hem.end].map(([x,y])=>[150+(x-mx)*scale,85+(y-my)*scale]));
    drawPreview3D(view3d,p,document.getElementById('part-length')?.value,previewHems);
    svg.append(svgEl('polyline',{points:p.map(pair=>pair.map(n=>n.toFixed(2)).join(',')).join(' '),class:'profile-svg-line'}));
    extensions.forEach(hem=>{
      const sx=150+(hem.start[0]-mx)*scale,sy=85+(hem.start[1]-my)*scale,ex=150+(hem.end[0]-mx)*scale,ey=85+(hem.end[1]-my)*scale;
      const dx=ex-sx,dy=ey-sy,dist=Math.hypot(dx,dy)||1,ox=-dy/dist*4,oy=dx/dist*4;
      svg.append(svgEl('path',{d:`M ${sx.toFixed(2)} ${sy.toFixed(2)} L ${(sx+ox).toFixed(2)} ${(sy+oy).toFixed(2)} L ${(ex+ox).toFixed(2)} ${(ey+oy).toFixed(2)}`,class:'profile-svg-hem'}));
    });
    p.forEach(([x,y],i)=>svg.append(svgEl('circle',{cx:x,cy:y,r:i===0?'3.3':'2.6',class:'profile-svg-point'})));
    p.slice(0,-1).forEach(([x,y],i)=>{const [nx,ny]=p[i+1],dx=nx-x,dy=ny-y,dist=Math.hypot(dx,dy)||1;const midX=(x+nx)/2,midY=(y+ny)/2; const tx=Math.max(38,Math.min(262,midX-17*dy/dist)),ty=Math.max(17,Math.min(155,midY+17*dx/dist));const t=svgEl('text',{x:tx,y:ty,'text-anchor':'middle',class:'profile-svg-label'},`${i+1} · ${profile.segments[i].length} мм`);svg.append(t);});
    announce(reason);
  }
  function field(label,value,index,key){
    const wrapper=el('label',{class:'profile-field'});wrapper.append(el('span',{},label));
    const input=el('input',{type:'number',inputmode:'decimal',step:'any',min:key==='length'?'1':'-180',max:key==='length'?String(MAX_LENGTH):'180','aria-label':`${label}, полка ${index+1}`});input.value=value;
    input.addEventListener('input',()=>{segments[index][key]=input.value;draw('edit');});wrapper.append(input);return wrapper;
  }
  function rows(){
    list.replaceChildren();
    segments.forEach((part,i)=>{
      const row=el('div',{class:'profile-row'});row.append(el('div',{class:'profile-number'},`${i+1}`));
      row.append(field('Длина, мм',part.length,i,'length'));
      if(i)row.append(field('Поворот, °',part.turn,i,'turn'));
      else row.append(el('span',{class:'profile-first'},'Первая полка'));
      const remove=el('button',{type:'button',class:'profile-remove','aria-label':`Удалить полку ${i+1}`},'×');remove.disabled=segments.length<=1;
      remove.addEventListener('click',()=>{segments.splice(i,1);if(segments[0])segments[0].turn=0;rows();draw('remove');});row.append(remove);list.append(row);
      const insert=el('button',{type:'button',class:'profile-insert','aria-label':`Добавить полку после полки ${i+1}`},'+ Полка после этой');
      insert.disabled=segments.length>=MAX_SEGMENTS;
      insert.addEventListener('click',()=>{if(segments.length>=MAX_SEGMENTS)return;segments.splice(i+1,0,{length:50,turn:90});rows();draw('add');list.children[(i+1)*2]?.querySelector('input')?.focus();});list.append(insert);
    });
    add.disabled=segments.length>=MAX_SEGMENTS;
  }
  add.addEventListener('click',()=>{if(segments.length>=MAX_SEGMENTS)return;segments.push({length:50,turn:90});rows();draw('add');list.querySelectorAll('.profile-row')[segments.length-1]?.querySelector('input')?.focus();});
  const customDrawer=createCustomProfileDraw(({segments:newSegments,initialAngle:angle})=>{activeModelName='';modelDirty=false;currentVariant='';roundNotice.hidden=true;showEditor.hidden=true;editorDisclaimer.textContent='Собственный эскиз: проверьте размеры и углы перед раскроем.';editorDisclaimer.hidden=false;[map,labels,instruction,list,add].forEach(node=>node.hidden=false);segments=newSegments;initialAngle=angle;rows();draw('draw');});
  const photoDrawer=createPhotoTrace(({segments:newSegments,initialAngle:angle})=>{
    activeModelName='';modelDirty=false;currentVariant='';roundNotice.hidden=true;showEditor.hidden=true;
    editorDisclaimer.textContent='Контур обведён вручную по фото. Введите реальные длины каждой полки и проверьте углы: фотография может искажать форму.';
    editorDisclaimer.hidden=false;[map,labels,instruction,list,add].forEach(node=>node.hidden=false);
    segments=newSegments;initialAngle=angle;rows();draw('draw');
    list.querySelector('input')?.focus();
  });
  showEditor.addEventListener('click',()=>{showEditor.hidden=true;editorDisclaimer.textContent='Это ручной пример, он не построен по схеме изделия. Измените все полки и изгибы или нарисуйте своё сечение.';editorDisclaimer.hidden=false;[map,labels,instruction,list,add].forEach(node=>node.hidden=false);draw('edit');});
  drawOwn.addEventListener('click',()=>customDrawer.open());
  tracePhoto.addEventListener('click',()=>photoDrawer.open());
  mountSavedModels(root,{getProfile,onLoad:({name,profile})=>{
    onModelSelected(name);
    activeModelName=name;modelDirty=false;loadedPartLength=profile.partLength;currentVariant='';roundNotice.hidden=true;showEditor.hidden=true;
    segments=profile.segments.map(s=>({...s}));initialAngle=profile.initialAngle;hems=structuredClone(profile.hems);
    const lengthInput=document.getElementById('part-length');if(lengthInput)lengthInput.value=profile.partLength??'';
    for(const side of ['start','end']){hemControls[side].checkbox.checked=hems[side].enabled;hemControls[side].input.value=hems[side].length;hemControls[side].input.disabled=!hems[side].enabled;}
    editorDisclaimer.textContent=`Загружена модель «${name}». ${profile.partLength==null?'Укажите длину изделия. ':''}Сверьте форму, кромки и ширину развёртки.`;editorDisclaimer.hidden=false;
    [map,labels,instruction,list,add].forEach(node=>node.hidden=false);rows();draw('load');
  }});
  for(const event of ['input','change'])document.getElementById('part-length')?.addEventListener(event,()=>{if(currentProduct)draw('view');});
  function setProduct(product,variant=''){
    currentProduct=product||null;currentVariant='';activeModelName='';modelDirty=false;loadedPartLength=null;initialAngle=currentProduct?.id==='ridge'?45:0;showView(false);
    zoom=1;panX=0;panY=0;updateViewport();
    hems={start:{enabled:true,length:15},end:{enabled:true,length:15}};
    for(const side of ['start','end']){hemControls[side].checkbox.checked=true;hemControls[side].input.value=15;hemControls[side].input.disabled=false;}
    const info=photoInfo(currentProduct,variant),preset=photoPreset(currentProduct,variant);
    productName.textContent=currentProduct?.name?`Изделие: ${currentProduct.name}`:'Выберите изделие — появится пример формы';
    photoReference.hidden=!info;showEditor.hidden=!info;editorDisclaimer.hidden=true;
    if(info){
      photoImage.src=info.image;
      photoNote.textContent='Схема показывает размеры изделия. Углы, кромки и ширину развёртки сверьте с чертежом цеха.'+(info.handwritten?` На ранее полученном фото есть пометка от руки: ${info.handwritten} мм${info.possibleStrike?' (частично зачёркнута)':''}; назначение и размер требуется проверить.`:'');
      const warnings=[];if(info.angle||info.edge10)warnings.push('В каталоге указан загиб 10 мм, а в приложении по умолчанию стоят кромки по 15 мм. Уточните размеры перед раскроем.');
      if(info.akvilon)warnings.push('В таблице указаны 25 × 25 × 20 × 25 мм, а на схеме видны размеры 25 × 25 × 25 мм. Требуется уточнение.');
      if(info.incomplete)warnings.push('Схема на фотографии обрезана; уточните недостающую часть.');
      photoWarning.textContent=warnings.join(' ');photoWarning.hidden=!warnings.length;
    }
    segments=preset?preset.segments:(currentProduct?sample(currentProduct):[]);if(preset)initialAngle=preset.initialAngle;
    if(currentProduct&&['outer-angle','inner-angle'].includes(currentProduct.id)) {
      const match=String(variant||'').match(/^\s*(\d+(?:[.,]\d+)?)\s*[×xх]\s*(\d+(?:[.,]\d+)?)\s*(?:мм)?\s*$/i);
      if(match){const first=Number(match[1].replace(',','.')),second=Number(match[2].replace(',','.'));if(first>=1&&first<=MAX_LENGTH&&second>=1&&second<=MAX_LENGTH){segments[0].length=first;segments[1].length=second;}}
    }
    root.hidden=!currentProduct;
    if(currentProduct){rows();setVariant(variant);}
  }
  function setVariant(variant){
    currentVariant=variant||'';const rounded=/полукруг/i.test(currentVariant);
    roundNotice.hidden=!rounded;[map,labels,instruction,list,add].forEach(node=>node.hidden=rounded);
    if(rounded){error.hidden=true;announce('variant');}else if(currentProduct)draw('variant');
    const info=photoInfo(currentProduct,currentVariant),preset=photoPreset(currentProduct,currentVariant);
    if(info){
      if(preset){
        [map,labels,instruction,list,add].forEach(node=>node.hidden=false);showEditor.hidden=true;
        editorDisclaimer.textContent=preset.note+' Сверьте форму, кромки и развёртку с цехом.';
        editorDisclaimer.hidden=false;
      }else{
        [map,labels,instruction,list,add].forEach(node=>node.hidden=true);showEditor.hidden=false;
        showEditor.textContent='Создать эскиз вручную';editorDisclaimer.textContent='Автоматически построить точную форму по этой фотографии пока нельзя. Сверьте размеры и углы с чертежом цеха.';editorDisclaimer.hidden=false;
      }
    }
  }
  setProduct(null);
  return {setProduct,setVariant,getProfile,refreshView:()=>{if(currentProduct)draw('view');}};
}
