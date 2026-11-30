function moneyViewTabs(view) {
  return '<nav class="save-shortcuts" aria-label="Money making views">'+
    [['','Best Overall'],['personal','Best for My Save'],['all','All Methods']]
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
    ['Enemy','Combat','Combat']
  ]) for(const n of byType.get(type)||[]) if(!entries.has(n.key))add(n,skill,group);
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

function moneyExplorerSources({kills,clears,cost},profile,level) {
  const allowed=node=>profile?profile.eligible(node,null,{deferLoadout:true}):moneyEligible(node,level);
  if(!kills&&!clears)return [];
  return [
    ...(kills>0?(byType.get('Enemy')||[]).filter(node=>allowed(node)&&moneyEncounterLocations(node).some(allowed))
      .map(node=>[node,kills,node.data.Drops]):[]),
    ...(clears>0?(byType.get('Dungeon')||[]).filter(allowed).map(node=>[node,clears,node.data.Rewards]):[])
  ].flatMap(([node,pace,rewards])=>{
    const items=new Map();
    const add=(item,qty)=>{if(item&&qty>0)items.set(item,(items.get(item)||0)+qty);};
    for(const row of rewards?.FixedItems||[])add(row.Item,moneyAverage(row));
    for(const {Chance=1,Table=[]} of rewards?.ItemTables||[]){
      const total=Table.reduce((sum,row)=>sum+row.Weight,0);
      if(total>0)for(const row of Table)add(row.Item,moneyAverage(row)*row.Weight*Chance/total);
    }
    return items.size?[{node,time:3600/pace,items:[],cash:cost,outputs:[...items].map(([id,qty])=>({id,qty}))}]:[];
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
    if(profile&&!locations.some(area=>profile.eligible(area,null,{deferLoadout:true})))return {note:'No eligible area confirmed in this save.'};
    const {gp}=moneyLootValue(d.Drops,price);
    if(kills>0)return measured(kills,gp,'Per kill at your entered pace.');
    const original=moneyRows().find(row=>row.n===n&&row.group==='Combat');
    const base=!profile&&original?moneyCombatEstimate(original,level).best:null;
    return base?{gp,cash:base.cost,seconds:base.seconds,note:'Reference melee setup, including food replacement.'}:
      {gp,note:'Enter kills per hour for this encounter.'};
  }
  if(n.type==='Dungeon')return measured(clears,moneyLootValue(d.Rewards,price).gp,'Per clear. Only dungeon completion rewards count.');
  if(n.type==='AgilityCourse') {
    const reward=d.CompletionRewards||{}, entryCost=d.EntryCost||{};
    const consumes=entryCost.Items?.length||entryCost.Currencies?.some(row=>bare(row.Currency)!=='GoldPieces');
    if(consumes)return {note:'Has an entry cost outside the priced GP model.'};
    return measured(clears,moneyLootValue(reward,price).gp,'Standard completion rewards. Timed bonuses are excluded.',currencies(entryCost.Currencies||[]));
  }
  if(group==='Hunt')return measured(hunts,products(d.Products||[]),'Ordinary species. Enter successful hunts per hour and the average trap and bait cost per success.');
  if(group==='Passive'){
    if(n.type==='RanchingAnimal')return {note:'Net rate needs the herd’s feeding, lifespan and replacement costs.'};
    const regrows=d.RegrowInterval>0?Math.max(0,d.Regrows||0):0;
    const seeds=d.Ingredients?.Items||[];
    const model=ingredients==='gather'?(profile?item=>item&&settings.source.paths.get(item.id):settings.seedSource):null;
    const sources=model&&seeds.map(row=>model(publicNode('Item',row.Item),level));
    if(sources?.some(source=>!source))return {note:'Seed time unavailable. Banked mode shows the sell-price opportunity cost.'};
    const time=(d.BaseInterval+d.RegrowInterval*regrows)/1000;
    const seedSeconds=sources?sources.reduce((total,source,i)=>total+source.seconds*seeds[i].Quantity,0):0;
    const seedCash=sources?sources.reduce((total,source,i)=>total+(source.cash||0)*seeds[i].Quantity,0):products(seeds);
    return {gp:products(d.Product?[d.Product]:[])*(1+regrows),cash:seedCash,seconds:time+seedSeconds,
      note:'Per plot, including regrowth. '+(sources?'Seed acquisition is counted before planting.':'Seeds use their sell value.')+' Assumes healthy crops.'};
  }
  if(n.type==='GrainMillRecipe')return {note:'Production interval unavailable in the indexed recipe.'};
  if(group==='Thieving'){
    const cycle=moneyThievingCycle(n,level,{},settings.source);
    return cycle?{...cycle,note:'Base success, stuns and food replacement.'}:{note:'Food replacement route unavailable.'};
  }
  const mining=skill==='Mining'&&(profile?.mining?.(n)||miningCycle(n));
  const sightings=moneySightingsInput(n,mining);
  if(sightings){
    if(ingredients!=='bank')return {note:'Consumes a Sightings Log on every hit. Choose banked stock to estimate mining time while logs last.'};
    const {item,quantity}=sightings;
    const available=profile?(profile.stock.get(item.id)||0)+(settings.save.toolbelts.get('Mining')?.get(namespaced('MiningSightingsLog'))?.id===item.id?
      settings.save.toolbelts.get('Mining').get(namespaced('MiningSightingsLog')).quantity:0):null;
    if(available!==null&&available<=0)return {note:'No matching Sightings Logs found in the save.'};
    const gp=[...moneyGatheredOutputs(entry,mining.active,mining)].reduce((sum,[id,qty])=>sum+qty*price(id),0);
    return {gp,cash:moneyQuote(item.id)*quantity,seconds:mining.active,sightings:{item,quantity,available,interval:mining.interval},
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
  return {gp:sales+byproducts,cash,seconds,inputs,byproducts,note:ingredients==='bank'?'Banked inputs valued at shop sell prices.':'Includes time to gather and process inputs.'};
}

function moneyExplorer(params) {
  const entries=moneyExplorerEntries(), classes=[...new Set(entries.map(row=>row.skill))].sort(collator.compare);
  const selected=classes.includes(params.get('skill'))?params.get('skill'):'All';
  const level=moneyRepairNumbers(params.get('level')), bySave=params.get('save')==='1';
  const detail=byKey.get(params.get('action'));
  const query=(params.get('q')||'').slice(0,80);
  const quantity=key=>Math.max(0,Math.min(1e9,Number(params.get(key))||0));
  const pace=quantity('pace');
  const ingredients=params.get('ingredients')==='bank'?'bank':'gather', open=params.get('open')==='1';
  const settings={level,price:open?moneyOpenValue:moneyQuote,kills:quantity('kills'),clears:quantity('clears'),
    hunts:quantity('hunts'),cost:quantity('cost'),ingredients,seedSource:farmingSeedModel(level)};
  main.innerHTML='<h1>Money Making Guide</h1>'+moneyViewTabs('all')+
    '<p>Compare the full catalog at base rates or use your save for supported setups. Choose a method to see what its estimate includes.</p>'+
    '<form id="money-explorer"><div class="combat-fields">'+
    '<label>Skill <select name="skill">'+['All',...classes].map(id=>moneyOption(id,id==='All'?'All skills':id,selected)).join('')+'</select></label>'+
    '<label>Level <input type="number" name="level" min="1" max="99" value="'+level+'"></label>'+
    '<label>Search <input name="q" type="search" maxlength="80" value="'+escape(query)+'" placeholder="Action, skill or area"></label>'+
    '<label>Ingredients <select name="ingredients">'+moneyOption('gather','Gather and craft',ingredients)+moneyOption('bank','Use banked stock',ingredients)+'</select></label>'+
    '</div><details class="money-estimate-options"'+(settings.kills||settings.clears||settings.hunts||settings.cost?' open':'')+
    '><summary>Combat and hunting rates</summary><div class="combat-fields">'+
    [['kills','Kills/hour'],['clears','Clears/hour'],['hunts','Successful hunts/hour'],['cost','Supplies per kill, clear or hunt (GP)']]
      .map(([key,label])=>'<label>'+label+' <input name="'+key+'" type="number" min="0" max="1000000000" step="any" value="'+(settings[key]||'')+'"></label>').join('')+
    '</div></details><div class="combat-fields"><label><input name="open" type="checkbox" value="1"'+(open?' checked':'')+'> Open containers when worth more</label>'+
    '<label><input name="save" type="checkbox" value="1"'+(bySave?' checked':'')+'> Use my save</label><button>Compare</button></div></form>'+
    '<div id="money-explorer-save">'+(bySave?wikiSaveControls():'')+'</div><div id="money-explorer-result" aria-live="polite"></div>';
  const panel=main.querySelector('#money-explorer-result'), form=main.querySelector('#money-explorer');
  form.addEventListener('submit',event=>{
    event.preventDefault();
    location.hash=route('money',{view:'all',...Object.fromEntries(new FormData(form))});
  });
  const render=save=>{
    if(!panel.isConnected)return;
    if(bySave&&!save){panel.textContent='Import a save to compare methods available to your character.';return;}
    const analysis=save?(wikiLocalSaveState().analysis ||=wikiSaveAdvice(save)):null;
    const profile=analysis?.profile;
    const extraSources=ingredients==='gather'?moneyExplorerSources(settings,profile,level):[];
    settings.source=extraSources.length?moneySourceModel(level,null,null,null,profile,extraSources):analysis?.model||moneySourceModel(level);
    settings.save=save;
    settings.stock=Boolean(profile&&ingredients==='bank');
    const personal=new Map((analysis?.gold||[]).map(row=>[row.entry.n.key,row]));
    const filtered=entries.filter(({n,skill,level:required})=>{
      if(selected!=='All'&&skill!==selected)return false;
      const searchable=[n.name,skill,human(n.data.Location||n.data.Category||''),...(skill==='Combat'?(payload.monsters.enemies[bare(n.id)]?.locations||[]).map(row=>row.name):[])];
      if(query&&!searchable.some(text=>text.toLowerCase().includes(query.toLowerCase())))return false;
      if(!profile)return (!required||required<=level)&&moneyEligible(n,level);
      if(required>profile.levelFor(skill))return false;
      if(profile.eligible(n,skill,{deferLoadout:true}))return true;
      if(skill!=='Mining'||ingredients!=='bank')return false;
      const item=moneySightingsInput(n,miningCycle(n))?.item;
      if(!item||!(profile.stock.get(item.id)>0))return false;
      const slots=new Map(save.toolbelts.get('Mining')).set(namespaced('MiningSightingsLog'),{id:item.id,quantity:1});
      const withLogs={...save,toolbelts:new Map(save.toolbelts).set('Mining',slots)};
      return wikiSaveProfile(withLogs).eligible(n,skill,{deferLoadout:true});
    });
    const boostedKey=params.get('boost');
    const rows=filtered.map(entry=>{
      const supported=ingredients==='gather'&&!open&&!extraSources.length?personal.get(entry.n.key):null;
      const atLevel=profile&&entry.level?profile.levelFor(entry.skill):level;
      const custom=detail===entry.n;
      const active=custom&&pace>0?{kills:pace,clears:pace,hunts:pace}:{};
      let cycle=moneyExplorerCycle(entry,{...settings,...active,level:atLevel},profile,supported);
      const canBoost=custom&&!profile&&ingredients==='gather'&&cycle.seconds>0&&
        (entry.group==='Gathering'||entry.n.type==='ArtisanRecipe');
      const boosters=canBoost?[...new Map(moneyCombinationGroups(entry,atLevel).flat()
        .map(booster=>[booster.node.key,booster])).values()]:[];
      const boost=boosters.find(option=>option.node.key===boostedKey);
      if(boost){
        const base=moneySupply(entry,atLevel);
        const modified=base&&moneyCombinationCycle(entry,atLevel,[boost],base,false,settings.price);
        if(modified)cycle={...modified,note:'Includes '+boost.node.name+' and its repeatable supplies.'};
      }
      return {entry,cycle,boosters,rate:cycle.seconds>0?moneyCycleHourly(cycle):null};
    }).sort((a,b)=>(b.rate??-Infinity)-(a.rate??-Infinity)||collator.compare(a.entry.n.name,b.entry.n.name));
    const size=30,last=Math.max(1,Math.ceil(rows.length/size));
    const page=Math.min(last,Math.max(1,Math.trunc(Number(params.get('page')))||1));
    const url=(values)=>route('money',{...Object.fromEntries(params),view:'all',...values});
    const pageNav=()=>'<p>'+ (page>1?'<a href="'+url({page:page-1})+'">Previous</a> · ':'')+
      'Page '+number(page)+' of '+number(last)+(page<last?' · <a href="'+url({page:page+1})+'">Next</a>':'')+'</p>';
    const picked=detail?rows.find(row=>row.entry.n===detail):null;
    const entryLink=entry=>'<a class="row-link" href="'+url({action:entry.n.key,pace:'',boost:''})+'">'+icon(entry.n)+escape(entry.n.name)+'</a>';
    const methodOptions=picked&&(['Combat','Hunt','Clear'].includes(picked.entry.group)||picked.boosters.length)?
      '<form data-method-options class="combat-fields">'+
      (['Combat','Hunt','Clear'].includes(picked.entry.group)?'<label>Per-hour pace for this method <input name="pace" type="number" min="0" max="1000000000" step="any" value="'+(pace||'')+'"></label>':'')+
      (picked.boosters.length?'<label>Compare an individual booster <select name="boost">'+moneyOption('','No booster',boostedKey)+
        picked.boosters.sort((a,b)=>collator.compare(a.node.name,b.node.name)).map(option=>moneyOption(option.node.key,option.node.name,boostedKey)).join('')+'</select></label>':'')+
      '<button>Update estimate</button></form>':'';
    const markup='<p>'+number(rows.length)+' methods · '+number(rows.filter(row=>row.rate!==null).length)+' with an estimate</p>'+
      (picked?'<section><h2>'+link(picked.entry.n,true)+'</h2>'+methodOptions+'<p>'+escape(picked.cycle.note||'Uses eligible boosts from your save.')+'</p>'+
        (picked.rate===null?(Number.isFinite(picked.cycle.gp)?'<p>Expected gross payout: '+moneyAmount(picked.cycle.gp).html+'</p>':''):
          formatV2OriginalTable(['Gross per cycle','Cost per cycle','Cycle time','Net GP/hour'],[[moneyAmount(picked.cycle.gp),moneyAmount(picked.cycle.cash),numericCell(picked.cycle.seconds,' s'),moneyAmount(picked.rate)]]))+
        (picked.cycle.byproducts>0?'<p>Included supply byproducts: '+moneyAmount(picked.cycle.byproducts).html+' per cycle.</p>':'')+
        (picked.cycle.sightings?'<p>Required '+link(picked.cycle.sightings.item,true)+
          (picked.cycle.sightings.available!==null?' · '+number(picked.cycle.sightings.available)+' owned · '+
            dropEstimateTime(picked.cycle.sightings.available*picked.cycle.sightings.interval)+' of mining':'')+'</p>':'')+
        (picked.cycle.inputs?.length?moneyRouteTable(picked.cycle.inputs):'')+
        '<p>Requirements '+guideV2Requirements(picked.entry.n)+'</p></section>':'')+
      (rows.length?pageNav()+table(['Method','Skill','Net GP/hour','Basis'],rows.slice((page-1)*size,page*size).map(({entry,cycle,rate})=>
        [entryLink(entry),entry.skill==='Combat'?combatSwordsIcon()+'<a href="#/categoria?id=combat">Combat</a>':guideV2Ref('Skill',entry.skill),
          rate===null?'—':moneyAmount(rate),escape(cycle.note||'Saved setup')]),true)+pageNav():'<p>No methods match your filters.</p>');
    if(profile)wikiSavePrivateMarkup(panel,markup);else panel.innerHTML=markup;
    panel.querySelector('[data-method-options]')?.addEventListener('submit',event=>{
      event.preventDefault();
      location.hash=url(Object.fromEntries(new FormData(event.currentTarget)));
    });
  };
  if(bySave)wikiBindSaveControls(main,render);else render(null);
}
