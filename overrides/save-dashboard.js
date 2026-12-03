const wikiSaveInteger = wikiNumberFormat({useGrouping:'always',maximumFractionDigits:0});
const wikiSaveGP = value => wikiSaveInteger.format(value)+' GP';
const wikiSaveNumber = value => wikiNumberFormat({useGrouping:'always',maximumFractionDigits:2}).format(value);
const wikiSaveDuration = seconds => Number.isFinite(seconds) ? dropEstimateTime(seconds) : '—';

function wikiSaveRef(type,id) {
  if (!id) return '—';
  const node = publicNode(type,id);
  return node ? link(node,true) : escape(human(saveShort(id)));
}

function wikiSaveSection(id,title,body) {
  return '<section id="'+id+'"><h2>'+title+'</h2>'+body+'</section>';
}

function wikiSaveDetails(title,body,open=false) {
  return '<details'+(open?' open':'')+'><summary>'+title+'</summary>'+body+'</details>';
}

function wikiSaveItemCounts(items) {
  return [...items].map(([id,qty]) => wikiSaveRef('Item',id)+' ×'+wikiSaveNumber(qty)).join('<br>')||'—';
}

function wikiSaveTraining(save,analysis) {
  const {training,profile}=analysis;
  const rows = [...save.skills].map(([skill,xp]) => {
    const level=profile.levelFor(skill), candidates=training.get(skill)||[], best=candidates[0];
    const guide = payload.guides.skills[skill] ? '<a href="'+escape(route('guide',{id:skill}))+'">Training guide</a>' : '—';
    return [wikiSaveRef('Skill',skill),numericCell(level),trainingWholeXPCell(xp),level===99?'Max level':trainingWholeXPCell(Math.ceil(trainingXP(level+1)-xp)),
      best?link(best.node,true):guide,best?trainingWholeXPCell(best.activeRate*3600):'—',
      best?.sustain?trainingWholeXPCell(best.sustain*3600):'—',wikiSaveDuration(best?.time)];
  });
  const comparisons = [...training].map(([skill,choices]) => wikiSaveDetails(escape(human(skill)),
    table(['Action','Avg. action time','XP/h in action','XP/h incl. supplies','Actions from bank','Time to next level','Supply route'],choices.slice(0,12).map(choice => [
      link(choice.node,true),wikiSaveDuration(choice.activeTime),trainingWholeXPCell(choice.activeRate*3600),choice.sustain?trainingWholeXPCell(choice.sustain*3600):'—',
      Number.isFinite(choice.stockActions)?numericCell(choice.stockActions):'—',
      wikiSaveDuration(choice.time),[...new Set(moneyRouteSteps(choice.inputs).map(({path})=>link(path.node,true)))].join('<br>')||'—'
    ]),true)));
  return wikiSaveSection('save-training','Skills and training',
    '<p>Each recommendation targets your next level. Recipes use your bank first, then count the time to replace materials. Thieving counts unsuccessful attempts, stuns and replenishing food. The table compares repeatable methods with readable requirements.</p>'+
    table(['Skill','Level','XP','XP to next level','Train on','XP/h in action','XP/h incl. supplies','Time to next level'],rows,true)+
    (comparisons.length?'<h3>Compare unlocked actions</h3>'+comparisons.join(''):'')+
    '<p>Estimates use base rates plus supported Mining and Thieving bonuses. Farming, Ranching, Hunting, Agility and combat depend on additional state. See their skill guides and your recorded combat rates below.</p>');
}

function wikiSaveMoney(analysis) {
  const breakdown=analysis.gold.slice(0,5).map(({entry,cycle,rate,level,boosters}) => {
    const activeShare=cycle.actionSeconds/cycle.seconds;
    return wikiSaveDetails(escape(moneyStrategyName(entry)), '<p><strong>'+wikiSaveGP(rate)+'/h net</strong> = '+
      wikiSaveGP(cycle.gp*3600/cycle.seconds)+'/h gross − '+wikiSaveGP(cycle.cash*3600/cycle.seconds)+'/h in recurring costs.</p>'+
      '<p>In an average hour, spend '+wikiSaveDuration(3600*activeShare)+' on the main action and '+
      wikiSaveDuration(3600*(1-activeShare))+' replacing supplies.</p>'+
      (cycle.inputs.length?moneyRouteTable(cycle.inputs):'')+
      (boosters.length?table(['Booster used','Effect'],boosters.map(({node,mods})=>[readerBoosterName(node),
        mods.map(mod=>mod.Stat?wikiBonusText(mod,node):wikiAllBonusText({Global:[mod]},node)).join('<br>')
      ]),true):'')+'<p>'+moneyStrategyLink(entry,level)+'</p>');
  }).join('');
  return wikiSaveSection('save-gold','Money making',
    '<p>Best repeatable routes currently available out of the modeled methods. Profit is gold and sale value minus recurring GP costs. The hourly rate includes gathering, crafting and food replacement where applicable. Supported permanent and equipped boosters apply to the main action when the save confirms them.</p>'+
    (analysis.gold.length?'<div class="money-personal-filters combat-fields"><label>Skill <select data-personal-skill>'+['All',...new Set(analysis.gold.map(row=>row.entry.skill))].map(id=>moneyOption(id,id==='All'?'All skills':id,'All')).join('')+'</select></label>'+
      '<label>Search <input type="search" data-personal-query placeholder="Method or location"></label></div>'+
      '<div data-personal-ranking></div>':'<p>No positive repeatable GP route could be verified for this save.</p>')+
    (analysis.thievingMethods?.length?'<details class="money-thieving-coverage"><summary>Thieving method availability ('+number(analysis.thievingMethods.length)+')</summary>'+
      '<p>Shows all non-quest Thieving actions with an interval, including those omitted from the profit ranking. An unlocked action is not necessarily a profitable sustainable route.</p>'+
      '<div data-personal-coverage></div></details>':'')+
    (breakdown?'<h3>Profit breakdown</h3>'+breakdown:'')+
    '<p>Strategy pages offer separate setup comparisons. Combat history below shows what your own fights earned.</p>');
}

