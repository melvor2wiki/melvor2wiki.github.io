function privateWikiIcon(node,images) {
  if (node.type==='CombatArea'&&bare(node.data.Category)==='CombatAreas') return images['res://Assets/Icons/Combat.png'];
  return images[node.image]||images[node.data.CoverBackground];
}

function combatOwnedContext(save) {
  const profile=wikiSaveProfile(save);
  const stock=new Map(profile.stock);
  for (const {id,quantity} of save.equipment.slots.values()) {
    stock.set(id,(stock.get(id)||0)+Math.max(1,quantity));
  }
  const skills=['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer'];
  const levels=Object.fromEntries(skills.map(id=>[id,profile.levelFor(id)||1]));
  const items=[...stock.keys()].map(id=>publicNode('Item',id)).filter(Boolean);
  const defer={deferLoadout:true};
  const equipment=Map.groupBy(items.filter(item=>combatEquipCap(item)&&profile.eligible(item,null,defer)),item=>combatEquipCap(item).Type);
  const tier=[3,2].find(i=>save.shop.get(namespaced('AutoEat'+i))>0)||1;
  const sources=(type,eligible,bonus)=> (byType.get(type)||[]).filter(eligible).map(node=>({label:node.name,bonuses:bonus(node.data)}));
  const passives=[
    ...sources('Pet',node=>profile.petIds.has(node.id),d=>d.Bonuses),
    ...sources('AstrologyNode',node=>profile.nodes.has(node.id),d=>d.Bonuses),
    ...sources('MasteryGuildBonus',node=>skills.some(id=>node.id.startsWith(namespaced(id+'Rank')))&&profile.eligible(node),d=>d.Rewards?.Bonuses),
    ...sources('ShopPurchase',node=>save.shop.get(node.id)>0&&!/^AutoEat/.test(bare(node.id)),d=>d.Provides?.Bonuses)
  ];
  const foodIds=new Set([save.combatFood,...profile.stock.keys()]);
  const food=items.filter(item=>foodIds.has(item.id)&&item.data.Capabilities?.['MelvorBase:Food']?.BaseHealing>0);
  const affordable=d=> (d.RuneCosts||[]).every(x=>(stock.get(x.Item)||0)>=x.Quantity);
  const spells=(byType.get('MagicSpell')||[]).filter(node=>profile.eligible(node,null,defer)&&affordable(node.data));
  const imbuements=(byType.get('Imbuement')||[]).filter(node=>profile.eligible(node,null,defer)&&affordable(node.data));
  const prayers=(byType.get('Prayer')||[]).filter(node=>node.data.FitsInSlot===namespaced('CombatPrayer')&&profile.eligible(node)&&
    (save.wallet.get(bare(node.data.Cost?.Currency||''))||0)>=(node.data.Cost?.Quantity||1));
  const secondaryPrayer=publicNode('PrayerSlot','CombatSlot2');
  const prayer2=secondaryPrayer&&profile.eligible(secondaryPrayer);
  return {profile,stock,levels,equipment,tier,passives,food,spells,imbuements,prayers,prayer2,save};
}

function combatEquipCap(item) {
  return item?.data.Capabilities?.['MelvorBase:Equipment'];
}

