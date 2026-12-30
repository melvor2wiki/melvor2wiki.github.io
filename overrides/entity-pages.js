/* Reader-facing entity pages. Function declarations intentionally allow pre-render concatenation. */
function entityV2Named(type, id, withIcon = true) {
  const n = publicNode(type, id);
  if (type === 'CombatStat' || n && /Effect$/.test(type)) return combatStatsTopicLink(id, n?.name);
  return n ? link(n, withIcon) : escape(human(id || type));
}
function entityV2ToolbeltSlot(id) {
  const fallback = () => entityV2Named('ToolbeltSlot', id);
  const slot = publicNode('ToolbeltSlot', id);
  const type = publicNode('ToolbeltSlotType', slot?.data.FitsType);
  if (!slot || bare(type?.data.Category || '') !== 'Gloves') return fallback();

  const owners = Object.entries(game.EntityConfig).filter(([, config]) =>
    config.ToolbeltSlots?.some(row => namespaced(row.Id) === slot.id));
  const skill = owners.length === 1 ? publicNode('Skill', owners[0][0]) : null;
  if (!skill || slot.name !== skill.name + ' Gloves' || !publicLinkable(skill)) return fallback();
  return link(skill, true) + ' Gloves';
}
function entityV2Requirements(n) {
  const r = requirements(n);
  return typeof r === 'object' ? r.html : r;
}
function entityV2HasRequirements(n) {
  return ['Requirements', 'UnlockRequirements', 'AccessRequirements', 'DisplayRequirements'].some(k => n.data[k]?.length) ||
    Object.values(n.data.Capabilities || {}).some(c => c.Requirements?.length);
}
function entityV2Money(q, id) {
  const currency = publicNode('Currency', id || 'MelvorBase:GoldPieces');
  return '<span class="entity-money">' + (currency ? icon(currency) : '') + number(q) + '</span>';
}
function shopPurchaseLocation(n) {
  const section = publicNode('ShopSubcategory', n.data.Subcategory);
  const category = publicNode('ShopCategory', section?.data.Category);
  if (!category) return '';
  const directory = route('categoria', {id:'shops'});
  const categoryUrl = route('categoria', {id:'shops', category:category.id});
  const sectionUrl = route('categoria', {id:'shops', category:category.id, section:section.id});
  return '<a href="' + directory + '">Shop</a> › <a href="' + escape(categoryUrl) + '">' + escape(category.name) +
    '</a> › <a href="' + escape(sectionUrl) + '">' + escape(section.name) + '</a>';
}
function shopPurchaseDirectory(params) {
  const category = publicNode('ShopCategory', params.get('category'));
  const section = publicNode('ShopSubcategory', params.get('section'));
  if (!category || params.has('section') && section?.data.Category !== category.id) return false;
  const sections = section ? [section] : (byType.get('ShopSubcategory') || []).filter(n => n.data.Category === category.id);
  const purchases = byType.get('ShopPurchase') || [];
  const categoryUrl = route('categoria', {id:'shops', category:category.id});
  const parent = '<p><a href="#/categoria?id=shops">Shop and Upgrades</a>' +
    (section ? ' › <a href="' + escape(categoryUrl) + '">' + escape(category.name) + '</a>' : '') + '</p>';
  const body = sections.map(s => {
    const records = purchases.filter(n => n.data.Subcategory === s.id);
    const sectionUrl = route('categoria', {id:'shops', category:category.id, section:s.id});
    return (section ? '' : '<h2><a href="' + escape(sectionUrl) + '">' + escape(s.name) + '</a></h2>') +
      (records.length ? table(['Purchase','Requirements','Cost','Items received'],records.map(n => [
        link(n,true), requirements(n), wikiCosts(n.data.Costs,n), wikiCosts(n.data.Provides,n)
      ]),true) : '<p>No purchases in this section.</p>');
  }).join('');
  main.innerHTML = '<article class="entity-v2"><header class="page-head"><h1>' + escape((section || category).name) +
    '</h1></header>' + parent + body + '</article>';
  return true;
}
function entityV2RanchingEnclosures(animal) {
  const enclosures = (byType.get('RanchingEnclosure') || []).filter(n => n.data.Animals?.includes(animal.id));
  const upgrades = new Set(enclosures.map(n => n.data.UpgradesTo));
  return enclosures.filter(n => !upgrades.has(n.id)).map(n => link(n,true)).join('<br>');
}
function entityV2RanchingTreat(treat) {
  return number(treat.Quantity) + ' × ' + entityV2Named('Item',treat.Item) +
    ' · +' + number(treat.Satisfaction * 100) + ' percentage points satisfaction';
}
function entityV2RanchingProducts(animal) {
  return (animal.data.Products || []).map(p => number(p.Quantity) + ' × ' + entityV2Named('Item',p.Item)).join('<br>') || '—';
}
function entityV2RanchingInterval(animal) {
  return Number.isFinite(animal.data.ProductInterval) ? farmingDuration(animal.data.ProductInterval / 1000) : '—';
}
function entityV2Infobox(n, rows) {
  const artwork = n.data.CoverBackground || n.image;
  const src = /missing_artwork|placeholder/i.test(artwork || '') ? '' : imageSource(artwork);
  return '<aside class="wiki-infobox entity-infobox" aria-label="' + escape(n.name) + ' information"><h2>' + escape(n.name) + '</h2>' +
    (src ? '<div class="infobox-art"><img src="' + src + '" alt="' + escape(n.name) + '"></div>' : '') +
    '<dl><dt>ID</dt><dd><code>' + escape(n.id) + '</code></dd>' + rows.filter(r => r[1] !== '' && r[1] != null).map(r => '<dt>' + escape(r[0]) + '</dt><dd>' + r[1] + '</dd>').join('') + '</dl></aside>';
}
// Combat categories and Slayer memberships use the same public data as Can I Idle.
function entityV2CombatReference(node,label,fallbackIcon='') {
  const art=(node?icon(node):'')||fallbackIcon;
  const text='<span>'+escape(label)+'</span>';
  if(!node)return '<span class="entity-combat-reference">'+art+text+'</span>';
  const screen=publicLinkable(node)&&publicCanonical(node)===node?'scheda':'record';
  return '<a class="entity-combat-reference" href="'+escape(route(screen,{id:node.key}))+'">'+art+text+'</a>';
}
function entityV2CombatCategory(n) {
  if(!['CombatArea','Dungeon'].includes(n.type))return '';
  const id=n.data.Category;
  if(!id)return '';
  const kind=bare(id);
  const category=publicNode('CombatAreaCategory',id)||
    (n.type==='Dungeon'?publicNode('DungeonCategory',id):null);
  const label=({CombatAreas:'Combat Areas',SlayerZones:'Slayer Zones',DarkAreas:'Dark Areas',
    StandardDungeons:'Standard Dungeons',Quests:'Quest Encounters'})[kind]||category?.name||human(kind);
  const slayer=publicNode('Skill','Slayer');
  const fallback=kind==='SlayerZones'&&slayer?icon(slayer):kind==='CombatAreas'?combatSwordsIcon():icon(n)||combatSwordsIcon();
  return entityV2CombatReference(category,label,fallback);
}
function entityV2SlayerMasters(enemy) {
  if(!entityV2SlayerMasters.index) {
    const index=new Map();
    for(const pool of idleSlayerPools(idleData().areas)) {
      for(const target of pool.targets) {
        if(!(target.weight>0))continue;
        if(!index.has(target.node.id))index.set(target.node.id,new Map());
        index.get(target.node.id).set(pool.node.id,pool.node);
      }
    }
    entityV2SlayerMasters.index=index;
  }
  return [...(entityV2SlayerMasters.index.get(enemy.id)?.values()||[])];
}
function entityV2SlayerMasterRows(enemy) {
  const slayer=publicNode('Skill','Slayer'),fallback=slayer?icon(slayer):combatSwordsIcon();
  return entityV2SlayerMasters(enemy).map(master=>[
    entityV2CombatReference(master,master.name+' (Slayer Master)',fallback),
    entityV2Requirements(master)||'—'
  ]);
}
function entityV2MonsterFixedDrops(drops) {
  return [...(drops.FixedItems||[]),...(drops.FixedCurrencies||[])].filter(row=>{
    if(bare(row.Currency)!=='GoldPieces')return true;
    const min=row.MinQuantity??row.Quantity;
    const max=row.MaxQuantity??min;
    return Number.isFinite(max)&&max>0&&(row.Chance??1)>0;
  });
}
function entityV2MonsterFixedTable(fixed,n) {
  if(!fixed.length)return formatV2OriginalTable(['Item','Sell Price per Unit'],[['—','—']],true);
  if(!fixed.some(row=>bare(row.Currency)==='GoldPieces'))return publicRows(fixed,n);
  // Gold links contain only an image. The generic quantity formatter skips
  // image-only cells, so explicitly render the actual positive gold amount.
  return table(['Item','Quantity','Sell Price per Unit'],fixed.map(row=>{
    const item=publicNode(row.Currency?'Currency':'Item',row.Item||row.Currency);
    const label=item?link(item,true):escape(human(row.Item||row.Currency));
    if(bare(row.Currency)==='GoldPieces') {
      return ['<span class="entity-money">'+label+'<span>'+publicQty(row)+' GP</span></span>','1','—'];
    }
    return [label,publicQty(row),numericCell(publicPrice(item),' GP')];
  }),true);
}
function entityV2RecordFacts(n) {
  const d = n.data, rows = [];
  const combatCategory=entityV2CombatCategory(n);
  if(combatCategory)rows.push(['Category',combatCategory]);
  if (n.type === 'ShopPurchase') rows.push(['Shop location', shopPurchaseLocation(n)]);
  if (n.type === 'FarmingRecipe') {
    rows.push(['Plot type', escape(farmingPlotLabel(n))]);
    const bonuses = d.BonusesWhenGrown;
    if (bonuses && (bonuses.Global?.length || bonuses.Component?.length)) {
      const effect = wikiAllBonusText(bonuses,n);
      if (effect && effect !== '—') {
        rows.push(['Bonus while grown', effect]);
      }
    }
  }
  if (n.type === 'ThievingRecipe' && d.Category) {
    const location = publicNode('ThievingLocation', d.Category);
    if (location) rows.push(['Area', link(location, true)]);
  }
  const req = entityV2Requirements(n);
  if (req && req !== '—') rows.push(['Requirements', req]);
  if (n.type === 'HuntingAnimal') {
    const location = d.Location && publicNode('HuntingLocation', d.Location);
    if (location) rows.push(['Location', link(location, true)]);
  }
  for (const [label, info] of metrics(n)) {
    if (label !== 'Required Level') rows.push([label === 'Base XP' ? 'XP' : label,
      escape(label === 'Base Production Interval' ? entityV2RanchingInterval(n) : info)]);
  }
  if (n.type === 'RanchingAnimal') {
    rows.push(['Starter enclosure', entityV2RanchingEnclosures(n)], ['Purchase cost', wikiCosts(d.PurchaseCosts,n)]);
    if (d.Eats?.length) rows.push(['Food', publicItems(d.Eats,n)]);
    if (d.Treats?.length) rows.push(['Treats', d.Treats.map(entityV2RanchingTreat).join('<br>')]);
  }
  if (n.type === 'FiremakingRecipe' && d.CurrencyReward?.Quantity > 0) {
    const reward=d.CurrencyReward;
    rows.push(['Currency per burn',entityV2Named('Currency',reward.Currency)+' ×'+number(reward.Quantity)]);
  }
  if (n.type === 'ThievingRecipe') {
    if (Number.isFinite(d.Stages)) rows.push(['Stages', number(d.Stages)]);
    if (Number.isFinite(d.Perception)) rows.push(['Perception', number(d.Perception)]);
    if (Number.isFinite(d.Damage)) rows.push(['Damage on failure', number(d.Damage)]);
    if (d.CurrencyReward) {
      const {Currency, MinQuantity, MaxQuantity} = d.CurrencyReward;
      const amount = MinQuantity === MaxQuantity ? number(MinQuantity) : number(MinQuantity) + '–' + number(MaxQuantity);
      rows.push(['Gold reward', entityV2Named('Currency', Currency) + ' ' + amount]);
      if (Number.isFinite(d.BaseCurrencyLootChance)) rows.push(['Gold chance', publicChanceDisplay(d.BaseCurrencyLootChance)]);
    }
  }
  return rows;
}
function entityV2Render(n, rows, sections, intro = '') {
  const toc = '<nav class="wiki-toc entity-toc" aria-label="Contents"><div class="toc-title"><strong>Contents</strong><button type="button" data-toggle-toc aria-expanded="true">hide</button></div><ol>' +
    sections.map(s => '<li><a href="#' + s.id + '" data-jump="' + s.id + '">' + escape(s.title) + '</a>' +
      (s.children?.length ? '<ol>' + s.children.map(c => '<li><a href="#' + c.id + '" data-jump="' + c.id + '">' + escape(c.title) + '</a></li>').join('') + '</ol>' : '') + '</li>').join('') + '</ol></nav>';
  main.innerHTML = '<article class="entity-v2"><header class="page-head"><h1>' + wikiRecordHeading(n) + '</h1></header>' +
    '<div class="entity-layout">' + entityV2Infobox(n, rows) + '<div class="entity-copy">' + intro + (sections.length ? toc : '') +
    sections.map(s => wikiSection(s.id, s.title, s.body)).join('') + '</div></div></article>';
}
function entityV2Unique(refs) {
  return [...new Map(refs.map(r => [r.from.key + '|' + r.path.slice(0, -2).join('/'), r])).values()];
}
function entityV2Tasks(n) {
  const refs = entityV2Unique((incoming.get(n.key) || []).filter(r => /^(MasteryGuildTask|Quest|SlayerTask)$/.test(r.from.type) && !r.path.some(p => /Reward|Context|Bonus/.test(String(p)))));
  if (!refs.length) return null;
  return {id:'tasks', title:'Tasks and Quests', body:table(['Task / Quest', 'Objective'], refs.map(r => [link(r.from, true), entityV2TaskObjective(r,n)]), true)};
}
function entityV2TaskObjective(r,n) {
  if (r.from.data.Goal) return wikiTaskObjective(r.from);
  if (r.from.type === 'Quest' && r.path.includes('Costs')) return 'Provide ' + publicQty(r.parent || {}) + ' × ' + link(n,true);
  let current=r.from.data, condition=null, step=null;
  for(const part of r.path){
    current=current?.[part];
    if(current?.Type)condition=current;
    if(current?.TasksInOrder)step=current;
  }
  if(condition)return wikiTaskCondition(condition,r.from);
  return step?.Description ? escape(clean(displayText(step.Description))) : entityV2Requirements(r.from);
}
function entityV2Damage(d) {
  const f = d?.Formula || {}, x = f.Data || {}, p = number((x.Percent ?? 1) * 100) + '%';
  const who = {Attacker:"attacker's", Defender:"target's", Target:"target's", Source:"effect source's", Self:"affected character's"}[d?.Character] || "character's";
  switch (bare(f.Type || '')) {
    case 'NormalDamage': return p + ' of the ' + who + ' normal damage roll';
    case 'MaxHit': return p + ' of the ' + who + ' maximum hit';
    case 'CurrentHitpoints': return p + ' of the ' + who + ' current hitpoints';
    case 'MaxHitpoints': return p + ' of the ' + who + ' maximum hitpoints';
    case 'DamageDealt': return p + ' of the damage dealt by the triggering hit';
    case 'Fixed': return number(x.Damage) + ' damage';
    default: return escape(human(f.Type || 'Damage'));
  }
}
function entityV2EffectNode(effect) {
  const id = effect?.Data?.Effect;
  if(typeof id!=='string')return null;
  const candidates=(byId.get(namespaced(id))||[]).filter(node=>/Effect$/.test(node.type));
  const kind=bare(effect?.Type||'');
  const typed=candidates.find(node=>node.type===kind||node.type===kind+'Effect');
  return typed||(candidates.length===1?candidates[0]:null);
}
function entityV2Effect(effect, depth = 0, linked = true) {
  const e = entityV2EffectNode(effect), cfg = effect?.Data?.Configuration || {}, d = e?.data || {}, lines = [];
  if (!e) return escape(human(effect?.Type || 'Effect'));
  const turns = cfg.Turns ?? d.DefaultTurns;
  if (turns != null) lines.push(number(turns) + ' turn' + (turns === 1 ? '' : 's'));
  if (e.type === 'StunEffect') lines.push('prevents actions');
  if (d.ProcCount != null) {
    const damage = d.DamagePerProc ? entityV2Damage(d.DamagePerProc) : number(d.PercentDamageDealtPerProc * 100) + '% of damage dealt by the triggering hit';
    lines.push(damage + ' per tick; ' + number(d.ProcCount) + ' ticks, every ' + number(d.ProcInterval / 1000) + ' s');
  }
  if (d.DamagePerTurn) lines.push(entityV2Damage(d.DamagePerTurn) + ' damage at end of turn');
  if (d.HealingPerTurn) lines.push('heals ' + entityV2Damage(d.HealingPerTurn) + ' at end of turn');
  if (d.MaxStacks != null) lines.push('adds ' + number(cfg.StacksToAdd ?? d.DefaultStacksToAdd ?? 1) + ' stack(s), maximum ' + number(d.MaxStacks));
  if (d.DefaultMinStacks != null) lines.push('random magnitude: ' + number(cfg.MinStacks ?? d.DefaultMinStacks) + '–' + number(cfg.MaxStacks ?? d.DefaultMaxStacks) + ' stacks');
  if (d.StacksRequired != null) lines.push('adds ' + number(cfg.StacksToAdd ?? d.DefaultStacksToAdd ?? 1) + ' stack(s); ' + number(d.StacksRequired) + ' stacks required' + (d.RemoveOnMiss ? '; removed on miss' : ''));
  if (d.DefaultAttacks != null) lines.push('lasts ' + number(cfg.Attacks ?? d.DefaultAttacks) + ' attack(s)');
  if (d.Modifiers) {
    const b = wikiAllBonusText(d.Modifiers, e);
    if (b !== '—') lines.push(b + ((d.MaxStacks || d.DefaultMinStacks || d.StacksRequired) ? ' per stack' : ''));
  }
  if (d.RemovalEffect && depth < 2) lines.push('On removal: ' + entityV2Effect(d.RemovalEffect, depth + 1, linked));
  const label = linked ? combatStatsTopicLink(e.id, e.name) : icon(e) + escape(e.name);
  return '<strong class="entity-effect-name">' + label + '</strong>' + (lines.length ? ': ' + lines.join('; ') : '');
}
function entityV2AppliedEffect(row, timing) {
  const target = row.AppliesTo === 'Self' ? 'itself' : 'its target';
  const chance = row.Chance ?? 1;
  return '<li>' + escape(timing) + ': ' + (chance === 1 ? 'applies to ' : number(chance * 100) + '% chance to apply to ') +
    target + ' — ' + entityV2Effect(row.Effect) + '</li>';
}
// Use explicit combat references, never names shared by unrelated records.
function entityV2CombatRef(rows, field, target) {
  return Array.isArray(rows) && rows.some(row => {
    const id=typeof row==='string'?row:row?.[field];
    return typeof id==='string' && namespaced(id)===target;
  });
}
function entityV2EnemyNormalChance(rows) {
  return Math.max(0,1-(rows||[]).reduce((sum,row)=>sum+Math.max(0,row?.Chance??1),0));
}
function entityV2UsedBy(id, groups) {
  const rows = groups.flatMap(([label,nodes]) => nodes.filter(publicLinkable)
    .sort((a,b)=>collator.compare(a.name,b.name)).map(node=>[label,link(node,true)]));
  return wikiSection(id,'Used by',rows.length?table(['Type','Source'],rows):
    '<p>No source is recorded for this entry in the current game data.</p>');
}
function entityV2AttackUsers(n) {
  const has = rows => entityV2CombatRef(rows,'Attack',n.id);
  const monsters=byType.get('Enemy')||[];
  return entityV2UsedBy('attack-users',[
    ['Equipment',(byType.get('Item')||[]).filter(n => Object.values(n.data.Capabilities||{}).some(cap=>has(cap?.Attacks)))],
    ['Monster',monsters.filter(e=>has(e.data.Attacks))],
    ['Monster (default attack)',bare(n.id)==='Normal'?monsters.filter(e=>!has(e.data.Attacks)&&entityV2EnemyNormalChance(e.data.Attacks)>0):[]],
    ['Spell',(byType.get('MagicSpell')||[]).filter(s=>typeof s.data.AttackOverride==='string'&&namespaced(s.data.AttackOverride)===n.id)]
  ]);
}
function entityV2PassiveUsers(n) {
  const has = source => entityV2CombatRef(source.data.Passives,'Passive',n.id);
  return entityV2UsedBy('passive-users',[
    ['Monster',(byType.get('Enemy')||[]).filter(has)],
    ['Combat area',(byType.get('CombatArea')||[]).filter(has)],
    ['Dungeon',(byType.get('Dungeon')||[]).filter(has)]
  ]);
}