function wikiSaveBindMoney(panel,analysis) {
  const section=panel.querySelector('#save-gold');
  if(!section)return;
  const ranking=section.querySelector('[data-personal-ranking]'),skill=section.querySelector('[data-personal-skill]'),query=section.querySelector('[data-personal-query]');
  const coverage=section.querySelector('[data-personal-coverage]');
  const size=30;
  let page=1,coveragePage=1;
  const searchable=entry=>[entry.n.name,moneyStrategyName(entry),entry.skill,human(entry.n.data.Category||entry.n.data.Location||'')].join(' ').toLowerCase();
  function navigation(current,last,kind) {
    return '<div class="money-personal-pagination"><button type="button" data-'+kind+'-page="'+(current-1)+'"'+(current<=1?' disabled':'')+'>Previous</button>'+
      '<span>Page '+number(current)+' of '+number(last)+'</span><button type="button" data-'+kind+'-page="'+(current+1)+'"'+(current>=last?' disabled':'')+'>Next</button></div>';
  }
  function render() {
    const term=query?.value.trim().toLowerCase()||'';
    const filtered=analysis.gold.map((row,i)=>({...row,rank:i+1})).filter(row=>
      (!skill||skill.value==='All'||skill.value===row.entry.skill)&&(!term||searchable(row.entry).includes(term)));
    const last=Math.max(1,Math.ceil(filtered.length/size));page=Math.max(1,Math.min(last,page));
    if(ranking)wikiSavePrivateMarkup(ranking,'<p>'+number(filtered.length)+' matching methods · '+number(analysis.gold.length)+' ranked overall</p>'+
      (filtered.length?navigation(page,last,'money')+formatV2OriginalTable(['Rank','Strategy','Required skills','Est. net GP/h','Action per cycle','Supply time per cycle'],
        filtered.slice((page-1)*size,page*size).map(({entry,cycle,rate,level,rank})=>[
          String(rank),moneyStrategyLink(entry,level),moneyRequiredSkills(entry,cycle.inputs),{sort:rate,numeric:true,html:wikiSaveGP(rate)},
          wikiSaveDuration(cycle.actionSeconds),wikiSaveDuration(cycle.seconds-cycle.actionSeconds)
        ]),true)+navigation(page,last,'money'):'<p>No ranked methods match. Check Thieving method availability for omitted actions.</p>'));
    const methods=(analysis.thievingMethods||[]).filter(row=>!term||searchable(row.entry).includes(term));
    const max=Math.max(1,Math.ceil(methods.length/size));coveragePage=Math.max(1,Math.min(max,coveragePage));
    if(coverage)wikiSavePrivateMarkup(coverage,(methods.length?navigation(coveragePage,max,'coverage')+
      formatV2OriginalTable(['Action','Overall rank','Est. net GP/h','Status'],methods.slice((coveragePage-1)*size,coveragePage*size).map(row=>[
        link(row.entry.n,true),row.rank==null?'—':String(row.rank),row.rate==null?'—':moneyAmount(row.rate),
        escape(row.reason)
      ]),true)+navigation(coveragePage,max,'coverage'):'<p>No Thieving actions match this search.</p>'));
    if(term&&coverage)coverage.closest('details').open=true;
  }
  query?.addEventListener('input',()=>{page=coveragePage=1;render();});
  skill?.addEventListener('change',()=>{page=1;render();});
  section.addEventListener('click',event=>{
    const rank=event.target.closest('[data-money-page]'),diagnostic=event.target.closest('[data-coverage-page]');
    if(rank&&!rank.disabled){page=+rank.dataset.moneyPage;render();}
    if(diagnostic&&!diagnostic.disabled){coveragePage=+diagnostic.dataset.coveragePage;render();}
  });
  render();
}

function wikiSaveCombatHistory(save) {
  const records=[...save.combat].filter(([,r])=>r.count>0);
  if (!records.length) return '';
  const totalKills=records.reduce((sum,[,r])=>sum+r.count,0);
  const totalTime=records.reduce((sum,[,r])=>sum+Math.max(0,r.time),0);
  const rows=records.sort(([,a],[,b])=>b.count-a.count).map(([id,r]) => {
    const gp=r.currency.get('GoldPieces')||0n;
    const gross=Number(gp)+[...r.items].reduce((sum,[item,qty])=>sum+qty*moneyQuote(item),0);
    const xp=[...r.xp.values()].reduce((a,b)=>a+b,0);
    const details=wikiSaveDetails('View history','<p>Direct gold '+wikiSaveGP(gp)+'</p>'+
      (r.currency.size>1?'<p>'+[...r.currency].filter(([id])=>id!=='GoldPieces').map(([id,qty])=>wikiSaveRef('Currency',id)+' ×'+wikiSaveInteger.format(qty)).join('<br>')+'</p>':'')+
      '<p>'+wikiSaveItemCounts(r.items)+'</p><p>'+[...r.xp].map(([skill,value])=>wikiSaveRef('Skill',skill)+' '+wikiSaveNumber(value)+' XP').join('<br>')+'</p>');
    return [wikiSaveRef('Enemy',id),numericCell(r.count),wikiSaveDuration(r.time),wikiSaveDuration(r.time>0?r.time/r.count:NaN),
      r.time>0?wikiSaveGP(gross*3600/r.time):'—',r.time>0?numericCell(xp*3600/r.time):'—',details];
  });
  return wikiSaveSection('save-combat','Combat history','<p><strong>'+wikiSaveNumber(totalKills)+' kills</strong> in '+wikiSaveDuration(totalTime)+
    ' of fight time in the game’s retained loot history. GP/h is gross and excludes downtime, ammunition, food and other supplies. XP/h sums all skills that received XP.</p>'+
    table(['Monster','Kills','Fight time','Avg. kill','Gross GP/h','Total XP/h','Loot and XP'],rows,true));
}

