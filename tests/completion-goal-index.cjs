const assert=require('node:assert/strict');

module.exports=async function checkCompletionLog(page){
  const badge=page.locator('.completion-wip-callout');
  assert.equal(await badge.isVisible(),true);
  assert.equal(await page.locator('h1').innerText(),'100% Completion Guide');
  assert.equal(await badge.innerText(),'WORK IN PROGRESS\nThere are more than 105943 possible combinations to elaborate here.\n(There are 1080 atoms in the universe)');
  assert.equal(await badge.locator('strong sup').innerText(),'5943');
  assert.equal(await badge.locator('.completion-wip-context sup').innerText(),'80');
  assert.match(await badge.getAttribute('title'),/2063!.*Not all permutations are legal or distinct routes.*observable universe/);
  assert.ok(Array.from({length:2063},(_,i)=>BigInt(i+1)).reduce((a,b)=>a*b,1n)>10n**5943n);
  assert.deepEqual(await badge.evaluate(e=>{const s=getComputedStyle(e);return [s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth,s.borderRadius,s.outlineWidth,s.boxShadow,s.backgroundColor,s.borderTopColor,s.borderRightColor,s.borderBottomColor,s.borderLeftColor]}),['1px','1px','1px','1px','0px','0px','none','rgb(68, 45, 53)','rgb(163, 74, 78)','rgb(163, 74, 78)','rgb(163, 74, 78)','rgb(163, 74, 78)']);
  assert.ok(await badge.evaluate(e=>{const own=getComputedStyle(e),button=getComputedStyle(document.querySelector('[data-import-save-string]'));return own.padding===button.padding&&own.font===button.font&&own.minHeight===button.minHeight&&Math.abs(e.getBoundingClientRect().width-e.parentElement.clientWidth+parseFloat(getComputedStyle(e.parentElement).paddingLeft)+parseFloat(getComputedStyle(e.parentElement).paddingRight))<=2;}));
  const review=page.locator('#completion-review');
  assert.equal(await review.isVisible(),false);
  for(const id of ['#completion-calendar','.completion-passive-details','#completion-potion-batches','#completion-training-runs'])assert.equal(await page.locator(id).count(),0);
  assert.equal(await page.getByRole('button',{name:'Completion Checklist',exact:true}).count(),0);
  assert.equal(await review.getAttribute('inert'),'');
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
    assert.deepEqual(untimed.counts,[25,17,1792,179,25,3253]);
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
    assert.equal(await route.locator('tbody tr').filter({hasText:'Tainted Treant Leaf'}).count(),0);
    assert.equal(await page.evaluate(async()=>completionWalkthroughSteps(await completionPreparedRoute()).some(step=>
      step.node?.id===namespaced('TaintedTreantLeaf'))),false);
    assert.doesNotMatch(await page.innerText('#completion-sources-check'),/Tainted Treant Leaf/);
    await page.fill('#completion-step-query','');
  }
  await check.check();
  const count=await page.innerText('#completion-route-range');
  assert.equal(Number(count.split(' of ')[1].replace(/\D/g,'')),untimed.missing);
  await check.uncheck();
  await page.fill('#completion-step-query','The Sealed Grove');
  assert.equal(await route.locator('tbody tr').count(),0);
  await page.fill('#completion-step-query','Cooking Potion P2-A');
  assert(await route.locator('tbody tr').count()>0);
  await page.fill('#completion-step-query','');
  assert.equal(await review.isVisible(),false);
  const oldViewport=page.viewportSize();
  for(const width of [320,390,768]){
    await page.setViewportSize({width,height:820});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Full walkthrough overflow at '+width);
    assert.equal(await review.isVisible(),false);
  }
  if(oldViewport)await page.setViewportSize(oldViewport);
};
