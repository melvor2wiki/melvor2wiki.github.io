function trainingEligible(node, levelFor, unlocked = false, toolId) {
  if (!node) return false;
  const clauses = [];
  for (const gate of [...moneyGates(node),...(node.data.SecondaryRequirements||[])]) {
    const type = bare(gate.Type);
    const matches = type === 'Level'
      ? levelFor(bare(gate.Data?.Component?.Entity || '')) >= gate.Data?.Level
      : type === 'ToolbeltItemEquipped' && toolId != null
        ? gate.Data?.Item === toolId && (gate.Data?.Quantity ?? 1) === 1
        : unlocked && !/Quest(?:Step|Task|Active)|DemoLocked/.test(type);
    if (gate.Data?.IsOr && clauses.length) clauses[clauses.length - 1] ||= matches;
    else clauses.push(matches);
  }
  return clauses.every(Boolean);
}

function trainingXP(level) {
  let sum = 0;
  for (let i = 1; i < level; i++) sum += Math.floor(i + 300 * 2 ** (i / 7));
  return Math.floor(sum / 4);
}

function trainingTime(seconds) {
  if (seconds >= 86400) return guideV2Num(seconds / 86400, ' d');
  if (seconds >= 3600) return guideV2Num(seconds / 3600, ' h');
  if (seconds >= 60) return guideV2Num(seconds / 60, ' min');
  return guideV2Num(seconds, ' s');
}

// Chests and their interchangeable tools come from the live game records.
function trainingChestRows() {
  return (byType.get('ThievingRecipe')||[]).flatMap(node=>{
    if(bare(node.data.RecipeType)!=='Chest')return [];
    const tools=moneyGates(node).filter(g=>bare(g.Type)==='ToolbeltItemEquipped'&&bare(g.Data?.Component?.Entity||'')==='Thieving')
      .map(g=>publicNode('Item',g.Data.Item)).filter(Boolean);
    const capability=item=>item.data.Capabilities?.[namespaced('Toolbelt')];
    const lockpick=tools.find(item=>capability(item)?.ConsumesOn?.some(trigger=>
      bare(trigger.Type)==='ThievingActionPerformed'&&bare(trigger.Data?.RecipeType||'')==='Chest'&&
      !trigger.Data.SuccessfulActionOnly&&!trigger.Data.FailedActionOnly&&trigger.Data.Chance==null&&!trigger.Data.Conditions?.length));
    if(!lockpick)return []; // Quest locks are not repeatable training targets.
    const key=tools.find(item=>item!==lockpick&&capability(item)&&!capability(item).ConsumesOn?.length);
    if(!key)return [];
    const mods={};
    for(const mod of capability(key).Bonuses?.Component||[]){
      const scope=mod.LocalContext||{},stat=mod.Stat?.Name;
      if(scope.Recipe!==node.id||bare(scope.Component?.Entity||'')!=='Thieving'||
        scope.Category&&scope.Category!==node.data.Category||scope.RecipeType&&scope.RecipeType!==node.data.RecipeType||
        mod.Condition||mod.Scaling||mod.FromContext||!Number.isFinite(mod.Value))continue;
      mods[stat]=(mods[stat]||0)+mod.Value;
    }
    const level=guideV2Level(node,'Thieving');
    const upgrade=(byType.get('ItemUpgrade')||[]).find(candidate=>candidate.data.UpgradedItem===key.id);
    const parts=(upgrade?.data.Costs?.Items||[]).map(part=>({...part,source:(byType.get('ThievingRecipe')||[]).find(target=>
      ['CommonDropTable','RareDropTable','CompletionDropTable'].some(field=>target.data[field]?.some(drop=>drop.Item===part.Item)))}));
    return [{node,level,key,lockpick,mods,parts}];
  }).sort((a,b)=>a.level-b.level);
}

function trainingDistractionGroups() {
  return (byType.get('ThievingLocation')||[]).flatMap(location=>{
    const distractions=(location.data.AvailableDistractions||[]).map(id=>publicNode('ThievingDistraction',id)).filter(Boolean);
    return distractions.length?[{location,distractions}]:[];
  });
}

function trainingDistractionUnlocked(save,profile,distraction) {
  const groups=[];
  for(const gate of distraction.data.Requirements||[]){
    const data=gate.Data||{};
    const match=bare(gate.Type)==='AgilityTechniqueLevel'
      ? wikiSaveLevel(save.techniques?.get(data.Technique)||0)>=data.Level
      : Boolean(profile.test(gate,distraction));
    if(data.IsOr&&groups.length)groups[groups.length-1] ||= match;
    else groups.push(match);
  }
  return groups.length>0&&groups.every(Boolean);
}

function trainingDistractionMods(groups,active) {
  return new Map(groups.map(({location,distractions})=>{
    const values={};
    for(const distraction of distractions){
      if(!active.has(location.id+'|'+distraction.id))continue;
      for(const mod of distraction.data.Bonuses||[]){
        const stat=mod.Stat?.Name, context=mod.LocalContext||{};
        // The game binds the Placeholder category to the location that supplies the distraction.
        if(!['PercentPerception','FlatPerception','PercentInterval','FlatInterval','PercentStunInterval',
          'FlatStunInterval','StunAvoidanceChance','FlatStealth','PercentStealth'].includes(stat)||
          !Number.isFinite(mod.Value)||mod.Condition||mod.Scaling||mod.FromContext||context.Recipe||context.RecipeType||
          context.Category&&context.Category!=='Placeholder:Placeholder'&&context.Category!==location.id||
          context.Component?.Entity&&bare(context.Component.Entity)!=='Thieving')continue;
        values[stat]=(values[stat]||0)+mod.Value;
      }
    }
    return [location.id,values];
  }));
}

