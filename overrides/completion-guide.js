function completionGuideHref() {
  return '<a class="row-link" href="#/completion">'+icon(publicNode('Skill','Hitpoints'))+'100% Training Guide</a>';
}

function completionGuideCatalog() {
  if (completionGuideCatalog.cached) return completionGuideCatalog.cached;
  const config=game.EntityConfig, configured=(entity,field)=>config[namespaced(entity)]?.[field]||[];
  const registered=(type,ids)=>[...new Set(ids.map(row=>publicNode(type,row.Id)).filter(Boolean))];
  const ordered=(type,ids)=>[...new Set([...registered(type,ids),...byType.get(type)||[]])]
    .filter(node=>!node.data.IgnoreCompletion);
  const skills=byType.get('Skill')||[];
  const skillEntries=(type,field)=>skills.flatMap(skill=>registered(type,configured(bare(skill.id),field)).map(node=>({node,skill})));
  const entries=(nodes)=>nodes.map(node=>({node}));
  const groups=[
    {id:'skills',label:'Skills',rows:entries(skills)},
    {id:'quests',label:'Quests',rows:entries(ordered('Quest',configured('Quests','Quests')))},
    {id:'items',label:'Items',rows:entries(ordered('Item',configured('CompletionLog','ItemCompletionOrder')))},
    {id:'monsters',label:'Monsters',rows:entries(ordered('Enemy',configured('CompletionLog','EnemyCompletionOrder')))},
    {id:'pets',label:'Pets',rows:skillEntries('Pet','Pets').filter(({node})=>!node.data.IgnoreCompletion)},
    {id:'guild',label:'Mastery Guild tasks',rows:skillEntries('MasteryGuildTask','MasteryGuildTasks')},
    {id:'dungeons',label:'Dungeon clears',rows:entries((byType.get('Dungeon')||[]).filter(node=>
      bare(node.data.Category)==='StandardDungeons'&&node.data.Enemies?.some(wave=>wave.Enemies?.some(entry=>entry.Weight>0))))},
    {id:'astrology',label:'Astrology nodes',rows:(byType.get('AstrologyConstellation')||[]).flatMap(parent=>
      [...(parent.data.MinorNodes||[]),...(parent.data.MajorNodes||[])].map(entry=>
        ({node:publicNode('AstrologyNode',entry.Id||entry.Node||entry),parent})).filter(row=>row.node))},
    {id:'upgrades',label:'Permanent shop unlocks',rows:entries((byType.get('ShopPurchase')||[]).filter(node=>
      node.data.DefaultBuyLimit>0&&node.data.Provides?.Bonuses))}
  ];
  const places=new Map();
  for (const area of idleData().areas) for (const id of area.enemies) {
    if (!places.has(id)) places.set(id,[]);
    places.get(id).push(area.node);
  }
  return completionGuideCatalog.cached={groups,places};
}

