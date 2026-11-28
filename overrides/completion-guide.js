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
  const target=(type,id)=>named(publicNode(type,id));
  const skill=id=>target('Skill',id);
  const quest=id=>target('Quest',id);
  const item=id=>target('Item',id);
  const dungeon=id=>target('Dungeon',id);
  const guide=(id,text)=>'<a href="'+escape(route('guide',{id}))+'">'+escape(text)+'</a>';
  const steps=[
    ['Get a weapon and start Act 1',quest('MQ1')+' · '+skill('Woodcutting')+' · '+skill('Fletching'),
      'Take the first quest as soon as it opens. Gather its exact materials and keep any extra logs and shafts for the next recipe.'],
    ['Build a food supply',quest('MQ2')+' · '+skill('Fishing')+' · '+skill('Cooking'),
      'Catch the fish the quest asks for. Cook extra food before leaving for combat. Keep some raw fish for Cooking XP and future recipes.'],
    ['Keep the story moving',quest('MQ3')+' · '+quest('MQ4')+' · '+quest('MQ5')+' · '+quest('MQ6'),
      'Do the current quest before a long grind. When it asks for a kill or a craft you will also need for the log, do it during that quest step.'],
    ['Open better gear and supply routes',skill('Mining')+' · '+skill('Smithing')+' · '+skill('Crafting')+' · '+skill('Runecrafting'),
      'Train the skill that gates the next useful upgrade. Use the training guides to time ore, bars and crafting together. For Magic, budget runes for the full session.'],
    ['Start repeatable jobs early',skill('Farming')+' · '+skill('Ranching')+' · '+skill('Hunting')+' · '+skill('Astrology'),
      'Plant crops and collect animal products alongside active training when the game allows it. Start with the constellation that boosts your next long grind. Train combat and Artisan skills while their materials and boosts are useful.'],
    ['Train all three combat styles',skill('Attack')+' · '+skill('Ranged')+' · '+skill('Magic')+' · '+skill('Herblore'),
      'Use the stance that gives XP for your target skill. Keep a shield for harder fights and a fast weapon for easy kills. Brew a potion when the charges cover a meaningful part of the next grind.'],
    ['Unlock longer idle fights',dungeon('HobgolbinCamp')+' · '+dungeon('VenomPit')+' · '+target('ShopPurchase','AutoEat2')+
      ' · <a href="#/save?view=combat">Combat Planner</a>',
      'Start with fights inside your Auto Eat limit. Venom Pit clears and Hitpoints 40 gate Auto Eat 2. Keep gear that improves protection even if it does little for XP.'],
    ['Cross off the easy log entries first',skill('Agility')+' · '+skill('Thieving')+' · '+skill('Beastcrafting')+
      ' · <a href="#/money">Money Making Guide</a>',
      'Finish guaranteed crafts and one-off purchases while training the skill. For repeated purchases, compare net gold after supplies. Use any money grind to finish drops or guild goals at the same time.'],
    ['Finish the long tail',item('NormalLog')+' · <a href="#/pets">Pets and drop rates</a> · '+guide('Astrology','Astrology Training'),
      'Finish each guild and quest chain. Hunt for remaining rare items and pets on activities that still count toward your other goals. Expect the last few random unlocks to take longer than the first batch.']
  ];
  if (save) {
    const unfinished=(completionGuideCatalog().groups.find(x=>x.id==='quests')?.rows||[]).map(x=>x.node)
      .find(node=>/^MQ\d+$/.test(bare(node.id))&&save.quests.get(node.id)?.status!==3);
    if (unfinished) steps.unshift(['Next story quest',named(unfinished),'Follow the current step and collect only what you need for it before committing to another grind.']);
  }
  return table(['Milestone','Skills and unlocks','What to do'],steps);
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
    '<section id="completion-simple" class="wiki-section"><h2>Quick route</h2><div></div></section>'+
    '<section id="completion-next" class="wiki-section" hidden><h2>Next steps from your save</h2><div></div></section>'+
    '<section id="completion-catalog" class="wiki-section"><h2>Detailed checklist</h2>'+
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
  function update(saveFile) {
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
  if (params.get('save')==='1') queueMicrotask(()=>{if(recent.isConnected)recent.click();});
}
