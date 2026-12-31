function moneyViewTabs(view) {
  return '<nav class="save-shortcuts" aria-label="Money making views">'+
    [['','Best Overall'],['personal','Best for My Save']]
      .map(([id,name])=>'<a class="save-combat-action" href="'+route('money',id?{view:id}:{})+'"'+
        (id===(view||'')?' aria-current="page"':'')+'>'+name+'</a>').join('')+'</nav>';
}

function moneyExplorerEntries() {
  if(moneyExplorerEntries.cached)return moneyExplorerEntries.cached;
  const entries=new Map(moneyRows().map(entry=>[entry.n.key,entry]));
  const add=(n,skill,group,seconds=0)=>entries.set(n.key,{n,skill,group,seconds,level:skill==='Combat'?null:guideV2Level(n,skill)});
  for(const [type,skill,group] of [
    ['FarmingRecipe','Farming','Passive'],['RanchingAnimal','Ranching','Passive'],
    ['Dungeon','Combat','Clear'],['HuntingAnimal','Hunting','Hunt'],
    ['AgilityCourse','Agility','Clear'],['GrainMillRecipe','Farming','Manual'],
    ['Enemy','Combat','Combat'],['ThievingRecipe','Thieving','Thieving']
  ]) for(const n of byType.get(type)||[]) if(!entries.has(n.key))add(n,skill,group);
  for(const type of ['ArtisanRecipe','CookingRecipe','HerbloreRecipe']){
    for(const n of byType.get(type)||[]){
      if(entries.has(n.key))continue;
      const skill=type==='CookingRecipe'?'Cooking':type==='HerbloreRecipe'?'Herblore':bare(publicOwner(n)[0]?.id||'');
      const seconds=type==='HerbloreRecipe'?['Preparing','Heating','Stirring','Bottling'].reduce((sum,phase)=>
        sum+(phase==='Bottling'?10:1)*n.data['Base'+phase+'Interval'],0)/1000:actionTime(n)/1000;
      if(skill)add(n,skill,'Crafting',seconds);
    }
  }
  for(const [type,skill] of [['WoodcuttingRecipe','Woodcutting'],['MiningRecipe','Mining'],['FiremakingRecipe','Firemaking']]){
    for(const n of byType.get(type)||[]){
      if(entries.has(n.key))continue;
      const d=n.data;
      const seconds=(type==='MiningRecipe'?miningCycle(n)?.active:type==='WoodcuttingRecipe'?d.BaseMaxHealth*d.BaseInterval/1000:d.BaseInterval/1000);
      if(seconds>0)add(n,skill,type==='FiremakingRecipe'?'Crafting':'Gathering',seconds);
    }
  }
  return moneyExplorerEntries.cached=[...entries.values()];
}

function moneyEncounterLocations(n) {
  return (payload.monsters.enemies[bare(n.id)]?.locations||[]).map(location=>publicNode(location.type,location.id))
    .filter(node=>node?.type==='CombatArea'&&!node.data.Rewards);
}

function moneyCombatSupplyEstimate(n,level) {
  if(!payload.monsters.enemies[bare(n.id)])return null;
  const setup=moneyCombatEstimate({n},level).best;
  if(!(setup?.fighting>0&&Number.isFinite(setup.seconds)))return null;
  const supplies=setup.qty>0&&setup.food?[{Item:setup.food.path.id,Quantity:setup.qty}]:[];
  return {time:setup.fighting+3,items:supplies,seconds:setup.seconds,cash:setup.cost};
}

function moneyDungeonSupplyEstimate(n,level) {
  const waves=n.data.Enemies||[], items=new Map();
  let time=0,seconds=0,cash=0;
  if(!waves.length||moneyRecurringInputs(n)?.length!==0)return null;
  for(const wave of waves){
    const total=(wave.Enemies||[]).reduce((sum,row)=>sum+row.Weight,0);
    if(!(total>0))return null;
    for(const row of wave.Enemies){
      const enemy=publicNode('Enemy',row.Enemy), fight=enemy&&moneyCombatSupplyEstimate(enemy,level);
      if(!fight)return null;
      const count=(wave.Count||1)*row.Weight/total;
      time+=count*fight.time;
      seconds+=count*fight.seconds;
      cash+=count*fight.cash;
      for(const item of fight.items)items.set(item.Item,(items.get(item.Item)||0)+count*item.Quantity);
    }
  }
  return {time,seconds,cash,items:[...items].map(([Item,Quantity])=>({Item,Quantity}))};
}

