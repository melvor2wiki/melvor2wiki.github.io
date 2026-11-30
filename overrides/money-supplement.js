function moneyExpectedItems(rows,scale=1) {
  return (rows||[]).filter(row=>row.Item).map(row=>({id:row.Item,qty:moneyAverage(row)*(row.Chance??1)*scale}));
}

function moneyWeightedItems(rows,scale=1) {
  const weight=(rows||[]).reduce((sum,row)=>sum+(row.Weight||0),0);
  return weight>0?(rows||[]).map(row=>({id:row.Item,qty:moneyAverage(row)*row.Weight*scale/weight})):[];
}

function moneyHuntRecipes(node,eligible) {
  const d=node.data, success=d.BaseTrapSuccessChance, trackChance=d.BaseTrackSuccessChance;
  if(!(success>0&&trackChance>0))return [];
  const tracking=(d.BaseMinTrackingSteps+d.BaseMaxTrackingSteps)/2*(d.BaseMinTrackInterval+d.BaseMaxTrackInterval)/2000/trackChance;
  const trapping=(d.BaseMinTrapInterval+d.BaseMaxTrapInterval)/2000;
  if(!(tracking+trapping>0))return [];
  moneyHuntRecipes.traps ||= new Map();
  const traps=moneyHuntRecipes.traps;
  if(!traps.has(d.TrapType))traps.set(d.TrapType,(byType.get('Item')||[]).filter(item=>
    item.data.Capabilities?.[namespaced('HuntingTrap')]?.TrapType===d.TrapType));
  return traps.get(d.TrapType).filter(eligible).map(item=>{
    const effects=item.data.Capabilities[namespaced('HuntingTrap')].TrapBonuses||[];
    const value=stat=>effects.filter(mod=>!mod.Condition&&!mod.Scaling&&!mod.FromContext&&
      mod.Stat?.Name===stat&&Object.entries(mod.LocalContext||{}).every(([key,field])=>!field||key==='Component'||
        ({Animal:node.id,Location:d.Location,Tool:d.Tool,TrapType:d.TrapType})[key]===field)).reduce((sum,mod)=>sum+mod.Value,0);
    const chance=Math.min(1,success+value('FlatTrappingSuccessChance'));
    const quantity=(1-Math.min(1,Math.max(0,value('PreservationChance'))))/chance;
    return {node,time:(tracking+trapping)/chance,items:quantity>0?[{Item:item.id,Quantity:quantity}]:[],cash:0,
      outputs:moneyExpectedItems(d.Products)};
  });
}

function moneySupplementSources(profile,level,baseline) {
  const eligible=(node,skill)=>profile?profile.eligible(node,skill):moneyEligible(node,level);
  const out=[];
  const add=(node,time,items,cash,outputs)=>{
    if(!Number.isFinite(time)||time<=0)return;
    const grouped=new Map();
    for(const {id,qty} of outputs)if(id&&qty>0)grouped.set(id,(grouped.get(id)||0)+qty);
    if(grouped.size)out.push({node,time,items,cash,outputs:[...grouped].map(([id,qty])=>({id,qty})),creditOutputs:true});
  };
  const config=skill=>game.EntityConfig[namespaced(skill)]||{};
  const astrology=(byType.get('AstrologyConstellation')||[]).filter(node=>eligible(node,'Astrology')&&node.data.BaseInterval>0)
    .sort((a,b)=>a.data.BaseInterval-b.data.BaseInterval)[0];
  if(astrology)for(const {Id} of config('Astrology').GlobalEvents||[]){
    const event=publicNode('AstrologyItemEvent',Id);
    if(!event||!eligible(event,'Astrology'))continue;
    const {Item,Chance,BaseQuantity,LevelScalingQuantity=0}=event.data;
    const astrologyLevel=profile?profile.levelFor('Astrology'):level;
    const expected=BaseQuantity+astrologyLevel*LevelScalingQuantity/2;
    add(astrology,astrology.data.BaseInterval/1000,[],0,[{id:Item,qty:Chance*expected}]);
  }
  const fireEvents=(config('Firemaking').Events||[]).map(row=>publicNode('FiremakingEvent',row.Id))
    .filter(node=>node&&eligible(node,'Firemaking')&&node.data.Reward?.Item&&node.data.Chance>0);
  for(const node of byType.get('FiremakingRecipe')||[]){
    if(!eligible(node,'Firemaking'))continue;
    const inputs=node.data.Ingredients, items=moneyRecurringInputs(node);
    if(!items||inputs?.Currencies?.some(row=>bare(row.Currency)!=='GoldPieces'))continue;
    const outputs=moneyExpectedItems(node.data.Products);
    for(const {data:event} of fireEvents)
      if(!event.Category||event.Category===node.data.Category)outputs.push(...moneyExpectedItems([event.Reward],event.Chance));
    add(node,node.data.BaseInterval/1000,items,(inputs?.Currencies||[]).reduce((sum,row)=>sum+row.Quantity,0),outputs);
  }
  for(const node of byType.get('FarmingRecipe')||[]){
    if(!eligible(node,'Farming')||node.data.Ingredients?.Currencies?.length)continue;
    const d=node.data, regrows=d.RegrowInterval>0?d.Regrows||0:0;
    const plot=(byType.get('FarmingPlot')||[]).some(plot=>plot.data.Category===d.Category&&eligible(plot,'Farming'));
    if(plot&&d.Product)add(node,(d.BaseInterval+(d.RegrowInterval||0)*regrows)/1000,d.Ingredients?.Items||[],0,
      moneyExpectedItems([d.Product],1+regrows));
  }
  for(const node of byType.get('HuntingAnimal')||[]){
    if(eligible(node,'Hunting'))
      for(const recipe of moneyHuntRecipes(node,eligible))add(node,recipe.time,recipe.items,0,recipe.outputs);
  }
  for(const node of byType.get('ThievingRecipe')||[]){
    if(!eligible(node,'Thieving'))continue;
    const atLevel=profile?profile.levelFor('Thieving'):level;
    const cycle=moneyThievingCycle(node,atLevel,{},baseline);
    if(!cycle)continue;
    const {wins}=thievingTiming(node,atLevel);
    const d=node.data;
    const outputs=[...moneyWeightedItems(d.CommonDropTable,wins*d.BaseCommonLootChance),
      ...moneyWeightedItems(d.RareDropTable,wins*d.BaseRareLootChance),...moneyWeightedItems(d.CompletionDropTable)];
    // The graph prices food separately and rejects paths that depend on their own output.
    add(node,cycle.actionSeconds,cycle.inputs.map(({qty,path})=>({Item:path.id,Quantity:qty})),0,outputs);
  }
  const sightingIds=new Set(out.flatMap(row=>row.outputs.map(output=>output.id)));
  for(const node of byType.get('MiningRecipe')||[]){
    const cycle=profile?.mining?.(node)||miningCycle(node);
    const log=moneySightingsInput(node,cycle);
    if(!log||!sightingIds.has(log.item.id))continue;
    const requirements=moneyGates(node).filter(req=>bare(req.Type)!=='ToolbeltItemEquipped');
    if(profile?requirements.some(req=>!profile.test(req,node)):!moneyEligible(node,level))continue;
    const outputs=[...moneyGatheredOutputs({n:node,skill:'Mining'},cycle.active,cycle)].map(([id,qty])=>({id,qty}));
    add(node,cycle.active,[{Item:log.item.id,Quantity:log.quantity}],0,outputs);
  }
  return out;
}