function wikiSaveThievingHistory(save) {
  const rows=[...save.thieving].filter(([,r])=>r.count>0).sort(([,a],[,b])=>b.count-a.count).map(([id,r])=>{
    const gp = r.currency.get('GoldPieces')||0n;
    const loot = [...r.items].reduce((sum,[id,quantity])=>sum+moneyQuote(id)*quantity,0);
    return [wikiSaveRef('ThievingRecipe',id),numericCell(r.count),wikiSaveDuration(r.active),wikiSaveDuration(r.stunned),
      wikiSaveGP(gp),wikiSaveGP(loot),numericCell(r.xp.get('MelvorBase:Thieving')||0),
      wikiSaveDetails('Items',wikiSaveItemCounts(r.items))];
  });
  return rows.length ? wikiSaveSection('save-thieving','Thieving history',
    '<p>Successful stages, loot and recorded stun time for targets still in the game’s loot history. The clock in this log does not include every failed action.</p>'+
    table(['Target','Successful stages','Time stealing','Time stunned','Direct gold','Loot sale value','XP','Loot'],rows,true)) : '';
}

function wikiSaveLuckMoments(pool) {
  let actual=0,expected=0,variance=0,thirdBound=0,rolls=0;
  for(const {tables,drops,count} of pool){
    if(!Number.isSafeInteger(count)||count<=0)continue;
    const weights=new Map();
    for(const d of drops){
      if(!(d.p>0&&d.p<1&&d.expected>0&&Number.isFinite(d.expected)&&Number.isSafeInteger(d.observed)&&d.observed>=0))continue;
      // Normalize by mean stack on a successful roll; reward rarer item types logarithmically.
      weights.set(d.id,(1-Math.log(d.p))/(d.expected/(count*d.p)));
    }
    if(!weights.size)continue;
    for(const d of drops)if(weights.has(d.id))actual+=d.observed*weights.get(d.id);
    for(const {Chance=1,Table=[]} of tables){
      const total=Table.reduce((sum,e)=>sum+(e.Weight||0),0);
      if(!(total>0))continue;
      const outcomes=[];
      let mass=0,mean=0;
      for(const e of Table){
        const w=weights.get(e.Item),p=Chance*(e.Weight||0)/total;
        if(!(w>0&&p>0))continue;
        const low=e.MinQuantity??e.Quantity??1,high=e.MaxQuantity??low,width=high-low;
        const midpoint=(low+high)/2*w;
        outcomes.push({p,midpoint,within:width*(width+2)/12*w*w,low:low*w,high:high*w});
        mass+=p;mean+=p*midpoint;
      }
      if(!outcomes.length)continue;
      const miss=Math.max(0,1-mass);
      // A table rolls one mutually exclusive outcome; include covariance implicitly.
      let v=miss*mean*mean, maxDeviation=miss>0?Math.abs(mean):0;
      for(const o of outcomes){
        v+=o.p*(o.within+(o.midpoint-mean)**2);
        maxDeviation=Math.max(maxDeviation,Math.abs(o.low-mean),Math.abs(o.high-mean));
      }
      expected+=count*mean;variance+=count*v;
      // Upper bound on the third absolute central moment for Berry–Esseen.
      thirdBound+=count*v*maxDeviation;rolls+=count;
    }
  }
  return {actual,expected,variance,thirdBound,rolls};
}

function wikiSaveLuckScore(pool){
  const {actual,expected,variance,thirdBound}=wikiSaveLuckMoments(pool);
  if(!(expected>0&&variance>0)||!Number.isFinite(actual+expected+variance+thirdBound))return null;
  const sigma=Math.sqrt(variance);
  // Only publish an approximate normal percentile when the conservative
  // Berry–Esseen bound is small enough. Avoid false precision for sparse loot.
  if(.56*thirdBound/(variance*sigma)>.10)return null;
  const percentile=wikiLuckNormalTail((expected-actual)/sigma);
  return Math.round(100*Math.max(0,Math.min(1,percentile)))/10;
}