function trainingThievingMods(profile,node,chestMods={}) {
  const local=profile.distractionMods?.get(node.data.Category)||{};
  const values=profile.savedThieving?.(node,Boolean(Object.keys(chestMods).length))||{};
  for(const [stat,amount] of [...Object.entries(chestMods),...Object.entries(local)])values[stat]=(values[stat]||0)+amount;
  values.FlatStealth=(values.FlatStealth||0)+(profile.stealth||0);
  values.PercentInterval=(values.PercentInterval||0)-(profile.speed||0)/100;
  return values;
}

function trainingChestLevel(profile,level,id) {
  return id==='Thieving'?level:id==='Hunting'?profile.hunting:profile.support;
}

function trainingLockpickSupply(item,level,profile) {
  let best=null;
  for(const node of byType.get('ThievingRecipe')||[]){
    if(!trainingEligible(node,id=>trainingChestLevel(profile,level,id),false,''))continue;
    const d=node.data,mods=trainingThievingMods(profile,node);
    const weighted=(rows=[])=>{
      const pool=rows||[],total=pool.reduce((sum,row)=>sum+(row.Weight||0),0);
      return total>0?pool.filter(row=>row.Item===item.id).reduce((sum,row)=>sum+moneyAverage(row)*row.Weight/total,0):0;
    };
    const perWin=weighted(d.CommonDropTable)*d.BaseCommonLootChance+weighted(d.RareDropTable)*d.BaseRareLootChance||0;
    const perClear=weighted(d.CompletionDropTable);
    if((!perWin&&!perClear)||!(d.BaseExperience>0))continue;
    const timing=thievingTiming(node,level,mods);
    const quantity=timing.wins*perWin+perClear;
    if(!(quantity>0)||!(timing.seconds>0)||!Number.isFinite(timing.seconds))continue;
    const candidate={node,seconds:timing.seconds/quantity,xp:d.BaseExperience/quantity};
    if(!best||candidate.seconds<best.seconds)best=candidate;
  }
  return best;
}

function trainingChestComparison(chests, profile) {
  const hasTool=(chest,tool,level)=>trainingEligible(chest.node,id=>trainingChestLevel(profile,level,id),false,tool.id)
    &&trainingEligible(tool,id=>trainingChestLevel(profile,level,id),false,'');
  const percent=value=>guideV2Num(value*100,'%');
  const rows=chests.map(chest=>{
    const {node,level,key,lockpick,mods,parts}=chest;
    const current=Math.max(profile.from,level);
    const hunting=Math.max(0,...moneyGates(node).filter(g=>bare(g.Type)==='Level'&&bare(g.Data?.Component?.Entity||'')==='Hunting').map(g=>g.Data.Level));
    const ownsKey=profile.chestKeys.has(key.id);
    const tool=ownsKey?key:profile.allowLockpicks?lockpick:null;
    const unlocked=tool&&hasTool(chest,tool,current);
    const timing=unlocked?thievingTiming(node,current,trainingThievingMods(profile,node,ownsKey?mods:{})):null;
    const rate=timing?node.data.BaseExperience*(1+profile.xpBonus/100)/timing.seconds:null;
    const ownedParts=parts.filter(part=>(profile.inventory.stock.get(part.Item)||0)>=part.Quantity);
    const keyStatus=ownsKey
      ? (profile.inventory.equipped.has(key.id)?'Keep ':'Equip ')+link(key,true)+(profile.inventory.equipped.has(key.id)?' equipped':'')+
        ' <span class="training-chest-note">('+[['FlatStealth','Stealth'],['FlatFortune','Fortune']]
          .filter(([stat])=>mods[stat]).map(([stat,label])=>(mods[stat]>0?'+':'')+guideV2Num(mods[stat],' '+label)).join(', ')+')</span>'
      : (tool?'Equip '+link(lockpick,true)+'<br>':'')+
        (ownedParts.length===parts.length&&parts.length?'Both halves owned: combine them into '+link(key,true):
          ownedParts.length===1?'One half owned: '+guideV2Ref('Item',ownedParts[0].Item):
            profile.inventory.loaded?'No key or halves owned':'No key assumed')+
        (parts.length?'<details><summary>Key halves</summary>'+parts.map(part=>
          (ownedParts.includes(part)?'Owned: ':'Find: ')+guideV2Ref('Item',part.Item)+
          (part.source?' from '+link(part.source,true):'')).join('<br>')+'</details>':'');
    const rateText=timing?guideV2Num(rate,' XP/s')+'<br>'+percent(timing.chance)+' success'+
      (current>profile.from?' at level '+current:'')+
      (tool===lockpick?'<br>~'+guideV2Num(timing.attempts*3600/timing.seconds,' picks/h'):''):tool?'Locked':'—';
    return {rate,level,row:[link(node,true),level+(hunting?'<br>Hunting '+hunting:''),keyStatus,rateText]};
  }).sort((a,b)=>(b.rate??-1)-(a.rate??-1)||a.level-b.level);
  return table(['Chest','Unlock','What to equip','Rate'],rows.map(x=>x.row),true);
}

function trainingChestInventory(save) {
  const stock=new Map(), equipped=new Set();
  const add=item=>stock.set(item.id,(stock.get(item.id)||0)+item.quantity);
  for(const tab of save?.bank||[])for(const item of tab.items)if(item.quantity>0&&!item.placeholder)add(item);
  for(const item of save?.toolbelts?.get('Thieving')?.values()||[])if(item.quantity>0){add(item);equipped.add(item.id);}
  return {stock,equipped,loaded:Boolean(save)};
}

