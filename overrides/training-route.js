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
    return [{node,level,key,lockpick,mods}];
  }).sort((a,b)=>a.level-b.level);
}

function trainingThievingMods(profile,chestMods={}) {
  return {...chestMods,FlatStealth:(chestMods.FlatStealth||0)+(profile.stealth||0),
    PercentInterval:(chestMods.PercentInterval||0)-(profile.speed||0)/100};
}

function trainingChestLevel(profile,level,id) {
  return id==='Thieving'?level:id==='Hunting'?profile.hunting:profile.support;
}

function trainingLockpickSupply(item,level,profile) {
  let best=null;
  for(const node of byType.get('ThievingRecipe')||[]){
    if(!trainingEligible(node,id=>trainingChestLevel(profile,level,id),false,''))continue;
    const d=node.data,mods=trainingThievingMods(profile);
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
    const {node,level,key,lockpick,mods}=chest;
    const current=Math.max(profile.from,level);
    const hunting=Math.max(0,...moneyGates(node).filter(g=>bare(g.Type)==='Level'&&bare(g.Data?.Component?.Entity||'')==='Hunting').map(g=>g.Data.Level));
    const show=(tool,toolMods)=>{
      if(!hasTool(chest,tool,current))return 'Locked';
      const timing=thievingTiming(node,current,trainingThievingMods(profile,toolMods));
      const xp=node.data.BaseExperience*(1+profile.xpBonus/100)/timing.seconds;
      return percent(timing.chance)+' success · '+guideV2Num(xp,' XP/s')+
        (tool===lockpick?'<br>~'+guideV2Num(timing.attempts*3600/timing.seconds,' picks/h'):'');
    };
    const usable=hasTool(chest,key,profile.from);
    const bonus=[['FlatStealth','Stealth'],['FlatFortune','Fortune']]
      .filter(([stat])=>mods[stat]).map(([stat,label])=>(mods[stat]>0?'+':'')+guideV2Num(mods[stat],' '+label)).join('<br>');
    const upgrade=(byType.get('ItemUpgrade')||[]).find(candidate=>candidate.data.UpgradedItem===key.id);
    const parts=(upgrade?.data.Costs?.Items||[]).map(part=>{
      const source=(byType.get('ThievingRecipe')||[]).find(target=>['CommonDropTable','RareDropTable','CompletionDropTable']
        .some(field=>target.data[field]?.some(drop=>drop.Item===part.Item)));
      return guideV2Ref('Item',part.Item)+(source?' from '+link(source,true):'');
    });
    return [link(node,true),level+(hunting?'<br>Hunting '+hunting:''),link(key,true)+'<br>'+bonus+
      (parts.length?'<details><summary>Key halves</summary>'+parts.join('<br>')+'</details>':''),
      show(key,mods),show(lockpick,{}),
      usable?(profile.chestKeys.has(key.id)?'Key selected':'Lockpick only until key selected'):'Not unlocked at your level'];
  });
  return table(['Chest','Unlock','Reusable key & bonuses','With key','With Lockpick','Key availability'],rows,true);
}

