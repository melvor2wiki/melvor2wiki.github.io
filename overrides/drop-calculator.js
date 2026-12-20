function dropRateLabels() {
  return {
    common:'Common loot chance (%)', rare:'Rare loot chance (%)', fish:'Fish catch chance (%)',
    specialFlat:'Flat Special Item Chance (percentage points)', specialRelative:'Increased Special Item Chance (%)',
    secondSpecial:'Second Special Item Chance (%)', itemRate:'Item drop chance (%)'
  };
}

function dropEstimateMethod(ref) {
  const {from: node,path,parent} = ref, [root] = path, d = node.data;
  if (node.type === 'SacrificialAnvilRewardMode') return null; // No single recipe interval applies to this mode.
  const low = parent?.MinQuantity ?? parent?.Quantity ?? (node.type === 'ItemUpgrade' ? d.QuantityPerUpgrade : 1);
  const high = parent?.MaxQuantity ?? low;
  if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || low < 0 || high < low || high === 0) return null;
  const {p: indexed,basis} = lootReference(ref);
  let p = indexed, name = basis || 'per action', roll = path.join('/'), trigger = roll;
  let min = null, max = null, success = 100, stages = 1, rate;
  const tableIndex = path.indexOf('ItemTables');
  if (node.type === 'Enemy' || node.type === 'Dungeon' || node.type === 'Item') {
    if (node.type === 'Item' && path[1] !== 'MelvorBase:Openable') return null;
    if (node.type !== 'Item' && tableIndex < 0 && !path.includes('FixedItems')) return null;
    name = {Enemy:'per kill',Dungeon:'per clear',Item:'per opening'}[node.type];
    trigger = name;
    roll = tableIndex >= 0 ? path.slice(0,tableIndex+2).join('/') :
      path.includes('DropTable') ? 'random' : path.slice(0,-1).join('/');
  } else if (node.type === 'ThievingRecipe') {
    const completion = root === 'CompletionDropTable';
    if (!completion && !['CommonDropTable','RareDropTable'].includes(root)) return null;
    trigger = completion ? 'completion' : 'stage';
    roll = root;
    stages = completion ? Math.max(1,d.Stages || 1) : 1;
    min = d.BaseInterval / 1000;
    success = null;
    if (!completion) {
      const common = root === 'CommonDropTable';
      rate = {field:common?'common':'rare', base:d[common?'BaseCommonLootChance':'BaseRareLootChance'],
        weight:lootWeightedChance(d[root],parent)};
    }
  } else if (node.type === 'FishingRecipe') {
    if (!['RandomProducts','SpecialProducts','JunkItem'].includes(root)) return null;
    name = 'per cast';
    trigger = name;
    roll = root === 'SpecialProducts' ? 'special catch' : 'main catch';
    if (root === 'JunkItem') p = 1 - (d.BaseFishChance ?? d.FishChance);
    if (root !== 'SpecialProducts') {
      const junk = root === 'JunkItem';
      rate = {field:'fish',base:d.BaseFishChance ?? d.FishChance,
        weight:junk ? 1 : lootWeightedChance(d[root],parent), invert:junk};
    }
    min = d.BaseMinInterval / 1000;
    max = d.BaseMaxInterval / 1000;
  } else if (node.type === 'MiningRecipe') {
    if (['BarItem','StoneItem','EssenceItem'].includes(root)) {
      name = root === 'BarItem' ? 'per completed rock' : 'per hit';
      min = root === 'BarItem' ? payload.guides?.skills?.Mining?.rankings?.find(row=>row.id===node.id)?.seconds : d.BaseInterval/1000;
      p = 0;
      rate = {field:'itemRate',base:0,weight:1};
    } else if (root !== 'Product' && root !== 'RandomProductsPerHit') return null;
    else if (root === 'Product') {
      name = 'per completed rock';
      min = payload.guides?.skills?.Mining?.rankings?.find(row => row.id === node.id)?.seconds ?? null;
    } else {
      name = 'per hit';
      min = d.BaseInterval / 1000;
    }
  } else if (node.type === 'WoodcuttingRecipe') {
    name = root === 'RandomProductsPerHit' ? 'per hit' : 'per completed cut';
    min = root === 'RandomProductsPerHit' ? d.BaseInterval / 1000 : actionTime(node) / 1000;
  } else if (node.type === 'CookingRecipe') {
    name = 'per cook';
    min = actionTime(node) / 1000;
    success = null;
  } else if (node.type === 'ArtisanRecipe' || node.type === 'FiremakingRecipe') {
    min = actionTime(node) / 1000;
  } else if (node.type === 'RanchingAnimal') {
    name = 'per production cycle';
    min = d.ProductInterval / 1000;
  } else if (node.type === 'ShopPurchase') {
    if (root !== 'Provides') return null;
    name = 'per purchase';
  } else if (node.type === 'ItemUpgrade') {
    if (root !== 'UpgradedItem') return null;
    name = 'per upgrade';
    p = 1;
  } else if (node.type === 'AgilityCourse') {
    if (!['CompletionRewards','TimedCompletionRewards'].includes(root)) return null;
    name = root === 'TimedCompletionRewards' ? 'per timed clear' : 'per clear';
    p = root === 'TimedCompletionRewards' ? d[root]?.[path[1]]?.Chance : 1;
  } else if (node.type === 'HuntingAnimal' || node.type === 'FarmingRecipe') {
    if (node.type === 'HuntingAnimal') {
      if (root === 'SurveyingProducts') return null;
      name = 'per successful hunt';
    } else {
      name = 'per harvest';
      min = d.BaseInterval / 1000;
    }
  }
  if (Number.isFinite(p) && !rate &&
      ((node.type === 'MiningRecipe' || node.type === 'WoodcuttingRecipe') && /^RandomProductsPer/.test(root) ||
        (node.type === 'FiremakingRecipe' || node.type === 'HuntingAnimal') && root === 'Products')) {
    rate = {field:'itemRate',base:p,weight:1};
  }
  if (!(p > 0 && p <= 1) && !(p === 0 && rate && (rate.field === 'fish' || node.type === 'MiningRecipe'))) return null;
  if (!['Enemy','Dungeon','Item','ThievingRecipe','FishingRecipe'].includes(node.type)) {
    trigger = name;
    roll = path.slice(0,-1).join('/');
  }
  const timed = root === 'TimedCompletionRewards' ? d[root][path[1]].TimeInMS : null;
  return {node,p,min:Number.isFinite(min) && min>0 ? min : null,max:Number.isFinite(max) && max>0 ? max : null,timed,
    success,stages,name,roll,trigger,low,high,rate,property:root,itemId:path.reduce((value,key)=>value?.[key],d),
    specialId:node.type === 'FishingRecipe' && root === 'SpecialProducts' ? parent?.Item : null,
    limit:node.type === 'ShopPurchase' ? d.DefaultBuyLimit : null};
}

function dropEstimateSources(refs) {
  const buckets = new Map(), seen = new Set();
  for (const ref of refs) {
    const key = ref.from.key + '/' + ref.path.join('/');
    if (seen.has(key)) continue;
    seen.add(key);
    const method = dropEstimateMethod(ref);
    if (!method) continue;
    const trigger = method.node.key + '/' + method.trigger;
    if (!buckets.has(trigger)) buckets.set(trigger,{...method,rolls:new Map()});
    const bucket = buckets.get(trigger);
    if (!bucket.rolls.has(method.roll)) bucket.rolls.set(method.roll,[]);
    bucket.rolls.get(method.roll).push({p:method.p,low:method.low,high:method.high,timed:method.timed,
      rate:method.rate,specialId:method.specialId});
  }
  const sources = [...buckets.values()].map(({rolls,...method}) => {
    method.rolls = [...rolls.values()];
    if (method.timed != null) {
      const entries = method.rolls.flat();
      method.tiers = method.node.data.TimedCompletionRewards.map(tier => ({
        time:tier.TimeInMS,
        rolls:entries.filter(row=>row.timed===tier.TimeInMS).map(row=>[row])
      })).sort((a,b)=>a.time-b.time);
      const first = method.tiers.find(tier=>tier.rolls.length);
      method.min = first.time/1000;
      method.rolls = first.rolls;
      method.p = method.rolls[0][0].p;
      return method;
    }
    method.p = dropRollChance(method.rolls);
    method.rates = Object.fromEntries(method.rolls.flat().flatMap(row => row.rate ? [[row.rate.field,row.rate.base]] : []));
    if (method.rolls.flat().some(row=>row.specialId)) Object.assign(method.rates,
      {specialFlat:0,specialRelative:0,secondSpecial:0});
    return method;
  });
  return sources.sort((a,b) => Number(a.p===0)-Number(b.p===0) || Number(a.p===1)-Number(b.p===1) ||
    collator.compare(a.node.name,b.node.name) || collator.compare(a.name,b.name));
}

