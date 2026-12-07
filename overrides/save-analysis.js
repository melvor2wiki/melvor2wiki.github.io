function wikiSaveLevel(xp) {
  let level = 1;
  while (level < 99 && xp >= trainingXP(level+1)) level++;
  return level;
}

function wikiSaveProfile(save) {
  const levels = new Map([...save.skills].map(([id,xp]) => [id,wikiSaveLevel(xp)]));
  const levelFor = id => levels.get(saveShort(id || '')) || 0;
  const stock = new Map(), petIds = new Set(), nodes = new Set(), equipped = new Set();
  const sumStock = (id,qty) => stock.set(id,(stock.get(id)||0)+qty);
  for (const {items} of save.bank) for (const item of items) if (!item.placeholder && item.quantity > 0) sumStock(item.id,item.quantity);
  for (const pets of save.pets.values()) for (const [id,unlocked] of pets) if (unlocked) petIds.add(id);
  for (const c of save.astrology.values()) for (const id of [...c.minor,...c.major]) nodes.add(id);
  for (const item of save.equipment.slots.values()) equipped.add(item.id);
  function statistic(d) {
    const target = d.Item ?? d.Event ?? d.Course ?? d.Enemy ?? d.Species ?? d.Animal ?? d.Master ?? d.Constellation ?? d.Currency;
    for (const {values,groups} of save.stats.values()) {
      if (values.has(d.Statistic)) return values.get(d.Statistic);
      if (!groups.has(d.Statistic)) continue;
      const rows = groups.get(d.Statistic);
      return target ? rows.get(target)||0 : [...rows.values()].reduce((a,b)=>a+b,0);
    }
    return 0;
  }
  const mastery = new Map();
  function test(requirement,node,combat) {
    const d = requirement.Data || {};
    const type = bare(requirement.Type);
    if (type === 'Level') return levelFor(d.Component?.Entity) >= d.Level;
    if (type === 'DemoLocked') return !save.demo;
    if (type === 'ShopPurchase') return (save.shop.get(d.ShopPurchase) || 0) >= (d.Amount ?? 1);
    if (type === 'PetUnlocked') return petIds.has(d.Pet);
    if (type === 'QuestCompleted' || type === 'QuestComplete') return save.quests.get(d.Quest)?.status === 3;
    if (type === 'QuestStepActive') {
      const step=save.quests.get(d.Quest)?.steps.get(String(d.Step));
      return step?.status===1&&(d.Task==null||step.tasks.get(String(d.Task))?.status===1);
    }
    if (type === 'QuestStepCompleted') return save.quests.get(d.Quest)?.steps.get(String(d.Step ?? d.QuestStep))?.status === 2;
    if (type === 'QuestTaskCompleted') return save.quests.get(d.Quest)?.steps.get(String(d.Step ?? d.QuestStep))?.tasks.get(String(d.Task ?? d.QuestTask))?.status === 2;
    if (type === 'AstrologyMajorNodeUnlocked' || type === 'AstrologyMinorNodeUnlocked') return nodes.has(d.MajorNode || d.MinorNode);
    if (/^Astrology(Major|Minor)NodeUnlockCount$/.test(type)) {
      const found=save.astrology.get(d.Constellation);
      return (found?.[type.includes('Major')?'major':'minor']?.length||0) >= d.Count;
    }
    if (type === 'MasteryGuildRank') {
      const current = mastery.get(saveShort(d.Component?.Entity||''));
      return current?.ranks.some(rank=>rank.id===d.Rank);
    }
    if (type === 'ToolbeltItemEquipped') {
      const slots = save.toolbelts.get(saveShort(d.Component?.Entity || node.skill || ''));
      return slots && [...slots.values()].some(item => item.id===d.Item && Math.max(1,item.quantity)>=(d.Quantity??1));
    }
    if (type === 'EquipmentItemEquipped') {
      if (combat?.deferLoadout) return true;
      const slots=combat?.slots||save.equipment.slots;
      return [...slots.values()].some(item=>item.id===d.Item&&
        Math.max(1,item.quantity??(combat?.stock?.get(item.id)||0))>=(d.Quantity??1));
    }
    if (type === 'EquipmentSlotEquipped') return combat?.deferLoadout||Boolean((combat?.slots||save.equipment.slots).get(d.Slot));
    if (type === 'CharacterUsingCombatStyle') return combat?.deferLoadout||combat?.style===bare(d.Style);
    if (type.endsWith('Statistic')) return statistic(d) >= d.Value;
    return false;
  }
  for (const [id,entries] of save.mastery) {
    const skill = publicNode('Skill',id);
    if (!skill) continue;
    let points = 0, total = 0;
    for (const task of wikiOwned(skill,'MasteryGuildTask')) {
      const value = publicNode('MasteryGuildCategory',task.data.Category)?.data.BasePoints||0;
      const saved = entries.get(task.id);
      total += value;
      if (!saved || (task.data.TriggerGoal && !saved.trigger)) continue;
      if (task.data.Goal ? saved.complete : !task.data.ConditionGoal || test(task.data.ConditionGoal,task)) points += value;
    }
    if (!total) continue;
    const ranks=wikiOwned(skill,'MasteryGuildRank')
      .filter(rank=>points>=Math.ceil(total*rank.data.PointPercentRequired))
      .sort((a,b)=>a.data.PointPercentRequired-b.data.PointPercentRequired);
    mastery.set(id,{points,total,ranks});
  }
  function eligible(node,skill,combat) {
    const places = [['Location','HuntingLocation'],['Location','FishingLocation'],['Location','AgilityLocation'],['Category','ThievingLocation']];
    function pass(entry,gates) {
      const groups = [];
      for (const gate of gates) {
        const match = Boolean(test(gate,{...entry,skill:skill || entry.skill || ({ThievingRecipe:'Thieving',FishingRecipe:'Fishing',HuntingRecipe:'Hunting'})[entry.type]},combat));
        if (gate.Data?.IsOr && groups.length) groups[groups.length-1] ||= match;
        else groups.push(match);
      }
      return groups.every(Boolean);
    }
    const checked = entry => [guideV2ReqList(entry),entry.data.SecondaryRequirements||[],entry.data.DisplayRequirements||[]]
      .every(gates => pass(entry,gates));
    return checked(node) && places.every(([field,type]) => {
      const location = publicNode(type,node.data[field]);
      return !location || checked(location);
    });
  }
  return {levelFor,stock,petIds,nodes,equipped,eligible,mastery,test,statistic};
}

