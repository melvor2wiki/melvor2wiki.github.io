function farmingPlotLabel(node) {
  const category=node?.data?.Category;
  return category&&(node.type==='FarmingRecipe'||node.type==='FarmingPlot')
    ? publicNode('FarmingCategory',category)?.name||human(category) : '';
}

function farmingDuration(seconds) {
  if(!Number.isFinite(seconds))return 'Unavailable';
  const [unit,scale]=seconds>=86400?['d',86400]:['h',3600];
  return number(seconds/scale)+' '+unit;
}

function farmingSeedMethods(item) {
  farmingSeedMethods.cache ||= new Map();
  if(!farmingSeedMethods.cache.has(item.key)){
    const refs=(incoming.get(item.key)||[]).filter(r=>r.role==='source');
    farmingSeedMethods.cache.set(item.key,{refs,methods:dropEstimateSources(refs)});
  }
  return farmingSeedMethods.cache.get(item.key);
}

function farmingSeedModel(support,supportLevel=()=>support) {
  const memo=new Map();
  let money;
  function acquire(item,level,parents=new Set()){
    if(!item||parents.has(item.key))return null;
    const key=level+'/'+item.key;
    if(!parents.size&&memo.has(key))return memo.get(key);
    const levelFor=skill=>skill==='Farming'?level:supportLevel(skill);
    const ancestry=new Set([...parents,item.key]);
    let best=null;
    for(const method of farmingSeedMethods(item).methods){
      const {node,rolls}=method;
      if(!trainingEligible(node,levelFor,true)||!rolls?.length)continue;
      const d=node.data;
      const yields=rolls.flat().reduce((sum,row)=>sum+row.p*(row.low+row.high)/2,0);
      if(!(yields>0))continue;
      let duration,inputs=[],currencies=[];
      if(node.type==='Item'){
        duration=0;
        inputs=[{Item:node.id,Quantity:1}];
      }else if(node.type==='ShopPurchase'){
        if(d.DefaultBuyLimit>0)continue;
        duration=0;
        inputs=d.Costs?.Items||[];
        currencies=d.Costs?.Currencies||[];
      }else if(node.type==='ThievingRecipe'){
        const timing=thievingTiming(node,supportLevel('Thieving'));
        duration=method.trigger==='completion'?timing.seconds:timing.seconds/timing.wins;
      }else if(['WoodcuttingRecipe','FishingRecipe','MiningRecipe','FiremakingRecipe','ArtisanRecipe'].includes(node.type)){
        duration=method.min?(method.min+(method.max||method.min))/2:null;
        inputs=moneyRecurringInputs(node);
        currencies=d.Ingredients?.Currencies||[];
      }
      if(!Number.isFinite(duration)||!inputs||currencies.some(c=>bare(c.Currency)!=='GoldPieces'))continue;
      const upstream=inputs.map(input=>({input,source:acquire(publicNode('Item',input.Item),level,ancestry)}));
      if(upstream.some(row=>!row.source))continue;
      const cash=currencies.reduce((sum,entry)=>sum+entry.Quantity,0);
      if(cash){
        money ||= moneySourceModel(support);
        if(!(money.gpPerSecond>0))continue;
        duration+=cash/money.gpPerSecond;
      }
      duration+=upstream.reduce((sum,row)=>sum+row.source.seconds*row.input.Quantity,0);
      const seconds=duration/yields;
      if(!best||seconds<best.seconds)best={method,seconds,upstream};
    }
    // A nested visit may rule out a circular source specific to its caller.
    if(!parents.size)memo.set(key,best);
    return best;
  }
  return acquire;
}

function farmingTrainingChoices(crops,level,profile,acquire) {
  const levelFor=skill=>skill==='Farming'?level:(profile.supportLevel?.(skill)??profile.support);
  const eligible=node=>trainingEligible(node,levelFor,true);
  const available=new Map();
  for(const plot of byType.get('FarmingPlot')||[]){
    if(!eligible(plot))continue;
    const category=plot.data.Category;
    if(!available.has(category))available.set(category,[]);
    available.get(category).push(plot);
  }
  const options=new Map();
  for(const node of crops){
    const data=node.data,category=data.Category,plots=available.get(category);
    const categoryNode=publicNode('FarmingCategory',category);
    if(!plots||!eligible(node)||(categoryNode&&!eligible(categoryNode)))continue;
    const mods=profile.savedValues?.(node)||(()=>0);
    const interval=(ms,flat,pct)=>Math.max(0,Math.floor((ms+mods(flat))*(1+mods(pct))))/1000;
    const growth=interval(data.BaseInterval,'FlatInterval','PercentInterval');
    const regrowth=data.RegrowInterval>0?interval(data.RegrowInterval,'FlatInterval','PercentInterval'):0;
    const regrows=regrowth>0?Math.max(0,Math.trunc((data.Regrows||0)+mods('FlatRegrows'))):0;
    const harvestXP=Math.max(0,(data.BaseExperience+mods('FlatXPGained'))*(1+mods('PercentXPGained')));
    if(!(harvestXP>0)||!(growth>0))continue;
    const supplies=data.Ingredients?.Items||[];
    const sources=profile.banked?[]:supplies.map(input=>acquire(publicNode('Item',input.Item),level));
    if(!profile.banked&&(sources.some(source=>!source)||data.Ingredients?.Currencies?.length))continue;
    const prep=sources.reduce((sum,source,index)=>sum+source.seconds*supplies[index].Quantity,0);
    const cycle=growth+regrows*regrowth,xp=harvestXP*(1+regrows)*plots.length;
    const choice={node,plots,growth,regrowth,regrows,harvestXP,prep,passiveRate:xp/cycle,load:prep*plots.length/cycle};
    if(!options.has(category))options.set(category,[]);
    options.get(category).push(choice);
  }
  const selected=[];
  let passive=0,load=0;
  // Rank parallel categories with shared supply effort. The timeline below
  // also allows gathering to overlap growth on other plots.
  while(options.size){
    const best=[...options.values()].flat().reduce((previous,choice)=>{
      const rate=(passive+choice.passiveRate)/(1+load+choice.load);
      return rate>(previous?.rate||passive/(1+load))?{choice,rate}:previous;
    },null)?.choice;
    if(!best)break;
    selected.push(best);
    passive+=best.passiveRate;
    load+=best.load;
    options.delete(best.node.data.Category);
  }
  return selected;
}

