// Navigation to existing actions: no implied order or finished-goods tracking.
export function mountWorkshopNavigation(){
  const workbench=document.querySelector('.workbench');
  const product=document.querySelector('.product-fields');
  const stock=document.getElementById('stock-panel');
  const result=document.getElementById('result-block');
  const calculator=document.querySelector('.calculator-panel');
  if(!workbench||!product||!stock||!result||!calculator)return;
  const nav=document.createElement('nav');
  nav.className='workshop-navigation';
  nav.setAttribute('aria-label','Переходы к рабочим действиям');
  const label=document.createElement('span');label.className='workshop-navigation-label';label.textContent='РАБОЧИЕ ДЕЙСТВИЯ';
  const buttons=document.createElement('div');buttons.className='workshop-navigation-buttons';
  const entries=[
    {name:'Изделие',description:'Перейти к выбору изделия',target:()=>product},
    {name:'Металл',description:'Перейти к складу и приёмке',target:()=>stock},
    {name:'Раскрой',description:'Перейти к расчёту раскроя',target:()=>result.hidden?calculator:result}
  ];
  entries.forEach(({name,description,target},i)=>{
    const button=document.createElement('button');button.type='button';button.className='workshop-navigation-button';button.setAttribute('aria-label',description);
    const number=document.createElement('span');number.className='workshop-navigation-number';number.setAttribute('aria-hidden','true');number.textContent=String(i+1);
    const text=document.createElement('span');text.textContent=name;button.append(number,text);
    button.addEventListener('click',()=>target().scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'}));
    buttons.append(button);
  });
  nav.append(label,buttons);workbench.before(nav);
}