function moneyExplorerSources({kills,clears,cost},profile,level) {
  const allowed=node=>profile?profile.eligible(node,null,{deferLoadout:true}):moneyEligible(node,level);
  const enemies=(!profile||kills>0)?(byType.get('Enemy')||[]).filter(node=>allowed(node)&&moneyEncounterLocations(node).some(allowed)):[];
  const dungeons=(!profile||clears>0)?(byType.get('Dungeon')||[]).filter(allowed):[];
  return [...enemies,...dungeons].flatMap(node=>{
    const dungeon=node.type==='Dungeon', pace=dungeon?clears:kills, rewards=dungeon?node.data.Rewards:node.data.Drops;
    if(!rewards||moneyRecurringInputs(node)?.length!==0)return [];
    const reference=pace>0?{time:3600/pace,items:[]}:
      dungeon?moneyDungeonSupplyEstimate(node,level):moneyCombatSupplyEstimate(node,level);
    if(!reference)return [];
    const items=new Map();
    const add=(item,qty)=>{if(item&&qty>0)items.set(item,(items.get(item)||0)+qty);};
    for(const row of rewards?.FixedItems||[])add(row.Item,moneyAverage(row));
    for(const {Chance=1,Table=[]} of rewards?.ItemTables||[]){
      const total=Table.reduce((sum,row)=>sum+row.Weight,0);
      if(total>0)for(const row of Table)add(row.Item,moneyAverage(row)*row.Weight*Chance/total);
    }
    return items.size?[{node,time:reference.time,items:reference.items,cash:cost,creditOutputs:true,reference:!pace,
      outputs:[...items].map(([id,qty])=>({id,qty}))}]:[];
  });
}

function moneySightingsInput(node,mining) {
  if(!mining)return null;
  for(const gate of guideV2ReqList(node)){
    if(bare(gate.Type)!=='ToolbeltItemEquipped')continue;
    const item=publicNode('Item',gate.Data?.Item);
    const cap=item?.data.Capabilities?.[namespaced('Toolbelt')];
    const trigger=cap?.ConsumesOn;
    if(bare(cap?.FitsInSlot||'')!=='MiningSightingsLog'||trigger?.length!==1)continue;
    const {Type,Data}=trigger[0];
    if(bare(Type)==='MiningMineRock'&&Data?.Recipe===node.id&&
      Object.entries(Data).every(([key,value])=>value==null||['Recipe','Component'].includes(key)))return {item,quantity:mining.swings};
  }
  return null;
}

