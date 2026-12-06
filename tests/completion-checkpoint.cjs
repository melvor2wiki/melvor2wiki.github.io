'use strict';
// Run from the repository root with: node path/to/checkpoint-test.cjs [route.zip]
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const zip=process.argv[2]||'release/completion-default.zip';
const {build,route}=JSON.parse(execFileSync('unzip',['-p',zip,'completion-default.json'],{maxBuffer:24*1024*1024}));
const js=fs.readFileSync('public/data.js','utf8');
const payload=JSON.parse(JSON.parse(js.slice(js.indexOf('=')+1).trim().replace(/;\s*$/,'')));
assert.equal(build,payload.build);
const ns=payload.game.Namespace+':';
const options=route.steps.flatMap(step=>step.extra?.goal?[step]:[]);
const countPoints=steps=>steps.reduce((n,step)=>n+(step.seconds===null),0);
const entities=payload.game.Objects;
const find=(type,id)=>entities[type].find(row=>row.Id===id);
const id=(s,p)=>s[p]?.$node?.split('/')[1]?.replace(ns,'');
const guild=(name)=>options.find(row=>id(row,'guildTask')===name&&row.seconds!==null&&row.amount>0);
const scope=(key,step)=>step.extra?.goal?.Data?.[key];
assert.equal(countPoints(route.steps),route.unknown);
assert(!route.steps.some((step,i)=>step.number!==i+1||step.seconds!==null&&(!Number.isFinite(step.seconds)||step.seconds<0)));
const shops=new Set(payload.game.EntityConfig[ns+'Shop'].Purchases.map(row=>(typeof row==='string'?row:row.Id).replace(ns,'')));
assert(!route.steps.some(s=>s.node?.$node?.startsWith('ShopPurchase/')&&!shops.has(id(s,'node'))));
assert.equal(new Set(route.steps.map(row=>id(row,'guildTask')).filter(Boolean)).size,3253);
const thieving=guild('ThievingTask14');
assert(thieving);
assert.equal(find('ThievingRecipe',id(thieving,'node')).Category,scope('Location',thieving));
assert.equal(find('ThievingRecipe',id(thieving,'node')).RecipeType,scope('TargetType',thieving));
const potion=guild('HerbloreTask76');
assert(potion);
const recipe=find('HerbloreRecipe',id(potion,'node'));
assert.equal(recipe.Potency,scope('Potency',potion));
assert.equal(recipe.PotionGroup,scope('PotionGroup',potion));
const unlock=recipe.Requirements.find(row=>row.Type===ns+'ItemStatistic');
const prep=route.steps.find(row=>row.number<potion.number&&row.target?.$node==='Item/'+unlock.Data.Item);
assert(prep&&prep.seconds!==null);
const artisan=guild('BeastcraftingTask25');
assert(artisan);
const outfit=find('ArtisanRecipe',id(artisan,'node'));
assert.equal(outfit.Subcategory,scope('Subcategory',artisan));
assert(artisan.amount*outfit.Steps>=scope('MaxProgress',artisan));
assert((artisan.amount-1)*outfit.Steps<scope('MaxProgress',artisan));
console.log('PASS completion model',build,route.priority,route.steps.length,route.unknown,'unmodeled');
const combat=options.filter(row=>row.extra?.combatGear);
assert(combat.length>=20,'Expected the clean-loadout combat models to survive serialization');
for(const row of combat){
 const d=row.extra.goal.Data;
 const enemy=find('Enemy',id(row,'node'));
 const area=find('CombatArea',row.extra.area.$node.split('/')[1].replace(ns,''));
 const stances=enemy.Stances.filter(x=>x.Weight>0).map(x=>find('AttackStance',x.Stance.replace(ns,'')));
 const used=find('AttackStance',row.extra.combat.stance.$node.split('/')[1].replace(ns,''));
 const stats=payload.monsters.enemies[enemy.Id];
 assert.equal(stances.length,1);
 if(enemy.Id==='Harpy'){
  assert.equal(area.Id,'ToweringDivide');
  assert.deepEqual(enemy.Attacks,[{Attack:ns+'RapidDive',Chance:.2}]);
  const attack=find('Attack','RapidDive');
  assert.equal(attack.Hits.length,1);
  assert.equal(attack.Hits[0].Damage[0].Formula.Data.Percent,1);
  assert.equal(attack.OnHitEffects[0].Effect.Data.Effect,ns+'Haste');
  assert.equal(attack.OnHitEffects[0].AppliesTo,'Self');
  const haste=find('TurnCountingEffect','Haste');
  assert.equal(haste.DefaultTurns,2);
  assert.equal(haste.Modifiers[0].Value,-.15);
 }else if(enemy.Id==='NightfangFish'){
  assert.equal(area.Id,'CrescentLake');
  assert.equal(stats.ward,9);
  assert(!enemy.Passives?.length&&!area.Effect&&!enemy.PauseOnSpawn);
  assert.deepEqual(enemy.Attacks,[{Attack:ns+'Nightfang',Chance:.25}]);
  assert.equal(stances[0].Id,'Stab');
  const attack=find('Attack','Nightfang');
  assert(attack.IsAvoidable&&!attack.DamageType&&!attack.PreHitEffects?.length&&!attack.OnHitEffects?.length);
  assert.equal(attack.Hits.length,1);
  const hit=attack.Hits[0];
  assert.equal(hit.Count,1);
  assert.equal(hit.Interval,0);
  assert.equal(hit.Damage.length,1);
  assert.equal(hit.Damage[0].Character,'Attacker');
  assert.equal(hit.Damage[0].Formula.Type,ns+'MaxHit');
  assert.equal(hit.Damage[0].Formula.Data.Percent,.75);
  assert(['AttackTask57','AttackTask58','AttackTask59'].includes(id(row,'guildTask')));
  assert.equal(d.PlayerCombatStyle,ns+'Melee');
  const c=row.extra.nightfangStandalone;
  assert(c && Number.isInteger(c.foodReserve) && Number.isInteger(c.rawCount));
  assert.equal(c.fish.$node,'FishingRecipe/'+ns+'PebbleBank');
  assert.equal(c.cook.$node,'CookingRecipe/'+ns+'Trout');
  assert.equal(c.trials,64);
  assert.equal(c.completions,c.trials);
  assert.equal(c.deaths,0);
  assert(c.foodReserve>0?c.rawCount>=c.foodReserve&&c.prepSeconds>0:c.rawCount===0&&c.prepSeconds===0);
  assert(c.fightSeconds>0&&c.fightSeconds<=c.horizon);
  assert(Math.abs(row.seconds-c.prepSeconds-c.fightSeconds)<1e-8);
 }else assert(!enemy.Attacks?.length);
 if(area.Id==='SlimeForest'){
  assert.deepEqual(enemy.Passives,[ns+'Slime']);
  const passive=find('CombatPassive','Slime').Modifiers.CombatEffect;
  assert.equal(passive.length,1);
  assert.equal(passive[0].Modifier.Effect.Data.Effect,ns+'Rejuvenate');
  const healing=find('EndOfTurnHealingEffect','Rejuvenate').HealingPerTurn.Formula;
  assert.equal(healing.Type,ns+'CurrentHitpoints');
  assert.equal(healing.Data.Percent,.05);
  const effect=area.Effect.Modifiers.CombatEffect;
  assert.equal(effect.length,1);
  assert.equal(effect[0].Chance,.5);
  assert.equal(effect[0].Modifier.Trigger.Data.Type,'OnAttack');
  assert.equal(effect[0].Modifier.Effect.Data.Effect,ns+'Ensnared');
  const slow=find('TurnCountingEffect','Ensnared');
  assert.equal(slow.Modifiers[0].Value,.1);
  assert.equal(slow.DefaultTurns,1);
 }else if(enemy.Id==='CreeperVines'){
  assert.equal(area.Id,'GreenMangroves');
  assert(!area.Effect);
  assert.deepEqual(enemy.Passives,[ns+'Ensnare']);
  const e=find('CombatPassive','Ensnare').Modifiers.CombatEffect;
  assert.equal(e.length,1);
  assert.equal(e[0].Chance,.25);
  assert.equal(e[0].Modifier.Trigger.Data.Type,'OnHit');
  assert.equal(e[0].Modifier.Effect.Data.Effect,ns+'Ensnared');
  assert.equal(e[0].Modifier.Effect.Data.Configuration.Turns,2);
  assert.equal(find('TurnCountingEffect','Ensnared').Modifiers[0].Value,.1);
  const c=row.extra.creeperStandalone;
  assert(c && c.foodReserve>0 && c.rawCount>=c.foodReserve);
  assert.equal(c.fish.$node,'FishingRecipe/'+ns+'PebbleBank');
  assert.equal(c.cook.$node,'CookingRecipe/'+ns+'Trout');
  assert.equal(c.trials,64);
  assert.equal(c.completions,c.trials);
  assert.equal(c.deaths,0);
  assert(c.prepSeconds>0&&c.fightSeconds>0);
  assert(Math.abs(row.seconds-c.prepSeconds-c.fightSeconds)<1e-8);
 }else assert(!enemy.Passives?.length&&!area.Effect);
 assert(!area.Passives?.length&&!area.Darkness);
 if(enemy.Id!=='NightfangFish')assert(!stats.ward);
 assert(area.Enemies.includes(ns+enemy.Id));
 assert(row.seconds>0&&/64 continuous/.test(row.note));
 assert(row.extra.combatGear.some(x=>x.$node===row.extra.combat.weapon.$node));
 if(d.PlayerCombatStyle)assert.equal(used.CombatStyle,d.PlayerCombatStyle);
 if(d.PlayerStance)assert.equal(ns+used.Id,d.PlayerStance);
 for(const req of d.Conditions||[]){
   const source=req.Data||{};
   assert(!source.IsOr);
   if(req.Type===ns+'EnemyCombatLevelCondition')assert(stats.combatLevel>=(source.MinCombatLevel??0)&&stats.combatLevel<=(source.MaxCombatLevel??Infinity));
   if(req.Type===ns+'CharacterUsingCombatStyle')assert.equal(source.Component.Component.replace(ns,'')==='Enemy'?stances[0].CombatStyle:used.CombatStyle,source.Style);
   if(req.Type===ns+'CharacterUsingStance')assert.equal(ns+(source.Component.Component.replace(ns,'')==='Enemy'?stances[0].Id:used.Id),source.Stance);
 }
}
console.log('PASS',combat.length,'serialized clean-loadout combat objectives');
if(route.priority.includes('early-beast-key')){
 const findItem=(item,method)=>route.steps.find(row=>row.target?.$node==='Item/'+ns+item&&(!method||row.node?.$node===method));
 const key=findItem('BeastChestKey','ItemUpgrade/'+ns+'BeastChestKey');
 const equipped=route.steps.find(row=>row.action==='Equip in toolbelt'&&row.node?.$node==='Item/'+ns+'BeastChestKey');
 const knife=findItem('BeastcraftersKnife','ThievingRecipe/'+ns+'LockedBeastChest');
 assert(key&&equipped&&knife&&key.number<equipped.number&&equipped.number<knife.number);
 for(const half of ['BeastChestKeyHalfA','BeastChestKeyHalfB'])assert(findItem(half)?.number<key.number);
 const supplies=route.steps.filter(row=>row.action==='Prepare chest supplies');
 assert(supplies.length>0&&supplies.every(row=>row.target?.$node==='Item/'+ns+'Lockpick'&&Number.isInteger(row.amount)&&row.amount>0));
 assert(supplies.every(row=>row.number<equipped.number||row.node?.$node!=='ThievingRecipe/'+ns+'LockedBeastChest'));
 console.log('PASS acquired and equipped Beast Chest key before knives, with lockpick supplies');
}
if(route.priority.includes('early-satchel')){
 const item='Item/'+ns+'GraverobbersSatchel';
 const acquired=route.steps.find(row=>row.target?.$node===item&&row.seconds>0);
 const equipped=route.steps.find(row=>row.action==='Equip in toolbelt'&&row.node?.$node===item);
 const first=route.steps.find(row=>row.phase==='Mastery Guild'&&id(row,'guildTask')?.startsWith('Thieving'));
 assert(acquired&&equipped&&first&&acquired.number<equipped.number&&equipped.number<first.number);
 console.log('PASS acquired and equipped the satchel ahead of Thieving objectives');
}
if(route.priority.includes('early-beast-key')){
 const findItem=(item,method)=>route.steps.find(row=>row.target?.$node==='Item/'+ns+item&&(!method||row.node?.$node===method));
 const key=findItem('BankChestKey','ItemUpgrade/'+ns+'BankChestKey');
 const equipped=route.steps.find(row=>row.action==='Equip in toolbelt'&&row.node?.$node==='Item/'+ns+'BankChestKey');
 const necklace=findItem('JewelledNecklace','ThievingRecipe/'+ns+'LockedBankChest');
 assert(key&&equipped&&necklace&&key.number<equipped.number&&equipped.number<necklace.number);
 for(const half of ['BankChestKeyHalfA','BankChestKeyHalfB'])assert(findItem(half)?.number<key.number);
 assert(!route.steps.some(r=>r.node?.$node==='ThievingRecipe/'+ns+'LockedBankChest'&&r.action==='Prepare chest supplies'&&r.number>equipped.number&&r.number<necklace.number));
 assert(options.filter(row=>row.extra?.combatGear).length>=74);
 console.log('PASS acquired and equipped Bank Chest key before necklaces');
}
if(route.priority.includes('guild-prefix=Farming:')){
 const cutoff=Number(route.priority.match(/guild-prefix=Farming:(\d+)/)?.[1]);
 const order=[...new Set(route.steps.filter(step=>step.phase==='Mastery Guild').map(step=>id(step,'guildTask')).filter(Boolean))];
 assert(cutoff>0&&order.slice(0,cutoff).every(name=>name.startsWith('Farming')));
 assert(!order[cutoff].startsWith('Farming'));
 console.log('PASS early Farming block, full remaining guild list retained');
}
const valueRows=options.filter(row=>row.extra.goal.Type===ns+'ActionGainItemValue');
assert.equal(valueRows.length,72);
const verifiedValue=valueRows.filter(row=>row.action==='Verify guild progress');
assert.equal(verifiedValue.length,64);
assert(verifiedValue.every(row=>row.seconds===0&&row.note.includes('no sale required')));
assert.equal(verifiedValue.filter(row=>id(row,'guildTask')?.startsWith('Thieving')).length,6);
assert.equal(verifiedValue.filter(row=>id(row,'guildTask')?.startsWith('Cooking')).length,6);
assert.equal(verifiedValue.filter(row=>id(row,'guildTask')?.startsWith('Fishing')).length,6);
console.log('PASS item-value progress uses earlier output, never a sale');
const restrictedClears=route.steps.filter(row=>{
 const task=find('MasteryGuildTask',id(row,'guildTask'));
 const goal=task?.Goal;
 return row.action==='Clear dungeon'&&goal?.Type===ns+'CombatKillEnemy'&&
   (goal.Data.PlayerCombatStyle||goal.Data.PlayerStance);
});
assert(restrictedClears.length>0,'Expected style-restricted dungeon objectives');
for(const row of restrictedClears){
 const {Enemy,PlayerCombatStyle,PlayerStance}=find('MasteryGuildTask',id(row,'guildTask')).Goal.Data;
 assert.equal(ns+id(row,'target'),Enemy);
 const dungeon=find('Dungeon',id(row,'node'));
 assert(dungeon.Enemies.some(wave=>{
   const live=wave.Enemies.filter(candidate=>candidate.Weight>0);
   return live.length===1&&live[0].Enemy===Enemy;
 }));
 if(row.seconds===null){
   assert(!row.extra.combat);
   continue;
 }
 const used=id(row.extra.combat,'stance');
 if(PlayerCombatStyle)assert.equal(find('AttackStance',used).CombatStyle,PlayerCombatStyle);
 if(PlayerStance)assert.equal(ns+used,PlayerStance);
}
console.log('PASS dungeon-only kills target the required boss and never borrow another combat style');
if(route.priority.includes('late-pie-family')){
 const tagged=route.steps.filter(row=>row.phase==='Mastery Guild'&&id(row,'guildTask'));
 const order=[...new Set(tagged.map(row=>id(row,'guildTask')))];
 const thievingEnd=order.findLastIndex(task=>{
   const data=find('MasteryGuildTask',task);
   return task.startsWith('ThievingTask')&&data?.Goal?.Type!==ns+'ActionGainItemValue'&&
     !(route.priority.includes('late-guild-pets')&&!data?.Goal&&!data?.TriggerGoal&&
       data?.ConditionGoal?.Type===ns+'PetUnlocked'&&
       find('Pet',data.ConditionGoal.Data.Pet?.replace(ns,''))?.Trigger?.Type===ns+'ChancePerExperience')&&
     !(route.priority.includes('defer-extra=')&&data?.ConditionGoal?.Type===ns+'Level'&&data.ConditionGoal.Data.Level===99);
 });
 const pies=Array.from({length:13},(_,i)=>'CookingTask'+(72+i));
 assert(thievingEnd>=0);
 assert.deepEqual(order.filter(task=>pies.includes(task)).sort(),pies);
 for(const task of pies){
   const linked=find('MasteryGuildTask',task).LinkedTask?.replace(ns,'');
   if(linked)assert(order.indexOf(linked)<order.indexOf(task),'Linked tasks keep prerequisite order');
 }
 for(const task of ['CookingTask73','CookingTask74','CookingTask75','CookingTask76','CookingTask78','CookingTask80'])
   assert(order.indexOf(task)>thievingEnd,'Large pie batches follow Thieving when not needed to unlock a guild rank');
 assert(order.indexOf('CookingTask71')<thievingEnd,'Other Cooking tasks keep their original place');
 assert.equal(tagged.filter(row=>id(row,'guildTask')==='CookingTask6'&&row.action.startsWith('Train Cooking')).length,0);
 console.log('PASS pie family stays linked after Thieving; all other Cooking remains in place');
}
if(route.priority.includes('dungeon-whole-wave')){
 const improved=route.steps.filter(row=>row.extra?.waveComparison);
 assert(improved.length>0,'Expected at least one full-wave equipment improvement');
 for(const row of improved){
   const {original,saved,stance}=row.extra.waveComparison;
   const count=row.extra.actions??row.amount;
   assert(row.note.startsWith('Wave-by-wave benchmark.'));
   assert(count>=3&&saved>0&&saved<original);
   assert(Math.abs(row.seconds/count-(original-saved))<1e-8);
   const from=find('AttackStance',id({stance},'stance'));
   const to=find('AttackStance',id(row.extra.combat,'stance'));
   assert.equal(from.CombatStyle,to.CombatStyle);
   if(row.extra.style)assert.equal(to.CombatStyle,row.extra.style);
 }
 console.log('PASS',improved.length,'same-style wave benchmarks with preserved dungeon goals');
}
if(route.priority.includes('defer-extra=')){
 const caps=route.priority.split('+').find(f=>f.startsWith('defer-extra=')).slice(12).split(',');
 for(const cap of caps){
   const [skill,level]=cap.split(':');
   const training=route.steps.filter(row=>row.phase==='Pre-Guild training'&&row.action.startsWith('Train '+skill+' '));
   if(skill==='Thieving'&&Number(level)===30){
     // The Act 1 gates already put Thieving beyond this standalone cap.
     const gated=route.steps.filter(row=>row.phase==='Act 1'&&row.action.startsWith('Train Thieving '));
     assert(gated.some(row=>Number(row.action.split(' ').at(-1))>=Number(level)));
     assert.equal(training.length,0);
   }else assert(training.some(row=>row.action.endsWith(' to '+level)));
   assert(training.every(row=>Number(row.action.split(' ').at(-1))<=Number(level)));
   const late=route.steps.find(row=>{
     if(!row.guildTask)return false;
     const g=find('MasteryGuildTask',id(row,'guildTask'))?.ConditionGoal;
     return g?.Type===ns+'Level'&&g.Data.Level===99&&g.Data.Component.Entity===ns+skill&&
       (row.action==='Verify guild progress'&&row.seconds===0||
         skill==='Beastcrafting'&&/^Train Beastcrafting (?:97|98) to 99$/.test(row.action)&&row.seconds>0);
   });
   assert(late&&late.phase==='Mastery Guild');
   if(skill==='Beastcrafting'){
     assert(late.action==='Verify guild progress'||late.number>route.steps.findLastIndex(row=>
       id(row,'guildTask')==='BeastcraftingTask102'));
   }
 }
 console.log('PASS the later level-99 milestones reuse the mandatory guild training');
}

