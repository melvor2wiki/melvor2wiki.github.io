/* Practical training pages. Formulas and assumptions stay beside the relevant rates. */
function readerNotes(id) {
  const notes={
    Woodcutting:['Cut the fastest tree you can access, then move on when the next one beats it.','Keep a supply of logs for [Skill:Firemaking] and [Skill:Fletching]. Extra logs are useful, but they do not award extra Woodcutting XP.','Double damage, weak spots and instant cuts shorten a cut. Compare those bonuses as well as XP and swing speed.'],
    Mining:['Compare rocks with your setup. Each miss adds the current break chance to prospecting until the rock is guaranteed to break.','Save ore for [Skill:Smithing] before selling the rest. A faster rock for XP can produce a different material.','A 25% break chance boost raises a rock with 20% base chance to 25%. It also adds 25 percentage points of prospecting per miss. Shatter doubles XP and triples the primary output for that break.'],
    Fishing:['Use the quickest XP spot until you need a particular fish for another skill.','Bank the fish you will cook in [Skill:Cooking]. If you are gathering food rather than rushing levels, choose the catch you need.','Shorter fishing intervals speed up training; extra catches mainly improve your food supply.'],
    Cooking:['Cooking can be quick when your bank is stocked. Compare the time to catch or gather the ingredients before switching to a new recipe.','If your bank is empty, check the gathering route below before choosing what to cook. Keep useful food for combat.','Success chance matters most while your proficiency is low. The table includes failed cooks.'],
    Herblore:['Brew in batches and keep the potions you will actually use.','Gather the herbs and secondary ingredients before starting. A short brew is only fast overall if its ingredients are easy to replace.','Check which brewing phase a tool improves: preparing, heating, stirring or bottling.'],
    Firemaking:['Burn the best XP fuel you can replace without spending longer gathering it.','Keep logs needed for [Skill:Fletching] before burning your whole bank. Use the gathering route when you need to cut the fuel yourself.','A shorter burn and more XP both help. Extra products improve the return, not the XP from that burn.'],
    Smithing:['Smelt or smith the fastest recipe your ore supply can support.','Keep bars for your next equipment upgrade. Use the supply route below if you are starting with an empty bank.','Step skipping helps long recipes; XP and interval bonuses help every recipe they apply to.'],
    Crafting:['Choose the quickest recipe with ingredients you can afford to replace.','Keep useful jewellery and tools. When supplies run out, compare the time spent gathering them as well as the crafting time.','An expensive recipe is not automatically faster once gathering is included.'],
    Fletching:['Use the fastest recipe you can keep supplied with logs and other materials.','Save ammunition you plan to use in [Skill:Ranged]. Do not turn all your logs into training items if you still need them elsewhere.','Check the recipe step count before choosing a step-skipping bonus.'],
    Runecrafting:['Train on the fastest affordable recipe, while banking runes you will need for [Skill:Magic].','If your essence supply is limited, look at XP per ingredient as well as XP/s.','Resource preservation stretches your bank; action time and XP bonuses make the training itself faster.'],
    Beastcrafting:['Use a repeatable recipe you can keep supplied, and save useful equipment.','Check the full ingredient list before changing recipes. Gathering a rare component can erase the gain from a faster craft.','Compare XP, action time and step skipping before spending materials on an upgrade.'],
    Astrology:['Study the best XP constellation you have unlocked. Change earlier if another constellation has a bonus you need now.','Unlock useful nodes for the skill you plan to train next. Their long-term benefit can be worth more than a small Astrology XP lead.','Study speed and XP help training directly. Event and knowledge bonuses serve different goals.'],
    Thieving:['Higher-level targets can be slower once you count failed attempts, stuns and food. Compare the whole cycle before switching.','Bring enough food for the session. If damage forces you to stop, use an easier target even when its listed XP/s is lower.','Stealth improves success until it reaches 100%. After that, more stealth does not speed up that target.'],
    Hunting:['Choose an animal for the materials you need, then shorten the slower part of its hunt.','Use its matching tool and trap. Add the preferred bait when you can replace it cheaply.','A faster trap does little if most of the hunt is spent tracking. Improve the phase that takes longest.'],
    Farming:['Grow crops in parallel and compare the time needed to replace your seeds.','Reserve seeds for the next planting. Grow herbs for [Skill:Herblore] and food or feed alongside your XP crops.','Farming XP boosts apply at harvest. Shorter growth and regrowth timers let you harvest more often.'],
    Ranching:['Start with animals you can keep fed, then fill more space as your supply grows.','Keep enough produce for feed and treats before selling the surplus. A larger herd is useful only if you can maintain it.','Compare maturity, production time and upkeep together; the purchase price alone does not tell you the best animal.'],
    Agility:['Practise the techniques your next useful course needs, then move to that course when you meet its requirements.','Keep food available for failed obstacles. Use a simpler course when failures make a harder one slow or costly.','Shorter obstacles help, but technique level and difficulty decide how reliably you finish them.'],
    Attack:['Use a stance that awards Attack XP and a weapon that hits your target reliably.','Start with [Enemy:Golbin], then move to sustainable Slayer targets or enemies with useful drops.','Compare damage dealt per second, not maximum hit alone. A stronger weapon can lose time through misses.'],
    Strength:['Keep a Strength XP stance selected while you improve your weapon and food supply.','Train alongside [Skill:Attack] so accuracy does not fall behind your damage. Use Slayer assignments when you can sustain them.','The fastest target depends on your accuracy, damage and time spent recovering.'],
    Defence:['Choose a Defence XP stance, then fight something you can handle without constant food stops.','Upgrade your weapon as well as your armour. Killing more slowly for a small defensive gain can reduce training speed.','Compare the whole fight: accuracy, damage, incoming hits and recovery.'],
    Hitpoints:['Train Hitpoints alongside combat rather than looking for a separate gathering action.','Use a sustainable combat setup and keep your food stocked. Slayer assignments let you work on another goal at the same time.','Your XP rate follows damage dealt and the stance XP rules.'],
    Ranged:['Use a Ranged XP stance and keep enough ammunition for the session.','Choose targets you can hit reliably. Bank useful drops and replace ammunition before starting a long session.','A high maximum hit does not make up for poor accuracy or long attack intervals.'],
    Magic:['Use a spell you can keep supplied with runes, against a target it hits reliably.','Keep runes from [Skill:Runecrafting]. Compare the cost of each kill before moving to a more expensive spell.','Spell choice, accuracy and attack time all affect training; spell level alone does not choose the winner.'],
    Prayer:['Build a supply of prayer points, then use prayers that help the combat you are already doing.','Read the consumption rule before a long session. A prayer you cannot sustain will not provide a steady training rate.','Compare the benefit to your fight with the time needed to replace the points.'],
    Slayer:['Work through assignments you can complete safely and keep the useful drops.','Move to a new master when you can handle its eligible areas and keep up with the food cost.','A harder assignment is only faster if your combat setup can finish the kills efficiently.']
  };
  return notes[id]||['Train on an action you can keep supplied.','',''];
}
function readerText(text) {
  return escape(text).replace(/\[(\w+):([^\]]+)\]/g,(_,type,id)=>{const n=publicNode(type,id);return n?link(n,true):escape(human(id));});
}
function readerCandidates(id) {
  if(id==='Thieving')return (byType.get('ThievingRecipe')||[]).filter(n=>n.data.Category!=='MelvorBase:Quests'&&n.data.BaseExperience>0&&n.data.BaseInterval>0&&!guideV2ReqList(n).some(r=>/Quest(?:Step|Task|Active)/.test(bare(r.Type)))).map(n=>({type:n.type,id:n.id,name:n.name,level:guideV2Level(n,id),xp:n.data.BaseExperience,seconds:n.data.BaseInterval/1000}));
  return payload.guides.skills[id]?.rankings||[];
}
function readerRate(r,lv,id) {
  if(id==='Thieving')return r.xp/thievingTiming(guideV2Node(r),lv).seconds;
  if(id==='Mining')return miningCycle(guideV2Node(r))?.rate||0;
  return guideV2Rate(r,lv,id);
}
function readerExtraRequirements(n,id) {
  const list=guideV2ReqList(n).filter(r=>!(bare(r.Type)==='Level'&&bare(r.Data?.Component?.Entity)===id));
  const related=[];
  for(const field of ['Location','Category'])for(const type of ['FishingLocation','HuntingLocation','ThievingLocation','AgilityLocation']){
    const area=publicNode(type,n.data[field]);if(area&&guideV2ReqList(area).length)related.push(link(area,true)+': '+guideV2Html(requirements(area)));
  }
  return (list.length?guideV2Html(requirements({...n,data:{Requirements:list}})):'')+(related.length?'<br>'+related.join('<br>'):'');
}
function readerTrainingRanges(ranges, from, to) {
  return ranges.filter(r=>r.to>=from&&r.from<=to)
    .map(r=>({...r,from:Math.max(r.from,from),to:Math.min(r.to,to)}));
}
/* Ranching is passive: compare configured base XP per adult hour first, then
   the same rate times the highest level-eligible enclosure capacity. Neither
   number is measured XP nor a net funded training ETA. */
