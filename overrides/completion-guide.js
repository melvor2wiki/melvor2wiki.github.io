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
    ['Start Astrology early',ref('Skill','Astrology'),
      ref('AstrologyConstellation','Iridan')+' / '+ref('AstrologyConstellation','Syllia'),
      'After the starter quests, study constellations that speed up the skills you’ll train next. Take useful bonuses as they open. Save the Syllia choices for Act 2 and unlock the Iridan smithing node before the scale hunt.'],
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
    ['Dracolith scale hunt',all('Skill',['Astrology','Smithing','Attack','Strength']),
      ref('AstrologyNode','IridanMajor2')+' / '+ref('Item','DragonruneGreatsword'),
      'Unlock the bar recipe and forge the greatsword before chasing scales. Use Slash to break through armour in the modeled setup. Keep the common ore, bars and gems from the hunt for later tasks. Check incoming damage and food before idling.'],
    ['Finish the log',all('Skill',['Ranching','Hunting','Agility','Thieving']),
      '<a href="#/pets">Pets</a> / <a href="#/money">Money Making Guide</a>',
      'Collect missing recipes, dungeon loot and guild tasks. Leave standalone pet grinds for last so every earlier XP gain gets a chance first.']
  ];
  return table(['When','Prioritize','Keep or unlock','What to do'],blocks);
}

function completionTime(seconds) {
  return Number.isFinite(seconds) ? dropEstimateTime(seconds) : '—';
}

let completionRecentPlan=null;

