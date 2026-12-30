function combatUtilitySlotIds(){return ['CombatUtility1','CombatUtility2'];}
function combatUtilityCap(item) {
  const cap=item?.data.Capabilities?.['MelvorBase:Toolbelt'];
  return cap?.FitsInSlot==='MelvorBase:CombatUtility'?cap:null;
}
function combatUtilityMode(item) {
  const cap=combatUtilityCap(item);
  if(!cap||!/^MeleeEvasionCharm$|^RangedEvasionCharm$|^MagicEvasionCharm$/.test(bare(item.id)))return false;
  const trigger=cap.ConsumesOn?.[0],d=trigger?.Data;
  const kind=bare(trigger?.Type), condition=d?.Conditions?.[0]?.Data;
  const mode=kind==='CharacterAttacked'&&condition?.Component?.Component==='Player'?'player':kind==='CharacterDefended'&&condition?.Component?.Entity==='MelvorBase:Combat'&&condition?.Component?.Component==='Enemy'?'enemy':null;
  return mode&&cap.ConsumesOn?.length===1&&d?.Component?.Entity==='MelvorBase:Combat'&&
    d.Component.Component==='Player'&&(d.Chance==null||d.Chance===1)&&
    ['Attack','WasHit','TotalAttackCount','TotalHitCount','TotalMissCount'].every(k=>d[k]==null)&&
    d.Conditions?.length===1&&bare(d.Conditions[0].Type)==='CharacterUsingCombatStyle'&&
    ['MelvorBase:Melee','MelvorBase:Ranged','MelvorBase:Magic'].includes(d.Conditions[0].Data?.Style)?mode:null;
}
function combatUtilitySupported(item) {return Boolean(combatUtilityMode(item));}
function combatUtilityActive(item,style) {
  return combatUtilitySupported(item)&&(combatUtilityMode(item)==='enemy'||combatUtilityCap(item).ConsumesOn[0].Data.Conditions[0].Data.Style===style);
}

function combatEquipmentSets(equipment) {
  if (!combatEquipmentSets.index) {
    const index=new Map();
    for (const set of byType.get('EquipmentSetBonus')||[]) {
      for (const id of set.data.Items) {
        if (!index.has(id)) index.set(id,[]);
        index.get(id).push(set);
      }
    }
    combatEquipmentSets.index=index;
  }
  return [...new Set(equipment.flatMap(item=>combatEquipmentSets.index.get(item.id)||[]))];
}

function combatStatModel(rows, levels) {
  const stats = new Map(), power = new Map(), protection = new Map();
  function add(map, key, value) { map.set(key,(map.get(key)||0)+value); }
  for (const row of rows.filter(Boolean)) {
    for (const x of row.Stats||[]) add(stats,x.Stat,x.Value);
    for (const x of row.PowerRatings||[]) add(power,x.DamageType,x.Value);
    for (const x of row.ProtectionRatings||[]) add(protection,x.DamageType,x.Value);
  }
  const stat = id => stats.get(namespaced(id))||0;
  const level = ratios => (ratios||[]).reduce((sum,x)=>sum+(levels[bare(x.Level)]||1)*x.Ratio,0);
  return {stats,stat,level,power,protection};
}

// A thrown weapon supplies its own stack, reserving the separate Ammo slot.
function combatWeaponUsesOwnAmmo(item) {
  const caps=item?.data.Capabilities;
  const equipment=caps?.['MelvorBase:Equipment'], required=caps?.['MelvorBase:Weapon']?.RequiredAmmoType;
  return !!(equipment?.CanEquipQuantity&&equipment.AmmoType&&
    equipment.OccupiesSlots?.includes('MelvorBase:Ammo')&&[].concat(required||[]).includes(equipment.AmmoType));
}