function entityV2Attack(a, chance) {
  const d = a.data;
  const hits = (d.Hits || []).map(h => '<li>' + number(h.Count ?? 1) + ' hit' + ((h.Count ?? 1) === 1 ? '' : 's') + ', each dealing ' +
    (h.Damage || []).map(entityV2Damage).join(' + ') + ((h.Count ?? 1) > 1 ? '; ' + number(h.Interval / 1000) + ' s between hits' : '') + '.</li>').join('');
  const effects = [...(d.PreHitEffects || []).map(x => entityV2AppliedEffect(x, 'Before hit')), ...(d.OnHitEffects || []).map(x => entityV2AppliedEffect(x, 'On hit'))].join('');
  const image = icon(a);
  return '<div class="entity-attack"><h4 class="entity-mechanic-title">' + image + '<span>' + (publicLinkable(a)?link(a):escape(a.name)) + ' <span class="entity-chance">(' + number(chance * 100) + '%)</span></span></h4>' +
    '<ul>' + hits + effects + '</ul><p class="wiki-note">' + (d.IsAvoidable === false ? 'Cannot be avoided.' : 'Can be avoided.') +
    (d.DamageType ? ' Damage type: ' + escape(human(d.DamageType)) + '.' : '') + '</p></div>';
}
function entityV2Trigger(trigger) {
  const d = trigger?.Data || {}, type = bare(trigger?.Type || '');
  if (type === 'AtStartOfFight') return 'At the start of combat';
  if (type === 'OnDeath') return 'On death';
  if (type === 'WhenAttacked') return ({WhenHit:'When hit by an attack',WhenAttackEvaded:'When evading an attack'}[d.Type] || 'When attacked');
  if (type === 'OnAttack') return ({OnHit:'On a successful hit', OnMiss:'On a miss', BeforeHit:'Before a hit', BeforeAttack:'Before attacking', OnBeingHit:'When hit', OnAttack:'When attacking',OnFirstAttack:'On the first attack'}[d.Type] || 'When attacking (' + human(d.Type || '') + ')');
  return human(type || 'Combat trigger');
}
function entityV2Passive(p) {
  const b = p.data.Modifiers || {}, numeric = wikiAllBonusText({Global:b.Global, Component:b.Component}, p);
  return '<div class="entity-passive"><h4 class="entity-mechanic-title">' + icon(p) + '<span>' + (publicLinkable(p)?link(p):escape(p.name)) + '</span></h4>' +
    (numeric !== '—' ? '<p>' + numeric + '</p>' : '') +
    (b.CombatEffect?.length ? '<ul>' + b.CombatEffect.map(r => entityV2AppliedEffect({...r.Modifier, Chance:r.Chance}, entityV2Trigger(r.Modifier?.Trigger))).join('') + '</ul>' : '') + '</div>';
}
function entityV2ItemEffects(n) {
  const cap = n.data.Capabilities || {}, pieces = [];
  for (const [key, c] of Object.entries(cap)) {
    if (c.BaseHealing != null) pieces.push('<p>Heals <strong>' + number(c.BaseHealing) + '</strong> hitpoints when eaten.</p>');
    const stats = c.Stats;
    const rows = [...(stats?.Stats || []).map(r => {
      const interval = bare(r.Stat) === 'AttackInterval', percent = publicNode('CombatStat', r.Stat)?.data.IsPercent;
      return [combatStatsTopicLink(r.Stat), number(interval ? r.Value / 1000 : percent ? r.Value * 100 : r.Value) +
        (interval ? ' s' : percent ? '%' : '')];
    }),
      ...(stats?.PowerRatings || []).map(r => [combatStatsTopicLink('PowerRating') + ' · ' + escape(human(r.DamageType)), number(r.Value)]),
      ...(stats?.ProtectionRatings || []).map(r => [combatStatsTopicLink('ProtectionRating') + ' · ' + escape(human(r.DamageType)), number(r.Value)])];
    if (rows.length) pieces.push(table(['Stat', 'Value'], rows, true));
    if (c.Bonuses) {
      const text = wikiAllBonusText(c.Bonuses, n);
      if (text !== '—') pieces.push('<p>' + text + '</p>');
      if (c.Bonuses.CombatEffect?.length) pieces.push('<ul>' + c.Bonuses.CombatEffect.map(r => entityV2AppliedEffect({...r.Modifier, Chance:r.Chance}, entityV2Trigger(r.Modifier?.Trigger))).join('') + '</ul>');
    }
    for(const trigger of c.ConsumesOn||[]) {
      const t=trigger.Data||{}, kind=bare(trigger.Type);
      if(kind==='CharacterFightStarted'&&t.Component?.Component==='Player'&&!t.Conditions?.length&&typeof t.Chance==='number')
        pieces.push('<p>Consumption: '+number(t.Chance*100)+'% chance per fight started.</p>');
      if(kind==='CharacterDefended'&&t.Component?.Component==='Player'&&t.Conditions?.length===1){
        const condition=t.Conditions[0];
        if(bare(condition.Type)==='CharacterUsingCombatStyle'&&condition.Data?.Component?.Component==='Enemy')
          pieces.push('<p>Consumption: when defending against an enemy using '+escape(human(condition.Data.Style))+' combat style.</p>');
      }
    }
    if(c.CurrencyGain)pieces.push('<p>Bury to gain ' + publicQty(c.CurrencyGain) + ' × ' + entityV2Named('Currency',c.CurrencyGain.Currency) + '.</p>');
    for(const [field,value] of Object.entries(c)){
      if(field!=='Bonuses' && /Bonuses$|ModifierTemplate$/.test(field) && value){
        const text=wikiAllBonusText(value,n);
        if(text!=='—')pieces.push('<p>'+escape(human(field))+': '+text+'</p>');
      }
    }
    if (c.Attacks?.length) pieces.push(c.Attacks.map(r => {
      const a = publicNode('Attack', typeof r === 'string' ? r : r.Attack);
      return a ? entityV2Attack(a, r.Chance ?? 1) : '';
    }).join(''));
    if (!['MelvorBase:Equipment','MelvorBase:Weapon','MelvorBase:Toolbelt','MelvorBase:Food','MelvorBase:Openable'].includes(key)) {
      const details = Object.entries(c).filter(([k,v]) => v != null && typeof v !== 'object' && !/^(Type|Id)$/.test(k));
      if (details.length) pieces.push(table(['Property', 'Value'], details.map(([k,v]) => [escape(human(k)), typeof v === 'number' && /Chance|Percent/.test(k) ? number(v*100)+'%' : typeof v==='string' ? escape(human(v)) : escape(String(v))])));
    }
  }
  return pieces.join('');
}
function anvilRewardChance(node, weight) {
  const d = node.data;
  const total = d.BonusXpWeight + d.BonusSaleValueWeight + d.CollectableWeight;
  return total > 0 ? weight / total : null;
}