function combatOptimizeEncounter(target,context,areas) {
  const area=areas.get(target.node.id);
  const rows=target.kind==='dungeon'?(area?.enemies||[]).map(id=>({node:publicNode('Enemy',id),area:target.node})):
    target.kind==='slayer'?target.master.targets:[{node:target.node,area:target.area}];
  const {profile,save}=context;
  const blocked=save.slayer.get(target.node.id)?.blocked;
  const active=save.slayer.get(target.node.id)?.target;
  const activeTask=active && rows.find(row=>row.node?.id===active);
  const blockedIds=new Set([...blocked?.values()||[]].filter(entry=>entry.unlocked&&entry.target).map(entry=>entry.target));
  const eligible=rows.filter(row=>!blockedIds.has(row.node?.id)||row===activeTask);
  const eligibleBeforeGear=node=>profile.eligible(node,null,{deferLoadout:true});
  if (!eligibleBeforeGear(target.node) || (target.area&&!eligibleBeforeGear(target.area))) return null;
  if (!target.kind&&!target.area) {
    const location=idleData().areas.some(a=>a.enemies.includes(target.node.id));
    if (location) return null;
  }
  const members=eligible.filter(({node,area})=>node&&eligibleBeforeGear(node)&&(!area||eligibleBeforeGear(area)));
  if (!members.length) return null;
  const encounters=members.map(({node,area})=>combatFightEncounter(node,area));
  const incomplete=target.master?.missing||area?.incomplete||members.length!==eligible.length||(!target.kind&&!target.area);
  let fightTarget=target;
  if (target.kind==='slayer'&&members.length!==rows.length) fightTarget={...target,master:{...target.master,targets:members}};
  const gates=[...new Set([target.node,...members.flatMap(({node,area})=>[node,area]).filter(Boolean)])]
    .filter(node=>[...guideV2ReqList(node),...(node.data.SecondaryRequirements||[]),...(node.data.DisplayRequirements||[])]
      .some(requirement=>/Equipment(Item|Slot)Equipped|CharacterUsingCombatStyle/.test(requirement.Type)));
  return {target,fightTarget,encounters,incomplete,gates,carry:target.kind?idlePoolEnvelope(encounters):null};
}

function combatOptimizeSafety(build,entry) {
  if (entry.incomplete || build.safetyUnknown.size || !build.heal || build.eatLimit<=build.threshold) return null;
  const trigger=idleRoundEven(build.hp*build.threshold);
  const limit=build.hp*build.eatLimit;
  for (let hp=1;hp<=trigger;hp++) {
    if (hp+Math.max(1,Math.floor((limit-hp)/build.heal))*build.heal<=trigger) return null;
  }
  let worstMargin=Infinity, worstDamage=0, threshold=Infinity;
  for (const encounter of entry.encounters) {
    // Self damage that needs a live maximum stays outside the certified bounds.
    const result=idleEvaluate(encounter,{style:build.style,armour:build.armour,
      protection:build.protection(encounter.enemy.data.DamageType),threshold:build.threshold,
      resistance:build.resistance*100,vulnerability:build.defenceMod*100,
      maxHit:null},build.hp,entry.carry);
    if (!result.worst||result.blocked.size||result.unresolved.size||result.needsMaxHit) return null;
    worstMargin=Math.min(worstMargin,result.threshold-result.worst.value);
    worstDamage=Math.max(worstDamage,result.worst.value);
    threshold=Math.min(threshold,result.threshold);
  }
  return {margin:worstMargin,worstDamage,threshold};
}

function combatBuildSignature(build) {
  const {slots,stance,food,spell,prayer,prayer2,imbuement}=build.input;
  return JSON.stringify([stance.id,food?.id,spell?.id,...[prayer?.id,prayer2?.id].sort(),imbuement?.id,
    [...slots].sort().map(([id,item])=>[id,item.id])]);
}

function combatOptimizerDiverse(rows, xpSkill, width) {
  const unique=[...new Map(rows.map(row=>[combatBuildSignature(row),row])).values()];
  const accuracy=row=>Math.max(1,row.accuracy*(row.visibility?.(row.input.scoreDarkness||0)??1));
  const damage=row=>(row.max+row.min)*(1+(row.critChance||0)*((row.critMultiplier||1)-1))*Math.sqrt(accuracy(row))*
    Math.sqrt(row.power)*(1+row.offenceMod)/row.interval;
  const training=row=>xpSkill==='gold'?damage(row):xpSkill==='Prayer'?row.prayerXp((row.max+row.min)/2)*Math.sqrt(accuracy(row))/row.interval:
    damage(row)*(xpSkill&&xpSkill!=='Slayer'?(row.xp[xpSkill]||0):Object.values(row.xp).reduce((a,b)=>a+b,0));
  const defence=row=>row.hp*row.threshold*(1+Math.min(2,row.protection('MelvorBase:Normal')/180))/
    Math.max(.1,1+row.defenceMod)+row.armour*.2;
  const picked=new Set();
  const scores=[training,damage,defence,row=>defence(row)+Math.sqrt(damage(row)),row=>row.heal+defence(row)];
  if(xpSkill==='gold') scores.push(row=>damage(row)/(1+combatSupplyCostPerAttack(row)));
  for (const score of scores) {
    unique.sort((a,b)=>score(b)-score(a)||a.unsupported.size-b.unsupported.size);
    for (const row of unique.slice(0,width)) picked.add(row);
    for (const row of unique.filter(row=>!row.unsupported.size).slice(0,width)) picked.add(row);
  }
  return [...picked];
}