if(route.priority.includes('native-astral-offerings')){
 const mode=find('AstralOfferingsRewardMode','AstralOfferings');
 const steps=route.steps.filter(row=>row.extra?.astral);
 assert.equal(steps.length,6);
 for(const step of steps){
   const f=step.extra.astral, recipe=find('ArtisanRecipe',id(step,'node'));
   assert(recipe&&mode.AllowedCategories.includes(recipe.Category));
   const level=recipe.Requirements.find(r=>r.Type===ns+'Level'&&r.Data.Component.Entity===ns+'Beastcrafting').Data.Level;
   assert.equal(f.recipeLevel,level);
   assert(mode.Rewards.some(r=>r.Item===ns+id(step,'target')&&level>=r.MinLevel&&level<=r.MaxLevel));
   assert(Math.abs(f.chance-(1-.99**recipe.Steps))<1e-12&&step.seconds>0);
 }
 console.log('PASS six Astral Offerings estimates use recipe tier and nominal step odds');
}
if(route.priority.includes('native-herblore-batch-groups')){
 const tasks=[120,121,122,123,140,141,142,143,147];
 for(const i of tasks){
   const row=route.steps.find(row=>id(row,'guildTask')==='HerbloreTask'+i&&row.action==='Complete objective');
   assert(row?.seconds>0&&row.extra.goal.Type===ns+'HerbloreBrewPotionGroup'&&row.amount>0);
   const recipe=find('HerbloreRecipe',id(row,'node')), data=row.extra.goal.Data;
   assert.equal(recipe.PotionGroup,data.PotionGroup);
   assert.equal(recipe.Potency,data.Potency);
   const gate=recipe.Requirements.find(r=>r.Type===ns+'ItemStatistic');
   if(gate)assert(gate.Data.Statistic===ns+'HerbloreItemGained');
 }
 console.log('PASS nine new Tier II Herblore milestones use exact potion groups, potency and quantities');
}
if(route.priority.includes('native-guild-technique-batches')){
 const targets=['Rappelling|0|33','Balancing|0|25','Balancing|25|40','Evading|20|25','Evading|25|35','Evading|35|40'];
 const levels=Array.from({length:40},(_,i)=>{
   const l=i+1,x=Math.pow(2,1/3.25);
   return Math.floor((l*l-l+600*(Math.pow(2,l/3.25)-x)/(x-1))/6);
 });
 for(const spec of targets){
   const [tech,from,to]=spec.split('|');
   const rows=route.steps.filter(row=>row.extra?.technique===tech&&row.extra.targetLevel===Number(to));
   assert(rows.length>=2);
   const count=rows.reduce((sum,row)=>{
     const course=find('AgilityCourse',id(row,'node')), path=find('AgilityCoursePath',id(row,'target'));
     assert(row.seconds>0&&course.GivesTechniqueXP&&course.Paths.includes(ns+path.Id));
     assert(path.Obstacles.every(x=>find('AgilityObstacle',x.slice(ns.length)).Technique===ns+tech));
     return sum+row.amount*path.BaseTechniqueExperience;
   },0);
   assert(count+(levels[from-1]||0)>=levels[to-1]);
   if(tech!=='Evading'||to!=='40'){
     const first=rows[0]; const food=route.steps[first.number-2];
     assert(food.action==='Reserve healing food'&&food.seconds>0);
   }
 }
 console.log('PASS six advanced technique phases have exact path XP and separate healing supplies');
}
if(route.priority.includes('native-mq14-techniques')){
 const rows=route.steps.filter(row=>id(row.context||{},'quest')==='MQ14'&&row.context.step===1&&row.context.task===1);
 const training=rows.filter(row=>/^Train (Climbing|Jumping|Evading) on Simple Path$/.test(row.action));
 const food=rows.find(row=>row.action==='Reserve healing food');
 assert(food&&food.number<training[0].number&&food.amount>0);
 const total=new Map();let agilityXP=0;
 const levels=Array.from({length:45},(_,l)=>Math.floor(Array.from({length:l},(_,i)=>Math.floor(i+1+300*2**((i+1)/7))).reduce((a,b)=>a+b,0)/4));
 for(const row of training){
   const course=find('AgilityCourse',id(row,'node')), path=find('AgilityCoursePath',id(row,'target'));
   assert(row.seconds>0&&course.Paths.includes(ns+path.Id));
   assert(course.Requirements.every(r=>r.Type===ns+'Level'&&r.Data.Component.Entity===ns+'Agility'&&agilityXP>=levels[r.Data.Level-1]));
   assert(path.Obstacles.every(id=>find('AgilityObstacle',id.slice(ns.length)).Technique===ns+row.extra.technique));
   agilityXP+=path.BaseExperience*row.amount;
   total.set(row.extra.technique,(total.get(row.extra.technique)||0)+path.BaseTechniqueExperience*row.amount);
 }
 assert.equal(training.length,10);
 assert(agilityXP===91734&&['Climbing','Jumping','Evading'].every(skill=>total.get(skill)>=29493));
 console.log('PASS MQ14 technique practice unlocks its own courses and reaches all three targets');
}
if(route.priority.includes('native-jumping-40')){
 const steps=route.steps.filter(row=>row.action==='Train Jumping on Simple Path'&&id(row.context||{},'quest')!=='MQ14');
 assert.deepEqual(steps.map(row=>[id(row,'node'),row.amount]),[['Jump3',6],['Jump4',139],['Jump5',928],['Jump6',1278]]);
 const held=route.steps.find(row=>row.action==='Reserve healing food'&&id(row,'node')==='Trout');
 assert(held?.amount===750&&held.number<steps[0].number);
 const prep=route.steps.find(row=>row.number<held.number&&row.number>held.number-5&&id(row,'target')==='Trout'&&row.amount>=750&&row.seconds>0);
 assert(prep);
 const gates=route.steps.filter(row=>[49,50,51,52,53,107,108,109,110].some(i=>id(row,'guildTask')==='BeastcraftingTask'+i)&&row.action==='Complete objective');
 assert.equal(gates.length,9);
 assert(gates.every(row=>row.seconds>0&&row.number>steps.at(-1).number));
 console.log('PASS Jumping 20 to 40 has new food, verified paths, and precedes nine Storm armour and weapon milestones');
}
if(route.priority.includes('beast-batches-scope-safe')){
 const active=[27,28,29,30,31,32,33,34,35,56,57,60,76,77,78,79,80,81,85,86,87,88,89,90,94,95,96,97,98,103,104,105,106];
 for(const i of active){
   const step=route.steps.find(row=>id(row,'guildTask')==='BeastcraftingTask'+i&&/^Complete objective(?: with Astral Offerings)?$/.test(row.action));
   assert(step?.seconds>0&&step.extra.goal.Type===ns+'ArtisanCompleteStep');
   const recipe=find('ArtisanRecipe',id(step,'node')), data=step.extra.goal.Data;
   assert.equal(recipe.Subcategory,data.Subcategory);
   assert(step.amount*recipe.Steps>=step.extra.count);
   assert((step.amount-1)*recipe.Steps<step.extra.count);
 }
 console.log('PASS 33 additional Beastcrafting objectives use exact matched recipes and nominal recipe steps');
}
if(route.priority.includes('beast-batch-early-hide')||route.priority.includes('beast-batches-scope-safe')){
 for(let i=36;i<=48;i++){
   const step=route.steps.find(row=>id(row,'guildTask')==='BeastcraftingTask'+i&&row.action==='Complete objective');
   assert(step?.seconds>0&&step.extra.goal.Type===ns+'ArtisanCompleteStep');
   const recipe=find('ArtisanRecipe',id(step,'node')), data=step.extra.goal.Data;
   assert.equal(recipe.Subcategory,data.Subcategory);
   assert(step.amount*recipe.Steps>=step.extra.count);
   assert((step.amount-1)*recipe.Steps<step.extra.count);
 }
 console.log('PASS 13 Dragonhide objectives use the exact armour family and nominal recipe steps');
}
if(route.priority.includes('credit-rock=Diamond')){
 const milestones=route.steps.filter(row=>row.extra?.goal?.Type===ns+'MiningMineRock'&&row.extra.goal.Data.Recipe===ns+'Diamond');
 assert.equal(milestones.length,4);
 assert(milestones.every(row=>row.seconds===0&&row.action==='Verify guild progress'));
 const before=route.steps.filter(row=>row.number<milestones[0].number&&id(row,'node')==='Diamond'&&
   row.node.$node.startsWith('MiningRecipe/')&&row.seconds>0&&row.extra?.method?.p===1);
 assert(before.reduce((sum,row)=>sum+(row.extra.actions||0),0)>=10000);
 console.log('PASS the Diamond milestones reuse only earlier break cycles of the matching rock');
}
if(route.priority.includes('astral-guild-overlap')){
 const steps=route.steps.filter(row=>row.extra?.astralGuild);
 assert.equal(steps.length,7);
 const unlock=route.steps.find(row=>id(row,'target')==='CeedyrMajor4'&&row.action==='Unlock major node');
 assert(unlock&&unlock.number<steps[0].number);
 const used=route.steps.slice(0,unlock.number-1).filter(row=>id(row,'node')==='Ceedyr'&&row.action==='Unlock major node').length;
 const minors=route.steps.slice(0,unlock.number-1).filter(row=>id(row,'node')==='Ceedyr'&&row.action==='Unlock minor node').length;
 assert(minors>=4*(used+1));
 for(const row of steps){
   const recipe=find('ArtisanRecipe',id(row,'node')), data=row.extra.goal.Data;
   assert.equal(recipe.Subcategory,data.Subcategory);
   assert(row.amount*recipe.Steps>=row.extra.count);
   assert(Math.abs(row.extra.astralGuild.chance-(1-.99**recipe.Steps))<1e-12);
 }
 const firsts=route.steps.filter(row=>row.action==='Check before collecting gifts'&&['CeedyrKnife','CeedyrGloves'].includes(id(row,'node')));
 assert.equal(firsts.length,2);
 for(const row of firsts){
   const gift=id(row,'target'), item=id(row,'node');
   const group=steps.filter(s=>id(s.extra.astralGuild,'gift')===gift);
   const count=group.reduce((sum,s)=>sum+s.amount,0);
   const opening=route.steps.find(s=>s.number>row.number&&id(s,'node')===gift&&id(s,'target')===item);
   const drop=opening.extra.method.p;
   const predicted=(1-group[0].extra.astralGuild.chance*drop)**count;
   assert(Math.abs(opening.extra.conditionalLoot.remainingChance-predicted)<1e-12);
 }
 console.log('PASS the early Ceedyr choice and legal Guild batch reuse');
}
if(route.priority.includes('shared-ceedyr-gifts')){
 const checks=route.steps.filter(row=>row.action==='Check before collecting gifts'&&['CeedyrCape','CeedyrHat'].includes(id(row,'node')));
 assert.equal(checks.length,2);
 for(const check of checks){
   const later=id(check,'node'), earlier=id(check,'target');
   const [gift,probability,count]=later==='CeedyrCape'?['SimpleGiftOfCeedyr',.6,121]:['CharitableGiftOfCeedyr',2/3,552];
   const before=route.steps[check.number-2];
   assert(id(before,'node')===gift&&id(before,'target')===earlier);
   const opening=route.steps.find(row=>row.number>check.number&&id(row,'node')===gift&&id(row,'target')===later);
   const pending=route.steps.slice(check.number,opening.number-1);
   assert(pending.length&&pending.some(row=>row.extra?.astral)&&pending.every(row=>row.note.includes('Quantities are route averages')&&!row.note.includes('undefined')));
   if(route.priority.includes('astral-guild-overlap')){
     const group=route.steps.filter(s=>id(s.extra?.astralGuild||{},'gift')===gift);
     const n=group.reduce((sum,row)=>sum+row.amount,0), q=group[0].extra.astralGuild.chance;
     const p2=opening.extra.method.p, p1=before.extra.method.p;
     const actual=(1-q*p2)**n-(1-q*(p1+p2))**n*p2/(p1+p2);
     assert(Math.abs(opening.extra.conditionalLoot.remainingChance-actual)<1e-12);
   }else assert(Math.abs(opening.extra.conditionalLoot.remainingChance-probability)<1e-12);
   assert(opening.note.includes('Average gifts if missing: '+count)&&opening.note.includes('Stop at the first copy'));
 }
 console.log('PASS gifts are reused only for exact tables and the entire later branch is clearly optional');
}
if(route.priority.includes('early-smith-preservation-gloves')){
 const first=route.steps.find(row=>row.extra?.preservation);
 const glove=route.steps.find(row=>id(row,'node')==='SmithingGlovesII'&&row.action==='Equip in toolbelt');
 assert(glove&&glove.number<first.number);
 assert(route.steps.filter(row=>row.extra?.preservation).every(row=>Math.abs(row.extra.preservation.chance-.07)<1e-10));
 const bolts=route.steps.find(row=>id(row,'target')==='SpectreBolts'&&id(row,'node')==='SpectreBolts'&&row.node.$node.startsWith('ItemUpgrade/'));
 assert(bolts?.seconds===1);
 assert.equal(route.steps.filter(row=>row.node?.$node==='ShopPurchase/'+ns+'SmithingGlovesII').length,1);
 console.log('PASS Smithing Gloves II bought once and equipped before the 7% preservation batches');
}
if(route.priority.includes('native-preservation-targets')){
 const rows=route.steps.filter(s=>s.extra?.preservation);
 assert.equal(rows.length,17);
 for(const step of rows){
   const f=step.extra,p=f.preservation,goal=find('MasteryGuildTask',id(step,'guildTask')).Goal;
   assert.equal(goal.Type,ns+'ArtisanPreserveItem');
   const craft=find('ArtisanRecipe',id(step,'node'));
   const total=craft.Ingredients.Items.filter(i=>i.Item===goal.Data.Item).reduce((a,b)=>a+b.Quantity,0);
   assert.equal(p.units,total);
   assert(p.chance>0&&p.chance<=1&&step.seconds>0&&f.count>0);
   assert.equal(p.successes,Math.ceil(f.count/p.units));
   assert(Math.abs(p.meanAttempts-p.successes/p.chance)<1e-8);
   assert.equal(step.amount,Math.ceil(p.meanAttempts));
 }
 console.log('PASS exact Smithing preservation unit counts, probabilities and expected attempts');
}

