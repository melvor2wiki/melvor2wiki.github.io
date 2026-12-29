function combatStatsArt(path) {
  if (typeof path !== 'string') return '';
  const src = path.startsWith('Assets/') ? imageSource(path) : 'assets/combat-stat-icons/' + path + '.webp';
  return src ? '<img class="icon" alt="" src="' + src + '">' : '';
}

function combatStatsStatIcon(id) {
  const stance = id.match(/^(Stab|Slash|Crush|Block|Accurate|Powerful|LongRange|Offensive|Defensive)(?:Attack|Defence)Bonus$/)?.[1];
  if (stance) return combatStatsArt(stance);
  const artwork = {
    AttackInterval:'AttacksIcon', SpawnInterval:'TimeInterval_48',
    Armour:'Assets/Icons/Defence_64.png', ProtectionRating:'Assets/Icons/Defence_64.png',
    // The game's character_ward_label scene displays Assets/Items/WardingShield.png.
    Resistance:'Assets/Icons/Defence_64.png', MaximumWard:'WardingShield',
    WardDamage:'WardingShield', AreaEffectResistance:'Assets/Skills/Prayer/Protect.png',
    Light:'Assets/Items/GlowstoneRing.png', Darkness:'Assets/Icons/TimeOfDay/Night.png',
    Lifesteal:'Lifesteal', Healing:'HealSplat', Hitpoints:'Assets/Icons/Hitpoints.png',
    AutoEatThreshold:'Assets/Icons/Cooking.png', AutoEatEfficiency:'Assets/Icons/Cooking.png',
    FoodPreservationChance:'Assets/Icons/Cooking.png', AccuracyRating:'Accurate', HitChance:'Accurate',
    EvasionRating:'evasion_increase', MaxHit:'HitSplat', MinHit:'HitSplat', DamageDealt:'HitSplat',
    DamageTaken:'HitSplat', CriticalHitChance:'AttacksIcon', CriticalHitMultiplier:'AttacksIcon',
    PowerRating:'Assets/Icons/Strength.png', NormalDamage:'Assets/Icons/Combat.png',
    CombatLevel:'Assets/Icons/Combat.png', AttackReflect:'Assets/Icons/Defence_64.png',
    AttackDamageNegationChance:'Assets/Icons/Defence_64.png', AmmoPreservationChance:'Assets/Icons/Ranged.png',
    RuneCost:'Assets/Icons/Runecrafting.png', RunePreservationChance:'Assets/Icons/Runecrafting.png',
    PrayerCost:'Assets/Icons/Prayer.png', CostPreservationChance:'Assets/Icons/Prayer.png',
  };
  return combatStatsArt(artwork[id]);
}

function combatStatsNativeNodeIcon(node) {
  const id = bare(node.id);
  if (node.type === 'CombatStat') return combatStatsStatIcon(id);
  if (node.type === 'AttackStance') {
    return /^(Stab|Slash|Crush|Block|Accurate|Powerful|LongRange|Offensive|Defensive)$/.test(id) ? combatStatsArt(id) : '';
  }
  if (node.type === 'Attack') return combatStatsArt('AttacksIcon');
  if (node.type === 'CombatPassive' || node.type === 'EquipmentSetBonus') return combatStatsArt('modifiers');
  if (/Effect$/.test(node.type)) {
    if (node.image && !/missing_artwork|placeholder/i.test(node.image) && imageSource(node.image)) return '';
    if (node.type === 'EndOfTurnHealingEffect') return combatStatsArt('HealSplat');
    const artwork = {
      Sting:'Assets/Items/Stinger.png', StingImmunity:'Assets/Items/Stinger.png',
      Poison:'Assets/Items/PoisonousGland.png', PoisonImmunity:'Assets/Items/PoisonousGland.png',
      PoisonWeak:'Assets/Items/PoisonousGland.png', Bleed:'Assets/Items/BloodRune.png',
      BleedImmunity:'Assets/Items/BloodRune.png', BleedWeak:'Assets/Items/BloodRune.png',
      ScentOfBlood:'Assets/Items/BloodRune.png', BurnImmunity:'Assets/Icons/burn.png',
      StunImmunity:'Assets/Icons/stunned.png', Drowsy:'Assets/Icons/sleep.png',
      Slowed:'slowed', Haste:'TimeInterval_48', QuickStart:'TimeInterval_48', LifeDrain:'Lifesteal',
      Freeze:'Assets/Icons/WaterElement.png', FreezeImmunity:'Assets/Icons/WaterElement.png',
      Chilled:'Assets/Icons/WaterElement.png', Evasive:'evasion_increase',
      Accurate:'Accurate', Blind:'eye_closed', Blinded:'eye_closed', Guarded:'Block',
      Protected:'Assets/Skills/Prayer/Protect.png', ShamblingProtection:'Assets/Skills/Prayer/Protect.png',
    };
    return combatStatsArt(artwork[id]);
  }
  return '';
}