function farmingTrainingPlan(crops,profile,acquire) {
  const target=trainingXP(profile.to),growing=new Map(),stages=[];
  let xp=profile.currentXP,elapsed=0,supplyEnd=0,level=profile.from,choices=[],stage=null;
  let nextThreshold=trainingXP(level+1);
  function choose() {
    choices=farmingTrainingChoices(crops,level,profile,acquire);
    const key=choices.map(c=>c.node.key+'/'+c.plots.length).sort().join('|');
    if(stage?.key!==key){
      stage={key,from:level,to:level,choices,start:elapsed,end:elapsed,prep:0};
      stages.push(stage);
    }
  }
  if(xp<target)choose();
  while(xp<target){
    for(const choice of choices){
      for(const plot of choice.plots){
        if(growing.has(plot.key))continue;
        supplyEnd=Math.max(elapsed,supplyEnd)+choice.prep;
        growing.set(plot.key,{choice,at:supplyEnd+choice.growth,remaining:choice.regrows});
      }
    }
    if(!growing.size)break;
    const nextHarvest=Math.min(...[...growing.values()].map(plot=>plot.at));
    stage.prep+=Math.max(0,Math.min(nextHarvest,supplyEnd)-elapsed);
    elapsed=nextHarvest;
    for(const [key,plot] of growing){
      if(plot.at!==elapsed)continue;
      xp+=plot.choice.harvestXP;
      if(plot.remaining>0){
        plot.remaining--;
        plot.at+=plot.choice.regrowth;
      }else growing.delete(key);
    }
    stage.end=elapsed;
    if(xp>=nextThreshold){
      while(level<profile.to&&xp>=nextThreshold){
        level++;
        nextThreshold=trainingXP(level+1);
      }
      stage.to=level;
      if(xp<target)choose();
    }
  }
  return {stages,elapsed,reached:level};
}

function farmingSourceName(method) {
  const {node}=method;
  const skill=({Enemy:'Combat',Dungeon:'Combat',ThievingRecipe:'Thieving',WoodcuttingRecipe:'Woodcutting',
    HuntingAnimal:'Hunting',ShopPurchase:'Shop',Item:'Open',FarmingRecipe:'Farming',
    FishingRecipe:'Fishing',MiningRecipe:'Mining',FiremakingRecipe:'Firemaking'})[node.type];
  const skillNode=skill&&publicNode('Skill',skill);
  const level=skillNode&&guideV2Level(node,skill);
  return (skillNode?icon(skillNode)+'<span class="farming-source-level">(LVL '+number(level)+')</span> ':'')+link(node,true);
}

function farmingSourceLine(item,source) {
  if(!item)return 'Source unavailable';
  if(source){
    const chain=source.upstream.map(({source})=>farmingSourceName(source.method)).join(', ');
    return farmingSourceName(source.method)+' · '+publicChanceDisplay(source.method.p)+' '+escape(source.method.name)+
      (chain?' · via '+chain:'')+' ~'+trainingTime(source.seconds)+'/unit';
  }
  const {refs,methods}=farmingSeedMethods(item);
  const method=methods.slice().sort((a,b)=>b.p-a.p)[0];
  return (method?farmingSourceName(method)+' · '+publicChanceDisplay(method.p)+' '+escape(method.name)+' · ':
    refs.length?link(refs[0].from)+' · ':'')+'Timing unavailable';
}

function farmingTrainingSection() {
  return '<p>'+readerText(readerNotes('Farming')[0])+'</p>'+
    '<form id="farming-training">'+trainingManualControls(
    '<label>Other skills at level <input name="support" type="number" min="1" max="99" value="99" required></label> '+
    '<label>Effective XP/hour <input name="rate" type="text" inputmode="numeric" autocomplete="off" placeholder="Optional"></label> '+
    '<label><input name="banked" type="checkbox"> Use banked planting supplies</label>')+'</form>'+
    '<div id="farming-training-result" aria-live="polite"></div>'+
    '<h3>What to grow</h3>'+
    '<div id="farming-training-sources"></div>';
}