function wikiSaveSkillContext(save,profile,skill) {
  wikiSaveSkillContext.cache ||= new WeakMap();
  if (!wikiSaveSkillContext.cache.has(profile)) wikiSaveSkillContext.cache.set(profile,new Map());
  const contexts=wikiSaveSkillContext.cache.get(profile);
  if (!contexts.has(skill)) contexts.set(skill,dropSkillContext(save,profile,skill,false));
  return contexts.get(skill);
}

function wikiSaveSkillValues(save,profile,skill,node,slots,temporary=[]) {
  const context=wikiSaveSkillContext(save,profile,skill);
  return dropSkillBonuses(node,skill,slots||context.slots,context,temporary);
}

function wikiSaveMining(save,profile) {
  const cycles=new Map();
  return rock=>{
    if (!cycles.has(rock.id)) {
      const values=wikiSaveSkillValues(save,profile,'Mining',rock);
      cycles.set(rock.id,miningCycle(rock,Object.fromEntries(miningValueKeys().map(key=>[key,values(key)]))));
    }
    return cycles.get(rock.id);
  };
}

function wikiSaveThievingMods(save,profile,node,slots) {
  const supported=['FlatStealth','PercentStealth','FlatPerception','PercentPerception','FlatInterval','PercentInterval',
    'FlatStunInterval','PercentStunInterval','FlatStages','SkipStageChance','StunAvoidanceChance','FlatFortune',
    'FlatFortuneUnderSuccess','DoublingChance','PercentCurrencyLootChance','FlatCurrencyReward','PercentCurrencyReward',
    'DamageAvoidanceChance','PercentCommonLootChance','PercentRareLootChance','PercentXPGained','FlatXPGained'];
  const v=wikiSaveSkillValues(save,profile,'Thieving',node,slots);
  return Object.fromEntries(supported.map(key=>[key,v(key)]));
}

