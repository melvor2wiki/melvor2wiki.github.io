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

function thievingTrainingNotes() {
  const chest=guideV2Ref('ThievingRecipe','LockedThugChest');
  const key=guideV2Ref('Item','ThugChestKey');
  return '<p>If you own the '+key+', compare the '+chest+' from level 10. The key gives +500 Stealth on that chest. A plain Lockpick opens it too, with its own rate.</p>'+
    '<p>Compare XP/hour with the same setup. A target with higher XP per completion can lose once you include failures and stuns. When a boost takes a faster target to a high success rate, check the ranking again.</p>';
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

function trainingChoice(action,skill,level,profile,supply) {
  const node=guideV2Node(action), levelFor=id=>id===skill?level:profile.support;
  if (!node||action.level>level||!trainingEligible(node,levelFor,false,'')) return null;
  const speed=(profile.speed??0)/100;
  const xpMultiplier=1+(profile.xpBonus??0)/100, timeMultiplier=1-speed;
  let xp=action.xp*(skill==='Cooking'?moneySuccess({skill,n:node},level):action.successChance??1);
  let active, food=null;
  if (skill==='Thieving') {
    const timing=thievingTiming(node,level,{PercentInterval:-speed});
    active=timing.seconds;
    if (profile.mode==='supply') food=thievingFood(node,timing,{},supply);
  } else if (skill==='Mining') {
    const cycle=miningCycle(node,{PercentInterval:-speed});
    active=cycle?.active;
    xp=cycle?.xp;
  } else {
    active=trainingActionTime(skill,node,xp/readerRate(action,level,skill),timeMultiplier);
  }
  if (!(active>0)||!Number.isFinite(active)||!(xp>0)) return null;
  const ingredients=node.data.Ingredients||{}, recurring=moneyRecurringInputs(node);
  const hasInputs=!recurring||recurring.length>0||ingredients.Currencies?.length||skill==='Thieving';
  if (!hasInputs) return {action,rate:xp*xpMultiplier/active,xpPerAction:xp*xpMultiplier,active,prep:0,inputs:[]};
  if (profile.mode==='bank') return {action,rate:xp*xpMultiplier/active,xpPerAction:xp*xpMultiplier,active,prep:0,inputs:[],banked:true};
  if (!recurring||ingredients.Currencies?.some(x=>bare(x.Currency)!=='GoldPieces')||(skill==='Thieving'&&!food)) return null;
  const model=supply();
  const inputs=food?.inputs||recurring.map(x=>({qty:x.Quantity,path:model.paths.get(x.Item)}));
  if (inputs.some(x=>!x.path)) return null;
  const steps=moneyRouteSteps(inputs);
  const cash=(ingredients.Currencies||[]).reduce((sum,x)=>sum+x.Quantity,0)+
    inputs.reduce((sum,x)=>sum+x.qty*x.path.cash,0);
  if (cash>0&&!(model.gpPerSecond>0)) return null;
  let prep=cash>0?cash/model.gpPerSecond:0, supplyXP=0;
  for (const {path,qty} of steps) {
    const ownSkill=path.entry?.skill===skill, actions=qty/path.qty;
    prep+=actions*(ownSkill?trainingActionTime(skill,path.node,path.actionSeconds,timeMultiplier):path.actionSeconds);
    if (ownSkill) supplyXP+=actions*path.node.data.BaseExperience*moneySuccess(path.entry,level);
  }
  return {action,rate:(xp+supplyXP)*xpMultiplier/(active+prep),active,prep,inputs};
}

function trainingPlan(skill,profile) {
  const candidates=readerCandidates(skill), ranges=[];
  let seconds=0,reached=profile.from;
  for (let level=profile.from;level<profile.to;level++) {
    let model;
    const supply=()=>model ||= moneySourceModel(profile.support,skill,level,false);
    const fastest=mode=>{
      let best=null;
      const settings={...profile,mode};
      for (const action of candidates) {
        const choice=trainingChoice(action,skill,level,settings,supply);
        if (choice&&(!best||choice.rate>best.rate)) best=choice;
      }
      return best;
    };
    const choice=fastest(profile.mode)|| (profile.mode==='supply'?fastest('bank'):null);
    if (!choice) break;
    const {action,active,prep,inputs,banked,xpPerAction}=choice;
    const steps=moneyRouteSteps(inputs);
    const key=JSON.stringify([action.id,Boolean(banked),steps.map(x=>x.path.node.key)]);
    const last=ranges.at(-1);
    const range=last?.key===key?last:{from:level,to:level,action,key,xp:0,seconds:0,prep:0,steps,banked,xpPerAction};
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

function trainingPlanSection(skill) {
  const supplies=trainingUsesSupplies(skill,readerCandidates(skill));
  return '<form id="training-plan">'+trainingTargetFields()+
    '<label>XP bonus (%) <input name="xpBonus" type="number" min="-99" max="1000" step="any" value="0" required></label> '+
    '<label>Action time reduction (%) <input name="speed" type="number" min="-100" max="95" step="any" value="0" required></label> '+
    (skill==='Fishing'?'<label>Bait preservation chance (%) <input name="bait" type="number" min="0" max="100" step="any" value="0" required></label> ':'')+
    '</form>'+
    (supplies?'<p>Times include the listed supply chains at base rates for other skills. Check source unlocks before starting a range.</p>':'')+
    (skill==='Fishing'?'<p>Bait used is the expected quantity if you keep bait equipped for every action. Use the XP and action time fields for any separate bait bonuses.</p>':'')+
    (skill==='Thieving'?thievingTrainingNotes():'')+
    '<div id="training-plan-result" aria-live="polite"></div>';
}

function trainingStartPlanner(skill) {
  const form=main.querySelector('#training-plan');
  if (!form) return;
  const result=main.querySelector('#training-plan-result'), candidates=readerCandidates(skill);
  const supplies=trainingUsesSupplies(skill,candidates);
  const render=()=>{
    const {from,to,currentXP}=trainingTargetValues(form);
    const values=new FormData(form);
    const profile={from,to,currentXP,support:99,mode:supplies?'supply':'bank',
      bait:Number(values.get('bait')),
      xpBonus:Number(values.get('xpBonus')),speed:Number(values.get('speed'))};
    const plan=trainingPlan(skill,profile), {ranges}=plan;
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
      return [extra.replace(/^(?:—|<br>)+/,''),gates].filter(Boolean).join('<br>')||'—';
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
            range.banked?'Banked supplies':range.steps.map(x=>link(x.path.node,true)).join('<br>')||'—']:[])
        ]),true)+
      (plan.reached<profile.to?'<p>The modeled route ends at level '+plan.reached+'.</p>':'');
  };
  trainingTargetEvents(form,skill,render);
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

function trainingTargetEvents(form,skill,renderResults) {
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
  wikiSaveCache('read').then(file=>{
    if(!file||!form.isConnected||form.elements.currentXP.value||form.elements.from.value!=='1')return null;
    return wikiSaveInflate(file).then(wikiSaveParse);
  }).then(save=>{
    const xp=save?.skills.get(skill);
    if(!form.isConnected||!Number.isFinite(xp)||form.elements.currentXP.value||form.elements.from.value!=='1')return;
    form.elements.currentXP.dataset.exactXP=String(xp);
    form.elements.currentXP.value=trainingWholeXP(xp);
    form.elements.from.value=trainingTargetValues(form).from;
    render();
  }).catch(()=>{});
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