function combatPlannerBuild(input) {
  const equipment = input.equipment.map(item=>item.data.Capabilities['MelvorBase:Equipment']);
  const weapon = input.weapon?.data.Capabilities['MelvorBase:Weapon'];
  const stance = input.stance?.data;
  const style = publicNode('CombatStyle',stance?.CombatStyle)?.data;
  const unsupported = new Set(), safetyUnknown = new Set(), invalid = [];
  const partial = (note,affectsSafety=true) => {
    unsupported.add(note);
    if (affectsSafety) safetyUnknown.add(note);
  };
  if (!weapon || !style) return {invalid:['Select a weapon and one of its stances.']};
  const ammo = combatWeaponUsesOwnAmmo(input.weapon)?input.weapon:
    input.equipment.find(item=>item.data.Capabilities['MelvorBase:Equipment'].Type==='MelvorBase:Ammo');
  const ammoId=ammo?.data.Capabilities['MelvorBase:Equipment'].AmmoType;
  const ammoRule=weapon.RequiredAmmoType;
  if (ammoRule && ![].concat(ammoRule).includes(ammoId)) invalid.push('Equip the ammunition this weapon requires.');
  if (style.UsesSpells && !input.spell) invalid.push('Select a spell for this magic stance.');
  const weaponCap=input.weapon.data.Capabilities['MelvorBase:Equipment'];
  if (weaponCap.OccupiesSlots?.some(slot=>input.slots.has(slot))) invalid.push('Remove the item occupying a slot reserved by the weapon.');
  const base=combatStatModel([...equipment.map(e=>e.Stats),style.UsesSpells?input.spell?.data.Stats:null],input.levels);
  const activeSets=combatEquipmentSets(input.equipment).flatMap(set=>{
    const count=new Set(input.equipment.filter(item=>set.data.Items.includes(item.id)).map(item=>item.id)).size;
    return (set.data.Bonuses||[]).filter(tier=>tier.ItemCount<=count)
      .map(tier=>({label:set.name,bonuses:tier.Modifiers}));
  });
  const prayers=[input.prayer,input.prayer2].filter(Boolean);
  if (prayers.length===2&&prayers[0]===prayers[1]) invalid.push('Choose a different prayer for the second slot.');
  const prayerCost=prayers.reduce((sum,prayer)=>sum+prayer.data.Cost.Quantity,0);
  const food=input.food?.data.Capabilities?.['MelvorBase:Food'];
  const utilities=(input.utilities||[]).filter(Boolean);
  if(new Set(utilities.map(item=>item.id)).size!==utilities.length)invalid.push('Choose different utility items.');
  const activeUtilities=utilities.filter(item=>combatUtilityActive(item,stance.CombatStyle));
  for(const item of utilities)if(!combatUtilitySupported(item))partial(item.name+' has unmodeled utility consumption');
  const enemyUtilities=utilities.filter(item=>combatUtilityMode(item)==='enemy');
  const enemyEvasion=new Map();
  for(const item of enemyUtilities){
    const cap=combatUtilityCap(item),style=cap.ConsumesOn[0].Data.Conditions[0].Data.Style;
    const mods=cap.Bonuses?.Component||[];
    if(mods.length!==1||cap.Bonuses?.Global?.length||cap.Bonuses?.CombatEffect?.length||mods[0].Stat?.Name!=='PercentEvasionRating'||mods[0].LocalContext?.CombatStyle!==style||mods[0].Condition||mods[0].Scaling||mods[0].FromContext){partial(item.name+' has unmodeled evasion');continue;}
    enemyEvasion.set(style,(enemyEvasion.get(style)||0)+mods[0].Value);
  }
  const sources=[
    ...utilities.filter(item=>combatUtilityMode(item)==='player').map(item=>({label:item.name,bonuses:combatUtilityCap(item).Bonuses})),
    ...input.equipment.map((item,i)=>({label:item.name,bonuses:equipment[i].Bonuses})),
    {label:input.stance.name,bonuses:stance.Bonuses}, ...prayers.map(prayer=>({label:prayer.name,bonuses:prayer.data.Bonuses})),
    {label:input.food?.name,bonuses:food?.Bonuses?.Modifiers},...activeSets,...(input.passives||[])
  ];
  const flatStats=new Map(), percentStats=new Map(), mods=new Map(), scoped=new Map(), xpMods=new Map(), areaEvasion=[];
  let chaining=null;
  const other = new Set(['RunePreservationChance','PercentRewardCurrency','PercentRerollCost','PercentBlockCost','PercentExtensionCost','AmmoPreservationChance','CostPreservationChance','FlatPrayerCost','FoodPreservationChance']);
  const levelMods={};
  const supported=new Set(['FlatAccuracyRating','PercentAccuracyRating','FlatMaxHit','PercentMaxHit','FlatMinHit','PercentMinHit',
    'FlatAttackInterval','PercentAttackInterval','PercentDamageDealt','PercentDamageTaken','FlatMaxHitpoints','PercentMaxHitpoints',
    'FlatEvasionRating','PercentEvasionRating','MinHitBasedOnMaxHit','FlatProtectionRating','PercentProtectionRating',
    'FlatPowerRating','PercentPowerRating','FlatResistance','FlatSpawnInterval','PercentSpawnInterval','FlatHealing','PercentHealing','GlobalPercentXpGained','GlobalFlatAutoEatEfficiency','GlobalFlatAutoEatThreshold','GlobalFlatAutoEatLimit']);
  if(input.simulateCrits){
    supported.add('FlatCriticalHitChance');
    supported.add('FlatCriticalHitMultiplier');
  }
  if(input.simulateDarkness){
    supported.add('PercentDarkness');
    supported.add('FlatDarkness');
    supported.add('FlatLight');
  }
  for (const {label,bonuses} of sources.filter(x=>x.bonuses)) {
    for (const effect of bonuses.CombatEffect||[]) {
      const condition=effect.Condition?.Data, mod=effect.Modifier, data=mod?.Effect?.Data, id=bare(data?.Effect||'');
      const kind=bare(effect.Condition?.Type||'');
      if (kind==='CharacterUsingCombatStyle'&&condition.Style!==stance.CombatStyle) continue;
      if (kind==='CharacterUsingStance'&&condition.Stance!==input.stance.id) continue;
      if (effect.Chance<=0) continue;
      if (mod?.AppliesTo==='Self'&&/^(Melee|Magic|Ranged)Chaining$/.test(id)&&
          mod.Trigger?.Data?.Type==='OnHit'&&effect.Chance===1&&!effect.Scaling) {
        const def=idleData().data('AttackChargingEffect',id);
        if (def&&!chaining) {
          const amount=name=>def.Modifiers.find(m=>m.Stat?.Name===name)?.Value||0;
          chaining={hits:def.StacksRequired,gain:data.Configuration?.StacksToAdd??def.DefaultStacksToAdd,
            accuracy:amount('PercentAccuracyRating'),min:amount('MinHitBasedOnMaxHit'),removeOnMiss:def.RemoveOnMiss};
          continue;
        }
      }
      if (effect.Character?.Component==='Player'&&mod?.AppliesTo==='Self'&&['Safety','Protected'].includes(id)) continue;
      partial(label+' has a combat effect',!(effect.Character?.Component==='Player'&&mod?.AppliesTo==='Target'&&
        ['ArmourDent','Ensnared'].includes(id)));
    }
    const components=Array.isArray(bonuses.Component)?bonuses.Component:[];
    const globals=Array.isArray(bonuses.Global)?bonuses.Global:[];
    for (const m of [...components,...globals]) {
      const name=m.Stat?.Name||m.StatGroup, scope=m.LocalContext||{};
      if (scope.CombatStyle && scope.CombatStyle!==stance.CombatStyle) continue;
      if (scope.AttackStance && scope.AttackStance!==input.stance.id) continue;
      const entity=bare(scope.Component?.Entity||''), component=bare(scope.Component?.Component||'');
      const combatSkills=['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer'];
      // Model keeps charging the full base rune cost. An unconditional
      // negative flat rune cost cannot increase the supply needed.
      if(input.conservativeRuneCost&&name==='FlatRuneCost'&&m.Value<0&&scope.Rune&&
        entity==='Combat'&&component==='MagicSpells'&&!m.Condition&&!m.Scaling&&!m.FromContext&&
        Object.entries(scope).every(([key,value])=>value==null||['Component','Spell','Element','Rune'].includes(key)))continue;
      // A modifier scoped exclusively to post-kill loot or potion preservation
      // cannot alter attack/damage/XP in a training simulation. Keep unknown
      // conditional modifiers strict, and keep economic/drop models unchanged.
      if (input.trainingXPOnly && m.Value>=0 && !m.Condition && !m.Scaling && !m.FromContext) {
        const statsType=bare(m.Stat?.StatsType||'');
        if (statsType==='CombatLoot' && name==='BuriableDoublingChance' && entity==='Combat' && component==='Loot') continue;
        if (statsType==='Toolbelt' && name==='PreservationChance' && scope.SlotCategory===namespaced('Potion') && !entity) continue;
      }
      if (other.has(name)) continue;
      if (name==='AttackDamageNegationChance' && m.Value>=0) continue;
      if (name==='PercentXPGained' && component==='Experience') {
        if (combatSkills.includes(entity) && !m.Condition && !m.Scaling && !m.FromContext) {
          xpMods.set(entity,(xpMods.get(entity)||0)+m.Value);
        } else if (combatSkills.includes(entity)) partial(label+' has conditional XP',false);
        continue;
      }
      if (entity && entity!=='Combat' && !combatSkills.includes(entity)) continue;
      if (component==='Enemy' && name==='PercentEvasionRating' && bare(m.Condition?.Type||'')==='CombatInArea' && !m.Scaling && !m.FromContext) {
        areaEvasion.push(m);
        continue;
      }
      if (component==='Enemy') { partial(label+' modifies the enemy'); continue; }
      if (name==='FlatCombatLevel' && scope.CombatLevel && !m.Condition && !m.Scaling && !m.FromContext) {
        const id=bare(scope.CombatLevel);
        levelMods[id]=(levelMods[id]||0)+m.Value;
        continue;
      }
      if (scope.DamageType && /^(?:Flat|Percent)(?:Protection|Power)Rating$/.test(name) && !m.Condition && !m.Scaling && !m.FromContext) {
        const key=name+'/'+scope.DamageType;
        scoped.set(key,(scoped.get(key)||0)+m.Value);
        continue;
      }
      const unhandled=Object.entries(scope).some(([k,v])=>v!=null&&!['Component','CombatStyle','AttackStance','CombatStat'].includes(k));
      if (m.Condition || m.Scaling || m.FromContext || unhandled) { partial(label+' has a conditional modifier'); continue; }
      let bucket=mods, key=name;
      if (name==='FlatCombatStatValue'||name==='PercentCombatStatValue') {
        bucket=name==='FlatCombatStatValue'?flatStats:percentStats;
        key=scope.CombatStat;
      } else if (!supported.has(name)) { partial(label+' has an unmodeled modifier'); continue; }
      if (key) bucket.set(key,(bucket.get(key)||0)+m.Value);
    }
  }
  if (weaponCap.Attacks?.length||input.spell?.data.AttackOverride) partial('Player special attacks');
  if (input.imbuement) partial(input.imbuement.name+' combat effect');
  if (input.equipment.some((item,i)=>equipment[i].ConsumesOn?.length&&equipment[i].Type!=='MelvorBase:Ammo')) partial('Equipment charge use');
  if (base.stat('MaximumWard')>0) partial('Player ward');
  const v=id=>mods.get(id)||0;
  const rating=id=>(base.stat(id)+(flatStats.get(namespaced(id))||0))*(1+(percentStats.get(namespaced(id))||0));
  const levelFor=id=>(input.levels[id]??1)+(levelMods[id]||0);
  const levelsFor=ratios=>(ratios||[]).reduce((sum,x)=>sum+levelFor(bare(x.Level))*x.Ratio,0);
  const formula=style.MaxHitFormula.Data, level=levelsFor(formula.Levels);
  const raw=bare(style.MaxHitFormula.Type)==='StrengthBonus'
    ? 22+level+(level+17)*rating(formula.StrengthBonusStat)/64
    : rating(formula.MaxHitStat)*(1+rating(formula.DamageBonusStat))*(1+(level+1)/200);
  const element=style.UsesSpells?input.spell?.data.Element:weapon.Elements?.[0];
  if (weapon.Elements?.length>1 && !style.UsesSpells) partial('Weapon has multiple elements');
  const xp = Object.fromEntries(stance.ExperienceGain.map(x=>{
    const id=bare(x.Component.Entity);
    return [id,x.ExperiencePerDamage*(1+v('GlobalPercentXpGained')+(xpMods.get(id)||0))];
  }));
  const modifiedRating=(value,name,type)=>Math.max(0,Math.floor((value+v('Flat'+name)+(scoped.get('Flat'+name+'/'+type)||0))*
    (1+v('Percent'+name)+(scoped.get('Percent'+name+'/'+type)||0))));
  const maximum=(elementBonus=0,triangle=0)=>Math.max(1,Math.floor((Math.floor(raw)*(1+v('PercentMaxHit')+elementBonus)+v('FlatMaxHit'))*(1+triangle)));
  const prayerXp=hit=>prayers.length&&hit>0?Math.sqrt(3+.2*hit*prayerCost)*(1+v('GlobalPercentXpGained')+(xpMods.get('Prayer')||0)):0;
  const minimum=(max,bonus=0)=>Math.min(max,Math.max(1,Math.floor(1+v('FlatMinHit')+max*(v('MinHitBasedOnMaxHit')+bonus))));
  function accuracy(bonus) {
    return Math.max(1,Math.floor(Math.floor((levelsFor(style.AccuracyRatingLevels)+9)*(64+rating(stance.AccuracyStat)))*
      (1+v('PercentAccuracyRating')+bonus)+v('FlatAccuracyRating')));
  }
  return {invalid,unsupported,safetyUnknown,activeSets,input,xp,chaining,prayerXp,style:bare(stance.CombatStyle),type:weapon.DamageType,element,
    maximum,minimum,max:maximum(),min:minimum(maximum()),resistance:v('FlatResistance'),areaEvasion,
    slayerMultiplier:1+v('GlobalPercentXpGained')+(xpMods.get('Slayer')||0),
    accuracy:accuracy(0), accuracyWithChain:accuracy(chaining?.accuracy||0),
    spawn:Math.max(.25,Math.floor(3000*(1+v('PercentSpawnInterval'))+v('FlatSpawnInterval'))/1000),
    interval:Math.max(.25,Math.floor((rating(style.AttackIntervalStat)||3000)*(1+v('PercentAttackInterval'))+v('FlatAttackInterval'))/1000),
    ensnaredInterval:Math.max(.25,Math.floor((rating(style.AttackIntervalStat)||3000)*(1+v('PercentAttackInterval')+.1)+v('FlatAttackInterval'))/1000),
    hp:Math.max(1,Math.floor(levelFor('Hitpoints')*10*(1+v('PercentMaxHitpoints'))+v('FlatMaxHitpoints'))),
    armour:Math.max(0,Math.floor(rating('Armour'))),power:Math.max(1,modifiedRating(base.power.get(weapon.DamageType)||0,'PowerRating',weapon.DamageType)),
    protection:type=>modifiedRating(base.protection.get(type)||0,'ProtectionRating',type),
    evasion:incoming=>Math.max(1,Math.floor(Math.floor((levelsFor(publicNode('CombatStyle',incoming.CombatStyle).data.EvasionLevels)+9)*
      (64+rating(incoming.EvasionStat)))*(1+v('PercentEvasionRating')+(enemyEvasion.get(incoming.CombatStyle)||0))+v('FlatEvasionRating'))),
    doubleWardChance:v('DoubleWardDamageChance'),defenceMod:v('PercentDamageTaken'),offenceMod:v('PercentDamageDealt'),
    critChance:input.simulateCrits?idleClamp(v('FlatCriticalHitChance'),1):0,
    critMultiplier:Math.max(1,1.5+v('FlatCriticalHitMultiplier')),
    visibility:areaDarkness=>input.simulateDarkness?
      combatDarknessFactor(areaDarkness,v('PercentDarkness'),v('FlatDarkness'),v('FlatLight')):1,
    threshold:input.tier?idleClamp(idleAutoEatRates()[input.tier]+v('GlobalFlatAutoEatThreshold'),1):0,
    eatLimit:idleClamp(1+v('GlobalFlatAutoEatLimit'),1),
    heal:input.tier&&food?Math.max(1,Math.floor(Math.max(1,Math.floor(food.BaseHealing*(1+v('PercentHealing'))+v('FlatHealing')))*(1+(input.tier-1)*.05+v('GlobalFlatAutoEatEfficiency')))):0,
    activeUtilities,utilityConsumptionUnknown:enemyUtilities.length>0,ammo:ammoRule&&ammoId?ammo:null,
    runes:style.UsesSpells?input.spell?.data.RuneCosts||[]:[]
  };
}