function wikiSaveMoneyBoosters(save,profile) {
  const supported = /^(?:DoublingChance|FlatFishChance|IncreasedFishChance|JunkRerollChance|SecondSpecialItemChance|(?:Flat|Increased)SpecialProductChance|FlatSpecialProductQuantity|(?:Flat|Percent)(?:Min|Max)?Interval|(?:Flat|Percent)ProductQuantity|PreservationChance|PercentIngredientCost|SkipStepChance|DoubleDamageChance|InstantCutChance|WeakSpotChance|(?:Flat|Percent)On(?:Hit|Cut)Item(?:Chance|Quantity)|(?:Flat|Percent)MaxHealth)$/;
  return ({skill,n}) => {
    const values=wikiSaveSkillValues(save,profile,skill,n), sources=new Map();
    for(const entry of values.mods) {
      if(!entry.source||!supported.test(entry.name))continue;
      if(!sources.has(entry.source))sources.set(entry.source,[]);
      sources.get(entry.source).push({Stat:{Name:entry.name},Value:entry.value,LocalContext:{Item:entry.item}});
    }
    return [...sources].map(([node,mods])=>({node,mods}));
  };
}

function wikiSaveAdvice(save) {
  const profile = wikiSaveProfile(save);
  profile.mining = wikiSaveMining(save,profile);
  const model = moneySourceModel(null,null,null,false,profile);
  const getBoosters = wikiSaveMoneyBoosters(save,profile);
  const training = new Map(), gold = [];
  for (const [skill,xp] of save.skills) {
    if (['Farming','Ranching','Agility','Hunting'].includes(skill)) continue;
    const level = profile.levelFor(skill), target = level<99 ? trainingXP(level+1)-xp : null;
    const candidates = [];
    for (const action of readerCandidates(skill)) {
      const node = guideV2Node(action);
      if (!node || action.level>level || !profile.eligible(node,skill)) continue;
      const items = moneyRecurringInputs(node);
      const currencies = node.data.Ingredients?.Currencies || [];
      if (!items) continue;
      const stockActions = Math.min(Infinity,...items.map(item => Math.floor((profile.stock.get(item.Item)||0)/item.Quantity)),
        ...currencies.map(c => {
          const id = saveShort(c.Currency), balance = save.wallet.get(id) ?? (id==='GoldPieces' ? save.gold : 0n);
          return Math.floor(Number(balance)/c.Quantity);
        }));
      const mods = skill==='Thieving' ? wikiSaveThievingMods(save,profile,node) : null;
      const mining = skill==='Mining' ? profile.mining(node) : null;
      const activeRate = mining?.rate ?? (mods
        ? Math.max(0,(action.xp+(mods.FlatXPGained||0))*(1+(mods.PercentXPGained||0)))/thievingTiming(node,level,mods).seconds
        : readerRate(action,level,skill));
      const earnedXP = mining?.xp ?? (skill==='Cooking' ? action.xp*moneySuccess({skill,n:node},level) :
        mods ? Math.max(0,(action.xp+(mods.FlatXPGained||0))*(1+(mods.PercentXPGained||0))) :
        action.xp*(action.successChance??1));
      if (!(activeRate>0) || !(earnedXP>0)) continue;
      const activeTime = earnedXP/activeRate;
      const inputs = items.map(item => ({qty:item.Quantity,path:model.paths.get(item.Item)}));
      const cash = currencies.reduce((sum,c)=>sum+(saveShort(c.Currency)==='GoldPieces'?c.Quantity:0),0);
      let supply = currencies.some(c => saveShort(c.Currency)!=='GoldPieces') || inputs.some(i => !i.path) ? null : {inputs,cash};
      if (mods && supply) {
        const food = thievingFood(node,thievingTiming(node,level,mods),mods,() => model);
        supply = food && {inputs:food.inputs,cash:food.cash};
      }
      let sustain = 0, prep = 0;
      if (supply) {
        const cost = supply.cash+inputs.reduce((sum,i)=>sum+i.qty*i.path.cash,0);
        if (!cost || model.gpPerSecond>0) {
          prep = supply.inputs.reduce((sum,i)=>sum+i.qty*i.path.seconds,0)+(cost ? cost/model.gpPerSecond : 0);
          const extraXP = moneyRouteSteps(supply.inputs).reduce((sum,{path,qty}) => path.entry?.skill===skill
            ? sum+qty/path.qty*(path.node.data.BaseExperience||0)*moneySuccess(path.entry,level)
            : sum,0);
          sustain = (earnedXP+extraXP)/(activeTime+prep);
        }
      }
      const stockXP = stockActions*earnedXP;
      const remaining = target==null ? 0 : Math.max(0,target-stockXP);
      const time = target==null || (mods&&!sustain) ? null :
        mods ? target/sustain : Math.min(target,stockXP)/activeRate+(remaining ? (sustain>0 ? remaining/sustain : Infinity) : 0);
      candidates.push({node,activeRate,sustain,activeTime,prep,stockActions,time,level,inputs:supply?.inputs||[]});
    }
    if (candidates.length) training.set(skill,candidates.sort((a,b) => {
      const timeA = a.time ?? Infinity, timeB = b.time ?? Infinity;
      return (timeA===timeB ? 0 : timeA-timeB) || b.sustain-a.sustain || b.activeRate-a.activeRate;
    }));
  }
  const thievingMethods=[];
  // Enumerate all actual thieving actions, even when the training catalog omits them.
  const entries=new Map(moneyRows().map(entry=>[entry.n.key,entry]));
  for(const n of byType.get('ThievingRecipe')||[]){
    if(n.data.Category==='MelvorBase:Quests'||!(n.data.BaseInterval>0))continue;
    if(!entries.has(n.key))entries.set(n.key,{n,skill:'Thieving',group:'Thieving',level:guideV2Level(n,'Thieving')});
  }
  for (const entry of entries.values()) {
    if(entry.group==='Combat')continue;
    const diagnostic=entry.group==='Thieving'?{entry,reason:'',rate:null}:null;
    if(diagnostic)thievingMethods.push(diagnostic);
    const skip=reason=>{if(diagnostic)diagnostic.reason=reason;};
    if(entry.level>profile.levelFor(entry.skill)){skip('Requires Thieving level '+entry.level+'.');continue;}
    if(!profile.eligible(entry.n,entry.skill)){
      if(diagnostic){
        const gates=moneyGates(entry.n);
        const groups=[];
        for(const gate of gates){if(gate.Data?.IsOr&&groups.length)groups.at(-1).push(gate);else groups.push([gate]);}
        const missing=groups.filter(group=>!group.some(g=>profile.test(g,{...entry.n,skill:entry.skill}))).flat();
        const reusable=missing.filter(g=>bare(g.Type)==='ToolbeltItemEquipped');
        if(reusable.length){
          const names=reusable.map(g=>{
            const item=publicNode('Item',g.Data?.Item);
            const owned=(profile.stock.get(g.Data?.Item)||0)>=(g.Data?.Quantity??1);
            return (item?.name||human(g.Data?.Item))+(owned?' (in bank; equip it and reimport)':' (not confirmed equipped)');
          });
          skip('Required tool: '+names.join(' / ')+'.');
        }else skip('One or more requirements are not confirmed by the imported save.');
      }
      continue;
    }
    const level = profile.levelFor(entry.skill);
    const ingredients = entry.n.data.Ingredients || {};
    if (ingredients.Currencies?.some(c => saveShort(c.Currency)!=='GoldPieces')) {skip('Non-GP recurring costs are not modeled.');continue;}
    const recurring = moneyRecurringInputs(entry.n);
    if (!recurring) {skip('Required consumable tool replacement is not modeled.');continue;}
    const inputs = recurring.map(i => ({qty:i.Quantity,path:model.paths.get(i.Item)}));
    if (inputs.some(i => !i.path)) {skip('No verified renewable source for a required ingredient.');continue;}
    const mining = entry.skill==='Mining' ? profile.mining(entry.n) : null;
    const active = mining?.active ?? entry.seconds;
    const byproducts=moneyInputByproducts(inputs,moneyOpenValue);
    let cycle = entry.group==='Thieving'
      ? moneyThievingCycle(entry.n,level,wikiSaveThievingMods(save,profile,entry.n),model,moneyOpenValue)
      : {gp:[...moneyGatheredOutputs(entry,active,mining)].reduce((sum,[id,qty])=>sum+moneyOpenValue(id)*qty,0)*moneySuccess(entry,level)+byproducts,
        byproducts,actionSeconds:active,inputs,
        cash:(ingredients.Currencies||[]).reduce((sum,c)=>sum+c.Quantity,0)+inputs.reduce((sum,i)=>sum+i.qty*i.path.cash,0),
        seconds:active+inputs.reduce((sum,i)=>sum+i.qty*i.path.seconds,0)};
    let boosters = [];
    if (cycle && (entry.skill==='Fishing'||entry.skill==='Woodcutting'||entry.n.type==='ArtisanRecipe')) {
      boosters = getBoosters(entry);
      // A saved priority-catch choice is not decoded, so use ordinary fishing.
      const combined = moneyCombinationCycle(entry,level,boosters,cycle,false);
      if (combined && Number.isFinite(combined.gp) && combined.seconds>0) cycle = combined;
      else boosters = [];
    }
    const rate = moneyCycleHourly(cycle);
    if(diagnostic){
      diagnostic.rate=cycle&&Number.isFinite(rate)?rate:null;
      diagnostic.reason=!cycle?'No modeled repeatable food replacement route.':
        !Number.isFinite(rate)?'Rate could not be calculated.':rate<=0?'Estimated sustainable profit is not positive.':'Ranked';
    }
    if (rate>0 && Number.isFinite(rate)) gold.push({entry,cycle,rate,level,boosters});
  }
  gold.sort((a,b)=>b.rate-a.rate);
  const ranks=new Map(gold.map((row,i)=>[row.entry.n.key,i+1]));
  for(const row of thievingMethods)row.rank=ranks.get(row.entry.n.key)||null;
  return {profile,model,training,gold,thievingMethods};
}