function wikiSaveLuck(save,analysis,demo=false) {
  const rows=[], thieving=[];
  const pool=[];
  for (const [id,record] of save.combat) {
    const node=publicNode('Enemy',id);
    const eligible=node&&record.count>0&&wikiLuckMonsterRolls(node,record,analysis.profile);
    if (!eligible) continue;
    const loot = node.data.Drops;
    const tables=loot?.ItemTables||[];
    const drops=wikiSaveExpectedLoot(tables,new Set((loot?.FixedItems||[]).map(x=>x.Item)),{...record,count:eligible.count});
    if(!eligible.approx)pool.push({tables,drops,count:eligible.count});
    for (const drop of drops) {
      rows.push([node,drop,eligible.count,eligible.approx]);
    }
  }
  for (const [id,record] of save.thieving) {
    const node = publicNode('ThievingRecipe',id);
    if (!node || record.count<=0) continue;
    const d = node.data;
    const tables = [
      {Chance:d.BaseCommonLootChance,Table:d.CommonDropTable},
      {Chance:d.BaseRareLootChance,Table:d.RareDropTable}
    ];
    const completion = new Set((d.CompletionDropTable||[]).map(x=>x.Item));
    const drops=wikiSaveExpectedLoot(tables,completion,record);
    pool.push({tables,drops,count:record.count});
    for (const drop of drops) thieving.push([node,drop,record.count,false]);
  }
  const percent=p=>p===0?'0%':publicChanceDisplay(p);
  for(const entry of [...rows,...thieving])entry.push(demo?null:wikiLuckTails(entry[1],entry[2]));
  const merged=[...rows,...thieving];
  const headline=['low','high'].flatMap(direction=>{
    const candidates=merged.filter(([,d,count,,tails])=>count>=20&&tails&&
      (direction==='low'?d.observed<d.expected:d.observed>d.expected));
    const selected=candidates.sort((a,b)=>a[4][direction]-b[4][direction])[0];
    if(!selected)return [];
    const [node,drop,tries,estimated,tails]=selected;
    const card={direction,item:drop.id,source:node.key,tries,estimated,got:drop.observed,
      expected:drop.expected,probability:tails[direction],approx:tails.approx};
    return [wikiLuckCardMarkup(card,wikiLuckIcons())];
  }).join('');
  const dropComparison = (entries,source,basis) => {
    entries.sort((a,b)=>wikiLuckOrder(a)-wikiLuckOrder(b)||b[1].expected-a[1].expected);
    const chance=(p,approx,colour='')=>p==null?'—':sortValue('<span'+(colour?' class="luck-row-'+colour+'"':'')+'>'+wikiLuckPercent(p)+'</span>',p,true);
    return wikiSaveDetails('Compare '+wikiSaveNumber(entries.length)+' drops',
      table([source,'Item',basis,'Base chance per roll','Recorded qty','Avg. expected qty','This bad or worse','This good or better'],
        entries.map(([node,d,count,estimated,tails])=>{
          const colour=wikiLuckClass(d,tails);
          return [wikiLuckLink(node,wikiLuckIcons()),wikiLuckLink(publicNode('Item',d.id),wikiLuckIcons()),
            numericCell(count),percent(d.p),
            sortValue('<span'+(colour?' class="luck-row-'+colour+'"':'')+'>'+number(d.observed)+'</span>',d.observed,true),
            demo?'—':numericCell(d.expected),chance(tails?.low,tails?.approx,colour==='low'?colour:''),chance(tails?.high,tails?.approx,colour==='high'?colour:'')];
        }),true));
  };
  const score=demo?null:wikiSaveLuckScore(pool);
  const grade=score<=.1?'Extremely Unlucky':score<=1?'Very unlucky':score<3?'Unlucky':score<=7?'Average':score<9?'Lucky':score<9.9?'Very lucky':'Extremely Lucky';
  const colour=score<=1?'low':score<3?'below':score<=7?'middle':score<9?'above':'high';
  const gauge='<div class="save-luck-summary"><h2>Overall luck</h2>'+
    (score===null?'<p>'+(demo?'Lifetime odds are paused because the save includes demo play.':'More statistically informative recorded drops are needed for a reliable score.')+'</p>':
      '<div class="save-luck-score save-luck-overall '+colour+'"><strong>'+number(score)+'<span>/10</span></strong><span>'+grade+'</span></div>')+
    '<p class="save-luck-explanation">Approximate percentile of your rarity-weighted Monster and Thieving loot at base odds: 5 is typical, 1 means roughly the bottom 10%, and 9 the top 10% of equivalent attempts. Stack sizes are normalized. Guaranteed loot and uncertain dungeon records are excluded; historical boosts are not modeled. Drop-rate changes between game versions are not reconstructed from lifetime totals.</p></div>';
  return gauge+(headline?'<div class="save-luck-highlights">'+headline+'</div>':'')+
    '<p class="wiki-note">Red and green mark outcomes with a 10% or lower chance of being this unlucky or lucky at base odds. Other results are neutral. Probabilities may be approximate or rounded; demo play and historical bonuses may affect the comparison.</p>'+
    wikiSaveSection('save-luck','Recorded drops',
    (rows.length?'<h3>Monster drops</h3><p>Compares your observed totals at base odds. Eligible kills may be estimated after known dungeon clears. Unfinished runs and historical boosts can affect the comparison.</p>'+
      dropComparison(rows,'Monster','Kills'):'')+
    (thieving.length?'<h3>Thieving drops</h3><p>Base odds already include the chance that the common or rare table rolls. Comparisons use recorded successful stages. Completion rewards and historical loot buffs need separate data.</p>'+
      dropComparison(thieving,'Target','Successful stages'):''));
}

function wikiSaveTimeHistory(save) {
  const get = (id,key) => save.stats.get(id)?.values.get('MelvorBase:'+key)||0;
  const totalTime=id=>get(id,id+'TotalTimeSpent');
  const rows = [...save.stats.keys()].filter(id=>totalTime(id)>0).sort((a,b)=>totalTime(b)-totalTime(a)).map(id=>[
    publicNode('Skill',id)?wikiSaveRef('Skill',id):escape(human(id)),
    wikiSaveRecordedTime(totalTime(id)),
    wikiSaveRecordedTime(get(id,id+'OnlineTimeSpent')),
    wikiSaveRecordedTime(get(id,id+'OfflineTimeSpent'))
  ]);
  const total = get('CharacterStatistics','TotalTrainingTime');
  if (!total && !rows.length) return '';
  return wikiSaveSection('save-time','Time spent',
    (total?'<p>Recorded training time <strong>'+wikiSaveRecordedTime(total).html+'</strong>. Idling without an action <strong>'+
      wikiSaveRecordedTime(get('CharacterStatistics','TotalNothingTime')).html+'</strong>.</p>':'')+
    (rows.length?formatV2OriginalTable(['Activity','Total','Online','Offline'],rows,true)
      .replace('<th scope="col"><button type="button" class="sort-head" data-sort-column="1"',
        '<th scope="col" aria-sort="descending"><button type="button" class="sort-head" data-sort-column="1"'):''));
}

function wikiSaveRecordedTime(ms) {
  let seconds=Math.floor(Math.abs(ms)/1000);
  const values=[];
  for (const [unit,label] of [[86400,'d'],[3600,'h'],[60,'min'],[1,'s']]) {
    const amount=Math.floor(seconds/unit);
    if (amount) values.push([amount,label]);
    seconds%=unit;
  }
  if (values.length>3) values.pop();
  const html=(ms<0?'−':'')+(values.map(([amount,label])=>wikiSaveNumber(amount)+' '+label).join(' ')||(ms?'&lt;1 s':'0 s'));
  return {numeric:true,sort:ms,html};
}