function readerRanchingBaseRate(n) {
  const {BaseExperience:xp,ProductInterval:ms}=n.data;
  return xp>0&&ms>0?xp*3600000/ms:0;
}
function readerRanchingNonLevelGates(n) {
  return guideV2ReqList(n).filter(r=>!(bare(r.Type)==='Level'&&bare(r.Data?.Component?.Entity)==='Ranching'));
}
function readerRanchingEnclosureChain(n,pens) {
  const chain=[],seen=new Set();
  while(n&&!seen.has(n.id)){
    seen.add(n.id);chain.unshift(n);
    n=pens.find(p=>p.data.UpgradesTo&&bare(p.data.UpgradesTo)===bare(n.id));
  }
  return chain;
}
function readerRanchingGates(animal,chain) {
  return [...new Map([animal,...chain].flatMap(readerRanchingNonLevelGates).map(r=>[JSON.stringify(r),r])).values()];
}
function readerRanchingRows(nodes,from,to,withFood=true) {
  const pens=(byType.get('RanchingEnclosure')||[]).filter(p=>p.data.AnimalLimit>0);
  const points=[...new Set([from,to+1,...[...nodes,...pens].map(n=>guideV2Level(n,'Ranching')).filter(lv=>lv>from&&lv<=to)])].sort((a,b)=>a-b);
  const ranked=(rows,rate)=>rows.slice().sort((a,b)=>rate(b)-rate(a)||collator.compare(a.animal.name,b.animal.name));
  const rows=[];
  for(let i=0;i<points.length-1;i++){
    const level=points[i];
    const eligible=nodes.filter(n=>guideV2Level(n,'Ranching')<=level&&readerRanchingBaseRate(n)>0&&(withFood||!n.data.Eats?.length));
    const options=eligible.flatMap(animal=>{
      const base=readerRanchingBaseRate(animal);
      const available=pens.filter(p=>(p.data.Animals||[]).some(id=>bare(id)===bare(animal.id))).map(pen=>({
        pen,chain:readerRanchingEnclosureChain(pen,pens)
      })).filter(({chain})=>chain.every(p=>guideV2Level(p,'Ranching')<=level));
      return available.map(({pen,chain})=>({animal,base,pen,count:pen.data.AnimalLimit,gates:readerRanchingGates(animal,chain),feed:animal.data.Eats||[]}));
    });
    // A single animal may use several tiers. Use the least restrictive legal
    // housing for per-animal rankings; keep all tiers for enclosure comparison.
    const byAnimal=new Map();
    for(const option of options){
      const old=byAnimal.get(option.animal.id);
      if(!old||option.gates.length<old.gates.length||option.gates.length===old.gates.length&&option.count<old.count)byAnimal.set(option.animal.id,option);
    }
    const adults=ranked([...byAnimal.values()],o=>o.base);
    const free=adults.filter(o=>!o.feed.length);
    // Highest-capacity housing is conditional on constructing all prior tiers.
    // Preserve alternatives when a higher tier adds an external gate.
    const byRequirements=new Map();
    for(const option of options){
      const key=option.animal.id+'|'+JSON.stringify(option.gates);
      if(!byRequirements.has(key)||byRequirements.get(key).count<option.count)byRequirements.set(key,option);
    }
    const full=ranked([...byRequirements.values()],o=>o.base*o.count);
    const previous=rows.at(-1);
    const signature=JSON.stringify([adults,free,full].map(group=>group.map(o=>[o.animal.id,o.pen.id,o.count,o.gates])));
    if(previous?.signature===signature)previous.to=points[i+1]-1;
    else rows.push({from:level,to:points[i+1]-1,adults,free,full,signature});
  }
  return rows;
}
function readerRanchingChoice(o,full=false) {
  const rate=o.base*(full?o.count:1);
  const gate=o.gates.length?guideV2Html(requirements({...o.animal,data:{Requirements:o.gates}})):'';
  const enclosure=full?' ('+number(o.count)+' × '+guideV2Num(o.base)+', '+link(o.pen,true)+')':'';
  return '<div class="guide-option">'+link(o.animal,true)+' <strong>'+guideV2Num(rate,' XP/h')+'</strong>'+enclosure+
    (o.feed.length?'<br>Food: '+guideV2Quantity(o.feed):'')+(gate?'<br>'+gate:'')+'</div>';
}
function readerRanchingList(options,full=false) {
  if(!options.length)return 'No eligible option';
  // Always show the top candidate and at least one non-gated fallback where
  // available. Remaining candidates are kept in the same table cell.
  const firstUnconditional=options.findIndex(o=>!o.gates.length);
  const visible=new Set([0,1,...(firstUnconditional>=0?[firstUnconditional]:[])]);
  const render=o=>readerRanchingChoice(o,full);
  const rest=options.filter((_,i)=>!visible.has(i));
  return options.filter((_,i)=>visible.has(i)).map(render).join('')+(rest.length?'<details><summary>Compare '+rest.length+' more</summary>'+rest.map(render).join('')+'</details>':'');
}
function readerRanchingTraining(nodes,from,to,withFood=true) {
  const rows=readerRanchingRows(nodes,from,to,withFood);
  const controls='<div class="ranching-food-toggle" role="group" aria-label="Food availability">'+
    '<button type="button" data-ranching-food="with" aria-pressed="'+withFood+'">With Food</button>'+
    '<button type="button" data-ranching-food="without" aria-pressed="'+!withFood+'">Without Food</button></div>';
  const explanation='<p>Compare base XP/hour per adult animal and per full enclosure. '+(withFood?
    'With Food includes animals requiring feed as well as feed-free animals.':'Without Food shows only animals that do not require feed.')+
    ' Meet the listed requirements, purchase or upgrade the relevant enclosure and keep it stocked and repaired.</p>';
  const method='<p>Base XP/hour = configured XP × 3,600 ÷ the production interval in seconds. All current animals have a one-hour production interval. Food quantities are per feeding, not per hour. Children have a −50% XP modifier; actual production XP also depends on satisfaction, care, age and bonuses. Full enclosure figures assume every slot is filled with the same adult species. They exclude feed acquisition, purchase and replacement costs, construction and repairs; select Without Food if you cannot sustain feed. Ranching runs passively alongside other skills, so gathering time does not always add to elapsed Ranching time.</p>';
  return controls+explanation+table(['Levels','Highest base XP/hour per animal','Theoretical base XP/hour per full enclosure'],rows.map(r=>[
    sortValue(guideV2RangeLabel(r),r.from,true),readerRanchingList(r.adults),
    readerRanchingList(r.full,true)
  ]),true,{preserveColumns:true})+method;
}
function readerUnlockTraining(id,from=1,to=99,withFood=true) {
  if(id==='Farming')return farmingTrainingSection();
  if(from>to)return '<p>Choose a target level at or above your current level.</p>';
  if(id==='Agility')return readerAgilityTraining(from,to,null);
  if(['Attack','Strength','Defence','Hitpoints','Ranged'].includes(id))return readerCombatTraining(id,from,to);
  const nodes=guideV2UnlockNodes(id),ranges=readerTrainingRanges(guideV2UnlockRanges(id,nodes),from,to);
  let html='<p>'+readerText(readerNotes(id)[0])+'</p>';
  if(id==='Hunting')return html+table(['Level','Hunt','Tool','Trap','Bait'],ranges.map(r=>[guideV2RangeLabel(r),r.nodes.map(n=>link(n,true)).join('<br>')||'Keep your current hunt',r.nodes.map(n=>guideV2Ref('HuntingTool',n.data.Tool)).join('<br>'),r.nodes.map(n=>guideV2Ref('HuntingTrapType',n.data.TrapType)).join('<br>'),r.nodes.map(n=>guideV2Ref('Item',n.data.PreferredBait)).join('<br>')]),true)+'<p>'+readerText(readerNotes(id)[1])+'</p><p>A failed trap can add more tracking steps. Animal discovery, journal levels and trap failure bonuses change the cycle, so these are supply choices by unlock level rather than a claimed fastest XP route.</p>'+huntingJournalSection();
  if(id==='Ranching')return html+readerRanchingTraining(nodes,from,to,withFood);
  return html+table(['Level','Next options','Other requirements'],ranges.map(r=>[guideV2RangeLabel(r),r.nodes.map(n=>link(n,true)).join('<br>')||'Keep your current action',r.nodes.map(n=>readerExtraRequirements(n,id)||'—').join('<br>')]),true)+'<p>'+readerText(readerNotes(id)[1])+'</p>';
}
function readerCombatTraining(id,from,to) {
  const g=payload.guides.skills[id],stances=(g.stances||[]).map(s=>'<strong>'+escape(s.name)+'</strong>: '+s.experienceGain.filter(x=>bare(x.Component.Entity)===id).map(x=>guideV2Num(x.ExperiencePerDamage,' XP per damage')).join(', ')).join('<br>');
  const gearSkill=['Strength','Hitpoints'].includes(id)?'Attack':id,skill=publicNode('Skill',gearSkill),equipment=wikiEquipmentUnlocks(skill).filter(n=>guideV2Level(n,gearSkill)<=99).sort((a,b)=>guideV2Level(a,gearSkill)-guideV2Level(b,gearSkill));
  const rows=readerTrainingRanges(guideV2UnlockRanges(gearSkill,equipment),from,to)
    .map(r=>[guideV2RangeLabel(r),r.nodes.map(n=>link(n,true)).join('<br>')||'Keep your current equipment']);
  return '<p>'+readerText(readerNotes(id)[0])+'</p><p>'+readerText(readerNotes(id)[1])+'</p><h3>Choose your XP stance</h3><p>'+stances+'</p><h3>'+(id==='Hitpoints'?'Melee equipment checkpoints':'Equipment checkpoints')+'</h3>'+table([gearSkill+' level','Equipment options'],rows,true)+'<p>These are equipment unlocks, not fixed target changes. Combat XP/s depends on your weapon, accuracy, enemy and food stops. Check survival with <a href="#/idle">Can I Idle?</a> before picking a target for an unattended session.</p>';
}
function readerCategory(name) {
  if(/XP|Experience/i.test(name))return 'XP';
  if(/Interval|ActionSpeed/.test(name))return 'Action Time';
  if(/Success|Stealth|Proficiency|Accuracy|Perception/.test(name))return 'Success and Accuracy';
  if(/Damage|InstantCut|SkipStep|Prospect|MaxHealth|WeakSpot|Shatter|Stages|TrackingSteps/.test(name))return 'Action Progress';
  if(/Preserv|Quantity|Doubl|Cost|Consumption/.test(name))return 'Resources';
  return 'Other Bonuses';
}
function readerModifiers(node,skill) {
  const mods=wikiModifierRows(node.data,skill.id).slice();
  function collect(v){if(!v||typeof v!=='object')return;if(v.StatGroup&&typeof v.Value==='number'&&/Global.*(?:Xp|XP|ActionInterval)/.test(v.StatGroup))mods.push(v);Object.values(v).forEach(x=>{if(Array.isArray(x))x.forEach(collect);else if(x&&typeof x==='object')collect(x);});}
  collect(node.data);return [...new Map(mods.map(m=>[JSON.stringify(m),m])).values()];
}
function readerBoosterPool(skill) {
  readerBoosterPool.cache ||=new Map();if(readerBoosterPool.cache.has(skill.id))return readerBoosterPool.cache.get(skill.id);
  const types=['Item','ShopPurchase','Pet','MasteryGuildBonus','AstrologyNode','EquipmentSetBonus','FiremakingBonfire','RanchingAnimalVariant','AgilityCourse','AgilityTechnique','OvergrowthEffect','AstrologyBonusesEvent'];
  const rows=types.flatMap(type=>byType.get(type)||[]).map(node=>({node,mods:readerModifiers(node,skill)})).filter(x=>x.mods.length);readerBoosterPool.cache.set(skill.id,rows);return rows;
}
function readerBoosterName(n) {
  if(n.type==='AstrologyNode'){
    const c=(byType.get('AstrologyConstellation')||[]).find(c=>bare(n.id).startsWith(bare(c.id)));
    return (c?link(c,true)+' — ':'')+escape(n.name);
  }
  return link(n,true);
}
function readerBoosterType(n) {
  if(n.type==='Item')return /Potion/.test(JSON.stringify(n.data.Capabilities||{}))?'Potions':'Equipment';
  return ({ShopPurchase:'Shop Upgrades',Pet:'Pets',MasteryGuildBonus:'Mastery Guild',AstrologyNode:'Astrology',EquipmentSetBonus:'Equipment Sets',FiremakingBonfire:'Bonfires',RanchingAnimalVariant:'Ranching',AgilityCourse:'Agility',AgilityTechnique:'Agility'})[n.type]||'Other Skills';
}
function readerBoosters(skill) {
  const pool=readerBoosterPool(skill),cats=['XP','Action Time','Success and Accuracy','Action Progress','Resources','Other Bonuses'];
  const groups=[...new Set(pool.map(({node})=>readerBoosterType(node)))].sort(collator.compare);
  return groups.map(group=>{
    const sources=pool.filter(({node})=>readerBoosterType(node)===group);
    const tables=cats.map(cat=>{
      const rows=sources.flatMap(({node,mods})=>{
        const selected=mods.filter(m=>readerCategory(m.Stat?.Name||m.StatGroup)===cat);
        if(!selected.length)return [];
        const effect=selected.map(m=>m.Stat?wikiBonusText(m,node):wikiAllBonusText({Global:[m]},node)).join('<br>');
        return [{node,effect}];
      }).sort((a,b)=>wikiLevel(a.node)-wikiLevel(b.node)||collator.compare(a.node.name,b.node.name));
      return rows.length?'<h4>'+escape(cat)+'</h4>'+table(['Source','Effect','Requirements'],rows.map(({node,effect})=>[readerBoosterName(node),effect,readerBoosterRequirements(node)]),true):'';
    }).join('');
    return '<h3 id="boost-'+group.toLowerCase().replaceAll(' ','-')+'">'+wikiBonfireHeading(group)+'</h3>'+tables;
  }).join('');
}
function readerBoosterRequirements(n) {
  let req=guideV2Html(requirements(n));
  if(n.type==='AstrologyNode'){
    const c=(byType.get('AstrologyConstellation')||[]).find(c=>bare(n.id).startsWith(bare(c.id)));
    if(c)req=guideV2Html(requirements(c))+(req!=='—'?'<br>'+req:'');
  }
  if(n.type==='Pet')return wikiPetChance(n);
  if(n.type==='Item'&&req==='—'){
    const source=(incoming.get(n.key)||[]).find(r=>r.role==='source'&&['ArtisanRecipe','HerbloreRecipe','ShopPurchase'].includes(r.from.type));
    if(source)req=guideV2Html(requirements(source.from));
  }
  return req;
}
function readerBoostedRate(r,level,id,modifiers,details=false) {
  const n=guideV2Node(r),d=n.data,values={};
  const relevant=/XP|Interval|MaxHealth|DoubleDamage|InstantCut|WeakSpot|SkipStep|Break|Shatter|Stealth|Perception|Stage|StunAvoidance|Proficiency|Success/i;
  for(const m of modifiers){
    let name=m.Stat?.Name||m.StatGroup;
    if(!relevant.test(name)&&!(details&&id==='Thieving'&&/^(?:DamageAvoidanceChance|PercentCommonLootChance|PercentRareLootChance)$/.test(name)))continue;
    if(m.Condition||m.Scaling||m.FromContext)return null;
    const context=m.LocalContext||{};
    let match=true;for(const [k,v]of Object.entries(context))if(k!=='Component'&&v){if(k==='Recipe'||k==='Constellation')match&&=v===r.id;else if(k==='Category'||k==='RecipeType'||(details&&(k==='Subcategory'||k==='Location')))match&&=v===d[k];else return null;}
    if(!match)continue;
    name=({GlobalPercentXpGained:'PercentXPGained',GlobalPercentActionInterval:'PercentInterval',GlobalFlatActionInterval:'FlatInterval'})[name]||name;
    values[name]=(values[name]||0)+m.Value;
  }
  const v=k=>values[k]||0,clamp=p=>Math.max(0,Math.min(1,p)),xp=(r.xp+v('FlatXPGained'))*(1+v('PercentXPGained'));
  const known=new Set(['FlatXPGained','PercentXPGained','FlatInterval','PercentInterval']);
  let seconds=r.seconds,success=r.successChance??1;
  if(id==='Woodcutting'){
    ['FlatMaxHealth','PercentMaxHealth','DoubleDamageChance','InstantCutChance','WeakSpotChance'].forEach(x=>known.add(x));
    const hp=Math.max(1,Math.ceil((d.BaseMaxHealth+v('FlatMaxHealth'))*(1+v('PercentMaxHealth')))),weakDamage=3+Math.floor(.1*hp),e=[0],dbl=clamp(v('DoubleDamageChance')),inst=clamp(v('InstantCutChance')),weak=clamp(v('WeakSpotChance'));
    for(let h=1;h<=hp;h++)e[h]=h===1?1:1+(1-inst)*((1-weak)*(1-dbl)*e[Math.max(0,h-1)]+(1-weak)*dbl*e[Math.max(0,h-2)]+weak*(1-dbl)*e[Math.max(0,h-weakDamage)]+weak*dbl*e[Math.max(0,h-2*weakDamage)]);
    seconds=e[hp]*(d.BaseInterval*(1+v('PercentInterval'))+v('FlatInterval'))/1000;
  }else if(id==='Thieving'){
    ['FlatStealth','PercentStealth','FlatPerception','PercentPerception','FlatStages','SkipStageChance','StunAvoidanceChance','FlatStunInterval','PercentStunInterval'].forEach(x=>known.add(x));
    if(details) ['DamageAvoidanceChance','PercentCommonLootChance','PercentRareLootChance'].forEach(x=>known.add(x));
    seconds=thievingTiming(n,level,values).seconds;success=1;
  }else if(details&&id==='Fishing'){
    const interval = key => {
      known.add('Flat'+key+'Interval');
      known.add('Percent'+key+'Interval');
      return Math.max(250,Math.floor((d['Base'+key+'Interval']+v('Flat'+key+'Interval')+v('FlatInterval')) *
        (1+v('Percent'+key+'Interval')+v('PercentInterval'))));
    };
    const min=interval('Min'), max=interval('Max');
    seconds=(min+Math.max(min,max))/2000;
    success=1;
  }else if(id==='Herblore'){
    seconds=0;for(const phase of ['Preparing','Heating','Stirring','Bottling']){known.add('Flat'+phase+'Interval');known.add('Percent'+phase+'Interval');seconds+=(phase==='Bottling'?10:1)*(d['Base'+phase+'Interval']*(1+v('Percent'+phase+'Interval'))+v('Flat'+phase+'Interval'))/1000;}
    if(v('PercentInterval')||v('FlatInterval'))return null;
  }else if(n.type==='ArtisanRecipe'){
    known.add('SkipStepChance');const e=[0],skip=clamp(v('SkipStepChance'));for(let s=1;s<=Math.max(1,d.Steps);s++)e[s]=1+(1-skip)*e[s-1]+skip*e[Math.max(0,s-2)];seconds=e.at(-1)*(d.BaseInterval*(1+v('PercentInterval'))+v('FlatInterval'))/1000;
  }else{
    if(v('FlatInterval')&&!['Firemaking','Astrology','Cooking','Fishing'].includes(id))return null;
    const actions=r.expectedActionsPerReward||1;seconds=r.seconds*(1+v('PercentInterval'))+actions*v('FlatInterval')/1000;
    if(id==='Cooking')success=Math.min(1,(69+level)/(69+d.Difficulty));
  }
  if(Object.keys(values).some(k=>!known.has(k)))return null;
  return seconds>0?(details?{seconds,xp:xp*success,values}:xp*success/seconds):null;
}
/* Agility grants XP when a path finishes, not when an obstacle succeeds.
   Freeze levels/bonuses at import and price probability of completing a fresh
   attempt divided by its mean time (same-obstacle repeats included). */