function dropRollChance(rolls) {
  const probabilities = rolls.map(entries => Math.min(1,entries.reduce((sum,row) =>
    sum + row.p * (row.low ? 1 : row.high/(row.high+1)),0)));
  return probabilities.length === 1 ? probabilities[0] : -Math.expm1(
    probabilities.reduce((sum,p) => sum + Math.log1p(-p),0));
}

function dropAdjustedRolls(method, rates, modifierFor) {
  return method.rolls.map(entries => {
    const specialId = entries[0]?.specialId;
    if (specialId) {
      const products = (method.node.data.SpecialProducts || []).map(row=>{
        const {flat,relative,quantity}=modifierFor?.(row.Item)||
          {flat:rates.specialFlat,relative:rates.specialRelative,quantity:0};
        return {...row,chance:Math.min(1,Math.max(0,row.Chance*(1+relative)+flat)),
          quantity:Math.max(0,(row.Quantity??1)+Math.trunc(quantity))};
      }).sort((a,b)=>a.chance-b.chance);
      let remaining = 1, picked = 0, quantity = entries[0].low;
      for (const row of products) {
        if (row.Item === specialId) {
          if (row.quantity>0) picked += remaining*row.chance;
          quantity=row.quantity;
        }
        remaining *= 1-row.chance;
      }
      const secondTarget = rates.secondSpecial*picked;
      return [
        {p:picked*(1-secondTarget)+Math.max(0,1-remaining-picked)*secondTarget,low:quantity,high:quantity},
        {p:picked*secondTarget,low:2*quantity,high:2*quantity}
      ];
    }
    return entries.map(row=>{
      if (!row.rate) return row;
      const {field,weight,invert} = row.rate;
      const value = rates[field];
      return {...row,p:(invert ? 1-value : value)*weight};
    });
  });
}

function dropEstimateAttempts(probability, confidence) {
  if (probability === 1) return 1;
  if (!(probability > 0 && probability < 1)) return null;
  const target = Math.log1p(-confidence), miss = Math.log1p(-probability);
  const attempts = Math.ceil(target/miss);
  if (!Number.isSafeInteger(attempts)) return null;
  if (attempts>1 && (attempts-1)*miss<=target) return attempts-1;
  return attempts*miss<=target ? attempts : attempts+1;
}

function dropEstimateTime(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  if (seconds >= 86400) return number(seconds/86400) + ' d';
  if (seconds >= 3600) return number(seconds/3600) + ' h';
  if (seconds >= 60) return number(seconds/60) + ' min';
  return number(seconds) + ' s';
}

// The final bucket absorbs every outcome at or above the requested quantity.
function dropCombine(a, b, target) {
  const result = Array(target + 1).fill(0);
  for (let i = 0; i <= target; i++) {
    if (!a[i]) continue;
    for (let j = 0; j <= target; j++) {
      if (b[j]) result[Math.min(i+j,target)] += a[i]*b[j];
    }
  }
  return result;
}

function dropQuantityDistribution(rolls, target) {
  const identity = Array(target+1).fill(0);
  identity[0] = 1;
  return rolls.reduce((total, entries) => {
    const dist = Array(target+1).fill(0);
    dist[0] = Math.max(0,1-entries.reduce((sum,row)=>sum+row.p,0));
    for (const {p,low,high} of entries) {
      const each = p/(high-low+1);
      for (let i=low; i<Math.min(target,high+1); i++) dist[i] += each;
      if (high>=target) dist[target] += each*(high-Math.max(target,low)+1);
    }
    return dropCombine(total,dist,target);
  },identity);
}

function dropQuantityStats(rolls, target, success, probability, confidences) {
  if (target === 1) return {mean:1/probability, counts:confidences.map(c=>dropEstimateAttempts(probability,c))};
  const dist = dropQuantityDistribution(rolls,target).map(p=>p*success);
  dist[0] += 1-success;
  // Zero-item outcomes leave the remaining quantity unchanged.
  const mean = [0];
  for (let need = 1; need <= target; need++) {
    let before = 0;
    for (let i = 1; i < need; i++) before += dist[i]*mean[need-i];
    mean.push((1+before)/probability);
  }
  const powers = [dist];
  const state = Array(target+1).fill(0);
  state[0] = 1;
  const counts = confidences.map(confidence => {
    let index = powers.length-1;
    while (powers[index][target] < confidence && index < 52) {
      const step = powers[index];
      powers.push(dropCombine(step,step,target));
      index++;
    }
    if (powers[index][target] < confidence) return null;
    let count = 0;
    let incomplete = state;
    for (; index >= 0; index--) {
      const next = dropCombine(incomplete,powers[index],target);
      if (next[target] < confidence) {
        count += 2**index;
        incomplete = next;
      }
    }
    return count+1;
  });
  return {mean:mean[target],counts};
}

function dropClamp(value) {
  return Math.max(0,Math.min(1,value));
}

function dropSkillFor(node) {
  const [skill] = publicOwner(node);
  return bare(skill?.id || node.data.Requirements?.find(row=>bare(row.Type)==='Level')?.Data.Component?.Entity ||
    ({ThievingRecipe:'Thieving',FishingRecipe:'Fishing',MiningRecipe:'Mining',CookingRecipe:'Cooking',
      WoodcuttingRecipe:'Woodcutting',FiremakingRecipe:'Firemaking',FarmingRecipe:'Farming',
      HuntingAnimal:'Hunting',RanchingAnimal:'Ranching'})[node.type] || '');
}

function wikiSaveSetBonusRecords(equipped) {
  const ids = new Set(equipped.map(item=>item.id));
  return combatEquipmentSets(equipped).flatMap(set=>{
    const count = new Set(set.data.Items.filter(id=>ids.has(id))).size;
    return (set.data.Bonuses || []).filter(tier=>tier.ItemCount<=count)
      .map(tier=>({node:set,bonuses:tier.Modifiers}));
  });
}

function dropSkillContext(save,profile,skill,search=true) {
  const slots = new Map(save.toolbelts.get(skill) || []);
  const capFor = (node,name) => node?.data.Capabilities?.[namespaced(name)];
  const worn = [...save.equipment.slots.values()].map(row=>publicNode('Item',row.id)).filter(Boolean);
  const passives = [...(byType.get('ShopPurchase')||[]),...(byType.get('MasteryGuildBonus')||[]),
    ...[...profile.petIds].map(id=>publicNode('Pet',id)),...[...profile.nodes].map(id=>publicNode('AstrologyNode',id))]
    .filter(node=>node&&(node.type!=='ShopPurchase'||save.shop.get(node.id)>0)&&
      (node.type!=='MasteryGuildBonus'||profile.eligible(node,skill)))
    .map(node=>({node,bonuses:node.data.Bonuses||node.data.Provides?.Bonuses||node.data.Rewards?.Bonuses}));
  passives.push(...worn.filter(node=>!capFor(node,'Equipment')?.ConsumesOn?.length)
    .map(node=>({node,bonuses:capFor(node,'Equipment')?.Bonuses})));
  passives.push(...wikiSaveSetBonusRecords(worn));
  if (!search) return {slots,passives,capFor,profile};
  const slotNodes = (game.EntityConfig[namespaced(skill)]?.ToolbeltSlots || [])
    .map(row=>publicNode('ToolbeltSlot',row.Id)).filter(node=>node&&profile.eligible(node,skill));
  const stock = new Map(profile.stock);
  for (const entry of slots.values()) stock.set(entry.id,(stock.get(entry.id)||0)+Math.max(1,entry.quantity));
  const choices = [];
  for (const id of stock.keys()) {
    const item = publicNode('Item',id), cap = capFor(item,'Toolbelt');
    if (!cap || cap.ConsumesOn?.length || !profile.eligible(item,skill)) continue;
    choices.push({item,cap});
  }
  return {slots,slotNodes,choices,stock,passives,capFor,profile};
}