if(route.priority.includes('conservative-rune-discount')){
 for(let suffix=77;suffix<=89;suffix++){
  const g='DefenceTask'+suffix, source=find('MasteryGuildTask',g);
  const row=route.steps.find(s=>id(s,'guildTask')===g&&s.action==='Complete objective');
  assert(row?.seconds>0&&row.note.includes('64 continuous'));
  const weapon=id(row.extra.combat,'weapon'), spell=id(row.extra.combat,'spell');
  assert(weapon&&spell);
  assert.equal(id(row.extra.combat,'stance'),'Defensive');
  assert.equal(row.extra.style,ns+'Magic');
  const level=payload.monsters.enemies[id(row,'node')].combatLevel;
  const limit=source.Goal.Data.Conditions.find(c=>c.Type===ns+'EnemyCombatLevelCondition').Data;
  assert(level>=limit.MinCombatLevel&&level<=limit.MaxCombatLevel);
 }
 console.log('PASS thirteen Focused magic objectives use legal level bands and keep rune charges');
}

if(route.priority.includes('native-heist-milestones')){
 const vault=find('ThievingRecipe','PalaceVault');
 const bonus=find('ThievingHeistBonus','PalaceVault1');
 assert.equal(vault.Stages,25);
 assert(vault.HeistBonuses.includes(ns+'PalaceVault1'));
 assert.equal(bonus.Requirements[0].Data.Component.Entity,ns+'Agility');
 assert.equal(bonus.Requirements[0].Data.Level,92);
 assert.equal(bonus.Bonuses[0].Value,-2);
 const med=route.steps.find(row=>id(row,'node')==='PalaceVault'&&id(row,'target')==='AphirosMedallion'&&row.seconds>0);
 assert(med&&med.extra.actions===1001);
 // This fixture already meets Agility 92, but neither the two techniques
 // nor the silver-key requirement is credited for this first Medallion.
 const odds=(100+123)/(100+3580);
 const seconds=1001*23*(4+(1-odds)*2)/odds;
 assert(Math.abs(med.seconds-seconds)<1e-6);
 console.log('PASS Palace Vault prices only the unlocked heist stage reduction');
}

