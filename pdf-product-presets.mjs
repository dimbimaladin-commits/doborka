import { PRODUCTS as BASE_PRODUCTS } from './catalog.mjs';

// Editable cross-section sketches from the supplied AZPTS PDF, pages 5–6.
// Segment dimensions follow the source drawing when they are unambiguous.
// Bends not dimensioned in the source are illustrative; developed blank width
// is not derived here. Hems remain separate editable settings.
const sourceById=new Map(BASE_PRODUCTS.map(product=>[product.id,product]));
const shapes={
  'photo-01':{lengths:[140,140],turns:[0,-60],initialAngle:30},
  'photo-02':{lengths:[185,185],turns:[0,-60],initialAngle:30},
  'photo-03':{lengths:[150,20,40,20,150],turns:[0,60,-90,-90,60],initialAngle:30},
  'photo-04':{lengths:[150,20,40,20,150],turns:[0,-60,90,90,-60],initialAngle:-30},
  'photo-05':{lengths:[185,185],turns:[0,60],initialAngle:-30},
  'photo-06':{lengths:[285,285],turns:[0,60],initialAngle:-30},
  'photo-07':{lengths:[100,100,20],turns:[0,-90,45],initialAngle:0},
  'photo-08':{lengths:[140,115,20],turns:[0,-90,45],initialAngle:0},
  'photo-09':{lengths:[50,50],turns:[0,90],initialAngle:0},
  'photo-10':{lengths:[75,75],turns:[0,90],initialAngle:0},
  'photo-14':{lengths:[45,20,30,10],turns:[0,-90,-90,-135],initialAngle:-90},
  'photo-16':{lengths:[50],turns:[0],initialAngle:0},
  'photo-17':{lengths:[75],turns:[0],initialAngle:0},
  'photo-20':{lengths:[50,50],turns:[0,-90],initialAngle:0},
  'photo-21':{lengths:[75,75],turns:[0,-90],initialAngle:0},
  'photo-25':{lengths:[30,20,30],turns:[0,-90,-90],initialAngle:90},
  'photo-26':{lengths:[25,10,25],turns:[0,-90,-90],initialAngle:90},
  'photo-28':{lengths:[130,150],turns:[0,90],initialAngle:-90},
  'photo-30':{lengths:[100,60],turns:[0,-60],initialAngle:0}
};
export function getPdfPreset(product,variant=''){
  if(!product || variant)return null;
  const base=sourceById.get(product.id), shape=shapes[product.id];
  if(!base || !shape || product.name!==base.name)return null;
  const anglesApproximate=shape.lengths.length>1;
  const note=anglesApproximate
    ?'Длины полок взяты из схемы АЗПТС. Углы гибов показаны условно: проверьте их по заказу и возможностям станка.'
    :'Размер полки взят из схемы АЗПТС. Проверьте конфигурацию кромок по заказу.';
  return {segments:shape.lengths.map((length,i)=>({length,turn:shape.turns[i]})),initialAngle:shape.initialAngle,anglesApproximate,note};
}