async function combatOptimizeBuilds(context,xpSkill,progress,active,modelOptions={}) {
  const {equipment,levels,tier,passives,food,spells,prayers,imbuements,stock,profile}=context;
  const slots=(byType.get('EquipmentSlot')||[]).filter(slot=>profile.eligible(slot));
  const weaponSlot=slots.find(slot=>bare(slot.id)==='Weapon');
  const ammoSlot=slots.find(slot=>bare(slot.id)==='Ammo');
  if (!weaponSlot) return {players:[],count:0};
  let count=0;
  const build=(base,changes={})=>{
    const input={...modelOptions,...base,...changes};
    count++;
    return combatPlannerBuild({...input,equipment:[...input.slots.values()]});
  };
  const groups=new Map();
  for (const weapon of equipment.get(weaponSlot.data.FitsType)||[]) {
    const cap=weapon.data.Capabilities['MelvorBase:Weapon'];
    if (!cap) continue;
    const stances=publicNode('WeaponType',cap.Type)?.data.Stances||[];
    const ammo=cap.RequiredAmmoType?(equipment.get(ammoSlot?.data.FitsType)||[]).filter(item=>
      [].concat(cap.RequiredAmmoType).includes(combatEquipCap(item).AmmoType)):[null];
    for (const id of stances) {
      const stance=publicNode('AttackStance',id);
      if (!stance||!profile.eligible(stance)) continue;
      const magic=publicNode('CombatStyle',stance.data.CombatStyle)?.data.UsesSpells;
      for (const spell of magic?spells:[null]) for (const ammunition of ammo) {
        const loadout=new Map([[weaponSlot.id,weapon]]);
        if (ammunition) loadout.set(ammoSlot.id,ammunition);
        const player=build({levels,slots:loadout,weapon,stance,tier,spell,passives});
        if (player.invalid.length) continue;
        if (!groups.has(id)) groups.set(id,[]);
        groups.get(id).push(player);
      }
    }
  }
  const preferredFood=food.slice().sort((a,b)=>b.data.Capabilities['MelvorBase:Food'].BaseHealing-
    a.data.Capabilities['MelvorBase:Food'].BaseHealing).slice(0,4);
  const foods=[...new Set([...preferredFood,...food.filter(item=>item.data.Capabilities['MelvorBase:Food'].Bonuses||
    item.id===context.save.combatFood)])];
  const finalists=[];
  for (const [id,initial] of groups) {
    if (!active()) return {players:[],count};
    progress('Searching '+publicNode('AttackStance',id).name+' loadouts…');
    await new Promise(resolve=>setTimeout(resolve,0));
    let beam=combatOptimizerDiverse(initial,xpSkill,7);
    for (const slot of slots.filter(x=>x!==weaponSlot&&x!==ammoSlot)) {
      const options=equipment.get(slot.data.FitsType)||[];
      if (!options.length) continue;
      const expanded=[...beam];
      for (const player of beam) {
        const input=player.input;
        if (combatEquipCap(input.weapon).OccupiesSlots?.includes(slot.id)) continue;
        for (const item of options) {
          if ([...input.slots.values()].filter(other=>other.id===item.id).length>=(stock.get(item.id)||0)) continue;
          const loadout=new Map(input.slots).set(slot.id,item);
          expanded.push(build(input,{slots:loadout}));
        }
      }
      beam=combatOptimizerDiverse(expanded,xpSkill,5);
    }
    // Add every available matching set as a seed, so pieces with weaker standalone stats can still win.
    for (const player of combatOptimizerDiverse(initial,xpSkill,3)) {
      for (const set of byType.get('EquipmentSetBonus')||[]) {
        const loadout=new Map(player.input.slots);
        let equipped=0;
        for (const itemId of set.data.Items) {
          if ([...loadout.values()].some(item=>item.id===itemId)) { equipped++; continue; }
          const item=publicNode('Item',itemId), cap=combatEquipCap(item);
          const slot=slots.find(x=>x!==weaponSlot&&x!==ammoSlot&&!loadout.has(x.id)&&x.data.FitsType===cap?.Type&&
            !combatEquipCap(player.input.weapon).OccupiesSlots?.includes(x.id));
          if (!slot||!equipment.get(cap.Type)?.includes(item)) continue;
          loadout.set(slot.id,item); equipped++;
        }
        if (set.data.Bonuses.some(tier=>tier.ItemCount<=equipped)) beam.push(build(player.input,{slots:loadout}));
      }
    }
    beam=combatOptimizerDiverse(beam,xpSkill,6);
    // Keep one baseline without timed buffs; test mutually exclusive options in their own slots.
    if (foods.length) {
      const noFood=xpSkill==='gold'?beam:[];
      beam=combatOptimizerDiverse([...noFood,...beam.flatMap(player=>foods.map(food=>build(player.input,{food})))],xpSkill,6);
    }
    for (const changes of [prayers.map(prayer=>({prayer})),context.prayer2?prayers.map(prayer2=>({prayer2})):[],
      imbuements.map(imbuement=>({imbuement}))]) {
      beam=combatOptimizerDiverse(beam.flatMap(player=>[player,...changes.filter(c=>!c.prayer2||(player.input.prayer&&player.input.prayer!==c.prayer2&&
          (context.save.wallet.get(bare(c.prayer2.data.Cost.Currency))||0)>=
          player.input.prayer.data.Cost.Quantity+c.prayer2.data.Cost.Quantity)).filter(c=>!c.imbuement||
        player.input.spell?.data.Element===c.imbuement.data.Element&&
        [...new Set([...player.runes,...c.imbuement.data.RuneCosts||[]].map(row=>row.Item))].every(id=>
          [...player.runes,...c.imbuement.data.RuneCosts||[]].filter(row=>row.Item===id)
            .reduce((sum,row)=>sum+row.Quantity,0)<=(stock.get(id)||0)))
        .map(change=>build(player.input,change))]),xpSkill,5);
    }
    finalists.push(...beam);
  }
  return {players:finalists,count};
}

