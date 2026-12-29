function catalogItemSkills(node,role){
  const cache=catalogItemSkills.cache ||= new WeakMap();
  if(!cache.has(node)){
    const skills={source:new Set(publicOwner(node)),use:new Set()};
    for(const ref of incoming.get(node.key)||[]){
      const bucket=skills[ref.role];
      if(bucket)for(const skill of publicOwner(ref.from))bucket.add(skill);
    }
    for(const requirement of guideV2ReqList(node)){
      if(bare(requirement.Type)!=='Level')continue;
      const skill=publicNode('Skill',requirement.Data?.Component?.Entity);
      if(skill)skills.use.add(skill);
    }
    cache.set(node,Object.fromEntries(Object.entries(skills).map(([key,value])=>
      [key,[...value].sort((a,b)=>collator.compare(a.name,b.name))])));
  }
  return cache.get(node)[role];
}

function catalogItemSkillRows(records){
  return records.map(node=>[
    sortValue(link(node,true),node.name),
    ...['source','use'].map(role=>{
      const skills=catalogItemSkills(node,role);
      return sortValue(skills.map(skill=>link(skill,true)).join('<br>')||'—',skills.map(skill=>skill.name).join(' · '));
    }),
    sortValue(escape(value(node)||'—'),node.data.SellsFor?.Quantity,true)
  ]);
}

function catalogSkillsPage(){
  const groups=[
    ['Combat',combatSkills],
    ['Passive',['Farming','Ranching']],
    ['Non-Combat',['Woodcutting','Firemaking','Fishing','Cooking','Mining','Smithing','Fletching','Crafting','Runecrafting','Hunting','Beastcrafting','Astrology','Herblore','Thieving','Agility']]
  ];
  main.innerHTML='<h1>Skills</h1>'+groups.map(([title,ids])=>
    wikiSection('skills-'+title.toLowerCase(),title,table(['Skill'],ids.map(id=>[navSkill(id)])))).join('');
}

function catalogQuestCompletionLevels(quest){
  const levelLine = condition => {
    const data=condition?.Data||{}, kind=bare(condition?.Type||'');
    if (!Number.isInteger(data.Level)||data.Level<1) return '';
    if (kind==='Level') {
      if (!publicNode('Skill',data.Component?.Entity)) return '';
      return wikiTaskCondition(condition,quest);
    }
    if (kind!=='AgilityTechniqueLevel') return '';
    const technique=publicNode('AgilityTechnique',data.Technique);
    return technique?'<span class="wiki-level-requirement">'+link(technique,true)+
      ' <span class="wiki-level-value">Level '+number(data.Level)+'</span></span>':'';
  };
  const labels=[['Required',quest.data.VisualOnlyRequiredRequirements],['Recommended',quest.data.VisualOnlyRecommendedRequirements]];
  const groups=labels.map(([label,group])=>{
    const rows=(group?.Conditions||[]).flatMap(condition=>{
      const line=levelLine(condition);
      return line?['<div class="requirement">'+
        (condition.Data?.IsOr?'<span class="requirement-or">or</span>':'')+line+'</div>']:[];
    });
    return rows.length?'<div class="quest-level-group"><strong>'+label+'</strong>'+rows.join('')+'</div>':'';
  });
  return groups.join('')||'Not listed';
}