function dropSkillBonuses(node,skill,slots,context,temporary=[]) {
  const pos = {Recipe:node.id,Category:node.data.Category,Subcategory:node.data.Subcategory,Location:node.data.Location,
    RecipeType:node.data.RecipeType,Constellation:node.id};
  const aliases = {GlobalPercentXpGained:'PercentXPGained',GlobalFlatXpGained:'FlatXPGained',
    GlobalPercentActionInterval:'PercentInterval',GlobalFlatActionInterval:'FlatInterval'};
  const equipped = [...slots.values()].map(entry=>publicNode('Item',entry.id)).filter(Boolean);
  const records = context.passives.concat(temporary,wikiSaveSetBonusRecords(equipped),equipped.flatMap(item=>{
    const cap = context.capFor(item,'Toolbelt');
    return cap && !cap.ConsumesOn?.length ? [{node:item,bonuses:cap.Bonuses}] : [];
  }));
  const mods = [], omitted = new Set();
  for (const {node:source,bonuses} of records) {
    const component=Array.isArray(bonuses?.Component)?bonuses.Component:[];
    const global=Array.isArray(bonuses?.Global)?bonuses.Global:[];
    for (const m of [...component,...global]) {
      const scope=m.LocalContext||{};
      const name=m.Stat?.Name||m.StatGroup;
      if (!name||!Number.isFinite(m.Value)) continue;
      if (scope.Component?.Entity && bare(scope.Component.Entity)!==skill) continue;
      const mismatches = Object.entries(scope).filter(([key,value])=>value&&key!=='Component'&&key!=='Item'&&value!==pos[key]);
      if (mismatches.some(([key])=>Object.hasOwn(pos,key))) continue;
      const scaled = !m.Scaling ? 1 : bare(m.Scaling.Type)==='Level' && m.Scaling.Data?.Experience?.Entity
        ? context.profile.levelFor(m.Scaling.Data.Experience.Entity) : null;
      if (m.Condition||m.FromContext||scaled==null||mismatches.length) {
        omitted.add(aliases[name]||name);
        continue;
      }
      mods.push({name:aliases[name]||name,item:scope.Item,value:m.Value*scaled,source,mod:m});
    }
  }
  const values = (key,item) => mods.reduce((sum,m)=>sum+(m.name===key&&(!m.item||m.item===item)?m.value:0),0);
  values.mods = mods;
  values.omitted = omitted;
  return values;
}

function dropSkillModel(method,recipe,skill,level,values,overrides,xpFactor=0) {
  const node=method?.node||guideV2Node(recipe);
  const d=node.data, v=values||(()=>0);
  const timeMod=(ms,flat=v('FlatInterval'),percent=v('PercentInterval'))=>
    Math.max(.25,Math.floor((ms+flat)*(1+percent))/1000);
  const rates={...method?.rates};
  const property=method?.property;
  let seconds=method?.min&&!method.tiers ? (method.min+(method.max||method.min))/2 : recipe?.seconds;
  let success=1, xp=recipe?.xp, mining, eligibleRoll=true;
  if (skill==='Thieving') {
    const mods=Object.fromEntries(['FlatStealth','PercentStealth','FlatPerception','PercentPerception','FlatInterval',
      'PercentInterval','FlatStunInterval','PercentStunInterval','FlatStages','SkipStageChance','StunAvoidanceChance']
      .map(key=>[key,v(key)]));
    const model=thievingTiming(node,level,mods);
    const thieving=method?.trigger==='stage';
    const p=overrides.success == null ? model.chance : overrides.success;
    const duration=timeMod(d.BaseInterval)+(1-p)*(1-dropClamp(v('StunAvoidanceChance')))*
      Math.max(0,Math.floor((2000+v('FlatStunInterval'))*(1+v('PercentStunInterval'))))/1000;
    seconds=thieving ? duration : duration*model.wins/p;
    success=thieving ? p : 1;
    eligibleRoll=p>0;
    for (const [field,key] of [['common','PercentCommonLootChance'],['rare','PercentRareLootChance']]) {
      if (rates[field]!=null) rates[field]=dropClamp(rates[field]*(1+v(key)));
    }
  } else if (skill==='Mining') {
    const mods=Object.fromEntries(miningValueKeys().map(key=>[key,v(key)]));
    mining=miningCycle(node,mods);
    if (mining) {
      seconds=method?.name==='per hit' ? mining.interval : mining.active;
      xp=mining.xp;
    }
    if (rates.itemRate != null) {
      const key=({BarItem:'BarItemChance',StoneItem:'StoneItemChance',EssenceItem:'EssenceItemChance'})[property];
      if (key) rates.itemRate=dropClamp(v(key));
      else rates.itemRate=dropClamp((rates.itemRate+v('FlatOnHitItemChance',method.itemId))*(1+v('PercentOnHitItemChance',method.itemId)));
    }
  } else if (skill==='Fishing') {
    const interval=side=>timeMod(d['Base'+side+'Interval'],v('Flat'+side+'Interval')+v('FlatInterval'),
      v('Percent'+side+'Interval')+v('PercentInterval'));
    const min=interval('Min');
    seconds=(min+Math.max(min,interval('Max')))/2;
    if (rates.fish!=null) {
      const base=dropClamp((rates.fish+v('FlatFishChance'))*(1+v('IncreasedFishChance')));
      rates.fish=base+(1-base)*dropClamp(v('JunkRerollChance'));
    }
    if (rates.secondSpecial!=null) {
      rates.specialFlat=v('FlatSpecialProductChance',method.itemId);
      rates.specialRelative=v('IncreasedSpecialProductChance',method.itemId);
      rates.secondSpecial=dropClamp(v('SecondSpecialItemChance'));
    }
  } else if (skill==='Cooking') {
    success=overrides.success ?? moneySuccess({skill,n:node},level);
    if (seconds>0) seconds=timeMod(seconds*1000);
  } else if (node.type==='WoodcuttingRecipe' && method?.name==='per hit') {
    seconds=timeMod(d.BaseInterval);
  } else if (node.type==='FarmingRecipe' && seconds>0) {
    seconds=timeMod(seconds*1000);
  } else if (seconds>0 && ['WoodcuttingRecipe','ArtisanRecipe','FiremakingRecipe','AstrologyConstellation','HerbloreRecipe'].includes(node.type)) {
    const names=['FlatInterval','PercentInterval','FlatMaxHealth','PercentMaxHealth','DoubleDamageChance','InstantCutChance',
      'WeakSpotChance','SkipStepChance'];
    const modifiers=names.filter(name=>v(name)).map(name=>({Stat:{Name:name},Value:v(name)}));
    if (node.type==='HerbloreRecipe') {
      seconds=['Preparing','Heating','Stirring','Bottling'].reduce((sum,phase)=>
        sum+(phase==='Bottling'?10:1)*timeMod(d['Base'+phase+'Interval'],v('Flat'+phase+'Interval')+v('FlatInterval'),
          v('Percent'+phase+'Interval')+v('PercentInterval')),0);
    } else {
      const row=recipe||{id:node.id,type:node.type,seconds,xp:1,successChance:1};
      seconds=readerBoostedRate(row,level,skill,modifiers,true)?.seconds;
    }
  }
  if (node.type==='WoodcuttingRecipe' && rates.itemRate!=null && /^(?:RandomProductsPerHit|RandomProductsPerCut)$/.test(property)) {
    const trigger=property.endsWith('Hit')?'Hit':'Cut';
    rates.itemRate=dropClamp((rates.itemRate+v('FlatOn'+trigger+'ItemChance',method.itemId))*
      (1+v('PercentOn'+trigger+'ItemChance',method.itemId)));
  }
  if (xpFactor) {
    const gain=mining ? xp : Math.max(0,(xp+v('FlatXPGained'))*(1+v('PercentXPGained')));
    // Mining awards one XP gain per break. Shatter pays twice that XP on its break.
    const p=mining ? (1-mining.shatter)*dropClamp(gain/(1+mining.shatter)/xpFactor)+
      mining.shatter*dropClamp(2*gain/(1+mining.shatter)/xpFactor) : dropClamp(gain/xpFactor);
    return {p,seconds:success>0?seconds/success:null,xp:gain,node,rates,success};
  }
  Object.assign(rates,Object.fromEntries(Object.entries(overrides).filter(([name])=>name in rates)));
  let rolls=method.tiers ? method.tiers.find(tier=>seconds*1000<=tier.time)?.rolls : dropAdjustedRolls(method,rates);
  if (rates.secondSpecial!=null && values) {
    rolls=dropAdjustedRolls(method,rates,item=>({
      flat:overrides.specialFlat??v('FlatSpecialProductChance',item),
      relative:overrides.specialRelative??v('IncreasedSpecialProductChance',item),
      quantity:v('FlatSpecialProductQuantity',item)
    }));
  }
  const p=eligibleRoll && rolls ? dropRollChance(rolls)*success : 0;
  return {p,seconds,xp,node,rates,success};
}

