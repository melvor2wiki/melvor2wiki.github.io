function combatOption(value,label) {
  return '<option value="'+escape(value)+'">'+escape(label)+'</option>';
}

function combatGearPicker(select, imageFor) {
  const name=select.dataset.picker, key=select.name;
  const holder=document.createElement('div');
  holder.className='combat-picker';
  holder.innerHTML='<button type="button" class="combat-picker-trigger" aria-haspopup="listbox" aria-expanded="false">'+
    '<span data-gear-icon="'+key+'" aria-hidden="true"></span><span class="combat-picker-selected"></span></button>'+
    '<div class="combat-picker-popup" hidden><input type="search" autocomplete="off" placeholder="Search '+escape(name.toLowerCase())+
    '" aria-label="Search '+escape(name.toLowerCase())+'"><div role="listbox" aria-label="'+escape(name)+' options"></div>'+
    '<p class="combat-picker-empty" hidden>No matching options.</p></div>';
  select.after(holder);
  select.hidden=true;
  const trigger=holder.querySelector('button'), popup=holder.querySelector('.combat-picker-popup');
  const icon=trigger.firstElementChild, label=trigger.lastElementChild;
  const search=popup.querySelector('input'), list=popup.querySelector('[role=listbox]'), empty=popup.querySelector('p');

  function thumbnail(place,value) {
    const src=imageFor(key,value);
    if (!src) { place.replaceChildren(); return; }
    if (place.firstChild?.getAttribute('src')===src) return;
    const image=document.createElement('img');
    image.className='icon';
    image.alt='';
    image.src=src;
    place.replaceChildren(image);
  }
  function close(returnFocus=false) {
    popup.hidden=true;
    trigger.setAttribute('aria-expanded','false');
    if (returnFocus) trigger.focus();
  }
  function options() {
    const query=search.value.trim().toLowerCase();
    const matches=[...select.options].filter(o=>o.textContent.toLowerCase().includes(query));
    const rows=matches.map(o=>{
      const button=document.createElement('button'), art=document.createElement('span');
      button.type='button';
      button.tabIndex=-1;
      button.className='combat-picker-option';
      button.dataset.value=o.value;
      button.setAttribute('role','option');
      button.setAttribute('aria-selected',String(o.selected));
      thumbnail(art,o.value);
      button.append(art,o.textContent);
      return button;
    });
    list.replaceChildren(...rows);
    empty.hidden=rows.length>0;
  }
  function selectRow(row) {
    select.value=row.dataset.value;
    close(true);
    select.dispatchEvent(new Event('input',{bubbles:true}));
  }
  trigger.addEventListener('click',()=>{
    if (!popup.hidden) { close(); return; }
    search.value='';
    options();
    popup.hidden=false;
    trigger.setAttribute('aria-expanded','true');
    search.focus({preventScroll:true});
    const selected=list.querySelector('[aria-selected=true]');
    if (selected) list.scrollTop=selected.offsetTop-list.offsetTop;
  });
  search.addEventListener('input',options);
  list.addEventListener('click',event=>{
    const row=event.target.closest('[role=option]');
    if (row) selectRow(row);
  });
  holder.addEventListener('focusout',event=>{
    if (!holder.contains(event.relatedTarget)) close();
  });
  holder.addEventListener('keydown',event=>{
    if (popup.hidden && event.target===trigger && event.key==='ArrowDown') {
      event.preventDefault();
      trigger.click();
      return;
    }
    if (popup.hidden) return;
    const rows=[...list.children], index=rows.indexOf(event.target);
    if (event.key==='Escape') { event.preventDefault(); close(true); }
    if (event.key==='Enter'&&event.target===search) {
      event.preventDefault();
      if (rows.length) selectRow(rows[0]);
    }
    if (!rows.length || !['ArrowDown','ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const step=event.key==='ArrowDown'?1:-1;
    rows[(index<0&&step<0?rows.length-1:(index+step+rows.length)%rows.length)].focus();
  });
  return () => {
    const selected=select.selectedOptions[0];
    label.textContent=select.disabled&&select.name==='Ammo'?'Uses weapon stack':selected?.textContent||'None';
    trigger.title=name+': '+label.textContent;
    trigger.toggleAttribute('data-empty',!select.value);
    trigger.setAttribute('aria-label',name+': '+label.textContent);
    trigger.disabled=select.disabled||!select.options.length;
    if(trigger.disabled&&!popup.hidden)close();
    thumbnail(icon,select.value);
    if (!popup.hidden) {
      for(const row of list.children) thumbnail(row.firstElementChild,row.dataset.value);
    }
  };
}

function combatPlannerSetup() {
  const slots=byType.get('EquipmentSlot')||[];
  const list=(byType.get('Item')||[]).slice().sort((a,b)=>collator.compare(a.name,b.name));
  const select=(key,name,options,slot)=>{
    const position=slot?.data.GridPosition;
    if(key==='stance')return '<div class="combat-stances"><h4>Stance</h4><select name="stance" hidden></select><div data-stance-choices></div></div>';
    if(key==='tier')return '<label>'+escape(name)+'<select name="'+key+'">'+options+'</select></label>';
    return '<div class="combat-choice"'+(position?' data-slot-x="'+(position.X+1)+'" data-slot-y="'+(position.Y+1)+'"':'')+
      '><select aria-label="'+escape(name)+'" data-picker="'+escape(name)+'" name="'+key+'">'+options+'</select></div>';
  };
  const none=combatOption('','None');
  const items=type=>list.filter(x=>x.id!==namespaced('DefaultWeapon')&&x.data.Capabilities?.['MelvorBase:Equipment']?.Type===type&&
    (bare(type)!=='Weapon'||x.data.Capabilities['MelvorBase:Weapon'])).map(x=>combatOption(x.id,x.name)).join('');
  const nodes=type=>none+(byType.get(type)||[]).map(x=>combatOption(x.id,x.name)).join('');
  const utility=none+list.filter(combatUtilitySupported).map(x=>combatOption(x.id,x.name)).join('');
  const food=list.filter(x=>x.data.Capabilities?.['MelvorBase:Food']?.BaseHealing>0).map(x=>combatOption(x.id,x.name)).join('');
  return '<section class="combat-setup combat-panel" aria-labelledby="combat-player-title"><header class="combat-panel-header">'+
    '<h2 id="combat-player-title">Your setup</h2><button type="button" class="combat-quiet" data-reset-combat>Reset</button></header>'+
    '<div class="combat-setup-toolbar"><div class="combat-setup-tabs" role="group" aria-label="Edit setup">'+
    '<button type="button" data-edit-setup="A" aria-pressed="true">Setup A</button><button type="button" data-edit-setup="B" aria-pressed="false">Setup B</button></div>'+
    '<button type="button" class="combat-quiet" data-copy-setup>Copy A to B</button>'+
    '<label class="combat-compare-toggle"><input type="checkbox" data-compare-setups> Compare A &amp; B</label></div>'+
    '<details class="combat-presets"><summary>Saved setups</summary><div class="combat-preset-row"><label>Saved setup<select data-preset-select aria-label="Saved setup"></select></label>'+
    '<button type="button" class="combat-quiet" data-preset-load>Load</button><button type="button" class="combat-quiet" data-preset-delete>Delete</button></div>'+
    '<div class="combat-preset-row"><label>Setup name<input type="text" data-preset-name maxlength="50" autocomplete="off" placeholder="e.g. Early melee"></label>'+
    '<button type="button" class="combat-quiet" data-preset-save>Save current setup</button></div>'+
    '<p class="combat-preset-status" role="status"></p><small>Stored in this browser. Current imported permanent bonuses apply when loading a saved setup.</small></details>'+
    '<div class="combat-levels">'+
    ['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer'].map(skill=>'<label><span class="combat-field-label">'+
      icon(publicNode('Skill',skill))+skill+'</span>'+
      '<input name="'+skill+'" type="number" min="1" max="99" step="1" value="'+(skill==='Hitpoints'?10:1)+'" required></label>').join('')+
    '</div><div class="combat-level-tools"><label>Set all levels<input type="number" min="1" max="99" step="1" data-levels-value placeholder="—"></label></div>'+
    '<div class="combat-loadout"><section><h3>Equipment</h3><div class="combat-slot-grid">'+
    slots.map(x=>select(bare(x.id),x.name,(bare(x.id)==='Weapon'?combatOption('','Unarmed'):none)+items(x.data.FitsType),x)).join('')+
    '</div></section><section class="combat-loadout-options">'+select('stance','Stance','')+
    '<div class="combat-supply"><h4>Food</h4><div class="combat-mini-slots">'+select('food','Food',none+food)+
    select('tier','Auto Eat',[0,1,2,3].map(x=>combatOption(String(x),x?'Tier '+x:'Off')).join(''))+'</div></div>'+
    '<div class="combat-supply"><h4>Utility</h4><div class="combat-mini-slots">'+
    combatUtilitySlotIds().map((id,i)=>select(id,'Combat Utility '+(i+1),utility)).join('')+'</div><small class="combat-utility-note">Requires Combat Toolbelt upgrades. Evasion charms apply against the matching enemy style; charge consumption and net profit are not estimated when they are equipped.</small></div>'+
    '<div class="combat-supply"><h4>Prayers</h4><div class="combat-mini-slots">'+select('prayer','Prayer',nodes('Prayer'))+
    select('prayer2','Second prayer',nodes('Prayer'))+'</div></div>'+
    '<div class="combat-supply"><h4>Magic</h4><div class="combat-mini-slots">'+select('spell','Spell',nodes('MagicSpell'))+
    select('imbuement','Imbuement',nodes('Imbuement'))+'</div></div>'+
    '</section></div><p class="combat-key-stats" role="status" hidden></p></section>';
}

function combatPlannerTargets() {
  const {areas}=idleData(), targets=[], seen=new Set();
  for (const area of areas.filter(x=>x.node.type==='CombatArea')) {
    for (const id of area.enemies) {
      const node=publicNode('Enemy',id);
      if (!node) continue;
      seen.add(id);
      targets.push({node,area:area.node,category:area.category});
    }
  }
  for (const node of byType.get('Enemy')||[]) if (!seen.has(node.id)) targets.push({node,category:'All Monsters'});
  for (const {node,category} of areas.filter(x=>x.node.type==='Dungeon')) targets.push({node,category,kind:'dungeon'});
  for (const master of idleSlayerPools(areas)) targets.push({node:master.node,category:'Slayer Masters',kind:'slayer',master});
  return targets;
}

function combatPlannerGroups() {
  return ['Combat Areas','Slayer Zones','Slayer Masters','Dark Areas','Standard Dungeons','All Monsters','Quest Encounters'];
}

function combatSlayerRewards(enemy) {
  const hp=payload.monsters.enemies[bare(enemy.id)].hitpoints;
  return {xp:hp/8+4,coins:Math.max(1,Math.floor(.1*hp**1.15))};
}

function combatPlannerRun(target,player,cache,trials=96) {
  function fight(node,area) {
    if (!node) return null;
    const key=node.id+'/'+(area?.id||'');
    if (!cache.has(key)) {
      const seed=[...key].reduce((v,c)=>(Math.imul(v,31)+c.charCodeAt(0))>>>0,26886380);
      cache.set(key,combatPlannerFight(node,area,player,trials,seed));
    }
    return cache.get(key);
  }
  if (!target.kind) return fight(target.node,target.area);
  const reward=target.kind==='dungeon'?combatPlannerLoot({data:{Drops:target.node.data.Rewards}}):{gp:0,loot:0,drops:new Map()};
  let time=0,xpDamage=0,prayerXP=0,slayerXP=0,slayerCoins=0;
  const parts=[];
  const waves=target.kind==='dungeon'
    ? (target.node.data.Enemies||[]).map(w=>({count:w.Count,options:w.Enemies.map(x=>({
      node:publicNode('Enemy',x.Enemy),area:target.node,weight:x.Weight
    }))}))
    : [{count:1,options:target.master.targets}];
  if (!waves.length || target.master?.missing) return null;
  for (const {options,count} of waves) {
    const total=options.reduce((sum,x)=>sum+x.weight,0);
    if (!(total>0)) return null;
    for (const x of options.filter(row=>row.weight>0)) {
      const row=fight(x.node,x.area);
      if (!row || row.kills===0) return null;
      const weight=x.weight/total*count;
      parts.push({row,weight});
      if (target.kind==='slayer') {
        reward.gp+=row.reward.gp*weight;
        reward.loot+=row.reward.loot*weight;
        for (const [id,drop] of row.reward.drops) {
          const combined=reward.drops.get(id)||{units:0,miss:1};
          combined.units+=drop.units*weight;
          combined.miss-=(1-drop.miss)*weight;
          reward.drops.set(id,combined);
        }
        const slayer=combatSlayerRewards(row.node);
        slayerXP+=slayer.xp*weight;
        if (bare(target.node.data.RewardCurrency)==='SlayerCoins') slayerCoins+=slayer.coins*weight;
      }
      const attempts=1/(row.kills??1);
      time+=row.time*weight*attempts;
      xpDamage+=row.xpDamage*weight*attempts;
      prayerXP+=(row.prayerXP||0)*weight*attempts;
    }
  }
  return {node:target.node,time,xpDamage,prayerXP,reward,parts,benchmark:true,aggregate:true,
    ...(target.kind==='slayer'?{slayerXP,slayerCoins}:{})};
}

function combatSupplyCostPerAttack(player) {
  const runes=player.runes.reduce((sum,x)=>sum+x.Quantity*moneyQuote(x.Item),0);
  return runes+(player.ammo?moneyQuote(player.ammo.id):0);
}

function combatPlannerRate(result,player,xpSkill) {
  if (!result?.time || !Number.isFinite(result.time)) return null;
  const scale=3600/result.time,kills=(result.kills??1)*scale;
  const xpPerDamage=xpSkill ? (player.xp[xpSkill]||0) : Object.values(player.xp).reduce((a,b)=>a+b,0);
  const value=(result.reward.gp+result.reward.loot)*kills;
  const modeledParts=result.parts?.length&&result.parts.every(({row})=>row.trials&&row.kills>0&&row.deaths===0);
  const consumption=key=>modeledParts?result.parts.reduce((sum,{row,weight})=>sum+row[key]*weight/row.kills,0):result[key];
  const food=consumption('food')==null?null:consumption('food')*scale;
  const attacks=consumption('swings')==null?null:consumption('swings')*scale;
  const unitCost=combatSupplyCostPerAttack(player);
  const utilities=player.activeUtilities||[];
  const enemyAttacks=consumption('enemySwings');
  const utilityUses=player.utilityConsumptionUnknown?null:utilities.length?(enemyAttacks==null?null:enemyAttacks*scale):0;
  const utilityUnitCost=utilities.reduce((sum,item)=>sum+moneyQuote(item.id),0);
  const net=result.benchmark&&!modeledParts||attacks===null||food===null||utilityUses===null?null:
    value-attacks*unitCost-food*moneyQuote(player.input.food?.id)-utilityUses*utilityUnitCost;
  const xp=(xpPerDamage*result.xpDamage+((!xpSkill||xpSkill==='Prayer')?(result.prayerXP||0):0)+((!xpSkill||xpSkill==='Slayer')?(result.slayerXP||0)*player.slayerMultiplier:0))*scale;
  return {kills,xp,value,net,food,attacks,utilityUses,slayerCoins:result.slayerCoins==null?null:result.slayerCoins*scale,
    deaths:result.deaths==null?null:result.deaths*scale};
}

function combatPlannerChart(rows,metric,label) {
  const chart=rows.map((row,index)=>({row,index})).filter(({row})=>row.rate?.[metric]>0).slice(0,8);
  if (chart.length<2||metric==='deaths') return '';
  const max=Math.max(...chart.map(({row})=>row.rate[metric]));
  return '<ol class="combat-ranking" aria-label="'+escape(label)+'">'+chart.map(({row,index})=>
    '<li><button type="button" class="combat-target" data-result="'+index+'">'+icon(row.target.node)+escape(row.target.node.name)+'</button>'+
    '<meter min="0" max="'+max+'" value="'+row.rate[metric]+'" aria-label="'+escape(label)+'"></meter>'+
    '<strong>'+wikiSaveNumber(row.rate[metric])+'</strong></li>').join('')+'</ol>';
}

async function combatPlannerSession(target,player,hours,active,progress,trials=48) {
  const key=target.node.id+'/'+(target.area?.id||'');
  const seed=[...key].reduce((v,c)=>(Math.imul(v,31)+c.charCodeAt(0))>>>0,26886380);
  const batch=2, seconds=hours*3600;
  const averaged=['kills','deaths','survival','xpDamage','prayerXP','food','swings','enemySwings','damageTaken','aliveTime'];
  let summary;
  for(let n=0;n<trials;n+=batch) {
    progress('Simulating '+number(hours)+' h sessions · '+number(n)+' / '+number(trials));
    await new Promise(resolve=>setTimeout(resolve,0));
    if(!active())return null;
    const sample=combatPlannerFight(target.node,target.area,player,batch,(seed+Math.imul(n+1,2654435761))>>>0,seconds);
    if(!sample||sample.benchmark)return null;
    summary??={...sample,trials,...Object.fromEntries(averaged.map(key=>[key,0]))};
    for(const key of averaged)summary[key]+=sample[key]*batch/trials;
    summary.maxTaken=Math.max(summary.maxTaken,sample.maxTaken);
    summary.lowest=Math.min(summary.lowest,sample.lowest);
  }
  return summary;
}

function combatPlannerDetails(target,A,buildA,metric,xpSkill,hours) {
  const rate=combatPlannerRate(A,buildA,xpSkill);
  const title='<div class="combat-result-context"><h3>'+icon(target.node)+escape(target.node.name)+'</h3>'+
    (A?.aggregate||A?.benchmark?'<span>Benchmark</span>':'')+'</div>';
  if(!rate)return title+'<p>No estimate for this matchup.</p>';
  const value=(n,unit='')=>n==null?'—':numericCell(n,unit);
  const skillIcon=id=>icon(publicNode('Skill',id));
  const gpIcon=icon(publicNode('Currency','GoldPieces'));
  const summary=[
    [combatSwordsIcon(),target.kind==='dungeon'?'Clears per hour':'Kills per hour',value(rate.kills),A.survival==null?wikiSaveDuration(A.time)+' per attempt, including respawn':
      wikiSaveNumber(A.kills)+' expected over '+number(hours)+' h'],
    [skillIcon(xpSkill||'Attack'),'XP per hour',value(rate.xp),xpSkill||'All earned combat XP'],
    [gpIcon,'Gold per hour',moneyAmount(rate.net??rate.value).html,rate.net==null?'Gross coins and loot value':'Net of modeled supplies'],
    [buildA.input.food?icon(buildA.input.food):skillIcon('Cooking'),'Food per hour',buildA.input.food?value(rate.food):'—',buildA.input.food?.name||'No food selected'],
    [skillIcon('Hitpoints'),'Survival chance over '+number(hours)+' h',A.survival==null?'—':value(A.survival*100,'%'),
      A.survival==null?'Session estimate unavailable':number(Math.round(A.survival*A.trials))+' of '+number(A.trials)+' sessions survived']
  ];
  const runes=rate.attacks!=null&&buildA.runes.length?'<p>'+skillIcon('Runecrafting')+' Runes per hour · '+
    buildA.runes.map(x=>link(publicNode('Item',x.Item),true)+' ×'+wikiSaveNumber(x.Quantity*rate.attacks)).join(' · ')+'</p>':'';
  const utility=(buildA.activeUtilities||[]).length?'<p>Utility per hour · '+
    buildA.activeUtilities.map(item=>link(item,true)+' ×'+(rate.utilityUses==null?'—':wikiSaveNumber(rate.utilityUses))).join(' · ')+
    '. Assumes a continuous supply; consumed on incoming attack attempts.</p>':'';
  const failures=A.trials?Math.round(A.deaths*A.trials):null;
  const risk=A.survival!=null?'Average time alive: '+wikiSaveDuration(A.aliveTime)+'. Each session stopped at its first death.':
    A.aggregate?'Fights were evaluated separately. Survival over the full encounter is unavailable.':failures==null?'Survival is unavailable for this benchmark.':
    failures===0?'No deaths in '+number(A.trials)+' sampled fights. Each fight starts at full HP.':
      number(failures)+' of '+number(A.trials)+' sampled fights ended in death. Each fight starts at full HP.';
  const uncertainty=A.survival==null?'':(()=>{
    const n=A.trials,p=Math.min(1,Math.max(0,A.survival)),z=1.959963984540054,den=1+z*z/n;
    const center=(p+z*z/(2*n))/den, radius=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;
    const percent=x=>numericCell(Math.round(10000*x)/100,'%').html;
    return '<details><summary>How to read survival</summary><p>The 95% interval for the chance of surviving '+number(hours)+' h in this model runs from '+
      percent(Math.max(0,center-radius))+' to '+percent(Math.min(1,center+radius))+'. More sessions would narrow this range. Rates include time after death. '+
      'The model uses unlimited selected supplies and carries HP between fights. Passive regeneration is excluded.</p></details>';
  })();
  const loot=[...A.reward.drops].sort(([,a],[,b])=>b.miss-a.miss);
  const lootRows=loot.map(([id,x])=>[link(publicNode('Item',id),true),value(x.units*rate.kills),value(x.units*rate.kills*hours)]);
  if(A.reward.gp>0)lootRows.unshift([gpIcon+' Gold',moneyAmount(A.reward.gp*rate.kills),moneyAmount(A.reward.gp*rate.kills*hours)]);
  const breakdown=['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer'].map(skill=>
    [publicNode('Skill',skill),combatPlannerRate(A,buildA,skill).xp]).filter(([,xp])=>xp>0);
  const base=rate[metric];
  const pool=A?.parts||[];
  const blocks=target.kind==='slayer'&&['xp','kills','value','slayerCoins'].includes(metric)&&pool.length>1?pool.map(({row})=>{
    const filtered=pool.filter(x=>x.row!==row);
    const total=filtered.reduce((a,x)=>a+x.weight,0);
    const average=fn=>filtered.reduce((a,x)=>a+x.weight*fn(x.row),0)/total;
    const after=combatPlannerRate({time:average(r=>r.time/(r.kills??1)),xpDamage:average(r=>r.xpDamage/(r.kills??1)),
      reward:{gp:average(r=>r.reward.gp+r.reward.loot),loot:0},slayerXP:average(r=>combatSlayerRewards(r.node).xp),
      slayerCoins:bare(target.node.data.RewardCurrency)==='SlayerCoins'?average(r=>combatSlayerRewards(r.node).coins):0},buildA,xpSkill)?.[metric];
    return {row,after};
  }).sort((a,b)=>b.after-a.after):[];
  const blockTable=blocks.length?'<h3>Slayer target pool and blocks</h3><p>Effect of blocking one target with this setup. Assumes all other targets are eligible. Slayer rewards are base per kill on task. Reroll costs and task bonuses are excluded.</p>'+
    table(['Block target','Rate after block','Change'],blocks.map(x=>[link(x.row.node),numericCell(x.after),numericCell(base>0?100*(x.after/base-1):0,'%')]),true):'';
  return title+'<dl class="combat-result-summary">'+summary.map(([art,label,amount,note])=>
    '<div><dt>'+art+escape(label)+'</dt><dd>'+(amount?.html??amount)+'</dd><small>'+escape(note)+'</small></div>').join('')+'</dl>'+
    '<div class="combat-result-breakdown"><section><h4>Expected loot</h4>'+
    (lootRows.length?table(['Item','Per hour','In '+number(hours)+' h'],lootRows,true):'<p>No loot expected in this simulation.</p>')+
    '</section><section><h4>XP by skill</h4>'+
    (breakdown.length?table(['Skill','XP per hour','XP in '+number(hours)+' h'],breakdown.map(([skill,xp])=>[link(skill,true),value(xp),value(xp*hours)])):
      '<p>No XP expected in this simulation.</p>')+'</section></div>'+
    '<details class="combat-advanced"><summary>Survival chance and assumptions</summary><p>'+escape(risk)+' <a href="#/idle">Can I Idle?</a></p>'+uncertainty+runes+utility+
    (A.advanced?.length?'<p>Effects outside the model: '+escape(A.advanced.join(' · '))+'</p>':'')+'</details>'+blockTable;
}

function combatPresetRead(storage) {
  try {
    const data=JSON.parse(storage.getItem('melvor-wiki-combat-sets-v1')||'[]');
    return Array.isArray(data)?data.filter(x=>x&&typeof x.name==='string'&&x.name.trim()&&x.name.length<=50&&
      x.fields&&typeof x.fields==='object'&&!Array.isArray(x.fields)).slice(0,50):[];
  } catch { return []; }
}
function combatPresetWrite(storage,sets) {
  storage.setItem('melvor-wiki-combat-sets-v1',JSON.stringify(sets));
}
function combatCompareMarkup(target,A,B,buildA,buildB,metric,xpSkill,hours,continuous) {
  const a=combatPlannerRate(A,buildA,xpSkill),b=combatPlannerRate(B,buildB,xpSkill);
  const cell=(n,suffix='')=>Number.isFinite(n)?numericCell(n,suffix).html:'—';
  const rows=[
    [target.kind==='dungeon'?'Clears / h':'Kills / h',a?.kills,b?.kills,'',1],
    ['XP / h',a?.xp,b?.xp,'',1],
    ['Gross GP / h',a?.value,b?.value,' GP',1],
    ['Net GP / h',a?.net,b?.net,' GP',1],
    ['Food / h',a?.food,b?.food,'',-1],
    ['Utility items / h',a?.utilityUses==null?null:a.utilityUses*(buildA.activeUtilities||[]).length,
      b?.utilityUses==null?null:b.utilityUses*(buildB.activeUtilities||[]).length,'',-1],
    ['Survival chance',continuous?A.survival*100:null,continuous?B.survival*100:null,'%',1]
  ];
  return '<div class="combat-result-context"><h3>'+icon(target.node)+escape(target.node.name)+'</h3></div>'+
    '<p class="combat-matchup-note">'+(continuous?number(hours)+' h sessions · same encounter and sampling seeds':'Per-fight / wave benchmarks · session survival unavailable')+'</p>'+
    '<div class="combat-compare-scroll"><table class="combat-compare-table"><thead><tr><th>Metric</th><th>Setup A</th><th>Setup B</th><th aria-label="B, difference from A">B</th></tr></thead><tbody>'+
    rows.map(([label,x,y,suffix,direction])=>{
      const delta=Number.isFinite(x)&&Number.isFinite(y)?y-x:null;
      const better=delta==null||Math.abs(delta)<1e-8?'':delta*direction>0?'combat-compare-better':'combat-compare-worse';
      return '<tr><th scope="row">'+escape(label)+'</th><td>'+cell(x,suffix)+'</td><td>'+cell(y,suffix)+'</td>'+
        '<td class="'+better+'">'+(delta==null?'—':(delta>0?'+':'')+cell(delta,suffix==='%'?' pp':suffix))+'</td></tr>';
    }).join('')+'</tbody></table></div>'+
    '<details class="combat-advanced"><summary>Setup A details</summary>'+combatPlannerDetails(target,A,buildA,metric,xpSkill,hours)+'</details>'+
    '<details class="combat-advanced"><summary>Setup B details</summary>'+combatPlannerDetails(target,B,buildB,metric,xpSkill,hours)+'</details>';
}

function combatPlannerPage(container,params,save) {
  const targets=combatPlannerTargets(), categories=combatPlannerGroups();
  const byMonster=targets.filter(x=>x.node.type==='Enemy');
  const allMonsters=[...new Map(byMonster.slice().reverse().map(x=>[x.node.id,x])).values()]
    .sort((a,b)=>collator.compare(a.node.name,b.node.name));
  container.classList.add('combat-workspace');
  container.innerHTML='<p role="status" id="combat-import-status"></p>'+
    '<form id="combat-planner"><div class="combat-workbench">'+combatPlannerSetup()+
    '<section class="combat-panel combat-enemy" aria-labelledby="combat-enemy-title"><header class="combat-panel-header"><h2 id="combat-enemy-title">Encounter</h2></header>'+
    '<label class="combat-location-label">Location<select name="encounter-location"></select></label>'+
    '<div class="combat-location-targets" aria-label="Encounters in this location" hidden></div>'+
    '<div class="combat-matchup"></div>'+
    '<div hidden><div class="combat-fields">'+
    '<label>Category<select name="category">'+combatOption('','All targets')+categories.map(x=>combatOption(x,x)).join('')+'</select></label>'+
    '<label>Search<input type="search" name="query" placeholder="Monster, dungeon or master"></label>'+
    '<label>Rank by<select name="objective">'+[['xp','Combat XP'],...['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer'].map(x=>[x,x+' XP']),['kills','Kills or clears'],['slayerCoins','Slayer Coins'],['net','Gold']].map(x=>combatOption(...x)).join('')+'</select></label>'+
    '<button type="submit" data-rank-location>Compare encounters</button></div></div></section></div>'+
    '<section class="combat-panel combat-output" aria-labelledby="combat-output-title"><header class="combat-panel-header"><h2 id="combat-output-title">Results</h2>'+
    '<div class="combat-run-controls"><label>Simulation length <span><input aria-label="Simulation length in hours" type="number" name="hours" value="24" min="1" max="24" step="1" required> h</span></label>'+
    '<button type="submit" class="combat-primary">Simulate</button></div></header>'+
    '<p id="combat-run-status" class="combat-run-status" role="status">Choose an encounter and simulate to see your rates.</p>'+
    '<div id="combat-target-detail"></div><div id="combat-results"></div></section></form>'+
    '<details id="combat-optimize" class="combat-advanced"><summary>Find my best setup</summary>'+
    '<div class="combat-fields"><label>To farm <select id="combat-opt-skill">'+
    combatOption('','Combat XP')+['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer'].map(x=>combatOption(x,x+' XP')).join('')+combatOption('gold','Gold')+
    '</select></label><label>Encounter <select id="combat-opt-target"></select></label>'+
    '<label class="combat-toggle"><input type="checkbox" id="combat-opt-safe"> Idle Safe Only</label>'+
    '<button type="button" id="combat-opt-run">Simulate</button></div>'+
    '<p role="status" id="combat-opt-status"></p><div id="combat-opt-results"></div></details>'+
    '<details class="combat-advanced"><summary>Simulation coverage</summary><p>Encounter rankings sample individual fights. Select an enemy to simulate continuous combat for the chosen duration. The model uses unlimited selected supplies and includes accuracy, protection, armour, combat triangle, critical hits, darkness, Auto Eat and respawn time.</p>'+
    '<p>Special attacks, ward and unsupported effects use a normal-attack benchmark. Dungeon and Slayer results combine individual fight rates; they do not give a death rate for a complete run. Costs use base sale prices and exclude prayer points and charge savings. Selected utility charms are assumed to remain stocked throughout the session. For enemy-style charms the charge trigger is not yet modeled; net profit is withheld. The owned gear optimizer does not search utility combinations.</p></details>';
  const form=container.querySelector('#combat-planner'), root=form.querySelector('.combat-setup');
  const feedback=container.querySelector('#combat-run-status'), results=container.querySelector('#combat-results'), detail=container.querySelector('#combat-target-detail');
  const importStatus=container.querySelector('#combat-import-status');
  const field=(root,name)=>root.querySelector('[name="'+name+'"]');
  field(form,'query').value=params.get('q')||'';
  const locationFilter=field(form,'encounter-location'), categoryFilter=field(form,'category');
  const encounterChoices=form.querySelector('.combat-location-targets');
  const matchup=form.querySelector('.combat-matchup');
  const runButton=form.querySelector('.combat-primary');
  let exactTarget='';
  const locationFor=row=>row.area||(row.kind?row.node:null);
  function pool(allLocations=false) {
    const name=categoryFilter.value;
    return name==='All Monsters'?(allLocations?byMonster:allMonsters):name?targets.filter(x=>x.category===name):targets;
  }
  function locations(picked='') {
    const groups=Map.groupBy(pool(true).filter(locationFor),row=>row.category);
    const ids=new Set();
    locationFilter.innerHTML=categories.map(category=>{
      const nodes=[...new Map((groups.get(category)||[]).map(row=>[locationFor(row).id,locationFor(row)])).values()]
        .sort((a,b)=>collator.compare(a.name,b.name));
      for(const node of nodes) ids.add(node.id);
      return nodes.length?'<optgroup label="'+escape(category)+'">'+nodes.map(node=>combatOption(node.id,node.name)).join('')+'</optgroup>':'';
    }).join('');
    locationFilter.disabled=!ids.size;
    if(ids.has(picked))locationFilter.value=picked;
    const local=locationFilter.value?pool(true).filter(t=>locationFor(t)?.id===locationFilter.value):[];
    encounterChoices.hidden=!local.length;
    encounterChoices.innerHTML=local.map(t=>'<button type="button" class="combat-target" data-encounter="'+escape(t.node.id)+'" aria-pressed="'+(t.node.id===exactTarget)+'">'+
      icon(t.node)+'<span>'+escape(t.node.name)+'</span></button>').join('');
  }
  locations(publicNode('CombatArea','GolbinForest')?.id);
  let images={};
  const pickerTypes={stance:'AttackStance',spell:'MagicSpell',prayer:'Prayer',prayer2:'Prayer',imbuement:'Imbuement'};
  const unarmed=publicNode('Item','DefaultWeapon');
  const selectedWeapon=root=>publicNode('Item',field(root,'Weapon').value)||unarmed;
  const pickers=[...root.querySelectorAll('select[data-picker]')].map(select=>combatGearPicker(select,(key,value)=>{
    const node=publicNode(pickerTypes[key]||'Item',value);
    const slot=publicNode('EquipmentSlot',key)||publicNode('ToolbeltSlot',key);
    const group={CombatUtility1:'Agility',CombatUtility2:'Agility',food:'Cooking',spell:'Magic',imbuement:'Runecrafting',prayer:'Prayer',prayer2:'Prayer'}[key];
    const type=slot&&(idleData().data('EquipmentType',slot.data.FitsType)||idleData().data('ToolbeltSlotType',slot.data.FitsType));
    const fallback=type?.Icon||(group&&publicNode('Skill',group)?.image);
    const art=node?.image||fallback;
    return art?(images[art]||imageSource(art)):'';
  }));
  function updateStances(root) {
    const weapon=selectedWeapon(root)?.data.Capabilities?.['MelvorBase:Weapon'];
    const ids=publicNode('WeaponType',weapon?.Type)?.data.Stances||[];
    const select=field(root,'stance'), old=select.value;
    select.innerHTML=ids.map(id=>{
      const node=publicNode('AttackStance',id);
      return node?combatOption(node.id,node.name):'';
    }).join('');
    if (ids.includes(old)) select.value=old;
  }
  let ownedContext=null, setupPassives, optimizeRun=0, optimizeChoices=[], optimizeResult=null;
  function update(root,renderUI=true) {
    const levels=Object.fromEntries([...root.querySelectorAll('input[type=number][name]')].map(el=>[el.name,+el.value]));
    const keyStats=root.querySelector('.combat-key-stats');
    if(Object.values(levels).some(n=>!Number.isInteger(n)||n<1||n>99)){
      const invalid=['Enter integer combat levels between 1 and 99.'];
      if(renderUI){keyStats.hidden=false;keyStats.textContent=invalid[0];refreshMatchup({invalid});}
      return {invalid};
    }
    const ammoField=field(root,'Ammo');
    if(ammoField){
      ammoField.disabled=combatWeaponUsesOwnAmmo(selectedWeapon(root));
      if(ammoField.disabled)ammoField.value='';
    }
    const slots=new Map((byType.get('EquipmentSlot')||[]).flatMap(slot=>{
      const item=publicNode('Item',field(root,bare(slot.id))?.value);
      return item?[[slot.id,item]]:[];
    }));
    const select=(type,name)=>publicNode(type,field(root,name).value);
    if(renderUI){pickers.forEach(refresh=>refresh());
    root.querySelector('[data-stance-choices]').innerHTML=[...field(root,'stance').options].map(option=>{
      const stance=publicNode('AttackStance',option.value);
      return '<button type="button" data-stance="'+escape(option.value)+'" aria-pressed="'+option.selected+'">'+icon(stance)+escape(stance.name)+'</button>';
    }).join('');}
    const weapon=selectedWeapon(root), equipment=[...slots.values()];
    if(weapon===unarmed&&unarmed)equipment.push(unarmed);
    const utilities=combatUtilitySlotIds().map(id=>select('Item',id)).filter(Boolean);
    const build=combatPlannerBuild({levels,slots,equipment,weapon,utilities,stance:select('AttackStance','stance'),
      food:select('Item','food'),tier:+field(root,'tier').value,spell:select('MagicSpell','spell'),
      prayer:select('Prayer','prayer'),prayer2:select('Prayer','prayer2'),imbuement:select('Imbuement','imbuement'),passives:setupPassives,
      simulateCrits:true,simulateDarkness:true});
    for(const node of [...slots.values(),...utilities,build.input?.spell,build.input?.prayer,build.input?.prayer2,build.input?.imbuement].filter(Boolean)){
      for(const gates of [guideV2ReqList(node),node.data.SecondaryRequirements||[],node.data.DisplayRequirements||[]]){
        const groups=[];
        for(const gate of gates){if(gate.Data?.IsOr&&groups.length)groups[groups.length-1].push(gate);else groups.push([gate]);}
        for(const group of groups){
          if(!group.every(g=>bare(g.Type)==='Level'&&levels[bare(g.Data?.Component?.Entity||'')]!=null))continue;
          if(!group.some(g=>levels[bare(g.Data.Component.Entity)]>=g.Data.Level))
            build.invalid.push(node.name+' requires '+group.map(g=>bare(g.Data.Component.Entity)+' '+g.Data.Level).join(' or ')+'.');
        }
      }
    }
    if(renderUI){keyStats.hidden=!build.invalid.length;keyStats.textContent=build.invalid.join(' ');refreshMatchup(build);}
    return build;
  }
  function currentTargets(compare=false) {
    const query=field(form,'query').value.trim().toLowerCase();
    const area=query&&!exactTarget?'':locationFilter.value;
    return pool(Boolean(area)).filter(target=>(!area||locationFor(target)?.id===area)&&
      (!compare&&exactTarget?target.node.id===exactTarget:(target.node.name+' '+(target.area?.name||'')).toLowerCase().includes(query)));
  }
  function refreshMatchup(build) {
    const target=currentTargets()[0];
    encounterChoices.hidden=!encounterChoices.children.length||Boolean(field(form,'query').value.trim()&&!exactTarget);
    for(const button of encounterChoices.querySelectorAll('[data-encounter]'))button.setAttribute('aria-pressed',String(button.dataset.encounter===target?.node.id));
    if(!target||build.invalid.length) {
      matchup.replaceChildren();
      return;
    }
    if(target.kind) {
      const count=target.kind==='slayer'?target.master.targets.length:target.node.data.Enemies?.reduce((sum,wave)=>sum+wave.Count,0);
      matchup.innerHTML='<p class="combat-matchup-note">'+(count?number(count)+(target.kind==='slayer'?' possible targets':' enemies per clear'):'Encounter rates')+'</p>';
      return;
    }
    const sample=combatPlannerFight(target.node,target.area,build,0,0,3600);
    const stats=sample?.matchup;
    if(!stats) {matchup.replaceChildren();return;}
    const display=(n,suffix='')=>numericCell(Math.round(n*100)/100,suffix).html;
    const style=(value,stance)=>icon(publicNode('Skill',value==='Melee'?'Attack':value))+escape(stance||value);
    const rows=[
      [icon(publicNode('Skill','Hitpoints'))+' Hitpoints',display(stats.playerHP),display(stats.enemyHP)],
      [combatSwordsIcon()+' Stance',style(stats.playerStyle,stats.playerStance),style(stats.enemyStyle,stats.enemyStance)],
      [combatStatsStatIcon('HitChance')+' Hit chance',display(sample.probability*100,'%'),display(sample.incoming*100,'%')],
      [combatStatsStatIcon('MaxHit')+' Max hit',display(stats.playerHitMax),display(stats.enemyHitMax)],
      [combatStatsStatIcon('AttackInterval')+' Attack speed',display(stats.playerInterval,' s'),display(stats.enemyInterval,' s')],
      [combatStatsStatIcon('Resistance')+' Resistance',display(stats.playerResistance*100,'%'),display(stats.enemyResistance*100,'%')]
    ];
    matchup.innerHTML='<table><thead><tr><th scope="col">Matchup</th><th scope="col">You</th><th scope="col">'+link(target.node)+'</th></tr></thead>'+
      '<tbody>'+rows.map(([label,you,enemy])=>'<tr><th scope="row">'+label+'</th><td>'+you+'</td><td>'+enemy+'</td></tr>').join('')+'</tbody></table>';
  }
  function defaultSetup(root) {
    for (const el of root.querySelectorAll('input[type=number], select[name]')) el.value=el.defaultValue??el.options?.[0]?.value??'';
    field(root,'stance').value='';
    setupPassives=undefined;
    importStatus.textContent='';
    updateStances(root);
    update(root);
  }
  const setupStates={A:null,B:null};
  let activeSetup='A',initializedSetups=false;
  const compareToggle=root.querySelector('[data-compare-setups]');
  const presetSelect=root.querySelector('[data-preset-select]'),presetName=root.querySelector('[data-preset-name]');
  const presetStatus=root.querySelector('.combat-preset-status');
  const presetLoad=root.querySelector('[data-preset-load]'),presetDelete=root.querySelector('[data-preset-delete]');
  let storage=null;
  try {storage=window.localStorage;} catch {}
  let presets=storage?combatPresetRead(storage):[];
  function snapshot() {
    return {fields:Object.fromEntries([...root.querySelectorAll('input[type=number][name],select[name]')].map(el=>[el.name,el.value])),passives:setupPassives};
  }
  function applySnapshot(state,renderUI=true) {
    for(const el of root.querySelectorAll('input[type=number][name],select[name]')) {
      if(el.name==='stance')continue;
      const value=state.fields[el.name];
      if(el.tagName==='SELECT')el.value=[...el.options].some(o=>o.value===value)?value:el.options[0]?.value||'';
      else el.value=typeof value==='string'?value:el.defaultValue;
    }
    setupPassives=state.passives;
    root.querySelector('[data-levels-value]').value='';
    updateStances(root);
    const stance=field(root,'stance');
    if([...stance.options].some(o=>o.value===state.fields.stance))stance.value=state.fields.stance;
    return update(root,renderUI);
  }
  function showSetupTabs() {
    for(const button of root.querySelectorAll('[data-edit-setup]'))button.setAttribute('aria-pressed',String(button.dataset.editSetup===activeSetup));
    root.querySelector('[data-copy-setup]').textContent=activeSetup==='A'?'Copy A to B':'Copy B to A';
  }
  function changeSetup(id) {
    if(id===activeSetup)return;
    setupStates[activeSetup]=snapshot();
    activeSetup=id;
    applySnapshot(setupStates[id]);
    showSetupTabs();clearRun();
  }
  function comparisonBuilds() {
    setupStates[activeSetup]=snapshot();
    const A=applySnapshot(setupStates.A,false),B=applySnapshot(setupStates.B,false);
    applySnapshot(setupStates[activeSetup]);
    return [A,B];
  }
  function refreshPresets(selected='') {
    presetSelect.innerHTML=combatOption('','Choose a setup')+presets.map(p=>combatOption(p.name,p.name)).join('');
    if(presets.some(p=>p.name===selected))presetSelect.value=selected;
    presetLoad.disabled=presetDelete.disabled=!presetSelect.value;
  }
  function savePresets(next,selected,message) {
    try {
      if(!storage)throw new Error('Storage unavailable');
      combatPresetWrite(storage,next);presets=next;refreshPresets(selected);presetStatus.textContent=message;
    } catch {presetStatus.textContent='Could not save locally. Browser storage is unavailable or full.';}
  }
  refreshPresets();
  presetSelect.addEventListener('change',()=>{presetLoad.disabled=presetDelete.disabled=!presetSelect.value;if(presetSelect.value)presetName.value=presetSelect.value;});
  root.querySelector('[data-preset-save]').addEventListener('click',()=>{
    const name=presetName.value.trim();
    if(!name){presetStatus.textContent='Enter a setup name.';presetName.focus();return;}
    const current=snapshot();
    if(update(root).invalid.length){presetStatus.textContent='Check your setup before saving.';return;}
    const existing=presets.find(p=>p.name===name);
    if(!existing&&presets.length>=50){presetStatus.textContent='Delete a saved setup before adding another.';return;}
    if(existing&&!window.confirm('Replace saved setup "'+name+'"?'))return;
    savePresets([...presets.filter(p=>p.name!==name),{name,fields:current.fields}],name,'Setup '+activeSetup+' saved.');
  });
  presetLoad.addEventListener('click',()=>{
    const preset=presets.find(p=>p.name===presetSelect.value);
    if(!preset)return;
    applySnapshot({fields:preset.fields,passives:ownedContext?.passives});
    setupStates[activeSetup]=snapshot();clearRun();presetStatus.textContent='Loaded into setup '+activeSetup+'.';
  });
  presetDelete.addEventListener('click',()=>{
    const name=presetSelect.value;
    if(name&&window.confirm('Delete saved setup "'+name+'"?'))savePresets(presets.filter(p=>p.name!==name),'','Saved setup deleted.');
  });
  presetName.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();root.querySelector('[data-preset-save]').click();}});
  defaultSetup(root);
  if(location.protocol!=='file:') import('./combat-icons.js').then(module=>{
    if (form.isConnected) {
      Object.assign(images,module.default);
      update(root);
      if (optimizeResult) showOptimization();
    }
  }).catch(()=>{});
  form.addEventListener('click',event=>{
    const edit=event.target.closest('[data-edit-setup]');
    if(edit){changeSetup(edit.dataset.editSetup);return;}
    if(event.target.closest('[data-copy-setup]')){
      const other=activeSetup==='A'?'B':'A';
      if(!window.confirm('Replace setup '+other+' with setup '+activeSetup+'?'))return;
      setupStates[activeSetup]=snapshot();
      setupStates[other]={fields:{...setupStates[activeSetup].fields},passives:setupStates[activeSetup].passives};
      compareToggle.checked=true;changeSetup(other);return;
    }
    if(event.target.closest('[data-reset-combat]')) {
      defaultSetup(root);
      clearRun();
      return;
    }
    const encounter=event.target.closest('[data-encounter]');
    if(encounter) {
      exactTarget=encounter.dataset.encounter;
      field(form,'query').value='';
      form.requestSubmit(runButton);
      return;
    }
    const button=event.target.closest('[data-stance]');
    if(!button)return;
    const value=button.dataset.stance;
    field(root,'stance').value=value;
    update(root);
    clearRun();
    [...root.querySelectorAll('[data-stance]')].find(row=>row.dataset.stance===value)?.focus();
  });
  form.addEventListener('input',event=>{
    if(event.target.closest('.combat-presets'))return;
    if(event.target===compareToggle){clearRun();return;}
    if(['category','encounter-location','query'].includes(event.target.name))exactTarget='';
    if(event.target===categoryFilter)locations();
    if(event.target===locationFilter) {
      locations(locationFilter.value);
      field(form,'query').value='';
    }
    if(event.target.matches('[data-levels-value]')) {
      if(!event.target.value||!event.target.validity.valid)return;
      for(const level of root.querySelectorAll('.combat-levels input'))level.value=event.target.value;
    }else if(event.target.closest('.combat-levels')) {
      root.querySelector('[data-levels-value]').value='';
    }
    if(!event.target.closest('.combat-picker-popup')&&(root.contains(event.target)||['category','encounter-location','query'].includes(event.target.name))){
      if(event.target.name==='Weapon')updateStances(root);
      update(root);
    }
    if(!event.target.closest('.combat-picker-popup'))clearRun();
  });
  let run=0, selectedResult=0;
  function clearRun() {
    ++run;
    results.replaceChildren();
    detail.replaceChildren();
    feedback.textContent='Choose an encounter and simulate to see your rates.';
  }
  const optTarget=container.querySelector('#combat-opt-target'), optSkill=container.querySelector('#combat-opt-skill');
  const optSafe=container.querySelector('#combat-opt-safe');
  const optButton=container.querySelector('#combat-opt-run'), optOutput=container.querySelector('#combat-opt-results');
  const optStatus=container.querySelector('#combat-opt-status');
  const areaIndex=new Map(idleData().areas.map(area=>[area.node.id,area]));
  let optEntries=[];
  function showOptimization() {
    const {result,skill}=optimizeResult;
    const rendered=combatOptimizeMarkup(result,ownedContext,skill,node=>privateWikiIcon(node,images));
    optOutput.innerHTML=rendered.html;
    optimizeChoices=rendered.choices;
  }
  function resetOptimization(save) {
    ++optimizeRun;
    optimizeResult=null;
    optimizeChoices=[];
    optOutput.replaceChildren();
    ownedContext=save?combatOwnedContext(save):null;
    optEntries=ownedContext?targets.map(target=>combatOptimizeEncounter(target,ownedContext,areaIndex)).filter(Boolean):[];
    optTarget.innerHTML=combatOption('','All Available')+categories.map(category=>{
      const options=optEntries.map((entry,i)=>({entry,i})).filter(({entry})=>entry.target.category===category);
      return options.length?'<optgroup label="'+escape(category)+'">'+options.map(({entry:{target},i})=>
        combatOption(String(i),target.node.name+(target.area?' · '+target.area.name:''))).join('')+'</optgroup>':'';
    }).join('');
    optButton.disabled=optSkill.disabled=optTarget.disabled=optSafe.disabled=!optEntries.length;
    optStatus.textContent=save?(optEntries.length?'Uses your bank, equipped gear and unlocked bonuses.':'No eligible encounters found in this save.'):
      'Import a save to search your inventory.';
  }
  optButton.addEventListener('click',async()=>{
    if (!ownedContext || optButton.disabled) return;
    const ticket=++optimizeRun, context=ownedContext, skill=optSkill.value;
    const entries=optTarget.value===''?optEntries:[optEntries[+optTarget.value]].filter(Boolean);
    if(!entries.length){optStatus.textContent='No eligible encounters found.';return;}
    const safeOnly=optSafe.checked;
    const active=()=>form.isConnected&&optimizeRun===ticket;
    const progress=message=>{ if (active()) optStatus.textContent=message; };
    update(root);
    optButton.disabled=optTarget.disabled=optSkill.disabled=optSafe.disabled=true;
    optimizeResult=null;
    optOutput.replaceChildren();
    if (location.protocol!=='file:') import('./guide-icons.js').then(module=>{
      Object.assign(images,module.default);
      if (active()&&optimizeResult) showOptimization();
    }).catch(()=>{});
    progress('Reading owned gear…');
    try {
      await new Promise(resolve=>setTimeout(resolve,0));
      const {players,count}=await combatOptimizeBuilds(context,skill,progress,active,{simulateCrits:true,simulateDarkness:true,trainingXPOnly:skill!=='gold'});
      if (!active()) return;
      if (!players.length) { progress('No eligible weapon, ammunition or combat spell combinations found.'); return; }
      const duration=field(form,'hours');
      const hours=duration.validity.valid?+duration.value:+duration.defaultValue;
      const result=await combatOptimizeRank(players,entries,skill,progress,active,context,safeOnly,hours);
      if (!active()) return;
      optimizeResult={result,skill};
      showOptimization();
      progress(number(count)+' loadouts explored · '+number(players.length)+' finalists · '+number(entries.length)+' encounters checked.');
    } catch(error) {
      progress('Could not finish this search. Try a single encounter.');
      console.error('Combat optimizer search failed',error);
    } finally {
      if (active()) optButton.disabled=optTarget.disabled=optSkill.disabled=optSafe.disabled=false;
    }
  });
  optOutput.addEventListener('click',event=>{
    const button=event.target.closest('[data-opt-apply]');
    const player=button&&optimizeChoices[+button.dataset.optApply];
    if (!player) return;
    const {input}=player;
    for (const [id,level] of Object.entries(input.levels)) field(root,id).value=level;
    for (const slot of byType.get('EquipmentSlot')||[]) {
      const item=input.slots.get(slot.id);
      field(root,bare(slot.id)).value=item===unarmed?'':item?.id||'';
    }
    for (const id of ['food','spell','prayer','prayer2','imbuement']) field(root,id).value=input[id]?.id||'';
    combatUtilitySlotIds().forEach((id,i)=>{field(root,id).value=input.utilities?.[i]?.id||'';});
    field(root,'tier').value=String(input.tier);
    setupPassives=input.passives;
    updateStances(root);
    field(root,'stance').value=input.stance.id;
    update(root);
    root.scrollIntoView({block:'start'});
    const target=targets.find(t=>t.node.id===button.dataset.optTarget&&(t.area?.id||'')===button.dataset.optArea);
    if(target) {
      categoryFilter.value=target.category;
      locations(locationFor(target)?.id);
      exactTarget=target.node.id;
      field(form,'query').value=target.node.name;
      field(form,'objective').value=optSkill.value==='gold'?'net':optSkill.value||'xp';
      form.requestSubmit(runButton);
    }
  });
  function loadSave(save) {
      if(initializedSetups){setupStates[activeSetup]=snapshot();activeSetup='A';}
      resetOptimization(save);
      ++run;
      results.replaceChildren();
      detail.replaceChildren();
      feedback.textContent='';
      if (!save) {
        defaultSetup(root);
        setupStates.A=snapshot();setupStates.B=initializedSetups?{fields:setupStates.B.fields,passives:undefined}:snapshot();
        initializedSetups=true;showSetupTabs();
        importStatus.textContent='';
        return;
      }
      defaultSetup(root);
      for (const [id,xp] of save.skills) {
        const el=[...root.querySelectorAll('input[type=number]')].find(input=>input.name===id);
        if (el) el.value=wikiSaveLevel(xp);
      }
      for (const slot of byType.get('EquipmentSlot')||[]) {
        const el=field(root,bare(slot.id)), item=save.equipment.slots.get(slot.id)||save.equipment.slots.get(bare(slot.id));
        el.value=item?.id===unarmed?.id?'':item?.id||'';
      }
      combatUtilitySlotIds().forEach(id=>{const belt=save.toolbelts?.get('Combat'),item=belt?.get(namespaced(id))||belt?.get(id);field(root,id).value=item?.id||'';});
      field(root,'food').value=save.combatFood;
      field(root,'spell').value=save.magic[0]||'';
      field(root,'imbuement').value=save.magic[1]||'';
      field(root,'prayer').value=field(root,'prayer2').value='';
      field(root,'tier').value=String([3,2].find(t=>save.shop.get(namespaced('AutoEat'+t))>0)||1);
      setupPassives=ownedContext?.passives;
      updateStances(root);
      update(root);
      setupStates.A=snapshot();setupStates.B=initializedSetups?{fields:setupStates.B.fields,passives:setupPassives}:snapshot();
      initializedSetups=true;showSetupTabs();
      importStatus.textContent='Setup A loaded from save.';
  }
  loadSave(save);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const comparing=compareToggle.checked&&!event.submitter?.matches('[data-rank-location]');
    const [A,B]=comparing?comparisonBuilds():[update(root),null],current=++run;
    results.replaceChildren(); detail.replaceChildren();
    if(A.invalid.length||B?.invalid.length){feedback.textContent=comparing?'Check setup '+[A.invalid.length?'A':'',B?.invalid.length?'B':''].filter(Boolean).join(' and ')+': '+[...A.invalid,...(B?.invalid||[])].join(' '):'Check your setup above.';return;}
    feedback.textContent='Simulating encounters…';
    const objective=field(form,'objective'), hours=+field(form,'hours').value;
    const selected=objective.value, xpSkill=['xp','kills','net','slayerCoins'].includes(selected)?'':selected;
    const metric=xpSkill?'xp':selected;
    const label=objective.selectedOptions[0].textContent+' / h';
    const ranking=event.submitter?.matches('[data-rank-location]');
    const matches=currentTargets(ranking);
    const candidates=ranking?matches:matches.slice(0,1);
    if(comparing){
      const target=candidates[0];
      if(!target){feedback.textContent='Choose an encounter.';return;}
      const active=()=>form.isConnected&&current===run;
      requestAnimationFrame(async()=>{
        if(!active())return;
        try{
          let a=combatPlannerRun(target,A,new Map()),b=combatPlannerRun(target,B,new Map()),continuous=false;
          if(a&&b&&!a.benchmark&&!b.benchmark&&!target.kind){
            feedback.textContent='Simulating setup A…';
            const fullA=await combatPlannerSession(target,A,hours,active,()=>{});
            if(!active())return;
            feedback.textContent='Simulating setup B…';
            const fullB=await combatPlannerSession(target,B,hours,active,()=>{});
            if(!active())return;
            if(fullA&&fullB){a=fullA;b=fullB;continuous=true;}
          }
          if(!active())return;
          detail.innerHTML=combatCompareMarkup(target,a,b,A,B,metric,xpSkill,hours,continuous);
          feedback.textContent='';
        }catch(error){if(active())feedback.textContent='Could not compare these setups.';console.error(error);}
      });
      return;
    }
    requestAnimationFrame(async()=>{
      if (!form.isConnected || current!==run) return;
      const cache=new Map(), rows=[];
      for(const [index,target] of candidates.entries()){
        if(!form.isConnected||current!==run)return;
        const data=combatPlannerRun(target,A,cache);
        rows.push({target,data,rate:combatPlannerRate(data,A,xpSkill)});
        if(index%10===9)await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(!form.isConnected||current!==run)return;
      rows.sort((a,b)=>(b.rate?.[metric]??-Infinity)-(a.rate?.[metric]??-Infinity));
      feedback.textContent=rows.length?'':'No encounters match your filters.';
      if(!rows.length)return;
      const score=value=>value==null?'—':metric==='net'?moneyAmount(value):numericCell(value);
      const chart=combatPlannerChart(rows,metric,label);
      results.innerHTML=rows.length<2?'':'<details class="combat-advanced" open><summary>Encounter ranking · '+number(rows.length)+'</summary>'+chart+
        table(['Encounter','Location','Coverage',label],rows.map(({target,data,rate},i)=>[
          '<button type="button" class="combat-target" data-result="'+i+'">'+icon(target.node)+escape(target.node.name)+'</button>',
          target.area?link(target.area,true):escape(target.category),!data?'Unavailable':data.aggregate?(rate?.net==null?'Wave benchmark':'Sampled waves'):data.benchmark?'Benchmark':'96 sampled fights',
          score(rate?.[metric])]),true)+'</details>';
      async function openResult(index,scroll){
        const {target,data}=rows[index];
        const ticket=++selectedResult;
        const active=()=>form.isConnected&&current===run&&ticket===selectedResult;
        if(scroll)detail.scrollIntoView({block:'start'});
        if(!data||data.benchmark||target.kind) {
          detail.innerHTML=combatPlannerDetails(target,data,A,metric,xpSkill,hours);
          feedback.textContent='';
          return;
        }
        detail.replaceChildren();
        feedback.textContent='Simulating '+number(hours)+' h sessions…';
        const full=await combatPlannerSession(target,A,hours,active,()=>{});
        if(!active())return;
        detail.innerHTML=combatPlannerDetails(target,full||data,A,metric,xpSkill,hours);
        feedback.textContent=full?'':'Continuous simulation unavailable for this encounter.';
      }
      results.onclick=event=>{
        const button=event.target.closest('[data-result]');
        if(button)openResult(+button.dataset.result,true);
      };
      openResult(0,false);
    });
  });
  return {loadSave};
}