function catalogQuestPage(){
  const quests=(byType.get('Quest')||[]).filter(node=>!node.data.IgnoreCompletion);
  const groups=Map.groupBy(quests,node=>bare(node.data.Category||'SideQuests'));
  const actions=node=>(node.data.Steps||[]).flatMap(step=>step.TasksInOrder||[]);
  const entries=[...groups].sort(([a],[b])=>(/^Act/.test(a)?0:1)-(/^Act/.test(b)?0:1)||collator.compare(a,b));
  main.innerHTML='<h1>Quests</h1><p>Completion levels are the skill and technique levels listed by the game. They are separate from the requirements to start a quest. “Not listed” does not mean the objectives have no level gates. Quests marked NOT IN GAME YET are reference data only and cannot currently be started.</p>'+entries.map(([id,rows])=>{
    const act=/^Act(\d+)$/.exec(id);
    const title=act?'Act '+act[1]:human(id);
    const quests=act?rows.slice().sort((a,b)=>(Number(bare(a.id).match(/\d+/)?.[0])||0)-(Number(bare(b.id).match(/\d+/)?.[0])||0)):
      rows.slice().sort((a,b)=>collator.compare(a.name,b.name));
    return wikiSection('quests-'+id.toLowerCase(),title,table(['Quest','Requirements','Completion levels','Objectives','Rewards'],quests.map(node=>{
      const tasks=actions(node);
      const objectives=tasks.flatMap(task=>[
        ...(task.ConditionGoals||[]).map(goal=>wikiTaskCondition(goal,node)),
        ...(task.Goals||[]).map(goal=>wikiTaskObjective({...node,data:{Goal:goal}})),
        ...(task.Costs?.Items?.length||task.Costs?.Currencies?.length?['Hand in '+wikiCosts(task.Costs,node)]:[])
      ]);
      const reward=node.data.Rewards;
      return [link(node,true),requirements(node),catalogQuestCompletionLevels(node),objectives.length?wikiSaveDetails('View objectives',objectives.join('<br>')):'—',
        reward?wikiCosts({Items:reward.Items,Currencies:reward.Currency||reward.Currencies},node):'—'];
    })));
  }).join('');
}

function catalogSystems(node) {
  const cache=catalogSystems.cache ||= new WeakMap();
  const cached=cache.get(node);
  if(cached)return cached;
  const systems=new Set(owners.get(node.key)||[]);
  if(node.type==='Item'&&![...systems].some(owner=>owner.type==='Skill')){
    for(const ref of incoming.get(node.key)||[]){
      if(ref.role!=='source')continue;
      for(const owner of publicOwner(ref.from))systems.add(owner);
    }
    if(![...systems].some(owner=>owner.type==='Skill')){
      for(const requirement of guideV2ReqList(node)){
        if(bare(requirement.Type)!=='Level')continue;
        const skill=publicNode('Skill',requirement.Data?.Component?.Entity);
        if(skill)systems.add(skill);
      }
    }
  }
  const result=[...systems].sort((a,b)=>collator.compare(a.name,b.name));
  cache.set(node,result);
  return result;
}

function catalogSkillTypes() {
  return catalogSkillTypes.cached ??= {
    Magic:['MagicSpell','Imbuement','SpellBook','Element','ElementalBonus'],
    Prayer:['PrayerSlot','PrayerSlotType'],
    Farming:['FarmingPlot','GrainMill','FarmingMillCategory','GrainMillRecipe'],
    Ranching:['RanchingLand','RanchingEnclosure','RanchingEnclosureUpgrade'],
    Hunting:['HuntingTool','HuntingTrapType','HuntingJournalBonus','HuntingAnimalSpecies'],
    Agility:['AgilityCoursePath'],
    Thieving:['ThievingHeistBonus','ThievingRecipeType'],
    Firemaking:['FiremakingEvent'],
    Smithing:['SacrificialAnvilRewardMode'],
    Astrology:['AstrologyItemEvent','AstrologyObservationEvent','AstrologyTableEvent','AstrologyEventType']
  };
}

function wikiCombatDirectory() {
  const list = links => '<ul>' + links.map(item => '<li>' + item + '</li>').join('') + '</ul>';
  const categories = [
    ['combat-skills','Combat Skills',combatSkills.map(navSkill)],
    ['combat-reference','Combat Reference',[combatStatsEffectsLink(), navGroup('equipment'),
      '<a href="#/famiglia?id=AttackStance">Attack Stances</a>',
      '<a href="#/famiglia?id=MagicSpell">Spells</a>', '<a href="#/famiglia?id=Imbuement">Magic Imbuements</a>',
      '<a href="#/famiglia?id=Prayer">Prayers</a>', '<a href="#/famiglia?id=CombatTriangleBonus">Combat Triangle</a>']],
    ['combat-encounters','Encounters',[navGroup('areas'), navGroup('enemies'),
      '<a href="#/famiglia?id=SlayerMaster">Slayer Masters</a>']],
    ['combat-tools','Tools',['<a href="#/idle">Can I Idle?</a>', '<a href="#/save?view=combat">Combat Planner</a>']],
  ];
  main.innerHTML = '<h1>Combat</h1>' + wikiContents(categories) +
    categories.map(([id, heading, links]) => wikiSection(id, heading, list(links))).join('');
}