function wikiSaveInventory(save,profile) {
  const price=([...profile.stock].reduce((sum,[id,qty])=>sum+moneyQuote(id)*qty,0));
  const tabDetails=save.bank.map(({name,items},i) => {
    const stacks=items.filter(item=>!item.placeholder&&item.quantity>0);
    return wikiSaveDetails(escape(name||'Bank tab '+(i+1)),
      table(['Item','In bank','Sell value','Locked'],stacks.map(item=>[
        wikiSaveRef('Item',item.id),numericCell(item.quantity),wikiSaveGP(moneyQuote(item.id)*item.quantity),item.locked?'Yes':'—'
      ]),true),stacks.length>0);
  }).join('');
  const slots=(title,entries,open=false)=>entries.size?wikiSaveDetails(title,table(['Slot','Item','Quantity'],[...entries].map(([slot,item])=>[
    escape(human(saveShort(slot))),wikiSaveRef('Item',item.id),item.quantity>1?numericCell(item.quantity):'—'
  ]),true),open):'';
  const gear=slots('Equipped for combat',save.equipment.slots,true)+[...save.equipment.loadouts].map(([id,v])=>slots(escape(human(saveShort(id))),v)).join('')+
    [...save.toolbelts].map(([id,v])=>slots(escape(human(id))+' toolbelt',v,true)).join('');
  const selections=[['Combat food','Item',save.combatFood],['Thieving food','Item',save.thievingFood],['Agility food','Item',save.agilityFood],
    ['Fishing bait','Item',save.fishingBait],['Spell','MagicSpell',save.magic[0]],['Imbuement','Imbuement',save.magic[1]]].filter(row=>row[2]);
  return (tabDetails||gear||selections.length) ? wikiSaveSection('save-inventory','Bank and equipment',
    (tabDetails?'<p>'+wikiSaveNumber(profile.stock.size)+' distinct items with '+wikiSaveGP(price)+' total base sell value.</p>'+tabDetails:'')+
    (gear?'<h3>Equipment, toolbelts and loadouts</h3>'+gear:'')+
    (selections.length?table(['Selection','Equipped'],selections.map(([label,type,id])=>[label,wikiSaveRef(type,id)])):'')+
    (save.shop.size?wikiSaveDetails('Shop purchases',table(['Purchase','Quantity'],[...save.shop].filter(([,qty])=>qty>0)
      .map(([id,qty])=>[wikiSaveRef('ShopPurchase',id),numericCell(qty)]),true)):'')
  ):'';
}

function wikiSaveProgress(save,profile) {
  const questStatus = status => ({0:'Not started',1:'In progress',2:'In progress',3:'Complete'})[status]||'—';
  const quests=[...save.quests].filter(([,q])=>q.status>0);
  const questRows=quests.map(([id,q])=>[wikiSaveRef('Quest',id),questStatus(q.status),
    [...q.steps.values()].filter(s=>s.status===2).length+' / '+q.steps.size,
    wikiSaveDetails('Steps and tasks',[...q.steps].map(([id,s])=>'<p><strong>'+escape(human(saveShort(id)))+'</strong></p>'+
      table(['Task','Status','Tracked goals'],[...s.tasks].map(([id,t])=>[escape(human(saveShort(id))),(['Not reached','Active','Complete'])[t.status]||'—',
        [...t.goals.values()].map(g=>g.complete?'Complete':wikiSaveNumber(g.progress)).join('<br>')||'—']))).join(''))
  ]);
  const astro=[...save.astrology].map(([id,c])=>[
    wikiSaveRef('AstrologyConstellation',id),numericCell(c.knowledge),
    c.minor.map(id=>wikiSaveRef('AstrologyNode',id)).join('<br>')||'—',c.major.map(id=>wikiSaveRef('AstrologyNode',id)).join('<br>')||'—'
  ]);
  const mastery=[...save.mastery].map(([skill,tasks])=>{
    const guild=profile.mastery.get(skill), rank=guild?.ranks.at(-1);
    const estimate=guild?'<p>Verified from this save: '+wikiSaveNumber(guild.points)+' / '+wikiSaveNumber(guild.total)+' points'+
      (rank?' · '+escape(rank.name):'')+'.</p>':'';
    return wikiSaveDetails(escape(human(skill))+' ('+tasks.size+' tasks)',estimate+
      table(['Task','Recorded progress','Status'],[...tasks].map(([id,t])=>[
      wikiSaveRef('MasteryGuildTask',id),t.progress==null?'—':numericCell(t.progress),
      t.complete?'Goal complete':t.progress==null?'Check task conditions':'In progress'
    ]),true));
  }).join('');
  const slayer=[...save.slayer].filter(([,m])=>m.target||m.blocked.size).map(([id,m])=>[
    wikiSaveRef('SlayerMaster',id),wikiSaveRef('Enemy',m.target),m.target?wikiSaveNumber(m.progress)+' / '+wikiSaveNumber(m.length):'—',
    m.auto?'On':'Off',[...m.blocked.values()].filter(b=>b.target).map(b=>wikiSaveRef('Enemy',b.target)).join('<br>')||'—'
  ]);
  const hunting=[...save.hunting].filter(([,a])=>a.discovered).map(([id,a])=>[wikiSaveRef('HuntingAnimal',id),numericCell(a.level),numericCell(a.xp)]);
  const body=(questRows.length?'<h3>Quests</h3>'+table(['Quest','Status','Steps complete','Progress'],questRows,true):'')+
    (astro.length?'<h3>Astrology</h3>'+table(['Constellation','Knowledge','Minor nodes unlocked','Major nodes unlocked'],astro,true):'')+
    (mastery?'<h3>Mastery Guild</h3>'+mastery:'')+
    (slayer.length?'<h3>Slayer</h3>'+table(['Master','Current task','Progress','Auto Slayer','Blocked enemies'],slayer,true):'')+
    (hunting.length?wikiSaveDetails('Hunting journal',table(['Animal','Level','XP'],hunting,true)):'')+
    (save.techniques.size?wikiSaveDetails('Agility techniques',table(['Technique','XP'],[...save.techniques].map(([id,xp])=>[
      wikiSaveRef('AgilityTechnique',id),numericCell(xp)
    ]),true)):'');
  return body?wikiSaveSection('save-progress','Unlocks and progress',body):'';
}

function wikiSaveStats(save) {
  const title=id=>escape(human(saveShort(id)));
  const timeCounter=/(?:TotalTimeSpent|OnlineTimeSpent|OfflineTimeSpent|StunnedTimeSpent|(?:Total|Online|Offline)(?:Training|Nothing)Time|CombatTimeSpent(?:Fighting|Spawning|Paused)|FiremakingBonfireTime(?:FromLogs|FromFires)?|RanchingAnimalTimeSpentAliveStatistic)$/;
  const recorded=(id,value)=>timeCounter.test(id)
    ? wikiSaveRecordedTime(value) : numericCell(value);
  const values=[...save.stats].map(([entity,stats])=>{
    const rows=[...stats.values].filter(([,value])=>value!==0).map(([id,value])=>[title(id),recorded(id,value)]);
    const details=[...stats.groups].filter(([,entries])=>entries.size).map(([id,entries])=>
      wikiSaveDetails(title(id),table(['Entry','Recorded value'],[...entries].map(([key,value])=>{
        const node=publicNode('Item',key)||publicNode('Enemy',key)||publicNode('Currency',key);
        return [node?link(node,true):title(key),recorded(id,value)];
      }),true))).join('');
    return rows.length||details?wikiSaveDetails(title(entity),(rows.length?table(['Statistic','Recorded value'],rows,true):'')+details):'';
  }).join('');
  return values?wikiSaveSection('save-stats','Recorded statistics','<p>Lifetime counters read from the save. Units follow the game counter.</p>'+values):'';
}

