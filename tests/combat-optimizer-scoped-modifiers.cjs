const assert=require('node:assert/strict');
module.exports=async function checkScopedTrainingModifiers(page,base){
  await page.goto(base+'#/combat-simulator');await page.locator('#combat-planner').waitFor();
  const results=await page.evaluate(async()=>{
    const skills=['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer','Astrology'];
    const items=['StoneSword','MithrilPlatebody','MithrilPlatelegs','MithrilHelmet','MithrilBoots','Glowfin'].map(x=>publicNode('Item',x)).filter(Boolean);
    const createSave=node=>({skills:new Map(skills.map(s=>[s,trainingXP(99)])),bank:[{items:items.map(n=>({id:n.id,quantity:100}))}],pets:new Map(),astrology:new Map([['Fixture',{minor:[],major:[namespaced(node)]}]]),equipment:{slots:new Map()},stats:new Map(),mastery:new Map(),shop:new Map(),wallet:new Map(),quests:new Map(),toolbelts:new Map(),slayer:new Map(),combatFood:namespaced('Glowfin')});
    const target=combatPlannerTargets().find(t=>!t.kind&&bare(t.node.id)==='Golbin'&&t.area);
    const areas=new Map(idleData().areas.map(a=>[a.node.id,a]));const out=[];
    for(const node of ['HydenMajor3','QimicanMajor2']){
      const ctx=combatOwnedContext(createSave(node));const e=combatOptimizeEncounter(target,ctx,areas);
      const train=await combatOptimizeBuilds(ctx,'Attack',()=>{},()=>true,{simulateCrits:true,simulateDarkness:true,trainingXPOnly:true});
      const gold=await combatOptimizeBuilds(ctx,'gold',()=>{},()=>true,{simulateCrits:true,simulateDarkness:true});
      const ranked=await combatOptimizeRank(train.players,[e],'Attack',()=>{},()=>true,ctx,false,1);
      out.push({node,sampled:ranked.ranked.length,positiveXP:ranked.ranked.every(r=>r.sampled&&r.rate.xp>0),goldRemainsStrict:gold.players.every(p=>p.unsupported.size>0)});
    }
    return out;
  });
  for(const row of results){assert(row.sampled>0,row.node+' must not invalidate unrelated XP rates');assert(row.positiveXP);assert(row.goldRemainsStrict,'Gold and drop estimates must not silently ignore unmodeled modifiers');}
  console.log('Verified scoped passive modifiers preserve sampled XP and strict economic model.');
};