function catalogCombatType(type) {
  return /^(?:MagicSpell|Imbuement|SpellBook|Prayer(?:Slot(?:Type)?)?|Combat(?:Style|Level|Stat(?:Category)?|Passive|TriangleBonus|AreaCategory|AreaDifficulty)|Attack(?:Stance)?|DamageType|WeaponType|AmmoType|EquipmentSlot|LoadoutSlot|Element(?:alBonus)?)$/.test(type) ||
    /Effect$/.test(type);
}

function catalogFeatured(type) {
  return catalogCombatType(type) || /^(?:NPC|EquipmentType|ToolbeltSlot|RareBonusesEvent)$/.test(type) ||
    Object.values(catalogSkillTypes()).some(types=>types.includes(type));
}

function catalogDirectoryLink(node) {
  const screen = publicLinkable(node) && publicCanonical(node) === node ? 'scheda' : 'record';
  return '<a class="row-link" href="' + escape(route(screen,{id:node.key})) + '">' + icon(node) + escape(node.name) + '</a>';
}

function catalogIndex() {
  const types = [...new Set([...Object.keys(game.Objects), ...byType.keys()])].sort((a,b)=>collator.compare(typeName(a),typeName(b)));
  const groups = new Map([
    ['combat-data','Combat and Magic'], ['skill-data','Skills and Crafting'],
    ['world-data','Items and the World'], ['reference-data','System Data']
  ]);
  const rows = new Map([...groups.keys()].map(id=>[id,[]]));
  for (const type of types) {
    const group = catalogCombatType(type) || /^(CombatArea|Dungeon|Enemy|Slayer)/.test(type) ? 'combat-data' :
      /^(Recipe|Skill$|Farming|Firemaking|Thieving|Agility|Astrology|Fishing|Woodcutting|Mining|Herblore|GrainMill|Hunting|Ranching|Cooking|Artisan|MasteryGuild)/.test(type) ? 'skill-data' :
      /^(Item|Shop|Pet|Currency|BankTag|Quest|NPC|Equipment|Weather|DaySegment)/.test(type) ? 'world-data' : 'reference-data';
    rows.get(group).push([
      '<a href="'+escape(route('famiglia',{id:type}))+'">'+escape(typeName(type))+'</a>', numericCell(byType.get(type)?.length || 0)
    ]);
  }
  const sections = [...groups].map(([id,name])=>[id,name,table(['Category','Entries'],rows.get(id),true)]);
  main.innerHTML = '<h1>Game Data Index</h1><p>Browse the records included in this build. A count of zero marks a category with no records.</p>' +
    wikiContents(sections) + sections.map(([id,name,body])=>wikiSection(id,name,body)).join('');
}

function catalogSkillReference(skill) {
  const types = (catalogSkillTypes()[skill] || []).filter(type=>type !== 'MagicSpell' && byType.get(type)?.length);
  if (!types.length) return '';
  return table(['Category','Entries'],types.map(type=>[
    '<a href="' + escape(route('famiglia',{id:type})) + '">' + escape(typeName(type)) + '</a>',
    numericCell(byType.get(type).length)
  ]),true);
}

function catalogImbuementNodes(available) {
  const configured = new Set((game.EntityConfig[namespaced('Combat')]?.Imbuements || []).map(row=>row.Id ?? row));
  return (byType.get('Imbuement') || []).filter(node=>configured.has(node.id)===available).sort(wikiByLevel);
}