function wikiSaveReport(save, section, analysis, demo=false) {
  if(section==='combat')return wikiSaveCombatHistory(save);
  if(section==='thieving')return wikiSaveThievingHistory(save);
  if(section==='luck')return wikiSaveLuck(save,analysis(),demo);
  if(section==='bank')return wikiSaveInventory(save,wikiSaveProfile(save));
  const {groups}=completionGuideCatalog(), profile=wikiSaveProfile(save);
  const progress=groups.filter(group=>['skills','guild','quests','items','monsters','pets'].includes(group.id)).map(group=>{
    const points=row=>group.id==='skills'?99:group.id==='guild'?
      (publicNode('MasteryGuildCategory',row.node.data.Category)?.data.BasePoints||0):1;
    const total=group.rows.reduce((sum,row)=>sum+points(row),0);
    const done=group.rows.reduce((sum,{node},i)=>{
      if(group.id==='skills')return sum+profile.levelFor(node.id);
      if(group.id==='guild'){
        const skill=bare(group.rows[i].skill.id), task=save.mastery.get(skill)?.get(node.id), d=node.data;
        return sum+((!d.TriggerGoal||task?.trigger)&&(!d.Goal||task?.complete)&&(!d.ConditionGoal||profile.test(d.ConditionGoal,node))?points(group.rows[i]):0);
      }
      if(group.id==='items')return sum+Number(profile.statistic({Statistic:namespaced('BankItemFound'),Item:node.id})>0);
      if(group.id==='monsters')return sum+Number(profile.statistic({Statistic:namespaced('CombatEnemyKilled'),Enemy:node.id})>0);
      if(group.id==='pets')return sum+Number(profile.petIds.has(node.id));
      return sum+Number(save.quests.get(node.id)?.status===3);
    },0);
    return [group.id==='guild'?'Mastery Guild points':group.label,number(done)+' / '+number(total),numericCell(total?100*done/total:0,'%',2)];
  });
  const balances=[...save.wallet].filter(([id,qty])=>qty!==0n&&id!=='GoldPieces'&&id!=='SlayerCoins');
  return '<dl class="save-summary"><div><dt>Total level</dt><dd>'+number(save.totalLevel)+'</dd></div>'+
    '<div><dt>Gold</dt><dd>'+wikiSaveGP(save.gold)+'</dd></div>'+
    '<div><dt>Slayer coins</dt><dd>'+wikiSaveInteger.format(save.slayerCoins)+'</dd></div>'+
    balances.map(([id,qty])=>'<div><dt>'+wikiSaveRef('Currency',id)+'</dt><dd>'+wikiSaveInteger.format(qty)+'</dd></div>').join('')+'</dl>'+
    wikiSaveSection('save-completion','Completion Log',table(['Category','Progress','%'],progress))+
    wikiSaveTraining(save,analysis())+wikiSaveTimeHistory(save)+wikiSaveProgress(save,profile)+wikiSaveStats(save);
}

function wikiSaveFolderHelp() {
  const path = String.raw`%APPDATA%\Games By Malcs\Melvor Idle 2\steam`;
  return '<div class="save-folder"><div class="save-folder-path"><input type="text" aria-label="Windows save folder" value="'+escape(path)+'" readonly spellcheck="false">'+
    '<button type="button" data-copy-save-folder>Copy folder path</button></div>'+
    '<p>In the Windows picker, press Alt + D and paste the path. Open your Steam ID folder, locate your character’s .sav or .bak file, and select it. Import the file again whenever you want to refresh your stats.</p>'+
    '<p class="save-folder-status" role="status"></p></div>';
}

function wikiBindSaveFolderHelp(container) {
  const help=container.querySelector('.save-folder');
  const path=help.querySelector('input');
  const status=help.querySelector('[role="status"]');
  help.querySelector('[data-copy-save-folder]').addEventListener('click',async () => {
    try {
      await navigator.clipboard.writeText(path.value);
      status.textContent='Folder path copied.';
    } catch {
      path.focus();
      path.select();
      status.textContent='Path selected. Press Ctrl + C to copy.';
    }
  });
}

function wikiSaveCache(mode,file,key='latest') {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('melvor-wiki-save',1);
    let blocked=false;
    request.onupgradeneeded=()=>request.result.createObjectStore('recent');
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>{
      blocked=true;
      reject(new Error('Save storage unavailable'));
    };
    request.onsuccess=()=>{
      const db=request.result;
      if (blocked) { db.close(); return; }
      const transaction=db.transaction('recent',mode==='read'?'readonly':'readwrite');
      const store=transaction.objectStore('recent');
      let operation;
      try{operation=mode==='read'?store.get(key):mode==='remove'?store.delete(key):store.put(file,key);}
      catch(error){db.close();reject(error);return;}
      transaction.oncomplete=()=>{db.close();resolve(operation.result);};
      transaction.onabort=()=>{db.close();reject(transaction.error);};
    };
  });
}

function wikiLocalSaveState(){
  return wikiLocalSaveState.current ||= {record:null,epoch:0,analysis:null,ready:null,views:new Map(),
    cacheFailed:false,restored:false,storage:Promise.resolve()};
}

function wikiLocalSaveNotify(){
  const state=wikiLocalSaveState();
  for(const [node,render] of state.views){
    if(node.isConnected) render(state);
    else state.views.delete(node);
  }
}

function wikiLocalSaveWatch(node,render,afterRestore=false){
  for(const saved of wikiLocalSaveState().views.keys()){
    if(!saved.isConnected)wikiLocalSaveState().views.delete(saved);
  }
  const update=state=>{if(!afterRestore||state.restored)render(state);};
  wikiLocalSaveState().views.set(node,update);
  update(wikiLocalSaveState());
  wikiLocalSaveStart();
}