if(route.priority.includes('credit-matched-trees')){
 for(const [suffix,tree] of [[24,'MagicTree'],[87,'RedwoodTree']]){
   const task='WoodcuttingTask'+suffix;
   const source=find('MasteryGuildTask',task);
   assert.equal(source.Goal.Type,ns+'WoodcuttingCutTree');
   assert.equal(source.Goal.Data.Recipe,ns+tree);
   assert(!source.TriggerGoal&&!source.Goal.Data.Conditions?.length);
   const completion=route.steps.find(row=>id(row,'target')===task&&id(row,'guildTask')===task&&row.action==='Verify guild progress');
   assert.equal(completion?.seconds,0);
   const finishedCuts=route.steps.slice(0,completion.number-1)
     .filter(row=>id(row,'node')===tree&&row.seconds>0&&
       (row.action==='Obtain'||row.action.startsWith('Train Woodcutting ')||row.action==='Complete objective'))
     .reduce((n,row)=>n+(row.extra?.actions??row.amount??0),0);
   assert(finishedCuts>=source.Goal.Data.MaxProgress,'Only past, same-recipe completed cuts count');
 }
 console.log('PASS matching Magic and Redwood cuts cover the exact Guild milestones');
}

if(route.priority.includes('credit-jadestone')){
 const goal='MiningTask76';
 const milestone=route.steps.find(row=>id(row,'guildTask')===goal);
 assert(milestone&&milestone.seconds===0&&milestone.action==='Verify guild progress');
 const prior=route.steps.filter(row=>row.number<milestone.number&&id(row,'node')==='Jadestone'&&
   row.seconds>0&&(/^(Obtain|Complete objective|Train Mining )/.test(row.action)));
 assert(prior.reduce((n,row)=>n+(row.extra?.actions??row.amount??0),0)>=30000);
 console.log('PASS the Jadestone Guild milestone reuses completed rocks');
}
if(route.priority.includes('wurm-shared-loot')){
 const ring=route.steps.find(row=>id(row,'target')==='SandstormRing'&&row.extra?.conditionalLoot);
 const lure=route.steps.find(row=>id(row,'target')==='WurmLure'&&id(row,'node')==='BabyWurm');
 assert(ring&&lure&&lure.number<ring.number&&id(ring,'node')==='BabyWurm'&&ring.phase==='Item collection');
 const {fullSeconds,remainingChance}=ring.extra.conditionalLoot;
 assert.equal(ring.extra.method.roll,lure.extra.method.roll);
 assert(Math.abs(remainingChance-1/3)<1e-10);
 assert(Math.abs(ring.seconds-fullSeconds*remainingChance)<1e-8);
 assert.match(ring.note,/Skip if the ring dropped/);
 console.log('PASS optional Sandstorm Ring cleanup uses shared-table probability');
}

