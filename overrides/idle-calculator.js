function idleClamp(value, max) {
  return Math.min(max, Math.max(0, value));
}

function idleData() {
  if (idleData.cached) return idleData.cached;
  const objects = payload.game.Objects;
  const indexes = new Map();
  const data = (type, id) => {
    if (!indexes.has(type)) indexes.set(type, new Map((objects[type] || []).map(row => [row.Id, row])));
    return indexes.get(type).get(bare(id || ''));
  };
  const areas = [...(byType.get('CombatArea') || []), ...(byType.get('Dungeon') || [])].map(node => ({
    node,
    category: ({
      CombatAreas: 'Combat Areas', SlayerZones: 'Slayer Zones', DarkAreas: 'Dark Areas',
      StandardDungeons: 'Standard Dungeons', Quests: 'Quest Encounters'
    })[bare(node.data.Category)] || (node.type === 'Dungeon' ? 'Standard Dungeons' : 'Combat Areas'),
    enemies: [...new Set(node.type === 'Dungeon'
      ? (node.data.Enemies ?? []).flatMap(wave => (wave.Enemies ?? []).filter(slot => slot.Weight > 0).map(slot => slot.Enemy))
      : node.data.Enemies ?? [])],
    placeholder: node.type === 'CombatArea' && node.data.Enemies?.length === 0,
    incomplete: node.type === 'Dungeon'
      ? !node.data.Enemies?.length || node.data.Enemies.some(wave =>
        !Number.isInteger(wave.Count) || wave.Count < 1 || !wave.Enemies?.some(slot => slot.Weight > 0))
      : !node.data.Enemies?.length
  }));
  return idleData.cached = {data, areas};
}

function idleAutoEatRates() {
  const upgrade = tier => idleData().data('ShopPurchase', 'AutoEat' + tier)?.Provides?.Bonuses?.Global
    ?.find(mod => mod.StatGroup === 'GlobalFlatAutoEatThreshold')?.Value || 0;
  const level2 = .25 + upgrade(2);
  return [0, .25, level2, level2 + upgrade(3)];
}

function idleSlayerPools(areas) {
  const combatAreas = new Map(areas.filter(area=>area.node.type==='CombatArea').map(area=>[area.node.id,area]));
  const configured = game.EntityConfig[namespaced('Slayer')]?.SlayerMasters || [];
  return configured.map(entry=>publicNode('SlayerMaster',entry.Id ?? entry)).filter(Boolean).map(node=>{
    const pool = new Map();
    let missing = !node.data.Areas?.length, rolls = 0;
    // The game adds every eligible area entry to the roll and uses the first
    // matching area when Auto Slayer selects the rolled target.
    for (const id of node.data.Areas || []) {
      const area = combatAreas.get(id);
      if (!area || area.incomplete) {
        missing = true;
        continue;
      }
      for (const enemyId of area.node.data.Enemies) {
        const enemy = publicNode('Enemy',enemyId);
        if (!enemy) {
          missing = true;
          continue;
        }
        if (enemy.data.Requirements?.some(req=>bare(req.Type)==='DemoLocked')) continue;
        if (!pool.has(enemy.id)) pool.set(enemy.id,{node:enemy,area:area.node,weight:0});
        pool.get(enemy.id).weight++;
        rolls++;
      }
    }
    return {node,targets:[...pool.values()],rolls,missing};
  });
}

function idleRoundEven(value) {
  const lower = Math.floor(value);
  return value - lower === .5 ? lower + lower % 2 : Math.round(value);
}

