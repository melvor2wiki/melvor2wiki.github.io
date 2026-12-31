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
    if(step.action==='Find item'&&completionInactiveItem(step.node))continue;
    if(step.action==='Obtain'&&completionInactiveItem(step.target))continue;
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

// The inactive leaf still appears as a bare item in build 27079290.
// Keep quest areas such as QuestBoarishBonfire: they contain active enemies.
function completionInactiveItem(node) {
  if(node?.type!=='Item')return false;
  const build=String(payload.build);
  if((build==='27079290'||build==='27559172')&&node.id===namespaced('TaintedTreantLeaf'))return true;
  // Torag Trap is a raw legacy item/recipe, not the registered trap tiers.
  // Limit this exclusion to the two audited builds, and fail closed on missing registration data.
  if((build==='27079290'||build==='27559172')&&node.id===namespaced('ToragTrap')){
    const recipes=game.EntityConfig[namespaced('Crafting')]?.Recipes;
    return Array.isArray(recipes)&&!recipes.some(row=>{
      const id=typeof row==='string'?row:row?.Id;
      return typeof id==='string'&&namespaced(id)===node.id;
    });
  }
  return false;
}

// Only the quest IDs registered with the native Quests component can be
// started in this build. Raw Quest definitions also include future content.
function completionActiveQuest(node) {
  if(node?.type!=='Quest'||node.data.IgnoreCompletion)return false;
  const rows=game.EntityConfig[namespaced('Quests')]?.Quests;
  if(!Array.isArray(rows))return false;
  if(completionActiveQuest.rows!==rows){
    completionActiveQuest.rows=rows;
    completionActiveQuest.ids=new Set(rows.map(row=>typeof row==='string'?row:row?.Id)
      .filter(id=>typeof id==='string').map(id=>namespaced(id)));
  }
  return completionActiveQuest.ids.has(node.id);
}