function farmingStartTraining() {
  const form=main.querySelector('#farming-training');
  if(!form)return;
  const crops=guideV2UnlockNodes('Farming').slice().sort(wikiByLevel);
  const result=main.querySelector('#farming-training-result'),sources=main.querySelector('#farming-training-sources');
  let loadedSave, savedProfile;
  const modifiers=new Map();
  const savedValues=node=>{
    if(!savedProfile)return null;
    if(!modifiers.has(node.id))modifiers.set(node.id,wikiSaveSkillValues(loadedSave,savedProfile,'Farming',node));
    return modifiers.get(node.id);
  };
  const render=()=>{
    const manual=trainingIsManual(form);
    const supportLevel=!manual&&loadedSave?skill=>wikiSaveLevel(loadedSave.skills.get(skill)||0):undefined;
    const support=manual?form.elements.support.valueAsNumber:supportLevel?
      Math.min(...['Thieving','Fishing','Woodcutting','Mining'].map(supportLevel)):99;
    const profile={...trainingTargetValues(form),support,supportLevel,
      banked:manual&&form.elements.banked.checked,savedValues};
    const acquire=farmingSeedModel(profile.support,profile.supportLevel),plan=farmingTrainingPlan(crops,profile,acquire);
    const remaining=Math.max(0,trainingXP(profile.to)-profile.currentXP),measuredRate=manual?trainingXPInputValue(form.elements.rate):NaN;
    result.innerHTML='<p><strong>'+trainingWholeXP(Math.ceil(remaining))+' XP left to level '+profile.to+'</strong>'+
      (plan.reached>=profile.to&&remaining?' · Estimated elapsed time <strong>'+farmingDuration(plan.elapsed)+'</strong>':'')+
      (measuredRate>0&&remaining?' · At your measured rate <strong>'+farmingDuration(remaining*3600/measuredRate)+'</strong>':'')+'</p>'+
      (plan.reached<profile.to?'<p>The timed route ends at level '+plan.reached+'. Check seed sources or select banked planting supplies.</p>':'')+
      (savedProfile?'<p>Uses permanent growth and XP bonuses the save verifies; plot-specific states and consumables are not forecast.</p>':'');
    const rateFor=({plots,harvestXP,regrows,growth,regrowth,prep})=>{
      const elapsed=growth+regrows*regrowth+prep*plots.length;
      return elapsed>0?3600*harvestXP*(1+regrows)*plots.length/elapsed:0;
    };
    const groups=plan.stages.filter(stage=>stage.choices.length).map(stage=>'<tbody>'+
      stage.choices.slice().sort((a,b)=>rateFor(b)-rateFor(a)).map((choice,i)=>{
        const {node,plots}=choice;
        const inputs=node.data.Ingredients?.Items||[], count=plots.length;
        return '<tr>'+(i===0?'<th scope="rowgroup" rowspan="'+stage.choices.length+'">'+
          (stage.from===stage.to?number(stage.from):stage.from+'–'+stage.to)+'</th>':'')+
          '<td>'+link(node,true)+' ×'+number(count)+'</td><td>'+guideV2Quantity(inputs)+'</td><td>'+
          (inputs.map(({Item})=>farmingSourceLine(publicNode('Item',Item),acquire(publicNode('Item',Item),stage.from))).join('<br>')||'—')+
          '</td><td class="numeric">'+number(Math.round(rateFor(choice)))+'</td></tr>';
      }).join('')+'</tbody>');
    sources.innerHTML=groups.length?'<div class="table-frame"><table class="farming-levels"><thead><tr>'+
      ['Levels','Crop','Planting supplies','Obtained from','XP/h'].map(label=>'<th scope="col">'+label+'</th>').join('')+
      '</tr></thead>'+groups.join('')+'</table></div><p>XP/h is per crop across the listed plots. It includes growth, regrowth and the time to get every planting material for those plots'+
      (profile.banked?' unless already banked.':'. Different crops can grow in parallel.')+'</p>':'<p>No crops needed in this level range.</p>';
  };
  trainingTargetEvents(form,'Farming',render,save=>{
    if(loadedSave===save)return false;
    loadedSave=save;
    savedProfile=save?wikiSaveProfile(save):null;
    modifiers.clear();
    return true;
  });
}

function farmingTrainingAssumptions() {
  return '<p>The estimate starts with empty plots, assumes level-eligible plots are purchased and other unlocks are met.'+
    ' It credits base XP when crops are harvested, keeps regrowing crops planted and gathers supplies while other plots grow.</p>'+
    '<p>Supply work uses expected items per roll at base rates, including drop probability and quantity. Thieving timing includes failures and stuns.'+
    ' One supply activity runs at a time. Routes with unavailable timing or finite shop stock stay outside the repeating estimate.'+
    ' Crop care, food, delays, bonuses and plot purchase time are outside the estimate.</p>';
}
