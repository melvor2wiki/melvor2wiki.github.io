const assert=require('node:assert/strict');

module.exports=async function checkCompletionLog(page){
  const review=page.locator('#completion-review');
  await review.locator('summary').click();
  const search=review.locator('input[type=search]');
  const category=review.locator('select');
  const results=review.locator('#completion-review-results');
  const route=page.locator('#completion-route-table');
  const check=page.locator('#completion-untimed');
  const untimed=await page.evaluate(async()=>{
    const raw=await completionPreparedRoute();
    const counts=completionGuideCatalog().groups.slice(0,6).map(group=>group.rows.length);
    const visible=completionWalkthroughSteps(raw);
    const configured=new Set(game.EntityConfig[namespaced('Quests')].Quests.map(row=>
      namespaced(typeof row==='string'?row:row.Id)));
    const questRows=completionGuideCatalog().groups.find(g=>g.id==='quests').rows;
    const matches=questRows.every(({node})=>configured.has(node.id)&&completionActiveQuest(node));
    const unregistered=(byType.get('Quest')||[]).filter(node=>!configured.has(node.id));
    const serialized=JSON.stringify(raw,(_,v)=>v?.key&&byKey.get(v.key)===v?{$node:v.key}:v);
    const inactiveRefs=unregistered.filter(node=>serialized.includes('"'+node.key+'"')||serialized.includes('"'+node.id+'"'));
    const claims=raw.steps.filter(step=>step.action==='Claim quest reward'&&step.node?.type==='Quest').map(step=>step.node.id);
    return {counts,missing:visible.filter(row=>row.seconds==null).length,build:payload.build,
      registered:configured.size, matches, inactiveRefs:inactiveRefs.map(node=>node.id), claims,
      inactiveDetailResolves:Boolean(publicNode('Quest','TheSealedGrove'))&&!completionActiveQuest(publicNode('Quest','TheSealedGrove'))};
  });
  if(String(untimed.build)==='27079290'){
    assert.deepEqual(untimed.counts,[25,17,1793,179,25,3253]);
    assert.equal(untimed.registered,17);
    assert.equal(untimed.matches,true);
    assert.deepEqual(untimed.inactiveRefs,[]);
    assert.equal(untimed.inactiveDetailResolves,true);
    assert.deepEqual(untimed.claims.map(id=>Number(id.split('MQ').at(-1))).sort((a,b)=>a-b),Array.from({length:17},(_,i)=>i+1));
    const styleGoals=await page.evaluate(()=>completionGuideCatalog().groups.find(g=>g.id==='guild').rows
      .filter(row=>row.node.data.Goal?.Data?.PlayerCombatStyle)
      .map(row=>wikiTaskObjective(row.node)));
    assert(styleGoals.length>0);
    assert(styleGoals.every(text=>!text.includes('FiremakingBonfire')&&!text.includes('Magic Bonfire')));
    const calendar=page.locator('#completion-calendar');
    await calendar.locator('summary').click();
    await calendar.locator('tbody tr').first().waitFor();
    assert.equal(await calendar.locator('tbody tr').count(),268);
    await calendar.locator('input').fill('268');
    assert.equal(await calendar.locator('tbody tr').count(),1);
    assert.match(await calendar.locator('tbody tr').innerText(),/Slayer/);
    await calendar.locator('input').fill('');
    await calendar.locator('select').selectOption('cost');
    assert.match(await calendar.locator('tbody tr').first().innerText(),/Ranching/);
    await calendar.locator('summary').click();
    assert.equal(await route.locator('tbody tr').filter({hasText:'Tainted Treant Leaf'}).count(),0);
    assert.equal(await page.evaluate(async()=>completionWalkthroughSteps(await completionPreparedRoute()).some(step=>
      step.node?.id===namespaced('TaintedTreantLeaf'))),false);
    assert.doesNotMatch(await page.innerText('#completion-sources-check'),/Tainted Treant Leaf/);
    await page.click('#completion-training-runs summary');
    const repeats=page.locator('#completion-training-runs');
    await repeats.locator('tbody tr').first().waitFor();
    assert.equal(await repeats.locator('tbody tr').count(),186);
    assert.equal(await repeats.locator('button[data-route-step]').count(),702);
    await page.click('#completion-training-runs summary');
    await page.click('#completion-potion-batches summary');
    const batches=page.locator('#completion-potion-batches');
    assert.equal(await batches.locator('tbody tr').count(),13);
    assert.equal(await batches.locator('button').count(),23);
    await batches.locator('button').first().click();
    assert.match(await route.innerText(),/Cooking Potion P2-A/);
    assert.match(await route.innerText(),/700/);
    await page.click('#completion-potion-batches summary');
    await page.fill('#completion-step-query','');
  }
  await check.check();
  const count=await page.innerText('#completion-route-range');
  assert.equal(Number(count.split(' of ')[1].replace(/\D/g,'')),untimed.missing);
  for(const id of ['skills','quests','items','monsters','pets','guild']){
    await category.selectOption(id);
    assert(await results.locator('button[data-route-step]').count()>0,id);
    assert.doesNotMatch(await results.innerText(),/undefined|NaN/);
  }
  await category.selectOption('quests');
  await search.fill('The Sealed Grove');
  assert.equal(await results.locator('tbody tr').count(),0);
  await search.fill('');
  await page.fill('#completion-step-query','The Sealed Grove');
  assert.equal(await route.locator('tbody tr').count(),0);
  await page.fill('#completion-step-query','');
  await category.selectOption('guild');
  await review.locator('input[type=checkbox]').check();
  assert.match(await results.innerText(),/counter|requirements/i);
  await review.locator('input[type=checkbox]').uncheck();
  await category.selectOption('items');
  await results.locator('[data-more-goals]').click();
  assert.equal(await results.locator('tbody tr').count(),80);
  await search.fill('TaintedTreantLeaf');
  assert.equal(await results.locator('tbody tr').count(),0);
  await search.fill('CookingPotionP2A');
  await results.locator('button[data-route-step]').first().click();
  assert.equal(await check.isChecked(),false);
  assert.equal(await route.locator('tbody tr').count(),1);
  assert.match(await route.innerText(),/Cooking Potion P2-A/);
  await search.fill('MelvorNoSuchItem123');
  assert.equal(await results.locator('tbody tr').count(),0);
  await search.fill('');
  await category.selectOption('');
  await page.fill('#completion-step-query','');
  await review.locator('summary').click();
};