function completionGuideStory(save,named) {
  const ref=(type,id)=>named(publicNode(type,id));
  const all=(type,ids)=>ids.map(id=>ref(type,id)).join(' / ');
  const blocks=[
    ['Opening supplies',all('Skill',['Woodcutting','Mining','Smithing','Fletching']),
      all('Item',['NormalBow','StoneArrows','CopperSword']),
      'Craft the bow and arrows for Pointy Preparation. Keep three Copper Swords for the next quest before making spare weapons.'],
    ['Food and steady upgrades',all('Skill',['Fishing','Cooking','Farming']),
      all('Item',['RawSardine','Shrimp'])+' / '+all('ShopPurchase',['CopperReel','SprinklersI']),
      'Fish the 15 sardines while the quest objective is active. Keep food for the next fights. Start plots early and buy watering automation when you can keep the plots supplied.'],
    ['Finish Act 1',all('Quest',['MQ3','MQ4','MQ5','MQ6','MQ7','MQ8']),
      all('Item',['ClimbingHook','SulfurProtectionGloves','VolatileFireRune','SilverBar']),
      'Make the climbing kit for Misty Reconnaissance, then solve Rocky Rumble and Dungeon Breakout. Finish the braziers and defeat the Ringleader before moving to the desert.'],
    ['Open Act 2',all('Quest',['MQ9','MQ10','MQ11','MQ12']),
      all('Item',['CactiFilter','FilteredVial','GasMask','ConfiscatedVisitorPass']),
      'Gather scarab fibre and webbing during The Path to Melvor. Prepare the water filter and Gas Mask before the cave, then pickpocket the visitor passes.'],
    ['Finish Act 2',all('Quest',['MQ13','MQ14','MQ15','MQ16','MQ17']),
      ref('AstrologyConstellation','Syllia')+' / '+ref('Item','PotionOfRebirth'),
      'Unlock two major Syllia nodes for The Sunken Tower. Bring its potion and finish both Agility courses, then defeat Talm.'],
    ['Build for long fights',all('Skill',['Hitpoints','Defence','Slayer','Prayer']),
      all('ShopPurchase',['AutoEat2','AutoEat3']),
      'Reach the Hitpoints requirements and clear Venom Pit and Blackstone Gauntlet the required number of times. Use Combat Planner to find a setup for each harder dungeon.'],
    ['Level without wasting supplies',all('Skill',['Mining','Smithing','Runecrafting','Herblore','Beastcrafting']),
      all('ShopPurchase',['CopperPickaxeHead','CopperAxeHead']),
      'Get faster tools before a long grind if they repay their cost. Train on actions that make something the next skill actually consumes. Finish quests and guild tasks while the same actions still award useful XP.'],
    ['Finish the log',all('Skill',['Astrology','Ranching','Hunting','Agility','Thieving']),
      '<a href="#/pets">Pets</a> / <a href="#/money">Money Making Guide</a>',
      'Collect missing recipes, dungeon loot and guild tasks. Leave standalone pet grinds for last so every earlier XP gain gets a chance first.']
  ];
  return table(['When','Prioritize','Keep or unlock','What to do'],blocks);
}

function completionItemPlan(node,model,available,profile,save) {
  const refs=(incoming.get(node.key)||[]).filter(ref=>ref.role==='source'||
    ref.from.type==='MiningRecipe'&&['BarItem','StoneItem','EssenceItem'].includes(ref.path[0]));
  const candidates=dropEstimateSources(refs).map(method=>{
    const route=model.paths.get(node.id);
    const matches=route?.node===method.node;
    let interval=method.min ? (method.min+(method.max||method.min))/2 : null;
    if (method.node.type==='ThievingRecipe'&&profile) {
      const level=profile.levelFor('Thieving');
      const timing=level?thievingTiming(method.node,level,wikiSaveThievingMods(save,profile,method.node)):null;
      interval=timing?(method.trigger==='completion'?timing.seconds:timing.seconds/timing.wins):null;
    } else if (method.success==null && method.node.type!=='ThievingRecipe') interval=null;
    const expected=matches?route.seconds+route.cash/Math.max(1/3600,model.gpPerSecond):
      interval!=null&&method.p>0?interval/method.p:null;
    return {node:method.node,method,route:matches?route:null,expected,ready:available(method.node)};
  });
  if (model.paths.has(node.id) && !candidates.some(row=>row.route)) {
    const route=model.paths.get(node.id);
    candidates.push({node:route.node,route,expected:route.seconds+route.cash/Math.max(1/3600,model.gpPerSecond),
      ready:available(route.node)});
  }
  for (const ref of refs) if (!candidates.some(row=>row.node===ref.from)&&publicLinkable(ref.from)) {
    candidates.push({node:ref.from,expected:null,ready:available(ref.from)});
  }
  candidates.sort((a,b)=>Number(b.ready)-Number(a.ready)||
    (a.expected??Infinity)-(b.expected??Infinity)||(b.method?.p||0)-(a.method?.p||0));
  return [...new Map(candidates.slice().reverse().map(row=>[row.node.key,row])).values()]
    .sort((a,b)=>candidates.indexOf(a)-candidates.indexOf(b));
}