async function wikiLocalSaveDecode(file,copy=false){
  if(file.size<16||file.size>8*1024*1024)throw new Error('Choose a .sav or .bak file under 8 MB.');
  const snapshot=copy?new File([await file.arrayBuffer()],file.name,{lastModified:file.lastModified,type:file.type}):file;
  return {file:snapshot,save:wikiSaveParse(await wikiSaveInflate(snapshot))};
}

function wikiLocalSaveStore(...updates){
  const state=wikiLocalSaveState();
  const result=state.storage.then(()=>Promise.all(updates.map(args=>wikiSaveCache(...args))));
  state.storage=result.catch(()=>{});
  return result;
}

function wikiLocalSaveAccept(record){
  const state=wikiLocalSaveState();
  state.record=record;
  state.analysis=null;
  wikiLocalSaveNotify();
}

function wikiLocalSaveStart(){
  const state=wikiLocalSaveState();
  if(state.ready)return state.ready;
  if(typeof BroadcastChannel==='function'){
    const channel=new BroadcastChannel('melvor-wiki-save');
    channel.onmessage=({data})=>{
      if(data==='clear'){++state.epoch;wikiLocalSaveAccept(null);}
    };
    state.channel=channel;
  }
  return state.ready=(async()=>{
    const file=await wikiSaveCache('read').catch(()=>null);
    // Remove permissions stored by previous releases while keeping the local snapshot.
    wikiSaveCache('read',null,'watch-save').catch(()=>null).then(linked=>{
      if(linked)state.channel?.postMessage('stop');
      return wikiLocalSaveStore(['remove',null,'watch-save'],['remove',null,'watch-folder']);
    }).catch(()=>{});
    if(state.epoch===0&&file){
      try{
        const record=await wikiLocalSaveDecode(file);
        if(state.epoch===0){state.record=record;state.analysis=null;}
      }catch{
        if(state.epoch===0)state.cacheFailed=true;
      }
    }
  })().finally(()=>{
    state.restored=true;
    wikiLocalSaveNotify();
  });
}

function wikiSaveControls(settings=false, topDate=false){
  // Every save-aware tool accepts both a local file and a pasted save string.
  const picker='<div class="save-controls"><label for="wiki-save-file">Save (.sav or .bak)</label>'+
    '<input type="file" id="wiki-save-file" accept=".sav,.bak,application/octet-stream"></div>'+
    '<p id="wiki-save-status" role="status"></p>';
  const paste='<div class="save-paste">'+
    '<label for="wiki-save-string">Paste Save String</label>'+
    '<div class="save-paste-row"><textarea id="wiki-save-string" rows="1" data-save-string autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>'+
    '<button type="button" data-import-save-string>Import string</button></div>'+
    (settings?'<div class="save-controls save-import-footer" data-save-restoring><button id="wiki-save-clear" type="button" hidden>Clear save</button>'+
      (topDate?'':'<span id="wiki-save-date" hidden></span>')+'</div>':'')+
    '<p class="save-paste-status" role="status"></p>'+
    '<details class="save-paste-instructions"><summary>Where to find the save string</summary>'+
    '<div class="save-paste-help"><p>In Melvor Idle 2, open the <strong>Character menu</strong> in the top-right corner and select <strong>Copy Save String to Clipboard</strong>.</p>'+
    '<img src="assets/save-string-menu.png" width="219" height="115" loading="lazy" alt="Character menu with Copy Save String to Clipboard"></div></details></div>';
  if(!settings)return '<div data-save-overview class="save-overview"><p class="save-overview-status" data-save-restoring><span data-save-overview-info></span> <a href="#/save">Save Analyzer</a></p>'+picker+paste+'</div>';
  const combatStatus=topDate?'<p class="save-overview-status" data-save-restoring><span id="wiki-save-date" data-save-overview-info></span> <a href="#/save">Save Analyzer</a></p>':'';
  return '<div class="save-file-panel">'+combatStatus+picker+paste+
    '<details class="save-steam-path"><summary>Steam folder path</summary>'+wikiSaveFolderHelp()+'</details></div>';
}

function wikiBindSaveControls(container,render){
  const field=container.querySelector('#wiki-save-file'),clear=container.querySelector('#wiki-save-clear');
  const paste=container.querySelector('.save-paste'),string=paste.querySelector('[data-save-string]');
  const pasteStatus=paste.querySelector('[role="status"]');
  let previous;
  const displayDate=record=>{
    const date=record?new Date(Number((record.save.ticks-621355968000000000n)/10000n)):null;
    return date&&Number.isFinite(date.getTime())&&date.getFullYear()>=1900?
      'Save date '+date.toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}):'';
  };
  const showSaveDate=(target,record,fallback='')=>{
    const value=displayDate(record);
    if(!value){ target.textContent=fallback; return; }
    const strong=document.createElement('strong');
    strong.textContent=value;
    target.replaceChildren(strong);
  };
  async function importSave(getFile,status,fallback){
    status.textContent='Reading save…';
    const state=wikiLocalSaveState(),epoch=++state.epoch;
    state.cacheFailed=false;
    try{
      const record=await wikiLocalSaveDecode(getFile(),true);
      if(epoch!==state.epoch)return;
      const stored=wikiLocalSaveStore(['write',record.file]);
      wikiLocalSaveAccept(record);
      const remembered=await stored.then(()=>true,()=>false);
      if(epoch!==state.epoch)return;
      status.textContent=remembered?'Save loaded on this device.':'Save loaded for this tab. Browser storage is unavailable.';
      return true;
    }catch(error){
      if(epoch===state.epoch)status.textContent=error.message==='Unsupported save version'?'Unsupported save version.':fallback;
    }
  }
  paste.querySelector('[data-import-save-string]').addEventListener('click',async()=>{
    if(!string.value.trim()){
      pasteStatus.textContent='Paste the save string first.';
      string.focus();
      return;
    }
    const original=string.value;
    const imported=await importSave(()=>{
      const encoded=original.replace(/\s/g,'');
      if(encoded.length>4*Math.ceil(8*1024*1024/3))throw new Error('Save string too large');
      const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));
      return new File([bytes],'save-string.sav',{type:'application/octet-stream'});
    },pasteStatus,'Could not read the save string. Copy it again from the Character menu and paste the complete string.');
    if(imported&&string.value===original)string.value='';
  });
  const status=container.querySelector('#wiki-save-status');
  field.addEventListener('change',()=>{
    const file=field.files[0];
    field.value='';
    if(!file)return;
    pasteStatus.textContent='';
    importSave(()=>file,status,'Could not read the save. Use a complete .sav or .bak under 8 MB.');
  });
  const overview=container.querySelector('[data-save-overview]');
  if(overview){
    const info=overview.querySelector('[data-save-overview-info]');
    wikiLocalSaveWatch(overview,state=>{
      info.closest('[data-save-restoring]')?.removeAttribute('data-save-restoring');
      showSaveDate(info,state.record,state.record?'Save loaded':'No save loaded.');
      if(previous!==state.record){previous=state.record;render(state.record?.save||null,state.record);}
    },true);
    return;
  }
  const date=container.querySelector('#wiki-save-date'),topStatus=date.closest('.save-overview-status');
  wikiBindSaveFolderHelp(container);
  wikiLocalSaveWatch(field,state=>{
    clear.closest('[data-save-restoring]')?.removeAttribute('data-save-restoring');
    clear.hidden=!state.record;
    showSaveDate(date,state.record,topStatus?(state.record?'Save loaded':'No save loaded.'):'');
    date.hidden=!date.textContent;
    topStatus?.removeAttribute('data-save-restoring');
    if(state.cacheFailed&&!state.record)status.textContent='Could not restore the previous import. Choose the save again.';
    if(previous!==state.record){previous=state.record;render(state.record?.save||null,state.record);}
  },true);
  clear.addEventListener('click',async()=>{
    const state=wikiLocalSaveState(),epoch=++state.epoch;
    string.value='';
    pasteStatus.textContent='';
    state.cacheFailed=false;
    wikiLocalSaveAccept(null);
    state.channel?.postMessage('clear');
    try{
      await wikiLocalSaveStore(['remove']);
      if(epoch===state.epoch)status.textContent='Local import cleared.';
    }catch{if(epoch===state.epoch)status.textContent='Could not clear browser storage.';}
  });
}