function idleEncounter(enemy, area) {
  const {data} = idleData();
  const stats = payload.monsters.enemies[bare(enemy.id)];
  const unresolved = new Set(), immunities = new Set();
  const totals = {Enemy: {}, Player: {}};
  const attacks = [], effects = new Map(), effectDamage = new Map(), carryMods = new Map(), visited = new Set();
  const enemyMods = new Set(['FlatMaxHit', 'PercentMaxHit', 'FlatPowerRating', 'PercentPowerRating', 'PercentDamageDealt',
    'FlatCriticalHitChance', 'FlatCriticalHitMultiplier']);
  const playerMods = new Set(['FlatProtectionRating', 'PercentProtectionRating', 'FlatResistance', 'PercentResistance',
    'ResistanceCombatTriangle', 'PercentDamageTaken', 'PercentDamageTakenFrom', 'PercentDamageTakenFromAttacks',
    'FlatMaxHitpoints', 'PercentMaxHitpoints', 'FlatAutoEatThreshold', 'FlatAutoEatLimit']);
  function addMod(mod, side, scale, carryKey) {
    if (!mod?.Stat) {
      unresolved.add('Missing modifier data');
      return;
    }
    const name = mod.Stat.Name, value = mod.Value * scale;
    if (!['Enemy','Player'].includes(side)) {
      if (enemyMods.has(name) || playerMods.has(name)) unresolved.add('Unknown modifier target: ' + human(name));
      return;
    }
    if (side === 'Enemy' && name === 'ImmunityFrom' && value > 0) {
      immunities.add(bare(mod.LocalContext?.CombatStyle || 'All'));
    }
    if (name === 'FlatCombatStatValue' || name === 'PercentCombatStatValue') {
      const stat = bare(mod.LocalContext?.CombatStat || '');
      if (side === 'Player' && /^(Armour|)$/.test(stat) && (value < 0 || mod.FromContext || mod.Scaling)) {
        totals.Player.ArmourBroken = 1;
        if (carryKey) carryMods.set(carryKey,{name:'ArmourBroken',value:1});
      }
      if (side === 'Enemy' && /StrengthBonus|DamageBonus|SpellMaxHit|^$/.test(stat) &&
          (value > 0 || mod.FromContext || mod.Scaling)) unresolved.add('Enemy combat stat scaling');
      return;
    }
    const relevant = side === 'Enemy' ? enemyMods : side === 'Player' ? playerMods : null;
    if (!relevant?.has(name)) return;
    const raisesDamage = side === 'Enemy' || name.startsWith('PercentDamage');
    if (Number.isFinite(value) && !(raisesDamage ? value > 0 : value < 0) && !mod.FromContext && !mod.Scaling) return;
    if (!Number.isFinite(value) || mod.FromContext || mod.Scaling) {
      unresolved.add('Variable ' + human(name));
      return;
    }
    if (/FlatAutoEat|MaxHitpoints/.test(name)) {
      unresolved.add(human(name) + ' changes mid-fight');
      return;
    }
    const isEffectDamage = name === 'PercentDamageTaken' && bare(mod.Stat.StatsType) === 'CombatEffect';
    const id = isEffectDamage ? mod.LocalContext?.Effect || '' : null;
    if (side === 'Player' && carryKey) carryMods.set(carryKey,{name,value,id});
    if (side === 'Player' && isEffectDamage) {
      effectDamage.set(id, (effectDamage.get(id) || 0) + value);
    } else {
      totals[side][name] = (totals[side][name] || 0) + value;
    }
  }
  function addEffect(configured, side, source) {
    if (!configured) return;
    const type = bare(configured.Type);
    const id = configured.Data?.Effect;
    const key = [type, id, side, source].join('/');
    if (visited.has(key)) return;
    visited.add(key);
    if (type === 'EndOfTurnHealing') return;
    const effect = data(type + 'Effect', id);
    if (!effect) {
      unresolved.add(id ? human(id) : human(type));
      return;
    }
    const scale = type === 'Stacking' || type === 'DamageOverTime' ? effect.MaxStacks || 1 : type === 'RandomMagnitude'
      ? Math.max(effect.DefaultMaxStacks || 1, configured.Data?.Configuration?.MaxStacks || 1) : 1;
    for (const [index,mod] of (effect.Modifiers || []).entries()) addMod(mod,side,scale,[type,id,index,source].join('/'));
    if (side === 'Player' && (effect.DamagePerProc || effect.DamagePerTurn || type === 'Bleed')) {
      effects.set(key, {effect, source, id});
    }
    addEffect(effect.RemovalEffect, side, source);
  }
  function addModifiers(group, scale = 1) {
    if (Array.isArray(group)) group = {Component: group};
    for (const mod of group?.Global || []) {
      if (/AutoEat|Damage|MaxHit|Resistance|Protection|Armour/.test(mod.StatGroup) && mod.Value) unresolved.add(human(mod.StatGroup));
    }
    for (const mod of group?.Component || []) addMod(mod, mod.LocalContext?.Component?.Component, scale);
    for (const row of group?.CombatEffect || []) {
      if (row.Chance <= 0) continue;
      const source = row.Character?.Component;
      if (!['Player', 'Enemy'].includes(source) || !['Self', 'Target'].includes(row.Modifier?.AppliesTo)) {
        unresolved.add('Effect target');
        continue;
      }
      const side = row.Modifier.AppliesTo === 'Self' ? source : source === 'Enemy' ? 'Player' : 'Enemy';
      const type = bare(row.Modifier.Trigger?.Type || '');
      const event = row.Modifier.Trigger?.Data?.Type || '';
      if (side === 'Player' && /FoodEaten|OnDeath/.test(type + '/' + event) &&
          bare(row.Modifier.Effect?.Type || '') !== 'EndOfTurnDamage') unresolved.add('Unmodeled effect triggered by food or death');
      if (!row.Modifier.Effect) unresolved.add('Missing combat effect data');
      addEffect(row.Modifier.Effect, side, source);
    }
  }

  if (!stats?.maxHits?.length) unresolved.add('Missing enemy stats');
  for (const id of new Set([...(enemy.data.Passives || []), ...(area?.data.Passives || [])])) {
    const passive = data('CombatPassive', id);
    if (passive) addModifiers(passive.Modifiers);
    else unresolved.add(human(id));
  }
  if (area?.data.Effect) addModifiers(area.data.Effect.Modifiers, area.data.Effect.Magnitude ?? 1);

  const special = (enemy.data.Attacks || []).filter(attack => attack.Chance > 0);
  const choices = special.reduce((sum, attack) => sum + attack.Chance, 0) < 1
    ? [{Attack: 'MelvorBase:Normal'}, ...special] : special;
  for (const choice of choices) {
    const attack = data('Attack', choice.Attack);
    if (!attack?.Hits?.length) {
      unresolved.add('Missing attack data');
      continue;
    }
    for (const row of [...(attack.PreHitEffects || []), ...(attack.OnHitEffects || [])]) {
      if (row.Chance <= 0) continue;
      if (!row.Effect || !['Self','Target'].includes(row.AppliesTo)) unresolved.add('Missing attack effect data');
      else addEffect(row.Effect, row.AppliesTo === 'Self' ? 'Enemy' : 'Player', 'Enemy');
    }
    attacks.push(attack);
  }
  return {enemy,stats,totals,attacks,effects:[...effects.values()],effectDamage,carryMods,unresolved,immunities};
}