function completionQuestGoals(node,save) {
  const steps=node.data.Steps||[];
  const active=save?.quests.get(node.id)?.steps;
  const indexes=steps.map((step,i)=>({step,i})).filter(({step,i})=>!active||
    (active.get(String(step.Id??i))?.status??0)!==2);
  if (!indexes.length) return 'Completed';
  const sections=indexes.map(({step,i})=>{
    const tasks=(step.TasksInOrder||[]).map(task=>{
      const objectives=(task.Goals||[]).map(goal=>wikiTaskObjective({...node,data:{Goal:goal}}));
      for (const goal of task.ConditionGoals||[]) objectives.push(wikiTaskCondition(goal,node));
      if (task.Costs?.Items?.length||task.Costs?.Currencies?.length) objectives.push(wikiCosts(task.Costs,node));
      return objectives.map(objective=>'<li>'+objective+'</li>').join('');
    }).join('');
    return tasks?'<div><strong>Step '+(i+1)+'</strong><ul>'+tasks+'</ul></div>':'';
  }).filter(Boolean);
  return sections.length?'<details><summary>Objectives and materials</summary>'+sections.join('')+'</details>':'Open quest for objectives';
}

function completionTime(seconds) {
  return Number.isFinite(seconds) ? dropEstimateTime(seconds) : '—';
}