function combatHitProbability(accuracy,evasion) {
  return accuracy>=evasion ? 1-evasion/(2*accuracy) : accuracy/(2*evasion);
}

function combatDarknessFactor(areaDarkness,percent,flat,light) {
  return 1-.05*idleClamp(Math.trunc(areaDarkness*(1+percent)+flat-light),20);
}

function combatRandom(seed) {
  return () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
}

function combatPlannerLoot(target) {
  const cache=combatPlannerLoot.cache ||= new WeakMap();
  if (cache.has(target)) return cache.get(target);
  const d=target.data.Drops || {}, drops=new Map();
  let gp=0, loot=0;
  const record=(row,weight,fixed=false)=>{
    const p=drops.get(row.Item)||{units:0,miss:1};
    const quantity=moneyAverage(row);
    p.units+=quantity*weight;
    if(fixed) p.miss*=1-weight;
    drops.set(row.Item,p);
    loot+=moneyQuote(row.Item)*quantity*weight;
  };
  for (const row of d.FixedCurrencies||[]) if (bare(row.Currency)==='GoldPieces') gp+=moneyAverage(row);
  for (const row of d.FixedItems||[]) record(row,1,true);
  for (const {Chance=1,Table=[]} of d.ItemTables||[]) {
    const weights=new Map(), total=Table.reduce((sum,x)=>sum+(x.Weight||0),0);
    if (!(total>0)) continue;
    for (const row of Table) {
      const weight=Chance*(row.Weight||0)/total;
      record(row,weight);
      const low=row.MinQuantity??row.Quantity??1, high=row.MaxQuantity??low;
      weights.set(row.Item,(weights.get(row.Item)||0)+weight*(low>0?1:high/(high+1)));
    }
    for (const [id,p] of weights) drops.get(id).miss*=1-idleClamp(p,1);
  }
  const reward={gp,loot,drops};
  cache.set(target,reward);
  return reward;
}