function wikiSavePrivateMarkup(container,html){
  const template=document.createElement('template');
  template.innerHTML=html;
  for(const img of template.content.querySelectorAll('img:not([src^="data:"])'))img.remove();
  container.replaceChildren(template.content);
}

function wikiSavedMoneyPanel(container){
  wikiBindSaveControls(container,save=>{
    const panel=container.querySelector('[data-personal-money]');
    const analysis=save?(wikiLocalSaveState().analysis ||= wikiSaveAdvice(save)):null;
    wikiSavePrivateMarkup(panel,analysis?wikiSaveMoney(analysis):
      '<p>Load a save to see methods available to your character.</p>');
    if(analysis)wikiSaveBindMoney(panel,analysis);
  });
}

function wikiSavePage(params,legacyCombat=false,subpage=''){
  if(subpage==='luck'&&wikiLuckShared(params))return;
  const aliases={'save-training':'stats','save-time':'stats','save-progress':'stats','save-stats':'stats',
    'save-combat':'combat','save-thieving':'thieving','save-luck':'luck','save-bank':'bank'};
  const requested=params.get('section');
  const tabs=[['stats','Stats','save-stats'],['combat','Combat History','save-combat-history'],
    ['thieving','Thieving History','save-thieving-history'],['luck','How Lucky Are You?','save-luck'],['bank','Bank and Equipment','save-bank']];
  const current=subpage||aliases[requested]||requested;
  const selected=tabs.find(([id])=>id===current);
  const combatMode=legacyCombat||params.get('view')==='combat';
  const links=entries=>'<nav class="save-shortcuts" aria-label="Save pages">'+entries.map(([href,label,active])=>
    '<a class="save-combat-action" href="'+href+'"'+(active?' aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav>';
  const pages=combatMode?'':'<nav class="save-report-links" aria-label="Save reports">'+tabs.filter(([id])=>id!=='luck').map(([,label,path])=>
    '<a href="#/'+path+'"'+(selected?.[2]===path?' aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav>';
  const coins=publicNode('Currency','GoldPieces'),orb=publicNode('Item','DrownedOrb');
  const shortcuts=combatMode?'':links([['#/idle',wikiIdleIcon()+'Can I Idle?'],['#/combat-simulator',combatStatsArt('AttacksIcon')+'Combat Simulator'],
    ['#/money?view=personal',(coins?icon(coins):'')+'Money Making'],['#/save-luck',(orb?icon(orb):'')+'How Lucky Are You?',selected?.[0]==='luck'],['#/completion?save=1',completionGuideIcon()+'100% Completion Guide']]);
  main.innerHTML='<h1>'+(combatMode?'Combat Simulator':selected?.[1]||'Save Analyzer')+'</h1>'+wikiSaveControls(combatMode||!selected,combatMode)+shortcuts+pages+
    '<div id="wiki-save-report"></div>';
  const report=main.querySelector('#wiki-save-report');
  const combat=combatMode?combatPlannerPage(report,params,null):null;
  let luckIconsRequested=false;
  const renderReport=save=>{
    if(combat){combat.loadSave(save);return;}
    if(!selected){
      report.textContent=save?'Choose a report above.':'Choose a save to see your reports.';
      return;
    }
    const analysis=()=>wikiLocalSaveState().analysis ||=wikiSaveAdvice(save);
    wikiSavePrivateMarkup(report,save?(wikiSaveReport(save,selected[0],analysis,params.get('demo')==='1')||'<p>No records in this section.</p>'):
      '<p>Select a save to view this report.</p>');
    if(save&&selected[0]==='luck'&&!luckIconsRequested){
      luckIconsRequested=true;
      wikiLuckLoadIcons().then(()=>{if(report.isConnected)renderReport(wikiLocalSaveState().record?.save||null);});
    }
  };
  wikiBindSaveControls(main,renderReport);
}

function wikiSaveHomeWelcome(){
  const title=document.querySelector('#wiki-welcome-player');
  if(title)wikiLocalSaveWatch(title,state=>{
    title.textContent=state.record?.save.character?'Welcome, '+state.record.save.character+'!':'Welcome to the Melvor 2 Wiki!';
    title.removeAttribute('data-wiki-welcome-pending');
  },true);
}