function combatStatsEffectsLink(id, label, artwork = '') {
  const href = id ? route('stats-effects', {id}) : '#/stats-effects';
  return '<a class="row-link" href="' + href + '">' + (id ? artwork || combatStatsStatIcon(id) : combatStatsArt('Assets/Icons/sleep.png')) +
    escape(label || 'Stats and Effects') + '</a>';
}

function combatStatsModifierId(modifier) {
  const name = modifier.Stat?.Name;
  if (!name) return /Combat|AutoEat/.test(modifier.StatGroup || '') ? modifier.StatGroup.replace(/^Global(?:Flat|Percent)?/, '') : '';
  const kind = bare(modifier.Stat.StatsType), scope = modifier.LocalContext || {};
  if (!/^(Character|CombatEffect|CombatAreas|MagicSpell|Prayer|Slayer|AttackStance|CombatStyle|Imbuement)$/.test(kind) &&
      bare(scope.Component?.Entity) !== 'Combat') return '';
  if (kind === 'CombatEffect' && name === 'AvoidanceChance') return '';
  if (scope.CombatStat) return bare(scope.CombatStat);
  return ({DisableLifesteal:'Lifesteal', EffectLifesteal:'Lifesteal',
    MaxHitCombatTriangle:'MaxHit', ResistanceCombatTriangle:'Resistance',
    MinHitBasedOnMaxHit:'MinHit', DoubleWardDamageChance:'WardDamage',
    DisableAreaEffect:'AreaEffectResistance'})[name] || name.replace(/^(Flat|Percent)(?=[A-Z])/, '');
}

function combatStatsTopicLink(id, label) {
  if (!id) return escape(label || '');
  const topic = combatStatsEffectsIndex().get(bare(id));
  const text = label || topic?.label || human(id);
  return topic ? combatStatsEffectsLink(topic.id, text, topic.definition ? icon(topic.definition) : '') : escape(text);
}

function combatStatsLinkedBonus(markup, modifier) {
  const stat = combatStatsModifierId(modifier), effect = bare(modifier.LocalContext?.Effect);
  if (!stat && !effect) return markup;
  const topics = combatStatsEffectsIndex();
  const primary = topics.has(stat) ? stat : topics.has(effect) ? effect : '';
  if (!primary) return markup;
  if (modifier.Stat?.Name) {
    const result = combatStatsModifier({modifier}, null, primary);
    const crossLink = effect && effect !== primary && topics.has(effect) ? ' (' + combatStatsTopicLink(effect) + ')' : '';
    return result + crossLink + (modifier.Condition ? ' · conditional' : '');
  }
  return markup.replace(/(<span class="bonus-line [^"]+">)([^<]+)/,
    (_, start, value) => start + combatStatsTopicLink(primary, value));
}