function trainingUsesSupplies(skill,candidates) {
  return skill==='Thieving'||candidates.some(action=>{
    const ingredients=guideV2Node(action)?.data.Ingredients;
    return ingredients?.Items?.length||ingredients?.Currencies?.length;
  });
}

function trainingActionTime(skill,node,base,scale) {
  if (skill!=='Fishing') return base*scale;
  const d=node.data;
  const min=Math.floor(d.BaseMinInterval*scale), max=Math.floor(d.BaseMaxInterval*scale);
  return (min+Math.max(min,max))/2000;
}

function trainingChoice(action,skill,level,profile,supply,chestVariant) {
  const node=guideV2Node(action), levelFor=id=>skill==='Thieving'?trainingChestLevel(profile,level,id):id===skill?level:profile.support;
  const tool=chestVariant?.tool;
  if (!node||action.level>level||!trainingEligible(node,levelFor,false,tool?.id||'')||
    tool&&!trainingEligible(tool,levelFor,false,'')) return null;
  const speed=(profile.speed??0)/100;
  const xpMultiplier=1+(profile.xpBonus??0)/100, timeMultiplier=1-speed;
  let xp=action.xp*(skill==='Cooking'?moneySuccess({skill,n:node},level):action.successChance??1);
  let active, lockpickPrep=0, lockpickXP=0, lockpickSource;
  if (skill==='Thieving') {
    const mods=trainingThievingMods(profile,node,chestVariant?.mods);
    const timing=thievingTiming(node,level,mods);
    active=timing.seconds;
    xp=Math.max(0,(action.xp+(mods.FlatXPGained||0))*(1+(mods.PercentXPGained||0)));
    if(chestVariant?.lockpick){
      // A pick is charged per attempt, not per successful opening.
      const source=profile.lockpickSupply?.(tool);
      if(!source||profile.mode!=='supply')return null;
      lockpickPrep=source.seconds*timing.attempts;
      lockpickXP=source.xp*timing.attempts;
      lockpickSource=source.node;
    }
  } else if (skill==='Mining') {
    const imported=profile.savedValues?.(node);
    const mining=imported?Object.fromEntries(miningValueKeys().map(key=>[key,imported(key)])):{};
    const cycle=miningCycle(node,{...mining,PercentInterval:(mining.PercentInterval||0)-speed});
    active=cycle?.active;
    xp=cycle?.xp;
  } else {
    active=trainingActionTime(skill,node,xp/readerRate(action,level,skill),timeMultiplier);
    const imported=profile.savedValues?.(node);
    if (imported && ['FishingRecipe','WoodcuttingRecipe','ArtisanRecipe','FiremakingRecipe','CookingRecipe','HerbloreRecipe','AstrologyConstellation'].includes(node.type)) {
      const current=dropSkillModel(null,action,skill,level,imported,{},1);
      if (current.seconds>0&&current.xp>0) {
        active=current.seconds*timeMultiplier;
        xp=current.xp;
      }
    }
  }
  if (!(active>0)||!Number.isFinite(active)||!(xp>0)) return null;
  const ingredients=node.data.Ingredients||{};
  const recurring=chestVariant?(ingredients.Items||[]):moneyRecurringInputs(node);
  const hasInputs=!recurring||recurring.length>0||ingredients.Currencies?.length||Boolean(lockpickSource);
  if (!hasInputs) return {action,rate:xp*xpMultiplier/active,xpPerAction:xp*xpMultiplier,active,prep:0,inputs:[],tool};
  if (profile.mode==='bank') return {action,rate:xp*xpMultiplier/active,xpPerAction:xp*xpMultiplier,active,prep:0,inputs:[],banked:true,tool};
  if (!recurring||ingredients.Currencies?.some(x=>bare(x.Currency)!=='GoldPieces')) return null;
  const model=recurring.length||ingredients.Currencies?.length?supply():null;
  const inputs=recurring.map(x=>({qty:x.Quantity,path:model.paths.get(x.Item)}));
  if (inputs.some(x=>!x.path)) return null;
  const steps=moneyRouteSteps(inputs);
  const cash=(ingredients.Currencies||[]).reduce((sum,x)=>sum+x.Quantity,0)+
    inputs.reduce((sum,x)=>sum+x.qty*x.path.cash,0);
  if (cash>0&&!(model.gpPerSecond>0)) return null;
  let prep=lockpickPrep+(cash>0?cash/model.gpPerSecond:0), supplyXP=lockpickXP;
  for (const {path,qty} of steps) {
    const ownSkill=path.entry?.skill===skill, actions=qty/path.qty;
    prep+=actions*(ownSkill?trainingActionTime(skill,path.node,path.actionSeconds,timeMultiplier):path.actionSeconds);
    if (ownSkill) supplyXP+=actions*path.node.data.BaseExperience*moneySuccess(path.entry,level);
  }
  return {action,rate:(xp+supplyXP)*xpMultiplier/(active+prep),active,prep,inputs,tool,lockpickSource};
}

/* Personalized Cooking substitutes finite bank quantities before pricing input
   chains. The bounded level-by-level beam compares supply + actual expected
   attempt time and retains alternatives that save ingredients for later. */