function dropFishingSegments(method,recipe,level,slots,context,overrides,xpFactor,boosts) {
  const calculate=active=>dropSkillModel(method,recipe,'Fishing',level,
    dropSkillBonuses(method?.node||guideV2Node(recipe),'Fishing',slots,context,active),overrides,xpFactor);
  const segments=[];
  let previous=0;
  for (const end of [...new Set(boosts.map(boost=>boost.casts))].sort((a,b)=>a-b)) {
    segments.push({...calculate(boosts.filter(boost=>boost.casts>previous)),casts:end-previous});
    previous=end;
  }
  const unboosted=calculate([]);
  segments.push({...unboosted,casts:Infinity});
  return {...segments[0],segments,boosts};
}

function dropFishingTime(row,confidence) {
  let remaining=Math.log1p(-confidence),seconds=0,attempts=0;
  for(const segment of row.segments) {
    const miss=Math.log1p(-segment.p);
    if(miss<0) {
      const count=miss===-Infinity?1:Math.max(1,Math.ceil(remaining/miss));
      if(count<=segment.casts) return {seconds:seconds+count*segment.seconds,attempts:attempts+count};
      remaining-=miss*segment.casts;
    }
    if(!Number.isFinite(segment.casts))break;
    attempts+=segment.casts;
    seconds+=segment.casts*segment.seconds;
  }
  return {seconds:Infinity,attempts:null};
}

function dropEstimateSeconds(row,confidence) {
  if (!row || row.supply===false) return Infinity;
  if (row.segments) {
    const seconds=dropFishingTime(row,confidence).seconds;
    return Number.isFinite(seconds)&&seconds>0?seconds:Infinity;
  }
  const count=dropEstimateAttempts(row.p,confidence);
  return count!=null&&Number.isFinite(row.seconds)&&row.seconds>0?count*row.seconds:Infinity;
}

function dropSetupTimes(row) {
  return [.5,.9,.95,.99].map(confidence=>dropEstimateSeconds(row,confidence));
}

function dropCompareSetupTimes(a,b) {
  for (let i=0;i<a.length;i++) if (a[i]!==b[i]) return a[i]<b[i]?-1:1;
  return 0;
}

function dropChooseComparableSetup(baseline,candidates) {
  const base=dropSetupTimes(baseline);
  const hasBase=base.some(Number.isFinite);
  const rows=[...new Set([baseline,...candidates].filter(Boolean))]
    .map(row=>({row,times:dropSetupTimes(row)}))
    .filter(({times})=>times.some(Number.isFinite));
  // One recommended setup must never be slower than saved gear at any displayed confidence.
  // A tie keeps the saved setup, and crossing probability curves are not hidden.
  const comparable=rows.filter(({times})=>!hasBase||times.every((time,i)=>time<=base[i]));
  comparable.sort((a,b)=>dropCompareSetupTimes(a.times,b.times));
  const winner=comparable[0]?.row||null;
  if (winner===baseline&&rows.some(({times})=>times.some((time,i)=>time<base[i])&&times.some((time,i)=>time>base[i])))
    return {...baseline,dropTradeoff:true};
  return winner;
}

function dropSetupMatches(row,baseline) {
  if (!row||!baseline) return false;
  if (row===baseline) return true;
  if (row.player||baseline.player) {
    return Boolean(row.player&&baseline.player&&
      row.target?.node?.id===baseline.target?.node?.id&&
      row.target?.area?.id===baseline.target?.area?.id&&row.target?.kind===baseline.target?.kind&&
      combatBuildSignature(row.player)===combatBuildSignature(baseline.player));
  }
  if (row.node!==baseline.node||!row.slots||!baseline.slots||row.slots.size!==baseline.slots.size) return false;
  const boostIds=value=>(value.boosts||[]).map(boost=>[boost.slot,boost.node.id,boost.casts]).sort();
  return [...row.slots].every(([id,item])=>baseline.slots.get(id)?.id===item.id)&&
    JSON.stringify(boostIds(row))===JSON.stringify(boostIds(baseline));
}

function dropFishingBoosts(options,save,context) {
  const potionSlot=context.slotNodes.find(slot=>bare(slot.id)==='FishingPotion');
  const equipped=potionSlot&&context.slots.get(potionSlot.id);
  const byKind=[[],[]];
  for(const [id,count] of context.stock) {
    const node=publicNode('Item',id);
    if(!node||count<1||!context.profile.eligible(node,'Fishing'))continue;
    const bait=context.capFor(node,'FishingBait'), potion=context.capFor(node,'Toolbelt');
    if(bait)byKind[0].push({node,bonuses:bait.Bonuses,casts:count,slot:'Fishing bait'});
    const [consume]=potion?.ConsumesOn||[];
    if(potionSlot&&potion?.FitsInSlot===potionSlot.data.FitsType&&potion.ConsumesOn?.length===1&&
      bare(consume.Type)==='FishingFishRecipe'&&
      !['Chance','Recipe','Location','Subcategory','Product','IsJunk','Conditions'].some(key=>consume.Data?.[key]!=null))
      byKind[1].push({node,bonuses:potion.Bonuses,casts:count,slot:'Fishing potion'});
  }
  for(const [index,id] of [save.fishingBait,equipped?.id].entries())
    byKind[index]=options?[null,...byKind[index]]:[byKind[index].find(boost=>boost.node.id===namespaced(id||''))||null];
  return byKind[0].flatMap(bait=>byKind[1].map(potion=>[bait,potion].filter(Boolean)));
}

function dropSuppliesAvailable(node,profile,save) {
  const ingredients = moneyRecurringInputs(node);
  return ingredients && ingredients.every(row=>(profile.stock.get(row.Item)||0)>=row.Quantity) &&
    (node.data.Ingredients?.Currencies||[]).every(row=>{
      const id=bare(row.Currency);
      return (save.wallet.get(id)??(id==='GoldPieces'?save.gold:0))>=row.Quantity;
    });
}