function anvilCollectableChance(node, row) {
  const activation = anvilRewardChance(node, node.data.CollectableWeight);
  return activation == null ? null : lootWeightedChance(node.data.Collectables || [], row, activation);
}

function anvilDetail(node) {
  if (node.type !== 'SacrificialAnvilRewardMode') return false;
  const d = node.data;
  const unlock = d.UnlockRequirements?.find(r => bare(r.Type)==='AstrologyMajorNodeUnlocked');
  const major = publicNode('AstrologyNode', unlock?.Data?.MajorNode);
  const constellation = major && astrologyNodeParent(major);
  const odds = p => p > 0 ? '1 in '+number(Math.round(1 / p)) : '—';
  const baseChance = anvilRewardChance(node, d.CollectableWeight);
  const restrictions = (d.DisallowedCategories || []).map(human).map(escape).join(', ');
  const smithing = entityV2Named('Skill','Smithing');
  let unlockBody = '<p>Check Astrology for the required major node.</p>';
  if (constellation && major) {
    const {Requirements: primary = [], SecondaryRequirements: secondary = []} = constellation.data;
    const alternateLevels = primary.length === 1 && secondary.length === 2 && secondary[1].Data?.IsOr &&
      [...primary,...secondary].every(req => bare(req.Type)==='Level');
    const prerequisites = alternateLevels
      ? ' You need '+wikiTaskCondition(primary[0],constellation)+' and either '+wikiTaskCondition(secondary[0],constellation)+
        ' or '+wikiTaskCondition(secondary[1],constellation)+'.'
      : '<div>'+entityV2Requirements(constellation)+
        entityV2Requirements({...constellation,data:{Requirements:secondary}})+'</div>';
    unlockBody = '<ol><li>Study '+link(constellation,true)+' in Astrology.'+prerequisites+
      '</li><li>Activate '+number(constellation.data.MinorNodesPerMajorNode)+' minor nodes, then select '+link(major)+'.</li></ol>';
  }
  const rewardRows = [
    ['Bonus Smithing XP',lootChanceCell(anvilRewardChance(node,d.BonusXpWeight)),number(d.BonusXpMultiplier)+'× base XP'],
    ['Bonus sale value',lootChanceCell(anvilRewardChance(node,d.BonusSaleValueWeight)),number(d.BonusSaleValueMultiplier)+'× base sell price'],
    ['Rare collectable',lootChanceCell(baseChance),odds(baseChance)+' per step'],
  ];
  entityV2Render(node,[['Skill',smithing],['Type','Recipe reward mode'],['Any collectable',odds(baseChance)+' per step']],[
    {id:'unlock',title:'How to Unlock',body:unlockBody},
    {id:'rewards',title:'How It Works',body:'<p>Enable Sacrificial Anvil on an eligible Smithing recipe. With the mode on, you give up the normal crafted item for Smithing XP and GP based on the item’s sell price.</p>'+
      (restrictions?'<p>Excluded recipe categories: '+restrictions+'.</p>':'')+table(['Roll Outcome','Base Chance','Reward'],rewardRows,true)},
    {id:'collectables',title:'Collectable Drop Table',body:'<p>These are the overall base odds per Smithing step with the mode enabled, not the odds after a collectable has already been rolled. The item you craft does not have to match the collectable.</p>'+
      table(['Collectable','Base Chance per Step','Approximate Odds'],(d.Collectables||[]).map(row=>{
        const p = anvilCollectableChance(node,row);
        return [entityV2Named('Item',row.Item),lootChanceCell(p),sortValue(odds(p),p??0,true)];
      }),true)}
  ],'<p>Sacrificial Anvil is a '+smithing+' reward mode, not a Shop purchase. It trades the usual recipe output for XP and GP, and can roll rare collectable armour.</p>');
  return true;
}