if(route.priority.includes('griffin-batch-quote')){
 const chain=['BeastcraftingTask99','BeastcraftingTask100','BeastcraftingTask101','BeastcraftingTask102'];
 for(const task of chain){
  const step=guild(task);
  const recipe=step&&find('ArtisanRecipe',id(step,'node'));
  const objective=find('MasteryGuildTask',task).Goal.Data;
  assert(step&&recipe&&step.action==='Complete objective');
  assert.equal(recipe.Subcategory,objective.Subcategory);
  assert(step.amount*recipe.Steps>=step.extra.count);
  assert((step.amount-1)*recipe.Steps<step.extra.count);
 }
 console.log('PASS all four Griffin weapon goals retain priced, category-matched recipe batches');
}

if(route.priority.includes('beast-matched-quotes')){
 for(const [suffix,sub] of [[72,'BeastcraftingShields'],[82,'BeastcraftingWildebeastWeapons'],
   [83,'BeastcraftingWildebeastWeapons'],[84,'BeastcraftingWildebeastWeapons']]){
   const task='BeastcraftingTask'+suffix;
   const rows=route.steps.filter(row=>id(row,'guildTask')===task);
   const completed=rows.find(row=>row.action==='Complete objective'&&id(row,'target')===task);
   assert(completed?.seconds>0);
   const recipe=find('ArtisanRecipe',id(completed,'node'));
   assert.equal(recipe.Subcategory,ns+sub);
   assert.equal(completed.extra.goal.Type,ns+'ArtisanCompleteStep');
   assert.equal(completed.amount,Math.ceil(completed.extra.count/recipe.Steps));
   assert(rows.filter(row=>row.action==='Obtain').every(row=>row.seconds>0&&row.number<completed.number));
 }
 console.log('PASS four Beastcrafting tasks retain priced, category-matched recipe batches');
}

