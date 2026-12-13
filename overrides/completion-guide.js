function completionGuideIcon() {
  const src=imageSource('res://Assets/Icons/CompletionLog.png');
  return src?'<img class="icon" alt="" src="'+escape(src)+'">':'';
}

function completionGuideHref() {
  return '<a class="row-link" href="#/completion">'+completionGuideIcon()+'100% Completion Guide</a>';
}

// Keep progression accounting intact. The walkthrough is an action list, not a Guild audit.
function completionWalkthroughSteps(route) {
  const steps=[], displayedConditions=new Map();
  for(const step of route.steps){
    if(step.action==='Verify guild progress'&&step.seconds===0)continue;
    const task=step.guildTask, data=task?.data, trigger=data?.TriggerGoal;
    const condition=step.extra?.condition;
    const key=task?.id&&trigger&&JSON.stringify(trigger);
    if(key&&(step.action==='Meet requirement'||step.action==='Activate guild task')&&
       condition&&JSON.stringify(condition)===key)displayedConditions.set(task.id,key);
    if(key&&step.target?.id===task.id&&step.action==='Verify guild task'&&!data.Goal&&!data.ConditionGoal){
      const d=trigger.Data||{};
      // These trigger-only tasks auto-complete when their modeled condition is met.
      // Keep every unproven trigger unless its exact action is already on the list.
      const automatic=['EquipmentItemEquipped','ToolbeltItemEquipped','RanchingSameAnimalCount'].includes(bare(trigger.Type))&&
        (d.Chance==null||d.Chance===1)&&!d.Conditions?.length;
      if(step.seconds===1&&automatic||displayedConditions.get(task.id)===key)continue;
    }
    const number=steps.length+1;
    steps.push(step.number===number?step:{...step,number});
  }
  return steps;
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
    {id:'upgrades',label:'Permanent shop unlocks',rows:entries(activeShopPurchases().filter(node=>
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
    ['Prepare before the next bottleneck',all('Skill',['Mining','Smithing','Agility','Hunting']),
      all('ShopPurchase',['CopperPickaxeHead','CopperAxeHead'])+' / '+ref('Item','HobforgeGloves'),
      'Before a long gather or fight, compare doing it now with getting a useful tool, bonus or safer setup first. Use banked items for hand-ins; only gather the shortfall. A goal that says to gain an item while active still needs a new drop.'],
    ['Act 1: take the unlock you need',all('Quest',['MQ3','MQ4','MQ5','MQ6','MQ7','MQ8']),
      all('Item',['ClimbingHook','SulfurProtectionGloves','VolatileFireRune','SilverBar']),
      'Make the climbing kit for Misty Reconnaissance, then solve Rocky Rumble and Dungeon Breakout. Finish the braziers and defeat the Ringleader before moving to the desert.'],
    ['Act 2: open the next useful area',all('Quest',['MQ9','MQ10','MQ11','MQ12']),
      all('Item',['CactiFilter','FilteredVial','GasMask','ConfiscatedVisitorPass']),
      'Gather scarab fibre and webbing during The Path to Melvor. Prepare the water filter and Gas Mask before the cave, then pickpocket the visitor passes.'],
    ['Return for the late story unlocks',all('Quest',['MQ13','MQ14','MQ15','MQ16','MQ17']),
      ref('AstrologyConstellation','Syllia')+' / '+ref('Item','PotionOfRebirth'),
      'These quests are still required for 100%, not an instruction to rush all of them. Work on prerequisites and worthwhile upgrades first when a quest grind is slow. For The Sunken Tower, unlock two major Syllia nodes, bring its potion and finish both Agility courses before Talm.'],
    ['Build for long fights',all('Skill',['Hitpoints','Defence','Slayer','Prayer']),
      all('ShopPurchase',['AutoEat2','AutoEat3']),
      'Reach the Hitpoints requirements and clear Venom Pit and Blackstone Gauntlet the required number of times. Use Combat Planner to find a setup for each harder dungeon.'],
    ['Level without wasting supplies',all('Skill',['Mining','Smithing','Runecrafting','Herblore','Beastcrafting']),
      all('ShopPurchase',['CopperPickaxeHead','CopperAxeHead']),
      'Get faster tools before a long grind if they repay their cost. Train on actions that make something the next skill actually consumes. Finish quests and guild tasks while the same actions still award useful XP. '+
      (save?'Use priority catch when your Fishing rank allows it.':'Reach Skilled Angler before the long fishing batches so you can set a priority catch.')],
    ['Dracolith scale hunt',all('Skill',['Astrology','Smithing','Attack','Strength']),
      ref('AstrologyNode','IridanMajor2')+' / '+ref('Item','DragonruneGreatsword'),
      'Unlock the bar recipe and forge the greatsword before chasing scales. Use Slash to break through armour in the modeled setup. Keep the common ore, bars and gems from the hunt for later tasks. Check incoming damage and food before idling.'],
    ['Finish the log',all('Skill',['Ranching','Hunting','Agility','Thieving']),
      '<a href="#/pets">Pets</a> / <a href="#/money">Money Making Guide</a>',
      'Collect missing recipes, dungeon loot and guild tasks. Leave standalone pet grinds for last so every earlier XP gain gets a chance first.']
  ];
  return '<p>Use this as a list of checkpoints, not a quest-first priority list. Start a quest early if it unlocks something you need for the next stretch. Otherwise, train with useful rewards or gather shared supplies first. Return to complete all remaining quests for 100%.</p>'+
    table(['Checkpoint','Work on','Keep or unlock','What to do'],blocks);
}

function completionTime(seconds) {
  return Number.isFinite(seconds) ? dropEstimateTime(seconds) : '—';
}

function completionGuideRoutePriority(published,hasSave,save=null) {
  if(String(payload.build)==='27079290'){
    const from='guild-prefix=Farming:'+(hasSave?31:41)+'+';
    const to='guild-prefix=Farming:'+(hasSave?41:31)+'+';
    published=published.replace(from,to);
  }
  if(!hasSave)return published;
  if(published.startsWith('guild-overlap'))return 'armour-focus';
  if(!published.split('+').includes('griffin-batch-quote'))return published;
  // Deferring Beastcrafting also changes other skill inventories. The tested
  // fresh order has full coverage; keep the conservative order for saves.
  const deferHerblore=published.split('+').includes('beast-matched-quotes');
  return published.split('+').flatMap(flag=>{
    if(flag==='griffin-batch-quote'||flag==='beast-matched-quotes')return [];
    if(!flag.startsWith('defer-extra='))return [flag];
    // Leave the last Runecrafting levels to useful rune production and guild tasks.
    const remaining=flag.slice(12).split(',').filter(rule=>!rule.startsWith('Beastcrafting:')&&!(deferHerblore&&rule.startsWith('Herblore:')))
      .map(rule=>rule==='Runecrafting:87'?'Runecrafting:84':rule);
    if(!remaining.some(rule=>rule.startsWith('Smithing:')))remaining.push('Smithing:91');
    // On the matched data and standard v33 saves, defer the last mining and rune levels
    // so required Guild work can award the XP while producing needed ore and runes.
    if(String(payload.build)==='27079290'&&save?.version===33&&save.demo===false&&
      save.mode==='MelvorBase:Standard'&&remaining.join(',')==='Thieving:30,Runecrafting:84,Smithing:91'){
      remaining[1]='Runecrafting:80';
      remaining.push('Mining:97','Herblore:87');
    }
    return remaining.length?['defer-extra='+remaining.join(',')]:[];
  }).join('+');
}

let completionRecentPlan=null, completionFreshPlan=null;

function completionGuidePage(params) {
  const {groups}=completionGuideCatalog();
  const guide=main;
  guide.innerHTML='<h1>100% Completion Guide <span class="completion-wip">(Work in progress)</span></h1>'+
    '<p>Plan the six categories in the in-game Completion Log. Dungeon clears, shop purchases and Astrology nodes enter the route when they unlock or speed up a completion goal.</p>'+
    wikiSaveControls() + '<button type="button" id="completion-fresh" hidden>Preview fresh character</button>'+
    '<div class="combat-fields"><button type="button" id="completion-quick-mode" aria-controls="completion-simple" aria-pressed="false">Quick Walkthrough</button>'+
    '<button type="button" id="completion-full-mode" aria-controls="completion-walkthrough" aria-pressed="false">Full Walkthrough</button></div>'+
    '<section id="completion-simple" class="wiki-section" hidden><h2>Quick Walkthrough</h2><div></div></section>'+
    '<section id="completion-walkthrough" class="wiki-section" hidden><h2>Full Walkthrough</h2>'+
    '<div id="completion-route-summary" role="status"></div><div class="combat-fields">'+
    '<label>Phase<select id="completion-phase"></select></label>'+
    '<label>Find a step<input type="search" id="completion-step-query" placeholder="Quest, item, monster or step number"></label>'+
    '<button type="button" id="completion-route-prev">Previous steps</button><button type="button" id="completion-route-next">Next steps</button>'+
    '</div><p id="completion-route-range" role="status"></p><div id="completion-route-table"></div>'+
    '<div class="combat-fields"><button type="button" id="completion-route-prev-bottom">Previous steps</button>'+
    '<button type="button" id="completion-route-next-bottom">Next steps</button></div>'+
    '<details><summary>How the route is calculated</summary><p>A fresh run uses the published route strategy. When the data changes, the walkthrough recalculates its steps rather than using an outdated compiled route. With a save, the planner recalculates the remaining work from your levels, bank and unlocks. Supported fights use 64 seeded trials. Random drops use expected attempts. Active work, combat benchmarks and passive queues are shown separately. Steps with unknown rates are listed without an estimate.</p></details></section>'+
    '<section id="completion-next" class="wiki-section" hidden><h2>Next steps from your save</h2><div></div></section>'+
    '<section id="completion-catalog" class="wiki-section" hidden><h2>Completion Progress</h2>'+
    '<div id="completion-progress"></div></section>';
  const root=guide.querySelector('#completion-simple'), outline=guide.querySelector('#completion-next');
  const fresh=guide.querySelector('#completion-fresh');
  let save=null, profile=null, saveKey=null, request=0, kit={}, iconLoad, previewFresh=false;
  const quickMode=guide.querySelector('#completion-quick-mode'), fullMode=guide.querySelector('#completion-full-mode');
  const walkthrough=guide.querySelector('#completion-walkthrough'), phaseField=guide.querySelector('#completion-phase');
  const routeQuery=guide.querySelector('#completion-step-query'), routeSummary=guide.querySelector('#completion-route-summary');
  const routeTable=guide.querySelector('#completion-route-table'), routeRange=guide.querySelector('#completion-route-range');
  const routePrev=guide.querySelector('#completion-route-prev'), routeNext=guide.querySelector('#completion-route-next');
  const routePrevBottom=guide.querySelector('#completion-route-prev-bottom'), routeNextBottom=guide.querySelector('#completion-route-next-bottom');
  let planned=null, routePage=0, routeToken=0, buildingToken=null, quickReady=false;

  const named=(node,withArt=true)=>{
    if (!node) return '—';
    const src=privateWikiIcon(node,kit);
    if (!withArt) return link(node);
    if (!save) return link(node,true);
    if (!src) return link(node);
    return '<span class="wiki-inline-entity"><img class="icon" alt="" src="'+escape(src)+'">'+link(node)+'</span>';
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
      if(Number.isFinite(wikiParseWholeNumber(query)))return step.number===wikiParseWholeNumber(query);
      const label=[step.action,step.node?.name,step.target?.name,step.context?.quest.name,step.guildTask?.name,
        ...(step.extra?.anvilBatch?.collectibles||[]).map(node=>node.name)].filter(Boolean).join(' ').toLowerCase();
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
    const steps=completionWalkthroughSteps(result);
    planned={...result,steps};
    routeTable.removeAttribute('aria-busy');
    const {groups:subtotals}=completionRouteTiming(result);
    const missingByScope=Map.groupBy(steps.filter(step=>step.seconds==null),step=>
      step.phase==='Mastery Guild'?'Mastery Guild':'Main walkthrough');
    put(routeSummary,'<p>'+number(planned.steps.length)+' steps · '+number(planned.steps.filter(step=>step.seconds==null).length)+' not yet estimated</p>'+
      formatV2OriginalTable(['Scope','Est. active time','Combat benchmarks','Longest passive queue','Not yet estimated'],
        [...subtotals].map(([label,timing])=>[label,completionTime(timing.active),completionTime(timing.benchmark),
          completionTime(Math.max(0,...timing.lanes.values())),
          number(missingByScope.get(label)?.length||0)]))+
      '<p>Passive queues run alongside active work when their unlocks and supplies are ready. Combat benchmarks are listed separately because effects, supplies and deaths can change their real duration. The totals cover estimated steps only and are not a full completion ETA. Rows marked Rate unavailable are not counted as zero and still need to be done.</p>'+(save&&!save.demo?'<p>Quests needed for a specific unlock can appear with that step. Remaining quests come later so you can reuse progress and materials. An unestimated step is not free.</p>':''));
    phaseField.innerHTML=combatOption('','All phases')+
      [...new Set(planned.steps.map(step=>step.phase))].map(phase=>combatOption(phase,phase)).join('');
    phaseField.disabled=routeQuery.disabled=false;
    renderWalkthrough(true);
  };
  async function buildWalkthrough() {
    if(planned)return;
    if(buildingToken===routeToken)return;
    const token=++routeToken;
    const active=()=>routeSummary.isConnected&&token===routeToken;
    if(!save&&completionFreshPlan){applyRoute(completionFreshPlan);return;}
    if(saveKey&&completionRecentPlan?.key===saveKey){
      applyRoute(completionRecentPlan.route);
      return;
    }
    buildingToken=token;
    const attack=publicNode('Skill','Attack');
    const sword=save&&privateWikiIcon(attack,kit);
    routeSummary.innerHTML='<p class="completion-route-loading"><span class="completion-route-spinner" aria-hidden="true">'+
      (sword?'<img class="icon" alt="" src="'+escape(sword)+'">':icon(attack)||'⚔')+
      '</span><span><strong>Building your walkthrough</strong><br><span class="completion-route-stage">Checking your progress…'+
      (save?' (0% · ETA estimating…)':'')+'</span></span></p>';
    const stage=routeSummary.querySelector('.completion-route-stage');
    routeTable.setAttribute('aria-busy','true');
    phaseField.disabled=routeQuery.disabled=routePrev.disabled=routeNext.disabled=routePrevBottom.disabled=routeNextBottom.disabled=true;
    routeTable.replaceChildren();
    const yieldBrowser=()=>new Promise(resolve=>setTimeout(resolve,0));
    await yieldBrowser();
    if(!active()){
      if(buildingToken===token)buildingToken=null;
      return;
    }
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
        if(compiled){completionFreshPlan=compiled;applyRoute(compiled);return;}
      }
      // A late-game save benefits more from the battle benchmarks than from rebuilding the early Guild order.
      const published=typeof completionPublishedPriority==='string'?completionPublishedPriority:'source-aware';
      const basePriority=save&&typeof completionPublishedSavedBasePriority==='string'?completionPublishedSavedBasePriority:published;
      const priority=completionGuideRoutePriority(basePriority,Boolean(save),save)+(save&&!save.demo?'+quest-order=unlocks-first':'');
      const run=completionRoutePlan(save,profile,isDone,priority);
      const started=performance.now();
      let checkpoint=started, lastUpdate=0, lastPhase='';
      while(active()) {
        const next=run.next();
        if(next.done){
          if(saveKey)completionRecentPlan={key:saveKey,route:next.value};
          if(!save)completionFreshPlan=next.value;
          applyRoute(next.value);
          return;
        }
        const {phase,fraction}=next.value, now=performance.now();
        if(phase!==lastPhase||now-lastUpdate>=250){
          const elapsed=(now-started)/1000;
          const percentage=Math.min(99,Math.floor(100*fraction));
          const remaining=fraction>=.05&&elapsed>=1?completionTime(Math.max(1,Math.ceil(elapsed*(1-fraction)/fraction))):'estimating…';
          stage.textContent=phase+'…'+(save?' ('+percentage+'% · ETA '+remaining+')':'');
          lastPhase=phase;
          lastUpdate=now;
        }
        if(now-checkpoint>=8){
          await yieldBrowser();
          checkpoint=performance.now();
        }
      }
    } catch(error) {
      if(!active())return;
      routeTable.removeAttribute('aria-busy');
      routeSummary.textContent='Could not build the route for this save.';
      console.error('Completion route failed',error);
    } finally {
      if(buildingToken===token)buildingToken=null;
    }
  }
  function buildQuick() {
    if(quickReady)return;
    put(root.lastElementChild,completionGuideStory(save,named));
    quickReady=true;
  }
  function showMode(full) {
    root.hidden=full;
    walkthrough.hidden=!full;
    quickMode.setAttribute('aria-pressed',String(!full));
    fullMode.setAttribute('aria-pressed',String(full));
    if(full)buildWalkthrough();
    else buildQuick();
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
    quickReady=false;
    if(!root.hidden)buildQuick();
    else root.lastElementChild.replaceChildren();
    outline.hidden=!save;
    if (save) {
      const advice=wikiLocalSaveState().analysis ||= wikiSaveAdvice(save);
      const active=(byType.get('Quest')||[]).filter(node=>[1,2].includes(save.quests.get(node.id)?.status));
      const gold=advice.gold[0];
      put(outline.lastElementChild,(active.length?'<p class="completion-active-quests">Active quests: '+active.slice(0,8).map(node=>named(node)).join(' · ')+'</p>':'')+
        wikiSaveNextLevelTable(save,advice,named)+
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
  async function fromRecord(read,record){
    const token=++request;
    fresh.hidden=!read;
    fresh.textContent=previewFresh?'Resume with your save':'Preview fresh character';
    if(!read||previewFresh){update(null);fresh.hidden=!read;return;}
    const bytes=await record.file.arrayBuffer().catch(()=>null);
    const digest=bytes?await globalThis.crypto?.subtle?.digest('SHA-256',bytes).catch(()=>null):null;
    const key=digest?Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join(''):null;
    if(location.protocol!=='file:'&&!iconLoad){
      iconLoad=Promise.all([import('./combat-icons.js'),import('./guide-icons.js')]).then(modules=>{
        kit=Object.assign({},...modules.map(module=>module.default));
      }).catch(()=>{});
    }
    await iconLoad;
    if(root.isConnected&&token===request)update(read,key);
  }
  fresh.addEventListener('click',()=>{
    previewFresh=!previewFresh;
    const record=wikiLocalSaveState().record;
    if(record)fromRecord(record.save,record);
  });
  wikiBindSaveControls(guide,fromRecord);
  if(params.get('mode')==='full')showMode(true);
}