async function combatOptimizeRank(players,entries,xpSkill,progress,active,context,safeOnly,hours) {
  const gold=xpSkill==='gold';
  const score=rate=>gold?(rate.net??rate.netPreview??rate.value):rate.xp;
  const shortlist=new Map(entries.map(entry=>[entry,{xp:[],estimate:[],idle:null}]));
  let broadest=null;
  const add=(list,row)=>{
    list.push(row);
    list.sort((a,b)=>score(b.rate)-score(a.rate));
    if (list.length>4) list.pop();
  };
  for (let i=0;i<players.length;i++) {
    if (!active()) return [];
    if (i%5===0) {
      progress('Checking rates and idle safety · '+number(i)+' / '+number(players.length)+' setups…');
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    const player=players[i], cache=new Map(), cleared=[];
    const configuration={slots:player.input.slots,style:player.style,stock:context.stock};
    const eligible=node=>context.profile.eligible(node,null,configuration);
    if ([...player.input.equipment,player.input.spell,player.input.imbuement,player.input.prayer,player.input.prayer2]
      .filter(Boolean).some(node=>!eligible(node))) continue;
    for (const [entry,pick] of shortlist) {
      if (entry.gates.some(node=>!eligible(node))) continue;
      const safety=combatOptimizeSafety(player,entry);
      if(safeOnly&&(!safety||safety.margin<0)) continue;
      if (entry.encounters.some(e=>e.immunities.has(player.style)||e.immunities.has('All')||e.enemy.data.PauseOnSpawn)) continue;
      const result=combatPlannerRun(entry.fightTarget,player,cache,0);
      const rate=combatPlannerRate(result,player,xpSkill);
      if (!rate) continue;
      if(gold) {
        const activeSeconds=result.parts?.reduce((sum,{row,weight})=>sum+Math.max(0,row.time-player.spawn)*weight,0)
          ??Math.max(0,result.time-player.spawn);
        rate.netPreview=rate.value-combatSupplyCostPerAttack(player)*activeSeconds/player.interval*3600/result.time;
      }
      const row={entry,player,rate,safety};
      if (gold?rate.value>0:score(rate)>0) add(result.advanced?.length||result.parts?.some(({row})=>row.advanced.length)?pick.estimate:pick.xp,row);
      if (safety?.margin>=0) cleared.push(row);
      if (safety && (!pick.idle || safety.margin>pick.idle.safety.margin ||
          safety.margin===pick.idle.safety.margin&&score(rate)>score(pick.idle.rate))) pick.idle=row;
    }
    const dungeons=cleared.filter(row=>row.entry.target.kind==='dungeon').length;
    if (cleared.length&&(!broadest||cleared.length>broadest.cleared.length||
      cleared.length===broadest.cleared.length&&dungeons>broadest.dungeons)) broadest={player,cleared,dungeons};
  }
  const candidates=[];
  for (const {xp,estimate,idle} of shortlist.values()) {
    if (idle&&![...xp,...estimate].some(row=>row.player===idle.player)) candidates.push(idle);
    candidates.push(...xp,...estimate.slice(0,1));
  }
  // First use a smaller sample against every shortlisted target, then resample the best.
  const resample=(row,trials,caches)=>{
    if (!caches.has(row.player)) caches.set(row.player,new Map());
    const result=combatPlannerRun(row.entry.fightTarget,row.player,caches.get(row.player),trials);
    const rate=combatPlannerRate(result,row.player,xpSkill);
    if (!rate) return null;
    const sampled=Boolean(result.trials||result.parts?.every(({row})=>row.trials));
    return {...row,rate,sampled};
  };
  const tested=[], caches=new Map();
  for (let i=0;i<candidates.length;i++) {
    if (!active()) return [];
    if (i%16===0) {
      progress('Simulating shortlisted fights · '+number(i)+' / '+number(candidates.length)+'…');
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    const row=resample(candidates[i],32,caches);
    if (row) tested.push(row);
  }
  const training=tested.filter(row=>row.sampled&&(gold?row.rate.net!=null:row.rate.xp>0)).sort((a,b)=>score(b.rate)-score(a.rate));
  const finalCache=new Map();
  const refined=new Map();
  for (const row of training.slice(0,24)) {
    if (!active()) return [];
    const sampled=resample(row,512,finalCache);
    if (sampled) refined.set(row,sampled);
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  let ranked=training.slice(0,24).map(row=>refined.get(row)||row).filter(row=>!gold||row.rate.net!=null).sort((a,b)=>score(b.rate)-score(a.rate));
  if(gold) {
    const sessions=async (row,trials,index,total)=>{
      if(row.entry.fightTarget.kind)return row;
      const sample=await combatPlannerSession(row.entry.fightTarget,row.player,hours,active,
        message=>progress('Gold finalist '+number(index+1)+' / '+number(total)+' · '+message),trials);
      const rate=combatPlannerRate(sample,row.player,'');
      return rate?{...row,rate,sessionTrials:trials}:row;
    };
    const screened=[];
    for(const [index,row] of ranked.entries()) {
      if(!active())return [];
      screened.push(await sessions(row,12,index,ranked.length));
    }
    screened.sort((a,b)=>score(b.rate)-score(a.rate));
    const finalists=screened.slice(0,5);
    for(const [index,row] of finalists.entries()) {
      if(!active())return [];
      screened[index]=await sessions(row,48,index,finalists.length);
    }
    ranked=screened.sort((a,b)=>score(b.rate)-score(a.rate));
  }
  const defensive=tested.filter(row=>row.safety).sort((a,b)=>b.safety.margin-a.safety.margin||score(b.rate)-score(a.rate));
  const estimates=tested.filter(row=>(!row.sampled||gold&&row.rate.net==null)&&(gold?row.rate.value>0:row.rate.xp>0)).sort((a,b)=>score(b.rate)-score(a.rate));
  return {ranked,defensive,estimates,broadest,hours};
}
function combatOptimizeMarkup(result, context, baseline, xpSkill, imageFor) {
  const {ranked,defensive,estimates,broadest,hours}=result;
  const gold=xpSkill==='gold';
  const choices=new Map();
  const nodeLink=(node,clickable=true)=>{
    if (!node) return '—';
    const src=imageFor(node);
    return '<span class="combat-opt-name">'+(src?'<img class="icon" alt="" src="'+escape(src)+'">':'')+ (clickable?link(node):escape(node.name))+'</span>';
  };
  const distinct=(rows,max)=>[...new Map(rows.map(row=>[row.entry.target,row]).reverse()).values()]
    .sort((a,b)=>rows.indexOf(a)-rows.indexOf(b)).slice(0,max);
  const targetName=entry=>{
    const {node,area}=entry.target;
    return nodeLink(node)+(area?'<small>'+nodeLink(area)+'</small>':'');
  };
  const styleName=({style,input})=>nodeLink(publicNode('AttackStance',input.stance.id))+
    '<small>'+escape(style)+'</small>';
  const details=(player,target)=>{
    const {slots,food,prayer,prayer2,spell,imbuement}=player.input;
    let id=choices.get(player);
    if (id==null) { id=choices.size; choices.set(player,id); }
    const short=player.input.weapon;
    const listed=[...slots].map(([id,item])=>[publicNode('EquipmentSlot',id)?.name||human(id),item])
      .concat([['Spell',spell],['Imbuement',imbuement],['Prayer',prayer],['Second prayer',prayer2],['Food',food]].filter(([,item])=>Boolean(item)));
    return '<details class="combat-opt-kit"><summary>'+nodeLink(short,false)+'</summary>'+
      '<dl>'+listed.map(([slot,item])=>'<dt>'+escape(slot)+'</dt><dd>'+nodeLink(item)+
        (item===food?' <small>×'+number(context.stock.get(item.id)||0)+'</small>':'')+'</dd>').join('')+'</dl>'+
      (player.activeSets.length?'<p class="subtle">'+escape([...new Set(player.activeSets.map(set=>set.label))].join(' · '))+'</p>':'')+
      '<div class="combat-fields"><button type="button" data-opt-apply="'+id+'" data-opt-target="'+escape(target?.node.id||'')+
      '" data-opt-area="'+escape(target?.area?.id||'')+'">Use this setup</button></div></details>';
  };
  const rateCell=(rate,isEstimate)=>gold?moneyAmount(isEstimate?rate.value:rate.net):numericCell(rate.xp);
  const rowFor=(row,isEstimate=false)=>{
    const {entry,player,rate,safety}=row;
    const amount=rateCell(rate,isEstimate);
    if(gold&&!isEstimate)amount.html+='<small class="combat-rate-note">'+(row.sessionTrials?number(row.sessionTrials)+' × '+number(hours)+' h sessions':'Per-wave or per-fight estimate')+'</small>';
    return [targetName(entry),styleName(player),details(player,entry.target),amount,
      ...(!isEstimate?[safety?.margin>=0?'<span class="idle-result idle-fit">Within limit</span>':
        rate.deaths!=null?numericCell(rate.deaths,'',2):'—']:[])];
  };
  const baseSafety=new Map();
  const newWith=row=>{
    if (!baseline||baseline.invalid.length||baseline.safetyUnknown.size) return false;
    if (!baseSafety.has(row.entry)) baseSafety.set(row.entry,combatOptimizeSafety(baseline,row.entry));
    const result=baseSafety.get(row.entry);
    return result!=null && result.margin<0;
  };
  const unique=distinct(defensive,Infinity);
  const difficulty=row=>row.entry.encounters.reduce((max,encounter)=>Math.max(max,encounter.stats?.combatLevel||0),0);
  const safer=unique.filter(row=>row.safety.margin>=0).sort((a,b)=>Number(b.entry.target.kind==='dungeon')-
    Number(a.entry.target.kind==='dungeon')||difficulty(b)-difficulty(a)||b.safety.margin-a.safety.margin);
  const upgrades=safer.filter(newWith);
  const nearer=unique.filter(row=>row.safety.margin<0).slice(0,5);
  const idleRows=(upgrades.length?[...upgrades,...safer.filter(row=>!newWith(row))]:safer).slice(0,12);
  const defenseRow=row=>{
    const {entry,player,safety}=row;
    return [targetName(entry),styleName(player),details(player,entry.target),numericCell(player.protection('MelvorBase:Normal')),
      numericCell(safety.worstDamage),numericCell(safety.threshold),numericCell(safety.margin),
      safety.margin<0?'Above limit':newWith(row)?'<span class="idle-result idle-fit">New with this setup</span>':'<span class="idle-result idle-fit">Within limit</span>'];
  };
  const defenseHeaders=['Encounter','Stance','Loadout','Protection','Worst hit','Auto Eat HP','HP margin','Idle check'];
  const label=nodeLink(publicNode('Skill',xpSkill));
  const html='<h4>'+(gold?'Best net gold per hour':'Fastest training')+(!gold&&xpSkill?' <span class="combat-opt-skill">'+label+'</span>':'')+'</h4>'+
    (ranked.length?table(['Encounter','Stance','Loadout',gold?'Net GP/h':'XP/h','Deaths/h or idle check'],distinct(ranked,10).map(row=>rowFor(row)),true):
      '<p>No eligible fight produced a repeatable, sampled rate for this selection.</p>')+
    '<h4>Idle loadouts</h4>'+
    (broadest?'<div class="combat-opt-coverage"><strong>One set for the most encounters</strong>'+
      styleName(broadest.player)+details(broadest.player)+'<span>'+number(broadest.cleared.length)+' within limit · '+
      number(broadest.dungeons)+' dungeons</span></div>'+
      '<details><summary>Encounters for this set</summary><ul class="combat-opt-clears">'+broadest.cleared.map(({entry})=>
        '<li>'+targetName(entry)+'</li>').join('')+'</ul></details>':'')+
    (idleRows.length?table(defenseHeaders,idleRows.map(defenseRow),true):
      '<p>No tested loadout passed the worst-case check for these targets.</p>')+
    (nearer.length?'<details><summary>Closest fights above the Auto Eat limit</summary>'+
      table(defenseHeaders,nearer.map(defenseRow),true)+'</details>':'')+
    (estimates.length?'<details><summary>Benchmarks with unmodeled effects</summary><p>Normal-attack benchmark. Special effects can change these rates.</p>'+
      table(['Encounter','Stance','Loadout',gold?'Gross GP/h':'XP/h'],distinct(estimates,10).map(row=>rowFor(row,true)),true)+'</details>':'')+
    '<details><summary>How to read the results</summary><ul>'+
    '<li>Gold finalists for individual enemies use continuous sessions; stopping at death lowers their hourly gold. Net gold subtracts food, ammo and runes at their sell value.</li>'+
    '<li>The idle check uses the worst modeled damage event after armour can break. Keep food, ammunition, runes and prayer points stocked.</li>'+
    '<li>Unmodeled effects can keep a setup out of the idle results. The optimizer checks the saved unlocks and balances, with no time charged for earning replacement supplies.</li></ul></details>';
  return {html,choices:[...choices.keys()]};
}