function agilityGuideTechniqueLevel(xp,cap=40) {
  const x=2**(1/3.25);
  let l=1;
  for(let n=2;n<=cap;n++){
    if(xp<Math.floor((n*n-n+600*(2**(n/3.25)-x)/(x-1))/6))break;
    l=n;
  }
  return l;
}
function agilityGuidePathCycle(obs) {
  if(!obs.length)return null;
  const n=obs.length,p=Array(n+2).fill(1),t=Array(n+2).fill(0);
  for(let i=n-1;i>=0;i--){
    const {chance,seconds,retry,shortcut=false}=obs[i];
    const loop=(1-chance)*retry, denom=1-loop;
    if(!(denom>0)||!(seconds>0||shortcut))return null;
    // A real success may skip exactly the next obstacle. A skip never chains.
    const q=obs[i+1]?.skip||0, reach=chance/denom;
    p[i]=reach*((1-q)*p[i+1]+q*p[i+2]);
    t[i]=seconds/denom+reach*((1-q)*t[i+1]+q*t[i+2]);
  }
  return p[0]>0&&t[0]>0?{probability:p[0],seconds:t[0]/p[0]}:null;
}
function agilityGuideGates(node,profile,level,techniques) {
  if(!node)return false;
  return ['Requirements','UnlockRequirements','DisplayRequirements','SecondaryRequirements'].every(field=>{
    const groups=[];
    for(const gate of node.data[field]||[]){
      const d=gate.Data||{},type=bare(gate.Type);
      let ok=type==='AgilityTechniqueLevel'?(techniques.get(d.Technique)||1)>=d.Level:
        type==='AgilityNumTechniquesLevel'?[...techniques.values()].filter(l=>l>=d.Level).length>=d.NumTechniques:
        type==='Level'&&bare(d.Component?.Entity)==='Agility'?level>=d.Level:
        !!profile?.test(gate,node);
      if(/^Quest(?:Step|Task)?Active$/.test(type))ok=false; // not repeatable training
      if(d.IsOr&&groups.length) groups[groups.length-1] ||= ok;
      else groups.push(ok);
    }
    return groups.every(Boolean);
  });
}
function agilityGuideSources(save,profile) {
  if(!save)return [];
  const c=dropSkillContext(save,profile,'Agility',false);
  return c.passives.concat(wikiSaveSetBonusRecords([...c.slots.values()].map(item=>publicNode('Item',item.id)).filter(Boolean)),
    [...c.slots.values()].flatMap(item=>{
      const n=publicNode('Item',item.id),cap=c.capFor(n,'Toolbelt');
      return cap&&!cap.ConsumesOn?.length?[{node:n,bonuses:cap.Bonuses}]:[];
    }));
}
function agilityGuideRateRows(save,levelOverride) {
  const profile=save?wikiSaveProfile(save):null, level=levelOverride??(profile?profile.levelFor('Agility')||1:1);
  const defs=byType.get('AgilityTechnique')||[], techniques=new Map();
  for(const node of defs){
    if(agilityGuideGates(node,profile,level,techniques))techniques.set(node.id,
      agilityGuideTechniqueLevel(save?.techniques?.get(node.id)||0,node.data.LevelCap||40));
  }
  const sources=agilityGuideSources(save,profile);
  const allowed=new Set(['FlatObstacleDifficulty','FlatTrapSuccessChance','FlatInterval','PercentInterval',
    'RepeatFailedObstacleChance','SkipObstacleChance','FlatXPGained','PercentXPGained','GlobalFlatXpGained',
    'GlobalPercentXpGained','GlobalFlatActionInterval','GlobalPercentActionInterval']);
  let omitted=false;
  const valueTable=(ctx,more=[])=>{
    const out=new Map();
    const records=sources.flatMap(x=>[...(x.bonuses?.Global||[]),...(x.bonuses?.Component||[])]).concat(more);
    for(const m of records){
      const name=m.Stat?.Name||m.StatGroup,s=m.LocalContext||{};
      if(!allowed.has(name)||!Number.isFinite(m.Value)||
        s.Component?.Entity&&bare(s.Component.Entity)!=='Agility')continue;
      if(Object.entries(s).some(([k,v])=>v&&k!=='Component'&&ctx[k]!==v))continue;
      if(m.Condition||m.FromContext||m.Scaling){omitted=true;continue;}
      out.set(name,(out.get(name)||0)+m.Value);
    }
    return (...keys)=>keys.reduce((sum,k)=>sum+(out.get(k)||0),0);
  };
  const clamp=x=>Math.min(1,Math.max(0,x));
  const rows=[];
  for(const course of byType.get('AgilityCourse')||[]){
    const location=publicNode('AgilityLocation',course.data.Location);
    if(!agilityGuideGates(course,profile,level,techniques)||!agilityGuideGates(location,profile,level,techniques))continue;
    const cost=course.data.EntryCost;
    const paid=!!(cost?.Items?.length||cost?.Currencies?.length);
    if(paid&&(!save||cost.Items?.some(o=>(profile.stock.get(o.Item)||0)<o.Quantity)||
      cost.Currencies?.some(o=>Number(save.wallet.get(bare(o.Currency))||0)<o.Quantity)))continue;
    for(const id of course.data.Paths||[]){
      const path=publicNode('AgilityCoursePath',id);
      if(!agilityGuideGates(path,profile,level,techniques))continue;
      const ctx={Course:course.id,Path:path.id,Location:location.id};
      const obs=(path.data.Obstacles||[]).map(id=>{
        const node=publicNode('AgilityObstacle',id), d=node?.data;if(!d||!(d.BaseInterval>0))return null;
        const scope={...ctx,Obstacle:node.id,Technique:d.Technique};
        const base=valueTable(scope);
        const difficulty=d.Difficulty+base('FlatObstacleDifficulty');
        // Native DifficultyMetBonuses checks every active technique against the
        // obstacle difficulty, not just its required technique.
        const bonuses=defs.flatMap(tech=>techniques.has(tech.id)&&techniques.get(tech.id)>=difficulty?tech.data.DifficultyMetBonuses||[]:[]);
        const v=valueTable(scope,bonuses);
        const l=d.Technique&&techniques.get(d.Technique);
        const chance=d.IsTrap?Math.min(.95,clamp(.8+v('FlatTrapSuccessChance'))):!d.Technique ? .6:
          l==null?0:.95**(Math.max(0,difficulty-l+1)/2);
        // Native TickTimer rounds the millisecond interval to nearest 60 Hz
        // physics tick (ties to even); validated on this 60 Hz game build.
        const ms=Math.floor((d.BaseInterval+v('FlatInterval','GlobalFlatActionInterval'))*(1+v('PercentInterval','GlobalPercentActionInterval')));
        const ticks=ms*.06, lower=Math.floor(ticks);
        const rounded=ticks-lower===.5?lower+lower%2:Math.round(ticks);
        return {node,technique:d.Technique,level:l,chance,seconds:Math.max(1,rounded)/60,difficulty,
          retry:clamp(v('RepeatFailedObstacleChance')),skip:clamp(v('SkipObstacleChance'))};
      });
      if(obs.some(o=>!o))continue;
      const cycle=agilityGuidePathCycle(obs), v=valueTable(ctx);
      const xp=Math.max(0,((path.data.BaseExperience||0)+v('FlatXPGained','GlobalFlatXpGained'))*(1+v('PercentXPGained','GlobalPercentXpGained')));
      if(cycle&&xp>0)rows.push({path,course,paid,cost,xp,obs,...cycle,rate:xp/cycle.seconds});
    }
  }
  rows.sort((a,b)=>a.paid-b.paid||b.rate-a.rate||collator.compare(a.course.name,b.course.name));
  return {rows,level,techniques,omitted};
}
function agilityGuideTrainingRows(save,from,to) {
  if(from>to)return [];
  const levels=new Set([from,to+1]);
  for(const type of ['AgilityLocation','AgilityCourse','AgilityCoursePath','AgilityTechnique']){
    for(const node of byType.get(type)||[]){
      for(const field of ['Requirements','UnlockRequirements','DisplayRequirements','SecondaryRequirements']){
        for(const gate of node.data[field]||[]){
          const d=gate.Data||{};
          if(bare(gate.Type)==='Level'&&bare(d.Component?.Entity)==='Agility'&&d.Level>from&&d.Level<=to)levels.add(d.Level);
        }
      }
    }
  }
  const bounds=[...levels].sort((a,b)=>a-b), spans=[];
  for(let i=0;i<bounds.length-1;i++){
    const level=bounds[i], end=bounds[i+1]-1;
    const best=agilityGuideRateRows(save,level).rows.find(row=>!row.paid)||null;
    const last=spans.at(-1);
    if(last&&last.best?.course.id===best?.course.id&&last.best?.path.id===best?.path.id)last.to=end;
    else spans.push({from:level,to:end,best});
  }
  return spans;
}
function readerAgilityTraining(from,to,save){
  const spans=agilityGuideTrainingRows(save,from,to);
  return '<p>'+readerText(readerNotes('Agility')[0])+'</p>'+
    table(['Level','Next options','Other requirements'],spans.map(span=>{
      const row=span.best;
      if(!row)return [guideV2RangeLabel(span),'No eligible repeatable course','—'];
      const gates=[readerExtraRequirements(row.course,'Agility'),readerExtraRequirements(row.path,'Agility')].filter(Boolean).join('<br>');
      return [guideV2RangeLabel(span),link(row.course,true)+' / '+link(row.path,true),gates||'—'];
    }),true)+
    '<p>'+readerText(readerNotes('Agility')[1])+'</p>';
}
function agilityGuideAssumptions() {
  return '<p>The recommended path maximizes expected Agility XP/hour among eligible free courses, counting failed runs, retries and skips. If you have imported a save, the route uses its technique levels, unlocks and modeled permanent bonuses. Later ranges keep those levels and bonuses unchanged; refresh the save after training a technique.</p>'+
    '<p>The estimate excludes healing, entry costs, temporary consumables, constructed shortcuts and conditional effects the wiki cannot verify.</p>';
}