function trainingCookingPlan(profile,candidates=readerCandidates('Cooking'),modelFor) {
  const relevant=new Set(candidates.flatMap(action=>(guideV2Node(action)?.data.Ingredients?.Items||[]).map(x=>x.Item)));
  const stock=new Map([...profile.inventory.stock].filter(([id,qty])=>relevant.has(id)&&Number.isSafeInteger(qty)&&qty>0));
  const startingXP=Math.max(trainingXP(profile.from),profile.currentXP??0);
  let routes=[{stock,seconds:0,log:[],banked:0,xp:startingXP}],reached=profile.from;
  const lvl=(id,level)=>id==='Cooking'?level:profile.supportLevel?.(id)??profile.support;
  const initial=profile.from;
  for(let level=initial;level<profile.to;level++){
    const goal=trainingXP(level+1),levelFor=id=>lvl(id,level);
    const candidatesAtLevel=candidates.flatMap(action=>{
      const n=guideV2Node(action);
      if(!n||action.level>level||!trainingEligible(n,levelFor,false))return [];
      const recurring=moneyRecurringInputs(n);
      if(!recurring||n.data.Ingredients?.Currencies?.some(x=>bare(x.Currency)!=='GoldPieces'))return [];
      const v=profile.savedValues?.(n)||(()=>0);
      const clamp=x=>Math.min(1,Math.max(0,x));
      const success=clamp((69+Math.max(0,level+v('FlatProficiency')))/(69+Math.max(0,n.data.Difficulty+v('FlatDifficulty'))));
      const pay=(1-clamp(v('PreservationChance')))*(1-(1-success)*clamp(v('PreservationChanceOnFail')));
      const cost=q=>Math.max(1,Math.trunc(q*(1+v('PercentIngredientCost'))));
      const xp=Math.max(0,(action.xp+v('FlatXPGained'))*(1+v('PercentXPGained')))*(1+profile.xpBonus/100);
      const active=Math.max(.25,Math.floor(n.data.BaseInterval*(1+v('PercentInterval'))+v('FlatInterval'))/1000)*(1-profile.speed/100);
      if(!(success>0&&xp>0&&active>0))return [];
      const items=new Map();
      for(const row of recurring)items.set(row.Item,(items.get(row.Item)||0)+cost(row.Quantity));
      const cash=(n.data.Ingredients?.Currencies||[]).reduce((sum,x)=>sum+cost(x.Quantity),0);
      return [{action,items,cash,success,xp,active,pay}];
    });
    let model;
    const source=()=>model ||= modelFor?.(level)||moneySourceModel(profile.support,'Cooking',level,false,{
      levelFor,eligible:n=>trainingEligible(n,levelFor,false)
    });
    function project(state,choice,wins){
      if(!(wins>0))return null;
      const turns=wins/choice.success, payTurns=1+(turns-1)*choice.pay, remaining=new Map(state.stock),used=new Map(),inputs=[];
      let prep=0,cash=choice.cash*payTurns;
      for(const [id,qty] of choice.items){
        const required=payTurns*qty, owned=Math.min(remaining.get(id)||0,required),missing=required-owned;
        if(owned>0){remaining.set(id,remaining.get(id)-owned);used.set(id,owned);}
        if(missing>1e-8){
          const path=source().paths.get(id);
          if(!path)return null;
          prep+=missing*path.seconds;cash+=missing*path.cash;inputs.push({qty:missing,path});
        }
      }
      if(cash>0){
        const gp=source().gpPerSecond;
        if(!(gp>0))return null;
        prep+=cash/gp;
      }
      const elapsed=turns*choice.active+prep;
      if(!Number.isFinite(elapsed))return null;
      return {stock:remaining,seconds:state.seconds+elapsed,xp:state.xp+wins*choice.xp,
        banked:state.banked+[...used.values()].reduce((a,b)=>a+b,0),
        log:[...state.log,{action:choice.action,from:level,to:level+1,xp:wins*choice.xp,
          seconds:elapsed,prep,inputs,used}]};
    }
    const next=[];
    for(const state of routes){
      if(state.xp>=goal){next.push(state);continue;}
      const wins=(s,c)=>Math.max(1,Math.ceil((goal-s.xp)/c.xp-1e-9));
      for(const c of candidatesAtLevel){
        const direct=project(state,c,wins(state,c));
        if(direct)next.push(direct);
        // Consider exhausting one already-owned partial stack then finish
        // this level with the strongest legal alternative. Never pre-farm
        // for a recipe that won't unlock until a later level.
        if(!c.items.size||c.cash)continue;
        const bankTurns=Math.min(...[...c.items].map(([id,q])=>(state.stock.get(id)||0)/q));
        const maxWins=bankTurns<1?0:c.pay===0?wins(state,c):Math.floor((1+(bankTurns-1)/c.pay)*c.success+1e-9);
        if(maxWins<=0||maxWins>=wins(state,c))continue;
        const part=project(state,c,maxWins);
        if(!part)continue;
        for(const finish of candidatesAtLevel){
          const crossed=project(part,finish,wins(part,finish));
          if(crossed)next.push(crossed);
        }
      }
    }
    if(!next.length)break;
    // Keep distinct balances: routes that spend different ingredients have
    // different future costs. Cap the search; this is not a global optimum.
    next.sort((a,b)=>a.seconds-b.seconds||b.banked-a.banked||b.xp-a.xp);
    const seen=new Set();
    routes=next.filter(s=>{
      const k=Math.round(s.xp*100)+'/'+[...s.stock.values()].map(q=>Math.round(q*100)).join(',');
      if(seen.has(k)||seen.size>=8)return false;
      seen.add(k);return true;
    });
    reached=level+1;
  }
  const best=routes[0],ranges=[];
  for(const step of best.log){
    const paths=moneyRouteSteps(step.inputs), key=JSON.stringify([step.action.id,paths.map(x=>x.path.node.key),[...step.used.keys()]]);
    const prev=ranges.at(-1),range=prev?.key===key?prev:{...step,key,xp:0,seconds:0,prep:0,used:new Map(),steps:paths};
    range.to=step.to;range.xp+=step.xp;range.seconds+=step.seconds;range.prep+=step.prep;
    for(const [id,qty] of step.used)range.used.set(id,(range.used.get(id)||0)+qty);
    if(range!==prev)ranges.push(range);
  }
  return {ranges,seconds:best.seconds,reached,cookingStock:true};
}