function combatFightEncounter(target,area) {
  const cache=combatFightEncounter.cache ||= new Map();
  const key=target.key+'/'+(area?.key||'');
  if (!cache.has(key)) cache.set(key,idleEncounter(target,area));
  return cache.get(key);
}

function combatBreakableArmourHits(hp,min,max,factor,armour,critChance=0,critMultiplier=1) {
  const spread=max-min+1;
  const samples=Math.min(spread,128);
  let armoured=0, exposed=0;
  for(let i=0;i<samples;i++){
    const roll=min+Math.floor((i+.5)*spread/samples);
    const normal=roll*factor, critical=Math.floor(roll*critMultiplier)*factor;
    armoured+=(1-critChance)*Math.max(1,Math.floor(normal-armour))+critChance*Math.max(1,Math.floor(critical-armour));
    exposed+=(1-critChance)*Math.max(1,Math.floor(normal))+critChance*Math.max(1,Math.floor(critical));
  }
  armoured/=samples;
  exposed/=samples;
  const firstBreaking=armour<=1?min:Math.ceil(2*armour/factor);
  const criticalBreaking=Math.ceil(firstBreaking/critMultiplier);
  const odds=minimum=>Math.max(0,max-Math.max(min,minimum)+1)/spread;
  const chance=(1-critChance)*odds(firstBreaking)+critChance*odds(criticalBreaking);
  const untilDead=hp/armoured;
  const untilBreak=chance>0?-Math.expm1(untilDead*Math.log1p(-chance))/chance:untilDead;
  return Math.max(1,untilBreak+Math.max(0,hp-untilBreak*armoured)/exposed);
}

