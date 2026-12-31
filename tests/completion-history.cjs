const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async function checkHistory(page,base) {
  const old=page.getByRole('link',{name:'Open the preserved 0.11.8-alpha walkthrough',exact:true});assert.equal(await old.getAttribute('href'),'/history/build-27079290/');
  const dir=path.resolve('public/history/build-27079290');
  const meta=JSON.parse(fs.readFileSync(path.join(dir,'view-proof.json'),'utf8'));
  assert.deepEqual([meta.historical_build,meta.visible_steps,meta.raw_steps,meta.pages],['27079290',9148,9880,46]);assert.equal(meta.current_save_import,false);
  let rows=[];
  for(let n=1;n<=meta.pages;n++){
    const html=fs.readFileSync(path.join(dir,n===1?'':('page-'+String(n).padStart(3,'0')),'index.html'),'utf8');
    assert.match(html,/Historical 0.11.8-alpha/);assert.match(html,/does not apply or import current saves/);
    rows.push(...[...html.matchAll(/data-original-step="([0-9]+)"/g)].map(x=>Number(x[1])));
  }
  assert.deepEqual(rows,meta.visible_original_numbers);
  const oldTab=await page.context().newPage();
  try{
    await oldTab.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    await oldTab.setViewportSize({width:390,height:844});
    for(const [suffix,count,last] of [['',200,'200'],['page-046/',148,'9148']]){
      await oldTab.goto(base+'history/build-27079290/'+suffix);
      assert.equal(await oldTab.locator('h1').innerText(),'Historical Completion Guide');
      assert.equal(await oldTab.locator('tbody tr').count(),count);
      assert(await oldTab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert.equal(await oldTab.locator('tbody tr').last().locator('td').first().innerText(),last);
    }
  }finally{await oldTab.close();}
  console.log('PASS historic guide compatibility (9148 historical rows, 46 pages)');
};
