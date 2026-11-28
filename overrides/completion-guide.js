function completionGuideIcon() {
  const src=imageSource('res://Assets/Icons/CompletionLog.png');
  return src?'<img class="icon" alt="" src="'+escape(src)+'">':'';
}

function completionGuideHref() {
  return '<a class="row-link" href="#/completion">'+completionGuideIcon()+'100% Training Guide</a>';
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

function completionTime(seconds) {
  return Number.isFinite(seconds) ? dropEstimateTime(seconds) : '—';
}

function completionGuidePage(params) {
  const {groups}=completionGuideCatalog();
  const guide=main;
  guide.innerHTML='<h1>100% Training Guide</h1>'+
    '<p>Plan the six categories in the in-game Completion Log. Dungeon clears, shop purchases and Astrology nodes enter the route when they unlock or speed up a completion goal.</p>'+
    '<div class="combat-fields"><label for="completion-file">Use your save</label>'+
    '<input id="completion-file" type="file" accept=".sav,.bak,application/octet-stream">'+
    '<button type="button" id="completion-recent">Use last import</button>'+
    '<button type="button" id="completion-fresh" hidden>Fresh character</button></div><p id="completion-status" role="status"></p>'+
    '<div class="combat-fields"><button type="button" id="completion-quick-mode" aria-pressed="true">Quick guide</button>'+
    '<button type="button" id="completion-full-mode" aria-pressed="false">Full walkthrough</button></div>'+
    '<section id="completion-simple" class="wiki-section"><h2>Quick guide</h2><div></div></section>'+
    '<section id="completion-walkthrough" class="wiki-section" hidden><h2>Full walkthrough</h2>'+
    '<div id="completion-route-summary" role="status"></div><div class="combat-fields">'+
    '<label>Phase<select id="completion-phase"></select></label>'+
    '<label>Find a step<input type="search" id="completion-step-query" placeholder="Quest, item, monster or step number"></label>'+
    '<button type="button" id="completion-route-prev">Previous steps</button><button type="button" id="completion-route-next">Next steps</button>'+
    '</div><p id="completion-route-range" role="status"></p><div id="completion-route-table"></div>'+
    '<div class="combat-fields"><button type="button" id="completion-route-prev-bottom">Previous steps</button>'+
    '<button type="button" id="completion-route-next-bottom">Next steps</button></div>'+
    '<details><summary>How the route is calculated</summary><p>The planner compares training early with splitting training around the guild tasks. It tracks banked materials, turn-ins, quest rewards and modeled XP. It includes production time for ingredients, supported gear bonuses, parallel plots, crop regrowth and herds. Supported fights use 64 seeded trials. Random drops use expected attempts. Long loot batches leave a conservative reserve of common byproducts. Keep the drops shown by the game and check any missing items at cleanup. Active work and passive growth are shown separately. Mastery Guild batches have their own estimates. Rates marked unavailable are excluded from the totals.</p></details></section>'+
    '<section id="completion-next" class="wiki-section" hidden><h2>Next steps from your save</h2><div></div></section>'+
    '<section id="completion-catalog" class="wiki-section" hidden><h2>Completion Progress</h2>'+
    '<div id="completion-progress"></div></section>';
  const root=guide.querySelector('#completion-simple'), outline=guide.querySelector('#completion-next');
  const status=guide.querySelector('#completion-status'), file=guide.querySelector('#completion-file');
  const recent=guide.querySelector('#completion-recent'), fresh=guide.querySelector('#completion-fresh');
  let save=null, profile=null, request=0, kit={}, iconLoad;
  const configuredSkills=byType.get('Skill')||[];
  const quickMode=guide.querySelector('#completion-quick-mode'), fullMode=guide.querySelector('#completion-full-mode');
  const walkthrough=guide.querySelector('#completion-walkthrough'), phaseField=guide.querySelector('#completion-phase');
  const routeQuery=guide.querySelector('#completion-step-query'), routeSummary=guide.querySelector('#completion-route-summary');
  const routeTable=guide.querySelector('#completion-route-table'), routeRange=guide.querySelector('#completion-route-range');
  const routePrev=guide.querySelector('#completion-route-prev'), routeNext=guide.querySelector('#completion-route-next');
  const routePrevBottom=guide.querySelector('#completion-route-prev-bottom'), routeNextBottom=guide.querySelector('#completion-route-next-bottom');
  let planned=null, routePage=0, routeToken=0;

  const named=(node,withArt=true)=>{
    if (!node) return '—';
    const src=privateWikiIcon(node,kit);
    if (!withArt) return link(node);
    if (!save) return link(node,true);
    return '<span class="combat-opt-name">'+(src?'<img class="icon" alt="" src="'+escape(src)+'">':'')+link(node)+'</span>';
  };
  const statistic=(stat,type,id)=>profile?.statistic({Statistic:namespaced(stat),[type]:id})||0;
  function taskDone({node,skill}) {
    const task=save.mastery.get(bare(skill.id))?.get(node.id);
    if (node.data.TriggerGoal&&!task?.trigger) return false;
    if(node.data.Goal)return Boolean(task?.complete);
    if(node.data.ConditionGoal)return Boolean(profile.test(node.data.ConditionGoal,node));
    return Boolean(task?.trigger);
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
    return {done};
  }
  function put(element,html) {
    if (!save) { element.innerHTML=html; return; }
    const template=document.createElement('template');
    template.innerHTML=html;
    for (const image of template.content.querySelectorAll('img:not([src^="data:"])')) image.remove();
    element.replaceChildren(template.content);
  }
  function renderWalkthrough(reset=false) {
    if(!planned)return;
    if(reset) routePage=0;
    const query=routeQuery.value.trim().toLowerCase(), phase=phaseField.value;
    const words=query.split(/\s+/).filter(Boolean);
    const rows=planned.steps.filter(step=>{
      if(phase&&step.phase!==phase)return false;
      if(/^\d+$/.test(query.replaceAll('.','')))return step.number===Number(query.replaceAll('.',''));
      const label=[step.action,step.node?.name,step.target?.name,step.context?.quest.name].filter(Boolean).join(' ').toLowerCase();
      return words.every(word=>label.includes(word));
    });
    const limit=40, start=routePage*limit;
    put(routeTable,rows.length?formatV2OriginalTable(['Step','Phase','Action','Instructions','Est. time'],
      rows.slice(start,start+limit).map(step=>completionRouteStep(step,named))):'<p>No steps match.</p>');
    routeRange.textContent=rows.length?number(start+1)+'–'+number(Math.min(start+limit,rows.length))+' of '+number(rows.length)+' matching steps':'0 matching steps';
    routePrev.disabled=routePrevBottom.disabled=start===0;
    routeNext.disabled=routeNextBottom.disabled=start+limit>=rows.length;
  }
  const applyRoute=result=>{
    planned=result;
    const subtotals=new Map(), lanes=new Map();
    for(const step of planned.steps){
      const guild=step.phase==='Mastery Guild', label=guild?'Mastery Guild':'Main walkthrough';
      if(!subtotals.has(label))subtotals.set(label,{active:0,benchmark:0,missing:0});
      const subtotal=subtotals.get(label);
      if(step.seconds==null){subtotal.missing++;continue;}
      const passive=['FarmingRecipe','RanchingAnimal'].includes(step.node?.type)&&
        /^(Obtain|Repeat until obtained|Complete objective|Train )/.test(step.action);
      if(/^Normal-attack benchmark|^Wave-by-wave benchmark/.test(step.note))subtotal.benchmark+=step.seconds;
      else if(passive){
        const key=[label,step.node.type,step.node.data.Category||step.node.id].join('/');
        lanes.set(key,(lanes.get(key)||0)+step.seconds);
      }else subtotal.active+=step.seconds;
    }
    put(routeSummary,'<p>'+number(planned.steps.length)+' steps</p>'+
      formatV2OriginalTable(['Scope','Est. active time','Combat benchmarks','Longest passive queue','Rates unavailable'],
        [...subtotals].map(([label,timing])=>[label,completionTime(timing.active),completionTime(timing.benchmark),
          completionTime(Math.max(0,...[...lanes].filter(([key])=>key.startsWith(label+'/')).map(([,seconds])=>seconds))),
          number(timing.missing)]))+
      '<p>Passive queues run alongside active work when their unlocks and supplies are ready. Combat benchmarks are listed separately because effects, supplies and deaths can change their real duration. These totals are workload estimates.</p>');
    phaseField.innerHTML=combatOption('','All phases')+
      [...new Set(planned.steps.map(step=>step.phase))].map(phase=>combatOption(phase,phase)).join('');
    phaseField.disabled=routeQuery.disabled=false;
    renderWalkthrough(true);
  };
  async function buildWalkthrough() {
    if(planned){renderWalkthrough();return;}
    const token=++routeToken;
    const active=()=>routeSummary.isConnected&&token===routeToken;
    if(!save&&typeof completionPreparedRoute==='function'){
      try {
        const compiled=await completionPreparedRoute();
        if(active())applyRoute(compiled);
        return;
      }catch { if(!active())return; }
    }
    routeSummary.textContent='Planning quest dependencies, level unlocks and supply chains…';
    phaseField.disabled=routeQuery.disabled=routePrev.disabled=routeNext.disabled=routePrevBottom.disabled=routeNextBottom.disabled=true;
    routeTable.replaceChildren();
    const yieldBrowser=()=>new Promise(resolve=>setTimeout(resolve,0));
    await yieldBrowser();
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
      const overlap=await plan('balanced','Testing level 65 before the guild');
      if(!active())return;
      applyRoute([early,overlap].sort((a,b)=>a.unknown-b.unknown||a.measured-b.measured||a.steps.length-b.steps.length)[0]);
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
  const turn=change=>{ routePage+=change; renderWalkthrough(); routeRange.scrollIntoView({block:'nearest'}); };
  for(const control of [routePrev,routePrevBottom])control.addEventListener('click',()=>turn(-1));
  for(const control of [routeNext,routeNextBottom])control.addEventListener('click',()=>turn(1));

  function update(saveFile) {
    ++routeToken;
    planned=null;
    routePage=0;
    routeQuery.value='';
    save=saveFile;
    profile=save?wikiSaveProfile(save):null;
    if (save) profile.mining=wikiSaveMining(save,profile);
    fresh.hidden=!save;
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
    guide.querySelector('#completion-catalog').hidden=!save;
    if(save){
      const counted=groups.filter(g=>['skills','quests','items','monsters','pets','guild'].includes(g.id));
      const categories=counted.map(g=>{
        const points=row=>g.id==='guild'?(publicNode('MasteryGuildCategory',row.node.data.Category)?.data.BasePoints||0):g.id==='skills'?99:1;
        const total=g.rows.reduce((sum,row)=>sum+points(row),0);
        const done=g.rows.reduce((sum,row)=>sum+(g.id==='skills'?Math.max(1,profile.levelFor(row.node.id)):progressOf(g.id,row).done?points(row):0),0);
        return {label:g.id==='guild'?'Mastery Guild points':g.id==='skills'?'Skill levels':g.label,total,done,percent:total?100*done/total:0};
      });
      const total=categories.reduce((sum,row)=>sum+row.percent,0)/categories.length;
      log.innerHTML='<p><strong>Overall completion '+number(total)+'%</strong></p>'+
        table(['Category','Completed','Progress'],categories.map(row=>
          [escape(row.label),number(row.done)+' / '+number(row.total),numericCell(row.percent,'%',1)]),true);
    }else log.replaceChildren();
    if(!walkthrough.hidden)buildWalkthrough();
  }
  async function fromFile(selected,token) {
    if (!selected) { status.textContent='No recent save in this browser.'; return; }
    if (selected.size<16||selected.size>8*1024*1024) { status.textContent='Choose a Melvor Idle 2 .sav or .bak file under 8 MB.'; return; }
    status.textContent='Reading save locally…';
    try {
      const read=wikiSaveParse(await wikiSaveInflate(selected));
      if (!root.isConnected||token!==request) return;
      if (location.protocol!=='file:' && !iconLoad) {
        iconLoad=Promise.all([import('./combat-icons.js'),import('./guide-icons.js')]).then(modules=>{
          kit=Object.assign({},...modules.map(module=>module.default));
        }).catch(()=>{});
      }
      await iconLoad;
      if (!root.isConnected||token!==request) return;
      update(read);
      status.textContent='Checklist updated from your local save.';
    } catch {
      if (root.isConnected&&token===request) status.textContent='Could not read this Melvor Idle 2 save.';
    }
  }
  file.addEventListener('change',()=>{if (file.files[0]) fromFile(file.files[0],++request);});
  recent.addEventListener('click',async()=>{
    const token=++request;
    try {
      const saved=await wikiSaveCache('read');
      if (token===request&&root.isConnected) await fromFile(saved,token);
    } catch { if (token===request) status.textContent='Recent save unavailable in this browser.'; }
  });
  fresh.addEventListener('click',()=>{
    ++request;
    file.value='';
    status.textContent='';
    update(null);
  });
  update(null);
  if(params.get('mode')==='full')showMode(true);
  if (params.get('save')==='1') queueMicrotask(()=>{if(recent.isConnected)recent.click();});
}