function completionGuidePage(params) {
  const {groups}=completionGuideCatalog();
  const guide=main;
  guide.innerHTML='<h1>100% Training Guide</h1>'+
    '<p>Plan the six categories in the in-game Completion Log. Dungeon clears, shop purchases and Astrology nodes enter the route when they unlock or speed up a completion goal.</p>'+
    '<div class="combat-fields"><label for="completion-file">Use your save</label>'+
    '<input id="completion-file" type="file" accept=".sav,.bak,application/octet-stream">'+
    '<button type="button" id="completion-recent">Use last import</button>'+
    '<button type="button" id="completion-fresh" hidden>Fresh character</button></div><p id="completion-status" role="status"></p>'+
    '<div class="combat-fields"><button type="button" id="completion-quick-mode" aria-pressed="true">Completion Guide</button>'+
    '<button type="button" id="completion-full-mode" aria-pressed="false">Full walkthrough</button></div>'+
    '<section id="completion-simple" class="wiki-section"><h2>Completion Guide</h2><div></div></section>'+
    '<section id="completion-walkthrough" class="wiki-section" hidden><h2>Full walkthrough</h2>'+
    '<div id="completion-route-summary" role="status"></div><div class="combat-fields">'+
    '<label>Phase<select id="completion-phase"></select></label>'+
    '<label>Find a step<input type="search" id="completion-step-query" placeholder="Quest, item, monster or step number"></label>'+
    '<button type="button" id="completion-route-prev">Previous steps</button><button type="button" id="completion-route-next">Next steps</button>'+
    '</div><p id="completion-route-range" role="status"></p><div id="completion-route-table"></div>'+
    '<div class="combat-fields"><button type="button" id="completion-route-prev-bottom">Previous steps</button>'+
    '<button type="button" id="completion-route-next-bottom">Next steps</button></div>'+
    '<details><summary>How the route is calculated</summary><p>A fresh run uses the route selected before publication. With a save, the planner follows that strategy and recalculates the remaining work for your levels, bank and unlocks. Supported fights use 64 seeded trials. Random drops use expected attempts. Active work, combat benchmarks and passive queues are shown separately. Steps with unknown rates are listed without an estimate.</p></details></section>'+
    '<section id="completion-next" class="wiki-section" hidden><h2>Next steps from your save</h2><div></div></section>'+
    '<section id="completion-catalog" class="wiki-section" hidden><h2>Completion Progress</h2>'+
    '<div id="completion-progress"></div></section>';
  const root=guide.querySelector('#completion-simple'), outline=guide.querySelector('#completion-next');
  const status=guide.querySelector('#completion-status'), file=guide.querySelector('#completion-file');
  const recent=guide.querySelector('#completion-recent'), fresh=guide.querySelector('#completion-fresh');
  let save=null, profile=null, saveKey=null, request=0, kit={}, iconLoad;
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
    routeTable.removeAttribute('aria-busy');
    const {groups:subtotals}=completionRouteTiming(planned);
    put(routeSummary,'<p>'+number(planned.steps.length)+' steps</p>'+
      formatV2OriginalTable(['Scope','Est. active time','Combat benchmarks','Longest passive queue','Rates unavailable'],
        [...subtotals].map(([label,timing])=>[label,completionTime(timing.active),completionTime(timing.benchmark),
          completionTime(Math.max(0,...timing.lanes.values())),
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
    if(saveKey&&completionRecentPlan?.key===saveKey){
      applyRoute(completionRecentPlan.route);
      return;
    }
    const attack=publicNode('Skill','Attack');
    const sword=save&&privateWikiIcon(attack,kit);
    routeSummary.innerHTML='<p class="completion-route-loading"><span class="completion-route-spinner" aria-hidden="true">'+
      (sword?'<img class="icon" alt="" src="'+escape(sword)+'">':icon(attack)||'⚔')+
      '</span><span><strong>Building your walkthrough</strong><br><span class="completion-route-stage">Checking your progress…</span></span></p>';
    const stage=routeSummary.querySelector('.completion-route-stage');
    routeTable.setAttribute('aria-busy','true');
    phaseField.disabled=routeQuery.disabled=routePrev.disabled=routeNext.disabled=routePrevBottom.disabled=routeNextBottom.disabled=true;
    routeTable.replaceChildren();
    const yieldBrowser=()=>new Promise(resolve=>setTimeout(resolve,0));
    await yieldBrowser();
    if(!active())return;
    const completed=new Map();
    const isDone=(group,row)=>{
      const key=group+'/'+row.node.key;
      if(!completed.has(key))completed.set(key,progressOf(group,row).done);
      return completed.get(key);
    };
    try {
      if(!save&&typeof completionPreparedRoute==='function'){
        const compiled=await completionPreparedRoute().catch(()=>null);
        if(!active())return;
        if(compiled){applyRoute(compiled);return;}
      }
      const priority=typeof completionPublishedPriority==='string'?completionPublishedPriority:'source-aware';
      const run=completionRoutePlan(save,profile,isDone,priority);
      let checkpoint=performance.now();
      while(active()) {
        const next=run.next();
        if(next.done){
          if(saveKey)completionRecentPlan={key:saveKey,route:next.value};
          applyRoute(next.value);
          return;
        }
        if(stage.textContent!==next.value+'…')stage.textContent=next.value+'…';
        if(performance.now()-checkpoint>=8){
          await yieldBrowser();
          checkpoint=performance.now();
        }
      }
    } catch(error) {
      if(!active())return;
      routeTable.removeAttribute('aria-busy');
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

  function update(saveFile,key=null) {
    ++routeToken;
    planned=null;
    routePage=0;
    routeQuery.value='';
    save=saveFile;
    saveKey=key;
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
  async function fromFile(selected,token,remember=false) {
    if (!selected) { status.textContent='No recent save in this browser.'; return; }
    if (selected.size<16||selected.size>8*1024*1024) { status.textContent='Choose a Melvor Idle 2 .sav or .bak file under 8 MB.'; return; }
    status.textContent='Reading save locally…';
    try {
      const bytes=await wikiSaveInflate(selected);
      const read=wikiSaveParse(bytes);
      const digest=await globalThis.crypto?.subtle?.digest('SHA-256',bytes).catch(()=>null);
      const key=digest?Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join(''):null;
      if (!root.isConnected||token!==request) return;
      if (location.protocol!=='file:' && !iconLoad) {
        iconLoad=Promise.all([import('./combat-icons.js'),import('./guide-icons.js')]).then(modules=>{
          kit=Object.assign({},...modules.map(module=>module.default));
        }).catch(()=>{});
      }
      await iconLoad;
      if (!root.isConnected||token!==request) return;
      update(read,key);
      status.textContent='Checklist updated from your local save.';
      if(remember){
        wikiLocalSaveAccept(selected,read);
        wikiSaveCache('write',selected.slice()).catch(()=>{});
      }
    } catch {
      if (root.isConnected&&token===request) status.textContent='Could not read this Melvor Idle 2 save.';
    }
  }
  file.addEventListener('change',()=>{if (file.files[0]) fromFile(file.files[0],++request,true);});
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