function trainingChestOwned(save,chests) {
  const owned=new Set();
  for(const tab of save.bank||[])for(const item of tab.items)if(item.quantity>0&&!item.placeholder)owned.add(item.id);
  for(const item of save.toolbelts?.get('Thieving')?.values()||[])if(item.quantity>0)owned.add(item.id);
  return new Set(chests.map(chest=>chest.key.id).filter(id=>owned.has(id)));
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
    const mods=trainingThievingMods(profile,chestVariant?.mods);
    const timing=thievingTiming(node,level,mods);
    active=timing.seconds;
    if(chestVariant?.lockpick){
      // A pick is charged per attempt, not per successful opening.
      const source=profile.lockpickSupply?.(tool);
      if(!source||profile.mode!=='supply')return null;
      lockpickPrep=source.seconds*timing.attempts;
      lockpickXP=source.xp*timing.attempts;
      lockpickSource=source.node;
    }
  } else if (skill==='Mining') {
    const cycle=miningCycle(node,{PercentInterval:-speed});
    active=cycle?.active;
    xp=cycle?.xp;
  } else {
    active=trainingActionTime(skill,node,xp/readerRate(action,level,skill),timeMultiplier);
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

function trainingPlan(skill,profile) {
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
        const variants=chest?[
          ...(profile.chestKeys.has(chest.key.id)?[{tool:chest.key,mods:chest.mods}]:[]),
          ...(profile.allowLockpicks?[{tool:chest.lockpick,lockpick:true}]:[])
        ]:[undefined];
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
    seconds+=time;
    reached=level+1;
    if (last!==range) ranges.push(range);
  }
  return {ranges,seconds,reached};
}

function trainingChestScenarios() {
  return [
    {id:'keys-picks',label:'Your keys + Lockpicks',useKeys:true,allowLockpicks:true},
    {id:'keys-only',label:'Your keys, no Lockpicks',useKeys:true,allowLockpicks:false},
    {id:'picks-only',label:'Lockpicks, no keys',useKeys:false,allowLockpicks:true},
    {id:'no-tools',label:'No keys or Lockpicks',useKeys:false,allowLockpicks:false}
  ];
}

function trainingPlanSection(skill) {
  const supplies=trainingUsesSupplies(skill,readerCandidates(skill));
  const chests=skill==='Thieving'?trainingChestRows():[];
  return '<form id="training-plan">'+trainingTargetFields()+
    '<label>XP bonus (%) <input name="xpBonus" type="number" min="-99" max="1000" step="any" value="0" required></label> '+
    '<label>Action time reduction (%) <input name="speed" type="number" min="-100" max="95" step="any" value="0" required></label> '+
    (skill==='Fishing'?'<label>Bait preservation chance (%) <input name="bait" type="number" min="0" max="100" step="any" value="0" required></label> ':'')+
    (skill==='Thieving'?'<label>Extra Stealth <input name="stealth" type="number" min="0" max="100000" value="0" required></label> '+
      '<label>Hunting level <input name="hunting" type="number" min="1" max="99" value="1" required></label>'+
      '<fieldset class="training-chest-keys"><legend>Chest keys available</legend>'+chests.map(({key})=>
        '<label><input type="checkbox" name="chestKey" value="'+escape(key.id)+'"> '+escape(key.name)+'</label>').join(' ')+
      '<p>Keys in your imported save are selected automatically. Extra Stealth is for other bonuses only.</p></fieldset>'+
      '<fieldset class="training-chest-keys"><legend>Compare training routes</legend>'+trainingChestScenarios().map((scenario,i)=>
        '<label><input type="radio" name="chestRoute" value="'+scenario.id+'"'+(i===0?' checked':'')+'> '+scenario.label+
        ' <strong data-training-estimate="'+scenario.id+'"></strong></label>').join(' ')+'</fieldset>':'')+
    '</form>'+
    (skill==='Thieving'?'<p>Food is assumed unlimited for every route. Failures and stuns still count. When Lockpicks are allowed, the route includes the time and XP from replacing consumed picks.</p>':
      supplies?'<p>Times include the listed supply chains at base rates for other skills. Check source unlocks before starting a range.</p>':'')+
    (skill==='Fishing'?'<p>Bait used is the expected quantity if you keep bait equipped for every action. Use the XP and action time fields for any separate bait bonuses.</p>':'')+
    '<div id="training-plan-result" aria-live="polite"></div>'+
    (skill==='Thieving'?'<h3>Locked chests</h3><p>Rates use your current level, or each chest’s unlock level if higher. They include failed attempts and stuns, but not supply gathering. The route above also includes Lockpick replacement time when needed. A matching key replaces the Lockpick and is never consumed. Fortune increases item quantities, not XP or success chance.</p>'+
      '<div id="training-chest-comparison"></div><p>The '+guideV2Ref('ThievingRecipe','AbyssalVaultDoor')+' uses the '+guideV2Ref('Item','AbyssalVaultKey')+
      ' during its quest. It has no matching Stealth bonus and is not included in the repeatable route.</p>':'');
}