function combatStatsEffectsIndex() {
  if (combatStatsEffectsIndex.cache) return combatStatsEffectsIndex.cache;
  const topics = new Map(), own = new Map(), references = new Map(), effectDefinitions = new Map();
  const effectTypes = /^(?:DamageOverTime|Stun|TurnCounting|Bleed|EndOfTurnDamage|EndOfTurnHealing|RandomMagnitude|Stacking|AttackCharging|AttackCounting)Effect$/;
  const modifierNames = {
    AttackReflect: 'Attack Damage Reflect', AttackInterval: 'Turn Interval', DamageTaken: 'Damage Taken',
    CriticalHitMultiplier: 'Critical Damage Multiplier', CriticalHitChance: 'Critical Hit Chance',
    MaxHitCombatTriangle: 'Max Hit', ResistanceCombatTriangle: 'Resistance',
    MinHitBasedOnMaxHit: 'Min Hit', DoubleWardDamageChance: 'Ward Damage',
    DisableAreaEffect: 'Area Effect Resistance', DisableLifesteal: 'Lifesteal', EffectLifesteal: 'Lifesteal',
  };
  const statDefinitions = new Map((byType.get('CombatStat') || []).map(node => [bare(node.id), node]));
  function topic(id, group, label, definition) {
    if (!topics.has(id)) topics.set(id, {id, group, label, definition, sources: new Map()});
    return topics.get(id);
  }
  function stat(id, label) {
    const definition = statDefinitions.get(id);
    return topic(id, 'Stats', definition?.name || label || modifierNames[id] || human(id), definition);
  }
  function add(node, entry, datum) {
    if (!own.has(node.key)) own.set(node.key, []);
    own.get(node.key).push({entry, ...datum});
  }
  function effect(id) {
    return effectDefinitions.get(namespaced(id));
  }
  function reference(node, type, id, chance, condition, context) {
    const target = publicNode(type, id);
    if (!target || target === node) return;
    if (!references.has(node.key)) references.set(node.key, []);
    references.get(node.key).push({target, chance, condition, context});
  }
  for (const node of all) {
    if (!effectTypes.test(node.type)) continue;
    const entry = topic(bare(node.id), 'Effects', node.name, node);
    (entry.variants ||= []).push(node);
    effectDefinitions.set(node.id, entry);
  }
  for (const id of statDefinitions.keys()) stat(id);
  for (const node of all) {
    if (/Recipe$|^(MasteryGuildTask|ItemUpgrade)$/.test(node.type)) continue;
    function visit(value, path = [], parent = null, context = {}) {
      if (!value || typeof value !== 'object') return;
      if (Array.isArray(value)) {
        value.forEach((row, index) => visit(row, [...path, index], value, context));
        return;
      }
      const field = path.at(-1);
      const collection = path.at(-2);
      const condition = value.Condition ?? context.condition;
      const part = field === 'Effect' && /^(CombatArea|Dungeon)$/.test(node.type) && Number.isFinite(value.Magnitude)
        ? {...context, magnitude: value.Magnitude}
        : context;
      const local = {...part, condition};
      if (Number.isFinite(value.ItemCount)) local.setCount = value.ItemCount;
      if (value.Attack) reference(node, 'Attack', value.Attack, value.Chance, condition, local);
      if (value.AttackOverride) reference(node, 'Attack', value.AttackOverride, null, condition, local);
      for (const passive of value.Passives || []) {
        reference(node, 'CombatPassive', typeof passive === 'string' ? passive : passive.Passive, passive.Chance, condition, local);
      }
      const applied = value.Modifier?.Effect || (['OnHitEffects', 'PreHitEffects'].includes(collection) ? value.Effect : null);
      const change = applied || (field === 'RemovalEffect' ? value : null);
      const appliedTopic = change?.Data?.Effect && effect(change.Data.Effect);
      if (appliedTopic) {
        add(node, appliedTopic, {
          role: 'Applies', action: change, chance: value.Chance, target: value.Modifier?.AppliesTo || value.AppliesTo,
          actor: value.Character?.Component,
          timing: value.Modifier?.Trigger ? combatStatsTriggerLabel(value.Modifier.Trigger) :
            field === 'RemovalEffect' ? 'On removal' : collection === 'PreHitEffects' ? 'Before hit' : 'On hit',
          ...local,
        });
      }
      if (Number.isFinite(value.Value)) {
        const name = value.Stat?.Name;
        const kind = bare(value.Stat?.StatsType);
        const ctx = value.LocalContext;
        const relatedEffect = ctx?.Effect && effect(ctx.Effect);
        const normalized = combatStatsModifierId(value);
        if (name && (normalized || relatedEffect)) {
          const effectOnly = kind === 'CombatEffect' && name === 'AvoidanceChance';
          const entry = {role: 'Modifies', modifier: value, ...local};
          if (normalized) add(node, stat(normalized, modifierNames[name]), entry);
          if (relatedEffect) add(node, relatedEffect, {...entry, role: effectOnly ? 'Resists' : 'Modifies'});
        } else if (typeof value.Stat === 'string' && statDefinitions.has(bare(value.Stat))) {
          add(node, stat(bare(value.Stat)), {role: 'Base value', value: value.Value, ...local});
        } else if (['PowerRatings', 'ProtectionRatings'].includes(collection) && value.DamageType) {
          const id = collection === 'PowerRatings' ? 'PowerRating' : 'ProtectionRating';
          add(node, stat(id), {role: 'Base value', value: value.Value, damageType: value.DamageType, ...local});
        } else if (/Combat|AutoEat/.test(value.StatGroup || '')) {
          add(node, stat(normalized), {role: 'Modifies', modifier: value, ...local});
        }
      }
      if (/^(CombatArea|Dungeon)$/.test(node.type) && !path.length && value.Darkness > 0) {
        for (const id of ['Light', 'Darkness']) {
          add(node, stat(id), {role: 'Area mechanic', value: value.Darkness});
        }
      }
      if (field === 'Formula' && parent?.Character) {
        const scale = {NormalDamage:'NormalDamage', MaxHit:'MaxHit', MaxHitpoints:'Hitpoints', DamageDealt:'DamageDealt'}[bare(value.Type)];
        if (scale) add(node, stat(scale, scale === 'Hitpoints' ? 'Maximum Hitpoints' : null),
          {role: 'Scales with', detail: entityV2Damage(parent), ...local});
      }
      if (!path.length && node.type === 'CombatStyle') {
        const stats = [
          ['Hitpoints', value.MaxHitpointsLevel, 'Maximum Hitpoints'], ['MaximumWard', value.MaxWardStat],
          ['Armour', value.ArmourStat], ['Lifesteal', value.LifestealStat], ['AttackInterval', value.AttackIntervalStat],
        ];
        for (const [id, ref, label] of stats) {
          if (ref) add(node, stat(id, label), {role:'Uses', detail:escape(human(ref))});
        }
        for (const [id, rows] of [['AccuracyRating', value.AccuracyRatingLevels],
          ['EvasionRating', value.EvasionLevels], ['CombatLevel', value.CombatLevelRatios]]) {
          for (const row of rows || []) add(node, stat(id), {role:'Scales with',
            detail:escape(human(row.Level)) + ' level × ' + number(row.Ratio)});
        }
      }
      if (!path.length && node.type === 'AttackStance') {
        for (const [rating, ref] of [['AccuracyRating', value.AccuracyStat], ['EvasionRating', value.EvasionStat]]) {
          if (ref) {
            const bonus = stat(bare(ref));
            add(node, stat(rating), {role:'Scales with', detail:combatStatsEffectsLink(bonus.id, bonus.label)});
            add(node, bonus, {role:'Uses', detail:combatStatsEffectsLink(rating, human(rating))});
          }
        }
      }
      for (const [key, child] of Object.entries(value)) {
        visit(child, [...path, key], value, local);
      }
    }
    visit(node.data);
  }
  for (const node of all) {
    function collect(source, chain = [], seen = new Set([node.key])) {
      for (const datum of own.get(source.key) || []) {
        const {entry, ...row} = datum;
        if (!entry.sources.has(node.key)) entry.sources.set(node.key, {node, entries: new Map()});
        const rows = entry.sources.get(node.key).entries;
        rows.set(JSON.stringify([row, chain.map(link => [link.target.key, link.chance, link.condition, link.context])]),
          {...row, chain});
      }
      for (const next of references.get(source.key) || []) {
        if (!seen.has(next.target.key)) collect(next.target, [...chain, next], new Set([...seen, next.target.key]));
      }
    }
    if (own.has(node.key) || references.has(node.key)) collect(node);
  }
  combatStatsEffectsIndex.cache = topics;
  return topics;
}

