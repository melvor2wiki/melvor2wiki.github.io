const assert = require('node:assert/strict');
const {brotliCompressSync} = require('node:zlib');

module.exports = async function checkAgilityGuide(browser, base) {
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try {
    await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    await page.goto(base+'training-agility/');
    await page.waitForFunction(()=>typeof wikiLocalSaveState==='function');
    const result=page.locator('#agility-current-route');
    assert.equal(await result.count(),1,'Agility guide must expose the current course ranking');
    await result.getByText('Base rates at Agility 1.',{exact:false}).waitFor();
    assert.equal(await result.getByRole('link',{name:'Climb 7',exact:true}).count(),0);
    const xp=await page.evaluate(()=>trainingXP(85));
    const i32=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
    const name=n=>Buffer.concat([Buffer.from([Buffer.byteLength(n)]),Buffer.from(n)]);
    const region=b=>Buffer.concat([i32(b.length),b]);
    const f64=x=>{const b=Buffer.alloc(8);b.writeDoubleLE(x);return b;};
    const techniques=Buffer.concat([i32(2),name('MelvorBase:Climbing'),region(f64(29493)),name('MelvorBase:Jumping'),region(f64(3043))]);
    const pets=Buffer.concat([i32(1),name('MelvorBase:Momo'),region(Buffer.from([1]))]);
    const bytes=brotliCompressSync(Buffer.concat([
      i32(33),Buffer.alloc(16),name('Agility Test'),name('MelvorBase:Standard'),Buffer.alloc(8),
      Buffer.alloc(4),i32(1),Buffer.alloc(17),i32(1),name('MelvorBase:Agility'),
      region(Buffer.concat([i32(3),name('Experience'),region(f64(xp)),name('Techniques'),region(techniques),name('Pets'),region(pets)])),
    ]));
    await page.goto(base+'save-analyzer/');
    const input=page.locator('#wiki-save-file');
    await input.waitFor({state:'attached'});
    await input.setInputFiles({name:'agility.sav',mimeType:'application/octet-stream',buffer:bytes});
    await page.waitForFunction(()=>typeof wikiLocalSaveState==='function' && wikiLocalSaveState().record?.save?.techniques?.size===2);
    await page.evaluate(()=>wikiLocalSaveState().storage);
    await page.goto(base+'training-agility/');
    await result.getByText('Using your save · Agility 85',{exact:true}).waitFor();
    assert.match(await result.innerText(),/Climbing 20.*Jumping 10/);
    const audit=await page.evaluate(()=>{
      const save=wikiLocalSaveState().record.save;
      const rows=agilityGuideRateRows(save).rows.filter(r=>!r.paid);
      const tiny=agilityGuidePathCycle([{chance:.02,retry:0,skip:0,seconds:1}]);
      const easy=agilityGuidePathCycle([{chance:1,retry:0,skip:0,seconds:1}]);
      const retry=agilityGuidePathCycle([{chance:.5,retry:.7,seconds:2},{chance:.2,retry:0,skip:.5,seconds:3}]);
      const first=collection=>collection.find(r=>r.path.id.endsWith(':Climb1SimplePath')).obs[0];
      const momo=first(rows);
      const without=first(agilityGuideRateRows({...save,pets:new Map()}).rows);
      return {tiny,easy,retry,momoDelta:without.seconds-momo.seconds,
        ranked:rows.length>2 && rows.every((r,i)=>i===0||rows[i-1].rate>=r.rate)};
    });
    assert.equal(audit.tiny.seconds,50);
    assert(1000/audit.tiny.seconds < 30/audit.easy.seconds);
    assert(Math.abs(audit.retry.probability-(.5/.65)*.6)<1e-10);
    assert(Math.abs(audit.retry.seconds-((2/.65+(.5/.65)*1.5)/audit.retry.probability))<1e-10);
    assert(Math.abs(audit.momoDelta-.1)<1e-8);
    assert(audit.ranked);
    assert.match(await result.innerText(),/Best free path:/);
    assert.match(await result.innerText(),/Expected XP\/h/);
    assert.match(await result.locator('tbody tr').first().locator('details').textContent(),/per attempt/);
  } finally { await page.close(); }
};