function trainingPlan(skill,profile) {
  if(skill==='Cooking'&&profile.inventory?.loaded)return trainingCookingPlan(profile);
  const candidates=readerCandidates(skill), ranges=[];
  const chests=new Map((profile.chests||[]).map(chest=>[chest.node.id,chest]));
  let seconds=0,reached=profile.from;
  for (let level=profile.from;level<profile.to;level++) {
    let model;
    const pickSources=profile.pickSources||new Map();
    const supply=()=>model ||= moneySourceModel(profile.support,skill,level,false);
    const fastest=mode=>{
      let best=null;
      const settings={...profile,mode,lockpickSupply:tool=>{
        const key=level+':'+tool.id;
        if(!pickSources.has(key))pickSources.set(key,trainingLockpickSupply(tool,level,profile));
        return pickSources.get(key);
      }};
      for (const action of candidates) {
        if(action.level>level)continue;
        const chest=chests.get(action.id);
        const variants=chest?(profile.chestKeys.has(chest.key.id)?[{tool:chest.key,mods:chest.mods}]:
          profile.allowLockpicks?[{tool:chest.lockpick,lockpick:true}]:[]):[undefined];
        for(const variant of variants){
          const choice=trainingChoice(action,skill,level,settings,supply,variant);
          if(choice&&(!best||choice.rate>best.rate))best=choice;
        }
      }
      return best;
    };
    const choice=fastest(profile.mode)|| (profile.mode==='supply'?fastest('bank'):null);
    if (!choice) break;
    const {action,active,prep,inputs,banked,xpPerAction,tool,lockpickSource}=choice;
    const steps=moneyRouteSteps(inputs);
    const key=JSON.stringify([action.id,tool?.id,lockpickSource?.id,Boolean(banked),steps.map(x=>x.path.node.key)]);
    const last=ranges.at(-1);
    const range=last?.key===key?last:{from:level,to:level,action,key,xp:0,seconds:0,prep:0,steps,banked,xpPerAction,tool,lockpickSource};
    const xp=Math.max(0,trainingXP(level+1)-Math.max(trainingXP(level),profile.currentXP??0));
    const time=xp/choice.rate;
    range.to=level+1;
    range.xp+=xp;
    range.seconds+=time;
    range.prep+=time*prep/(active+prep);
    if(skill==='Smithing'&&!banked){
      // Recover final-recipe actions from the same clock that prices this range.
      // Same-skill supply XP is already included; do not divide by recipe XP again.
      const actions=time/(active+prep);
      range.supplyAmounts ||= new Map();
      for(const {path,qty} of steps){
        const prev=range.supplyAmounts.get(path.id);
        range.supplyAmounts.set(path.id,{path,qty:(prev?.qty||0)+qty*actions});
      }
    }
    seconds+=time;
    reached=level+1;
    if (last!==range) ranges.push(range);
  }
  return {ranges,seconds,reached};
}

function trainingDistractionControls() {
  return '<details class="training-distractions"><summary>Location bonuses <span data-training-location-count></span></summary>'+
    '<p>Unlocked distractions are selected from your save. You can also adjust them here. Each bonus applies only to its own location.</p>'+
    trainingDistractionGroups().map(({location,distractions})=>'<div class="training-location-group"><strong>'+escape(location.name)+'</strong> '+
      distractions.map(distraction=>'<label><input type="checkbox" name="locationBonus" value="'+
        escape(location.id+'|'+distraction.id)+'"> '+escape(distraction.name)+' ('+
        (distraction.data.Bonuses||[]).map(mod=>wikiBonusText(mod,distraction)).join(', ')+')</label>').join(' ')+'</div>').join('')+'</details>';
}

function trainingPlanSection(skill) {
  const supplies=trainingUsesSupplies(skill,readerCandidates(skill));
  return '<form id="training-plan">'+trainingManualControls(
    '<label>Extra XP bonus (%) <input name="xpBonus" type="number" min="-99" max="1000" step="any" value="0" required></label> '+
    '<label>Action time reduction (%) <input name="speed" type="number" min="-100" max="95" step="any" value="0" required></label> '+
    (skill==='Fishing'?'<label>Bait preservation chance (%) <input name="bait" type="number" min="0" max="100" step="any" value="0" required></label> ':'')+
    (skill==='Thieving'?'<label>Extra Stealth <input name="stealth" type="number" min="0" max="100000" value="0" required></label> '+
      '<label>Hunting level <input name="hunting" type="number" min="1" max="99" value="1" required></label>':'')
    +(skill==='Thieving'?'<label class="training-picks"><input type="checkbox" name="allowLockpicks" checked> Allow Lockpicks when you have no matching key</label>'+
      trainingDistractionControls():'')
    )+'<p data-training-save-mode></p></form>'+
    (skill==='Thieving'?'<p>Food is assumed unlimited for every route. Failures and stuns still count. If the route uses Lockpicks, it includes the time and XP to replace them.</p>':
      supplies?'<p>Times include the listed supply chains at base rates for other skills. Check source unlocks before starting a range.</p>':'')+
    (skill==='Smithing'?'<p>Supply quantities are estimates for each level range, including intermediate materials. Stock and preservation are not deducted. If you make an intermediate material, you do not need to get it separately.</p>':'')+
    (skill==='Fishing'?'<p>Bait used is the expected quantity if you keep bait equipped for every action. Use the XP and action time fields for any separate bait bonuses.</p>':'')+
    '<div id="training-plan-result" aria-live="polite"></div>'+
    (skill==='Thieving'?'<h3>Locked chests</h3><p>Keys and halves are read from your save. Each chest shows just one rate for the listed tool. Rates include failed attempts and stuns, but not time spent farming Lockpicks.</p>'+
      '<div id="training-chest-comparison"></div><p>The '+guideV2Ref('ThievingRecipe','AbyssalVaultDoor')+' uses the '+guideV2Ref('Item','AbyssalVaultKey')+
      ' during its quest. It has no matching Stealth bonus and is not included in the repeatable route.</p>':'');
}