function combatStatsTriggerLabel(trigger) {
  return ({
    OnFirstHit: 'On first hit', OnFirstAttackHit: 'If the first attack hits', WhenFirstHit: 'When first hit',
  })[trigger?.Data?.Type] || entityV2Trigger(trigger);
}

function combatStatsEntityInteractions(node) {
  const d = node.data;
  if (node.type === 'Attack') {
    const rows = [...(d.PreHitEffects || []).map(row => entityV2AppliedEffect(row, 'Before hit')),
      ...(d.OnHitEffects || []).map(row => entityV2AppliedEffect(row, 'On hit'))];
    return rows.length ? wikiSection('attack-effects', 'Effects', '<ul>' + rows.join('') + '</ul>') : '';
  }
  if (!['CombatArea', 'Dungeon'].includes(node.type)) return '';
  const darkness = d.Darkness > 0 ? '<p>' + combatStatsTopicLink('Darkness') + ' ' + number(d.Darkness) +
    ' · ' + combatStatsTopicLink('Light') + '</p>' : '';
  const modifiers = d.Effect?.Modifiers;
  const bonuses = modifiers ? wikiAllBonusText(modifiers, node) : '—';
  const effects = (modifiers?.CombatEffect || []).map(({Modifier:m, Chance, Character}) =>
    entityV2AppliedEffect({...m, Chance}, [human(Character?.Component), combatStatsTriggerLabel(m.Trigger)].filter(Boolean).join(' · ')));
  const passives = (d.Passives || []).map(id => publicNode('CombatPassive', id)).filter(Boolean).map(entityV2Passive).join('');
  const description = darkness + (bonuses !== '—' ? '<p>' + bonuses + '</p>' : '') +
    (effects.length ? '<ul>' + effects.join('') + '</ul>' : '') + passives;
  return description ? wikiSection('area-effects', 'Area Effects', description) : '';
}