function catalogImbuements(full) {
  const configured = catalogImbuementNodes(true), unlisted = catalogImbuementNodes(false);
  const list = nodes => table(['Imbuement','Magic Level','Element','Runes per Attack Turn','Effect'],nodes.map(node=>[
    link(node,true),numericCell(wikiLevel(node)),entityV2Named('Element',node.data.Element),
    wikiCountedItems(node.data.RuneCosts,node),catalogEffects(node)
  ]),true);
  return '<p>Equip an imbuement whose element is available to your character. Rune costs are checked at the start of an attack turn. The listed effect rolls on the first successful hit of that attack.</p>' +
    list(configured) + (full ?
      (unlisted.length ? wikiSection('unlisted-imbuements','Data-only Imbuements',
        '<p>These entries are present in the game data but are absent from the combat configuration for this build.</p>'+list(unlisted)) : '') :
      '<p><a href="' + escape(route('famiglia',{id:'Imbuement'})) + '">View all ' + (configured.length+unlisted.length) + ' imbuement records</a></p>');
}

function catalogEffects(node) {
  const b = node.data.Bonuses || node.data.Modifiers;
  if (!b) return '—';
  const numeric = wikiAllBonusText(b,node);
  const rows = (b.CombatEffect || []).map(({Modifier:m,Chance}) => {
    const timing = m?.Trigger?.Data?.Type === 'OnFirstHit' ? 'On the first successful hit' : entityV2Trigger(m?.Trigger);
    return escape(timing) + ' · ' + publicChanceDisplay(Chance ?? 1) + ' · ' + entityV2Effect(m?.Effect) +
      (m?.AppliesTo === 'Self' ? ' (self)' : m?.AppliesTo === 'Target' ? ' (target)' : '');
  });
  return [...(numeric === '—' ? [] : [numeric]),...rows].join('<br>') || '—';
}

function catalogMagicPage(node) {
  const {data:d} = node;
  const imbuement = node.type === 'Imbuement';
  const facts = [['Type',escape(typeName(node.type))],['Element',entityV2Named('Element',d.Element)]];
  if (entityV2HasRequirements(node)) facts.push(['Requirements',entityV2Requirements(node)]);
  if (imbuement) facts.push(['Availability',catalogImbuementNodes(true).includes(node) ? 'Available in this build' : 'Data only']);
  else if (d.Book) facts.push(['Spellbook',entityV2Named('SpellBook',d.Book)]);
  const sections = [{id:'rune-cost',title:'Rune Costs',body:wikiCountedItems(d.RuneCosts,node) +
    '<p class="wiki-note">' + (imbuement ? 'Base cost per attack turn.' : 'Base cost per cast.') + '</p>'}];
  const stats = (d.Stats?.Stats || []).map(row=>[entityV2Named('CombatStat',row.Stat),numericCell(row.Value)]);
  if (stats.length) sections.push({id:'spell-stats',title:'Combat Stats',body:table(['Stat','Base Value'],stats,true)});
  if (d.AttackOverride) sections.push({id:'spell-attack',title:'Special Attack',body:'<p>'+entityV2Named('Attack',d.AttackOverride)+'</p>'});
  const effects = catalogEffects(node);
  if (effects !== '—') sections.push({id:'magic-effects',title:'Effects',body:'<p>'+effects+'</p>'});
  const book = publicNode('SpellBook',d.Book);
  const parent = imbuement ? route('famiglia',{id:'Imbuement'}) : detailUrl(book || publicNode('Skill','Magic'));
  entityV2Render(node,facts,sections,'<p><a href="'+escape(parent)+'">'+(imbuement ? 'Magic Imbuements' : 'Spell List')+'</a></p>');
}

