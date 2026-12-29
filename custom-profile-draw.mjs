// Touch-friendly drawing of a straight-sided cross-section. This is a sketch,
// not a manufacturing drawing or a calculation of developed blank width.
const SVG_NS='http://www.w3.org/2000/svg';
const GRID=20, MIN_X=20, MAX_X=300, MIN_Y=20, MAX_Y=180, MAX_SEGMENTS=10;
function el(tag,attrs={},text=''){const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text)n.textContent=text;return n;}
function svgEl(tag,attrs={}){const n=document.createElementNS(SVG_NS,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));return n;}
const round=n=>Math.round(n*100)/100;
function normalize(a){return ((a+180)%360+360)%360-180;}
export function profileFromGridPoints(points,mm){
  if(!Array.isArray(points)||points.length<2||points.length>MAX_SEGMENTS+1||!Number.isFinite(mm)||mm<=0)return null;
  const segments=[];let previousAngle=0,firstAngle=0;
  for(let i=1;i<points.length;i++){
    const dx=(points[i][0]-points[i-1][0])/GRID,dy=(points[i][1]-points[i-1][1])/GRID;
    if(!Number.isFinite(dx)||!Number.isFinite(dy)||(!dx&&!dy))return null;
    const angle=Math.atan2(-dy,dx)*180/Math.PI;if(i===1)firstAngle=angle||0;
    segments.push({length:round(Math.hypot(dx,dy)*mm),turn:i===1?0:round(normalize(angle-previousAngle))});previousAngle=angle;
  }
  return {segments,initialAngle:firstAngle};
}
export function createCustomProfileDraw(onApply){
  const dialog=el('dialog',{class:'profile-draw-dialog','aria-labelledby':'profile-draw-title'});
  const head=el('div',{class:'profile-draw-head'});head.append(el('h3',{id:'profile-draw-title'},'Нарисовать своё сечение'));
  const close=el('button',{type:'button',class:'profile-draw-secondary','aria-label':'Закрыть рисование'},'×');head.append(close);
  const help=el('p',{class:'profile-draw-help'},'Нажимайте на сетку: первое касание — начало, следующие — концы полок. До 10 полок. После рисования проверьте и уточните размеры и углы.');
  const label=el('label',{class:'profile-draw-scale'},'Шаг сетки, мм');
  const select=el('select',{'aria-label':'Шаг сетки, мм'});for(const value of [10,20,25,50,100]){const o=el('option',{value:String(value)},String(value));select.append(o);}select.value='25';label.append(select);
  const canvas=svgEl('svg',{class:'profile-draw-canvas',viewBox:'0 0 320 200',role:'img','aria-label':'Сетка для рисования сечения'});
  const status=el('p',{class:'profile-draw-status','aria-live':'polite'});
  const actions=el('div',{class:'profile-draw-actions'});
  const undo=el('button',{type:'button',class:'profile-draw-secondary'},'Убрать точку');
  const clear=el('button',{type:'button',class:'profile-draw-secondary'},'Очистить');
  const apply=el('button',{type:'button',class:'profile-draw-primary'},'Готово');actions.append(undo,clear,apply);
  dialog.append(head,help,label,canvas,status,actions);document.body.append(dialog);
  let points=[];
  function render(){
    canvas.replaceChildren();
    for(let x=MIN_X;x<=MAX_X;x+=GRID)canvas.append(svgEl('line',{x1:x,y1:MIN_Y,x2:x,y2:MAX_Y,class:'profile-draw-grid'}));
    for(let y=MIN_Y;y<=MAX_Y;y+=GRID)canvas.append(svgEl('line',{x1:MIN_X,y1:y,x2:MAX_X,y2:y,class:'profile-draw-grid'}));
    if(points.length>1)canvas.append(svgEl('polyline',{points:points.map(p=>p.join(',')).join(' '),class:'profile-draw-line'}));
    points.forEach(([x,y],i)=>{canvas.append(svgEl('circle',{cx:x,cy:y,r:5,class:i===0?'profile-draw-first':'profile-draw-point'}));});
    const count=Math.max(0,points.length-1);status.textContent=points.length===0?'Нажмите на сетку, чтобы поставить первую точку.':`Полок: ${count} из ${MAX_SEGMENTS}. Шаг сетки: ${select.value} мм.`;
    undo.disabled=!points.length;clear.disabled=!points.length;apply.disabled=points.length<2;
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||points.length>MAX_SEGMENTS)return;e.preventDefault();
    const transform=canvas.getScreenCTM();if(!transform)return;const p=canvas.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(transform.inverse());
    const x=Math.max(MIN_X,Math.min(MAX_X,Math.round(q.x/GRID)*GRID));const y=Math.max(MIN_Y,Math.min(MAX_Y,Math.round(q.y/GRID)*GRID));
    const prev=points.at(-1);if(prev&&prev[0]===x&&prev[1]===y)return;points.push([x,y]);render();
  });
  select.addEventListener('change',render);
  undo.addEventListener('click',()=>{points.pop();render();});
  clear.addEventListener('click',()=>{points=[];render();});
  close.addEventListener('click',()=>dialog.close());
  apply.addEventListener('click',()=>{
    const profile=profileFromGridPoints(points,Number(select.value));if(!profile)return;
    dialog.close();onApply(profile);
  });
  return {open(){points=[];render();dialog.showModal();},destroy(){dialog.remove();}};
}