function combatStatsSourceKind(node) {
  if (node.type === 'Item') {
    const cap = node.data.Capabilities;
    if (cap?.['MelvorBase:Food']) return 'Food';
    const slot = bare(cap?.['MelvorBase:Toolbelt']?.FitsInSlot);
    if (/Potion/.test(slot || '')) return 'Potion';
    return slot ? 'Toolbelt' : 'Equipment';
  }
  if (node.type === 'Enemy') return 'Monster';
  return typeName(node.type);
}

function combatStatsTopicSection(topic) {
  if (topic.group === 'Effects') {
    if (/DamageOverTime|Bleed|EndOfTurnDamage/.test(topic.definition.type)) return 'Damage effects';
    if (topic.definition.type === 'StunEffect') return 'Stuns';
    return topic.definition.data.IsPositive ? 'Beneficial effects' : 'Harmful effects';
  }
  const id = topic.id;
  if (/Light|Darkness|AreaEffect/.test(id)) return 'Areas';
  if (/Defence|Evasion|Resistance|Protection|Ward|Armour|DamageTaken|Negation|Hitpoints|Immunity/.test(id)) return 'Defence';
  if (/Hit|Damage|Accuracy|AttackBonus|StrengthBonus|PowerRating|AttackReflect|AttackInterval/.test(id)) return 'Offence';
  if (/Lifesteal|Healing|AutoEat/.test(id)) return 'Healing';
  return 'Other combat stats';
}

function combatStatsSourceLink(node) {
  if (publicLinkable(node)) return link(node, true);
  return icon(node) + escape(node.name);
}

function combatStatsDescription(topic) {
  const descriptions = {
    Light: 'Offsets Darkness in Dark Areas. Compare the area’s Darkness with the Light available from your equipment, toolbelt and food.',
    Darkness: 'A property of Dark Areas. Light offsets it. The table includes baseline Darkness and sources that modify Darkness.',
    Lifesteal: 'Restores hitpoints from damage dealt. A bonus with a named effect, such as Bleed Lifesteal, applies to damage from that effect.',
    Armour: 'Absorbs damage while it holds. Armour can break during a fight.',
    Hitpoints: 'Sets how much damage a combatant can survive and how much health percentage-based effects refer to.',
    MaximumWard: 'Sets how much Ward a combatant can have. Ward absorbs incoming hits while active.',
    PowerRating: 'Opposes the defender’s Protection Rating for the matching damage type.',
    ProtectionRating: 'Reduces incoming damage based on the attacker’s Power Rating and the attack’s damage type.',
    Resistance: 'Reduces incoming damage. Some modifiers only apply to a specified effect or combat matchup.',
    AccuracyRating: 'Helps an attack land against the defender’s evasion.',
    EvasionRating: 'Makes incoming attacks more likely to miss. The applicable defence depends on the incoming attack.',
    AttackInterval: 'Time between turns. Base times and modifiers are shown separately.',
    MaxHit: 'The upper damage roll for a normal hit before the target’s mitigation.',
    MinHit: 'The lower damage roll for a normal hit. Some bonuses set it as a share of max hit.',
    CriticalHitChance: 'The chance an eligible hit deals critical damage.',
    CriticalHitMultiplier: 'Changes the damage multiplier of a critical hit.',
    AreaEffectResistance: 'Stops the specified area effect where the modifier applies. Area Darkness is listed separately.',
    NormalDamage: 'Damage calculated from the source’s normal hit. The table identifies special attacks that use it in their damage formula.',
  };
  if (topic.group === 'Effects' && topic.definition) {
    if (topic.variants.every(node => Number.isFinite(node.data.ProcCount))) {
      const rows = topic.variants.map(node => {
        const data = node.data;
        const damage = data.DamagePerProc ? entityV2Damage(data.DamagePerProc) :
          number(data.PercentDamageDealtPerProc * 100) + '% of the damage dealt by the triggering hit';
        return [node.type === 'BleedEffect' ? 'Hit-based bleed' : 'Damage over time', damage,
          numericCell(data.ProcCount), numericCell(data.ProcInterval / 1000, ' s'), numericCell(data.MaxStacks)];
      });
      return wikiSection('effect-mechanics', 'How it works',
        '<p>' + escape(topic.label) + ' deals damage in ticks. The source determines when it is applied.</p>' +
        table(['Variant', 'Damage per tick', 'Ticks', 'Time between ticks', 'Max stacks'], rows));
    }
    const {type, id} = topic.definition;
    return '<p>' + entityV2Effect({Type: type.replace(/Effect$/, ''), Data: {Effect: id}}, 0, false) + '.</p>';
  }
  const description = descriptions[topic.id] || (topic.definition?.data.Category
    ? 'Combat stat in the ' + human(topic.definition.data.Category) + ' category. See the sources below for its values and modifiers.' : '');
  return description ? '<p>' + escape(description) + '</p>' : '';
}