function completionGuideCatalog() {
  if (completionGuideCatalog.cached) return completionGuideCatalog.cached;
  const config=game.EntityConfig, configured=(entity,field)=>config[namespaced(entity)]?.[field]||[];
  const registered=(type,ids)=>[...new Set(ids.map(row=>publicNode(type,typeof row==='string'?row:row.Id)).filter(Boolean))];
  const ordered=(type,ids)=>[...new Set([...registered(type,ids),...byType.get(type)||[]])]
    .filter(node=>!node.data.IgnoreCompletion&&!completionInactiveItem(node));
  const skills=byType.get('Skill')||[];
  const skillEntries=(type,field)=>skills.flatMap(skill=>registered(type,configured(bare(skill.id),field)).map(node=>({node,skill})));
  const entries=(nodes)=>nodes.map(node=>({node}));
  const groups=[
    {id:'skills',label:'Skills',rows:entries(skills)},
    {id:'quests',label:'Quests',rows:entries(registered('Quest',configured('Quests','Quests')).filter(completionActiveQuest))},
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

// These are workloads on game resources, not an elapsed completion schedule.
function completionPassiveBreakdown(route,timing){
  const scope=step=>step.phase==='Mastery Guild'?'Mastery Guild':'Main walkthrough';
  const lanes=new Map([...timing.groups].map(([label,row])=>[label,new Map(
    [...row.lanes].filter(([k])=>!k.startsWith('RanchingAnimal/')).map(([k,seconds])=>{
      const [type,id]=k.split('/');
      return [k,{name:type==='GrainMillRecipe'?'Grain Mill':human(id),seconds,kind:type}];
    }))]));
  const yards=new Map(), herds=new Map(), certified=new Map();
  const valid=step=>Number.isFinite(step?.seconds)&&step.seconds>0;
  const posInt=n=>Number.isInteger(n)&&n>0;
  const costs=cost=>Boolean(cost&&Array.isArray(cost.Items)&&Array.isArray(cost.Currencies)&&
    [...cost.Items.map(r=>[r.Item,r.Quantity]),...cost.Currencies.map(r=>[r.Currency,r.Quantity])].every(([id,q])=>
      typeof id==='string'&&posInt(q)));
  let window=[], pending=null;
  const flush=()=>{
    if(window.length>1){
      const label=window[0].scope, row=certified.get(label)||{windows:0,saved:0};
      const saved=window.reduce((n,x)=>n+x.seconds,0)-Math.max(...window.map(x=>x.seconds));
      if(saved>0){row.windows++;row.saved+=saved;certified.set(label,row);}
    }
    window=[];pending=null;
  };
  for(const step of route.steps){
    const label=scope(step),n=step.node,t=step.target,e=step.extra||{};
    const ranch=n?.type==='RanchingAnimal', id=n?.id, pick=ranch&&lanes.get(label);
    const passive=ranch&&valid(step)&&/^(Obtain|Repeat until obtained|Complete objective|Train |Raise animals)/.test(step.action);
    if(passive&&pick){
      const k='RanchingAnimal/'+id, old=pick.get(k);
      pick.set(k,{name:n.name||human(id),seconds:(old?.seconds||0)+step.seconds,kind:n.type});
    }
    if(window.length&&window[0].scope!==label)flush();
    if(step.action==='Fund ranch production'&&ranch&&valid(step)&&t?.type==='RanchingEnclosure'&&
       costs(e.cost)&&e.cost.Items.length&&e.cost.Currencies.length&&posInt(e.cohortCount)&&posInt(e.repairs)&&
       posInt(e.replacements)&&Array.isArray(n.data?.Eats)&&!n.data.Eats.length&&n.data.Products?.length&&pending===null){
      const pens=[...yards.entries()].filter(([,y])=>y.owner===id&&y.pen===t.id&&!y.invalid);
      if(pens.length===1&&herds.get(id)?.pen===t.id&&herds.get(id).count>=e.cohortCount&&
         t.data.AnimalLimit>=e.cohortCount){
        // Both reserves are already in the route. Don't borrow another batch's planned outputs.
        const inputs=new Set(e.cost.Items.map(r=>r.Item));
        const plot=pens[0][0], outputs=new Set((n.data.Products||[]).map(r=>r.Item));
        if(window.some(w=>w.plot===plot||w.id===id||[...w.outputs].some(k=>inputs.has(k))||
           [...outputs].some(k=>w.inputs.has(k))))flush();
        pending={scope:label,id,plot,pen:t.id,count:e.cohortCount,inputs,outputs};
        continue;
      }
    }
    if(passive&&pending&&pending.scope===label&&pending.id===id&&e.ranchProduction?.pen?.id===pending.pen&&
       e.ranchProduction.count===pending.count&&e.ranchProduction.hours*3600===step.seconds){
      window.push({...pending,seconds:step.seconds});pending=null;continue;
    }
    // Any other row can be a dependency, a wait, or a new budget. Never move a batch across it.
    flush();
    if(step.action==='Buy ranching land'&&n?.type==='RanchingLand'&&valid(step)&&costs(e.cost)&&
       e.cost.Currencies.length&&e.forAnimal?.type==='RanchingAnimal'){
      yards.set(n.id,{owner:e.forAnimal.id,pen:null,invalid:yards.has(n.id)});
    }
    if(['Prepare enclosure','Upgrade enclosure'].includes(step.action)&&n?.type==='RanchingEnclosure'&&t?.type==='RanchingLand'){
      const y=yards.get(t.id);
      if(y){
        const legal=valid(step)&&costs(e.cost)&&e.cost.Items.length&&y.owner===e.forAnimal?.id&&n.data?.Animals?.includes(y.owner)&&
          (step.action==='Prepare enclosure'?!y.pen:y.upgradeTo===n.id);
        if(legal&&!y.invalid){y.pen=n.id;y.upgradeTo=n.data.UpgradesTo;}else y.invalid=true;
      }
    }
    if(step.action==='Buy animals'&&ranch&&t?.type==='RanchingEnclosure'&&valid(step)&&posInt(step.amount)){
      const previous=herds.get(id);
      herds.set(id,{pen:t.id,count:(previous?.pen===t.id?previous.count:0)+step.amount});
    }
  }
  flush();
  return new Map([...lanes].map(([label,work])=>[label,{
    workloads:[...work.values()].filter(x=>x.seconds>0).sort((a,b)=>b.seconds-a.seconds||a.name.localeCompare(b.name)),
    overlap:certified.get(label)||{windows:0,saved:0}
  }]));
}
function completionPassiveDetails(passive){
  const tables=[...passive.entries()].map(([label,m])=>{
    if(!m.workloads.length)return '';
    return '<p><strong>'+escape(label)+'</strong></p>'+
      formatV2OriginalTable(['Activity','Estimated work'],
        m.workloads.map(row=>[escape(row.name),completionTime(row.seconds)]))+
      (m.overlap.saved>0?'<p>Verified overlap within '+number(m.overlap.windows)+
        ' funded batch group(s): '+completionTime(m.overlap.saved)+
        ' less than running those batches one after another. Other overlap is not counted.</p>':'');
  }).filter(Boolean).join('');
  return tables?'<details class="completion-passive-details"><summary>Passive work by activity</summary>'+tables+'</details>':'';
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

function completionSchedule(container) {
  const panel=document.createElement('details');
  panel.id='completion-calendar';
  panel.innerHTML='<summary>Level 99 and Guild rank 5 · 268 stages · 1,092.28 days</summary>'+
    '<p>Fresh character training estimate · P127. Reach level 99 and reward rank 5 in all 25 skills. Use the six-category checklist below to finish remaining tasks, quests, items, monsters and pets. Their cleanup is outside this estimate. The two tables describe overlapping work. Do not add their times.</p>'+
    '<div class="combat-fields"><label>Find a stage<input type="search" placeholder="Skill, supply or stage number"></label>'+
    '<label>Order<select><option value="route">Training order</option><option value="cost">Longest first</option></select></label></div>'+
    '<div role="status"></div><div class="completion-calendar-rows"></div>';
  container.append(panel);
  const input=panel.querySelector('input'),sort=panel.querySelector('select');
  const status=panel.querySelector('[role=status]'),tableHost=panel.lastElementChild;
  const showDays=days=>days===0?'Included':days<1/24?completionTime(days*86400):number(days)+' d';
  const supplies=items=>items.map(([name,count])=>escape(name)+' × '+number(count)).join(' · ');
  function display(calendar){
    const stages=calendar.stages.map((row,i)=>({...row,index:i+1}));
    const matches=()=>{
      const query=input.value.toLowerCase().trim();
      const selected=stages.filter(row=>/^\d+$/.test(query)?row.index===Number(query):
        [row.label,...row.goals,...row.cost.map(x=>x[0]),...row.hold.map(x=>x[0])].join(' ').toLowerCase().includes(query));
      if(sort.value==='cost')selected.sort((a,b)=>b.days-a.days||a.index-b.index);
      status.textContent=number(selected.length)+' of '+number(stages.length)+' stages · Build '+calendar.build+
        '. Follow stage numbers for prerequisites. Included means earlier work or parallel activity covers the time.';
      const values=selected.map(row=>{
        const notes=[row.goals.map(escape).join(' · ')];
        if(row.cost.length)notes.push('<strong>Use</strong> '+supplies(row.cost));
        if(row.hold.length)notes.push('<strong>Keep in reserve</strong> '+supplies(row.hold));
        if(row.lane)notes.push('Passive workload: '+showDays(row.passive)+'. Run Farming and Ranching together once both have supplies. Count the longer lane once.');
        if(row.label.includes(' · ')&&row.goals[0]?.includes('assigned kills'))notes.push('Only matching assignments count. Check food and active stance before each batch.');
        return [number(row.index),'<strong>'+escape(row.label)+'</strong><br>'+notes.filter(Boolean).join('<br>'),showDays(row.days),showDays(row.total)];
      });
      tableHost.innerHTML=values.length?formatV2OriginalTable(['Stage','Milestone and supplies','Added time','Elapsed'],values):'<p>No stages match.</p>';
    };
    input.addEventListener('input',matches);
    sort.addEventListener('change',matches);
    matches();
  }
  async function load(){
    if(!panel.open)return;
    panel.removeEventListener('toggle',load);
    status.textContent='Loading training calendar…';
    try{
      const data=await completionCalendarData();
      if(panel.isConnected)display(data);
    }catch{
      status.textContent='Calendar unavailable. Close and reopen to retry.';
      panel.addEventListener('toggle',load);
    }
  }
  panel.addEventListener('toggle',load);
}

function completionGuidePage(params) {
  const {groups}=completionGuideCatalog();
  const guide=main;
  guide.innerHTML='<h1>100% Completion Guide</h1><p class="muted">The current guide uses 0.11.9-alpha data and remains work in progress. <a href="/history/build-27079290/">Open the preserved 0.11.8-alpha walkthrough</a> (historical estimates, not for current saves).</p><div class="completion-wip-callout" role="note" title="Raw goal-order permutations: 2063! (2013 obtainable goals plus 50 level and mastery blocks). Not all permutations are legal or distinct routes. The atom count is an approximate estimate for the observable universe."><strong class="completion-wip-heading">WORK IN PROGRESS</strong><div>There are more than <strong>10<sup>5943</sup></strong> possible combinations to elaborate here.</div><div class="completion-wip-context">(There are 10<sup>80</sup> atoms in the universe)</div></div>'+
    '<p>Choose Quick Walkthrough for progression or Full Walkthrough for the ordered steps. Import a save to skip completed goals.</p>'+
    '<p>Route estimates use game data build '+escape(String(payload.build))+(String(payload.build)==='27079290'?'; the newer native build 27559172 has not yet been validated as one complete chronological route':'')+'. Estimates are provisional, not a certified total elapsed time.</p>'+
    '<p>Dungeon clears, shop purchases and Astrology nodes appear when needed for progression. Only quests registered in this build count toward completion. Inactive Firemaking bonfires and Tainted Treant Leaf are also excluded.</p>'+
    wikiSaveControls() + '<button type="button" id="completion-fresh" hidden>Preview fresh character</button>'+
    '<div class="combat-fields"><button type="button" id="completion-quick-mode" aria-controls="completion-simple" aria-pressed="false">Quick Walkthrough</button>'+
    '<button type="button" id="completion-full-mode" aria-controls="completion-walkthrough" aria-pressed="false">Full Walkthrough</button></div>'+
    '<section id="completion-simple" class="wiki-section" hidden><h2>Quick Walkthrough</h2><div></div></section>'+
    '<section id="completion-walkthrough" class="wiki-section" hidden><h2>Full Walkthrough</h2>'+
    '<div id="completion-sources-check"></div>'+
    '<div id="completion-route-summary" role="status"></div><div class="combat-fields">'+
    '<label>Phase<select id="completion-phase"></select></label>'+
    '<label>Find a step<input type="search" id="completion-step-query" placeholder="Quest, item, monster or step number"></label>'+
    '<label><input id="completion-untimed" type="checkbox"> Only steps without a time estimate</label>'+
    '<button type="button" id="completion-route-prev">Previous steps</button><button type="button" id="completion-route-next">Next steps</button>'+
    '</div><p id="completion-route-range" role="status"></p><div id="completion-route-table"></div>'+
    '<div class="combat-fields"><button type="button" id="completion-route-prev-bottom">Previous steps</button>'+
    '<button type="button" id="completion-route-next-bottom">Next steps</button></div>'+
    '</section>'+
    '<section id="completion-review" class="wiki-section" hidden inert aria-hidden="true"><h2>Completion Checklist</h2>'+
    '<p id="completion-review-note"></p><div class="combat-fields">'+
    '<label>Category<select id="completion-review-category"></select></label>'+
    '<label>Find a goal<input type="search" id="completion-review-search" placeholder="Name, skill or task ID"></label>'+
    '<label><input id="completion-review-unlinked" type="checkbox"> Only goals without a direct step</label></div>'+
    '<div id="completion-review-results"></div></section>'+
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
  const untimed=guide.querySelector('#completion-untimed');
  let planned=null, routePage=0, routeToken=0, buildingToken=null, quickReady=false;

  const named=(node,withArt=true)=>{
    if (!node) return '—';
    if (!withArt) return link(node);
    const src=privateWikiIcon(node,kit);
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
    const exactStep=wikiParseWholeNumber(query);
    const rows=planned.steps.filter(step=>{
      if(untimed.checked&&step.seconds!=null)return false;
      if(phase&&step.phase!==phase)return false;
      if(Number.isFinite(exactStep))return step.number===exactStep;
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
  // Link a fixed dungeon wave only when the guide actually asks for a clear.
  // Random waves and extra drops remain checks against the player's log.
  const waveMonsters=new Map();
  for(const dungeon of byType.get('Dungeon')||[]){
    const fixed=new Set();
    for(const wave of dungeon.data.Enemies||[]){
      const choices=wave.Enemies.filter(entry=>entry.Weight>0);
      if(choices.length===1&&wave.Count>0)fixed.add(choices[0].Enemy);
    }
    waveMonsters.set(dungeon.key,fixed);
  }

  function potionBatches(steps){
    const batches=new Map();
    for(const step of steps){
      if(step.action!=='Find item'||step.node?.type!=='Item'||step.amount!==1)continue;
      const recipe=step.target;
      const gate=completionBrewGate(recipe);
      if(!gate)continue;
      if(!recipe.data.Products?.some(p=>p.Item===step.node.id&&p.Quantity>=1&&p.Chance===1))continue;
      const key=gate.Data.Item;
      if(!batches.has(key))batches.set(key,{threshold:0,steps:[],items:new Map()});
      const batch=batches.get(key);
      batch.threshold=Math.max(batch.threshold,gate.Data.Value);
      batch.steps.push(step);
      for(const row of recipe.data.Ingredients?.Items||[])batch.items.set(row.Item,(batch.items.get(row.Item)||0)+row.Quantity);
    }
    const rows=[];
    for(const [id,batch] of batches){
      const already=statistic('HerbloreItemGained','Item',id);
      rows.push([named(publicNode('Item',id),false),number(batch.threshold),
        number(Math.max(0,batch.threshold-already)),
        [...batch.items].map(([key,count])=>named(publicNode('Item',key),false)+' × '+number(count)).join(' · '),
        batch.steps.map(step=>jumpToStep(step.number)+' '+named(step.node,false)).join('<br>')]);
    }
    if(!rows.length)return '';
    return '<details id="completion-potion-batches"><summary>Group potion unlocks by shared counter ('+number(rows.length)+')</summary>'+
      '<p>Check the Herblore items gained statistic before brewing. Reach each threshold once, then make one batch of each missing variant when unlocked. The gap uses your starting log. Subtract progress made along the route. Materials cover the variants only.</p>'+
      formatV2OriginalTable(['Base potion','Total needed','Gap at start','Materials for variants','Brew at these steps'],rows)+'</details>';
  }

  // Group only identical event predicates. The counter can reset between tiers,
  // so keep the original steps and never deduct time for a hypothetical overlap.
  function trainingRuns(steps){
    const runs=new Map();
    for(const step of steps){
      if(step.action!=='Complete objective'||step.seconds!=null||!step.guildTask)continue;
      const goal=step.extra?.goal;
      if(!goal?.Data||JSON.stringify(step.guildTask.data.Goal)!==JSON.stringify(goal)||!Number.isFinite(step.extra.count))continue;
      const requirements={...goal.Data};
      delete requirements.MaxProgress;
      delete requirements.Id;
      const key=JSON.stringify([goal.Type,requirements]);
      if(!runs.has(key))runs.set(key,[]);
      runs.get(key).push(step);
    }
    const rows=[];
    for(const run of runs.values()){
      if(run.length<2)continue;
      const first=run[0];
      const skill=first.guildTask.data.Goal.Data.Component?.Entity;
      rows.push([skill?named(publicNode('Skill',skill),false):named(first.guildTask,false),wikiTaskObjective(first.guildTask),
        run.map(step=>jumpToStep(step.number)+' × '+number(step.extra.count)).join(' · ')]);
    }
    if(!rows.length)return '<p>No matching tasks remain.</p>';
    return '<p>'+number(rows.length)+' matching groups</p>'+
      '<p>Keep the same setup for matching objectives when possible. Before moving to the next task, claim progress and check its requirements. Each count belongs to its own step. Stop if the next task is locked or its counter is not advancing.</p>'+
      formatV2OriginalTable(['Skill','First objective','Steps and counts'],rows);
  }

  function jumpToStep(step){
    return '<button type="button" data-route-step="'+step+'">Step '+number(step)+'</button>';
  }
  const sourceChecks=guide.querySelector('#completion-sources-check');
  const review=guide.querySelector('#completion-review');
  const category=review.querySelector('select');
  const search=review.querySelector('input[type=search]');
  const unlinked=review.querySelector('input[type=checkbox]');
  const results=review.querySelector('#completion-review-results');
  const logGroups=groups.filter(group=>['skills','quests','items','monsters','pets','guild'].includes(group.id));
  let goals=[], reviewLimit=40;

  function indexGoals(rawSteps){
    // Verification-only rows have no visible step number. Preserve their objectives
    // for the final log review without turning them into extra paid actions.
    const checks=new Set();
    for(const step of rawSteps){
      if(step.action==='Verify guild progress'||step.action==='Verify guild task'){
        const task=step.target?.type==='MasteryGuildTask'?step.target:step.guildTask;
        if(task)checks.add(task.key);
      }
    }
    const firstStep=new Map();
    const dungeonSteps=new Map();
    for(const step of planned.steps){
      if(step.node?.type==='Dungeon'&&step.action==='Clear dungeon'){
        for(const enemy of waveMonsters.get(step.node.key)||[]){
          if(!dungeonSteps.has(enemy))dungeonSteps.set(enemy,step.number);
        }
      }
      for(const node of [step.node,step.target,step.guildTask,step.context?.quest,...(step.extra?.anvilBatch?.collectibles||[])]){
        if(node?.key&&!firstStep.has(node.key))firstStep.set(node.key,step.number);
      }
    }
    goals=[];
    category.innerHTML=combatOption('','All categories');
    for(const group of logGroups){
      const remaining=save?group.rows.filter(row=>!progressOf(group.id,row).done):group.rows;
      category.insertAdjacentHTML('beforeend',combatOption(group.id,group.label+' ('+number(remaining.length)+')'));
      for(const row of remaining){
        const {node,skill}=row;
        const dungeonStep=group.id==='monsters'?dungeonSteps.get(node.id):undefined;
        const step=firstStep.get(node.key)||dungeonStep;
        const verify=group.id==='guild'&&checks.has(node.key)&&!step;
        goals.push({group:group.id,label:group.label,node,skill,dungeonStep,step,verify,
          query:[node.name,bare(node.id),skill?.name].join(' ').toLowerCase()});
      }
    }
    review.querySelector('p').textContent='Step links show the first visible reference. Check incidental drops and dungeon kills in your log before repeating them. Use the filter for goals without a direct step to finish your collection.';
    review.querySelector('h2').textContent=save?
      (goals.length?'Check '+number(goals.length)+' remaining goals in this save':'All six categories complete in this save'):
      'Check all six categories · '+number(goals.length)+' goals';
    if(!review.hidden)renderGoals();
  }

  function renderGoals(){
    const term=search.value.trim().toLowerCase();
    const matches=goals.filter(goal=>(!category.value||goal.group===category.value)&&
      (!unlinked.checked||!goal.step)&&goal.query.includes(term));
    const actions={
      items:'Check Item Sources and collect the item if missing.',
      monsters:'Defeat once. Check the monster page for its location.',
      pets:'Repeat the listed unlock activity until the pet appears.',
      quests:'Complete the quest and claim the reward.',
      skills:'Train to level 99.',
      guild:'Check the task requirements in the Mastery Guild.'
    };
    const rows=matches.slice(0,reviewLimit).map(({node,skill,step,group,label,dungeonStep,verify})=>{
      const goal=group==='guild'?named(skill,false)+' · '+named(node,false)+'<br>'+wikiTaskObjective(node):named(node,false);
      let jump=step?jumpToStep(step):actions[group];
      if(verify)jump='Check the task counter before repeating work. Claim it if ready.';
      if(dungeonStep===step&&step)jump+=' · Dungeon wave';
      if(group==='items'&&(!step||planned.steps[step-1]?.action==='Find item'))jump+='<br>'+completionCollectionAdvice(node,n=>named(n,false));
      if(group==='monsters'&&!step)jump+='<br>'+(completionGuideCatalog().places.get(node.id)||[]).map(n=>named(n,false)).join(' · ');
      return [escape(label),goal,jump];
    });
    put(results,'<p role="status">'+number(rows.length)+' of '+number(matches.length)+' goals</p>'+
      (rows.length?formatV2OriginalTable(['Category','Goal','First reference or next action'],rows):'')+
      (matches.length>reviewLimit?'<button type="button" data-more-goals>Show 40 more</button>':''));
  }
  review.addEventListener('input',()=>{reviewLimit=40;renderGoals();});
  function jumpOrMore(event){
    if(event.target.closest('[data-more-goals]')){
      reviewLimit+=40;
      renderGoals();
      return;
    }
    const button=event.target.closest('[data-route-step]');
    if(!button)return;
    if(!review.hidden)showMode('full');
    phaseField.value='';
    untimed.checked=false;
    routeQuery.value=button.dataset.routeStep;
    renderWalkthrough(true);
    routeTable.scrollIntoView({block:'start'});
  }
  walkthrough.addEventListener('click',jumpOrMore);
  review.addEventListener('click',jumpOrMore);
  const applyRoute=result=>{
    const steps=completionWalkthroughSteps(result);
    planned={...result,steps};
    indexGoals(result.steps);

    routeTable.removeAttribute('aria-busy');
    const timing=completionRouteTiming(planned), {groups:subtotals}=timing;
    const passive=completionPassiveBreakdown(planned,timing);
    const missingByScope=Map.groupBy(steps.filter(step=>step.seconds==null),step=>
      step.phase==='Mastery Guild'?'Mastery Guild':'Main walkthrough');
    put(routeSummary,'<p>'+number(planned.steps.length)+' steps · '+number(planned.steps.filter(step=>step.seconds==null).length)+' not yet estimated</p>'+
      '<p><strong>Full log walkthrough</strong> · '+completionTime(timing.active)+' of estimated active work across both phases. Combat, passive activities and untimed steps are separate.</p>'+
      '<div class="completion-timing-totals">'+formatV2OriginalTable(['Scope','Est. active time','Combat benchmarks','Largest passive workload','Not yet estimated'],
        [...subtotals].map(([label,timing])=>[label,completionTime(timing.active),completionTime(timing.benchmark),
          passive.get(label)?.workloads[0]?completionTime(passive.get(label).workloads[0].seconds)+' · '+escape(passive.get(label).workloads[0].name):'—',
          number(missingByScope.get(label)?.length||0)]))+'</div>'+
      '<p>Passive work is shown per activity, not as a countdown. Different animals can run together once suitable pens and supplies are ready. Unverified overlap is not used to estimate elapsed time. Combat benchmarks and unestimated steps are separate.</p>'+(save&&!save.demo?'<p>Quests needed for a specific unlock can appear with that step. Remaining quests come later so you can reuse progress and materials. An unestimated step is not free.</p>':''));
    const checks=steps.filter(step=>step.action==='Find item'&&step.node?.type==='Item'&&
      !completionRouteData().sources.get(step.node.id)?.rolls.length);
    if(checks.length){
      put(sourceChecks,'<strong>Unconfirmed item sources</strong><p>'+
        checks.map(step=>jumpToStep(step.number)+' '+named(step.node,false)).join(' · ')+
        '</p><p>Confirm these entries in the game log. The estimate excludes them.</p>');
    }else sourceChecks.replaceChildren();
    phaseField.innerHTML=combatOption('','All phases')+
      [...new Set(planned.steps.map(step=>step.phase))].map(phase=>combatOption(phase,phase)).join('');
    untimed.disabled=phaseField.disabled=routeQuery.disabled=false;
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
    untimed.disabled=phaseField.disabled=routeQuery.disabled=routePrev.disabled=routeNext.disabled=routePrevBottom.disabled=routeNextBottom.disabled=true;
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
      if(!review.hidden)review.querySelector('p').textContent=routeSummary.textContent;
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
  function showMode(mode) {
    const full=mode==='full'||mode==='checklist';
    root.hidden=full;
    walkthrough.hidden=!full;
    review.hidden=true;
    quickMode.setAttribute('aria-pressed',String(!full));
    fullMode.setAttribute('aria-pressed',String(full));
    if(full)buildWalkthrough();
    else buildQuick();
  }
  quickMode.addEventListener('click',()=>showMode('quick'));
  fullMode.addEventListener('click',()=>showMode('full'));
  for(const field of [phaseField,routeQuery,untimed])field.addEventListener('input',()=>renderWalkthrough(true));
  const turn=change=>{ routePage+=change; renderWalkthrough(); routeRange.scrollIntoView({block:'nearest'}); };
  for(const control of [routePrev,routePrevBottom])control.addEventListener('click',()=>turn(-1));
  for(const control of [routeNext,routeNextBottom])control.addEventListener('click',()=>turn(1));

  function update(saveFile,key=null) {
    ++routeToken;
    untimed.checked=false;
    planned=null;
    sourceChecks.replaceChildren();
    if(!review.hidden)review.querySelector('p').textContent='Building completion checklist...';
    goals=[];
    results.replaceChildren();
    search.value='';
    unlinked.checked=false;
    reviewLimit=40;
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
      const categories=logGroups.map(g=>{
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
    if(!walkthrough.hidden||!review.hidden)buildWalkthrough();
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
  if(['full','checklist'].includes(params.get('mode')))showMode('full');
}
