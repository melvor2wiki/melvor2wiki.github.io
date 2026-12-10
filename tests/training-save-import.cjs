const assert = require('node:assert/strict');

module.exports = async function checkTrainingSaveCoverage(browser, base) {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  try {
    await page.route('**/*', req => req.request().url().startsWith(base) ? req.continue() : req.abort());
    await page.goto(base);
    await page.waitForFunction(()=>typeof publicGuides==='function');
    const ids=await page.evaluate(()=>(byType.get('Skill')||[]).map(s=>[bare(s.id),s.name]));
    assert(ids.length>=20,'Exercise the entire skill catalogue');
    for(const [id,name] of ids) {
      await page.goto(base+'#/guide?id='+encodeURIComponent(id));
      await page.getByRole('heading',{name:name+'/Training',exact:true}).waitFor({timeout:5000});
      const controls=page.locator('[data-training-save]');
      assert.equal(await controls.count(),1,id+': exactly one shared import panel');
      assert(await controls.locator('#wiki-save-file').isVisible(),id+': visible file picker');
      assert(await controls.getByLabel('Paste Save String').isVisible(),id+': visible save string');
      assert(await controls.getByRole('button',{name:'Import string',exact:true}).isEnabled(),id+': paste button enabled');
      assert.equal(await page.locator('#wiki-save-file').count(),1,id+': no duplicate file inputs');
      assert.equal(await page.locator('#wiki-save-string').count(),1,id+': no duplicate paste inputs');
      assert(await controls.evaluate(el=>Boolean(el.closest('#leveling,#fastest-route'))),id+': save panel inside Training');
    }
    await page.goto(base+'#/guide?id=Farming');
    await page.locator('#wiki-save-file').setInputFiles({name:'invalid.bak',mimeType:'application/octet-stream',buffer:Buffer.from('bad')});
    await page.waitForFunction(()=>document.querySelector('#wiki-save-status')?.textContent.includes('Could not read the save'),null,{timeout:5000});
    console.log('Verified file and string import controls on '+ids.length+' Training guides.');
  } finally { await page.close(); }
};