function publicGuides(id) {
  if(!id){main.innerHTML='<h1>Skill Training Guides</h1>'+table(['Skill','Training guide'],(byType.get('Skill')||[]).map(s=>[link(s,true),'<a href="'+route('guide',{id:bare(s.id)})+'">'+escape(s.name)+'/Training</a>']),true);return;}
  id=bare(id);const skill=publicNode('Skill',id);if(!skill)return;
  const notes=readerNotes(id),rates=readerCandidates(id).length;
  const trainingTitle='Training (1–99)';
  const sections=[[rates?'fastest-route':'leveling',trainingTitle],['boosters','Boosters']];
  const saveImport='<div data-training-save aria-label="Import character save">'+wikiSaveControls()+'</div>';
  main.innerHTML='<article class="training-guide-v2 reader-guide"><h1>'+escape(skill.name)+'/Training</h1><p class="guide-back">&lt; '+link(skill,true)+'</p>'+
    wikiContents(sections)+wikiSection(sections[0][0],trainingTitle,saveImport+(rates?trainingPlanSection(id):(id==='Farming'?'':trainingManualSection())+(id==='Farming'?readerUnlockTraining(id):'<div data-training-options data-level-range="1:99">'+readerUnlockTraining(id)+'</div>')))+
    wikiSection('boosters','Boosters','<p>'+readerText(notes[2])+'</p>'+readerBoosters(skill))+
    '<details class="guide-calculation"><summary>How the rates are calculated</summary>'+
      (id==='Thieving'?'<p>The route includes successful and failed attempts, every stage and the base 2-second stun. Food is assumed unlimited. Base Stealth equals Thieving level. Check <a href="#/save">Save Analyzer</a> to compare your equipped tools.</p>':id==='Farming'?farmingTrainingAssumptions():id==='Agility'?agilityGuideAssumptions():guideV2Method(id))+
    '</details></article>';
  trainingStartPlanner(id);
  trainingStartManual(id);
  if(id==='Farming')farmingStartTraining();
  wikiBindSaveControls(main.querySelector('[data-training-save]'),()=>{});
  const anchor=main.querySelector('.wiki-toc a[data-jump="boosters"]');
  if(anchor){const list=document.createElement('ol');for(const heading of main.querySelectorAll('#boosters > h3')){const li=document.createElement('li'),a=document.createElement('a');a.href='#'+heading.id;a.dataset.jump=heading.id;a.textContent=heading.textContent;li.append(a);list.append(li);}anchor.closest('li').append(list);}
}
