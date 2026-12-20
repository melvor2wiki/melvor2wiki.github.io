const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.WIKI_TEST_ORIGIN||'http://127.0.0.1:18990';
const ko='https://ko-fi.com/sectex', mod='https://www.nexusmods.com/melvoridle2/mods/95';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const context=await browser.newContext({viewport:{width:1440,height:900}});
 const errors=[],external=[];
 await context.route('**/*',route=>{
   const url=route.request().url();
   if(url.startsWith(base+'/'))return route.continue();
   if(url===ko||url===mod){external.push(url);return route.fulfill({body:'External destination verified by link test.'});}
   return route.abort();
 });
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 async function sectionOrder(){
   const groups=page.locator('.wiki-sidebar .sidebar-group');
   assert.deepEqual(await groups.locator('h3').allTextContents(),['Navigation','Support the Wiki','Tools']);
   const support=groups.nth(1).locator('a');
   assert.equal(await support.getAttribute('href'),ko);
   assert.ok(await support.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0&&img.getBoundingClientRect().right<img.nextElementSibling.getBoundingClientRect().left));
   const tools=groups.nth(2).locator('a');
   assert.deepEqual((await tools.allTextContents()).map(x=>x.trim()),['Save Analyzer','Add button: View on the Wiki','Player Activity']);
   assert.equal(await tools.nth(1).getAttribute('href'),mod);
   assert.equal(await tools.nth(1).locator('strong').textContent(),'Add button:');
   assert.equal(await tools.nth(1).locator('svg[aria-hidden=true] path').getAttribute('d'),'M4 12 12 4M5 4h7v7');
   assert.equal(await tools.nth(1).evaluate(a=>getComputedStyle(a).fontWeight),'400');
   assert.ok(await page.locator('#wiki-number-format').isVisible());
   assert.equal(await page.locator('iframe[src*="ko-fi"],script[src*="ko-fi"]').count(),0);
   return [support,tools.nth(1)];
 }
 async function scrollRight(route,leftLocator,rightSelector,articleSelector){
   await page.goto(base+route);await page.locator('#main h1').waitFor();
   const left=page.locator(leftLocator),right=page.locator(rightSelector),copy=page.locator(articleSelector);
   await right.waitFor();
   for (const y of [700,1150]) {
     await page.evaluate(n=>scrollTo(0,n),y);
     await page.waitForFunction(n=>Math.abs(window.scrollY-n)<3,y);
     const a=await left.boundingBox(),r=await right.boundingBox(),c=await copy.boundingBox();
     assert.ok(Math.abs(a.y-52)<2&&Math.abs(r.y-64)<2,JSON.stringify({a,r,c}));
     assert.ok(c.x+c.width<=r.x&&a.x+a.width<c.x,'Three columns must not overlap');
   }
 }
 try{
   await page.goto(base+'/');
   const [support,nexus]=await sectionOrder();
   assert.equal(external.length,0,'External services should only open when clicked');
   for(const [link,url] of [[support,ko],[nexus,mod]]) {
     const [popup]=await Promise.all([page.waitForEvent('popup'),link.click()]);
     await popup.waitForLoadState(); assert.equal(popup.url(),url); await popup.close();
   }
   assert.deepEqual(external,[ko,mod]);
   await page.goto(base+'/save-analyzer/');
   const main=page.locator('#main');
   for(const n of ['Can I Idle?','Combat Simulator','Money Making','How Lucky Are You?','100% Completion Guide']) {
      assert.ok(await main.getByRole('link',{name:n,exact:true}).count(),n+' remains accessible in Save Analyzer');
   }
   await scrollRight('/skill-hitpoints/','.wiki-sidebar','.wiki-article-rail > aside.wiki-infobox','.wiki-article-rail-copy');
   await scrollRight('/enemy-wyvern/','.wiki-sidebar','.entity-layout>.entity-infobox','.entity-copy');
   await page.setViewportSize({width:1366,height:555});
   await page.goto(base+'/skill-hitpoints/');
   await page.evaluate(()=>scrollTo(0,950));await page.waitForFunction(()=>scrollY>=900);
   const left=page.locator('.wiki-sidebar'), right=page.locator('.wiki-article-rail>aside.wiki-infobox');
   const m=await left.evaluate(e=>({client:e.clientHeight,scroll:e.scrollHeight,y:e.getBoundingClientRect().y}));
   assert.ok(m.scroll>m.client&&Math.abs(m.y-52)<2);
   await left.evaluate(e=>e.scrollTop=e.scrollHeight);
   assert.ok(await left.evaluate(e=>e.scrollTop>0));
   const p=await page.locator('#wiki-number-format').boundingBox();
   assert.ok(p.y+p.height<=555.5&&p.y>=52,'Number format still reachable in short desktop viewport');
   const rr=await right.evaluate(e=>({y:e.getBoundingClientRect().y,max:getComputedStyle(e).maxHeight,cut:e.scrollHeight>e.clientHeight}));
   assert.equal(rr.max,'479px');assert.ok(Math.abs(rr.y-64)<2);
   if(rr.cut){await right.evaluate(e=>e.scrollTop=e.scrollHeight);assert.ok(await right.evaluate(e=>e.scrollTop>0));}
   await page.setViewportSize({width:1241,height:900});
   await page.goto(base+'/skill-hunting/');
   assert.equal(await page.locator('.wiki-article-rail>aside.wiki-infobox').evaluate(e=>getComputedStyle(e).position),'static');
   const wideTable=page.getByRole('region',{name:'Animals and Traps table'});
   assert.ok(await wideTable.evaluate(e=>e.scrollWidth-e.clientWidth<=1),'Preserve wide Hunting table on medium desktops');
   await page.goto(base+'/skill-hitpoints/');
   await page.setViewportSize({width:390,height:844});
   assert.equal(await left.isVisible(),false);
   assert.notEqual(await right.evaluate(e=>getComputedStyle(e).position),'sticky');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);
   const crawler=await browser.newContext({javaScriptEnabled:false,viewport:{width:1440,height:900}});
   const p0=await crawler.newPage();await p0.goto(base+'/skill-hitpoints/');assert.equal(await p0.locator('.wiki-article-rail > aside.wiki-infobox').count(),1);
   async function mobileInsets(tab,width){
     await tab.setViewportSize({width,height:844});
     await tab.goto(base+'/');await tab.locator('#main h1').waitFor();
     const title=await tab.locator('#main h1').boundingBox(), card=await tab.locator('.wiki-content').boundingBox();
     const pref=await tab.locator('.wiki-mobile-preferences:visible label').first().boundingBox();
     const suggest=await tab.locator('.article-tabs a').first().boundingBox();
     const nav=await tab.getByRole('heading',{name:'Main Navigation',exact:true}).boundingBox();
     assert.ok(title.x-card.x>=14,JSON.stringify({width,title,card}));
     assert.ok([pref,suggest,nav].every(e=>e&&Math.abs(e.x-title.x)<2),JSON.stringify({width,title,pref,suggest,nav}));
     assert.ok(title.x+title.width<=card.x+card.width-14);
     assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No page-width scrolling on mobile');
   }
   for(const w of [320,390,768]){await mobileInsets(p0,w);await mobileInsets(page,w);}
   await crawler.close();
   console.log('Sidebar links, external click-only behavior, Save Analyzer shortcuts, sticky legacy/entity and mobile/no-JS passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
