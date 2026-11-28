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
  if (!hasInputs) return {action,rate:xp*xpMultiplier/active,active,prep:0,inputs:[]};
  if (profile.mode==='bank') return {action,rate:xp*xpMultiplier/active,active,prep:0,inputs:[],banked:true};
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
    const {action,active,prep,inputs,banked}=choice;
    const steps=moneyRouteSteps(inputs);
    const key=JSON.stringify([action.id,Boolean(banked),steps.map(x=>x.path.node.key)]);
    const last=ranges.at(-1);
    const range=last?.key===key?last:{from:level,to:level,action,key,xp:0,seconds:0,prep:0,steps,banked};
    const xp=trainingXP(level+1)-trainingXP(level), time=xp/choice.rate;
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
  return '<form id="training-plan"><label>XP bonus (%) <input name="xpBonus" type="number" min="-99" max="1000" step="any" value="0" required></label> '+
    '<label>Action time reduction (%) <input name="speed" type="number" min="-100" max="95" step="any" value="0" required></label> '+
    '<button>Update route</button></form>'+
    (supplies?'<p>Times include the listed supply chains at base rates for other skills. Check source unlocks before starting a range.</p>':'')+
    (skill==='Thieving'?thievingTrainingNotes():'')+
    '<div id="training-plan-result" aria-live="polite"></div>';
}

function trainingStartPlanner(skill) {
  const form=main.querySelector('#training-plan');
  if (!form) return;
  const result=main.querySelector('#training-plan-result'), candidates=readerCandidates(skill);
  const supplies=trainingUsesSupplies(skill,candidates);
  const render=()=>{
    const values=new FormData(form);
    const profile={from:1,to:99,support:99,mode:supplies?'supply':'bank',
      xpBonus:Number(values.get('xpBonus')),speed:Number(values.get('speed'))};
    const plan=trainingPlan(skill,profile), {ranges}=plan;
    if (!ranges.length) {
      result.innerHTML='<p>No continuous route could be modeled from level 1. See the skill page for unlocks.</p>';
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
    result.innerHTML='<p><strong>Level 1 → '+plan.reached+' · '+trainingTime(plan.seconds)+'</strong>'+
      (anyBanked?' with banked supplies for the marked ranges.':'')+'</p>'+
      table(['Level','Train on','XP/s','Total time',...(anyRequirements?['Extra unlocks']:[]),...(supplies?['Supply time','Supply sources']:[])],
        ranges.map((range,i)=>[
          {html:range.from+' → '+range.to,sort:range.from,numeric:true},
          guideV2Link(range.action),numericCell(range.xp/range.seconds),trainingTime(range.seconds),
          ...(anyRequirements?[unlocks[i]]:[]),
          ...(supplies?[range.prep>0?trainingTime(range.prep):'—',
            range.banked?'Banked supplies':range.steps.map(x=>link(x.path.node,true)).join('<br>')||'—']:[])
        ]),true)+
      (plan.reached<profile.to?'<p>The modeled route ends at level '+plan.reached+'.</p>':'');
  };
  form.addEventListener('submit',event=>{event.preventDefault();render();});
  render();
}