function completionGuidePage(params) {
  const {groups,places}=completionGuideCatalog();
  const guide=main;
  guide.innerHTML='<h1>100% Training Guide</h1>'+
    '<p>Follow the story, find upgrades that pay back their unlock time, then clean up the Completion Log.</p>'+
    '<div class="combat-fields"><label for="completion-file">Use your save</label>'+
    '<input id="completion-file" type="file" accept=".sav,.bak,application/octet-stream">'+
    '<button type="button" id="completion-recent">Use last import</button>'+
    '<button type="button" id="completion-fresh" hidden>Fresh character</button></div><p id="completion-status" role="status"></p>'+
    '<div class="combat-fields"><button type="button" id="completion-quick-mode" aria-pressed="true">Quick guide</button>'+
    '<button type="button" id="completion-full-mode" aria-pressed="false">Full walkthrough</button></div>'+
    '<section id="completion-simple" class="wiki-section"><h2>Quick guide</h2><div></div></section>'+
    '<section id="completion-walkthrough" class="wiki-section" hidden><h2>Full walkthrough</h2>'+
    '<p id="completion-route-summary" role="status"></p><div class="combat-fields">'+
    '<label>Phase<select id="completion-phase"></select></label>'+
    '<label>Find a step<input type="search" id="completion-step-query" placeholder="Quest, item, monster or step number"></label>'+
    '<button type="button" id="completion-route-prev">Previous steps</button><button type="button" id="completion-route-next">Next steps</button>'+
    '</div><p id="completion-route-range" role="status"></p><div id="completion-route-table"></div>'+
    '<details><summary>How the route is calculated</summary><p>The planner compares routes with training before or after guild tasks. It tracks banked materials, turn-ins, quest rewards and modeled XP. It compares routes using production time and the cost of replacing ingredients. Some fights use 64 seeded trials with equipment available at that step. Random steps end when the required drop is obtained. Times omit actions with an unverified duration, including fights with unresolved effects, farming and ranching.</p></details></section>'+
    '<section id="completion-next" class="wiki-section" hidden><h2>Next steps from your save</h2><div></div></section>'+
    '<section id="completion-catalog" class="wiki-section"><h2>Reference checklist</h2>'+
    '<div id="completion-progress"></div><div class="combat-fields">'+
    '<label>Category<select id="completion-group">'+groups.filter(g=>g.rows.length).map(g=>combatOption(g.id,g.label)).join('')+'</select></label>'+
    '<label>Search<input id="completion-query" type="search" placeholder="Item, skill, quest or monster"></label>'+
    '<label>Status<select id="completion-filter"><option value="">All</option><option value="missing">Missing</option>'+
    '<option value="ready">Ready now</option><option value="done">Completed</option></select></label></div>'+
    '<p id="completion-count" role="status"></p><div id="completion-list"></div>'+
    '<p id="completion-model-note" class="subtle" hidden>Estimates use repeatable sources with known timings. Includes material chains where modeled. Random loot can take longer. Use the item calculator for kill times, custom rates or confidence targets.</p>'+
    '<div class="combat-fields"><button type="button" id="completion-prev">Previous</button><button type="button" id="completion-more">Next</button></div></section>'+
    '<section id="completion-payback" class="wiki-section"><h2>When to get an upgrade</h2>'+
    '<div class="combat-fields"><label>Hours still needed for this grind <input id="completion-hours" type="number" min="0" max="100000" value="20" step=".5"></label>'+
    '<label>XP gain bonus (%) <input id="completion-xp" type="number" min="0" max="1000" value="10" step=".5"></label>'+
    '<label>Action time reduction (%) <input id="completion-speed" type="number" min="0" max="99" value="0" step=".5"></label></div>'+
    '<p id="completion-payback-result" role="status"></p>'+
    '<p>Use the boost that applies to the action you will actually train. Include travel through prerequisites, supplies and replacement costs when timing the detour.</p></section>';
  const root=guide.querySelector('#completion-simple'), outline=guide.querySelector('#completion-next'), list=guide.querySelector('#completion-list');
  const status=guide.querySelector('#completion-status'), file=guide.querySelector('#completion-file');
  const recent=guide.querySelector('#completion-recent'), fresh=guide.querySelector('#completion-fresh');
  const groupField=guide.querySelector('#completion-group'), queryField=guide.querySelector('#completion-query'), filter=guide.querySelector('#completion-filter');
  const pager=guide.querySelector('#completion-count'), prev=guide.querySelector('#completion-prev'), next=guide.querySelector('#completion-more');
  let save=null, profile=null, model=null, request=0, page=0, kit={}, iconLoad, itemCache=new Map();
  const configuredSkills=byType.get('Skill')||[];
  const quickMode=guide.querySelector('#completion-quick-mode'), fullMode=guide.querySelector('#completion-full-mode');
  const walkthrough=guide.querySelector('#completion-walkthrough'), phaseField=guide.querySelector('#completion-phase');
  const routeQuery=guide.querySelector('#completion-step-query'), routeSummary=guide.querySelector('#completion-route-summary');
  const routeTable=guide.querySelector('#completion-route-table'), routeRange=guide.querySelector('#completion-route-range');
  const routePrev=guide.querySelector('#completion-route-prev'), routeNext=guide.querySelector('#completion-route-next');
  let planned=null, routePage=0, routeToken=0;

  const named=(node,withArt=true)=>{
    if (!node) return '—';
    const src=privateWikiIcon(node,kit);
    if (!withArt) return link(node);
    if (!save) return link(node,true);
    return '<span class="combat-opt-name">'+(src?'<img class="icon" alt="" src="'+escape(src)+'">':'')+link(node)+'</span>';
  };
  const available=node=>Boolean(node&&(!profile||profile.eligible(node)&&
    (node.type!=='Enemy'||(places.get(node.id)||[]).some(place=>profile.eligible(place)))));
  const statistic=(stat,type,id)=>profile?.statistic({Statistic:namespaced(stat),[type]:id})||0;
  function taskDone({node,skill}) {
    const task=save.mastery.get(bare(skill.id))?.get(node.id);
    if (node.data.TriggerGoal&&!task?.trigger) return false;
    return node.data.Goal?task?.complete:Boolean(node.data.ConditionGoal&&profile.test(node.data.ConditionGoal,node));
  }
  function planFor(node) {
    if (!model) model=profile?moneySourceModel(null,null,null,false,profile):moneySourceModel(99);
    if (!itemCache.has(node)) itemCache.set(node,completionItemPlan(node,model,available,profile,save));
    return itemCache.get(node);
  }
  function progressOf(group,row) {
    if (!save) return {done:false,ready:false};
    const {node}=row, id=node.id, d=node.data;
    const done={
      skills:()=>profile.levelFor(id)>=99,
      quests:()=>save.quests.get(id)?.status===3,
      items:()=>statistic('BankItemFound','Item',id)>0,
      monsters:()=>statistic('CombatEnemyKilled','Enemy',id)>0,
      pets:()=>profile.petIds.has(id),
      guild:()=>taskDone(row),
      dungeons:()=>statistic('CombatDungeonCompleted','Dungeon',id)>0,
      astrology:()=>profile.nodes.has(id),
      upgrades:()=>(save.shop.get(id)||0)>=d.DefaultBuyLimit
    }[group]();
    const ready=!done&&!row.countOnly&&({
      items:()=>planFor(node).some(source=>source.ready),
      monsters:()=>available(node)&&(places.get(id)||[]).some(available),
      pets:()=>!d.Goal || profile.test(d.Goal,node),
      guild:()=>(!d.LinkedTask||taskDone({...row,node:publicNode('MasteryGuildTask',d.LinkedTask)||node}))&&available(node)
    }[group]||(()=>available(node)))();
    return {done,ready};
  }
  const catalogBody=(group,row)=>{
    const {node,skill,parent}=row, d=node.data;
    const req=()=>guideV2ReqList(node).length?requirements(node).html:'';
    if (group==='skills') {
      const level=profile?.levelFor(node.id)||1;
      return [numericCell(level),numericCell(Math.max(0,trainingXP(99)-(save?.skills.get(bare(node.id))||0))),
        '<a href="'+escape(route('guide',{id:bare(node.id)}))+'">Training route</a>'];
    }
    if (group==='items') {
      const sources=planFor(node), chosen=sources[0];
      if (!chosen) return ['See item page','—'];
      const {route,method,expected}=chosen;
      const label=method&&method.p<1?'<br><small>'+publicChanceDisplay(method.p)+' '+escape(method.name)+'</small>':'';
      const materials=route?.inputs.length?'<details><summary>Supply chain</summary><ul>'+moneyRouteSteps(route.inputs).map(({path,qty})=>
        '<li>'+named(publicNode('Item',path.id))+' ×'+escape(number(qty))+' · '+named(path.node)+'</li>').join('')+'</ul></details>':'';
      return [named(chosen.node)+label+materials+(sources.length>1?'<details><summary>Other sources ('+(sources.length-1)+')</summary><ul>'+
        sources.slice(1).map(source=>'<li>'+named(source.node)+(source.method?.p<1?' · '+publicChanceDisplay(source.method.p):'')+'</li>').join('')+'</ul></details>':''),
        expected!=null&&expected>0?completionTime(expected):'—'];
    }
    if (group==='quests') return [req()||'Available at the start of its quest chain',numericCell(d.Steps?.length||0),completionQuestGoals(node,save)];
    if (group==='monsters') return [(places.get(node.id)||[]).map(place=>named(place)).join('<br>')||'See monster page',
      numericCell(payload.monsters.enemies[bare(node.id)]?.combatLevel)];
    if (group==='pets') {
      const trigger=d.Trigger?.Data, xp=bare(d.Trigger?.Type)==='ChancePerExperience'?trigger?.ScaleFactor:null;
      return [named(skill),xp?'One roll per XP gain · <a href="#/pets">Drop rates</a>':(d.Goal?wikiTaskCondition(d.Goal,node):'See pet page'),
        xp?numericCell(Math.ceil(xp*Math.LN2)):'—'];
    }
    if (group==='guild') return [named(skill),wikiTaskObjective(node),numericCell(publicNode('MasteryGuildCategory',d.Category)?.data.BasePoints)];
    if (group==='dungeons') return [req()||'—',numericCell((d.Enemies||[]).reduce((sum,wave)=>sum+wave.Count,0))];
    if (group==='astrology') return [named(parent),escape(d.NodeType),req()||'—',wikiAllBonusText(d.Bonuses,node)];
    if (group==='upgrades') return [req()||'—',wikiCosts(d.Costs,node),
      wikiAllBonusText(d.Provides.Bonuses,node)||'See upgrade page'];
    return [];
  };
  const columns={
    skills:['Level','XP to 99','Guide'],quests:['Unlock','Steps','Quest walkthrough'],items:['How to obtain','Estimated time / item'],
    monsters:['Locations','Combat level'],pets:['Skill','Unlock','Approx. XP for 50% chance'],
    guild:['Skill','Objective','Points'],dungeons:['Unlock','Enemies per clear'],astrology:['Constellation','Tier','Unlock','Effect'],
    upgrades:['Unlock','Cost','Effect']
  };
  function put(element,html) {
    if (!save) { element.innerHTML=html; return; }
    const template=document.createElement('template');
    template.innerHTML=html;
    for (const image of template.content.querySelectorAll('img:not([src^="data:"])')) image.remove();
    element.replaceChildren(template.content);
  }
  function renderList(reset=false) {
    if (!list.isConnected) return;
    if (reset) page=0;
    const group=groups.find(g=>g.id===groupField.value)||groups[0];
    guide.querySelector('#completion-model-note').hidden=group.id!=='items';
    const query=queryField.value.trim().toLowerCase(), mode=filter.value;
    const rows=group.rows.filter(r=>[r.node,r.parent,r.skill].some(node=>node?.name.toLowerCase().includes(query))).map(row=>
      ({row,...(mode?progressOf(group.id,row):{})})).filter(({done,ready})=>!mode||(mode==='done'?done:mode==='ready'?ready:!done));
    const limit=30, offset=page*limit;
    const displayed=rows.slice(offset,offset+limit).map(({row})=>{
      const flags=progressOf(group.id,row);
      const heading=group.id==='guild'?escape(row.node.name):named(row.node);
      return [heading,...catalogBody(group.id,row),...(save?[flags.done?'Done':flags.ready?'Ready':'Missing']:[])];
    });
    put(list,displayed.length?table(['Entry',...columns[group.id],...(save?['Status']:[])],displayed,true):'<p>No entries match.</p>');
    pager.textContent=rows.length?(offset+1)+'–'+Math.min(offset+limit,rows.length)+' of '+number(rows.length):'0 entries';
    prev.disabled=page===0;
    next.disabled=offset+limit>=rows.length;
  }
  function renderWalkthrough(reset=false) {
    if(!planned)return;
    if(reset) routePage=0;
    const query=routeQuery.value.trim().toLowerCase(), phase=phaseField.value;
    const words=query.split(/\s+/).filter(Boolean);
    const rows=planned.steps.filter(step=>{
      if(phase&&step.phase!==phase)return false;
      if(/^\d+$/.test(query))return step.number===Number(query);
      const label=[step.action,step.node?.name,step.target?.name,step.context?.quest.name].filter(Boolean).join(' ').toLowerCase();
      return words.every(word=>label.includes(word));
    });
    const limit=40, start=routePage*limit;
    put(routeTable,rows.length?table(['Step','Phase','Action','Instructions','Est. time'],
      rows.slice(start,start+limit).map(step=>completionRouteStep(step,named))):'<p>No steps match.</p>');
    routeRange.textContent=rows.length?number(start+1)+'–'+number(Math.min(start+limit,rows.length))+' of '+number(rows.length)+' matching steps':'0 matching steps';
    routePrev.disabled=start===0;
    routeNext.disabled=start+limit>=rows.length;
  }
  async function buildWalkthrough() {
    if(planned){renderWalkthrough();return;}
    const token=++routeToken;
    routeSummary.textContent='Planning quest dependencies, level unlocks and supply chains…';
    phaseField.disabled=routeQuery.disabled=routePrev.disabled=routeNext.disabled=true;
    routeTable.replaceChildren();
    const yieldBrowser=()=>new Promise(resolve=>setTimeout(resolve,0));
    await yieldBrowser();
    const active=()=>routeSummary.isConnected&&token===routeToken;
    if(!active())return;
    const isDone=(group,row)=>progressOf(group,{...row,countOnly:true}).done;
    try {
      async function plan(priority,label) {
        const run=completionRoutePlan(save,profile,isDone,priority);
        while(active()) {
          const next=run.next();
          if(next.done)return next.value;
          const message=label+' · '+next.value+'…';
          if(routeSummary.textContent!==message)routeSummary.textContent=message;
          await yieldBrowser();
        }
      }
      const early=await plan('early','Testing earlier level training');
      if(!active())return;
      const overlap=await plan('overlap','Testing earlier guild objectives');
      if(!active())return;
      planned=[early,overlap].sort((a,b)=>a.unknown-b.unknown||a.measured-b.measured||a.steps.length-b.steps.length)[0];
      const timed=planned.steps.filter(step=>step.seconds>0).length;
      routeSummary.textContent=number(planned.steps.length)+' numbered steps · '+number(timed)+' timed actions · '+
        number(planned.unknown)+' actions with variable or unknown time.';
      phaseField.innerHTML=combatOption('','All phases')+
        [...new Set(planned.steps.map(step=>step.phase))].map(phase=>combatOption(phase,phase)).join('');
      phaseField.disabled=routeQuery.disabled=false;
      renderWalkthrough(true);
    } catch(error) {
      routeSummary.textContent='Could not build the route for this save.';
      console.error('Completion route failed',error);
    }
  }
  function showMode(full) {
    root.hidden=full;
    walkthrough.hidden=!full;
    quickMode.setAttribute('aria-pressed',String(!full));
    fullMode.setAttribute('aria-pressed',String(full));
    if(full)buildWalkthrough();
  }
  quickMode.addEventListener('click',()=>showMode(false));
  fullMode.addEventListener('click',()=>showMode(true));
  for(const field of [phaseField,routeQuery])field.addEventListener('input',()=>renderWalkthrough(true));
  routePrev.addEventListener('click',()=>{routePage--;renderWalkthrough();});
  routeNext.addEventListener('click',()=>{routePage++;renderWalkthrough();});

  function update(saveFile) {
    ++routeToken;
    planned=null;
    routePage=0;
    routeQuery.value='';
    save=saveFile;
    profile=save?wikiSaveProfile(save):null;
    if (save) profile.mining=wikiSaveMining(save,profile);
    model=null;
    itemCache=new Map();
    fresh.hidden=!save;
    filter.disabled=!save;
    filter.value='';
    put(root.lastElementChild,completionGuideStory(save,named));
    outline.hidden=!save;
    if (save) {
      const advice=wikiSaveAdvice(save);
      const rows=configuredSkills.map(node=>[node,advice.training.get(bare(node.id))?.[0]]).filter(([,a])=>Number.isFinite(a?.time))
        .sort((a,b)=>a[1].time-b[1].time).slice(0,12);
      const active=(byType.get('Quest')||[]).filter(node=>[1,2].includes(save.quests.get(node.id)?.status));
      const gold=advice.gold[0];
      put(outline.lastElementChild,(active.length?'<p>Active quests '+active.slice(0,8).map(node=>named(node)).join(' · ')+'</p>':'')+
        (rows.length?'<h3>Quickest next levels</h3>'+table(['Skill','Next level','Train on','Effective XP/s','Time'],rows.map(([node,a])=>
          [named(node),numericCell(a.level+1),named(a.node),
            numericCell((trainingXP(a.level+1)-save.skills.get(bare(node.id)))/a.time),completionTime(a.time)]),true):'')+
        (gold?'<p>Best modeled gold route now '+named(gold.entry.n)+' · '+wikiSaveGP(gold.rate)+'/h. <a href="#/save">See the supply breakdown</a></p>':''));
    } else outline.lastElementChild.replaceChildren();
    const log=guide.querySelector('#completion-progress');
    const counted=groups.filter(g=>['skills','quests','items','monsters','pets','guild'].includes(g.id));
    log.innerHTML=table(['Completion Log','Checklist entries',...(save?['Recorded']:[])],counted.map(g=>[
      escape(g.label),numericCell(g.rows.length),...(save?[numericCell(g.rows.filter(r=>progressOf(g.id,{...r,countOnly:true}).done).length)]:[])]));
    renderList(true);
    if(!walkthrough.hidden)buildWalkthrough();
  }
  async function fromFile(selected,token) {
    if (!selected) { status.textContent='No recent save in this browser.'; return; }
    if (selected.size<16||selected.size>8*1024*1024) { status.textContent='Choose a Melvor Idle 2 .sav or .bak file under 8 MB.'; return; }
    status.textContent='Reading save locally…';
    try {
      const read=wikiSaveParse(await wikiSaveInflate(selected));
      if (!list.isConnected||token!==request) return;
      if (location.protocol!=='file:' && !iconLoad) {
        iconLoad=Promise.all([import('./combat-icons.js'),import('./guide-icons.js')]).then(modules=>{
          kit=Object.assign({},...modules.map(module=>module.default));
        }).catch(()=>{});
      }
      await iconLoad;
      if (!list.isConnected||token!==request) return;
      update(read);
      status.textContent='Checklist updated from your local save.';
    } catch {
      if (list.isConnected&&token===request) status.textContent='Could not read this Melvor Idle 2 save.';
    }
  }
  file.addEventListener('change',()=>{if (file.files[0]) fromFile(file.files[0],++request);});
  recent.addEventListener('click',async()=>{
    const token=++request;
    try {
      const saved=await wikiSaveCache('read');
      if (token===request&&list.isConnected) await fromFile(saved,token);
    } catch { if (token===request) status.textContent='Recent save unavailable in this browser.'; }
  });
  fresh.addEventListener('click',()=>{
    ++request;
    file.value='';
    status.textContent='';
    update(null);
  });
  for (const el of [groupField,queryField,filter]) el.addEventListener('input',()=>renderList(true));
  prev.addEventListener('click',()=>{page--;renderList();});
  next.addEventListener('click',()=>{page++;renderList();});
  const paybackInputs=['hours','xp','speed'].map(id=>guide.querySelector('#completion-'+id));
  const paybackText=guide.querySelector('#completion-payback-result');
  function payback() {
    if (paybackInputs.some(el=>!el.checkValidity()||el.value==='')) { paybackText.textContent='Enter valid values above.'; return; }
    const [hours,xp,speed]=paybackInputs.map(el=>el.valueAsNumber);
    const saved=hours*(1-(1-speed/100)/(1+xp/100));
    paybackText.textContent='Break-even unlock time '+completionTime(saved*3600)+'. A faster unlock saves time on this grind.';
  }
  paybackInputs.forEach(el=>el.addEventListener('input',payback));
  payback();
  update(null);
  if(params.get('mode')==='full')showMode(true);
  if (params.get('save')==='1') queueMicrotask(()=>{if(recent.isConnected)recent.click();});
}
