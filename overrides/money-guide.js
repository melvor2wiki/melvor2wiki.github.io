function moneyNavLink() {
  return '<a class="row-link" href="#/money">'+icon(publicNode('Currency','GoldPieces'))+' Money Making Guide</a>';
}
function moneyUrl(n,level) { return route('money',level?{id:n.key,level}:{id:n.key}); }
function moneyAmount(value) { return numericCell(value,' GP'); }
function moneyAverage(row) {
  const min=row?.MinQuantity??row?.Quantity??1;
  return (min+(row?.MaxQuantity??min))/2;
}
function moneyQuote(id) {
  const price=publicNode('Item',id)?.data.SellsFor;
  return bare(price?.Currency)==='GoldPieces'?price.Quantity:0;
}
function moneyWeighted(rows,fortune=0,price=moneyQuote) {
  const total=(rows||[]).reduce((sum,row)=>sum+(row.Weight||0),0);
  if(!total)return 0;
  return rows.reduce((sum,row)=>{
    const min=row.MinQuantity??row.Quantity??1,max=row.MaxQuantity??min;
    const factor=1+fortune/100;
    let units=0;
    if(!fortune)units=moneyAverage(row);
    else for(let i=min;i<=max;i++)units+=Math.floor(i*factor)/(max-min+1);
    return sum+units*price(row.Item)*(row.Weight||0)/total;
  },0);
}
function thievingTiming(n,level,mods={}) {
  const d=n.data, v=k=>mods[k]||0, clamp=x=>Math.max(0,Math.min(1,x));
  const stealth=Math.max(0,Math.floor((level+v('FlatStealth'))*(1+v('PercentStealth'))));
  const perception=Math.max(0,Math.floor((d.Perception+v('FlatPerception'))*(1+v('PercentPerception'))));
  const chance=Math.min(1,(100+stealth)/(100+perception));
  const interval=Math.floor((d.BaseInterval+v('FlatInterval'))*(1+v('PercentInterval')))/1000;
  const stun=Math.floor((2000+v('FlatStunInterval'))*(1+v('PercentStunInterval')))/1000;
  const stages=Math.max(1,d.Stages+Math.trunc(v('FlatStages'))),skip=clamp(v('SkipStageChance')),progress=[0];
  for(let i=1;i<=stages;i++)progress[i]=1+(1-skip)*progress[i-1]+skip*progress[Math.max(0,i-2)];
  const wins=progress[stages], attempts=wins/chance;
  const seconds=attempts*(interval+(1-chance)*(1-clamp(v('StunAvoidanceChance')))*stun);
  return {seconds,chance,attempts,wins,stealth,perception};
}
function moneyThieving(n,level,mods={},price=moneyQuote) {
  const {seconds,chance,attempts,wins}=thievingTiming(n,level,mods);
  const d=n.data, v=k=>mods[k]||0, clamp=x=>Math.max(0,Math.min(1,x));
  const fortune=v('FlatFortune')+(chance<1?v('FlatFortuneUnderSuccess'):0);
  const twice=1+clamp(v('DoublingChance'));
  const c=d.CurrencyReward;
  const reward=q=>Math.max(0,Math.floor((q+v('FlatCurrencyReward'))*(1+v('PercentCurrencyReward'))));
  const direct=bare(c?.Currency)==='GoldPieces'?((reward(c.MinQuantity)+reward(c.MaxQuantity))/2)*clamp(d.BaseCurrencyLootChance*(1+v('PercentCurrencyLootChance'))):0;
  const items=twice*(moneyWeighted(d.CommonDropTable,fortune,price)*clamp(d.BaseCommonLootChance*(1+v('PercentCommonLootChance')))+moneyWeighted(d.RareDropTable,fortune,price)*clamp(d.BaseRareLootChance*(1+v('PercentRareLootChance'))));
  const finish=twice*moneyWeighted(d.CompletionDropTable,fortune,price);
  return {seconds,chance,attempts,wins,direct,items,finish,gp:wins*(direct+items)+finish,rate:3600*(wins*(direct+items)+finish)/seconds};
}
function moneyBoosts(n,level,model,price=moneyQuote) {
  const skill=publicNode('Skill','Thieving');
  const supported=new Set(['FlatStealth','PercentStealth','FlatPerception','PercentPerception','FlatInterval','PercentInterval','FlatStunInterval','PercentStunInterval','FlatStages','SkipStageChance','StunAvoidanceChance','FlatFortune','FlatFortuneUnderSuccess','DoublingChance','PercentCurrencyLootChance','FlatCurrencyReward','PercentCurrencyReward','DamageAvoidanceChance','PercentCommonLootChance','PercentRareLootChance']);
  return readerBoosterPool(skill).flatMap(({node,mods})=>{
    if(!moneyEligible(node,level)||node.type==='EquipmentSetBonus'||/Potion/.test(node.name)||
      Object.values(node.data.Capabilities||{}).some(c=>c?.ConsumesOn?.length))return [];
    const values={}, used=[];
    for(const m of mods){
      const name=m.Stat?.Name;
      if(!supported.has(name)||m.Condition||m.Scaling||m.FromContext)continue;
      const context=m.LocalContext||{};
      if(Object.entries(context).some(([k,v])=>k!=='Component'&&v&&({Recipe:n.id,Category:n.data.Category,RecipeType:n.data.RecipeType})[k]!==v))continue;
      values[name]=(values[name]||0)+m.Value;used.push(m);
    }
    if(!used.length)return [];
    const rate=moneyCycleHourly(moneyThievingCycle(n,level,values,model,price));
    return [{node,rate,used,values}];
  }).sort((a,b)=>b.rate-a.rate);
}
function moneyThievingLoadout(n,level,upgrades,model,price=moneyQuote,requiredTool) {
  const slots=moneyBoosterSlots(publicNode('Skill','Thieving'),level);
  const requiredSlot=requiredTool?.data.Capabilities?.['MelvorBase:Toolbelt']?.FitsInSlot;
  const requiredBoost=upgrades.find(upgrade=>upgrade.node===requiredTool);
  if(slots.has(requiredSlot))slots.set(requiredSlot,slots.get(requiredSlot)-1);
  const choices=upgrades.flatMap(upgrade=>{
    if(upgrade===requiredBoost)return [];
    const slot=upgrade.node.data.Capabilities?.['MelvorBase:Toolbelt']?.FitsInSlot;
    if(slots.get(slot)>0)return [{...upgrade,group:slot}];
    return moneyPassiveBooster(upgrade.node,level)?[{...upgrade,group:upgrade.node.key}]:[];
  });
  const cycleFor=items=>{
    const values={...requiredBoost?.values};
    for(const item of items)for(const [key,value] of Object.entries(item.values))values[key]=(values[key]||0)+value;
    return moneyThievingCycle(n,level,values,model,price);
  };
  const {gear,cycle,rate}=moneyPickSetup(moneyBoosterGroups(choices,slots),cycleFor);
  return {items:gear,cycle,rate};
}
function moneyThievingScenario(n,level,base,model,price=moneyQuote,requiredTool) {
  const candidates=moneyBoosts(n,level,model,price);
  const upgrades=candidates.filter(row=>row.rate>moneyCycleHourly(base));
  const loadout=moneyThievingLoadout(n,level,candidates,model,price,requiredTool);
  const combined=loadout.rate>moneyCycleHourly(base);
  const cycle=combined?loadout.cycle:base;
  return {upgrades,loadout,combined,cycle,rate:moneyCycleHourly(cycle)};
}
function moneyProfitTotal(cycle, revenue, label, costLabel='Supply costs') {
  if(!cycle||!(cycle.seconds>0))return '';
  const hourly=amount=>moneyAmount(amount*3600/cycle.seconds);
  const rows=revenue.filter(([,amount])=>amount>0).map(([name,amount])=>[name,hourly(amount)]);
  if(cycle.cash)rows.push([costLabel,hourly(-cycle.cash)]);
  rows.push(['<strong>'+label+'</strong>',moneyAmount(moneyCycleHourly(cycle))]);
  return '<h3>Hourly profit breakdown</h3>'+formatV2OriginalTable(['Source','GP/hour'],rows);
}
function moneyLootValue(drops={},price=moneyQuote) {
  const direct=(drops.FixedCurrencies||[]).filter(x=>bare(x.Currency)==='GoldPieces').reduce((sum,x)=>sum+moneyAverage(x),0);
  const items=(drops.FixedItems||[]).reduce((sum,x)=>sum+moneyAverage(x)*price(x.Item),0)+
    (drops.ItemTables||[]).reduce((sum,x)=>sum+(x.Chance??1)*moneyWeighted(x.Table,0,price),0);
  return {direct,items,gp:direct+items};
}
function moneyCombat(n) {
  const stats=payload.monsters.enemies[bare(n.id)];
  return {...moneyLootValue(n.data.Drops),stats};
}
function moneyRows() {
  if(moneyRows.cached)return moneyRows.cached;
  const entries=[];
  for(const [skill,guide] of Object.entries(payload.guides.skills)){
    if(!['Woodcutting','Mining','Fishing','Crafting','Smithing','Fletching','Runecrafting','Beastcrafting','Herblore','Cooking'].includes(skill))continue;
    for(const row of guide.rankings){
      const n=guideV2Node(row);
      if(!n||!(row.seconds>0)||guideV2ReqList(n).some(r=>/Quest(?:Step|Task|Active)/.test(bare(r.Type))))continue;
      const d=n.data;
      const gathering=['Woodcutting','Mining','Fishing'].includes(skill);
      if(!gathering&&row.ingredients?.Currencies?.some(x=>bare(x.Currency)!=='GoldPieces'))continue;
      const gross=skill==='Fishing'?moneyWeighted(d.RandomProducts)*(d.FishChance??d.BaseFishChance??0):
        (d.Products||(d.Product?[d.Product]:[])).reduce((sum,x)=>sum+moneyQuote(x.Item)*(x.Quantity??1)*(x.Chance??1),0);
      const cost=gathering?0:row.inputSaleOpportunityGP;
      if(gross>0||d.Product||d.Products?.length||d.RandomProducts?.length)entries.push({n,skill,level:row.level,gross,cost,seconds:row.seconds,group:gathering?'Gathering':'Crafting'});
    }
  }
  for(const r of readerCandidates('Thieving')){
    const n=guideV2Node(r);
    if(moneyThieving(n,r.level).gp>0)entries.push({n,skill:'Thieving',level:r.level,group:'Thieving'});
  }
  for(const n of byType.get('Enemy')||[]){
    const stats=payload.monsters.enemies[bare(n.id)];
    if(stats?.locations.some(x=>x.type==='CombatArea')&&moneyCombat(n).gp>0)entries.push({n,skill:'Combat',level:null,group:'Combat'});
  }
  return moneyRows.cached=entries;
}
function moneyRate(entry,level,killSeconds,cost=0) {
  if(entry.group==='Combat')return killSeconds?(moneyCombat(entry.n).gp-cost)*3600/killSeconds:moneyCombatEstimate(entry,level).best?.rate??0;
  return moneyCycleHourly(moneySupply(entry,level));
}
function moneyAccess(entry) {
  if(entry.group==='Combat'){
    const locations=moneyCombat(entry.n).stats.locations.filter(x=>x.type==='CombatArea');
    return locations.map(x=>{
      const area=publicNode(x.type,x.id);
      return area?link(area,true)+(guideV2Html(requirements(area))==='—'?'':guideV2Html(requirements(area))):escape(x.name);
    }).join('<br>');
  }
  return guideV2Requirements(entry.n);
}
// Private rankings use only a fixed, already-loaded inline icon bundle; no save-selected requests.
function moneyRowIcon(node,images) {
  if(!node)return '';
  if(!images)return icon(node);
  const src=privateWikiIcon(node,images)||images['res://'+String(node.image||'').replace(/^res:\/\//,'')];
  return typeof src==='string'&&/^data:image\/(?:png|webp|jpeg|gif);base64,[A-Za-z0-9+/=]+$/.test(src)
    ?'<img class="icon" alt="" src="'+escape(src)+'">':'';
}
// Only choose the representative artwork; the actual strategy estimate is unchanged.
function moneyFishingProfitItem(entry,cycle,gear,price=moneyOpenValue) {
  if(entry.skill!=='Fishing')return null;
  const data=entry.n.data, contribution=new Map();
  const add=(id,qty)=>{if(id&&qty>0)contribution.set(id,(contribution.get(id)||0)+qty*price(id));};
  if(!gear) {
    for(const [id,qty] of moneyGatheredOutputs(entry,cycle?.actionSeconds??entry.seconds))add(id,qty);
  }else{
    // Match moneyCombinationCycle's selected setup, including priority,
    // rerolls, doubling, and the ordered special-product distribution.
    const mods=gear.flatMap(x=>x.mods||[]), clamp=x=>Math.min(1,Math.max(0,x));
    const value=(name,item)=>mods.reduce((sum,m)=>sum+((m.Stat?.Name||m.StatGroup)===name&&(!m.LocalContext?.Item||m.LocalContext.Item===item)?m.Value:0),0);
    const p=clamp((data.FishChance+value('FlatFishChance'))*(1+value('IncreasedFishChance')));
    const fish=p+(1-p)*clamp(value('JunkRerollChance')), twice=1+clamp(value('DoublingChance'));
    const rows=data.RandomProducts||[], weight=rows.reduce((sum,x)=>sum+x.Weight,0);
    const preferred=cycle?.priority?rows.find(x=>x.Item===cycle.priority.item):null;
    const priorityRoll=preferred&&weight>0?p*preferred.Weight/weight:0;
    for(const x of rows)if(weight>0)add(x.Item,twice*(1-priorityRoll)*fish*x.Weight/weight*moneyAverage(x));
    add(data.JunkItem,twice*(1-priorityRoll)*(1-fish));
    if(preferred)add(preferred.Item,twice*priorityRoll*moneyAverage(preferred));
    let remaining=1;
    const specials=(data.SpecialProducts||[]).map(x=>({id:x.Item,
      qty:Math.max(0,(x.Quantity??1)+Math.trunc(value('FlatSpecialProductQuantity',x.Item))),
      p:clamp(x.Chance*(1+value('IncreasedSpecialProductChance',x.Item))+value('FlatSpecialProductChance',x.Item))
    })).sort((a,b)=>a.p-b.p);
    for(const x of specials){x.expected=remaining*x.p*x.qty;remaining*=1-x.p;}
    const second=1+(1-remaining)*clamp(value('SecondSpecialItemChance'));
    for(const x of specials)add(x.id,twice*second*x.expected);
  }
  // All outputs share the same cycle duration, so expected GP/cycle ranks identically to GP/hour.
  const best=[...contribution].filter(([id,gp])=>gp>0&&publicNode('Item',id)).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0];
  return best?publicNode('Item',best[0]):null;
}
function moneyStrategyLink(entry,level,images=null,href=moneyUrl(entry.n,level),context={}) {
  const skill=publicNode('Skill',entry.skill)||publicNode('Skill',entry.skill==='Combat'?'Attack':entry.skill);
  const fish=moneyFishingProfitItem(entry,context.cycle,context.gear,context.price);
  const artwork=moneyRowIcon(fish,images)||moneyRowIcon(entry.n,images)||moneyRowIcon(skill,images);
  return '<a class="row-link" href="'+escape(href)+'"'+(fish?' data-fishing-item="'+escape(fish.id)+'"':'')+'>'+artwork+escape(moneyStrategyName(entry))+'</a>';
}
function moneyStrategyName(entry) {
  const prefix={Mining:'Mining',Woodcutting:'Cutting',Fishing:'Fishing at',Smithing:'Smithing',Cooking:'Cooking',Herblore:'Brewing',Crafting:'Crafting',Fletching:'Fletching',Runecrafting:'Crafting',Beastcrafting:'Making',Thieving:'Pickpocketing',Combat:'Farming',Hunting:'Hunting',Farming:'Growing',Ranching:'Raising',Agility:'Completing'};
  return (entry.n.type==='Dungeon'?'Clearing':prefix[entry.skill]||'Making')+' '+entry.n.name;
}
function moneyOption(value,label,active) {
  return '<option value="'+escape(value)+'"'+(String(value)===String(active)?' selected':'')+'>'+escape(label)+'</option>';
}
function moneyRequirementCell(entry, level) {
  const needsMaterials=entry.group==='Crafting'||entry.group==='Gathering';
  const inputs=needsMaterials?moneySupply(entry,level)?.inputs||[]:[];
  return moneyRequiredSkills(entry,inputs);
}
function moneyInputSaleRate(cycle) {
  const supplySeconds=cycle.seconds-cycle.actionSeconds;
  if(supplySeconds<=0)return null;
  return (cycle.inputs.reduce((sum,x)=>sum+x.qty*(moneyQuote(x.path.id)-x.path.cash),0)+(cycle.byproducts||0))*3600/supplySeconds;
}
function moneyIndex(params) {
  if(params.get('view')==='personal'){
    main.innerHTML='<h1>Money Making Guide</h1>'+moneyViewTabs('personal')+wikiSaveControls()+'<div data-personal-money></div>';
    wikiSavedMoneyPanel(main);
    return;
  }
  moneyExplorer(params);
}
function moneyMethod(entry,params) {
  const {n,group,skill}=entry, level=Math.max(entry.level||1,moneyRepairNumbers(params.get('level')));
  let details='',setup='',profit='',estimateLabel='Hourly estimate';
  if(group==='Combat'){
    const c=moneyCombat(n), model=moneyCombatEstimate(entry,level);
    const baseline=model.best;
    const seconds=Math.min(3600,Math.max(.1,Number(params.get('seconds'))||baseline?.seconds||1));
    const cost=Math.max(0,Math.min(1e9,params.has('cost')?Number(params.get('cost'))||0:baseline?.cost||0));
    const ready=baseline||params.has('seconds');
    if(ready)profit=moneyAmount(moneyRate(entry,level,seconds,cost)).html;
    const form=(seconds,cost)=>'<form id="money-combat-form"><label>Seconds per kill including respawn and restocking <input name="seconds" type="number" min="0.1" max="3600" step="0.01" value="'+escape(seconds.toFixed(2))+'"></label> <label>Supplies per kill (GP) <input name="cost" type="number" min="0" max="1000000000" step="0.01" value="'+escape(cost.toFixed(2))+'"></label> <button>Calculate</button></form>';
    details='<p>Enemy combat level '+number(c.stats.combatLevel)+' · '+number(c.stats.hitpoints)+' HP.</p>'+
      table(['Gold/kill','Sellable loot/kill','Gross GP/kill','Net GP/hour'],[[moneyAmount(c.direct),moneyAmount(c.items),moneyAmount(c.gp),ready?moneyAmount(moneyRate(entry,level,seconds,cost)):'—']])+
      (ready?form(seconds,cost):'<p>No sustainable reference route could be calculated for this level.</p>'+form(0,cost));
    if(baseline?.qty)details+='<h3>Food supply per expected kill</h3>'+moneyRouteTable([{qty:baseline.qty,path:baseline.food.path}]);
    const alternatives=moneyRows().filter(x=>x.group!=='Combat'&&x.level<=level).map(x=>({entry:x,rate:moneyRate(x,level)})).sort((a,b)=>b.rate-a.rate);
    const best=alternatives[0], breakEven=best?.rate>0&&c.gp>cost?(c.gp-cost)*3600/best.rate:0;
    if(breakEven&&ready)details+='<p>To beat '+moneyStrategyLink(best.entry,level)+' at level '+number(level)+', average under <strong>'+number(breakEven)+' s per kill</strong> at the supply cost entered above.</p>';
    const drops=n.data.Drops||{},loot=(drops.ItemTables||[]).flatMap(t=>{
      const weight=t.Table.reduce((sum,x)=>sum+x.Weight,0);
      return t.Table.map(x=>{const p=(t.Chance??1)*x.Weight/weight;return [guideV2Ref('Item',x.Item),publicQty(x),lootChanceCell(p),moneyAmount(p*moneyAverage(x)*moneyQuote(x.Item))];});
    });
    if(loot.length)details+='<h3>Random drops</h3>'+table(['Item','Qty','Chance per kill','Average GP/kill'],loot,true);
    setup='<p>Reference stats use level '+number(level)+' Attack, Strength and Defence, a normal melee attack, enemy evasion and resistance, a 3-second respawn and food replacement. Optimized across the listed melee weapons with no ammo. Armour gear, special attacks, healing, combat triangle and area effects are outside the estimate. Use measured times for bosses or for any setup with active effects.</p>'+
      (baseline?table(['Weapon','Stance','Weapon requirements','Hit chance','Cycle incl. supplies','Profit/hour'],model.alternatives.map(x=>[link(x.w.n,true),escape(x.w.stance.name),requirements(x.w.n),numericCell(x.p*100,'%'),numericCell(x.seconds,' s'),moneyAmount(x.rate)]),true):'')+
      '<p>Check special attacks and whether you can survive before attempting to idle. Enemy combat level is a difficulty rating.</p>'+
      (ready?moneyProfitTotal({gp:c.gp,cash:cost,seconds},[['Direct gold',c.direct],['Sold drops',c.items]],'Total estimated profit'):'');
  }else if(group==='Thieving'){
    const m=moneyThieving(n,level),cycle=moneySupply(entry,level);
    const scenario=moneyThievingScenario(n,level,cycle), upgrades=scenario.upgrades.slice(0,12);
    estimateLabel='Base setup';
    if(scenario.cycle)profit=moneyAmount(scenario.rate).html+' with the '+(scenario.combined?'combined setup':'base setup');
    details='<form id="money-method-level"><label>Thieving level <select name="level">'+Array.from({length:100-entry.level},(_,i)=>moneyOption(i+entry.level,i+entry.level,level)).join('')+'</select></label> <button>Calculate</button></form>'+
      '<p>Start here to see what the target pays without boosters. Failed attempts keep your progress but can stun you. The final stage can also pay completion loot.</p>'+
      table(['Success per attempt','Seconds per cycle','Gold/success','Sellable loot/success','Completion loot/cycle','Base gross GP/hour'],[[numericCell(m.chance*100,'%'),numericCell(m.seconds,' s'),moneyAmount(m.direct),moneyAmount(m.items),moneyAmount(m.finish),moneyAmount(m.rate)]])+
      (cycle?'<p>Base profit after food replacement is <strong>'+moneyAmount(moneyCycleHourly(cycle)).html+' per hour</strong>.</p>':'<p>No repeatable food source is modeled at this level.</p>');
    setup=(scenario.combined?'<h3>Combined toolbelt setup</h3><p>Equip these items together to reach the estimate at the top of the page.</p>'+
      table(['Equip','Effect used','Setup unlocks'],scenario.loadout.items.map(x=>[readerBoosterName(x.node),x.used.map(m=>wikiBonusText(m,x.node)).join('<br>'),readerBoosterRequirements(x.node)]),true):'')+
      (upgrades.length?'<h3>Individual upgrades</h3><p>Each row shows the full hourly profit with that upgrade alone. Use it to decide what to get first. Adding up the rows would count the base earnings more than once.</p>'+
      table(['Upgrade','Effect used','Setup unlocks','Profit/hour with this only'],upgrades.map(x=>[readerBoosterName(x.node),x.used.map(m=>wikiBonusText(m,x.node)).join('<br>'),readerBoosterRequirements(x.node),moneyAmount(x.rate)]),true):'');
    if(scenario.cycle){
      const {direct,loot,completion}=scenario.cycle.earnings;
      if(scenario.cycle.inputs.length)setup+='<details><summary>Food used in the estimate</summary><p>Use any suitable food. This example includes the time to replace the food used.</p>'+moneyRouteTable(scenario.cycle.inputs)+'</details>';
      setup+='<p>Profit uses average direct gold and the shop value of the loot. The hourly rate accounts for failed attempts, stuns and any food replacement. Potions, charged items, conditional bonuses and same-area bonus rolls are outside the estimate.</p>'+
        moneyProfitTotal(scenario.cycle,[['Direct gold',direct],['Sold stage loot',loot],['Sold completion loot',completion]],scenario.combined?'Total with the combined setup':'Total with the base setup','Food purchases');
    }
  }else{
    const cycle=moneySupply(entry,level);
    if(cycle)estimateLabel='Base setup';
    details=cycle?table(['Processing time','Supply time','Full cycle','Expected sale value','Recurring cash cost','Base profit/hour'],[[numericCell(cycle.actionSeconds,' s'),numericCell(cycle.seconds-cycle.actionSeconds,' s'),numericCell(cycle.seconds,' s'),moneyAmount(cycle.gp),moneyAmount(cycle.cash),moneyAmount(moneyRate(entry,level))]])+
      '<h3>Full production route</h3>'+moneyRouteTable(cycle.inputs,{entry,cycle,level})+'<p>Sell the output at its shop price. Times are expected work per batch, including all repeatable material steps listed above.</p>':
      (moneyRecurringInputs(n)?'<p>One or more inputs has no modeled repeatable source at this level. This method is excluded from the rankings.</p>':'<p>This action consumes required equipment charges. The model cannot price their replacement, so the method is excluded from the rankings.</p>');
    const liquidation=cycle&&group==='Crafting'?moneyInputSaleRate(cycle):null;
    if(liquidation!==null){
      details+='<p>Selling these inputs at the same supply pace yields <span class="currency-value">'+goldNumber(liquidation)+' GP/hour</span>. '+(liquidation>moneyRate(entry,level)?'That beats processing them in this recipe.':'Processing them in this recipe earns at least as much per hour.')+'</p>';
    }
    const combo=cycle?moneyCombination(entry,level):null;
    const combined=combo?.rate>moneyCycleHourly(cycle);
    const best=combined?combo.cycle:cycle;
    if(best)profit=moneyAmount(moneyCycleHourly(best)).html+' with the '+(combined?'combined setup':'base setup');
    setup=(combo?moneyCombinedDetails(combo):'')+(group==='Crafting'?wikiCosts(n.data.Ingredients,n):'')+
      (cycle?moneyRouteBoosters(entry,cycle,level):'')+
      (best?moneyProfitTotal(best,[['Sold output and loot',best.gp]],combined?'Total with the combined setup':'Total with the base setup'):'');
    if(['Fishing','Mining','Woodcutting'].includes(skill))details+='<p>Base revenue includes modeled side drops. Containers use their own sell value in this breakdown.</p>';
  }
  main.innerHTML='<h1>'+escape(moneyStrategyName(entry))+'</h1><p>'+moneyNavLink()+' / '+link(n,true)+'</p>'+
    (profit?'<p id="money-profit"><strong>Estimated profit/hour:</strong> '+profit+'</p>':'')+
    wikiSection('money-access','Requirements','<h3>Required skills for the whole route</h3>'+moneyRequirementCell(entry,level)+'<h3>Action and access</h3>'+moneyAccess(entry))+
    wikiSection('money-estimate',estimateLabel,details)+wikiSection('money-setup','Setup',setup);
  const form=main.querySelector('#money-combat-form,#money-method-level');
  if(form)form.addEventListener('submit',event=>{
    event.preventDefault();
    location.hash=route('money',{id:n.key,level,...Object.fromEntries(new FormData(event.currentTarget))});
  });
}
function moneyGuide(params) {
  const id=params.get('id');
  const entry=id?moneyRows().find(x=>x.n.key===id):null;
  if(entry)moneyMethod(entry,params);else moneyIndex(params);
}