function catalogRecord(node, full = false) {
  const facts = [['Type',escape(typeName(node.type))]];
  if (node.type === 'FarmingPlot') facts.push(['Plot type',escape(farmingPlotLabel(node))]);
  if (entityV2HasRequirements(node)) facts.push(['Requirements',entityV2Requirements(node)]);
  const sections = [];
  const sourceSection=combatStatsEffectSourceSection(node);
  if(sourceSection)sections.push(sourceSection);
  if (node.type === 'HuntingTrapType') sections.push({
    id:'hunting-traps',title:'Compatible Traps',body:huntingTrapTable(node.id)
  });
  if (node.type==='HuntingAnimalSpecies') sections.push(huntingSpeciesOverview(node));
  if (['HuntingTrapType','HuntingTool','HuntingAnimalSpecies'].includes(node.type)) {
    const related = huntingRelatedSection(node);
    if (related) sections.push(related);
  }
  const costs = node.data.Costs || node.data.EntryCost;
  if (costs?.Items?.length || costs?.Currencies?.length) sections.push({id:'reference-costs',title:'Costs',body:wikiCosts(costs,node)});
  const effects = catalogEffects(node);
  if (effects !== '—') sections.push({id:'reference-effects',title:'Effects',body:'<p>'+effects+'</p>'});
  const visible = Object.fromEntries(Object.entries(node.data).filter(([key,value])=>
    full || (value != null && (!Array.isArray(value) || value.length) &&
      !/^(Id|DisplayName|Name|Description|Icon|Media|Bonuses|Modifiers|Costs|EntryCost|.*Requirements)$/.test(key))
  ));
  if (Object.keys(visible).length) sections.push({id:'record-data',title:'Game Data',body:
    full ? '<details><summary>Show fields</summary><div id="record-fields"></div></details>' : fieldList(node,visible)});
  const familiesLink = '<a href="'+escape(route('famiglia',{id:node.type}))+'">'+escape(typeName(node.type))+' index</a>';
  const description = displayText(node.data.Description);
  entityV2Render(node,facts,sections,'<p>'+familiesLink+'</p>'+(description?'<p>'+escape(clean(description))+'</p>':''));
  const container = main.querySelector('#record-fields');
  if (container) container.parentElement.addEventListener('toggle',()=>{
    if (container.parentElement.open && !container.hasChildNodes()) container.innerHTML = fieldList(node,visible);
  });
}

