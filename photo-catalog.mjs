import { PRODUCTS as BASE_PRODUCTS } from './catalog.mjs';
// Only attach source dimensions/illustrations to the exact catalog entry from
// the photograph, never to a product renamed or replaced in local settings.
const byId = new Map(BASE_PRODUCTS.map(product => [product.id,product]));
const handwritten = {'photo-01':310,'photo-02':400,'photo-03':410,'photo-04':410,'photo-05':400,'photo-06':600,'photo-07':250,'photo-09':130,'photo-10':180,'photo-11':265,'photo-16':80,'photo-18':215,'photo-20':130,'photo-22':225,'photo-23':215};
export function photoInfo(product,variant=''){
  if(!product || variant || !/^photo-\d\d$/.test(product.id))return null;
  const original=byId.get(product.id);
  if(!original || product.name!==original.name)return null;
  const match=original.name.match(/(?:×\s*)(2000|3000)\s*мм$/);
  if(!match)return null;
  const angle=['photo-09','photo-10','photo-20','photo-21'].includes(product.id);
  return {length:Number(match[1]),image:`./assets/pdf-catalog/${product.id.slice(-2)}.png`,handwritten:handwritten[product.id]||null,possibleStrike:product.id==='photo-04',angle,akvilon:product.id==='photo-24',incomplete:false,edge10:['photo-27','photo-30'].includes(product.id)};
}