function trainingStartPlanner(skill) {
  const form=main.querySelector('#training-plan');
  if (!form) return;
  const result=main.querySelector('#training-plan-result'), candidates=readerCandidates(skill);
  const supplies=trainingUsesSupplies(skill,candidates), chests=skill==='Thieving'?trainingChestRows():[];
  const comparison=main.querySelector('#training-chest-comparison');
  const groups=comparison?trainingDistractionGroups():[];
  let loadedSave, savedProfile, inventory=trainingChestInventory(null);
  const pickSources=new Map(), importedValues=new Map();
  const savedValues=node=>{
    if(!loadedSave||!savedProfile)return null;
    if(!importedValues.has(node.key))importedValues.set(node.key,wikiSaveSkillValues(loadedSave,savedProfile,skill,node));
    return importedValues.get(node.key);
  };
  const thievingValues=new Map();
  const replacedChestSlots=()=>{
    const slots=new Map(loadedSave?.toolbelts.get('Thieving')||[]);
    const keys=new Set(chests.map(chest=>chest.key.id));
    for (const [slot,item] of slots) if (keys.has(item.id)) slots.delete(slot);
    return slots;
  };
  const savedThieving=(node,simulateKey)=>{
    if(!loadedSave||!savedProfile)return null;
    const key=node.key+'|'+simulateKey;
    if(!thievingValues.has(key))thievingValues.set(key,wikiSaveThievingMods(
      loadedSave,savedProfile,node,simulateKey?replacedChestSlots():null));
    return {...thievingValues.get(key)};
  };
  const render=()=>{
    const {from,to,currentXP}=trainingTargetValues(form);
    const manual=trainingIsManual(form), values=manual?new FormData(form):new FormData();
    const activeDistractions=manual?values.getAll('locationBonus'):groups.flatMap(({location,distractions})=>distractions
      .filter(distraction=>loadedSave&&trainingDistractionUnlocked(loadedSave,savedProfile,distraction))
      .map(distraction=>location.id+'|'+distraction.id));
    const profile={from,to,currentXP,support:99,mode:supplies?'supply':'bank',
      bait:Number(values.get('bait')),
      xpBonus:Number(values.get('xpBonus')),speed:Number(values.get('speed')),
      chestKeys:new Set(chests.filter(({key})=>inventory.stock.has(key.id)).map(({key})=>key.id)),chests,inventory,
      supportLevel:loadedSave?id=>wikiSaveLevel(loadedSave.skills.get(id)||0):null,
      allowLockpicks:!manual||values.has('allowLockpicks'),
      distractionMods:trainingDistractionMods(groups,new Set(activeDistractions)),
      stealth:Number(values.get('stealth')),hunting:manual?Number(values.get('hunting')):wikiSaveLevel(loadedSave?.skills.get('Hunting')||0),
      pickSources,savedValues,savedThieving};
    form.querySelector('[data-training-save-mode]').textContent=savedProfile?
      skill==='Cooking'?'Using your bank and Cooking bonuses from the save. Times include expected failed cooks; supply rates for other skills are base-rate estimates.':
      'Using permanent bonuses from your save where modeled. Finite consumables and supply-chain boosts are not automatically included in the full training route.':
      '';
    pickSources.clear();
    if(comparison){
      const count=activeDistractions.length;
      form.querySelector('[data-training-location-count]').textContent=count?'('+count+' applied)':'';
      comparison.innerHTML=trainingChestComparison(chests,profile);
    }
    const plan=trainingPlan(skill,profile);
    const {ranges}=plan;
    const remaining=Math.max(0,trainingXP(to)-currentXP);
    const heading='<p><strong>'+trainingWholeXP(Math.ceil(remaining))+' XP left to level '+to+'</strong>'+
      (plan.reached>=to?' · Estimated time <strong>'+trainingTime(plan.seconds)+'</strong>':'')+'</p>';
    if (!ranges.length) {
      result.innerHTML=heading+(remaining?'<p>No continuous route at this level. Check the skill page for unlocks.</p>':'');
      return;
    }
    const unlocks=ranges.map(range=>{
      const node=guideV2Node(range.action);
      const secondary=node.data.SecondaryRequirements||[];
      const extra=readerExtraRequirements(node,skill);
      const gates=secondary.length?guideV2Html(requirements({...node,data:{Requirements:secondary}})):'';
      const area=range.tool?publicNode('ThievingLocation',node.data.Category):null;
      const areaReq=area&&guideV2ReqList(area).length?link(area,true)+': '+guideV2Html(requirements(area)):'';
      return [range.tool?'Equip '+link(range.tool,true):extra.replace(/^(?:—|<br>)+/,''),areaReq,gates].filter(Boolean).join('<br>')||'—';
    });
    const anyRequirements=unlocks.some(value=>value!=='—');
    const anyBanked=ranges.some(range=>range.banked);
    result.innerHTML=heading+(plan.cookingStock?'<p>Banked ingredients are allocated once, as needed; only shortages are gathered. Quantities are estimates, not exact roll counts.</p>':'')+(anyBanked?'<p>Supply gathering is excluded from the marked ranges.</p>':'')+
      table(['Level','Train on','XP/s','Total time',...(skill==='Fishing'?['Bait used']:[]),...(anyRequirements?['Extra unlocks']:[]),...(supplies?['Supply time','Supply sources']:[])],
        ranges.map((range,i)=>[
          {html:range.from+' → '+range.to,sort:range.from,numeric:true},
          guideV2Link(range.action),numericCell(range.xp/range.seconds),trainingTime(range.seconds),
          ...(skill==='Fishing'?[trainingBaitCost(range.xp,range.xpPerAction,profile.bait)]:[]),
          ...(anyRequirements?[unlocks[i]]:[]),
          ...(supplies?[range.prep>0?trainingTime(range.prep):'—',
            range.banked?'Banked supplies':[
              ...(range.used?[...range.used].map(([id,qty])=>'From bank: '+guideV2Num(qty)+' × '+guideV2Ref('Item',id)):[]),
              ...(range.lockpickSource?['Lockpick: '+link(range.lockpickSource,true)]:[]),
              ...(range.supplyAmounts?[...range.supplyAmounts.values()].filter(x=>x.qty>0).map(({path,qty})=>{
                const item=publicNode('Item',path.id);
                const source=link(path.node,true);
                return '≈'+guideV2Num(Math.ceil(qty-1e-9))+' × '+(!item||item.name===path.node.name?source:link(item,true)+' (from '+source+')');
              }):range.steps.map(x=>link(x.path.node,true)))
            ].join('<br>')||'—']:[])
        ]),true)+
      (plan.reached<profile.to?'<p>The modeled route ends at level '+plan.reached+'.</p>':'');
  };
  // Read only from the browser’s existing save; never write a save from a guide.
  form.addEventListener('input',event=>{
    if(event.target.name==='locationBonus'||event.target.name==='hunting')event.target.dataset.manual='true';
  });
  const configureSave=save=>{
    if(save===loadedSave)return false;
    loadedSave=save;
    savedProfile=save?wikiSaveProfile(save):null;
    importedValues.clear(); thievingValues.clear();
    if(skill==='Cooking'||skill==='Thieving')inventory=trainingChestInventory(save);
    if(skill==='Thieving'){
      const active=new Set(save?groups.flatMap(({location,distractions})=>distractions
        .filter(distraction=>trainingDistractionUnlocked(save,savedProfile,distraction))
        .map(distraction=>location.id+'|'+distraction.id)):[]);
      for(const field of form.querySelectorAll('[name="locationBonus"]')){
        if(!field.dataset.manual)field.checked=active.has(field.value);
      }
      const hunting=form.elements.hunting, level=String(wikiSaveLevel(save?.skills.get('Hunting')||0));
      if(!hunting.dataset.manual)hunting.value=level;
    }
    return true;
  };
  trainingTargetEvents(form,skill,render,configureSave);
}

