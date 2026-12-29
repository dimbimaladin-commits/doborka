// A local, user-guided tracing tool. It does not recognise text, infer actual
// lengths or calculate a blank. All dimensions must be entered by the operator.
const NS='http://www.w3.org/2000/svg';
const MAX_SEGMENTS=10;
const MAX_BYTES=15*1024*1024;
const norm=a=>((a+180)%360+360)%360-180;
const round=n=>Math.round(n*10)/10;
function el(tag,attrs={},text=''){const node=document.createElement(tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);if(text)node.textContent=text;return node;}
function svgEl(tag,attrs={}){const node=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);return node;}
export function profileFromPhotoPoints(points){
  if(!Array.isArray(points)||points.length<2||points.length>MAX_SEGMENTS+1)return null;
  let lastAngle=0,firstAngle=0;const segments=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    if(!Array.isArray(a)||!Array.isArray(b)||!a.every(Number.isFinite)||!b.every(Number.isFinite))return null;
    const dx=b[0]-a[0],dy=b[1]-a[1];if(!dx&&!dy)return null;
    const angle=Math.atan2(-dy,dx)*180/Math.PI;
    if(i===1)firstAngle=round(angle)||0;
    segments.push({length:'',turn:i===1?0:round(norm(angle-lastAngle))});lastAngle=angle;
  }
  return {segments,initialAngle:firstAngle};
}
export function createPhotoTrace(onApply){
  const dialog=el('dialog',{class:'profile-draw-dialog','aria-labelledby':'photo-trace-title'});
  const head=el('div',{class:'profile-draw-head'});
  head.append(el('h3',{id:'photo-trace-title'},'Обвести чертёж'));
  const close=el('button',{type:'button',class:'profile-draw-secondary','aria-label':'Закрыть обводку'},'×');head.append(close);
  const intro=el('p',{class:'profile-draw-help'},'Выберите фото чертежа, затем отметьте пальцем или мышью начало сечения и каждый изгиб. Это ручная обводка, а не автоматическое распознавание.');
  const warning=el('p',{class:'profile-round'},'Фото может искажать пропорции. После обводки обязательно введите длины полок и проверьте углы по чертежу. Раскрой автоматически не определяется.');
  const fileLabel=el('label',{class:'photo-trace-file'});fileLabel.append(el('span',{},'Фото чертежа (JPG или PNG, до 15 МБ)'));
  const file=el('input',{type:'file',accept:'image/jpeg,image/png','aria-label':'Выбрать фото чертежа'});fileLabel.append(file);
  const imageName=el('p',{class:'profile-draw-help','aria-live':'polite'});
  const canvas=svgEl('svg',{class:'profile-draw-canvas photo-trace-canvas',role:'img','aria-label':'Чертёж для ручной обводки',hidden:''});
  const status=el('p',{class:'profile-draw-status','aria-live':'polite'});
  const controls=el('div',{class:'profile-draw-actions'});
  const undo=el('button',{type:'button',class:'profile-draw-secondary'},'Убрать точку');
  const clear=el('button',{type:'button',class:'profile-draw-secondary'},'Очистить точки');
  const apply=el('button',{type:'button',class:'profile-draw-primary'},'Перенести в редактор');controls.append(undo,clear,apply);
  const privacy=el('p',{class:'profile-draw-help'},'Фото остаётся в этом браузере и удаляется из этого окна при его закрытии.');
  dialog.append(head,intro,warning,fileLabel,imageName,canvas,status,controls,privacy);document.body.append(dialog);
  // Use only styles local to the modal; the app already styles shared controls.
  const style=el('style');style.textContent='.photo-trace-file{display:grid;gap:7px;font-size:13px;font-weight:600;color:#526c60;margin:12px 0}.photo-trace-file input{width:100%;font-size:13px}.photo-trace-canvas{height:auto;min-height:0;max-height:48vh;touch-action:none;object-fit:contain;background:#f3f5f1}.photo-trace-canvas[hidden]{display:none!important}';dialog.prepend(style);
  let url=null,points=[],width=0,height=0,selection=0;
  function release(){selection++;if(url){URL.revokeObjectURL(url);url=null;}points=[];width=height=0;file.value='';canvas.setAttribute('hidden','');canvas.replaceChildren();imageName.textContent='';}
  function render(){
    canvas.replaceChildren();
    if(url&&width&&height){
      canvas.removeAttribute('hidden');canvas.setAttribute('viewBox',`0 0 ${width} ${height}`);canvas.style.aspectRatio=`${width} / ${height}`;
      canvas.append(svgEl('image',{href:url,x:0,y:0,width,height}));
      const unit=Math.max(width,height),stroke=unit*.006,r=unit*.012;
      if(points.length>1)canvas.append(svgEl('polyline',{points:points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#ef8f19','stroke-width':stroke,'stroke-linecap':'round','stroke-linejoin':'round'}));
      points.forEach(([x,y],i)=>canvas.append(svgEl('circle',{cx:x,cy:y,r,fill:i?'#ef8f19':'#526c60',stroke:'#fff','stroke-width':stroke/2})));
    }else canvas.setAttribute('hidden','');
    const count=Math.max(0,points.length-1);
    status.textContent=!url?'Сначала выберите фотографию.':points.length===0?'Коснитесь начала контура.':`Полок: ${count} из ${MAX_SEGMENTS}. Нажмите на следующий изгиб или перенесите в редактор.`;
    undo.disabled=!points.length;clear.disabled=!points.length;apply.disabled=points.length<2;
  }
  file.addEventListener('change',()=>{
    const selected=file.files?.[0];const token=++selection;
    if(url){URL.revokeObjectURL(url);url=null;}points=[];width=height=0;canvas.setAttribute('hidden','');canvas.replaceChildren();
    if(!selected){imageName.textContent='';render();return;}
    if(!['image/jpeg','image/png'].includes(selected.type)||selected.size>MAX_BYTES||selected.size===0){imageName.textContent='Выберите изображение JPG или PNG размером до 15 МБ.';render();return;}
    const nextUrl=URL.createObjectURL(selected), image=new Image();
    image.onload=()=>{
      if(token!==selection){URL.revokeObjectURL(nextUrl);return;}
      if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>40000000){URL.revokeObjectURL(nextUrl);imageName.textContent='Фото слишком большое или повреждено. Выберите изображение меньшего размера.';render();return;}
      url=nextUrl;width=image.naturalWidth;height=image.naturalHeight;imageName.textContent='Фото загружено. Отметьте точки по линии сечения.';render();
    };
    image.onerror=()=>{URL.revokeObjectURL(nextUrl);if(token===selection){imageName.textContent='Не удалось открыть изображение. Попробуйте другой файл.';render();}};
    image.src=nextUrl;
  });
  canvas.addEventListener('pointerdown',e=>{
    if(!url||e.button!==0||points.length>MAX_SEGMENTS)return;e.preventDefault();
    const matrix=canvas.getScreenCTM();if(!matrix)return;const p=canvas.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(matrix.inverse());
    if(q.x<0||q.y<0||q.x>width||q.y>height)return;
    const previous=points.at(-1);if(previous&&Math.hypot(previous[0]-q.x,previous[1]-q.y)<Math.max(width,height)*.003)return;
    points.push([round(q.x),round(q.y)]);render();
  });
  undo.addEventListener('click',()=>{points.pop();render();});
  clear.addEventListener('click',()=>{points=[];render();});
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',release);
  apply.addEventListener('click',()=>{const profile=profileFromPhotoPoints(points);if(!profile)return;dialog.close();onApply(profile);});
  return {open(){release();render();dialog.showModal();},destroy(){release();dialog.remove();}};
}
