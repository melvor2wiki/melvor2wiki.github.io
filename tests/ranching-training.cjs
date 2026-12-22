const assert=require('node:assert/strict');
module.exports=async function checkRanchingTraining(page,base,shots=false){
  await page.goto(base+'training-ranching/');
  await page.getByRole('heading',{name:'Ranching/Training',exact:true}).waitFor();
  const options=page.locator('[data-training-options]');
  const withFood=options.getByRole('button',{name:'With Food',exact:true});
  const withoutFood=options.getByRole('button',{name:'Without Food',exact:true});
  const rows=options.locator('tbody tr');
  const from=page.locator('#training-manual [name=from]'),to=page.locator('#training-manual [name=to]');
  await withFood.waitFor();
  assert.equal(await withFood.getAttribute('aria-pressed'),'true');
  assert.equal(await from.isVisible(),false);
  assert.deepEqual(await options.locator('thead th').allTextContents(),['Levels','Highest base XP/hour per animal','Theoretical base XP/hour per full enclosure']);
  assert.equal(await options.locator('.table-shared,#ranching-starting-option').count(),0);
  const all=await page.evaluate(()=>{
    const nodes=guideV2UnlockNodes('Ranching');
    const ranges=readerRanchingRows(nodes,1,99);
    const less=readerRanchingRows(nodes,1,99,false);
    const result=[];
    for(let level=1;level<=99;level++){
      const range=ranges.find(r=>r.from<=level&&r.to>=level),free=less.find(r=>r.from<=level&&r.to>=level);
      if(!range||!free)throw Error('Missing range at '+level);
      if(range.adults.some(o=>guideV2Level(o.animal,'Ranching')>level||o.chain?.some(p=>guideV2Level(p,'Ranching')>level)))throw Error('Future unlock at '+level);
      if(free.adults.some(o=>o.feed.length)||free.full.some(o=>o.feed.length))throw Error('Feeding in free mode at '+level);
      if(range.adults.some((o,i)=>i>0&&o.base>range.adults[i-1].base))throw Error('Animal rate misordered at '+level);
      if(range.full.some((o,i)=>i>0&&o.base*o.count>range.full[i-1].base*range.full[i-1].count))throw Error('Pen rate misordered at '+level);
      if(range.full.some(o=>guideV2Level(o.pen,'Ranching')>level||o.count!==o.pen.data.AnimalLimit))throw Error('Pen tier invalid at '+level);
      result.push([level,range.adults[0]?.animal.name,free.adults[0]?.animal.name]);
    }
    const example=ranges.find(r=>r.from<=73&&r.to>=73);
    return {animals:nodes.length,example:example.adults.filter(o=>['Wolf','Elk','Cow'].includes(bare(o.animal.id))).map(o=>[bare(o.animal.id),o.base]),pens:example.full.filter(o=>['Wolf','Elk','Cow'].includes(bare(o.animal.id))).map(o=>[bare(o.animal.id),o.count,o.base*o.count]),all:result};
  });
  assert.equal(all.animals,20);
  assert.deepEqual(all.example,[['Wolf',68],['Elk',52],['Cow',37]]);
  assert.ok(all.pens.some(p=>p.join()==='Cow,12,444'));
  assert.ok(all.pens.some(p=>p.join()==='Wolf,3,204'));
  assert.ok(all.pens.some(p=>p.join()==='Elk,4,208'));
  assert.equal(all.all.length,99);
  await page.locator('#training-manual [data-training-extra] summary').click();
  await from.fill('73'); await to.fill('74');
  await page.getByRole('heading',{name:'Training (73–74)',exact:true}).waitFor();
  assert.equal(await rows.count(),1);
  assert.equal(await rows.first().locator('td').first().innerText(),'73–74');
  const individual=rows.first().locator('td').nth(1), herd=rows.first().locator('td').nth(2);
  assert.match(await individual.innerText(),/Wolf\s+68 XP\/h/);
  assert.match(await individual.innerText(),/Raw Meat.*4/s);
  assert.match(await individual.innerText(),/Slayer tasks completed/);
  assert.match(await herd.innerText(),/Cow\s+444 XP\/h/);
  assert.match(await herd.innerText(),/Pasture VIII/);
  if(shots)await page.locator('#leveling').screenshot({path:'/tmp/ranching-guide-desktop.png'});
  await withoutFood.click();
  assert.equal(await withoutFood.getAttribute('aria-pressed'),'true');
  assert.match(await individual.innerText(),/Elk\s+52 XP\/h/);
  assert.match(await individual.innerText(),/Cow\s+37 XP\/h/);
  assert.doesNotMatch(await rows.first().innerText(),/Wolf|Raw Meat|Pig/);
  await from.fill('66');
  await page.getByRole('heading',{name:'Training (66–74)',exact:true}).waitFor();
  assert.equal(await withoutFood.getAttribute('aria-pressed'),'true');
  assert.equal(await rows.count(),1,'No-feed mode must not split on unrelated fed animal unlocks');
  await from.fill('73');
  await page.getByRole('heading',{name:'Training (73–74)',exact:true}).waitFor();
  await withFood.click();
  assert.match(await rows.first().locator('td').nth(1).innerText(),/Wolf\s+68 XP\/h/);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});
    const geometry=await page.evaluate(()=>{
      const t=document.querySelector('[data-training-options] table'),wrap=t.closest('.table-wrap')||t.parentElement;
      return {page:document.documentElement.scrollWidth,viewport:innerWidth,wrap:wrap.getBoundingClientRect().width,inside:wrap.scrollWidth};
    });
    assert(geometry.page<=geometry.viewport+1,JSON.stringify(geometry));
    assert(geometry.wrap<=geometry.viewport+1,JSON.stringify(geometry));
    if(shots&&width===390)await page.locator('#leveling').screenshot({path:'/tmp/ranching-guide-mobile.png'});
  }
  await from.fill('99'); await to.fill('99');
  await page.getByRole('heading',{name:'Training (99)',exact:true}).waitFor();
  assert.equal(await rows.count(),1);
  assert.match(await rows.first().locator('td').nth(1).innerText(),/Jadestone Golem\s+178 XP\/h/);
  console.log('Verified Ranching: 20 animals, all 99 levels, both modes, conditional gates, legal enclosure capacity, clipped ranges and mobile page width.');
};