function completionHarpyMechanic(target,area){
  const n='MelvorBase:',raw=target?.data,rule=raw?.Attacks?.[0];
  if(target?.id!==n+'Harpy'||area?.id!==n+'ToweringDivide'||raw.Attacks.length!==1||
    rule?.Attack!==n+'RapidDive'||rule.Chance!==.2||raw.Passives?.length||raw.PauseOnSpawn||
    area.data.Passives?.length||area.data.Effect||area.data.Darkness||
    raw.Stances?.length!==1||raw.Stances[0].Stance!==n+'LongRange')return null;
  const attack=publicNode('Attack',rule.Attack)?.data, haste=publicNode('TurnCountingEffect',n+'Haste')?.data;
  const base=publicNode('Attack',n+'Normal')?.data;
  const sameDamage=(a,interval)=>a?.IsAvoidable&&a.Hits?.length===1&&a.Hits[0].Count===1&&a.Hits[0].Interval===interval&&
    a.Hits[0].Damage?.length===1&&a.Hits[0].Damage[0].Character==='Attacker'&&
    a.Hits[0].Damage[0].Formula?.Type===n+'NormalDamage'&&a.Hits[0].Damage[0].Formula.Data.Percent===1&&
    !a.PreHitEffects?.length&&!a.DamageType;
  const onHit=attack?.OnHitEffects?.[0], mod=haste?.Modifiers?.[0];
  if(!sameDamage(attack,0)||!sameDamage(base,1)||base.OnHitEffects?.length||attack.OnHitEffects?.length!==1||
    onHit.Chance!==1||onHit.AppliesTo!=='Self'||onHit.Effect?.Type!==n+'TurnCounting'||
    onHit.Effect.Data?.Effect!==n+'Haste'||onHit.Effect.Data.Configuration?.Turns!=null||
    haste?.DefaultTurns!==2||haste.RemovalEffect||haste.Modifiers?.length!==1||
    mod.Stat?.Name!=='PercentAttackInterval'||mod.Value!==-.15||mod.Condition||mod.FromContext||mod.Scaling)return null;
  return {chance:rule.Chance,turns:haste.DefaultTurns,multiplier:1+mod.Value};
}

function completionRedSlimeMechanic(target,area){
  const n='MelvorBase:', raw=target?.data, loc=area?.data;
  const expected={"GreenSlime": "Block", "RedSlime": "LongRange", "BlueSlime": "Defensive", "BlackSlime": "Powerful", "RainbowSlime": "Defensive"}[bare(target?.id||'')];
  if(!expected||area?.id!==n+'SlimeForest'||raw.Attacks?.length||raw.PauseOnSpawn||
    raw.Passives?.length!==1||raw.Passives[0]!==n+'Slime'||raw.Stances?.length!==1||raw.Stances[0].Stance!==n+expected||
    loc.Darkness||loc.Passives?.length||loc.Effect?.Magnitude!==1)return null;
  const local=loc.Effect.Modifiers, passive=publicNode('CombatPassive',n+'Slime')?.data?.Modifiers;
  const valid=m=>m&&!m.Global?.length&&!m.Component?.length&&m.CombatEffect?.length===1;
  if(!valid(local)||!valid(passive))return null;
  const slow=local.CombatEffect[0],heal=passive.CombatEffect[0];
  const enc=publicNode('TurnCountingEffect',n+'Ensnared')?.data;
  const healData=publicNode('EndOfTurnHealingEffect',n+'Rejuvenate')?.data?.HealingPerTurn;
  if(slow.Character?.Component!=='Player'||slow.Chance!==.5||slow.Condition||slow.Scaling||
    slow.Modifier?.AppliesTo!=='Self'||slow.Modifier.Trigger?.Type!==n+'OnAttack'||slow.Modifier.Trigger.Data?.Type!=='OnAttack'||
    slow.Modifier.Effect?.Type!==n+'TurnCounting'||slow.Modifier.Effect.Data?.Effect!==n+'Ensnared'||
    slow.Modifier.Effect.Data.Configuration?.Turns!=null||enc?.DefaultTurns!==1||enc.RemovalEffect||enc.Modifiers?.length!==1||
    enc.Modifiers[0].Stat?.Name!=='PercentAttackInterval'||enc.Modifiers[0].Value!==.1||
    enc.Modifiers[0].Condition||enc.Modifiers[0].FromContext||enc.Modifiers[0].Scaling||
    heal.Character?.Component!=='Enemy'||heal.Chance!==1||heal.Condition||heal.Scaling||
    heal.Modifier?.AppliesTo!=='Self'||heal.Modifier.Trigger?.Type!==n+'AtStartOfFight'||heal.Modifier.Effect?.Type!==n+'EndOfTurnHealing'||
    heal.Modifier.Effect.Data?.Effect!==n+'Rejuvenate'||healData?.Character!=='Source'||
    healData.Formula?.Type!==n+'CurrentHitpoints'||healData.Formula.Data?.Percent!==.05)return null;
  return {chance:slow.Chance,turns:enc.DefaultTurns,multiplier:1+enc.Modifiers[0].Value,healing:healData.Formula.Data.Percent};
}

function completionCreeperEnsnare(target,area){
  const n='MelvorBase:',raw=target?.data,loc=area?.data;
  if(target?.id!==n+'CreeperVines'||area?.id!==n+'GreenMangroves'||raw.Attacks?.length||raw.PauseOnSpawn||
    raw.Passives?.length!==1||raw.Passives[0]!==n+'Ensnare'||loc.Passives?.length||loc.Effect||loc.Darkness||
    raw.Stances?.length!==1||raw.Stances[0].Stance!==n+'Defensive')return null;
  const passive=publicNode('CombatPassive',n+'Ensnare')?.data?.Modifiers;
  const e=passive?.CombatEffect?.[0],effect=publicNode('TurnCountingEffect',n+'Ensnared')?.data,mod=effect?.Modifiers?.[0];
  const base=publicNode('Attack',n+'Normal')?.data;
  if(passive?.Global?.length||passive?.Component?.length||passive?.CombatEffect?.length!==1||
    e.Character?.Entity!==n+'Combat'||e.Character?.Component!=='Enemy'||e.Chance!==.25||e.Condition||e.Scaling||
    e.Modifier?.AppliesTo!=='Target'||e.Modifier.Trigger?.Type!==n+'OnAttack'||e.Modifier.Trigger.Data?.Type!=='OnHit'||
    e.Modifier.Effect?.Type!==n+'TurnCounting'||e.Modifier.Effect.Data?.Effect!==n+'Ensnared'||e.Modifier.Effect.Data.Configuration?.Turns!==2||
    effect?.RemovalEffect||effect?.Modifiers?.length!==1||mod.Stat?.Name!=='PercentAttackInterval'||
    mod.Value!==.1||mod.Condition||mod.FromContext||mod.Scaling||
    !base?.IsAvoidable||base.Hits?.length!==1||base.Hits[0].Count!==1||base.PreHitEffects?.length||base.OnHitEffects?.length)return null;
  return {chance:e.Chance,turns:e.Modifier.Effect.Data.Configuration.Turns};
}

