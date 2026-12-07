const assert=require('node:assert/strict');
const path=require('node:path');
const {spawn}=require('node:child_process');
const repo=path.resolve(process.env.WIKI_REPO||'.');
const {chromium}=require(require.resolve('playwright',{paths:[repo]}));
const port=process.env.PORT||18778, base='http://127.0.0.1:'+port+'/';
const server=spawn('python3',['-m','http.server',port,'--bind','127.0.0.1','--directory',path.join(repo,'public')],{stdio:'ignore'});

(async()=>{
  let browser;
  try {
    for(let n=0;;n++){
      if((await fetch(base).catch(()=>null))?.ok)break;
      assert(n<60,'Local server did not start');
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
    const page=await browser.newPage({bypassCSP:true});
    await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
    await page.goto(base,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>typeof trainingPlan==='function');
    const capture=()=>page.evaluate(()=>{
      const fixture={from:97,to:99,currentXP:trainingXP(98)-2,support:99,supportLevel:()=>99,mode:'supply',
        speed:0,xpBonus:0,inventory:{stock:new Map([['MelvorBase:RawWhale',25000],['MelvorBase:RawGiantEel',5]]),loaded:true}};
      const summarize=plan=>({seconds:plan.seconds,reached:plan.reached,
        ranges:plan.ranges.map(r=>({name:r.action.name,from:r.from,to:r.to,prep:r.prep,used:[...(r.used||[])]}))});
      const start=performance.now();
      const p=trainingPlan('Cooking',fixture);
      const short={...fixture,inventory:{stock:new Map([['MelvorBase:RawWhale',3],['MelvorBase:RawGiantEel',5]]),loaded:true}};
      const tiny=summarize(trainingPlan('Cooking',short));
      const several=[...fixture.inventory.stock];
      return {main:summarize(p),tiny,bankUnchanged:several[0][1]===25000,durationMs:performance.now()-start};
    });
    const after=await capture();
    assert.equal(after.main.reached,99);
    assert(after.main.seconds < 5*3600);
    assert(after.main.ranges.every(r=>r.name!=='Whale'||r.from>=98));
    assert(after.main.ranges.some(r=>r.name==='Whale'&&r.from===98&&r.prep===0&&r.used.some(([id])=>id==='MelvorBase:RawWhale')));
    assert(after.main.ranges.some(r=>r.name==='Giant Eel'&&r.from===97&&r.prep===0));
    assert(after.tiny.ranges.flatMap(r=>r.used).filter(([id])=>id==='MelvorBase:RawWhale').reduce((n,[,q])=>n+q,0)<=3);
    assert(after.bankUnchanged);
    const xp=await page.evaluate(()=>[trainingXP(98)-2,trainingXP(99)]);
    const i32=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
    const name=n=>Buffer.concat([Buffer.from([Buffer.byteLength(n)]),Buffer.from(n)]);
    const region=b=>Buffer.concat([i32(b.length),b]);
    const entity=(id,blob)=>[name('MelvorBase:'+id),region(blob)];
    const exp=value=>{const b=Buffer.alloc(8);b.writeDoubleLE(value);return Buffer.concat([i32(1),name('Experience'),region(b)]);};
    const items=Buffer.concat([i32(0),i32(1),Buffer.alloc(14),i32(2),
      i32(5),Buffer.alloc(2),name('MelvorBase:RawGiantEel'),
      i32(25000),Buffer.alloc(2),name('MelvorBase:RawWhale'),name('Bank'),i32(0),Buffer.alloc(1)]);
    const bytes=require('node:zlib').brotliCompressSync(Buffer.concat([
      i32(33),Buffer.alloc(16),name('Cooking Test'),name('MelvorBase:Standard'),Buffer.alloc(8),
      Buffer.alloc(4),i32(1),Buffer.alloc(17),i32(3),
      ...entity('Cooking',exp(xp[0])),...entity('Fishing',exp(xp[1])),
      ...entity('Bank',Buffer.concat([i32(1),name('Inventory'),region(items)])),
    ]));
    await page.evaluate(async list=>{
      await wikiLocalSaveState().ready;
      const decoded=await wikiLocalSaveDecode(new File([new Uint8Array(list)],'cooking.sav'));
      if(!decoded)throw Error('save did not decode');
      wikiLocalSaveAccept(decoded);
      publicGuides('Cooking');
    },Array.from(bytes));
    const result=page.locator('#training-plan-result');
    await result.getByRole('link',{name:'Whale',exact:true}).waitFor();
    assert.match(await result.innerText(),/From bank:/);
    assert.equal(await page.locator('#training-plan [name=from]').inputValue(),'97');
    const text=await result.innerText();
    assert.match(text,/Raw Giant Eel/);
    assert.match(text,/Raw Whale/);
    console.log(JSON.stringify({after,importedSaveUI:text},null,2));
  } finally { await browser?.close(); server.kill(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