function combatStatsModifier(row, source, linkedId) {
  const modifier = row.modifier;
  const name = modifier.Stat?.Name;
  if (!name) return wikiAllBonusText(modifier, source);
  const ctx = modifier.LocalContext || {};
  const targetStat = publicNode('CombatStat', ctx.CombatStat);
  const effectName = ctx.Effect && !ctx.Effect.startsWith('Placeholder:') ? human(ctx.Effect) + ' ' : '';
  const percent = /Percent|Chance/.test(name) || targetStat?.data.IsPercent ||
    /^(MinHitBasedOnMaxHit|EffectLifesteal|MaxHitCombatTriangle|ResistanceCombatTriangle)$/.test(name);
  const interval = !percent && /Interval/.test(name);
  const amount = modifier.Value;
  const label = {
    AvoidanceChance:'chance to ignore ' + effectName.trim(), EffectLifesteal:effectName + 'Lifesteal',
    PercentDamageTaken:effectName + 'damage taken', MinHitBasedOnMaxHit:'of max hit as min hit',
    MaxHitCombatTriangle:'max hit in this matchup', ResistanceCombatTriangle:'resistance in this matchup',
    FlatAttackInterval:'turn interval', PercentAttackInterval:'turn interval',
  }[name] || targetStat?.name || human(name.replace(/^(Flat|Percent)(?=[A-Z])/, ''));
  const scope = ['CombatStyle','AttackStance','DamageType','Element','Spell','Prayer','Rune','Area','Category','DamageEffect']
    .map(key => ctx[key]).filter(value => typeof value === 'string' && !value.startsWith('Placeholder:')).map(human);
  const suffix = scope.length ? ' (' + scope.join(' · ') + ')' : '';
  if (name === 'DisableLifesteal') return (linkedId ? combatStatsTopicLink(linkedId, 'Disables lifesteal') : 'Disables lifesteal') + escape(suffix);
  const sign = amount > 0 ? '+' : '';
  const formatted = sign + number(percent ? amount * 100 : interval ? amount / 1000 : amount) + (percent ? '%' : interval ? ' s' : '');
  const good = /Interval|DamageTaken|Cost$/.test(name) ? amount <= 0 : amount >= 0;
  return '<span class="bonus-line ' + (good ? 'buff' : 'debuff') + '">' + escape(formatted + ' ') +
    (linkedId ? combatStatsTopicLink(linkedId, label) : escape(label)) + escape(suffix) + '</span>';
}

function combatStatsEntryText(row, source, topic) {
  const percent = value => number(value * 100) + '%';
  const conditionText = condition => {
    if (Array.isArray(condition)) return condition.map(conditionText).filter(Boolean).join('<br>');
    if (!condition?.Type) return '';
    const data = condition.Data || {};
    const type = bare(condition.Type);
    if (type === 'CharacterUsingCombatStyle') return 'Combat style: ' + escape(human(data.Style));
    if (type === 'CharacterUsingStance') return 'Stance: ' + escape(human(data.Stance));
    if (type === 'FightingSlayerTask') return 'On a Slayer task';
    if (type === 'CombatInArea') return 'In ' + escape(human(data.Area || data.Category));
    if (type === 'PrayerActive') return data.Prayer ? 'With ' + escape(human(data.Prayer)) + ' active' : 'With any prayer active';
    if (type === 'UsingSpell') return 'When casting ' + escape(human(data.Spell));
    return wikiTaskCondition(condition, source);
  };
  let result = row.detail || '';
  if (row.action) {
    const chance = row.chance ?? 1;
    const stacks = row.action.Data?.Configuration?.StacksToAdd;
    const turns = row.action.Data?.Configuration?.Turns;
    const target = row.target === 'Self' ? 'self' : row.target === 'Target' ? 'target' : '';
    const actor = row.actor === 'Enemy' && source.type !== 'Enemy' ? 'Enemy: ' :
      row.actor === 'Player' && source.type === 'CombatArea' ? 'Player: ' : '';
    result = actor + escape(row.timing) + ' · ' + (chance === 1 ? 'Applies' : percent(chance) + ' chance to apply') +
      (target ? ' to ' + target : '') + (stacks ? ' · ' + number(stacks) + (stacks === 1 ? ' stack' : ' stacks') : '') +
      (turns ? ' · ' + number(turns) + (turns === 1 ? ' turn' : ' turns') : '');
    if (topic.variants?.length > 1) result += bare(row.action.Type) === 'Bleed' ? ' · Hit-based bleed' : ' · Damage over time';
  }
  if (row.modifier) {
    result = combatStatsModifier(row, source);
    if (row.modifier.Stat?.Name) result = wikiAttachBonusScope(result, row.modifier, source);
  }
  if (Number.isFinite(row.value)) {
    const value = topic.id === 'AttackInterval' ? number(row.value / 1000) + ' s' :
      topic.definition?.data.IsPercent ? percent(row.value) : number(row.value);
    result = escape(value) + (row.damageType ? ' · ' + escape(human(row.damageType)) : '');
    if (row.role === 'Area mechanic') result += ' Darkness';
  }
  const conditions = [...new Set([row.condition, ...row.chain.map(via => via.condition)].map(conditionText).filter(Boolean))];
  const through = row.chain.map(({target, chance}) =>
    combatStatsSourceLink(target) + (Number.isFinite(chance) ? ' (' + percent(chance) + ' attack chance)' : '')).join(' → ');
  if (through) result += '<br><small>Via ' + through + '</small>';
  if (row.setCount) result += '<br><small>' + number(row.setCount) + ' equipped set pieces</small>';
  if (row.setCount && source.type === 'EquipmentSetBonus') {
    result += '<br><small>' + (source.data.Items || []).map(id => publicNode('Item', id))
      .filter(Boolean).map(combatStatsSourceLink).join(' · ') + '</small>';
  }
  if (row.magnitude != null && row.magnitude !== 1) result += '<br><small>Area effect multiplier ×' + number(row.magnitude) + '</small>';
  if (conditions.length) result += '<br><small>' + conditions.join('<br>') + '</small>';
  return result;
}