function idlePoolEnvelope(encounters) {
  const mods = new Map();
  let damageDealt = 0;
  for (const encounter of encounters) {
    damageDealt = Math.max(damageDealt,encounter.totals.Enemy.PercentDamageDealt || 0);
    for (const [key,mod] of encounter.carryMods) {
      if (!mods.has(key) || Math.abs(mods.get(key).value)<Math.abs(mod.value)) mods.set(key,mod);
    }
  }
  return {mods,damageDealt};
}

function idleEvaluate(encounter, profile, hp = profile.hp, carry = null) {
  const {stats, totals, attacks, effects, effectDamage} = encounter;
  const unresolved = new Set(encounter.unresolved);
  const blocked = new Set();
  if (encounter.immunities.has(profile.style) || encounter.immunities.has('All')) {
    const alternatives = ['Melee','Ranged','Magic'].filter(style=>!encounter.immunities.has(style));
    blocked.add('Immune to '+profile.style+' attacks.'+
      (!encounter.immunities.has('All') && alternatives.length ? ' Use '+alternatives.join(' or ')+'.' : ''));
  }
  if (encounter.enemy.data.PauseOnSpawn) blocked.add('Fight pauses when the enemy spawns');
  const threshold = idleRoundEven(hp * profile.threshold);
  if (!stats?.maxHits?.length) return {threshold,unresolved,blocked};
  const {data} = idleData();
  const player = {...totals.Player}, effectVulnerability = new Map(effectDamage);
  for (const [key,mod] of carry?.mods || []) {
    const extra = mod.value-(encounter.carryMods.get(key)?.value || 0);
    if (mod.id == null) player[mod.name] = (player[mod.name] || 0)+extra;
    else effectVulnerability.set(mod.id,(effectVulnerability.get(mod.id) || 0)+extra);
  }
  const e = name => totals.Enemy[name] || 0;
  const p = name => player[name] || 0;
  const armour = p('ArmourBroken') ? 0 : profile.armour;
  const power = Math.max(1, Math.trunc((stats.powerRating + e('FlatPowerRating')) * (1 + e('PercentPowerRating'))));
  const protection = Math.max(0, Math.floor((profile.protection + p('FlatProtectionRating')) * (1 + p('PercentProtectionRating'))));
  const damage = [];
  let needsMaxHit = false;
  let canBreakArmour = false;
  for (const stance of stats.maxHits.filter(stance => stance.weight !== 0)) {
    const triangle = data('CombatTriangleBonus', profile.style + 'Vs' + stance.style);
    const triangleResistance = triangle?.Bonuses?.Component
      ?.find(mod => mod.Stat?.Name === 'ResistanceCombatTriangle')?.Value || 0;
    const resistance = idleClamp(idleClamp(
      (protection / (power + protection) + p('FlatResistance') + profile.resistance / 100) * (1 + p('PercentResistance')), .7
    ) * (1 + triangleResistance + p('ResistanceCombatTriangle')), 1);
    const maxHit = Math.max(1, Math.floor(stance.maxHit * (1 + e('PercentMaxHit')) + e('FlatMaxHit')));
    const reduce = (raw, bonus, reduction, remainingArmour, damageDealt = e('PercentDamageDealt')) => Math.trunc(Math.max(1, raw * (1 + damageDealt) *
      (1 + p('PercentDamageTaken') + profile.vulnerability / 100 + p('PercentDamageTakenFrom') + bonus) *
      (1 - reduction) - remainingArmour));
    function roll(row, owner, directDamage) {
      const type = bare(row?.Formula?.Type || '');
      const config = row?.Formula?.Data || {};
      if (type === 'Fixed' && Number.isFinite(config.Damage)) return config.Damage;
      const scale = config.Percent;
      if (Number.isFinite(scale) && type === 'DamageDealt' && Number.isFinite(directDamage)) return Math.trunc(directDamage * scale);
      if (Number.isFinite(scale) && ['NormalDamage', 'MaxHit', 'CurrentHitpoints', 'MaxHitpoints'].includes(type)) {
        const hitpoints = /Hitpoints$/.test(type);
        const bound = owner === 'Enemy' ? (hitpoints ? stats.hitpoints : maxHit) : (hitpoints ? hp : profile.maxHit);
        if (bound != null) return Math.ceil(bound * scale);
        if (owner === 'Player') {
          needsMaxHit = true;
          return 0;
        }
      }
      unresolved.add('Damage formula: ' + (type ? human(type) : 'missing'));
      return 0;
    }
    let maxDirect = 0;
    for (const attack of attacks) {
      for (const hit of attack.Hits) {
        if (!(hit.Count > 0)) continue;
        let raw = hit.Damage.reduce((sum, row) => sum + roll(row, row.Character === 'Attacker' ? 'Enemy' : 'Player'), 0);
        if (e('FlatCriticalHitChance')) raw = Math.trunc(raw * (1.5 + e('FlatCriticalHitMultiplier')));
        const hitDamage = raw > 0 ? reduce(raw, p('PercentDamageTakenFromAttacks'), resistance, armour) : 0;
        damage.push({value: hitDamage, style: stance.style});
        if (armour > 0 && hitDamage >= armour) canBreakArmour = true;
        maxDirect = Math.max(maxDirect, hitDamage);
      }
    }
    for (const {effect, source, id} of effects) {
      const row = effect.DamagePerProc || effect.DamagePerTurn;
      const owner = row?.Character === 'Target' ? 'Player' : source;
      const raw = Math.max(1, row ? roll(row, owner, maxDirect) : Math.ceil(maxDirect * effect.PercentDamageDealtPerProc)) * (effect.MaxStacks || 1);
      const bonus = (effectVulnerability.get(id) || 0) + (effectVulnerability.get('') || 0);
      // A timed effect can tick during respawn, when its source has no target resistance stats.
      const sourceBonus = source === 'Player' ? 0 : effect.DamagePerTurn ? e('PercentDamageDealt') : carry?.damageDealt ?? e('PercentDamageDealt');
      const damageBound = reduce(raw, bonus, 0, 0, sourceBonus);
      damage.push({value: damageBound, style: stance.style});
    }
  }
  // The game removes armour after an attack deals at least that much damage through it.
  // Later hits and effect ticks then get no armour reduction.
  if (canBreakArmour) {
    return {...idleEvaluate(encounter, {...profile, armour: 0}, hp, carry), canBreakArmour};
  }
  const worst = damage.reduce((max, hit) => !max || hit.value > max.value ? hit : max, null);
  if (!worst) unresolved.add('No modeled damage events');
  if (!Number.isFinite(worst?.value)) unresolved.add('Invalid damage bound');
  return {worst,threshold,unresolved,blocked,needsMaxHit,fits:Boolean(worst && worst.value<=threshold &&
    !unresolved.size && !blocked.size && !needsMaxHit)};
}