if(route.priority.includes('early-gem-heads')){
 const purchases=route.steps.filter(row=>row.action==='Buy upgrade'&&id(row,'node')?.endsWith('PickaxeHead'));
 for(const row of purchases){
  const before=route.steps.slice(0,row.number-1);
  for(const req of find('ShopPurchase',id(row,'node')).Requirements||[]){
   if(req.Type===ns+'ShopPurchase')
    assert(before.some(step=>step.action==='Buy upgrade'&&step.node?.$node==='ShopPurchase/'+req.Data.ShopPurchase));
  }
 }
 const iron=purchases.find(row=>id(row,'node')==='IronPickaxeHead');
 assert(iron&&iron.phase==='Mastery Guild'&&iron.number<route.steps.find(row=>id(row,'guildTask')==='MiningTask76')?.number);
 console.log('PASS the Iron Pickaxe Head is purchased legally before bulk Guild mining');
}

if(route.priority.includes('cake-fortune')){
 const medallion=route.steps.filter(row=>id(row,'target')==='AphirosMedallion'&&row.action==='Repeat until obtained');
 const equipped=route.steps.find(row=>id(row,'node')==='AphirosMedallion'&&row.action==='Equip in toolbelt');
 assert.equal(medallion.length,1);
 assert(equipped&&medallion[0].number<equipped.number&&id(medallion[0],'node')==='PalaceVault');
 const cakes=route.steps.filter(row=>id(row,'target')==='CakeBase'&&id(row,'node')==='CookingStall'&&row.amount>=5000);
 if(route.priority.includes('active-kitchen-base')){
  const prepared=route.steps.filter(row=>id(row,'target')==='CakeBase'&&
    row.node?.$node==='CookingRecipe/'+ns+'CakeBase'&&row.amount>=5000&&row.seconds>0);
  assert(prepared.length>0,'Bulk cakes switched from Thieving to fully priced Cooking');
  assert(prepared.every(row=>route.steps.some(before=>before.number<row.number&&before.extra?.grainMill)),
    'The Cooking switch must retain priced ingredient preparation');
 }else assert(cakes.length>0,'Baseline uses the Cooking Stall for the bulk cakes');
 assert(cakes.every(row=>equipped.number<row.number),'Any remaining bulk stall runs must still use the medallion');
 const importedProgress=route.steps.find(row=>id(row,'guildTask')==='ThievingTask146');
 assert(importedProgress&&importedProgress.seconds===0&&importedProgress.action==='Verify guild progress');
 console.log('PASS the medallion is equipped before bulk cake drops and credited exactly once');
}

if(route.priority.includes('late-guild-pets')){
  const pets=route.steps.filter(row=>row.action==='Train until pet unlocks');
  assert.equal(new Set(pets.map(row=>id(row,'target'))).size,pets.length);
  for(const name of ['Kevin','Edna','Andy','Clive']){
    const row=pets.find(row=>id(row,'target')===name);
    assert(row&&row.extra.remainingChance>0&&row.extra.remainingChance<0.15);
    assert(Math.abs(row.seconds-row.extra.cleanup*row.extra.remainingChance)<1e-7);
  }
  console.log('PASS chance-based pet cleanup reuses mandatory XP without counting pets twice');
}

if(route.priority.includes('shared-chest-cleanup')){
 const cleanup=route.steps.filter(row=>row.extra?.conditionalLoot&&row.extra.chestCleanup);
 assert.equal(cleanup.length,5);
 for(const [dungeon,chest,first,item] of [
   ['WurmHunt','WurmChest','WurmCoat','WurmDagger'],
   ['ShiftsandRuins','ShiftsandChest','ShiftingSandsAmulet','SandsofTime'],
   ['BlightedScar','BlightedScarChest','AstralReverenceBook','StarblightedRing'],
   ['BlackDragonsLair','BlackDragonChest','BlackDragonBoots','BlackDragonCoat'],
   ['HarvestFarm','HarvestFarmChest','NecromancerAcolyteRing','AcolyteRuneBook'],
 ]){
   const later=cleanup.find(row=>id(row,'node')===dungeon);
   assert(later&&later.phase==='Item collection'&&id(later,'target')===chest&&id(later.extra,'chestCleanup')===item);
   const one=route.steps.find(row=>row.number<later.number&&id(row,'node')===chest&&id(row,'target')===first);
   assert(one&&/Open each chest/.test(one.note));
   const two=route.steps[later.number];
   assert(two&&id(two,'node')===chest&&id(two,'target')===item&&/Skip if this item dropped/.test(two.note));
   const table=find('Item',chest).Capabilities[ns+'Openable'].DropTable;
   const a=table.find(x=>x.Item===ns+first),b=table.find(x=>x.Item===ns+item);
   assert(a?.Weight>0&&b?.Weight>0&&a.MinQuantity===1&&b.MinQuantity===1);
   const p=a.Weight/(a.Weight+b.Weight);
   assert.equal(later.extra.conditionalLoot.remainingChance,p);
   assert.equal(later.seconds,later.extra.conditionalLoot.fullSeconds*p);
   if(dungeon==='WurmHunt'&&route.priority.includes('wurm-armour-waves')){
     assert.equal(id(later.extra.combat,'weapon'),'DarkAbyssMallet');
     assert(later.extra.combat.breakableArmourBenchmark&&/specials are not simulated/.test(later.note));
   }
 }
 console.log('PASS conditional chest cleanup follows confirmed single-table sources');
}

if(route.priority.includes('wurm-armour-sea')){
 const targets=['DragonSpear','WurmLure','SandstormRing'];
 for(const item of targets){
   const row=route.steps.find(row=>id(row,'node')==='BabyWurm'&&id(row,'target')===item&&id(row.extra||{},'area')==='SeaOfSand');
   assert(row&&row.extra.combat.breakableArmourBenchmark&&/specials are not simulated/.test(row.note));
   if(item!=='DragonSpear')assert.equal(id(row.extra.combat,'weapon'),'DarkAbyssMallet');
 }
 console.log('PASS Sea of Sand benchmark accounts for Wurm armour without claiming a full simulation');
}
const debris=options.filter(row=>id(row,'target')==='MQ3'&&['WoodDebris','StoneDebris'].includes(id(row,'node')));
assert.equal(debris.length,2,'Boarish Bonfire resolves both exact debut objectives');
for(const row of debris){
 const rock=id(row,'node')==='StoneDebris', type=rock?'MiningRecipe':'WoodcuttingRecipe';
 const recipe=find(type,id(row,'node')), gate=recipe.DisplayRequirements.find(g=>g.Type===ns+'QuestTaskGoalActive');
 assert.equal(row.context.quest.$node,'Quest/'+gate.Data.Quest);
 assert.equal(row.context.step,gate.Data.Step+1);
 assert.equal(row.context.task,gate.Data.Task+1);
 assert.equal(row.extra.goal.Data.Id,gate.Data.GoalId);
 assert.equal(row.extra.goal.Data.Recipe,ns+recipe.Id);
 assert.equal(row.amount,1);
 assert(row.seconds>0&&(!rock||row.seconds>recipe.BaseInterval/1000),'MineRockGoal requires a rock break, not one swing');
}
console.log('PASS quest display goals and whole rock break');
const astrology=entities.AstrologyConstellation;
const studyCounts=new Map(), minorCounts=new Map(), majorCounts=new Map();
for(const row of route.steps){
 const key=id(row,'node'), data=astrology.find(n=>n.Id===key);
 if(!data)continue;
 const old=studyCounts.get(key)||0;
 if(/^Train Astrology /.test(row.action)||row.action==='Study constellation'){
  const priorMinor=minorCounts.get(key)||0;
  const bonus=data.PerMinorNodeBonuses.Component.find(mod=>mod.Stat.Name==='PercentKnowledge').Value;
  const rate=data.BaseKnowledge*(1+bonus*priorMinor);
  const studyCount=row.action==='Study constellation'?row.extra.studyCount:row.amount;
  const gained=studyCount*rate;
  assert(gained>0&&row.seconds>0&&Number.isFinite(gained));
  if(row.action==='Study constellation')assert.equal(row.extra.knowledgeRate,rate);
  studyCounts.set(key,old+gained);
 }
 if(row.action==='Unlock minor node'){
  const index=minorCounts.get(key)||0;
  assert(data.MinorNodes.includes(ns+id(row,'target')));
  assert(index<data.MinorNodeUnlockKnowledge.length&&old+1e-8>=data.MinorNodeUnlockKnowledge[index],
   'A minor node must spend an unused choice on the same constellation');
  minorCounts.set(key,index+1);
 }
 if(row.action==='Unlock major node'){
  const count=(majorCounts.get(key)||0)+1;
  assert(data.MajorNodes.includes(ns+id(row,'target')));
  assert(row.seconds>0&&(minorCounts.get(key)||0)>=count*data.MinorNodesPerMajorNode,
   'An early major unlock must not spend the same choice twice');
  majorCounts.set(key,count);
 }
}
assert.equal([...minorCounts.values()].reduce((a,b)=>a+b,0),192);
assert.equal([...majorCounts.values()].reduce((a,b)=>a+b,0),48);
assert.equal(studyCounts.size,astrology.length);
const mqObservation=options.filter(s=>id(s,'target')==='MQ14'&&s.extra?.questObservation);
assert.equal(mqObservation.length,3,'Track the three separate required quest observations');
for(const row of mqObservation){
 const ev=find('AstrologyObservationEvent',row.extra.questObservation.$node.split('/')[1].replace(ns,''));
 const node=astrology.find(n=>n.Id===id(row,'node'));
 assert.equal(ns+ev.Id,row.extra.goal.Data.Event);
 assert(node.Events.includes(ns+ev.Id)&&ev.Chance===.005&&row.seconds>0);
}
console.log('PASS Astrology knowledge by constellation and exact MQ14 event rates');