// Classify a source according to the acting side, not the effect's target.
// An abstract attack, passive or effect may be used by both sides; infer its
// owners from the existing reference chains, rather than its display name.
function combatStatsDirectSourceSides(node, row) {
  const actor = row.actor || row.modifier?.Character?.Component || row.modifier?.LocalContext?.Component?.Component;
  if (node.type === 'Enemy') return ['Enemy'];
  if (/^(CombatArea|Dungeon)$/.test(node.type)) {
    return actor === 'Player' || actor === 'Enemy' ? [actor] : ['Player', 'Enemy'];
  }
  if (/^(Item|EquipmentSetBonus|Prayer|Pet|MagicSpell|Imbuement|ShopPurchase|MasteryGuildBonus|MasteryGuildRank|AgilityObstacle|AgilityCourse|AstrologyNode|AstrologyStarNode|AstrologyConstellation|HuntingJournalBonus|ElementalBonus|RareBonusesEvent|Quest|FiremakingEvent|FiremakingBonfire)$/.test(node.type)) return ['Player'];
  return null;
}

function combatStatsSourceSides(node, row, topic) {
  const direct = combatStatsDirectSourceSides(node, row);
  if (direct) return direct;
  const sides = new Set();
  const add = (origin, entry) => {
    const side = combatStatsDirectSourceSides(origin, entry);
    if (side) side.forEach(value => sides.add(value));
  };
  // Match a reference to this definition in an actual source's chain.
  for (const {node: origin, entries} of topic.sources.values()) {
    if (origin === node) continue;
    for (const entry of entries.values()) {
      if (entry.chain.some(link => link.target.key === node.key)) add(origin, entry);
    }
  }
  // Effect definitions themselves express a mechanic, not an actual owner.
  // Use native effect applications where available to attribute them.
  if (/Effect$/.test(node.type)) {
    const effectTopic = combatStatsEffectsIndex().get(bare(node.id));
    for (const {node: origin, entries} of effectTopic?.sources.values() || []) {
      for (const entry of entries.values()) {
        if (entry.role === 'Applies') add(origin, entry);
      }
    }
  }
  if (sides.size) return [...sides];
  const actor = row.actor || row.modifier?.Character?.Component;
  if (actor === 'Player' || actor === 'Enemy') return [actor];
  // Preserve unattributed and common combat definitions without presenting
  // them as exclusive player or enemy evidence.
  return ['Player', 'Enemy'];
}

function combatStatsSplitSources(topic, filter = () => true) {
  const result = {Player: [], Enemy: []};
  const sources = [...topic.sources.values()].sort((a,b) => collator.compare(a.node.name,b.node.name));
  for (const {node, entries} of sources) {
    const grouped = {Player: [], Enemy: []};
    for (const row of entries.values()) {
      if (!filter(row)) continue;
      const sides = combatStatsSourceSides(node, row, topic);
      for (const side of sides) grouped[side].push({row, shared: sides.length > 1});
    }
    for (const side of ['Player', 'Enemy']) {
      if (grouped[side].length) result[side].push({node, entries: grouped[side]});
    }
  }
  return result;
}