function moneyThievingTools(n,level) {
  const tools=moneyGates(n).filter(req=>bare(req.Type)==='ToolbeltItemEquipped');
  return tools.flatMap(req=>{
    const item=publicNode('Item',req.Data?.Item);
    const cap=item?.data.Capabilities?.['MelvorBase:Toolbelt'];
    return cap&&!cap.ConsumesOn?.length&&moneyEligible(item,level)?[item]:[];
  });
}
function moneyExplorerCycle(entry,settings,profile,forSave) {
  const {n,skill,group}=entry,d=n.data,{level,price,kills,clears,hunts,cost,ingredients,stock}=settings;
  if(forSave)return forSave.cycle;
  const value=moneyAverage;
  const products=(rows)=>rows.reduce((total,row)=>total+value(row)*(row.Chance??1)*price(row.Item),0);
  const currencies=rows=>rows.filter(row=>bare(row.Currency)==='GoldPieces').reduce((total,row)=>total+value(row),0);
  const measured=(pace,gp,note,cash=0)=>({gp,cash:cash+cost,seconds:pace>0?3600/pace:null,note});
  if(group==='Combat') {
    const locations=moneyEncounterLocations(n);
    if(!locations.length)return {note:'No verified repeatable fight with individual loot. Check the encounter or dungeon rewards.'};
    if(!locations.some(area=>profile?profile.eligible(area,null,{deferLoadout:true}):moneyEligible(area,level)))return {note:'No eligible area at this level.'};
    const {gp}=moneyLootValue(d.Drops,price);
    if(kills>0)return measured(kills,gp,'Per kill at your entered pace.');
    const base=!profile?moneyCombatSupplyEstimate(n,level):null;
    return base?{gp,cash:base.cash+cost,seconds:base.seconds,note:'Reference melee estimate, including food replacement.'}:
      {gp,note:'Enter kills per hour for this encounter.'};
  }
  if(n.type==='Dungeon'){
    const gp=moneyLootValue(d.Rewards,price).gp;
    if(moneyRecurringInputs(n)?.length!==0)return {gp,note:'Required charges are unpriced.'};
    const base=!profile&&clears===0?moneyDungeonSupplyEstimate(n,level):null;
    if(base)return {gp,cash:base.cash+cost,seconds:base.seconds,note:'Reference melee estimate across dungeon waves, with food. Completion rewards only.'};
    return measured(clears,gp,'Per clear. Only dungeon completion rewards count.');
  }
  if(n.type==='AgilityCourse') {
    const reward=d.CompletionRewards||{}, entryCost=d.EntryCost||{};
    const consumes=entryCost.Items?.length||entryCost.Currencies?.some(row=>bare(row.Currency)!=='GoldPieces');
    if(consumes)return {note:'Has an entry cost outside the priced GP model.'};
    return measured(clears,moneyLootValue(reward,price).gp,'Standard completion rewards. Timed bonuses are excluded.',currencies(entryCost.Currencies||[]));
  }
  if(group==='Hunt'){
    const eligible=item=>profile?profile.eligible(item,skill):moneyEligible(item,level);
    const gp=products(d.Products||[]);
    const routes=moneyHuntRecipes(n,eligible).flatMap(recipe=>{
      const inputs=ingredients==='gather'?recipe.items.map(row=>({qty:row.Quantity,path:settings.source.paths.get(row.Item)})):[];
      if(inputs.some(row=>!row.path)||stock&&recipe.items.some(row=>(profile.stock.get(row.Item)||0)<Math.ceil(row.Quantity)))return [];
      const actionSeconds=hunts>0?3600/hunts:recipe.time;
      const byproducts=moneyInputByproducts(inputs,price);
      const cash=cost+inputs.reduce((sum,row)=>sum+row.qty*row.path.cash,0)+
        (ingredients==='bank'?recipe.items.reduce((sum,row)=>sum+row.Quantity*moneyQuote(row.Item),0):0);
      return [{gp:gp+byproducts,cash,inputs,byproducts,actionSeconds,seconds:actionSeconds+inputs.reduce((sum,row)=>sum+row.qty*row.path.seconds,0),
        note:(hunts>0?'Entered successful hunts/hour.':'Base hunting estimate with tracking and retries.')+
          ' Includes replacement traps. Ordinary species, without bait or journal bonuses.'}];
    });
    return routes.sort((a,b)=>moneyCycleHourly(b)-moneyCycleHourly(a))[0]||{gp,note:'No repeatable source for a compatible trap.'};
  }
  if(group==='Passive'){
    if(n.type==='RanchingAnimal')return {note:'Net rate needs the herd’s feeding, lifespan and replacement costs.'};
    const regrows=d.RegrowInterval>0?Math.max(0,d.Regrows||0):0;
    const seeds=d.Ingredients?.Items||[];
    const model=ingredients==='gather'?item=>item&&(settings.source.paths.get(item.id)||(!profile&&settings.seedSource(item,level))):null;
    const sources=model&&seeds.map(row=>model(publicNode('Item',row.Item),level));
    if(sources?.some(source=>!source))return {note:'Seed time unavailable. Banked mode shows the sell-price opportunity cost.'};
    if(stock&&seeds.some(row=>(profile.stock.get(row.Item)||0)<row.Quantity))return {note:'Insufficient seeds in the bank.'};
    const time=(d.BaseInterval+d.RegrowInterval*regrows)/1000;
    const seedSeconds=sources?sources.reduce((total,source,i)=>total+source.seconds*seeds[i].Quantity,0):0;
    const seedCash=sources?sources.reduce((total,source,i)=>total+(source.cash||0)*seeds[i].Quantity,0):products(seeds);
    const inputs=sources?sources.flatMap((path,i)=>path.used?[{path,qty:seeds[i].Quantity}]:[]):[];
    return {gp:products(d.Product?[d.Product]:[])*(1+regrows),cash:seedCash,seconds:time+seedSeconds,actionSeconds:time,inputs,
      note:'Per plot, including regrowth. '+(sources?'Seed acquisition is counted before planting.':'Seeds use their sell value.')+' Assumes healthy crops.'};
  }
  if(n.type==='GrainMillRecipe')return {note:'Production interval unavailable in the indexed recipe.'};
  if(group==='Thieving'){
    const tools=!profile&&moneyThievingTools(n,level);
    if(tools&&!tools.length&&moneyGates(n).some(req=>bare(req.Type)==='ToolbeltItemEquipped')){
      return {note:'Required tool replacement time is unavailable.'};
    }
    const requiredTool=tools?.[0];
    const keyBoost=requiredTool&&moneyBoosts(n,level,settings.source,price).find(row=>row.node===requiredTool);
    const cycle=moneyThievingCycle(n,level,keyBoost?.values||{},settings.source,price);
    return cycle?{...cycle,requiredTool,note:'Base success, stuns and food replacement.'}:{note:'Food replacement route unavailable.'};
  }
  const mining=skill==='Mining'&&(profile?.mining?.(n)||miningCycle(n));
  const sightings=moneySightingsInput(n,mining);
  if(sightings){
    const {item,quantity}=sightings;
    const gp=[...moneyGatheredOutputs(entry,mining.active,mining)].reduce((sum,[id,qty])=>sum+qty*price(id),0);
    if(ingredients!=='bank'){
      const path=settings.source?.paths.get(item.id);
      if(!path)return {gp,note:'Consumes a Sightings Log on every hit. Log acquisition time is unavailable.'};
      const inputs=[{qty:quantity,path}], byproducts=moneyInputByproducts(inputs,price);
      return {gp:gp+byproducts,cash:path.cash*quantity,seconds:mining.active+path.seconds*quantity,actionSeconds:mining.active,inputs,byproducts,
        note:'Includes mining and the expected time to obtain sightings logs, scaled by Astrology level.'};
    }
    const available=profile?(profile.stock.get(item.id)||0)+(settings.save.toolbelts.get('Mining')?.get(namespaced('MiningSightingsLog'))?.id===item.id?
      settings.save.toolbelts.get('Mining').get(namespaced('MiningSightingsLog')).quantity:0):null;
    if(available!==null&&available<=0)return {note:'No matching Sightings Logs found in the save.'};
    return {gp,cash:moneyQuote(item.id)*quantity,seconds:mining.active,actionSeconds:mining.active,sightings:{item,quantity,available,interval:mining.interval},
      note:'Uses '+number(quantity)+' Sightings Logs per expected break. Rate applies while logs last.'};
  }
  const recurring=moneyRecurringInputs(n), currenciesIn=d.Ingredients?.Currencies||[];
  if(!recurring||currenciesIn.some(row=>bare(row.Currency)!=='GoldPieces'))return {note:'Required charges or non-GP inputs are unpriced.'};
  const inputs=ingredients==='gather'?recurring.map(row=>({qty:row.Quantity,path:settings.source.paths.get(row.Item)})):[];
  if(inputs.some(row=>!row.path))return {note:'No verified recurring source for one or more ingredients.'};
  if(stock&&recurring.some(row=>(profile.stock.get(row.Item)||0)<row.Quantity))return {note:'Insufficient stock for a batch.'};
  const active=mining?.active??entry.seconds;
  const output=moneyGatheredOutputs(entry,active,mining);
  const sales=[...output].reduce((total,[id,qty])=>total+qty*price(id),0)*moneySuccess(entry,level)+
    (bare(d.CurrencyReward?.Currency)==='GoldPieces'?value(d.CurrencyReward):0);
  const byproducts=moneyInputByproducts(inputs,price);
  const cash=currencies(currenciesIn)+inputs.reduce((total,row)=>total+row.qty*row.path.cash,0)+
    (ingredients==='bank'?recurring.reduce((total,row)=>total+row.Quantity*moneyQuote(row.Item),0):0);
  const seconds=active+inputs.reduce((total,row)=>total+row.qty*row.path.seconds,0);
  return {gp:sales+byproducts,cash,seconds,actionSeconds:active,inputs,byproducts,note:ingredients==='bank'?'Banked inputs valued at shop sell prices.':'Includes time to gather and process inputs.'};
}