function wikiSaveExpectedLoot(tables,excluded,record) {
  const byItem = new Map();
  for (const {Chance=1,Table=[]} of tables) {
    const total = Table.reduce((sum,item)=>sum+(item.Weight||0),0);
    if (!(total>0)) continue;
    const perTable = new Map();
    for (const item of Table) {
      if (!item.Item || !(item.Weight>0)) continue;
      const roll = (perTable.get(item.Item)||{p:0,units:0,square:0,entries:[]});
      const probability = Chance*item.Weight/total;
      const min = item.MinQuantity??item.Quantity??1, max = item.MaxQuantity??min;
      roll.p += probability*(min>0?1:max/(max+1));
      roll.units += probability*(min+max)/2;
      roll.square += probability*(((min+max)/2)**2+(max-min)*(max-min+2)/12);
      roll.entries.push({p:probability,low:min,high:max});
      perTable.set(item.Item,roll);
    }
    for (const [id,values] of perTable) {
      const roll = byItem.get(id)||{miss:1,units:0,variance:0,tables:[]};
      roll.miss *= 1-values.p;
      roll.units += values.units;
      roll.variance += Math.max(0,values.square-values.units**2);
      roll.tables.push(values.entries);
      byItem.set(id,roll);
    }
  }
  return [...byItem].filter(([id,{miss}]) => !excluded.has(id) && miss>0 && miss<1).map(([id,roll]) => {
    const observed = record.items.get(id)||0;
    return {id,observed,expected:record.count*roll.units,p:1-roll.miss,variance:record.count*roll.variance,tables:roll.tables,
      dry:observed===0 ? Math.exp(record.count*Math.log(roll.miss)) : null};
  });
}