function dropOwnedSkillSetups(method,recipes,skill,save,profile,overrides,xpFactor,{gateProfile=profile}={}) {
  const context=dropSkillContext(save,profile,skill), {slots:current,slotNodes,choices,stock}=context;
  const timedFishing=skill==='Fishing'&&Boolean(method);
  const savedBoosts=timedFishing?dropFishingBoosts(false,save,context)[0]:[];
  const level=profile.levelFor(skill), result=[], score=row=>row.seconds>0&&row.p>0?row.p/row.seconds:0;
  for (const recipe of recipes) {
    const node=method?.node||guideV2Node(recipe);
    if (!node || !(level>0) || (recipe?.level??0)>level) continue;
    const supply=dropSuppliesAvailable(node,profile,save);
    const eligible=gateProfile.eligible(node,skill);
    const evaluate=slots=>{
      const values=dropSkillBonuses(node,skill,slots,context);
      return {...dropSkillModel(method,recipe,skill,level,values,overrides,xpFactor),slots,supply};
    };
    const timed=(slots,boosts)=>({...dropFishingSegments(method,recipe,level,slots,context,overrides,xpFactor,boosts),slots,supply});
    const baseline=eligible?(timedFishing?timed(current,savedBoosts):evaluate(current)):null;
    let best=dropChooseComparableSetup(baseline,[]);
    const evaluated=[];
    if (supply) {
      // Keep the saved configuration as a candidate and test legal permanent tools in each unlocked slot.
      // Start each recipe from the same equipment, so its rate cannot depend on browsing order.
      let slots = new Map(current);
      const gates=completionRouteGates(node);
      const checksTools=gates.some(group=>group.some(g=>bare(g.Type)==='ToolbeltItemEquipped'));
      const passes=slots=>{
        if (eligible&&!checksTools) return true;
        if (!checksTools) return false;
        const toolbelts=new Map(save.toolbelts).set(skill,slots);
        return wikiSaveProfile({...save,toolbelts}).eligible(node,skill);
      };
      for (let pass=0;pass<2;pass++) for (const slot of slotNodes) {
        const key=slots.has(slot.id)||!slots.has(bare(slot.id))?slot.id:bare(slot.id);
        const same=slots.get(key);
        const tryItems=choices.filter(({cap,item})=>cap.FitsInSlot===slot.data.FitsType&&item.id!==same?.id);
        let preferred=passes(slots)?evaluate(slots):null;
        for (const {item} of tryItems) {
          const used=[...slots].reduce((sum,[other,entry])=>sum+
            (other!==key&&entry.id===item.id?Math.max(1,entry.quantity):0),0);
          if (used>=(stock.get(item.id)||0)) continue;
          const candidate=new Map(slots).set(key,{id:item.id,quantity:1});
          if (!passes(candidate)) continue;
          const row=evaluate(candidate);
          evaluated.push(row);
          if (!preferred||score(row)>score(preferred)) preferred=row;
        }
        if (preferred) slots=preferred.slots;
      }
      if (passes(slots)) {
        const winner=evaluate(slots);
        if(timedFishing) {
          const boosts=dropFishingBoosts(true,save,context);
          const setups=[...boosts.map(boost=>timed(slots,boost)),...(eligible?boosts.map(boost=>timed(current,boost)):[])];
          best=dropChooseComparableSetup(baseline,setups);
        } else best=dropChooseComparableSetup(baseline,[winner,...evaluated]);
      }
    }
    if (baseline||best) result.push({baseline,best,node});
  }
  return result;
}


function dropSavedCombatBuild(context) {
  const {save,levels,passives,tier}=context, slots=new Map();
  for (const [slot,row] of save.equipment.slots) {
    const item=publicNode('Item',row.id);
    if (combatEquipCap(item)) slots.set(namespaced(bare(slot)),item);
  }
  const weapon=slots.get(namespaced('Weapon')), cap=weapon?.data.Capabilities?.[namespaced('Weapon')];
  const stances=publicNode('WeaponType',cap?.Type)?.data.Stances||[];
  const eligible=stances.map(id=>publicNode('AttackStance',id)).filter(node=>node&&context.profile.eligible(node));
  const savedStance=eligible.find(node=>node.id===save.combatStances?.get(cap.Type));
  const stance=savedStance||eligible[0];
  if (!stance) return null;
  const [prayer,prayer2]=(save.combatPrayers||[]).map(id=>publicNode('Prayer',id)).filter(Boolean);
  const magic=publicNode('CombatStyle',stance.data.CombatStyle)?.data.UsesSpells;
  return combatPlannerBuild({levels,slots,equipment:[...slots.values()],weapon,stance,tier,passives,
    food:publicNode('Item',save.combatFood),spell:magic?publicNode('MagicSpell',save.magic[0]):null,
    imbuement:magic?publicNode('Imbuement',save.magic[1]):null,prayer,prayer2,
    assumedStance:!savedStance,assumedPrayers:!save.combatPrayers,
    simulateCrits:true,simulateDarkness:true,breakableArmourBenchmark:true});
}

function dropCombatTargets(method,skill) {
  const targets=combatPlannerTargets();
  if (method) return targets.filter(target=>target.node.id===method.node.id&&
    (method.node.type==='Dungeon'||target.area&&target.area.data.EnemiesDropLoot!==false));
  if (skill==='Slayer') return targets.filter(target=>target.kind==='slayer');
  // One entry per farmable enemy in the selector. A saved area is preferred when available.
  const enemies=targets.filter(target=>!target.kind&&target.area);
  return [...new Map(enemies.slice().reverse().map(target=>[target.node.id,target])).values()];
}

function dropCombatCandidate(entry,player,context,method,skill,xpFactor,trials) {
  if (!player||player.invalid.length||entry.incomplete) return null;
  const configuration={slots:player.input.slots,style:player.style,stock:context.stock};
  const allowed=node=>context.profile.eligible(node,null,configuration);
  if (entry.gates.some(node=>!allowed(node)) ||
      [...player.input.equipment,player.input.spell,player.input.imbuement,player.input.prayer,player.input.prayer2]
        .filter(Boolean).some(node=>!allowed(node))) return null;
  if (player.runes.some(row=>(context.stock.get(row.Item)||0)<row.Quantity)) return null;
  const points=player.input.prayer?.data.Cost?.Currency;
  const pointCost=[player.input.prayer,player.input.prayer2].reduce((sum,node)=>sum+(node?.data.Cost?.Quantity||0),0);
  if (pointCost>(context.save.wallet.get(bare(points||''))||0)) return null;
  const target=entry.fightTarget, result=combatPlannerRun(target,player,new Map(),trials);
  const rate=combatPlannerRate(result,player,skill);
  if (!(rate?.kills>0)) return null;
  const seconds=3600/rate.kills, xp=skill?rate.xp/rate.kills:null;
  const p=method ? method.p : -Math.expm1(-xp/xpFactor);
  if (!(p>0)) return null;
  const parts=(result.parts||[{row:result}]).map(({row})=>row);
  const advanced=[...new Set(parts.flatMap(row=>row.advanced||[]))];
  return {p,seconds,xp,player,target,node:target.node,advanced,deaths:parts.some(row=>row.deaths>0),
    sampled:parts.every(row=>row.trials>0)};
}