function completionNightfang(target,area,stats){
  const n='MelvorBase:', raw=target?.data, loc=area?.data;
  if(target?.id!==n+'NightfangFish'||area?.id!==n+'CrescentLake'||stats?.ward!==9||
    raw.PauseOnSpawn||raw.Passives?.length||loc.Passives?.length||loc.Effect||loc.Darkness||
    raw.Stances?.length!==1||raw.Stances[0].Stance!==n+'Stab'||raw.Attacks?.length!==1)return null;
  const r=raw.Attacks[0], a=publicNode('Attack',r.Attack)?.data, h=a?.Hits?.[0], f=h?.Damage?.[0];
  if(r.Attack!==n+'Nightfang'||r.Chance!==.25||!a?.IsAvoidable||a.DamageType||a.PreHitEffects?.length||a.OnHitEffects?.length||
    a.Hits.length!==1||h.Count!==1||h.Interval!==0||h.Damage.length!==1||f.Character!=='Attacker'||
    f.Formula?.Type!==n+'MaxHit'||f.Formula.Data?.Percent!==.75)return null;
  return {chance:r.Chance,maxScale:f.Formula.Data.Percent,ward:stats.ward};
}
function completionNightfangStrike(base,factor,armour,ward,wardMax){
  return Math.max(1,Math.floor(base*factor*(1-ward/wardMax)-armour));
}