/* Comparable one-level estimates for the existing save views. Never rank a
   normal-hit combat benchmark as a tested replenishable training route. */
function wikiSaveNextCombatLevels(save, rows) {
  const deadlines=new Map(rows.filter(r=>r.to&&r.needed>0).map(r=>[r.skill,r.needed]));
  if(!deadlines.size)return new Map();
  const context=combatOwnedContext(save), {stock,levels,tier,passives,profile}=context;
  const equipped=new Map([...save.equipment.slots].flatMap(([slot,row])=>{
    const item=publicNode('Item',row.id);
    return combatEquipCap(item)?[[namespaced(bare(slot)),item]]:[];
  }));
  const weaponSlot=publicNode('EquipmentSlot','Weapon'), ammoSlot=publicNode('EquipmentSlot','Ammo');
  if(!weaponSlot)return new Map();
  const healed=item=>item.data.Capabilities[namespaced('Food')].BaseHealing;
  const availableFoods=context.food.slice().sort((a,b)=>healed(b)*(stock.get(b.id)||0)-healed(a)*(stock.get(a.id)||0));
  const food=availableFoods.find(item=>item.id===save.combatFood)||availableFoods[0];
  const base=(input)=>combatPlannerBuild({...input,levels,tier,passives,simulateCrits:true,simulateDarkness:true,
    equipment:[...input.slots.values()]});
  const candidates=[], seen=new Set(), consider=player=>{
    if(!player||player.invalid.length||player.unsupported.size)return;
    const cfg={slots:player.input.slots,style:player.style,stock};
    if([...player.input.equipment,player.input.spell,player.input.imbuement,player.input.prayer,player.input.prayer2]
      .filter(Boolean).some(node=>!profile.eligible(node,null,cfg)))return;
    if(player.runes.some(r=>(stock.get(r.Item)||0)<r.Quantity))return;
    const key=combatBuildSignature(player);
    if(!seen.has(key)){ seen.add(key); candidates.push(player); }
  };
  consider(dropSavedCombatBuild(context));
  const banks=(context.equipment.get(weaponSlot.data.FitsType)||[]).filter(item=>item.data.Capabilities[namespaced('Weapon')]);
  const stat=(item,key)=>combatEquipCap(item).Stats?.Stats?.find(x=>bare(x.Stat)===key)?.Value||0;
  const prayerTurn=node=>bare(node.data.ConsumesOn?.Type)==='AttackTurn'?
    bare(node.data.ConsumesOn.Data?.Character?.Component):null;
  const ownedPrayers=context.prayers.filter(node=>prayerTurn(node)==='Player')
    .sort((a,b)=>a.data.Cost.Quantity-b.data.Cost.Quantity);
  const preferredPrayers=[...new Set([...(save.combatPrayers||[]).map(id=>publicNode('Prayer',id)).filter(p=>ownedPrayers.includes(p)),
    ...ownedPrayers.slice(0,2)])];
  const spellPower=node=>node.data.Stats?.Stats?.find(row=>bare(row.Stat)==='SpellMaxHit')?.Value||0;
  const spells=context.spells.slice().sort((a,b)=>spellPower(b)-spellPower(a)).slice(0,3);
  const savedSpell=publicNode('MagicSpell',save.magic?.[0]);
  if(context.spells.includes(savedSpell)&&!spells.includes(savedSpell))spells.push(savedSpell);
  const byStance=new Map();
  for(const weapon of banks){
    const cap=weapon.data.Capabilities[namespaced('Weapon')];
    for(const id of publicNode('WeaponType',cap.Type)?.data.Stances||[]){
      const stance=publicNode('AttackStance',id);
      if(!stance||!profile.eligible(stance))continue;
      if(!byStance.has(id))byStance.set(id,[]);
      byStance.get(id).push({weapon,stance,cap});
    }
  }
  for(const weapons of byStance.values()){
    const style=bare(weapons[0].stance.data.CombatStyle), magic=style==='Magic';
    const skillPower=style==='Ranged'?'RangedStrengthBonus':'MeleeStrengthBonus';
    const score=({weapon,stance})=>(stat(weapon,skillPower)+150)*
      Math.sqrt(100+Math.max(0,stat(weapon,bare(stance.data.AccuracyStat))))/
      Math.max(250,stat(weapon,style+'AttackInterval')||stat(weapon,'AttackInterval')||3000);
    const sorted=weapons.slice().sort((a,b)=>score(b)-score(a));
    const selected=[...new Set([...sorted.slice(0,5),...sorted.filter(({cap})=>!cap.Attacks?.length&&!cap.SpecialAttacks?.length).slice(0,5),
      ...sorted.filter(({weapon})=>weapon===equipped.get(weaponSlot.id))])];
    for(const {weapon,stance,cap} of selected){
      const compatibleAmmo=cap.RequiredAmmoType?(context.equipment.get(ammoSlot?.data.FitsType)||[]).filter(item=>
        [].concat(cap.RequiredAmmoType).includes(combatEquipCap(item).AmmoType)).sort((a,b)=>(stock.get(b.id)||0)-(stock.get(a.id)||0)):[null];
      const savedAmmo=equipped.get(ammoSlot?.id);
      const ammos=[...new Set([...compatibleAmmo.slice(0,2),...compatibleAmmo.filter(item=>item===savedAmmo)])];
      for(const ammo of ammos)for(const spell of magic?spells:[null]){
        const core=new Map([[weaponSlot.id,weapon]]);
        if(ammo)core.set(ammoSlot.id,ammo);
        const withGear=new Map(equipped);
        withGear.delete(ammoSlot?.id);
        for(const [slot,item] of core)withGear.set(slot,item);
        for(const slot of combatEquipCap(weapon).OccupiesSlots||[])withGear.delete(slot);
        // Keep ordinary equipped armor where supported. The core-only trial
        // is a real alternative, not a rate that silently ignores gear effects.
        for(const slots of [withGear,core]){
          const input={weapon,stance,slots,spell,food};
          consider(base(input));
          if(deadlines.has('Prayer'))for(const prayer of preferredPrayers)consider(base({...input,prayer}));
        }
      }
    }
  }
  const eligible=(node,player)=>profile.eligible(node,null,{slots:player.input.slots,style:player.style,stock});
  const plain=(node,area)=>node&&area&&node.data.Stances?.filter(s=>s.Weight>0).length===1&&!node.data.PauseOnSpawn;
  const areas=new Map(idleData().areas.map(row=>[row.node.id,row]));
  const targets=combatPlannerTargets().flatMap(target=>{
    if(target.kind==='dungeon'||(!target.kind&&(!plain(target.node,target.area)||target.category==='Quest Encounters')))return [];
    const entry=combatOptimizeEncounter(target,context,areas);
    if(!entry||entry.incomplete||entry.fightTarget.master?.targets.some(row=>!plain(row.node,row.area)))return [];
    return [entry];
  });
  const preparations=new Map(), rank=new Map([...deadlines].map(([skill])=>[skill,[]]));
  const sampleCache=new Map();
  const prize=(row,player,skill)=>(player.xp[skill]||0)*row.xpDamage+
    (skill==='Prayer'?[player.input.prayer,player.input.prayer2].filter(Boolean).every(p=>prayerTurn(p)==='Player')?
       (row.prayerXP||0):0:0)+(skill==='Slayer'?(row.slayerXP||0)*player.slayerMultiplier:0);
  // A fixed preview budget per stance keeps a large bank responsive.
  // Reserve prayer and non-prayer candidates separately, including the saved loadout.
  const sortedCandidates=[...new Set([...Map.groupBy(candidates,player=>player.input.stance.id+'|'+
    Boolean(player.input.prayer)).values()].flatMap(pool=>[...pool.slice(0,1),...combatOptimizerDiverse(pool,null,3).slice(0,7)]))];
  for(const player of sortedCandidates){
    const combatSkills=[...deadlines].map(([skill])=>skill).filter(skill=>(player.xp[skill]||0)>0||skill==='Slayer'||skill==='Prayer'&&player.input.prayer);
    if(!combatSkills.length)continue;
    const preview=new Map();
    for(const entry of targets){
      if(entry.gates.some(node=>!eligible(node,player))||entry.encounters.some(e=>e.immunities.has(player.style)||e.immunities.has('All')))continue;
      const isSlayer=entry.fightTarget.kind==='slayer';
      if(isSlayer&&!deadlines.has('Slayer'))continue;
      const sim=combatPlannerRun(entry.fightTarget,player,preview,0), parts=sim?.parts?.map(p=>p.row)||[sim];
      if(!(sim?.time>0)||sim.time>300||parts.some(row=>!row||row.advanced.length||!Number.isFinite(row.time)))continue;
      for(const skill of combatSkills){
        if((skill==='Slayer')!==isSlayer)continue;
        const xp=prize(sim,player,skill);
        if(!(xp>0))continue;
        const time=sim.time*Math.ceil(deadlines.get(skill)/xp), next={player,entry,time};
        const list=rank.get(skill);
        const ninth=list.at(-1);
        if(list.length===8&&time>=ninth.time)continue;
        list.push(next);list.sort((a,b)=>a.time-b.time);if(list.length>8)list.pop();
      }
    }
  }
  const budget=(costs, key, amount) => costs.set(key,(costs.get(key)||0)+amount);
  for(const [skill,list] of rank){
    let best=null;
    for(const {player,entry} of list){
      if(!sampleCache.has(player))sampleCache.set(player,new Map());
      const target=entry.fightTarget, slayer=target.kind==='slayer';
      const sim=combatPlannerRun(target,player,sampleCache.get(player),32), parts=sim?.parts||[{row:sim,weight:1}];
      if(!(sim?.time>0)||parts.some(({row})=>!row?.trials||row.deaths!==0||row.kills!==1))continue;
      const xp=prize(sim,player,skill), count=Math.ceil(deadlines.get(skill)/xp);
      if(!(count>0)||!Number.isFinite(count)||count>10000000)continue;
      // Per-fight tests heal between fights. For extended sessions require either
      // idle safety with stocked food, or a death-free full-length trip for short solo batches.
      if(count>1){
        const safe=combatOptimizeSafety(player,entry);
        if(!safe||safe.margin<=0){
          if(slayer || sim.time*count>1800)continue;
          const long=combatPlannerFight(target.node,target.area,player,16,9871,Math.max(10,sim.time*(count+2)));
          if(!long?.trials||long.deaths||prize(long,player,skill)<deadlines.get(skill))continue;
        }
      }
      const attacks=parts.reduce((sum,{row,weight})=>sum+row.swings*weight,0)*count;
      const foods=parts.reduce((sum,{row,weight})=>sum+row.food*weight,0)*count;
      const items=new Map(), points=new Map();
      for(const r of player.runes)budget(items,r.Item,r.Quantity*attacks);
      if(player.ammo)budget(items,player.ammo.id,attacks);
      if(foods>0&&player.input.food)budget(items,player.input.food.id,foods);
      const enemyAttacks=parts.reduce((sum,{row,weight})=>sum+row.enemySwings*weight,0)*count;
      const prayers=[player.input.prayer,player.input.prayer2].filter(Boolean);
      if(prayers.some(node=>!['Player','Enemy'].includes(prayerTurn(node))))continue;
      for(const p of prayers)
        budget(points,bare(p.data.Cost.Currency),p.data.Cost.Quantity*(prayerTurn(p)==='Enemy'?enemyAttacks:attacks));
      if([...items].some(([id,amount])=>Math.ceil(amount)>(stock.get(id)||0))||
         [...points].some(([id,amount])=>Math.ceil(amount)>Number(save.wallet.get(id)||0)))continue;
      const time=sim.time*count;
      if(!best||time<best.time)best={node:target.node,area:target.area,time,player,slayer};
    }
    if(best)preparations.set(skill,best);
  }
  return preparations;
}