async function dropOwnedCombatSetups(targets,context,baseline,method,skill,xpFactor,progress,active) {
  const areas=new Map(idleData().areas.map(area=>[area.node.id,area]));
  const entries=targets.map(target=>combatOptimizeEncounter(target,context,areas)).filter(Boolean);
  const current=dropChooseComparableSetup(null,entries.map(entry=>dropCombatCandidate(entry,baseline,context,method,skill,xpFactor,96)));
  progress(current,'Searching owned combat gear…');
  if (!entries.length) return {baseline:current,best:null};
  const scoreDarkness=Math.max(0,...entries.map(({target})=>target.area?.data.Darkness||0));
  const {players}=await combatOptimizeBuilds(context,skill||null,message=>progress(current,message),active,
    {simulateCrits:true,simulateDarkness:true,breakableArmourBenchmark:true,scoreDarkness});
  if (!active()) return null;
  const ranked=[];
  for (const [i,player] of players.entries()) {
    if (!active()) return null;
    if (i%16===0) {
      progress(current,'Comparing combat rates…');
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    for (const entry of entries) {
      const row=dropCombatCandidate(entry,player,context,method,skill,xpFactor,0);
      if (row) ranked.push({row,entry});
    }
  }
  ranked.sort((a,b)=>dropCompareSetupTimes(dropSetupTimes(a.row),dropSetupTimes(b.row)));
  const modeled=ranked.filter(({row})=>!row.advanced.length).slice(0,6);
  const advanced=ranked.filter(({row})=>row.advanced.length).slice(0,6).map(({row})=>row);
  const sampled=modeled.map(({row,entry})=>dropCombatCandidate(entry,row.player,context,method,skill,xpFactor,96)).filter(Boolean);
  const candidates=[...sampled,...advanced];
  // Do not replace a tested death-free baseline with a riskier or untested benchmark.
  const comparable=current?.sampled&&!current.deaths?candidates.filter(row=>row.sampled&&!row.deaths):
    current?candidates:candidates.some(row=>row.sampled&&!row.deaths)?candidates.filter(row=>row.sampled&&!row.deaths):candidates;
  const best=dropChooseComparableSetup(current,comparable);
  return {baseline:current,best};
}

function dropEstimateMarkup(sources, {pet, guide=false} = {}) {
  const field=(name,label,min,max)=>'<label hidden>'+escape(label)+' <input type="number" inputmode="decimal" name="'+name+
    '" min="'+min+'" max="'+max+'" step="any" disabled></label>';
  const selector=(name,label,options,hidden=false)=>'<label'+(hidden?' hidden':'')+'>'+escape(label)+' <select name="'+name+'">'+options+'</select></label>';
  const itemSource=pet||guide ? '' : selector('source','Source',
    sources.map(({node,name},i)=>moneyOption(i,node.name+' · '+name,0)).join('')+
    moneyOption('custom','Custom rates',sources.length?0:'custom'));
  const petSource=guide ? selector('pet','Pet',dropXPPets().map((node,i)=>moneyOption(node.id,node.name,i===0?node.id:'')).join('')) : '';
  return '<form class="drop-estimate-form">'+itemSource+petSource+
    (pet||guide ? selector('action','Combat target','',true) : '')+
    '<fieldset class="drop-estimate-mode"><legend>Calculation mode</legend>'+
    '<label><input type="radio" name="dropMode" value="save" checked> Save</label>'+
    '<div data-drop-save>'+wikiSaveControls()+'</div>'+
    '<label><input type="radio" name="dropMode" value="manual"> Manual</label>'+
    '<div data-drop-manual hidden>'+
    '<p class="wiki-note">Enter your own values. These settings are used only in Manual mode.</p>'+
    '<div class="drop-estimate-fields">'+field('chance','Drop chance (%)',0,100)+
    field('success','Action success (%)',0,100)+field('xp','XP gained per roll',0,1000000000)+
    Object.entries(dropRateLabels()).map(([name,label])=>field(name,label,
      name==='specialFlat'||name==='specialRelative'?-100:0,name==='specialRelative'?100000:100)).join('')+
    '</div><button type="button" data-drop-reset hidden>Reset manual settings</button>'+
    '<p data-drop-no-manual hidden>No manual settings for this source.</p></div></fieldset></form><p class="drop-estimate-basis"></p><p class="drop-estimate-odds" aria-live="polite"></p>'+
    '<div class="drop-estimate-layout"><div class="drop-estimate-result" aria-live="polite"></div>'+
    '<aside class="drop-estimate-setup" aria-label="Best owned setup"></aside></div>';
}

function dropXPPets() {
  return (byType.get('Pet')||[]).filter(node=>bare(node.data.Trigger?.Type)==='ChancePerExperience'&&node.data.Trigger.Data.ScaleFactor>0)
    .sort((a,b)=>collator.compare(a.name,b.name));
}

function dropSetupLink(node,images) {
  if (!node) return '—';
  // Render embedded artwork only, never inventory-dependent image requests.
  const src=images&&privateWikiIcon(node,images);
  const artwork=typeof src==='string'&&/^data:image\/(?:png|webp|jpeg|gif);base64,[A-Za-z0-9+/=]+$/.test(src)?
    '<img class="icon" src="'+escape(src)+'" alt="">':'';
  return images?'<span class="drop-setup-value">'+artwork+link(node)+'</span>':link(node);
}

function dropSetupConfirmed(row,baseline,lockedLevel) {
  return dropSetupMatches(row,baseline)&&!lockedLevel&&!row.dropTradeoff&&!row.deaths&&
    !row.player?.input.assumedStance&&!row.player?.input.assumedPrayers;
}

function dropBestSetupMarkup(row, baseline, skill, profile, job, method, lockedLevel=0, images={}) {
  const heading='<p><strong>Best owned setup:</strong></p>';
  if (!profile) return heading+'<p>Import your save to compare gear you own.</p>';
  if (job) return heading+'<p role="status">'+escape(job)+'</p>';
  if (!row) return heading+'<p>No eligible setup found for this source.</p>';
  if (dropSetupConfirmed(row,baseline,lockedLevel))
    return '<p class="text-success"><strong>You already have the best setup equipped!</strong></p>';
  const data=[];
  const add=(label,node)=>{if (node) data.push([label,node]);};
  if (row.player) {
    const {input}=row.player;
    if (!method || row.node?.id!==method.node?.id) add('Target',row.node);
    add('Area',row.target.area);
    add('Stance',input.stance);
    for (const [id,item] of input.slots) add(publicNode('EquipmentSlot',id)?.name||human(id),item);
    add('Spell',input.spell);add('Imbuement',input.imbuement);
    add('Prayer',input.prayer);add('Second prayer',input.prayer2);add('Food',input.food);
  } else {
    if (!method || row.node?.id!==method.node?.id) add('Action',row.node);
    for (const [id,item] of row.slots) {
      if (row.boosts&&bare(id)==='FishingPotion') continue;
      if (baseline?.slots.get(id)?.id!==item.id) add(publicNode('ToolbeltSlot',id)?.name||human(id),publicNode('Item',item.id));
    }
    for(const boost of row.boosts||[]) add(boost.slot,boost.node);
  }
  const same=dropSetupMatches(row,baseline);
  return heading+(same?'<p>Keep your saved setup for this estimate.</p>':'')+
    (!same&&data.length?'<dl>'+data.map(([slot,item])=>'<dt>'+escape(slot)+':</dt><dd>'+dropSetupLink(item,images)+'</dd>').join('')+'</dl>':'')+
    (row.dropTradeoff?'<p class="wiki-note">Some alternatives are faster at individual confidence targets, but none improves every displayed target. Showing your saved setup.</p>':'')+
    (row.player?'<p class="wiki-note">'+
      (row.advanced.length?'Combat benchmark. Unmodeled effects include '+escape(row.advanced.join(', '))+'. ':
        'Seeded Combat Planner trials include respawn. ')+
      (row.deaths?'Deaths occurred in the trials. Restart time is excluded. ':'')+
      (baseline?.deaths&&row.sampled&&!row.deaths?'Preferred a setup with no sampled deaths. ':'')+
      (method?'Combat loot bonuses can double stack size. The first-drop chance uses the base loot tables. ':
        'Combat pet chances per encounter are approximated from modeled XP. ')+
      'Food, ammunition, runes and prayer-point replenishment are excluded.</p>'+
      '<p><a href="'+escape(route('save',{view:'combat',q:row.node.name}))+'">Open Combat Planner</a></p>':
      '<p class="wiki-note">'+(row.segments?'Compares all four confidence targets. Bait and potions use saved stock, with one unit budgeted per cast. Ordinary casts.':
        'Compares supported bonuses on owned permanent tools. Replenishment and conditional effects are excluded.')+
      (skill==='Thieving'?' Bring food for failures. Same-area pickpockets are excluded.':'')+'</p>');
}

function dropEstimateBind(sources, {pet,guide=false} = {}) {
  const section=main.querySelector('#drop-calculator');
  const form=section.querySelector('form'), result=section.querySelector('.drop-estimate-result');
  const basis=section.querySelector('.drop-estimate-basis'), panel=section.querySelector('.drop-estimate-setup');
  const odds=section.querySelector('.drop-estimate-odds');
  const manual = form.querySelector('[data-drop-manual]');
  const reset = form.querySelector('[data-drop-reset]');
  const savePanel = form.querySelector('[data-drop-save]'), noManual=form.querySelector('[data-drop-no-manual]');
  const mode=form.elements.namedItem('dropMode');
  const source=form.elements.namedItem('source'), petSelect=form.elements.namedItem('pet'), action=form.elements.namedItem('action');
  const names=['chance','success','xp',...Object.keys(dropRateLabels())];
  const fields=Object.fromEntries(names.map(name=>[name,form.elements.namedItem(name)]));
  const confidences=[.5,.9,.95,.99], edits=new Map();
  let save,profile,combatContext,combatBuild,run=0;
  const setupImages={};
  let setupImagesStarted=false;
  let method,skill,xpFactor,currentPet,baseline,best,job,usingCombat,lockedLevel,controlsBound=false;

  function setDefault(name,value,visible) {
    const field=fields[name];
    field.parentElement.hidden=!visible;
    field.disabled=mode.value!=='manual'||!visible;
    const entry=mode.value==='manual'&&edits.has(name)?edits.get(name)*(name==='xp'?1:100):value;
    const desired=Number.isFinite(entry)?String(Number(entry.toPrecision(10))):'';
    if (field.value!==desired&&field!==document.activeElement) field.value=desired;
  }

  function render() {
    const enabled=mode.value==='manual';
    const xp=enabled?edits.get('xp'):null;
    const p=currentPet ? (xp!=null ? dropClamp(xp/xpFactor) : baseline?.p) :
      method ? baseline?.p ?? (method.tiers ? null : method.p) : enabled?dropClamp((edits.get('chance')??0)*(edits.get('success')??1)):null;
    const shownProbability=p>0;
    const rollLabel=currentPet ? usingCombat&&baseline?.target&&xp==null ? (baseline.target.kind==='slayer'?'Slayer kills':'Kills') : 'XP gains' :
      ({Enemy:'Kills',Dungeon:'Clears',AgilityCourse:'Clears',Item:'Openings',ShopPurchase:'Purchases',
        ItemUpgrade:'Upgrades',FarmingRecipe:'Harvests',RanchingAnimal:'Production cycles'})[method?.node.type] ||
      (method?.trigger==='completion'?'Completed targets':'Attempts');
    const timeSet=(row,confidence)=>currentPet&&xp!=null?'—':dropEstimateTime(dropEstimateSeconds(row,confidence));
    const rows=confidences.map(c=>{
      const count=baseline?.segments?dropFishingTime(baseline,c).attempts:dropEstimateAttempts(p,c);
      return [Math.round(c*100)+'%',shownProbability ? (count==null?'Beyond calculation range':number(count)) : '—',
        timeSet(baseline,c),timeSet(best,c)];
    });
    const label=currentPet ? 'Chance per '+(usingCombat&&baseline?.target&&xp==null ?
      baseline.target.kind==='slayer'?'Slayer kill':'kill':'XP gain') :
      'Chance '+(method?.trigger==='stage'?'per attempt':method?.name||'per attempt');
    let note='';
    if(!shownProbability) {
      if (mode.value==='save'&&!profile&&currentPet) note='Import a save to calculate from your character, or select Manual to enter XP.';
      else if (enabled&&currentPet&&!baseline) note='Enter the XP awarded by one eligible gain to calculate its odds.';
      else if (!method&&!currentPet&&!enabled) note='Select a known source for automatic rates, or use Manual for custom odds.';
      else if (!method&&!currentPet&&!edits.has('chance')) note='Enter the final chance of receiving the item in one attempt.';
      else if(method?.tiers&&!baseline?.seconds) note='The reward tier depends on clear time. A verified clear-time model is unavailable.';
      else if(currentPet&&p==null) note='A timed XP model is unavailable for this action.';
      else note='With these rates the item cannot drop.';
    }
    if ([...Object.values(fields)].some(field=>!field.disabled&&!field.validity.valid)) {
      odds.textContent='';
      result.innerHTML='<p>Check the input values.</p>';
      return;
    }
    odds.innerHTML=shownProbability?escape(label)+(baseline?.segments?.length>1?' with starting setup':'')+' <strong>'+publicChanceDisplay(p)+'</strong>':
      escape(note);
    result.innerHTML=formatV2OriginalTable(
      [currentPet?'Chance to unlock':'Chance of first drop',rollLabel,...(lockedLevel?['Saved gear at unlock','Best gear at unlock']:['Est. time','Best est. time'])],rows)+
      '<p class="wiki-note">'+(baseline?.segments?.length>1?'Counts include the switch back to base odds after consumables run out.':
        'Counts are the minimum independent rolls for each chance.')+
      (best&&baseline&&Math.abs(best.p-baseline.p)>1e-10?' Best times use that setup’s own probability.':'')+
      (baseline?.sampled===false?' Current combat time is a benchmark.':'')+
      (baseline?.deaths?' Current trials include deaths and exclude time to restart.':'')+
      (baseline&&baseline.supply===false?' The saved bank cannot fund this action.':'')+
      (currentPet&&xp!=null?' Timed estimates use modeled XP. Clear the manual XP field to restore them.':'')+
      (!job&&dropSetupConfirmed(best,baseline,lockedLevel)?' Best among evaluated comparable setups, not an exhaustive guarantee.'+
        (best.player?(best.advanced.length?' Unmodeled effects include '+escape(best.advanced.join(', '))+'.':'')+
          ' Food, ammunition, runes and prayer-point replenishment are excluded.':' Replenishment and conditional effects are excluded.'):'')+'</p>';
    panel.innerHTML=dropBestSetupMarkup(best,baseline,skill,profile,job,method,lockedLevel,setupImages);
    if (profile&&!setupImagesStarted&&location.protocol!=='file:') {
      setupImagesStarted=true;
      // The exact same two public bundles are requested regardless of owned gear.
      Promise.allSettled([import('./combat-icons.js'),import('./guide-icons.js')]).then(modules=>{
        for (const module of modules) if(module.status==='fulfilled') Object.assign(setupImages,module.value.default);
        if (section.isConnected) render();
      });
    }
  }

  function loadInputs() {
    const manualXP=currentPet&&!usingCombat;
    setDefault('xp',baseline?.xp,Boolean(manualXP || currentPet&&!baseline));
    setDefault('chance',null,!method&&!currentPet);
    setDefault('success',!method?100:100*(baseline?.success??1),!currentPet&&(!method||method.success==null&&method.trigger!=='completion'));
    for (const name of Object.keys(dropRateLabels())) {
      setDefault(name,100*(baseline?.rates?.[name]??method?.rates?.[name]),name in (method?.rates||{}));
    }
    const isManual=mode.value==='manual';
    savePanel.hidden=isManual;
    manual.hidden=!isManual;
    noManual.hidden=Object.values(fields).some(field=>!field.parentElement.hidden);
    reset.hidden=!edits.size;
  }

  function refresh() {
    const current=++run;
    const active=()=>current===run&&section.isConnected;
    currentPet=petSelect ? publicNode('Pet',petSelect.value) : pet;
    xpFactor=currentPet?.data.Trigger?.Data?.ScaleFactor||0;
    method=source&&source.value!=='custom'?sources[Number(source.value)]:null;
    skill=currentPet ? bare(currentPet.data.Trigger?.Data?.Component?.Entity||'') : method ? dropSkillFor(method.node) : '';
    usingCombat=['Enemy','Dungeon'].includes(method?.node.type)||
      Boolean(currentPet&&['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer'].includes(skill));
    const rates=mode.value==='manual'?Object.fromEntries([...edits].filter(([name])=>name!=='xp')):{};
    let detail=method ? 'Source '+link(method.node,true)+'.' : currentPet ?
      'Each eligible XP gain rolls at XP divided by '+number(xpFactor)+'.' :
      'Custom rates use the item chance after loot-table activation.';
    baseline=best=null;
    lockedLevel=0;
    job='';
    if (action) action.parentElement.hidden=!(profile&&usingCombat);
    if (!usingCombat&&method) {
      const level=profile?.levelFor(skill)||Math.max(1,guideV2Level(method.node,skill));
      baseline=dropSkillModel(method,null,skill,level,null,rates);
      if (profile && skill) {
        let [row]=dropOwnedSkillSetups(method,[null],skill,save,profile,rates,0);
        if (!row&&skill==='Fishing') {
          const needed=Math.max(guideV2Level(method.node,skill),guideV2Level(publicNode('FishingLocation',method.node.data.Location),skill));
          if (level<needed&&needed<=99) {
            const forecast={...save,skills:new Map(save.skills).set(skill,trainingXP(needed))};
            const atUnlock=wikiSaveProfile(forecast);
            if(atUnlock.eligible(method.node,skill)) {
              [row]=dropOwnedSkillSetups(method,[null],skill,forecast,profile,rates,0,{gateProfile:atUnlock});
              lockedLevel=needed;
              detail+=' Requires Fishing '+number(needed)+' (your level: '+number(level)+'). Times start once unlocked and use gear you already own.';
            }
          }
        }
        baseline=row?.baseline||{...baseline,seconds:null};
        best=row?.best||null;
        if (baseline.supply===false) baseline={...baseline,seconds:null};
        if (!row) detail+=' Your save does not verify all requirements for this source.';
      } else if (baseline.seconds>0) detail+=' Uses base timing'+(method.success==null?' at the source’s unlock level.':'.');
    } else if (currentPet&&profile&&!usingCombat) {
      const recipes=readerCandidates(skill).filter(row=>row.level<=profile.levelFor(skill));
      const rows=dropOwnedSkillSetups(null,recipes,skill,save,profile,{},xpFactor);
      const usable=row=>row?.seconds>0&&row.p>0&&row.supply;
      const original=rows.filter(row=>usable(row.baseline));
      const activeRecipe=original.find(({node})=>String(save.activeAction).toLowerCase()===node.name.toLowerCase()||
        node.id===namespaced(save.activeAction));
      baseline=activeRecipe?.baseline||dropChooseComparableSetup(null,original.map(row=>row.baseline));
      best=dropChooseComparableSetup(baseline,rows.map(row=>row.best).filter(usable));
      if (baseline) detail+=' Current setup modeled at '+link(baseline.node)+'.';
    } else if (usingCombat&&profile) {
      if (!combatContext) {
        combatContext=combatOwnedContext(save);
        combatBuild=dropSavedCombatBuild(combatContext);
      }
      let targets=dropCombatTargets(method,skill);
      if (action) {
        const old=action.value;
        const eligible=target=>profile.eligible(target.node,null,{deferLoadout:true})&&
          (!target.area||profile.eligible(target.area,null,{deferLoadout:true}));
        targets=targets.filter(eligible).sort((a,b)=>collator.compare(a.node.name,b.node.name));
        const activeTarget=targets.find(target=>target.node.name===save.activeAction)?.node.id;
        const selected=targets.some(target=>target.node.id===old)?old:activeTarget||
          targets.find(target=>bare(target.node.id)==='Golbin')?.node.id||targets[0]?.node.id;
        action.innerHTML=targets.map(target=>moneyOption(target.node.id,target.node.name,selected)).join('');
        targets=targets.filter(target=>target.node.id===action.value);
      }
      if (combatBuild) {
        detail+=' Current time uses your saved combat setup.'+
          (combatBuild.input?.assumedStance?' Stance unavailable in the save. Uses '+dropSetupLink(combatBuild.input.stance)+'.':'')+
          (combatBuild.input?.assumedPrayers?' Prayer slots unavailable in the save. Uses no prayers.':'');
      }
      if (currentPet) detail+=' Combat XP is modeled per encounter.';
      job='Reading saved combat setup…';
      dropOwnedCombatSetups(targets,combatContext,combatBuild,method,currentPet?skill:'',xpFactor,(current,message)=>{
        if (!active()) return;
        baseline=current;
        job=message;
        loadInputs();
        render();
      },active).then(comparison=>{
        if (!active()||!comparison) return;
        ({baseline,best}=comparison);
        job='';
        loadInputs();
        render();
      }).catch(()=>{
        if (!active()) return;
        job='Could not compare combat setups for this source.';
        render();
      });
    }
    if (currentPet&&profile?.petIds.has(currentPet.id)) detail+=' This pet is already unlocked in your save.';
    if (profile && (method || currentPet)) detail+=' Using supported bonuses from your save.'+
      (mode.value==='manual'&&edits.size?' Manual settings are active.':'');
    if (skill==='Fishing'&&method?.rates?.secondSpecial!=null&&baseline?.rates) {
      const {specialFlat, specialRelative, secondSpecial} = baseline.rates;
      const pct = value => number(100*(value||0));
      detail+=' <span class="drop-fishing-rates">Increased Special Item Chance: <strong>'+pct(specialRelative)+
        '%</strong> · Flat Special Item Chance: '+pct(specialFlat)+' pp · Second Special Item Chance: '+pct(secondSpecial)+'%</span>';
    }
    basis.innerHTML=detail;
    loadInputs();
    render();
  }

  source?.addEventListener('change',()=>{edits.clear();if(source.value==='custom')mode.value='manual';refresh();connectControls();});
  form.addEventListener('change',event=>{if(event.target.name==='dropMode')refresh();});
  petSelect?.addEventListener('change',()=>{edits.clear();refresh();connectControls();});
  action?.addEventListener('change',()=>{edits.delete('xp');refresh();});
  form.addEventListener('input',event=>{
    const {name,value}=event.target;
    if (mode.value!=='manual'||!names.includes(name)||event.target.disabled) return;
    if (value==='') edits.delete(name);
    else edits.set(name,Number(value)/(name==='xp'?1:100));
    if (name==='xp'||usingCombat||!method) render();
    else refresh();
  });
  reset.addEventListener('click',()=>{edits.clear();refresh();});
  form.addEventListener('submit',event=>event.preventDefault());

  function connectControls(){
    if(controlsBound||!section.isConnected)return;
    controlsBound=true;
    wikiBindSaveControls(section,localSave=>{
      if (save!==localSave && localSave) { edits.clear(); mode.value='save'; }
      save=localSave;
      profile=save?wikiSaveProfile(save):null;
      combatContext=combatBuild=null;
      refresh();
    });
  }
  refresh();
  wikiLocalSaveStart();
  dropEstimateBind.observer?.disconnect();
  if(typeof IntersectionObserver==='function'){
    const observer=new IntersectionObserver(entries=>{
      if(!section.isConnected||entries.some(entry=>entry.isIntersecting)){
        observer.disconnect();
        connectControls();
      }
    },{rootMargin:'700px'});
    dropEstimateBind.observer=observer;
    observer.observe(section);
  }else connectControls();
  section.addEventListener('focusin',connectControls,{once:true});
}