// Reward modes supply gifts independently of ordinary recipe products.
function entityV2AstralOfferingSources(n) {
  return (byType.get('AstralOfferingsRewardMode') || []).flatMap(mode =>
    (mode.data.Rewards || []).filter(reward => reward.Item === n.id && reward.Quantity > 0)
      .map(reward => ({mode,reward})));
}
function entityV2AstralUnlock(mode) {
  const req = mode.data.UnlockRequirements?.find(r => bare(r.Type)==='AstrologyMajorNodeUnlocked');
  const major = publicNode('AstrologyNode', req?.Data?.MajorNode);
  const constellation = major && astrologyNodeParent(major);
  if (!constellation || !major) return entityV2Requirements(mode);
  const {Requirements: primary = [], SecondaryRequirements: secondary = []} = constellation.data;
  const levels = primary.length === 1 && secondary.length === 2 && secondary[1].Data?.IsOr &&
    [...primary,...secondary].every(r => bare(r.Type)==='Level');
  const prerequisites = levels
    ? wikiTaskCondition(primary[0],constellation)+' and either '+wikiTaskCondition(secondary[0],constellation)+
      ' or '+wikiTaskCondition(secondary[1],constellation)+'.'
    : entityV2Requirements(constellation)+entityV2Requirements({...constellation,data:{Requirements:secondary}});
  return link(constellation,true)+' (Astrology): '+prerequisites+'<br>Activate '+
    number(constellation.data.MinorNodesPerMajorNode)+' minor nodes, then select '+link(major)+'.';
}