function moneyExplorer(params) {
  const entries=moneyExplorerEntries(), classes=[...new Set(entries.map(row=>row.skill))].sort(collator.compare);
  const selected=classes.includes(params.get('skill'))?params.get('skill'):'All';
  const level=moneyRepairNumbers(params.get('level'));
  const detail=byKey.get(params.get('action'));
  const query=(params.get('q')||params.get('method')||'').slice(0,80);
  const quantity=key=>Math.max(0,Math.min(1e9,Number(params.get(key))||0));
  const pace=quantity('pace');
  const ingredients=params.get('ingredients')==='bank'?'bank':'gather';
  const settings={level,price:moneyOpenValue,kills:quantity('kills'),clears:quantity('clears'),
    hunts:quantity('hunts'),cost:quantity('cost'),ingredients,seedSource:farmingSeedModel(level)};
  main.innerHTML='<h1>Money Making Guide</h1>'+moneyViewTabs('')+
    '<p>Compare modeled setups with their supply time. Containers use whichever earns more on average: selling them or opening them.</p>'+
    '<form id="money-explorer"><div class="combat-fields">'+
    '<label>Skill <select name="skill">'+['All',...classes].map(id=>moneyOption(id,id==='All'?'All skills':id,selected)).join('')+'</select></label>'+
    '<label>Level <input type="number" name="level" min="1" max="99" value="'+level+'"></label>'+
    '<label>Search <input name="q" type="search" maxlength="80" value="'+escape(query)+'" placeholder="Action, skill or area"></label>'+
    '<label>Ingredients <select name="ingredients">'+moneyOption('gather','Gather and craft',ingredients)+moneyOption('bank','Use banked stock',ingredients)+'</select></label>'+
    '</div><details class="money-estimate-options"'+(settings.kills||settings.clears||settings.hunts||settings.cost?' open':'')+
    '><summary>Combat and hunting rates</summary><p class="wiki-note">Reference combat rates use base melee damage and food replacement. Enter your measured pace including respawns and restocking. Hunting pace excludes trap preparation.</p><div class="combat-fields">'+
    [['kills','Kills/hour'],['clears','Clears/hour'],['hunts','Successful hunts/hour'],['cost','Extra supplies per kill, clear or hunt (GP)']]
      .map(([key,label])=>'<label>'+label+' <input name="'+key+'" type="number" min="0" max="1000000000" step="any" value="'+(settings[key]||'')+'"></label>').join('')+
    '</div></details><div class="combat-fields"><button>Compare</button></div></form><div id="money-explorer-result" aria-live="polite"></div>';
  const panel=main.querySelector('#money-explorer-result'), form=main.querySelector('#money-explorer');
  form.addEventListener('submit',event=>{
    event.preventDefault();
    location.hash=route('money',Object.fromEntries(new FormData(form)));
  });
  const render=()=>{
    const baseline=moneySourceModel(level);
    const extraSources=ingredients==='gather'?[...moneyExplorerSources(settings,null,level),...moneySupplementSources(null,level,baseline)]:[];
    settings.source=extraSources.length?moneySourceModel(level,null,null,null,null,extraSources):baseline;
    const filtered=entries.filter(({n,skill,level:required})=>{
      if(selected!=='All'&&skill!==selected)return false;
      const searchable=[n.name,skill,human(n.data.Location||n.data.Category||''),...(skill==='Combat'?(payload.monsters.enemies[bare(n.id)]?.locations||[]).map(row=>row.name):[])];
      if(query&&!searchable.some(text=>text.toLowerCase().includes(query.toLowerCase())))return false;
      return (!required||required<=level)&&moneyEligible(n,level,true);
    });
    const boostedKey=params.get('boost')||'best';
    const rows=filtered.map(entry=>{
      const custom=detail===entry.n;
      const active=custom&&pace>0?{kills:pace,clears:pace,hunts:pace}:{};
      const base=moneyExplorerCycle(entry,{...settings,...active});
      let cycle=base, combo=null;
      const canBoost=base.actionSeconds>0&&(ingredients==='gather'?(entry.group==='Gathering'||entry.n.type==='ArtisanRecipe'):
        entry.group==='Gathering'&&(base.sightings||moneyRecurringInputs(entry.n)?.length===0));
      const groups=canBoost?moneyCombinationGroups(entry,level,settings.source):[];
      const boosters=custom&&canBoost?[...new Map(groups.flat()
        .map(booster=>[booster.node.key,booster])).values()]:[];
      const boost=boosters.find(option=>option.node.key===boostedKey);
      if(boost){
        const modified=moneyCombinationCycle(entry,level,[boost],base,false,settings.price);
        if(modified){cycle={...modified,note:'Includes '+boost.node.name+' and its repeatable supplies.'};combo={gear:[boost],cycle};}
      }else if(canBoost&&(!custom||boostedKey!=='base')){
        const result=moneyFindCombination(entry,level,base,groups,settings.price);
        if(result.rate>moneyCycleHourly(base)){
          combo=result;
          cycle={...result.cycle,note:result.cycle.sightings?'Optimized setup while banked Sightings Logs last.':
            'Optimized setup with supply time.'};
        }
      }else if(entry.group==='Thieving'&&base.seconds>0&&(!custom||boostedKey!=='base')){
        const result=moneyThievingScenario(entry.n,level,base,settings.source,settings.price,base.requiredTool);
        if(result.combined){
          combo={gear:result.loadout.items.map(row=>({node:row.node,mods:row.used})),cycle:result.cycle};
          cycle={...result.cycle,requiredTool:base.requiredTool,note:'Optimized thieving setup with stun and food time.'};
        }
      }
      const conditional=moneyGates(entry.n).some(moneyQuestGate);
      if(conditional)cycle={...cycle,note:'Active quest stage only. '+(cycle.note||'')};
      return {entry,cycle,base,combo,boosters,conditional,rate:cycle.seconds>0?moneyCycleHourly(cycle):null};
    }).sort((a,b)=>Number(a.conditional)-Number(b.conditional)||(b.rate??-Infinity)-(a.rate??-Infinity)||collator.compare(a.entry.n.name,b.entry.n.name));
    const size=30,last=Math.max(1,Math.ceil(rows.length/size));
    const page=Math.min(last,Math.max(1,Math.trunc(Number(params.get('page')))||1));
    const current=Object.fromEntries(params);
    delete current.view;
    delete current.open;
    delete current.save;
    const url=(values)=>route('money',{...current,...values});
    const pageNav=()=>'<p>'+ (page>1?'<a href="'+url({page:page-1})+'">Previous</a> · ':'')+
      'Page '+number(page)+' of '+number(last)+(page<last?' · <a href="'+url({page:page+1})+'">Next</a>':'')+'</p>';
    const picked=detail?rows.find(row=>row.entry.n===detail):null;
    const entryLink=({entry,cycle,combo})=>moneyStrategyLink(entry,level,null,
      moneyRows().includes(entry)?moneyUrl(entry.n,level):url({action:entry.n.key,pace:'',boost:''}),
      {cycle,gear:combo?.gear,price:settings.price});
    const setupControl=picked&&(picked.combo||picked.boosters.length||picked.entry.group==='Thieving');
    const methodOptions=picked&&(['Combat','Hunt','Clear'].includes(picked.entry.group)||setupControl)?
      '<form data-method-options class="combat-fields">'+
      (['Combat','Hunt','Clear'].includes(picked.entry.group)?'<label>Per-hour pace for this method <input name="pace" type="number" min="0" max="1000000000" step="any" value="'+(pace||'')+'"></label>':'')+
      (setupControl?'<label>Setup <select name="boost">'+moneyOption('best','Best modeled setup',boostedKey)+moneyOption('base','Base setup',boostedKey)+
        picked.boosters.sort((a,b)=>collator.compare(a.node.name,b.node.name)).map(option=>moneyOption(option.node.key,option.node.name,boostedKey)).join('')+'</select></label>':'')+
      '<button>Update estimate</button></form>':'';
    const markup='<p>'+number(rows.length)+' methods · '+number(rows.filter(row=>row.rate!==null).length)+' with an estimate</p>'+
      (picked?'<section><h2>'+link(picked.entry.n,true)+'</h2>'+methodOptions+'<p>'+escape(picked.cycle.note||'')+'</p>'+
        (moneyRows().includes(picked.entry)?'<p><a href="'+moneyUrl(picked.entry.n,level)+'">Open strategy and setups</a></p>':'')+
        (picked.rate===null?(Number.isFinite(picked.cycle.gp)?'<p>Expected gross payout: '+moneyAmount(picked.cycle.gp).html+'</p>':''):
          formatV2OriginalTable(['Gross per cycle','Cost per cycle','Cycle time','Net GP/hour'],[[moneyAmount(picked.cycle.gp),moneyAmount(picked.cycle.cash),numericCell(picked.cycle.seconds,' s'),moneyAmount(picked.rate)]]))+
        (picked.combo?'<p>Base profit/hour '+moneyAmount(moneyCycleHourly(picked.base)).html+'</p>'+
          (picked.combo.gear.length?wikiSaveDetails('Equipment and permanent bonuses',table(['Source','Requirements'],
            picked.combo.gear.map(({node})=>[readerBoosterName(node),readerBoosterRequirements(node)]))):'')+
          (picked.cycle.priority?'<p>Priority catch '+guideV2Ref('Item',picked.cycle.priority.item)+'.</p>':''):'')+
        (picked.cycle.requiredTool?'<p>Equip '+link(picked.cycle.requiredTool,true)+' for this rate. It stays equipped between attempts.</p>':'')+
        (picked.cycle.byproducts>0?'<p>Included supply byproducts: '+moneyAmount(picked.cycle.byproducts).html+' per cycle.</p>':'')+
        (picked.cycle.sightings?'<p>Required '+link(picked.cycle.sightings.item,true)+
          (picked.cycle.sightings.available!==null?' · '+number(picked.cycle.sightings.available)+' owned · '+
            dropEstimateTime(picked.cycle.sightings.available*picked.cycle.sightings.interval)+' of mining':'')+'</p>':'')+
        (picked.cycle.inputs?.length?moneyRouteTable(picked.cycle.inputs):'')+
        '<p>Requirements '+guideV2Requirements(picked.entry.n)+'</p></section>':'')+
      (rows.length?pageNav()+table(['Strategy','Required skills','Net GP/hour','Basis'],rows.slice((page-1)*size,page*size).map(({entry,cycle,rate,combo})=>
        [entryLink({entry,cycle,combo}),moneyRequiredSkills(entry,entry.group==='Thieving'?[]:cycle.inputs||[]),rate===null?'—':moneyAmount(rate),
          escape(cycle.note||'Saved setup')]),true)+pageNav():'<p>No methods match your filters.</p>');
    panel.innerHTML=markup;
    panel.querySelector('[data-method-options]')?.addEventListener('submit',event=>{
      event.preventDefault();
      location.hash=url(Object.fromEntries(new FormData(event.currentTarget)));
    });
  };
  render();
}