function combatPlannerFight(target, area, player, trials, seed, tripSeconds=0,policy=null) {
  const stats=payload.monsters.enemies[bare(target.id)], raw=target.data;
  if (!stats?.maxHits?.length || !stats.attackSeconds || player.invalid.length) return null;
  const enemyStance=publicNode('AttackStance',raw.Stances[0]?.Stance)?.data;
  const enemyStyle=publicNode('CombatStyle',enemyStance?.CombatStyle)?.data;
  const stance=player.input.stance.data, battle=combatFightEncounter(target,area);
  if (!enemyStyle || raw.PauseOnSpawn || battle.immunities.has(player.style)||battle.immunities.has('All')) return null;
  const enemy=combatStatModel([raw.Stats],stats.levels);
  const evasionMod=player.areaEvasion.filter(m=>{
    const d=m.Condition.Data;
    return (!d.Area||d.Area===area?.id)&&(!d.Category||d.Category===area?.data.Category);
  }).reduce((sum,m)=>sum+m.Value,0);
  const enemyEvasion=Math.max(1,Math.floor(Math.floor((enemy.level(publicNode('CombatStyle',stance.CombatStyle).data.EvasionLevels)+9)*
    (64+enemy.stat(stance.EvasionStat)))*(1+evasionMod)));
  const visibility=player.visibility?.(area?.data.Darkness||0)??1;
  const visible=rating=>Math.max(1,Math.trunc(rating*visibility));
  const probability=combatHitProbability(visible(player.accuracy),enemyEvasion);
  const chainedChance=combatHitProbability(visible(player.accuracyWithChain),enemyEvasion);
  const incoming=combatHitProbability(Math.max(1,Math.floor((enemy.level(enemyStyle.AccuracyRatingLevels)+9)*(64+enemy.stat(enemyStance.AccuracyStat)))),visible(player.evasion(enemyStance)));
  const triangle=idleData().data('CombatTriangleBonus',player.style+'Vs'+bare(enemyStance.CombatStyle));
  const forSide=(name,side)=>triangle?.Bonuses?.Component?.find(x=>x.Stat?.Name===name&&bare(x.LocalContext?.Component?.Component)===side)?.Value||0;
  const resistance=(prot,power,side)=>idleClamp(idleClamp(prot/Math.max(1,power+prot)+(side==='Player'?player.resistance:0),.7)*(1+forSide('ResistanceCombatTriangle',side)),1);
  const outFactor=(1+player.offenceMod)*(1-resistance(enemy.protection.get(player.type)||0,player.power,'Enemy'));
  const inFactor=(1+player.defenceMod)*(1-resistance(player.protection(raw.DamageType),stats.powerRating,'Player'));
  const element=idleData().data('ElementalBonus',bare(player.element||'Neutral')+'Vs'+bare(raw.Element||'Neutral'));
  const elementBonus=element?.Bonuses?.Component?.find(m=>m.Stat?.Name==='PercentMaxHit')?.Value||0;
  const playerMax=player.maximum(elementBonus,forSide('MaxHitCombatTriangle','Player'));
  const playerMin=player.minimum(playerMax);
  const enemyMax=Math.max(1,Math.floor(stats.maxHits[0].maxHit*(1+forSide('MaxHitCombatTriangle','Enemy'))));
  const harpyHaste=policy?.harpyHaste&&completionHarpyMechanic(target,area);
  const redSlime=policy?.redSlime&&completionRedSlimeMechanic(target,area);
  const creeperEnsnare=policy?.creeperEnsnare&&completionCreeperEnsnare(target,area);
  if(creeperEnsnare){
    const tick=s=>idleRoundEven(s/(1/60))/60;
    // The exported project does not override the engine's default 60 physics Hz.
    player={...player,interval:tick(player.interval),ensnaredInterval:tick(player.ensnaredInterval)};
  }
  const nightfang=policy?.nightfang&&player.style==="Melee"&&!player.doubleWardChance&&completionNightfang(target,area,stats);
  const advanced = [...player.unsupported];
  if ((raw.Attacks?.length&&!harpyHaste&&!nightfang)||(raw.Passives?.length&&!redSlime&&!creeperEnsnare)||area?.data.Passives?.length||(area?.data.Effect&&!redSlime)||
    (area?.data.Darkness&&!player.input.simulateDarkness)||(stats.ward&&!nightfang)||[...battle.unresolved].some(x=>!(harpyHaste||creeperEnsnare)||!/^percent attack interval changes mid-fight$/i.test(x))) advanced.push('Enemy or area has additional mechanics');
  const reward=combatPlannerLoot(target);
  const matchup=tripSeconds>0?{playerHP:player.hp,enemyHP:stats.hitpoints,playerStyle:player.style,enemyStyle:bare(enemyStance.CombatStyle),
    playerStance:player.input.stance.name,enemyStance:publicNode('AttackStance',raw.Stances[0]?.Stance)?.name||'',
    playerInterval:player.interval,enemyInterval:stats.attackSeconds,playerAccuracy:visible(player.accuracy),
    enemyAccuracy:Math.max(1,Math.floor((enemy.level(enemyStyle.AccuracyRatingLevels)+9)*(64+enemy.stat(enemyStance.AccuracyStat)))),
    playerEvasion:visible(player.evasion(enemyStance)),enemyEvasion,playerArmour:player.armour,enemyArmour:stats.armour||0,
    playerMin,playerMax,enemyMax,playerHitMin:Math.max(1,Math.floor(playerMin*outFactor)),playerHitMax:Math.max(1,Math.floor(playerMax*Math.max(1,player.critChance?player.critMultiplier:1)*outFactor)),
    enemyHitMax:Math.max(1,Math.floor(enemyMax*inFactor)),
    playerResistance:resistance(player.protection(raw.DamageType),stats.powerRating,'Player'),
    enemyResistance:resistance(enemy.protection.get(player.type)||0,player.power,'Enemy'),
    playerElement:bare(player.element||'Neutral'),enemyElement:bare(raw.Element||'Neutral')}:undefined;
  const average=(playerMax+playerMin)/2;
  const critChance=player.critChance||0, critMultiplier=player.critMultiplier||1;
  const expectedHit=(1-critChance)*Math.max(1,average*outFactor-stats.armour)+
    critChance*Math.max(1,average*critMultiplier*outFactor-stats.armour);
  if (advanced.length || !trials) {
    const breakHits=player.input.breakableArmourBenchmark&&stats.armour>0&&outFactor>0?
      combatBreakableArmourHits(stats.hitpoints,playerMin,playerMax,outFactor,stats.armour,critChance,critMultiplier):null;
    const hits=breakHits??stats.hitpoints/expectedHit;
    return {node:target,area,advanced,reward,probability,incoming,matchup,benchmark:true,
      time:hits/probability*player.interval+player.spawn,
      ...(player.input.breakableArmourBenchmark?{swings:hits/probability}:{}),
      xpDamage:stats.hitpoints,prayerXP:player.prayerXp(expectedHit)*hits};
  }
  if (tripSeconds>0) return combatSimulatorTrip({target,area,player,trials,seed,tripSeconds,stats,probability,chainedChance,incoming,
    playerMax,playerMin,enemyMax,outFactor,inFactor,critChance,critMultiplier,reward,advanced,matchup,harpyHaste,redSlime,creeperEnsnare,nightfang,completionGoal:policy?.completionGoal});
  const random=combatRandom(seed), roll=(min,max)=>min+Math.floor(random()*(Math.max(min,max)-min+1));
  const threshold=idleRoundEven(player.hp*player.threshold);
  let seconds=0, deaths=0, kills=0, damage=0, prayerXP=0, food=0, swings=0, enemySwings=0, maxTaken=0, lowest=player.hp;
  const carry=policy?.harvestWaveCarry===true;
  const initialHP=carry?policy.initialHP:player.hp;
  if(carry&&(trials!==1||!Number.isInteger(initialHP)||initialHP<=0||initialHP>player.hp))return null;
  let endingHP=null;
  for(let trial=0;trial<trials;trial++){
    let hp=initialHP,targetHP=stats.hitpoints,pa=player.armour,ea=stats.armour,nextP=player.interval,nextE=stats.attackSeconds;
    let time=0, chain=0, vinesTurns=0, ward=nightfang?.ward||0;
    const damageOf=(n,factor,armour)=>Math.max(1,Math.floor(n*factor-armour));
    for(let turn=0;hp>0&&targetHP>0&&turn<4000;turn++){
      if(nextP<=nextE){
        time=nextP;
        if(vinesTurns>0)vinesTurns--;
        nextP+=vinesTurns>0?player.ensnaredInterval:player.interval;
        swings++;
        const charged=player.chaining&&chain>=player.chaining.hits;
        if (charged) chain=0;
        if(random()>=(charged?chainedChance:probability)) {
          if (player.chaining?.removeOnMiss) chain=0;
          continue;
        }
        if (player.chaining&&!charged) chain+=player.chaining.gain;
        let baseHit=roll(charged?player.minimum(playerMax,player.chaining.min):playerMin,playerMax);
        if(critChance>0&&random()<critChance)baseHit=Math.floor(baseHit*critMultiplier);
        const hit=ward?completionNightfangStrike(baseHit,outFactor,ea,ward--,nightfang.ward):damageOf(baseHit,outFactor,ea);
        const effective=Math.min(targetHP,hit);
        damage+=effective;
        prayerXP+=player.prayerXp(effective);
        targetHP-=hit;
        if(hit>=ea) ea=0;
      }else{
        time=nextE;
        nextE+=stats.attackSeconds;
        enemySwings++;
        if(random()>=incoming) continue;
        if(creeperEnsnare&&!vinesTurns&&random()<creeperEnsnare.chance)vinesTurns=creeperEnsnare.turns;
        const hit=damageOf(nightfang&&random()<nightfang.chance?Math.floor(enemyMax*nightfang.maxScale):roll(1,enemyMax),inFactor,pa);
        hp-=hit;
        maxTaken=Math.max(maxTaken,hit);
        lowest=Math.min(lowest,Math.max(0,hp));
        if(hit>=pa) pa=0;
        if (hp>0 && hp<=threshold && player.heal>0) {
          const units=Math.max(1,Math.floor((player.hp*player.eatLimit-hp)/player.heal));
          hp=Math.min(player.hp,hp+units*player.heal);
          food+=units;
        }
      }
    }
    if(targetHP>0&&hp>0) return null;
    seconds+=time+player.spawn;
    if(hp<=0) deaths++; else kills++;
    if(carry)endingHP=hp;
  }
  return {node:target,area,advanced,reward,probability,incoming,time:seconds/trials,kills:kills/trials,
    ...(carry?{endingHP}:{}),
    deaths:deaths/trials,xpDamage:damage/trials,prayerXP:prayerXP/trials,food:food/trials,swings:swings/trials,enemySwings:enemySwings/trials,maxTaken,lowest,trials};
}