function wikiSaveNextLevels(save,advice) {
  if(advice.nextLevels)return advice.nextLevels;
  const combatSkills=new Set(['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer']);
  const rows=(byType.get('Skill')||[]).map(node=>{
    const skill=bare(node.id), xp=save.skills.get(skill), level=advice.profile.levelFor(node.id);
    const capped=level>=99, to=!capped&&Number.isFinite(xp)&&level>0?level+1:null;
    return {node,skill,xp,level,to,needed:to?Math.max(0,trainingXP(to)-xp):null,combat:combatSkills.has(skill),capped};
  });
  const combat=wikiSaveNextCombatLevels(save,rows.filter(r=>r.combat));
  for(const row of rows){
    if(!row.to||!(row.needed>0))continue;
    const best=row.combat?combat.get(row.skill):advice.training.get(row.skill)?.find(a=>a.time>0&&Number.isFinite(a.time));
    if(best){row.best=best;row.time=best.time;}
  }
  const group=row=>row.time>0?0:row.capped?2:1;
  advice.nextLevels=rows.sort((a,b)=>group(a)-group(b)||(a.time??Infinity)-(b.time??Infinity)||collator.compare(a.node.name,b.node.name));
  return advice.nextLevels;
}

function wikiSaveNextLevelTable(save,advice,named,detail=false) {
  const rows=wikiSaveNextLevels(save,advice);
  const display=rows.map(({node,skill,level,xp,to,needed,capped,best,time,combat})=>{
    const next=capped?'Max level':to?numericCell(to):'—';
    const guide=combat?'<a href="/combat-simulator/">Combat Simulator</a>':
      payload.guides.skills[skill]?'<a href="'+escape(route('guide',{id:skill}))+'">Training guide</a>':'—';
    const p=best?.player?.input;
    const aux=p?[best.area,p.stance,p.weapon,p.slots.get(namespaced('Ammo')),p.spell,p.prayer,p.prayer2,p.food].filter(Boolean)
      .map(x=>named(x,false)).join(' · '):'';
    const armor=p?[...p.slots].filter(([id])=>!['Weapon','Ammo'].includes(bare(id))).map(([,item])=>named(item,false)):[];
    const method=best?named(best.node)+(aux?'<br><small>'+aux+'</small>':'')+
      (p?'<br><small>'+(armor.length?'Other equipped gear: '+armor.join(' · '):'No other gear needed for this estimate.')+'</small>':''):capped?'—':guide;
    return [named(node),...(detail?[level>0?numericCell(level):'—',Number.isFinite(xp)?trainingWholeXPCell(xp):'—']:[]),next,
      ...(detail?[needed!=null?trainingWholeXPCell(Math.ceil(needed)):'—']:[]),method,
      best?numericCell(needed/time):'—',
      best?sortValue(escape(dropEstimateTime(time)),time,true):capped?'—':to?'Not estimated':'Not in save'];
  });
  return '<h3>Quickest next levels</h3><p class="wiki-note">Every skill is listed. Estimated times use your saved XP. Combat compares tested, reachable fights with owned equipment and supplies; an unverified setup is not ranked. Farming and other state-dependent skills may have no estimate.</p>'+
    table(['Skill',...(detail?['Level','XP']:[]),'Next level',...(detail?['XP to next level']:[]),'Train on','Effective XP/s','Time'],display,true);
}