function catalogSlayerMaster(node) {
  const d=node.data, pool=idleSlayerPools(idleData().areas).find(row=>row.node.id===node.id);
  const areas=(d.Areas||[]).map(id=>publicNode('CombatArea',id)).filter(Boolean);
  const facts=entityV2RecordFacts(node);
  const cost=value=>value?.Currency&&Number.isFinite(value.Quantity)?
    entityV2Named('Currency',value.Currency)+' ×'+number(value.Quantity):'—';
  if(Number.isFinite(d.BaseTaskLength))facts.push(['Base task length',number(d.BaseTaskLength)]);
  if(d.RerollCost)facts.push(['Reroll cost',cost(d.RerollCost)]);
  if(d.BlockCost)facts.push(['Block cost',cost(d.BlockCost)]);
  const rows=(pool?.targets||[]).map(({node:enemy,area,weight})=>{
    const enemyAreas=areas.filter(a=>a.data.Enemies?.includes(enemy.id));
    const level=payload.monsters?.enemies?.[bare(enemy.id)]?.combatLevel;
    return [link(enemy,true),numericCell(level),(enemyAreas.length?enemyAreas:[area]).map(a=>link(a,true)).join('<br>'),
      pool.missing? '—':lootChanceCell(weight/pool.rolls)];
  });
  const gates=areas.filter(entityV2HasRequirements);
  const sections=[{id:'assignment-pool',title:'Assignment Pool',body:
    (rows.length?'<p><strong>'+number(rows.length)+' possible enemies</strong> across '+areas.map(a=>link(a,true)).join(' and ')+'.</p>'+
      '<p class="wiki-note">Base odds assume no enemies are blocked. Enemies can be assigned before you unlock their area.</p>'+
      table(['Enemy','Combat level','Area','Base roll chance'],rows,true):'<p>No assignment targets are listed in the current game data.</p>')+
    (pool?.missing?'<p class="wiki-note">Some configured areas could not be matched to enemy data.</p>':'')}];
  if(gates.length)sections.push({id:'slayer-area-unlocks',title:'Area Unlocks',
    body:table(['Area','Requirements to enter'],gates.map(a=>[link(a,true),entityV2Requirements(a)]),true)});
  if(d.BlockSlots?.length)sections.push({id:'slayer-block-slots',title:'Block Slots',
    body:table(['Slot','Unlock requirements'],d.BlockSlots.map((slot,i)=>[
      numericCell(i+1),requirements({...node,data:{UnlockRequirements:slot.UnlockRequirements||[]}})
    ]),false)});
  entityV2Render(node,facts,sections);
}
function catalogNightSprints(node) {
  const courses=(byType.get('AgilityCourse')||[]).filter(course=>course.data.Location===node.id).sort(wikiByLevel);
  if(!courses.length)return false;
  const facts=entityV2RecordFacts(node);
  const gates=node.data.Requirements||[];
  const majorId=gates.length===1&&bare(gates[0].Type)==='AstrologyMajorNodeUnlocked'?gates[0].Data?.MajorNode:null;
  const major=majorId&&publicNode('AstrologyNode',majorId);
  const constellation=major&&(byType.get('AstrologyConstellation')||[]).find(c=>c.data.MajorNodes?.includes(major.id));
  const unlock=facts.find(row=>row[0]==='Requirements');
  if(unlock&&constellation)unlock[1]=link(constellation,true)+' (Astrology) · '+link(major);
  const rows=courses.map(course=>{
    const tiers=(course.data.TimedCompletionRewards||[]).filter(t=>t.TimeInMS>0&&Number.isFinite(t.Chance));
    const boxes=[...new Set(tiers.flatMap(t=>(t.Items||[]).map(row=>row.Item)))].map(id=>publicNode('Item',id)).filter(Boolean);
    const tickets=boxes.flatMap(box=>{
      const drops=box.data.Capabilities?.[namespaced('Openable')]?.DropTable||[];
      const total=drops.reduce((sum,row)=>sum+(row.Weight>0?row.Weight:0),0);
      return drops.filter(row=>row.Item===namespaced('ArenaEntryTicket')&&row.Weight>0).map(row=>{
        const qty=number(row.MinQuantity)+(row.MaxQuantity!==row.MinQuantity?'–'+number(row.MaxQuantity):'');
        return qty+' · '+publicChanceDisplay(row.Weight/total);
      });
    });
    const timer=tiers.slice().sort((a,b)=>a.TimeInMS-b.TimeInMS).map(t=>
      '<span class="number">'+number(t.TimeInMS/1000)+' s</span> · '+number(t.Chance*100)+'%').join('<br>');
    return [link(course),numericCell(wikiLevel(course)),timer||'—',boxes.map(box=>link(box,true)).join('<br>')||'—',tickets.join('<br>')||'—'];
  });
  const intro='<p>Complete these timed Agility courses to earn reward boxes. Select a box to see its complete drop table.</p>';
  const note='<p class="wiki-note">The finish-time thresholds show the chance of earning the box. Arena Entry Ticket odds are per box opened, not per sprint.</p>';
  entityV2Render(node,facts,[{id:'sprint-rewards',title:'Courses and Timed Rewards',
    body:table(['Course','Agility level','Time threshold · Box chance','Reward box','Arena Entry Tickets per box'],rows,false)+note}],intro);
  return true;
}
function catalogDetail(node) {
  if(node.type==='AgilityLocation'&&bare(node.id)==='NightSprints')return catalogNightSprints(node);
  if (node.type === 'SlayerMaster') {
    catalogSlayerMaster(node);
  } else if (node.type === 'Imbuement' || node.type === 'MagicSpell') {
    catalogMagicPage(node);
  } else if (node.type === 'SpellBook') {
    const spells = (byType.get('MagicSpell') || []).filter(spell=>spell.data.Book===node.id).sort(wikiByLevel);
    const facts = entityV2HasRequirements(node) ? [['Requirements',entityV2Requirements(node)]] : [];
    entityV2Render(node,facts,[{id:'book-spells',title:'Spells',
      body:table(['Spell','Magic Level','Element','Runes per Cast'],spells.map(spell=>[
        link(spell,true),numericCell(wikiLevel(spell)),entityV2Named('Element',spell.data.Element),wikiCountedItems(spell.data.RuneCosts,spell)
      ]),true)}]);
  } else if (catalogFeatured(node.type) &&
      !/^(?:Prayer|Attack|CombatPassive|OvergrowthEffect)$/.test(node.type)) {
    catalogRecord(node);
  } else return false;
  return true;
}