const milestoneIds=new Set(Array.from({length:12},(_,i)=>'AstrologyTask'+(i+7)));
const milestones=route.steps.filter(row=>milestoneIds.has(id(row,'guildTask'))&&row.action==='Verify guild progress');
assert.equal(milestones.length,12,'The twelve cumulative milestones are counted when the required nodes are already active');
for(const row of milestones){
 assert.equal(row.seconds,0,'Completed node-count checkpoints must not request repeat work');
 const condition=find('MasteryGuildTask',id(row,'guildTask')).ConditionGoal.Data;
 const isMajor=condition.Statistic===ns+'AstrologyTotalMajorNodesUnlocked';
 const earlier=route.steps.filter(r=>r.number<row.number&&r.action==='Unlock '+(isMajor?'major':'minor')+' node');
 assert(earlier.length>=condition.Value,'The objective cannot be assumed complete before the actual unlocks');
}
console.log('PASS local Minor node bonus and no duplicate Astrology milestone work');
const terra=route.steps.find(row=>row.action==='Unlock major node'&&id(row,'target')==='TerraMajor1');
const bulkCoal=route.steps.filter(row=>id(row,'node')==='Coal'&&id(row,'target')==='Coal'&&row.amount>=5000&&/^SmithingTask/.test(id(row,'guildTask')||''));
assert(terra&&terra.seconds>0&&/^SmithingTask/.test(id(terra,'guildTask')||''));
assert(bulkCoal.length>1&&terra.number<bulkCoal[0].number,'Earn Terra Shatter before the bulk Smithing coal orders');
assert(bulkCoal.every(row=>row.seconds>0));
console.log('PASS legal Terra Shatter upgrade before bulk Smithing coal');
const miningBoots=route.steps.find(row=>row.action==='Equip in toolbelt'&&id(row,'node')==='MinersBoots');
const bootSource=route.steps.find(row=>row.action==='Repeat until obtained'&&id(row,'target')==='MinersBoots');
assert(miningBoots&&bootSource&&bootSource.seconds>0&&miningBoots.number>bootSource.number);
assert.equal(id(bootSource,'node'),'Miner');
assert.equal(find('Item','MinersBoots').Capabilities[ns+'Toolbelt'].FitsInSlot,ns+'MiningBoots');
assert(miningBoots.number<bulkCoal[0].number,'Equip the valid boots after sourcing them and before Smithing coal');
console.log('PASS Miner source and equipment payback precede the bulk material step');

const newHarpy=options.filter(row=>id(row,'node')==='Harpy'&&row.action==='Complete objective'&&row.seconds>0&&row.extra?.combatGear);
assert(newHarpy.length>=6,'Cover a useful verified block of Harpy objectives');
assert(newHarpy.every(row=>row.extra.goal.Type===ns+'CombatKillEnemy'&&/64 continuous/.test(row.note)));
console.log('PASS Harpy Haste combat checkpoints with skill, area and supply gates');

const newSlimes=options.filter(row=>row.extra?.area?.$node==='CombatArea/'+ns+'SlimeForest'&&row.action==='Complete objective'&&row.seconds>0&&row.extra?.combatGear);
assert.equal(newSlimes.filter(row=>/^AttackTask/.test(id(row,'guildTask'))).length,6,'Six Attack objectives must use legal Slime Forest estimates');
assert(newSlimes.every(row=>/^(Attack|Ranged)Task/.test(id(row,'guildTask'))&&row.extra.goal.Type===ns+'CombatKillEnemy'&&/64 continuous/.test(row.note)));
console.log('PASS Slime Forest regeneration, Ensnared and all six gated Attack objectives');

const timedGuilds=new Set(options.filter(row=>row.seconds>0&&row.action==='Complete objective').map(row=>id(row,'guildTask')));
for(const key of ['MagicTask93','MagicTask94','MagicTask95','DefenceTask90','DefenceTask91',
 'RangedTask11','RangedTask12','RangedTask47','RangedTask48','RangedTask49','RangedTask50']){
 assert(timedGuilds.has(key),key+' must have a verified combat estimate');
}
assert(route.steps.some(row=>id(row,'target')==='DecayRune'&&id(row,'node')==='DecayRune'&&
 id(row,'guildTask')==='MagicTask95'&&row.seconds>0&&row.amount>0),'Replace the late Harpy runes from an unlocked recipe');
console.log('PASS Ranged Slime targets and maintained Harpy estimates with legal Decay Rune inputs');

const timedFireEvents=route.steps.filter(row=>row.extra?.firemakingEvent);
assert(timedFireEvents.length>0,'Expected verified Firemaking event rows');
for(const row of timedFireEvents){
 const extra=row.extra.firemakingEvent, recipe=find('FiremakingRecipe',id(row,'node'));
 const event=find('FiremakingEvent',id(extra,'event'));
 assert(recipe&&event&&(!event.Category||event.Category===recipe.Category));
 assert.equal(event.Reward.Item,ns+id(row,'target'));
 assert.equal(extra.chance,event.Chance);
 assert.equal(extra.reward,Math.max(1,Math.trunc(event.Reward.Quantity*(extra.intervalMs/1000))));
 assert.equal(extra.successfulEvents,Math.ceil(row.amount/extra.reward));
 assert.equal(extra.meanActions,extra.successfulEvents/extra.chance);
 assert.equal(row.seconds,extra.meanActions*extra.intervalMs/1000);
 assert(event.Requirements.every(req=>route.steps.some(before=>before.number<row.number&&
   before.action==='Unlock major node'&&ns+id(before,'target')===req.Data.MajorNode)));
}
console.log('PASS native Firemaking event rates, scaled reward and legal Astrology gates');

const grainMillSteps=route.steps.filter(row=>row.extra?.grainMill);
assert(grainMillSteps.length>1,'Include the legal Mill setup before bulk Cooking');
for(const row of grainMillSteps){
 const info=row.extra.grainMill, recipe=find('GrainMillRecipe',id(row,'node'));
 assert(recipe&&recipe.Product.Item===ns+id(row,'target'));
 assert.equal(info.interval,300,'Native unbuffed Grain Mill is five minutes per cycle');
 assert.equal(info.quantity,recipe.Product.Quantity,'Unbuffed output must match native recipe quantity');
 assert.equal(info.cycles,Math.ceil(row.amount/info.quantity));
 assert.equal(row.seconds,info.interval*info.cycles);
 assert(route.steps.some(earlier=>earlier.number<row.number&&earlier.action==='Buy upgrade'&&id(earlier,'node')==='GrainMill'),
 'The machine must be unlocked before using it');
}
assert(route.steps.some(row=>/^CookingTask/.test(id(row,'guildTask')||'')&&
 row.node?.$node==='CookingRecipe/'+ns+'CakeBase'&&id(row,'target')==='CakeBase'&&row.amount>=2000&&row.seconds>0));
