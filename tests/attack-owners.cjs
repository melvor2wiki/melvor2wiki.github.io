const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const port=process.env.PORT||18819, base='http://127.0.0.1:'+port+'/';
const server=spawn('python3',['-m','http.server',port,'--bind','127.0.0.1','--directory','public'],{stdio:'ignore'});
(async()=>{
 let browser;
 try {
  for(let i=0;;i++){
   try {if((await fetch(base)).ok)break;} catch{}
   if(i===60) throw Error('server not ready');
   await new Promise(r=>setTimeout(r,100));
  }
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  const cases=[
    ['legacy', base+'#/scheda?id=Attack%2FMelvorBase%3AStaggeringLash',true,1440],
  ];
  if(!process.argv.includes('--legacy-only')) cases.push(['raw static mobile',base+'attack-staggering-lash/',false,390],['hydrated static desktop',base+'attack-staggering-lash/',true,1440]);
  for(const [name,url,js,width] of cases){
   const page=await browser.newPage({javaScriptEnabled:js,viewport:{width,height:900}});
   await page.goto(url);
   await page.getByRole('heading',{name:'Staggering Lash',exact:true}).first().waitFor();
   const matching=page.locator('main h2').filter({hasText:/^Used by$/});
   assert.equal(await matching.count(),1,name+': missing Used by section');
   const section=page.locator('#attack-users');
   assert.equal(await section.count(),1,name+': duplicate section');
   const list=await section.getByRole('link').allTextContents();
   assert.deepEqual(list.map(x=>x.trim()),['Staggering Lash Greatsword','Wyvern'],name+': exact equipment + monster');
   for(const label of list){
    const href=await section.getByRole('link',{name:label.trim(),exact:true}).getAttribute('href');
    if(!name.startsWith('legacy')) assert.match(href,/^\/(?:item-staggering-lash-greatsword|enemy-wyvern)\/$/);
    assert.equal(new URL(href,url).origin,new URL(base).origin);
   }
   const nowrap=await section.evaluate(e=>e.scrollWidth<=e.clientWidth+2);
   assert(nowrap,name+': whole section must not overflow');
   await page.close();
  }
  console.log('Attack owners: linked native equipment and monster in all available views.');
 }finally{await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