function combatStatsSourceTable(topic, sources, compact = false) {
  if (!sources.length) return '<p>No sources are recorded for this side in the current game data.</p>';
  const rows = sources.map(({node, entries}) => compact ? [
    combatStatsSourceLink(node), escape(combatStatsSourceKind(node)),
    escape([...new Set(entries.map(({row}) => row.role))].join(' / ')) +
      (entries.some(({shared}) => shared) ? '<br><small>Shared or unattributed mechanic</small>' : ''),
  ] : [
    combatStatsSourceLink(node), escape(combatStatsSourceKind(node)), requirements(node),
    entries.map(({row, shared}) => '<div data-combat-reference-role="' + escape(row.role) + '"><strong>' +
      escape(row.role) + '</strong> · ' + combatStatsEntryText(row, node, topic) +
      (shared ? '<br><small>Shared or unattributed mechanic</small>' : '') + '</div>').join(''),
  ]);
  return table(compact ? ['Source','Type','Interaction'] : ['Source','Type','Requirements','Effect or value'], rows, true);
}

// Also expose verified origins from the original game-data record.
function combatStatsEffectSourceSection(node) {
  if(!/Effect$/.test(node.type))return null;
  const topic=combatStatsEffectsIndex().get(bare(node.id));
  if(topic?.group!=='Effects'||!topic.variants?.includes(node))return null;
  const multiple=topic.variants.length>1;
  const split = combatStatsSplitSources(topic, row => {
    if (!multiple) return true;
    // Bleed has two distinct native records with the same ID.
    const type = bare(row.action?.Type || '');
    return type === node.type || type + 'Effect' === node.type;
  });
  const detail = '<p>' + combatStatsEffectsLink(topic.id, multiple ?
    'See combined effect data, shared modifiers and sources' : 'See values, requirements and sources') + '</p>';
  const body = ['Player', 'Enemy'].map(side => '<h3>' + side + ' Sources</h3>' +
    combatStatsSourceTable(topic, split[side], true)).join('');
  return {id:'combat-effect-sources',title:'Sources',body:body+detail};
}

function combatStatsEffectsPage(params) {
  const topics = combatStatsEffectsIndex();
  const topic = topics.get(params.get('id'));
  if (!topic) {
    const groups = ['Offence', 'Defence', 'Healing', 'Areas', 'Other combat stats', 'Damage effects', 'Stuns', 'Beneficial effects', 'Harmful effects'].map(group => {
      const entries = [...topics.values()].filter(entry => combatStatsTopicSection(entry) === group).sort((a,b) => collator.compare(a.label,b.label));
      return wikiSection('combat-ref-' + group.toLowerCase().replaceAll(' ', '-'), group, table(['Name', 'Sources'], entries.map(entry => [
        combatStatsEffectsLink(entry.id, entry.label, entry.definition ? icon(entry.definition) : ''),
        numericCell(entry.sources.size),
      ]), true));
    }).join('');
    main.innerHTML = '<h1>Stats and Effects</h1><p>Find equipment, consumables, prayers, monsters and other sources by the combat stat or effect they use.</p>' +
      '<div class="combat-reference-controls"><label>Find a stat or effect <input type="search" data-combat-reference-query></label></div>' +
      '<p data-combat-reference-empty hidden>No stats or effects match.</p>' + groups;
    const filter = main.querySelector('[data-combat-reference-query]');
    filter.addEventListener('input', () => {
      const query = filter.value.trim().toLowerCase();
      let found = false;
      for (const section of main.querySelectorAll('[id^="combat-ref-"]')) {
        const rows = [...section.querySelectorAll('tbody tr')];
        for (const row of rows) row.hidden = !row.cells[0].textContent.toLowerCase().includes(query);
        section.hidden = rows.every(row => row.hidden);
        found ||= !section.hidden;
      }
      main.querySelector('[data-combat-reference-empty]').hidden = found;
    });
    return;
  }
  const split = combatStatsSplitSources(topic);
  main.innerHTML = '<h1>' + ((topic.definition ? icon(topic.definition) : '') || combatStatsStatIcon(topic.id)) + escape(topic.label) + '</h1><p>' +
    combatStatsEffectsLink(null, 'Stats and Effects') + '</p>' + combatStatsDescription(topic) +
    '<div id="effect-sources">' + ['Player', 'Enemy'].map(side =>
      wikiSection('effect-sources-' + side.toLowerCase(), side + ' Sources', combatStatsSourceTable(topic, split[side]))).join('') + '</div>';
}
