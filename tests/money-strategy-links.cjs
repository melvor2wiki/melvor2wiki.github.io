const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const port=18797,base='http://127.0.0.1:'+port+'/';
const server=spawn(process.env.PYTHON||'python',['-m','http.server',String(port),'--bind','127.0.0.1','--directory','public'],{stdio:'ignore',windowsHide:true});
(async()=>{
 let browser;
 try {
  for(let i=0;;i++){try{if((await fetch(base)).ok)break}catch{}if(i>=70)throw Error('server unavailable');await new Promise(r=>setTimeout(r,150));}
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  const page=await browser.newPage({viewport:{width:1100,height:850}});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>r.request().url().startsWith(base)||r.request().url().startsWith('data:')?r.continue():r.abort());
  await page.goto(base+'#/money');
  await page.locator('#money-explorer-result table tbody tr').first().waitFor({timeout:90000});
  const overall=await page.locator('#money-explorer-result table').last().locator('tbody tr').evaluateAll(rows=>rows.slice(0,6).map(r=>({label:r.cells[0].innerText,href:r.cells[0].querySelector('a')?.getAttribute('href'),strategy:r.cells[0].querySelectorAll('img').length,skills:r.cells[1].querySelectorAll('img').length})));
  assert(overall.length>=6);
  assert(overall.every(r=>r.href&&/money/.test(r.href)&&r.strategy===1&&r.skills>=1),JSON.stringify(overall));
  assert(overall.some(r=>r.label.startsWith('Fishing at ')));
  const first=page.locator('#money-explorer-result table').last().locator('tbody tr').first().locator('td').first().locator('a');
  const label=await first.innerText();await first.click(); await page.waitForFunction(()=>location.href.includes('money')&&document.querySelector('main h1')?.innerText!=='Money Making Guide',{timeout:30000}).catch(()=>{});
  assert((await page.locator('main').innerText()).includes(label.replace(/^Fishing at /,'')));
  // Inject a small, synthetic analysis with two actual catalog entries; no user save read/transmitted.
  await page.goto(base+'#/money?view=personal');
  await page.locator('[data-personal-money]').waitFor({state:'attached'});
  await page.evaluate(()=>{
    const entries=moneyRows();
    const fishing=entries.find(x=>x.skill==='Fishing'&&x.n.name==='Bountiful Corals');
    const wood=entries.find(x=>x.skill==='Woodcutting'&&x.n.name==='Magic Tree')||entries.find(x=>x.skill==='Woodcutting');
    const analysis={gold:[fishing,wood].map((entry,i)=>({entry,cycle:{gp:100,cash:0,seconds:10,actionSeconds:10,inputs:[]},rate:100-i,level:99,boosters:[]})),thievingMethods:[]};
    const panel=document.querySelector('[data-personal-money]');
    wikiSavePrivateMarkup(panel,wikiSaveMoney(analysis));wikiSaveBindMoney(panel,analysis);
  });
  const sr=page.locator('[data-personal-ranking] tbody tr');
  await sr.first().locator('td').nth(1).locator('img[src^="data:"]').waitFor({timeout:30000});
  const personal=await sr.evaluateAll(rows=>rows.map(r=>({strategy:r.cells[1].querySelector('a')?.innerText,href:r.cells[1].querySelector('a')?.getAttribute('href'),icons:[...r.querySelectorAll('img')].map(i=>i.getAttribute('src')?.startsWith('data:')),required:r.cells[2].querySelectorAll('img').length})));
  assert.equal(personal.length,2);
  assert(personal.every(r=>r.href&&/money/.test(r.href)&&r.icons.length>=2&&r.icons.every(Boolean)&&r.required>=1),JSON.stringify(personal));
  assert.equal(await page.locator('[data-personal-ranking] img:not([src^="data:"])').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS overall '+JSON.stringify(overall));
  console.log('PASS personal '+JSON.stringify(personal)+' (inline icons only)');
 }finally{if(browser)await browser.close();server.kill();}
})().catch(err=>{console.error(err);process.exitCode=1;});