console.log('PASS verified five-minute Mill cycles, crop input coverage, and direct Cake Base runs');

const coalPotionRows=route.steps.filter(row=>row.extra?.miningConsumable);
assert(coalPotionRows.length>1,'Expected measurable bulk Coal batches with already owned potions');
for(const row of coalPotionRows){
 const extra=row.extra.miningConsumable, potion=find('Item',id(extra,'potion'));
 const cap=potion?.Capabilities?.[ns+'Toolbelt'];
 assert(row.node.$node==='MiningRecipe/'+ns+'Coal'&&id(row,'target')==='Coal');
 assert(/^SmithingTask/.test(id(row,'guildTask'))&&extra.rocks>0&&extra.rocks<=row.extra.actions);
 assert(cap?.FitsInSlot===ns+'MiningPotion'&&cap.CanEquipQuantity);
 assert.equal(cap.ConsumesOn.filter(rule=>rule.Type===ns+'MiningMineRock'&&
   (!rule.Data.Category||rule.Data.Category===ns+'Ore')&&rule.Data.WasBroken==null).length,1);
 assert(extra.reserve>=extra.rocks*extra.swings&&extra.saved>0&&row.seconds>0);
 assert(route.steps.some(before=>before.number<row.number&&
   (id(before,'target')===potion.Id||id(before,'node')===potion.Id)&&before.seconds>0));
}
console.log('PASS existing Mining potions reserved only for supported Coal swings');

const momo=route.steps.find(row=>id(row,'target')==='Momo'&&row.extra?.safePath&&row.seconds>0);
assert(momo&&momo.extra.petAction&&momo.extra.petCourse&&momo.extra.remainingChance>0&&momo.extra.remainingChance<=1);
const tracePath=find('AgilityCoursePath',id(momo.extra,'petAction'));
const traceCourse=find('AgilityCourse',id(momo.extra,'petCourse'));
assert(tracePath&&traceCourse&&traceCourse.Paths.includes(ns+tracePath.Id)&&!traceCourse.EntryCost);
assert(tracePath.Obstacles.every(key=>{const o=find('AgilityObstacle',key.replace(ns,''));return o&&o.Technique&&!o.IsTrap&&o.BaseInterval>0}));
assert(Math.abs(momo.seconds-momo.extra.cleanup*momo.extra.remainingChance)<1e-6);
assert(coalPotionRows.every(row=>row.extra.miningConsumable.confidence===.999));
console.log('PASS Momo proofed safe course, no new scarce inputs, and explicit probabilistic potion reserves');


const ranchRows=route.steps.filter(row=>row.extra?.ranchProduction);
assert(ranchRows.length>=10,'Expect funded Elk and Caribou production rows');
for(const row of ranchRows){
  const info=row.extra.ranchProduction, species=id(row,'node');
  const data=find('RanchingAnimal',species);
  assert(['Elk','Caribou'].includes(species)&&data&&data.Eats.length===0);
  assert(Number.isFinite(row.seconds)&&row.seconds>0&&row.seconds%3600===0);
  assert(route.steps.some(s=>s.number<row.number&&s.action==='Fund ranch production'&&id(s,'node')===species&&s.extra?.repairs>0));
  assert(data.Products.some(item=>item.Item===ns+id(row,'target')));
}
const landRows=route.steps.filter(row=>row.action==='Buy ranching land');
assert.equal(new Set(landRows.map(row=>id(row,'node'))).size,landRows.length);
for(const species of ['Pig','Elk','Caribou']){
  assert(landRows.some(row=>id(row.extra,'forAnimal')===species),'Expected a paid unique ranch plot for '+species);
}
const pigAge=route.steps.filter(r=>r.action==='Raise animals'&&id(r,'node')==='Pig'&&r.extra?.animalHours);
assert(pigAge.length>0&&pigAge.every(r=>r.extra.herdSize===18&&r.seconds%60===0));
assert(pigAge.reduce((sum,row)=>sum+row.extra.animalHours,0)>=16500);
assert(pigAge.reduce((sum,row)=>sum+row.seconds,0)/86400<39);
console.log('PASS funded Ranching rates, valid land, and explicit pig-hour coverage');

const terminalHunts=route.steps.filter(row=>row.extra?.tameHunt?.animal&&row.extra.tameHunt.trapless&&row.extra.tameHunt.journal);
assert(terminalHunts.length>=8,'Expect at least eight source-verified trapless collectible estimates');
for(const row of terminalHunts){
  const info=row.extra.tameHunt, animal=find('HuntingAnimal',id(info,'animal'));
  const wild=find('HuntingAnimalSpecies',id(row,'node'));
  const rare=animal.RareSpecies.find(x=>x.Species===ns+wild.Id);
  const output=wild.ExtraProducts.find(x=>x.Item===ns+id(row,'target'));
  assert(animal.EnableTrapless&&animal.TraplessRequirements.length);
  assert.equal(animal.Location,ns+id(info,'location'));
  assert.equal(rare.Species,ns+id(row,'node'));
  assert(Math.abs(info.chance-animal.BaseRareSpeciesChance*rare.Weight/animal.RareSpecies.reduce((a,x)=>a+x.Weight,0)*output.Chance)<1e-12);
  assert.equal(info.journal.minAnimalXP,animal.BaseJournalTrappingExperience);
  assert(info.journal.baseSeconds>row.seconds&&row.seconds>0&&info.journal.catches>0);
  assert.equal(row.amount,1);
}
console.log('PASS trapless collectible timings use native rare weights, output odds and journal XP');

const fundedHunts=route.steps.filter(row=>row.extra?.tameHunt?.budget);
assert(fundedHunts.length>=20,'Expected funded collectible estimates');
for(const row of fundedHunts){
  const info=row.extra.tameHunt, animal=find('HuntingAnimal',id(info,'animal'));
  const budget=info.budget, trap=find('Item',id(budget,'trap'));
  assert(animal&&trap.Capabilities[ns+'HuntingTrap'].TrapType===animal.TrapType);
  assert(!info.trapless&&row.seconds>0&&budget.reserve>0&&budget.journalCatch99_5>0);
  assert(route.steps.some(s=>s.number<row.number&&s.action==='Stock compatible traps'&&
    id(s,'node')===animal.Id&&id(s,'target')===trap.Id&&s.amount===budget.reserve));
}
const spirit=fundedHunts.find(row=>row.extra.tameHunt.pool?.length===4);
assert(spirit&&id(spirit.extra.tameHunt,'animal')==='Spirit');
assert(new Set(spirit.extra.tameHunt.pool.map(x=>x.$node)).size===4);
console.log('PASS funded trap supplies, compatible types and four shared Spirit drops');

const toragTrail=route.steps.filter(row=>row.action==='Complete Torag Grounds Trail');
const toragMap=route.steps.find(row=>row.action==='Find Torag Grounds map');
assert(toragMap&&toragTrail.length===5&&toragMap.number<toragTrail[0].number);
assert.equal(toragTrail[0].amount+toragTrail[1].amount,50);
assert.equal(toragTrail.reduce((a,r)=>a+r.amount,0),920);
const toragPairs=route.steps.filter(row=>row.action==='Collect both Torag drops');
assert.equal(toragPairs.length,4);
for(const row of toragPairs){
  const hunt=row.extra.tameHunt;
  assert(row.number>toragTrail[1].number&&hunt.sharedProduct.$node);
  const animal=find('HuntingAnimal',id(hunt,'animal'));
  assert(animal.Products.some(p=>p.Item===ns+id(hunt,'sharedProduct')));
}
const markCheck=route.steps.find(row=>row.extra?.toragMarkReserve);
assert(markCheck?.amount===6936&&id(markCheck.extra.toragMarkReserve,'topUpPath')==='Balance4AdvancedPath');
console.log('PASS Torag unlocked before hunts, all paired drops funded, bank reserve explicit');