function trainingStartPlanner(skill) {
  const form=main.querySelector('#training-plan');
  if (!form) return;
  const result=main.querySelector('#training-plan-result'), candidates=readerCandidates(skill);
  const supplies=trainingUsesSupplies(skill,candidates), chests=skill==='Thieving'?trainingChestRows():[];
  const comparison=main.querySelector('#training-chest-comparison');
  const render=()=>{
    const {from,to,currentXP}=trainingTargetValues(form);
    const values=new FormData(form);
    const profile={from,to,currentXP,support:99,mode:supplies?'supply':'bank',
      bait:Number(values.get('bait')),
      xpBonus:Number(values.get('xpBonus')),speed:Number(values.get('speed')),
      chestKeys:new Set(values.getAll('chestKey')),chests,
      stealth:Number(values.get('stealth')),hunting:Number(values.get('hunting'))};
    let plan;
    if(comparison){
      const picks=new Map(), plans=new Map(), emptyKeys=new Set();
      for(const scenario of trainingChestScenarios()){
        const chestKeys=scenario.useKeys?profile.chestKeys:emptyKeys;
        const key=Boolean(chestKeys.size)+':'+scenario.allowLockpicks;
        if(!plans.has(key))plans.set(key,trainingPlan(skill,{...profile,chestKeys,
          allowLockpicks:scenario.allowLockpicks,pickSources:picks}));
        const candidate=plans.get(key);
        const estimate=candidate.reached>=to?trainingTime(candidate.seconds):'Partial route';
        form.querySelector('[data-training-estimate="'+scenario.id+'"]').textContent='· '+estimate;
        if(scenario.id===values.get('chestRoute'))plan=candidate;
      }
      comparison.innerHTML=trainingChestComparison(chests,profile);
    }
    plan ||= trainingPlan(skill,profile);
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
    result.innerHTML=heading+(anyBanked?'<p>Supply gathering is excluded from the marked ranges.</p>':'')+
      table(['Level','Train on','XP/s','Total time',...(skill==='Fishing'?['Bait used']:[]),...(anyRequirements?['Extra unlocks']:[]),...(supplies?['Supply time','Supply sources']:[])],
        ranges.map((range,i)=>[
          {html:range.from+' → '+range.to,sort:range.from,numeric:true},
          guideV2Link(range.action),numericCell(range.xp/range.seconds),trainingTime(range.seconds),
          ...(skill==='Fishing'?[trainingBaitCost(range.xp,range.xpPerAction,profile.bait)]:[]),
          ...(anyRequirements?[unlocks[i]]:[]),
          ...(supplies?[range.prep>0?trainingTime(range.prep):'—',
            range.banked?'Banked supplies':[
              ...(range.lockpickSource?['Lockpick: '+link(range.lockpickSource,true)]:[]),
              ...range.steps.map(x=>link(x.path.node,true))
            ].join('<br>')||'—']:[])
        ]),true)+
      (plan.reached<profile.to?'<p>The modeled route ends at level '+plan.reached+'.</p>':'');
  };
  let configureSave;
  if(skill==='Thieving'){
    // Load only from the browser’s existing save; never write a save from a guide.
    form.addEventListener('input',event=>{
      if(event.target.name==='chestKey'||event.target.name==='hunting')event.target.dataset.manual='true';
    });
    configureSave=save=>{
      const owned=save?trainingChestOwned(save,chests):new Set();
      let changed=false;
      for(const field of form.querySelectorAll('[name="chestKey"]')){
        if(!field.dataset.manual&&field.checked!==owned.has(field.value)){
          field.checked=owned.has(field.value);
          changed=true;
        }
      }
      const hunting=form.elements.hunting, level=String(wikiSaveLevel(save?.skills.get('Hunting')||0));
      if(!hunting.dataset.manual&&hunting.value!==level){hunting.value=level;changed=true;}
      return changed;
    };
  }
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
function trainingTargetFields() {
  return '<label>Current level <input name="from" type="number" min="1" max="99" value="1" required></label> '+
    '<label>Target level <input name="to" type="number" min="1" max="99" value="99" required></label> '+
    '<label>Current total XP <input name="currentXP" type="text" inputmode="numeric" autocomplete="off" placeholder="Optional"></label> ';
}

function trainingTargetValues(form) {
  const currentXP=trainingXPInputValue(form.elements.currentXP), from=form.elements.from.valueAsNumber;
  return {from:Number.isFinite(currentXP)?Math.max(1,Math.min(99,wikiSaveLevel(currentXP))):from,
    to:form.elements.to.valueAsNumber,currentXP:Number.isFinite(currentXP)?currentXP:trainingXP(from)};
}

function trainingTargetEvents(form,skill,renderResults,configureSave) {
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
    if(options&&options.dataset.levelRange!==range){
      options.innerHTML=readerUnlockTraining(skill,from,to);
      options.dataset.levelRange=range;
    }
    renderResults();
  };
  let timer;
  form.addEventListener('submit',event=>event.preventDefault());
  form.addEventListener('input',event=>{
    if(event.target===form.elements.from){
      form.elements.currentXP.value='';
      delete form.elements.currentXP.dataset.exactXP;
      form.elements.currentXP.setCustomValidity('');
    }
    if(event.target===form.elements.currentXP||event.target===form.elements.rate){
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
    const xp=save?.skills.get(skill);
    if(!form.isConnected||!Number.isFinite(xp)||form.elements.currentXP.value||form.elements.from.value!=='1')return false;
    form.elements.currentXP.dataset.exactXP=String(xp);
    form.elements.currentXP.value=trainingWholeXP(xp);
    form.elements.from.value=trainingTargetValues(form).from;
    return true;
  };
  if(configureSave){
    let painting=false;
    wikiLocalSaveWatch(form,state=>{
      const save=state.record?.save, xp=restoreXP(save), settings=configureSave(save);
      if(painting&&(xp||settings)&&form.checkValidity())render();
    },true);
    painting=true;
  }else{
    wikiSaveCache('read').then(file=>{
      if(!file||!form.isConnected||form.elements.currentXP.value||form.elements.from.value!=='1')return null;
      return wikiSaveInflate(file).then(wikiSaveParse);
    }).then(save=>{if(restoreXP(save))render();}).catch(()=>{});
  }
  render();
}

function trainingManualSection() {
  return '<form id="training-manual">'+trainingTargetFields()+
    '<label>Effective XP/hour <input name="rate" type="text" inputmode="numeric" autocomplete="off" placeholder="Optional"></label></form>'+
    '<p id="training-manual-result" aria-live="polite"></p>'+
    '<p>Use your measured XP/hour for the route below to estimate time to the selected level.</p>';
}

function trainingStartManual(skill) {
  const form=main.querySelector('#training-manual');
  if(!form)return;
  const result=main.querySelector('#training-manual-result');
  trainingTargetEvents(form,skill,()=>{
    const {to,currentXP}=trainingTargetValues(form);
    const left=Math.max(0,trainingXP(to)-currentXP), rate=trainingXPInputValue(form.elements.rate);
    result.innerHTML='<strong>'+trainingWholeXP(Math.ceil(left))+' XP left to level '+to+'</strong>'+
      (rate>0||!left?' · Estimated time <strong>'+trainingTime(left?left*3600/rate:0)+'</strong>':'');
  });
}
