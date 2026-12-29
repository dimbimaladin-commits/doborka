const NS='http://www.w3.org/2000/svg';
const svg=(name,attrs={},text='')=>{const el=document.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);if(text)el.textContent=text;return el;};
// Extrusion is a schematic view, with a fixed screen depth to keep small
// cross-sections visible. The numeric part length is displayed separately.
export function drawPreview3D(target,points,length,hems=[]){
  target.replaceChildren();if(!Array.isArray(points)||points.length<2)return;
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
  const scale=Math.min(130/Math.max(w,1),78/Math.max(h,1),1.2);
  const mx=(Math.max(...xs)+Math.min(...xs))/2,my=(Math.max(...ys)+Math.min(...ys))/2;
  const front=points.map(([x,y])=>[105+(x-mx)*scale,108+(y-my)*scale]);
  const back=front.map(([x,y])=>[x+83,y-31]);
  const coords=p=>p.map(([x,y])=>`${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  for(let i=0;i<front.length-1;i++)target.append(svg('polygon',{points:coords([front[i],front[i+1],back[i+1],back[i]]),class:i%2?'model3d-face model3d-face-alt':'model3d-face'}));
  target.append(svg('polyline',{points:coords(front),class:'model3d-edge'}),svg('polyline',{points:coords(back),class:'model3d-edge'}));
  for(let i=0;i<front.length;i++)target.append(svg('line',{x1:front[i][0],y1:front[i][1],x2:back[i][0],y2:back[i][1],class:'model3d-edge'}));
  for(const hem of hems){
    const [[sx,sy],[ex,ey]]=hem;
    const a=[105+(sx-mx)*scale,108+(sy-my)*scale],b=[105+(ex-mx)*scale,108+(ey-my)*scale];
    const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||1,ox=-dy/d*3,oy=dx/d*3;
    const h1=[a[0]+ox,a[1]+oy],h2=[b[0]+ox,b[1]+oy];
    target.append(svg('polyline',{points:coords([h1,h2,[h2[0]+83,h2[1]-31],[h1[0]+83,h1[1]-31]]),class:'model3d-hem'}));
  }
  const n=Number(length);target.append(svg('text',{x:'150',y:'171','text-anchor':'middle',class:'model3d-caption'},Number.isFinite(n)&&n>0?`Длина ${n.toLocaleString('ru-RU')} мм · вид условный`:'Длина не указана · вид условный'));
}