function trainingBaitCost(xp,perAction,preservation) {
  return perAction>0?number(Math.ceil(xp/perAction)*(1-preservation/100)):'—';
}

// Formatting is presentation only: retain exact imported XP until the user edits it.
function trainingWholeXP(value) {
  return Number.isFinite(value)?wikiSaveInteger.format(Math.floor(Math.max(0,value))):'—';
}
function trainingWholeXPCell(value) {
  return sortValue(trainingWholeXP(value),Number.isFinite(value)?value:null,true);
}
function trainingXPInputValue(field) {
  if(field.dataset.exactXP!==undefined&&field.value===trainingWholeXP(Number(field.dataset.exactXP)))return Number(field.dataset.exactXP);
  return wikiParseWholeNumber(field.value);
}
function trainingFormatXPInput(field) {
  const value=trainingXPInputValue(field);
  field.setCustomValidity(!field.value.trim()||Number.isFinite(value)?'':'Enter a whole XP amount, for example 100000.');
  if(Number.isFinite(value))field.value=trainingWholeXP(value);
}
// Retain live form values while keeping the default Training view uncluttered.
function trainingManualControls(fields) {
  return '<details data-training-extra><summary>Manual</summary>'+
    trainingTargetFields()+fields+'</details>';
}

function trainingTargetFields() {
  return '<label>Current level <input name="from" type="number" min="1" max="99" value="1" required></label> '+
    '<label>Target level <input name="to" type="number" min="1" max="99" value="99" required></label> '+
    '<label>Current total XP <input name="currentXP" type="text" inputmode="numeric" autocomplete="off" placeholder="Optional"></label> ';
}

function trainingIsManual(form) {
  return form.querySelector('[data-training-extra]')?.open ?? true;
}

function trainingTargetValues(form) {
  if(!trainingIsManual(form)){
    const currentXP=Number(form.dataset.trainingSavedXP)||0;
    return {from:Math.max(1,Math.min(99,wikiSaveLevel(currentXP))),to:99,currentXP};
  }
  const currentXP=trainingXPInputValue(form.elements.currentXP), from=form.elements.from.valueAsNumber;
  return {from:Number.isFinite(currentXP)?Math.max(1,Math.min(99,wikiSaveLevel(currentXP))):from,
    to:form.elements.to.valueAsNumber,currentXP:Number.isFinite(currentXP)?currentXP:trainingXP(from)};
}