function publicItem(n) {
  const refs = incoming.get(n.key) || [], cap = n.data.Capabilities || {}, sections = [];
  const sources = entityV2Unique(refs.filter(r => r.role === 'source' && publicLinkable(r.from) && !/Task|Quest/.test(r.from.type)));
  const creationTypes = new Set(['ArtisanRecipe','CookingRecipe','HerbloreRecipe','GrainMillRecipe','FarmingRecipe']);
  const isCreation = r => creationTypes.has(r.from.type) ||
    (r.from.type==='FiremakingRecipe' && r.path[0]==='Products' && r.parent?.Chance===1);
  const creation = sources.filter(isCreation);
  const astral = entityV2AstralOfferingSources(n);
  const ranching = sources.filter(r => r.from.type === 'RanchingAnimal');
  const purchases = sources.filter(r => r.from.type === 'ShopPurchase');
  const loot = sources.filter(r => !isCreation(r) && !['RanchingAnimal','ShopPurchase'].includes(r.from.type));
  const uses = entityV2Unique(refs.filter(r => r.role === 'use' && publicLinkable(r.from) && !/Task|Quest/.test(r.from.type)));
  const info = [['Category', 'Item'], ['Type', Object.keys(cap).length ? Object.keys(cap).map(k => escape(human(k))).join('<br>') : 'Resource'],
    ['Sells For', publicPrice(n) == null ? 'Not sellable' : entityV2Money(publicPrice(n), n.data.SellsFor?.Currency)]];
  const sourceNodes=new Map();
  for(const {from} of sources) {
    const [skill]=publicOwner(from);
    const source=['Enemy','Dungeon','ShopPurchase','Item','ItemUpgrade'].includes(from.type)?from:
      skill||publicNode('Skill',dropSkillFor(from))||from;
    sourceNodes.set(source.key,source);
  }
  const beastcrafting = astral.length ? publicNode('Skill','Beastcrafting') : null;
  if(beastcrafting)sourceNodes.set(beastcrafting.key,beastcrafting);
  if(sourceNodes.size)info.push(['Source',[...sourceNodes.values()].sort((a,b)=>collator.compare(a.name,b.name)).map(node=>link(node,true)).join('<br>')]);
  const equip = cap['MelvorBase:Equipment'], tool = cap['MelvorBase:Toolbelt'], weapon = cap['MelvorBase:Weapon'];
  if (equip?.Type) info.push(['Equipment Type', entityV2Named('EquipmentType', equip.Type)]);
  if (tool?.FitsInSlot) info.push(['Toolbelt Slot', entityV2ToolbeltSlot(tool.FitsInSlot)]);
  const trapType = cap['MelvorBase:HuntingTrap']?.TrapType;
  if (trapType) info.push(['Trap type', entityV2Named('HuntingTrapType', trapType)]);
  if (weapon?.Type) info.push(['Combat Style', escape(human(weapon.Type))]);
  if (weapon?.DamageType) info.push(['Damage Type', escape(human(weapon.DamageType))]);
  if (entityV2HasRequirements(n)) info.push(['Requirements', entityV2Requirements(n)]);
  const effects = entityV2ItemEffects(n);
  if (effects) sections.push({id:'effects', title:'Stats and Effects', body:effects});
  const sets=wikiEquipmentSetsFor(n);
  if (sets) sections.push(sets);
  const sourceChildren = [], sourceBody = [];
  if (creation.length) {
    const showPlot = creation.some(({from})=>from.type==='FarmingRecipe');
    const timeLabel = creation.every(({from})=>from.type==='FarmingRecipe')?'Growth time':'Time';
    sourceChildren.push({id:'creation', title:'Creation'});
    sourceBody.push('<h3 id="creation">Creation</h3>' + table(['Product','Activity',...(showPlot?['Plot type']:[]),'Skill','Requirements','Ingredients','XP',timeLabel], creation.map(r => {
      const a = r.from, d = a.data;
      const time = d.BaseInterval != null ? d.BaseInterval * (d.Steps || 1) / 1000 : d.BaseGrowthTime != null ? d.BaseGrowthTime / 1000 : null;
      const plot = a.type === 'FarmingRecipe' ? farmingPlotLabel(a) : '';
      const duration = a.type === 'FarmingRecipe' && time != null ? sortValue(escape(farmingDuration(time)),time,true) : numericCell(time,' s');
      return [itemEntry({...(r.parent || {}),Item:n.id},a), link(a,true), ...(showPlot?[escape(plot)||'—']:[]),
        publicSkills(a), requirements(a), wikiCosts(d.Ingredients || d.Costs,a), numericCell(d.BaseExperience), duration];
    }),true));
  }
  if (astral.length) {
    sourceChildren.push({id:'astral-offerings',title:'Astral Offerings'});
    sourceBody.push('<h3 id="astral-offerings">Astral Offerings</h3>' +
      '<p class="wiki-note">Unlock Astral Offerings in Astrology, then enable the toggle in '+entityV2Named('Skill','Beastcrafting')+
      '. Your crafted item is offered instead of kept, and a successful eligible craft can reward a gift. The gift tier is determined by the recipe’s required level, not your current Beastcrafting level.</p>' +
      table(['Recipe reward mode','Required recipe level','Eligible recipe categories','Gift quantity','How to unlock'],astral.map(({mode,reward})=>[
        escape(mode.name),sortValue(number(reward.MinLevel)+'–'+number(reward.MaxLevel),reward.MinLevel,true),
        (mode.data.AllowedCategories||[]).filter(id=>!mode.data.DisallowedCategories?.includes(id))
          .map(id=>escape(publicNode('RecipeCategory',id)?.name||human(id))).join('<br>'),
        numericCell(reward.Quantity),entityV2AstralUnlock(mode)
      ]),true));
  }
  if (ranching.length) {
    sourceChildren.push({id:'ranching', title:'Ranching'});
    sourceBody.push('<h3 id="ranching">Ranching</h3><p class="wiki-note">Keep animals fed and their enclosures maintained. Actual output scales with happiness.</p>' +
      table(['Animal','Requirements','Starter enclosure','Food','Base output per animal','Base production interval'],ranching.map(({from:a}) => [
        link(a,true), requirements(a), entityV2RanchingEnclosures(a) || '—', publicItems(a.data.Eats,a),
        entityV2RanchingProducts(a), escape(entityV2RanchingInterval(a))
      ]),true));
  }
  if (purchases.length) {
    sourceChildren.push({id:'shop', title:'Shop'});
    sourceBody.push('<h3 id="shop">Shop</h3>' + table(['Purchase','Shop location','Quantity received','Cost','Requirements'],purchases.map(r => [
      link(r.from,true), shopPurchaseLocation(r.from) || '—', numericCell(r.parent?.Quantity),
      wikiCosts(r.from.data.Costs,r.from), requirements(r.from)
    ]),true));
  }
  if (loot.length) {
    sourceChildren.push({id:'loot', title:'Loot'});
    sourceBody.push('<h3 id="loot">Loot</h3>' + polishLootSources(loot,n));
  }
  if (sourceBody.length) sections.push({id:'sources',title:'Item Sources',children:sourceChildren,body:sourceBody.join('')});
  const showUsePlot = uses.some(({from})=>from.type==='FarmingRecipe');
  if (uses.length) sections.push({id:'uses',title:'Uses',body:table(['Activity',...(showUsePlot?['Plot type']:[]),'Skill / shop','Requirements','Ingredients / cost','Products','XP'],uses.map(r => {
    const a = r.from, d = a.data;
    const products = d.Products || d.Provides?.Items || (d.Product ? [d.Product] : d.UpgradedItem ? [d.UpgradedItem] : []);
    const ranchingUse = a.type === 'RanchingAnimal' && ['Eats','Treats'].includes(r.path[0]);
    const plot = a.type === 'FarmingRecipe' ? farmingPlotLabel(a) : '';
    const context = ranchingUse ? (r.path[0] === 'Treats' ? 'Treat (consumed automatically)' : 'Animal feed') : '';
    const activity = link(a,true) + (context ? '<br>' + escape(context) : '');
    const cost = ranchingUse ? (r.path[0] === 'Treats' ? entityV2RanchingTreat(r.parent) : number(r.parent.Quantity) + ' × ' + entityV2Named('Item',n.id)) :
      wikiCosts(d.Ingredients || d.Costs || {Items:d.RuneCosts || [r.parent]},a);
    const output = ranchingUse ? entityV2RanchingProducts(a) + '<br>Base output per animal every ' + escape(entityV2RanchingInterval(a)) : publicItems(products,a);
    const reward = a.type==='FiremakingRecipe'&&d.CurrencyReward?.Quantity>0?
      entityV2Named('Currency',d.CurrencyReward.Currency)+' ×'+number(d.CurrencyReward.Quantity):'';
    return [activity,...(showUsePlot?[escape(plot)||'—']:[]),a.type === 'ShopPurchase' ? shopPurchaseLocation(a) || 'Shop' : publicSkills(a),requirements(a),cost,
      reward?[output==='—'?'':output,reward].filter(Boolean).join('<br>'):output,numericCell(d.BaseExperience)];
  }),true)});
  const distractionRefs=new Set(refs.filter(r=>r.from.type==='ThievingDistraction'&&r.path[0]==='Requirements').map(r=>r.from.id));
  if(distractionRefs.size){
    const unlocks=trainingDistractionGroups().flatMap(({location,distractions})=>distractions
      .filter(distraction=>distractionRefs.has(distraction.id))
      .map(distraction=>[link(distraction),link(location,true),requirements(distraction),
        (distraction.data.Bonuses||[]).map(mod=>wikiBonusText(mod,distraction)).join('<br>')||'—']));
    if(unlocks.length)sections.push({id:'location-distractions',title:'Thieving Distraction Unlocks',
      body:table(['Distraction','Location','Requirements','Effect in this location'],unlocks,true)});
  }
  const open=cap['MelvorBase:Openable'];
  if (open && (open.AlwaysDrops?.length || open.DropTable?.length)) sections.push({id:'contents',title:'Contents',body:
    (open.AlwaysDrops?.length ? '<h3>Always Drops</h3>' + publicRows(open.AlwaysDrops,n) : '') +
    (open.DropTable?.length ? publicLootTables([{Chance:1,Table:open.DropTable}],n) : '')});
  const tasks=entityV2Tasks(n); if(tasks)sections.push(tasks);
  const dropSources=dropEstimateSources(refs.filter(r => publicLinkable(r.from) && !/Task|Quest/.test(r.from.type) &&
    (r.role==='source' || r.from.type==='MiningRecipe' && ['BarItem','StoneItem','EssenceItem'].includes(r.path[0]))));
  sections.push({id:'drop-calculator',title:'Drop Rate Calculator',body:dropEstimateMarkup(dropSources)});
  const description=n.data.Description ? '<p>' + escape(clean(displayText(n.data.Description))) + '</p>' : '';
  entityV2Render(n,info,sections,description);
  dropEstimateBind(dropSources);
}
function publicMonster(n) {
  const s = payload.monsters?.enemies?.[bare(n.id)]; if (!s) return false;
  const sections=[], attacks=n.data.Attacks || [], passives=n.data.Passives || [], drops=n.data.Drops || {};
  const stats=[[combatStatsTopicLink('CombatLevel'),number(s.combatLevel)],[combatStatsTopicLink('Hitpoints','Hitpoints'),number(s.hitpoints)],
    [combatStatsTopicLink('AttackInterval','Attack Speed'),number(s.attackSeconds)+' s'],
    [combatStatsTopicLink('MaxHit','Base Maximum Hit'),s.maxHits.map(h => escape(h.style)+' ('+escape(h.stance)+'): '+number(h.maxHit)).join('<br>')],
    [combatStatsTopicLink('PowerRating'),number(s.powerRating)],[combatStatsTopicLink('ProtectionRating'),number(s.protectionRating)],
    [combatStatsTopicLink('Armour'),number(s.armour)],[combatStatsTopicLink('MaximumWard','Ward'),number(s.ward)]];
  const levelRows=(n.data.Levels || []).map(r=>[entityV2Named('Skill',r.Key),number(r.Value)]);
  sections.push({id:'combat',title:'Combat',body:'<div class="entity-combat-tables">'+table(['Statistic','Value'],stats)+ (levelRows.length ? table(['Skill','Level'],levelRows) : '') + '</div><p class="wiki-note">Base values before active effects, target defenses and the combat triangle. Damage reduction depends on power and protection ratings.</p>'});
  const locations=(s.locations||[]).map(l=>{const a=publicNode(l.type,l.id);return [entityV2Named(l.type,l.id),a?requirements(a):'—'];});
  locations.push(...entityV2SlayerMasterRows(n));
  if(locations.length)sections.push({id:'locations',title:'Locations',body:table(['Location','Requirements'],locations,true)});
  const normal=publicNode('Attack','MelvorBase:Normal');
  const weights=new Map();
  for(const row of attacks){
    const id=typeof row==='string'?row:row.Attack, chance=row.Chance??1;
    if(chance>0)weights.set(id,(weights.get(id)||0)+chance);
  }
  const total=[...weights.values()].reduce((sum,chance)=>sum+chance,0), normalChance=entityV2EnemyNormalChance(attacks);
  const attackBody=(normal&&normalChance>0?entityV2Attack(normal,normalChance):'')+
    [...weights].map(([id,chance])=>{const attack=publicNode('Attack',id);return attack?entityV2Attack(attack,chance/Math.max(1,total)):'';}).join('');
  const passiveBody=passives.map(r=>{const p=publicNode('CombatPassive',typeof r==='string'?r:r.Passive);return p?entityV2Passive(p):'';}).join('');
  const fixed=entityV2MonsterFixedDrops(drops), tables=(drops.ItemTables || []).filter(t=>t.Table?.length);
  sections.push({id:'drops',title:'Drops',body:'<h3>Always Drops</h3>'+
    entityV2MonsterFixedTable(fixed,n)+
    (tables.length?publicLootTables(tables,n):'')+(fixed.length||tables.length?publicEnemyValue(n):'')});
  const tasks=entityV2Tasks(n);if(tasks)sections.push(tasks);
  const mechanics=[{id:'attacks',title:'Attacks',body:attackBody},{id:'passives',title:'Passives',body:passiveBody}]
    .filter(group=>group.body);
  if(mechanics.length)sections.push({id:'infos',title:'Infos',children:mechanics,
    body:mechanics.map(group=>'<div class="entity-info-group" id="'+group.id+'"><h3>'+escape(group.title)+'</h3>'+group.body+'</div>').join('')});
  const info=[['Category','Monster'],['Combat Style',s.maxHits.map(h=>escape(h.style)).filter((x,i,a)=>a.indexOf(x)===i).join(', ')],['Damage Type',escape(human(n.data.DamageType))],['Element',escape(human(n.data.Element))]];
  if(entityV2HasRequirements(n))info.push(['Requirements',entityV2Requirements(n)]);
  entityV2Render(n,info,sections,'<p><a href="'+escape(route('save',{view:'combat',q:n.name}))+'">Compare loadouts for this monster</a></p>');return true;
}
function wikiPetPage(n) {
  const d=n.data.Trigger?.Data || {}, skill=publicNode('Skill',d.Component?.Entity), sections=[];
  const skillLabel=skill?link(skill,true):'skill';
  const unlock=n.data.Goal?wikiTaskObjective({...n,data:{Goal:n.data.Goal}}):'Earn '+skillLabel+' XP. <a href="#/pets?section=drop-rates">Drop Rates</a>.';
  sections.push({id:'pet-unlock',title:'Unlock',body:'<p>'+unlock+'</p>'});
  const effect=wikiAllBonusText(n.data.Bonuses,n);
  if(effect && effect!=='—')sections.push({id:'pet-effect',title:'Effect',body:'<p>'+effect+'</p>'});
  const xpDrop=bare(n.data.Trigger?.Type||'')==='ChancePerExperience' && d.ScaleFactor>0;
  if (xpDrop) sections.push({id:'drop-calculator',title:'Drop Rate Calculator',body:dropEstimateMarkup([],{pet:n})});
  entityV2Render(n,[['Category','Pet'],...(skill?[['Unlock Skill',skillLabel]]:[])],sections,n.data.Description?'<p>'+escape(clean(displayText(n.data.Description)))+'</p>':'');
  if (xpDrop) dropEstimateBind([],{pet:n});
}
