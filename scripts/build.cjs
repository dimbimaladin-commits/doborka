const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const sharp = require('sharp');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const png = data => 'data:image/png;base64,' + data.toString('base64');
const target = ['es2019'];
const template = read('scripts/index.template.html');
const css = template.replace(/<link rel="stylesheet" href="\.\/([\w.-]+\.css)">/g, (_,file) =>
    '<style>' + esbuild.transformSync(read(file), { loader:'css', minifyWhitespace:true, target }).code + '</style>');

async function build(offline, logo, out) {
  const plugins = offline ? [{
    name:'offline-catalog',
    setup(build) {
      build.onLoad({filter:/photo-catalog\.mjs$/}, () => {
        const pictures={};
        for(let i=1;i<=31;i++){
          const number=String(i).padStart(2,'0');
          pictures[number]=png(fs.readFileSync(path.join(root,'assets','pdf-catalog',number+'.png')));
        }
        const code = read('photo-catalog.mjs').replace(/image:\x60\.\/assets\/pdf-catalog\/[^\x60]+\x60/,'image:pictures[product.id.slice(-2)]');
        if (!code.includes('image:pictures[')) throw Error('Catalog path changed');
        return {contents:'const pictures='+JSON.stringify(pictures)+';\n'+code,resolveDir:root};
      });
    }
  }] : [];
  const script=await esbuild.build({
    stdin:{contents:"import './scripts/compat.js';import './app.mjs';import './batch-plan.mjs';",resolveDir:root},
    plugins, bundle:true,format:'iife',platform:'browser',write:false,minify:true,charset:'utf8',target,
    legalComments:'inline'
  });
  let html=css
    .replaceAll('./assets/bodo-borodo-icon-v1.png',logo)
    .replace(/<script type="module" src="[^"]+"><\/script>/g,'')
    .replace('</body>',()=>'<script>'+script.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>\n</body>');
  if(offline){
    html=html.replace(/<link rel="manifest"[^>]*>/,'').replace('href="./" class="brand"','href="#" class="brand"')
      .replace('<body>','<body><noscript><p style="padding:16px;background:#fff2cb;color:#172734">Сохраните файл на устройство и откройте его в браузере с включённым JavaScript. В окне предпросмотра расчёты могут не работать.</p></noscript>');
    if(/(?:src|href)="\.\//.test(html) || html.includes('assets/pdf-catalog/')) throw Error('External asset in offline build');
  }
  fs.writeFileSync(out,html);
  console.log(offline?'Offline':'Web',Buffer.byteLength(html),'bytes');
}
(async()=>{
  const logo=png(await sharp(path.join(root,'assets','bodo-borodo-icon-v1.png')).resize(152,152).png({palette:true,colours:192}).toBuffer());
  await build(false,logo,path.join(root,'index.html'));
  if(process.argv[2]) await build(true,logo,process.argv[2]);
})().catch(err=>{console.error(err);process.exitCode=1;});