function trainingTargetEvents(form,skill,renderResults,configureSave,renderOptions) {
  const section=form.closest('section.wiki-section');
  const heading=section?.querySelector(':scope > h2');
  const toc=section&&main.querySelector('.wiki-toc a[data-jump="'+section.id+'"]');
  const options=section?.querySelector('[data-training-options]');
  const render=()=>{
    const {from,to}=trainingTargetValues(form);
    const range=from+':'+to;
    const label='Training ('+(from===to?from:from+'–'+to)+')';
    if(heading&&heading.textContent!==label)heading.textContent=label;
    if(toc&&toc.textContent!==label)toc.textContent=label;
    if(options&&renderOptions)renderOptions(options,from,to);
    else if(options&&options.dataset.levelRange!==range){
      options.innerHTML=readerUnlockTraining(skill,from,to);
      options.dataset.levelRange=range;
    }
    renderResults();
  };
  let timer;
  const manual=form.querySelector('[data-training-extra]'), savePane=section?.querySelector('[data-training-save]');
  function syncManual(){
    if(!manual)return;
    for(const control of manual.querySelectorAll('input, select, textarea'))control.disabled=!manual.open;
  }
  syncManual();
  manual?.addEventListener('toggle',()=>{
    syncManual();
    if(manual.open&&savePane)savePane.open=false;
    if (!manual.open||form.checkValidity())render();
  });
  savePane?.querySelector('summary')?.addEventListener('click',event=>{
    if(manual?.open){event.preventDefault();manual.open=false;savePane.open=true;}
  });
  form.addEventListener('submit',event=>event.preventDefault());
  form.addEventListener('input',event=>{
    if(event.target===form.elements.from){
      form.elements.currentXP.value='';
      delete form.elements.currentXP.dataset.fromSave;
      delete form.elements.currentXP.dataset.exactXP;
      form.elements.currentXP.setCustomValidity('');
    }
    if(event.target===form.elements.currentXP||event.target===form.elements.rate){
      delete event.target.dataset.fromSave;
      delete event.target.dataset.exactXP;
      const valid=trainingXPInputValue(event.target);
      event.target.setCustomValidity(!event.target.value.trim()||Number.isFinite(valid)?'':'Enter a whole XP amount, for example 100000.');
      if(event.target===form.elements.currentXP&&Number.isFinite(valid))form.elements.from.value=trainingTargetValues(form).from;
    }
    clearTimeout(timer);
    timer=setTimeout(()=>{if(form.reportValidity())render();},200);
  });
  form.elements.currentXP.addEventListener('blur',()=>trainingFormatXPInput(form.elements.currentXP));
  form.elements.rate?.addEventListener('blur',()=>trainingFormatXPInput(form.elements.rate));
  const restoreXP=save=>{
    const field=form.elements.currentXP, from=form.elements.from, xp=save?.skills.get(skill);
    if(!form.isConnected)return false;
    const auto=field.dataset.fromSave==='true';
    if(!Number.isFinite(xp)) {
      if(!auto)return false;
      field.value='';
      delete field.dataset.exactXP;
      delete field.dataset.fromSave;
      from.value='1';
      return true;
    }
    if(!auto&&(field.value||from.value!=='1') || auto&&field.dataset.exactXP===String(xp))return false;
    field.dataset.fromSave='true';
    field.dataset.exactXP=String(xp);
    field.value=trainingWholeXP(xp);
    from.value=trainingTargetValues(form).from;
    return true;
  };
  let painting=false, previousSave;
  wikiLocalSaveWatch(form,state=>{
    const save=state.record?.save, exact=save?.skills.get(skill);
    const nextXP=String(Number.isFinite(exact)?exact:0), changed=form.dataset.trainingSavedXP!==nextXP;
    form.dataset.trainingSavedXP=nextXP;
    if(save&&save!==previousSave&&manual?.open&&painting){manual.open=false;syncManual();}
    previousSave=save;
    const xp=restoreXP(save), settings=configureSave?.(save);
    if(painting&&(xp||settings||changed)&&form.checkValidity())render();
  },true);
  painting=true;
  render();
}

function trainingManualSection() {
  return '<form id="training-manual">'+trainingManualControls(
    '<label>Effective XP/hour <input name="rate" type="text" inputmode="numeric" autocomplete="off" placeholder="Optional"></label>'+
    '<p>Use your measured XP/hour for the route below to estimate time to the selected level.</p>')+
    '</form><p id="training-manual-result" aria-live="polite"></p>';
}

function trainingStartManual(skill) {
  const form=main.querySelector('#training-manual');
  if(!form)return;
  const result=main.querySelector('#training-manual-result');
  const isAgility=skill==='Agility';
  let agilitySave=null,lastSave=null,lastRange=null;
  trainingTargetEvents(form,skill,()=>{
    const {to,currentXP}=trainingTargetValues(form);
    const left=Math.max(0,trainingXP(to)-currentXP), rate=trainingIsManual(form)?trainingXPInputValue(form.elements.rate):NaN;
    result.innerHTML='<strong>'+trainingWholeXP(Math.ceil(left))+' XP left to level '+to+'</strong>'+
      (rate>0||!left?' · Estimated time <strong>'+trainingTime(left?left*3600/rate:0)+'</strong>':'');
  },isAgility?save=>{
    const next=save||null, changed=next!==agilitySave;
    agilitySave=next;
    return changed;
  }:undefined,isAgility?(options,from,to)=>{
    const range=from+':'+to;
    if(agilitySave===lastSave&&range===lastRange)return;
    options.innerHTML=from>to?readerUnlockTraining(skill,from,to):readerAgilityTraining(from,to,agilitySave);
    options.dataset.levelRange=range;
    lastSave=agilitySave;lastRange=range;
  }:undefined);
}
