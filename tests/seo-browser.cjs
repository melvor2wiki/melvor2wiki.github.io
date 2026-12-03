const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const port=process.env.PORT||18787;
const base='http://127.0.0.1:'+port+'/';
const server=spawn('python3',['-m','http.server',port,'--bind','127.0.0.1','--directory','public'],{stdio:'ignore'});
(async()=>{
  let browser;
  try {
    for(let i=0;;i++){
      try { if((await fetch(base)).ok)break; } catch {}
      if(i===50)throw Error('Local HTTP server did not start');
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    const preview=process.argv.includes('--preview');
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
    const raw=await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:844}});
    await raw.goto(base); await raw.getByText('Welcome to the Melvor 2 Wiki!',{exact:true}).waitFor();
    const guideLink = await raw.locator('a[href="money-making-guide.html"]:visible').first().getAttribute('href');
    await raw.goto(new URL(guideLink, raw.url()).href);
    assert.match(raw.url(),/money-making-guide\.html$/);
    await raw.locator('main h1').filter({hasText:'Money Making Guide'}).waitFor();
    const item=[...(await(await fetch(base+'sitemap.xml')).text()).matchAll(/<loc>[^<]+\/(item-[^<]+\.html)<\/loc>/g)][0]?.[1];
    assert(item,'sitemap contains item pages');
    await raw.goto(base+item);
    const title=await raw.locator('main h1').innerText(); assert(title.trim().length>0);
    if(preview) assert.equal(await raw.locator('meta[name=robots]').getAttribute('content'),'noindex, nofollow');
    const page=await browser.newPage();
    await page.route('**/*',r=>r.request().url().startsWith(base) ? r.continue() : r.abort());
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'#/money');
    await page.waitForURL(/money-making-guide\.html$/);
    await page.locator('main h1').filter({hasText:'Money Making Guide'}).waitFor();
    const selector='#wiki-number-format';
    await page.locator(selector).selectOption('en-US');
    await page.waitForLoadState();
    await page.goto(base+'#/combat-planner');
    await page.waitForURL(/combat-simulator\.html$/);
    await page.locator('main h1').filter({hasText:'Combat Simulator'}).waitFor();
    assert.equal(await page.locator(selector).inputValue(),'en-US','locale persists across clean pages');
    await page.goto(base+item);
    assert.equal((await page.locator('main h1').innerText()).trim(),title.trim());

    // Parameterized views must preserve UI state and keep fragments off the server.
    await page.goto(base+'#/cerca?q=bronze');
    await page.waitForURL(/app\.html#\/cerca\?q=bronze$/,{timeout:6000});
    await page.locator('main h1').filter({hasText:'Results for'}).waitFor();
    assert.equal(await page.locator('#query').inputValue(),'bronze');
    assert.equal(await page.locator('meta[name=robots]').count(),1);
    await page.goto(base+'#/categoria?id=items&pagina=2');
    await page.waitForURL(/app\.html#\/categoria\?id=items&pagina=2$/);
    await page.locator('main h1').filter({hasText:'Items'}).waitFor();
    await page.goto(base+'#/famiglia?id=ArtisanRecipe');
    await page.waitForURL(/app\.html#\/famiglia\?id=ArtisanRecipe$/);
    await page.locator('main h1').filter({hasText:'Artisan Recipe'}).waitFor();
    await page.goto(base+'#/scheda?id=Skill%2FMelvorBase%3AThieving');
    await page.waitForURL(/skill-thieving\.html$/);
    await page.locator('main h1').filter({hasText:'Thieving'}).waitFor();
    assert.deepEqual(errors,[]);
    if(preview){
      assert.equal((await fetch(base+'config.js')).status,404);
      assert.equal((await fetch(base+'preview-config.js')).status,200);
      assert.equal(await page.locator('meta[name=google-adsense-account]').count(),0);
    }
    console.log('Verified mobile without JS, static item, legacy money and simulator links, and local preferences.');
  }finally{if(browser)await browser.close();server.kill();}
})().catch(err=>{console.error(err);process.exitCode=1;});