/* Continuous normal-hit trips, stopping at first death. Legacy per-fight sampling is unchanged. */
function combatSimulatorTrip(c) {
  const {target,area,player,trials,seed,tripSeconds,stats,probability,chainedChance,incoming,
    playerMax,playerMin,enemyMax,outFactor,inFactor,critChance,critMultiplier,reward,advanced,matchup,harpyHaste,redSlime,creeperEnsnare,nightfang,completionGoal=null}=c;
  const random=combatRandom(seed),roll=(min,max)=>min+Math.floor(random()*(Math.max(min,max)-min+1));
  const threshold=idleRoundEven(player.hp*player.threshold);
  const damageOf=(n,factor,armour)=>Math.max(1,Math.floor(n*factor-armour));
  let deaths=0,kills=0,damage=0,prayerXP=0,food=0,swings=0,enemySwings=0,maxTaken=0,lowest=player.hp,damageTaken=0,aliveTime=0;
  let completions=0,maxFood=0,maxSwings=0;
  for(let trial=0;trial<trials;trial++){
    let hp=player.hp,time=Math.min(tripSeconds,player.spawn),progress=0;
    const foodStart=food, swingsStart=swings;
    const goalMet=()=>completionGoal&&progress>=completionGoal.count;
    while(hp>0&&time<tripSeconds&&!goalMet()){
      let targetHP=stats.hitpoints,pa=player.armour,ea=stats.armour||0,chain=0,hasteTurns=0,ensnaredTurns=0,vinesTurns=0,ward=nightfang?.ward||0;
      let nextP=time+player.interval,nextE=time+stats.attackSeconds;
      while(hp>0&&targetHP>0&&!goalMet()){
        const next=Math.min(nextP,nextE);
        if(next>tripSeconds){time=tripSeconds;break;}
        time=next;
        if(nextP<=nextE){
          if(redSlime){
            const apply=random()<redSlime.chance;
            ensnaredTurns=ensnaredTurns>0?ensnaredTurns-1:apply?redSlime.turns:0;
          }
          if(vinesTurns>0)vinesTurns--;
          nextP+=vinesTurns>0?player.ensnaredInterval:ensnaredTurns>0?Math.floor(player.interval*1000*redSlime.multiplier)/1000:player.interval;
          swings++;
          const charged=player.chaining&&chain>=player.chaining.hits;
          if(charged)chain=0;
          if(random()>=(charged?chainedChance:probability)){if(player.chaining?.removeOnMiss)chain=0;continue;}
          if(player.chaining&&!charged)chain+=player.chaining.gain;
          let baseHit=roll(charged?player.minimum(playerMax,player.chaining.min):playerMin,playerMax);
          if(critChance>0&&random()<critChance)baseHit=Math.floor(baseHit*critMultiplier);
          const hit=ward?completionNightfangStrike(baseHit,outFactor,ea,ward--,nightfang.ward):damageOf(baseHit,outFactor,ea),effective=Math.min(targetHP,hit);
          damage+=effective;prayerXP+=player.prayerXp(effective);targetHP-=hit;
          if(completionGoal?.type==='CombatDamageEnemy')progress+=effective;
          if(hit>=ea)ea=0;
        }else{
          enemySwings++;
          if(completionGoal?.type==='PrayerEnemyTurns')progress++;
          const canApply=harpyHaste&&random()<harpyHaste.chance, hits=random()<incoming;
          if(harpyHaste){
            // Native ReapplyEffect returns false for a live TurnCountingEffect.
            hasteTurns=hasteTurns>0?hasteTurns-1:canApply&&hits?harpyHaste.turns:0;
          }
          nextE+=hasteTurns>0?Math.floor(stats.attackSeconds*1000*harpyHaste.multiplier)/1000:stats.attackSeconds;
          // Slime regenerates on its own turn, including misses; native CurrentHitpointsDamageFormula truncates that positive product.
          if(redSlime)targetHP=Math.min(stats.hitpoints,targetHP+Math.floor(targetHP*redSlime.healing));
          if(!hits){if(completionGoal?.type==='CombatEvadeAttacks')progress++;continue;}
          if(creeperEnsnare&&!vinesTurns&&random()<creeperEnsnare.chance)vinesTurns=creeperEnsnare.turns;
          const hit=damageOf(nightfang&&random()<nightfang.chance?Math.floor(enemyMax*nightfang.maxScale):roll(1,enemyMax),inFactor,pa);
          damageTaken+=Math.min(hp,hit);hp-=hit;
          maxTaken=Math.max(maxTaken,hit);lowest=Math.min(lowest,Math.max(0,hp));
          if(hit>=pa)pa=0;
          if(hp>0&&hp<=threshold&&player.heal>0){
            const units=Math.max(1,Math.floor((player.hp*player.eatLimit-hp)/player.heal));
            hp=Math.min(player.hp,hp+units*player.heal);food+=units;
          }
        }
      }
      if(targetHP<=0){
        kills++;
        if(completionGoal?.type==='CombatKillEnemy')progress++;
        if(!goalMet())time=Math.min(tripSeconds,time+player.spawn);
      }
      if(hp<=0){deaths++;break;}
    }
    maxFood=Math.max(maxFood,food-foodStart);
    if(completionGoal?.traceSwings)maxSwings=Math.max(maxSwings,swings-swingsStart);
    aliveTime+=time;
    if(goalMet())completions++;
  }
  return {node:target,area,advanced,reward,probability,incoming,matchup,time:completionGoal?aliveTime/trials:tripSeconds,trials,completions,
    ...(completionGoal?.traceSwings?{maxSwings}:{}),
    kills:kills/trials,deaths:deaths/trials,survival:1-deaths/trials,xpDamage:damage/trials,
    prayerXP:prayerXP/trials,food:food/trials,swings:swings/trials,enemySwings:enemySwings/trials,damageTaken:damageTaken/trials,
    aliveTime:aliveTime/trials,maxTaken,lowest,maxFood};
}
