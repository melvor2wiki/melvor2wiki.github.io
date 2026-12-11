const assert = require('node:assert/strict');
const {brotliCompressSync} = require('node:zlib');

module.exports = async function checkAgilityGuide(browser, base) {
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try {
    await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    await page.goto(base+'training-agility/');
    await page.waitForFunction(()=>typeof wikiLocalSaveState==='function');
    const section=page.locator('#leveling');
    const result=section.locator('[data-training-options]');
    await section.getByRole('heading',{name:'Training (1–99)',exact:true}).waitFor({timeout:5000});
    assert.equal(await section.locator('table').count(),1,'One leveling table, no secondary ranking or paid table');
    assert.deepEqual((await result.locator('th').allTextContents()).slice(0,2),['Level','Next options']);
    assert.equal((await result.locator('tbody tr td:first-child').first().innerText()).split('–')[0],'1');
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
    await section.getByLabel('Paste Save String').fill(bytes.toString('base64'));
    await section.getByRole('button',{name:'Import string',exact:true}).click();
    await section.getByRole('heading',{name:'Training (85–99)',exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('.save-paste-status')?.textContent==='Save loaded on this device.');
    await section.locator('#wiki-save-file').setInputFiles({name:'agility.bak',mimeType:'application/octet-stream',buffer:bytes});
    await page.waitForFunction(()=>document.querySelector('#wiki-save-status')?.textContent==='Save loaded on this device.');
    await page.waitForFunction(()=>typeof wikiLocalSaveState==='function' && wikiLocalSaveState().record?.save?.techniques?.size===2);
    await page.evaluate(()=>wikiLocalSaveState().storage);
    await page.goto(base+'training-agility/');
    await section.getByRole('heading',{name:'Training (85–99)',exact:true}).waitFor();
    assert.equal(await section.locator('table').count(),1);
    const first=async()=>result.locator('tbody tr').first().locator('td');
    let cells=await first();
    assert.equal((await cells.nth(0).innerText()).split('–')[0],'85');
    const best=await page.evaluate(()=>{
      const save=wikiLocalSaveState().record.save, top=agilityGuideRateRows(save).rows.find(r=>!r.paid);
      return {course:top.course.name,path:top.path.name};
    });
    assert.deepEqual(await cells.nth(1).getByRole('link').allTextContents(),[best.course,best.path]);
    assert.doesNotMatch(await section.innerText(),/Paid entry courses|Obstacle details|Best free path:/);
    assert.equal(await section.getByLabel('Target level').isVisible(),false);
    await section.locator('details[data-training-extra] summary').click();
    await section.getByLabel('Target level').fill('87');
    await section.getByRole('heading',{name:'Training (85–87)',exact:true}).waitFor();
    assert.equal((await result.locator('tbody tr td:first-child').last().innerText()).split('–').at(-1),'87');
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
    assert.equal(await section.locator('table').count(),1);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Training must fit mobile width');
    await page.goto(base+'#/guide?id=Farming');
    await page.waitForFunction(()=>document.querySelector('[data-training-save] [data-save-overview-info]')?.textContent==='Save loaded' || document.querySelector('[data-training-save] [data-save-overview-info]')?.textContent.startsWith('Save date'));
    assert.equal(await page.evaluate(()=>wikiLocalSaveState().record?.file.name),'agility.bak');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Farming training must fit mobile width');
  } finally { await page.close(); }
};
