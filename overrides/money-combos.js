function moneyOpenValue(id) {
  moneyOpenValue.cache ||= new Map();
  if(moneyOpenValue.cache.has(id))return moneyOpenValue.cache.get(id);
  const open=publicNode('Item',id)?.data.Capabilities?.['MelvorBase:Openable'];
  const sale=moneyQuote(id);
  const fixed=(open?.AlwaysDrops||[]).reduce((sum,x)=>sum+moneyAverage(x)*
    (bare(x.Currency)==='GoldPieces'?1:moneyQuote(x.Item)),0);
  const value=open?Math.max(sale,fixed+moneyWeighted(open.DropTable)):sale;
  moneyOpenValue.cache.set(id,value);
  return value;
}
function moneyCombinationCycle(entry,level,gear,base,allowPriority=true,sidePrice=moneyOpenValue) {
  const d=entry.n.data,skill=entry.skill,mods=gear.flatMap(x=>x.mods);
  const value=(name,item)=>mods.reduce((sum,m)=>sum+((m.Stat?.Name||m.StatGroup)===name&&(!m.LocalContext?.Item||m.LocalContext.Item===item)?m.Value:0),0);
  const globalPercent=value('GlobalPercentActionInterval');
  const clamp=x=>Math.min(1,Math.max(0,x)), twice=1+clamp(value('DoublingChance'));
  let gp=base.gp, seconds=base.actionSeconds, attempts=1, inputs=base.inputs||[], cash=base.cash, priority, stockSightings;
  if(skill==='Fishing'){
    const interval=(key)=>Math.max(250,Math.floor((d['Base'+key+'Interval']+value('Flat'+key+'Interval')+
      value('FlatInterval')+value('GlobalFlatActionInterval'))*(1+value('Percent'+key+'Interval')+value('PercentInterval')+globalPercent)));
    seconds=(interval('Min')+Math.max(interval('Min'),interval('Max')))/2000;
    const p=clamp((d.FishChance+value('FlatFishChance'))*(1+value('IncreasedFishChance')));
    const fish=p+(1-p)*clamp(value('JunkRerollChance'));
    const ordinary=fish*moneyWeighted(d.RandomProducts,0,sidePrice)+(1-fish)*sidePrice(d.JunkItem);
    let catchValue=ordinary;
    const location=publicNode('FishingLocation',d.Location);
    const unlocks=location?.data.PriorityRequirements;
    if(allowPriority&&unlocks?.length){
      const total=d.RandomProducts.reduce((sum,x)=>sum+x.Weight,0);
      for(const x of d.RandomProducts){
        const priorityRoll=p*x.Weight/total;
        const withPriority=priorityRoll*moneyAverage(x)*sidePrice(x.Item)+(1-priorityRoll)*ordinary;
        if(withPriority>catchValue){
          catchValue=withPriority;
          priority={item:x.Item,unlocks,location};
        }
      }
    }
    gp=twice*catchValue;
    let remaining=1, specialValue=0;
    const specials=(d.SpecialProducts||[]).map(x=>({
      gp:Math.max(0,(x.Quantity??1)+Math.trunc(value('FlatSpecialProductQuantity',x.Item)))*sidePrice(x.Item),
      p:clamp(x.Chance*(1+value('IncreasedSpecialProductChance',x.Item))+value('FlatSpecialProductChance',x.Item))
    })).sort((a,b)=>a.p-b.p);
    for(const x of specials){specialValue+=remaining*x.p*x.gp;remaining*=1-x.p;}
    gp+=twice*specialValue*(1+(1-remaining)*clamp(value('SecondSpecialItemChance')));
  }else if(skill==='Mining'){
    const miningMods=Object.fromEntries(miningValueKeys().map(key=>[key,value(key)]));
    miningMods.PercentInterval+=globalPercent;
    miningMods.FlatInterval+=value('GlobalFlatActionInterval');
    const mining=miningCycle(entry.n,miningMods);
    if(!mining)return null;
    attempts=mining.swings;
    seconds=mining.active;
    const sightings=moneySightingsInput(entry.n,mining);
    if(sightings){
      if(base.sightings){
        cash+=(attempts-base.sightings.quantity)*moneyQuote(sightings.item.id);
        stockSightings={...base.sightings,quantity:attempts,interval:mining.interval};
      }else{
        const log=inputs.find(input=>input.path.id===sightings.item.id);
        if(!log)return null;
        cash+=(attempts-log.qty)*log.path.cash;
        inputs=inputs.map(input=>input===log?{...input,qty:attempts}:input);
      }
    }
    gp=mining.quantity*sidePrice(d.Product.Item);
    if(d.BarItem)gp+=twice*clamp(value('BarItemChance'))*moneyQuote(d.BarItem);
    for(const x of d.RandomProductsPerHit||[]){
      const pHit=clamp((x.Chance+value('FlatOnHitItemChance',x.Item))*(1+value('PercentOnHitItemChance',x.Item)));
      const quantity=Math.max(0,moneyAverage(x)+Math.trunc(value('FlatOnHitItemQuantity',x.Item)));
      gp+=attempts*twice*pHit*quantity*sidePrice(x.Item);
    }
    const config=game.EntityConfig['MelvorBase:Mining'];
    for(const [key,stat] of [['StoneItems','StoneItemChance'],['EssenceItems','EssenceItemChance']]){
      const list=config?.[key]||[];
      gp+=attempts*twice*clamp(value(stat))*list.reduce((sum,x)=>sum+moneyQuote(typeof x==='string'?x:x.Id),0);
    }
  }else if(entry.n.type==='ArtisanRecipe'){
    const costing=1-clamp(value('PreservationChance')), discount=1+value('PercentIngredientCost');
    inputs=base.inputs.map(x=>({...x,qty:Math.max(1,Math.trunc(x.qty*discount))*costing}));
    cash=(d.Ingredients?.Currencies||[]).reduce((sum,x)=>sum+Math.max(1,Math.trunc(x.Quantity*discount))*costing,0)+inputs.reduce((sum,x)=>sum+x.qty*x.path.cash,0);
    const count=Math.max(1,d.Steps),skip=clamp(value('SkipStepChance')),expected=[0];
    for(let i=1;i<=count;i++)expected[i]=1+(1-skip)*expected[i-1]+skip*expected[Math.max(0,i-2)];
    seconds=expected[count]*Math.max(250,Math.floor(d.BaseInterval*(1+value('PercentInterval')+globalPercent)+
      value('FlatInterval')+value('GlobalFlatActionInterval')))/1000;
    gp=(d.Products||[]).reduce((sum,x)=>sum+Math.max(1,Math.trunc((x.Quantity+value('FlatProductQuantity',x.Item))*(1+value('PercentProductQuantity',x.Item))))*(x.Chance??1)*sidePrice(x.Item),0)*twice;
  }else if(skill==='Woodcutting'){
    const r={type:entry.n.type,id:entry.n.id,xp:1,seconds,successChance:1};
    const timing=mods.filter(m=>/Interval|MaxHealth|DoubleDamageChance|InstantCutChance|WeakSpotChance/.test(m.Stat?.Name||m.StatGroup));
    const rps=readerBoostedRate(r,level,skill,timing);
    if(rps>0)seconds=1/rps;
    gp=d.Product?twice*Math.max(0,d.Product.Quantity+Math.trunc(value('FlatProductQuantity')))*sidePrice(d.Product.Item):0;
    const interval=Math.max(.001,(d.BaseInterval*(1+globalPercent+value('PercentInterval'))+value('FlatInterval')+value('GlobalFlatActionInterval'))/1000);
    for(const [rows,hits,trigger] of [[d.RandomProductsPerHit,seconds/interval,'Hit'],[d.RandomProductsPerCut,1,'Cut']])
      for(const x of rows||[]){
        const p=clamp((x.Chance+value('FlatOn'+trigger+'ItemChance',x.Item))*(1+value('PercentOn'+trigger+'ItemChance',x.Item)));
        const quantity=Math.max(0,moneyAverage(x)+Math.trunc(value('FlatOn'+trigger+'ItemQuantity',x.Item)));
        gp+=twice*hits*p*quantity*sidePrice(x.Item);
      }
  }else return null;
  let supply=inputs.reduce((sum,x)=>sum+x.qty*x.path.seconds,0);
  const consumables=[];
  for(const item of gear){
    if(!item.consumable)continue;
    const qty=attempts;
    supply+=qty*item.consumable.seconds;
    cash+=qty*item.consumable.cash;
    consumables.push({qty,path:item.consumable});
  }
  const routeInputs=[...inputs,...consumables], byproducts=moneyInputByproducts(routeInputs,sidePrice);
  return {gp:gp+byproducts,byproducts,seconds:seconds+supply,cash,actionSeconds:seconds,inputs:routeInputs,priority,sightings:stockSightings};
}
function moneyBoosterSlots(skill,level) {
  const slotTypes=new Map();
  for(const slotId of game.EntityConfig[skill.id]?.ToolbeltSlots||[]){
    const slot=publicNode('ToolbeltSlot',slotId.Id);
    if(!slot||!moneyEligible(slot,level))continue;
    const type=slot.data.FitsType;
    slotTypes.set(type,(slotTypes.get(type)||0)+1);
  }
  return slotTypes;
}
function moneyPassiveBooster(node,level) {
  if(node.type==='AstrologyNode'){
    const parent=astrologyNodeParent(node);
    return Boolean(parent&&moneyEligible(parent,level));
  }
  return node.type==='Pet'||node.type==='MasteryGuildBonus'||node.type==='ShopPurchase'&&node.data.DefaultBuyLimit===1;
}
function moneyBoosterGroups(choices,slotTypes) {
  const groups=new Map();
  for(const choice of choices){
    if(!groups.has(choice.group))groups.set(choice.group,[]);
    groups.get(choice.group).push(choice);
  }
  return [...groups].flatMap(([key,items])=>Array.from({length:slotTypes.get(key)||1},()=>items));
}
function moneyCombinationGroups(entry,level,source) {
  const skill=publicNode('Skill',entry.skill);
  if(!skill)return [];
  const slotTypes=moneyBoosterSlots(skill,level), choices=[];
  const eligible=/^(?:DoublingChance|FlatFishChance|IncreasedFishChance|JunkRerollChance|SecondSpecialItemChance|(?:Flat|Increased)SpecialProductChance|FlatSpecialProductQuantity|(?:Flat|Percent)(?:Min|Max)?Interval|Global(?:Flat|Percent)ActionInterval|FlatMinimumProspecting|PercentIncreaseRockBreakChance|(?:Flat|Percent)On(?:Hit|Cut)ItemChance|FlatOn(?:Hit|Cut)ItemQuantity|AdditionalProductQuantityChance|ShatterChance|BarItemChance|StoneItemChance|EssenceItemChance|(?:Flat|Percent)ProductQuantity|PreservationChance|PercentIngredientCost|SkipStepChance|DoubleDamageChance|InstantCutChance|WeakSpotChance|(?:Flat|Percent)MaxHealth)$/;
  for(const {node,mods} of readerBoosterPool(skill)){
    if(!moneyEligible(node,level))continue;
    const cap=node.data.Capabilities?.['MelvorBase:Toolbelt'];
    let group=cap?.FitsInSlot;
    if(!slotTypes.has(group)){
      if(!moneyPassiveBooster(node,level))continue;
      group=node.key;
    }
    let consumable;
    if(cap?.ConsumesOn?.length){
      const t=cap.ConsumesOn[0];
      if(entry.skill!=='Fishing'||cap.ConsumesOn.length!==1||bare(t.Type)!=='FishingFishRecipe'||Object.entries(t.Data||{}).some(([k,v])=>k!=='Component'&&v!=null))continue;
      consumable=(source||moneySourceModel(level)).paths.get(node.id);
      if(!consumable)continue;
    }
    const applicable=mods.filter(m=>eligible.test(m.Stat?.Name||m.StatGroup)&&!m.Condition&&!m.Scaling&&!m.FromContext&&
      Object.entries(m.LocalContext||{}).every(([k,v])=>!v||k==='Component'||k==='Item'||
        ({Recipe:entry.n.id,Category:entry.n.data.Category,Subcategory:entry.n.data.Subcategory,Location:entry.n.data.Location})[k]===v));
    if(!applicable.length)continue;
    choices.push({node,mods:applicable,consumable,group});
  }
  return moneyBoosterGroups(choices,slotTypes);
}
function moneyPickSetup(groups,evaluate) {
  const equipped=Array(groups.length).fill(null);
  const rate=cycle=>cycle?.seconds>0&&Number.isFinite(cycle.gp-cycle.cash)?moneyCycleHourly(cycle):-Infinity;
  for(let pass=0;pass<2;pass++)for(const [i,options] of groups.entries()){
    const others=equipped.filter((x,j)=>x&&i!==j);
    let winner=null, best=rate(evaluate(others));
    for(const item of options){
      if(others.some(x=>x.node===item.node))continue;
      const candidate=rate(evaluate([...others,item]));
      if(candidate>best){winner=item;best=candidate;}
    }
    equipped[i]=winner;
  }
  const gear=equipped.filter(Boolean),cycle=evaluate(gear);
  return {gear,cycle,rate:rate(cycle)};
}
function moneyFindCombination(entry,level,base,groups,price=moneyOpenValue) {
  const evaluate=gear=>moneyCombinationCycle(entry,level,gear,base,true,price);
  const result=moneyPickSetup(groups,evaluate);
  return {...result,baseRate:moneyCycleHourly(base)};
}
function moneyCombination(entry,level) {
  moneyCombination.cache ||= new Map();
  const key=entry.n.key+'/'+level;
  if(moneyCombination.cache.has(key))return moneyCombination.cache.get(key);
  const base=moneySupply(entry,level);
  if(!base||!moneyCombinationCycle(entry,level,[],base,false))return null;
  const result=moneyFindCombination(entry,level,base,moneyCombinationGroups(entry,level));
  moneyCombination.cache.set(key,result);
  return result;
}
function moneyCombinedDetails(combo) {
  const cycle=combo.cycle;
  return '<h3>Combined setup</h3><p>These compatible bonuses are applied together. The estimate charges for repeatable supplies and includes time to replace them.</p>'+
    table(['Base profit/hour','Combined profit/hour','Combined cycle','Cash spent per cycle'],[[moneyAmount(combo.baseRate),moneyAmount(combo.rate),numericCell(cycle.seconds,' s'),moneyAmount(cycle.cash)]])+
    (combo.gear.length?table(['Equip or unlock','Effect used','Requirements'],combo.gear.map(x=>[readerBoosterName(x.node),x.mods.map(m=>m.Stat?wikiBonusText(m,x.node):wikiAllBonusText({Global:[m]},x.node)).join('<br>'),readerBoosterRequirements(x.node)])):'')+
    (cycle.inputs.length?'<h4>Supplies with this setup</h4>'+moneyRouteTable(cycle.inputs):'')+
    (cycle.priority?'<p>Set '+guideV2Ref('Item',cycle.priority.item)+' as your priority catch at '+link(cycle.priority.location,true)+'. Unlock: '+guideV2Html(requirements({...cycle.priority.location,data:{Requirements:cycle.priority.unlocks}}))+'</p>':'')+
    '<p>Compatible toolbelt slots and modeled permanent bonuses are combined. Containers use the higher expected sale value. Supply steps use their estimated acquisition rates.</p>';
}