function idlePage(params) {
  const {areas} = idleData();
  const tiers = idleAutoEatRates(), styles = ['Melee', 'Ranged', 'Magic'];
  const enemies = byType.get('Enemy') || [];
  const slayerPools = idleSlayerPools(areas);
  const masters = slayerPools.map(pool=>pool.node);
  const all = 'All Monsters', slayer = 'Slayer Masters';
  const groups = ['Combat Areas', 'Slayer Zones', slayer, 'Dark Areas', 'Standard Dungeons', all, 'Quest Encounters'];
  const legacyGroups = new Map([['slayer areas', 'Slayer Zones'], ['dungeons', 'Standard Dungeons']]);
  const category = params.get('group')?.toLowerCase();
  const group = groups.find(name => name.toLowerCase() === category) || legacyGroups.get(category) || '';
  const statuses = {'':'Any result',fit:'Can idle',exceeds:'Above limit',blocked:'Blocked',
    maxhit:'Max hit needed',review:'Unavailable'};
  const value = (key, fallback, min, max) => {
    const raw = params.get(key);
    return raw && Number.isFinite(Number(raw)) ? Math.max(min, Math.min(max, Number(raw))) : fallback;
  };
  const hp = Math.round(value('hp', 100, 1, 1000000)), tier = Math.round(value('tier', 1, 1, 3));
  const bonus = value('eat', 0, -35, 15), protection = Math.round(value('protection', 0, 0, 1000000));
  const armour = Math.round(value('armour', 0, 0, 1000000)), resistance = value('resistance', 0, -100, 70);
  const vulnerability = value('damage', 0, 0, 1000);
  const maxHit = value('maxhit','',1,1000000);
  const style = styles.includes(params.get('style')) ? params.get('style') : 'Melee';
  const status = params.get('show')!=='review'&&Object.hasOwn(statuses,params.get('show')) ? params.get('show') : '';
  const query = (params.get('q') || '').trim().slice(0, 80);
  const locationsFor = group => areas.filter(area => !area.placeholder && (!group || group === all || area.category === group));
  const locationOptions = (group, selected) => [
    moneyOption('', group === slayer ? 'All Slayer Masters' : 'All locations', selected),
    ...(group === slayer ? masters : [...locationsFor(group).map(area => area.node), ...(!group ? masters : [])])
      .map(node => moneyOption(node.id, node.name, selected))
  ].join('');
  const numberField = (name, label, selectedValue, min, max, step = 1) => '<label>' + label +
    ' <input name="' + name + '" type="number" min="' + min + '" max="' + max + '" step="' + step + '" value="' +
    selectedValue + '"' + (name === 'hp' ? ' required' : '') + '></label>';
  const manualFromURL=['hp','tier','style','eat','protection','armour','resistance','damage','maxhit'].some(name=>params.has(name));
  main.innerHTML = '<h1>Can I Idle?</h1><p>Check a fight against your Auto Eat threshold with unlimited equipped food.</p>' +
    '<details data-idle-save'+(manualFromURL?'':' open')+'><summary>Save</summary>'+wikiSaveControls()+'</details><p id="idle-save-setup" role="status"></p>'+
    '<form id="idle-profile"><details data-idle-manual'+(manualFromURL?' open':'')+'><summary>Manual</summary><fieldset data-idle-character'+(manualFromURL?'':' disabled')+'><legend>Your character</legend><div class="idle-fields">' +
    numberField('hp', 'Max HP', hp, 1, 1000000) + numberField('protection', 'Protection rating', protection, 0, 1000000) +
    numberField('armour', 'Armour', armour, 0, 1000000) + numberField('maxhit','Max hit needed',maxHit,1,1000000) +
    '<label>Auto Eat <select name="tier">' +
    tiers.slice(1).map((rate, i) => moneyOption(i + 1, (i + 1) + ' (' + Math.round(rate * 100) + '%)', tier)).join('') +
    '</select></label><label>Combat style <select name="style">' + styles.map(name => moneyOption(name, name, style)).join('') + '</select></label></div>' +
    '<details' + (bonus || resistance || vulnerability ? ' open' : '') + '><summary>Advanced stats</summary><div class="idle-fields">' +
    numberField('eat', 'Auto Eat bonus (percentage points)', bonus, -35, 15, .1) +
    numberField('resistance', 'Flat resistance (%)', resistance, -100, 70, .1) +
    numberField('damage', 'Extra damage taken (%)', vulnerability, 0, 1000, .1) +
    '</div><p>Protection rating is handled separately from flat resistance.</p></details></fieldset></details>' +
    '<fieldset><legend>Encounters</legend><div class="idle-fields"><label>Category <select name="group">' +
    moneyOption('', 'Overview', group) + groups.map(name => moneyOption(name, name, group)).join('') + '</select></label><label>Location or master <select name="target">' +
    locationOptions(group, params.get('target') || '') + '</select></label><label>Find a monster or area <input type="search" name="q" maxlength="80" value="' + escape(query) +
    '"></label><label>Result <select name="show">' + Object.entries(statuses).filter(([key])=>key!=='review')
      .map(([key, label]) => moneyOption(key, label, status)).join('') +
    '</select></label></div></fieldset></form>' +
    '<p id="idle-threshold" aria-live="polite">Calculating Auto Eat threshold…</p><p>Start above the Auto Eat threshold with enough equipped food to keep healing above it. ' +
    'The check assumes your selected setup stays available and covers hits, armour breaks and damaging effects. Keep any ammo, runes or other supplies your setup needs.</p>' +
    '<p>Group results include an upper bound for effects that can carry between fights. Toxic Bog also uses your max hit to calculate poison you can apply to yourself.</p>' +
    '<p>Open a result with a disclosure arrow to see its reason.</p><div id="idle-results"><p>Calculating encounters…</p></div>';

  const form = main.querySelector('#idle-profile');
  const results = main.querySelector('#idle-results');
  const threshold = main.querySelector('#idle-threshold');
  const manual=form.querySelector('[data-idle-manual]'), manualFields=form.querySelector('[data-idle-character]');
  const savePane=main.querySelector('[data-idle-save]');
  const statKeys=['hp','tier','style','eat','protection','armour','resistance','damage','maxhit'];
  let loadedSave=null, loadedBuild=null, autoValues=null, savedLimit='';
  const message=main.querySelector('#idle-save-setup');
  const outline = document.getElementById('article-outline');
  const encounters = new Map();
  const locations = new Map(), coverage = new Map();
  for (const area of areas) {
    const info = {missing:area.incomplete};
    coverage.set(area.node.key,info);
    for (const id of area.enemies) {
      const node = publicNode('Enemy',id);
      if (!node) {
        info.missing = true;
        continue;
      }
      if (!locations.has(node.id)) locations.set(node.id, []);
      locations.get(node.id).push(area.node);
      const encounter = idleEncounter(node,area.node);
      encounters.set(node.key+'/'+area.node.key,encounter);
    }
  }
  const resultKey = ({result}) => result.blocked?.size ? 'blocked' : result.unresolved.size ? 'review' :
    result.needsMaxHit ? 'maxhit' : result.fits ? 'fit' : 'exceeds';
  const resultReasons = (result, name = '') => [...(result.blocked || []),...result.unresolved]
    .map(reason=>name ? name + ' — ' + reason : reason)
    .concat(result.needsMaxHit ? ['Enter the highest Max Hit shown in combat with this setup to include self-inflicted damage.'] : []);
  const badge = (key, reasons = []) => {
    const label = '<span class="idle-result idle-' + key + '">' + statuses[key] + '</span>';
    return reasons.length ? '<details class="idle-reason"><summary>'+label+'</summary><ul>'+
      reasons.map(reason=>'<li>'+escape(reason)+'</li>').join('')+'</ul></details>' : label;
  };
  const damageCell = hit => {
    if (!Number.isFinite(hit?.value)) return '—';
    const src = imageSource(idleData().data('CombatStyle', hit.style)?.Icon);
    const style = escape(hit.style || '');
    const image = src ? '<img class="icon" src="' + src + '" alt="' + style + '" title="' + style + '">' : '';
    return sortValue('<span class="idle-damage">' + image + number(hit.value) + '</span>', hit.value, true);
  };

  let urlTimer, lastProfile;
  function renderResults(updateUrl = false) {
    const automatic=!manual.open, savedBuild=automatic?loadedBuild:null;
    const filters=Object.fromEntries(['group','target','show','q'].map(name=>[name,form.elements.namedItem(name).value]));
    const selectedStats=automatic?autoValues:Object.fromEntries(statKeys.map(name=>[name,form.elements.namedItem(name).value]));
    if(automatic&&!selectedStats){
      clearTimeout(urlTimer);lastProfile=undefined;
      threshold.textContent=loadedSave?'The save does not contain a usable combat setup.':'Import a save to calculate your setup, or select Manual.';
      results.innerHTML='';
      if(outline)outline.innerHTML='';
      return;
    }
    const fields={...selectedStats,...filters};
    const signature = JSON.stringify([automatic,fields]);
    const valid = form.checkValidity();
    if (valid && signature === lastProfile) return;
    lastProfile = valid ? signature : undefined;
    clearTimeout(urlTimer);
    if (!valid) {
      threshold.textContent = 'Enter valid character stats to see the results.';
      results.innerHTML = '';
      if (outline) outline.innerHTML = '';
      return;
    }
    const profile = {
      hp: Number(fields.hp), threshold: idleClamp(tiers[Number(fields.tier)] + Number(fields.eat) / 100, .5),
      style: fields.style, protection: Number(fields.protection), armour: Number(fields.armour),
      resistance: Number(fields.resistance), vulnerability: Number(fields.damage),
      maxHit: fields.maxhit === '' ? null : Number(fields.maxhit)
    };
    const {group, target: selected, show: status} = fields;
    const query = fields.q.trim().toLowerCase();
    const urlParams = Object.fromEntries(Object.entries(automatic?filters:fields).filter(([, val]) => val !== '' && val !== '0'));
    if (updateUrl) {
      const nextHash = route('idle', urlParams);
      urlTimer = setTimeout(() => {
        if (form.isConnected && location.hash !== nextHash) history.replaceState(history.state, '', nextHash);
      }, 200);
    }
    const thresholdText = 'Auto Eat triggers at ' + number(idleRoundEven(profile.hp * profile.threshold)) + ' HP.';
    if (threshold.textContent !== thresholdText) threshold.textContent = thresholdText;
    const seen = new Map();
    const encounterFor = (node,area) => {
      const key = node.key+'/'+(area?.key || '');
      if (!encounters.has(key)) encounters.set(key,idleEncounter(node,area));
      return encounters.get(key);
    };
    const evaluate = (encounter, carry=null) => {
      const exact=savedBuild?{...profile,protection:savedBuild.protection(encounter.enemy.data.DamageType),
        resistance:savedBuild.resistance*100,vulnerability:Math.max(0,savedBuild.defenceMod*100),
        threshold:Math.min(.5,savedBuild.threshold)}:profile;
      const result=idleEvaluate(encounter,exact,exact.hp,carry);
      if(savedBuild&&savedLimit)result.unresolved.add(savedLimit);
      return result;
    };
    const check = (node,area) => {
      const key = node.key+'/'+(area?.key || '');
      if (!seen.has(key)) {
        const encounter = encounterFor(node,area), result = evaluate(encounter);
        const info = coverage.get(area?.key);
        if (info?.missing) result.unresolved.add('Incomplete encounter data');
        seen.set(key,{node,area,result});
      }
      return seen.get(key);
    };
    const summarize = (rows,missing) => {
      const encounters = rows.map(row=>encounterFor(row.node,row.area));
      const envelope = idlePoolEnvelope(encounters);
      const evaluated = encounters.map(encounter=>({name:encounter.enemy.name,result:evaluate(encounter,envelope)}));
      const keys = evaluated.map(resultKey);
      const reasons = new Set(evaluated.flatMap(({result,name})=>resultReasons(result,name)));
      if (missing || !rows.length || rows.some(({result})=>result.unresolved.has('Incomplete encounter data'))) {
        reasons.add('Incomplete encounter data');
        keys.push('review');
      }
      const key = ['blocked','review','maxhit','exceeds'].find(key=>keys.includes(key)) || 'fit';
      const worst = evaluated.reduce((max,{result:{worst:hit}})=>hit && (!max || hit.value>max.value) ? hit : max,null);
      return {key,reasons:[...reasons],worst};
    };
    const matches = ({node, area}) => !query || [node.name, area?.name].some(name => name?.toLowerCase().includes(query));
    const visible = row => !status || resultKey(row) === status;
    const empty = '<p>No encounters match these filters.</p>';
    const sectionId = name => 'idle-' + name.toLowerCase().replaceAll(' ', '-');
    const monsterTable = rows => rows.length ? table(['Monster','Location','Max damage/event','Result'], rows.map(row => [
      link(row.node,true), row.area ? link(row.area,true) : '—',
      damageCell(['fit','exceeds'].includes(resultKey(row)) ? row.result.worst : null),
      badge(resultKey(row),resultReasons(row.result))
    ]), true) : empty;
    const areaRows = area => area.enemies.map(id => publicNode('Enemy',id)).filter(Boolean).map(node => check(node,area.node));
    function renderSlayer() {
      const pools = slayerPools.filter(({node})=>!selected || node.id===selected).map(pool=>{
        const rows = pool.targets.map(target=>({...check(target.node,target.area),weight:target.weight}));
        const nameMatches = Boolean(query && pool.node.name.toLowerCase().includes(query));
        return {...pool,rows,...summarize(rows,pool.missing),nameMatches};
      }).filter(pool=>!query || pool.nameMatches || pool.rows.some(matches));
      const shown = pools.filter(pool=>selected || !status || pool.key===status);
      const summary = shown.length ? table(['Slayer Master','Requirements','Possible Targets','Max damage/event','Auto Slayer'],
        shown.map(({node,targets,key,reasons,worst})=>[
          '<a class="row-link" href="' + escape(route('idle',{...urlParams,group:slayer,target:node.id})) + '">' +
            icon(node) + escape(node.name) + '</a>',
          requirements(node), numericCell(targets.length),damageCell(['fit','exceeds'].includes(key) ? worst : null),badge(key,reasons)
        ]),true) : empty;
      const focused = selected && pools[0];
      let details = '';
      if (focused) {
        const byArea = new Map();
        for (const row of focused.rows.filter(row=>(focused.nameMatches || matches(row)) && visible(row))) {
          if (!byArea.has(row.area)) byArea.set(row.area,[]);
          byArea.get(row.area).push(row);
        }
        details = '<h3>' + escape(focused.node.name) + ' task pool</h3>' +
          '<p>Base task chances are shown before personal blocks. Each row checks repeated fights against that target in its assigned area.</p>' +
          (byArea.size ? [...byArea].map(([area,rows])=>{
            const access = entityV2Requirements(area);
            return '<h4>' + link(area,true) + '</h4>' +
              (access==='—' ? '' : '<div class="wiki-note">Area access ' + access + '</div>') +
              table(['Task Target','Task Chance','Max damage/event','Result'],rows.map(row=>[
                link(row.node,true),lootChanceCell(row.weight/focused.rolls),
                damageCell(['fit','exceeds'].includes(resultKey(row)) ? row.result.worst : null),badge(resultKey(row),resultReasons(row.result))
              ]),true);
          }).join('') : empty);
      }
      return wikiSection(sectionId(slayer),slayer,summary+details);
    }
    function renderCategory(name) {
      if (name === slayer) return renderSlayer();
      if (name === all) {
        // A monster found in several places uses its most restrictive matching location.
        const risk = row => ['blocked','review','maxhit'].includes(resultKey(row)) ? Infinity : row.result.worst?.value ?? Infinity;
        const rows = enemies.map(node => {
          const areas = locations.get(node.id) || [null];
          return areas.filter(area => !selected || area?.id === selected).map(area => check(node,area))
            .filter(matches).reduce((worst,row) => !worst || risk(row)>risk(worst) ? row : worst,null);
        }).filter(row => row && visible(row));
        return wikiSection(sectionId(name),name,monsterTable(rows));
      }
      const categoryAreas = locationsFor(name);
      const collections = categoryAreas.map(area => ({node: area.node,areas:[area],missing:coverage.get(area.node.key).missing}));
      const ranked = collections.filter(({node}) => !selected || node.id === selected).map(({node,areas,missing}) => {
        const rows = areas.flatMap(areaRows);
        const nameMatches = Boolean(query && node.name.toLowerCase().includes(query));
        return {node,rows,nameMatches,...summarize(rows,missing)};
      }).filter(row => !query || row.nameMatches || row.rows.some(matches));
      const summaries = ranked.filter(row => !status || row.key === status);
      const summary = summaries.length ? table(['Location','Max damage/event','Result'],
        summaries.map(({node,key,reasons,worst}) => {
          const target = '<a class="row-link" href="' + escape(route('idle', {...urlParams, group: name, target: node.id})) +
            '">' + icon(node) + escape(node.name) + '</a>';
          return [target,damageCell(['fit','exceeds'].includes(key) ? worst : null),badge(key,reasons)];
        }),true) : empty;
      const details = group && (selected || ranked.length) ? '<h3>Monster results</h3>' + monsterTable(
        [...new Set(ranked.flatMap(row => row.rows.filter(monster => (row.nameMatches || matches(monster)) && visible(monster))))]
      ) : '';
      return wikiSection(sectionId(name),name,summary+details);
    }
    const activeGroups = group ? [group] : groups;
    results.innerHTML = activeGroups.map(renderCategory).join('');
    if (outline) outline.innerHTML = '<h3>On This Page</h3>' + activeGroups.map(name => {
      const id = sectionId(name);
      return '<a href="#' + id + '" data-outline="' + id + '">' + escape(name) + '</a>';
    }).join('');
  }

  let frame, activeGroup = group;
  const groupInput = form.elements.namedItem('group');
  const targetInput = form.elements.namedItem('target');
  function syncLocation() {
    if (groupInput.value === activeGroup) return;
    activeGroup = groupInput.value;
    targetInput.innerHTML = locationOptions(activeGroup, '');
  }
  function selectLocation() {
    if (groupInput.value || !targetInput.value) return;
    const id = targetInput.value;
    groupInput.value = areas.find(area => area.node.id === id)?.category || slayer;
    activeGroup = groupInput.value;
    targetInput.innerHTML = locationOptions(activeGroup,id);
  }
  function update(updateUrl) {
    try {
      renderResults(updateUrl);
    } catch (error) {
      lastProfile = undefined;
      threshold.textContent = 'Could not calculate encounters.';
      results.innerHTML = '<p>Change a stat or filter to try the calculation again.</p>';
      if (outline) outline.innerHTML = '';
      console.error(error);
    }
  }
  function refresh(event) {
    if (event.target === targetInput) selectLocation();
    syncLocation();
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (form.isConnected) update(true);
    });
  }
  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
  form.addEventListener('submit', event => event.preventDefault());
  selectLocation();
  update(false);
  function syncMode(){
    manualFields.disabled=!manual.open;
    if(manual.open){
      message.textContent=loadedSave?'Using your manual character stats.':'';
    }else{
      message.textContent=loadedBuild?'Loaded your equipped combat setup. Protection is checked separately for each damage type.'+
        (savedLimit?' '+savedLimit:''):'';
    }
    lastProfile=undefined;
    update(false);
  }
  manual.addEventListener('toggle',()=>{if(manual.open)savePane.open=false;syncMode();});
  savePane.querySelector('summary').addEventListener('click',event=>{
    if(manual.open){event.preventDefault();manual.open=false;savePane.open=true;syncMode();}
  });
  wikiBindSaveControls(main, save=>{
    if(!form.isConnected||save===loadedSave)return;
    loadedSave=save;
    loadedBuild=autoValues=null;
    savedLimit='';
    if(!save){syncMode();return;}
    manual.open=false;
    savePane.open=true;
    const context=combatOwnedContext(save);
    const build=dropSavedCombatBuild(context);
    if(!build||build.invalid.length){syncMode();return;}
    loadedBuild=build;
    const minimum=idleRoundEven(build.hp*build.threshold), limit=build.hp*build.eatLimit;
    const sufficientFood=build.heal>0&&minimum>0&&Array.from({length:minimum},(_,i)=>{
      const hp=i+1;
      return hp+Math.max(1,Math.floor((limit-hp)/build.heal))*build.heal>minimum;
    }).every(Boolean);
    savedLimit=!sufficientFood?'Equipped food and Auto Eat could not be verified.':
      build.safetyUnknown.size||build.input.assumedStance||build.input.assumedPrayers?'Some combat stats or effects in this save could not be verified.':'';
    autoValues={hp:build.hp,tier:context.tier,style:build.style,armour:build.armour,
      protection:build.protection(namespaced('Normal')),eat:Math.min(15,Math.max(-35,Math.round((build.threshold-tiers[context.tier])*1000)/10)),
      resistance:Math.min(70,Math.max(-100,Math.round(build.resistance*1000)/10)),
      damage:Math.min(1000,Math.max(0,Math.round(build.defenceMod*1000)/10)),
      maxhit:Number.isFinite(build.max)&&!build.safetyUnknown.size?build.max:''};
    syncMode();
  });
}
