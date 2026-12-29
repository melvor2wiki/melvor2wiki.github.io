/* Shared reader-facing formatting. Function declarations are intentionally hoisted. */
function publicChanceDisplay(p) {
  if (!Number.isFinite(p)) return '—';
  if (p <= 0) return '<span class="drop-odds">0%</span>';
  publicChanceDisplay.regular ||= wikiNumberFormat({useGrouping:'always',maximumFractionDigits:2});
  publicChanceDisplay.percent ||= wikiNumberFormat({useGrouping:'always',minimumFractionDigits:2,maximumFractionDigits:2});
  const ratio = publicChanceDisplay.regular.format(1 / p);
  const percent = p * 100;
  const percentage = percent < .005 ? '&lt;'+publicChanceDisplay.percent.format(.01) : publicChanceDisplay.percent.format(percent);
  return '<span class="drop-odds">1/' + ratio + ' (' + percentage + '%)</span>';
}
function link(node, withIcon = false) {
  if (/^(AstrologyStarNode|MasteryGuildBonus|MasteryGuildRank)$/.test(node?.type) ||
      node?.type === 'AstrologyNode' && !astrologyNodeParent(node)) return (withIcon ? icon(node) : '') + escape(node.name);
  if (node?.type === 'Currency' && bare(node.id) === 'GoldPieces' && withIcon) {
    return '<a class="row-link currency-icon" href="' + detailUrl(node) + '" title="Gold" aria-label="Gold">' + icon(node) + '</a>';
  }
  return formatV2OriginalLink(node, withIcon);
}
function combatSwordsIcon() {
  const src = imageSource('res://Assets/Icons/Combat.png');
  return src ? '<img class="icon" alt="" src="' + src + '">' : '';
}
function icon(node) {
  if (!node) return '';
  const combatArt = combatStatsNativeNodeIcon(node);
  if (combatArt) return combatArt;
  if (node.type === 'CombatArea' && bare(node.data.Category) === 'CombatAreas') return combatSwordsIcon();
  if (node.type !== 'ShopPurchase' && (!node.image || /missing_artwork|placeholder/i.test(node.image)) && !node.data.CoverBackground) return '';
  if(node.type!=='ShopPurchase' && !imageSource(node.data.CoverBackground||node.image))return '';
  return formatV2OriginalIcon(node);
}
function wikiIdleIcon() {
  return combatSwordsIcon();
}
function publicMonsterList() {
  const stat=(value,art,suffix='')=>sortValue('<span class="monster-stat">'+art+number(value)+suffix+'</span>',value,true);
  const styles={Melee:'Attack',Ranged:'Ranged',Magic:'Magic'};
  const rows=(byType.get('Enemy')||[]).flatMap(node=>{
    const data=payload.monsters?.enemies?.[bare(node.id)];
    if(!data)return [];
    const attacks=data.maxHits.map(hit=>{
      const style=bare(hit.style), skill=publicNode('Skill',styles[style]);
      return '<span class="monster-stat" title="'+escape(style)+'">'+(skill?icon(skill):'')+number(hit.maxHit)+'</span>';
    });
    const fixed=entityV2MonsterFixedDrops(node.data.Drops||{});
    const coins=fixed.filter(row=>row.Currency).map(row=>
      bare(row.Currency)==='GoldPieces'?publicQty(row)+' GP':publicQty(row)+' '+escape(publicNode('Currency',row.Currency)?.name||human(row.Currency)));
    const bones=fixed.filter(row=>row.Item&&/bone/i.test(row.Item)).map(row=>
      '<span title="'+escape(publicNode('Item',row.Item)?.name||human(row.Item))+'">'+publicQty(row)+'</span>');
    return [[link(node,true),numericCell(data.combatLevel),
      stat(data.hitpoints,combatStatsStatIcon('Hitpoints')),stat(data.attackSeconds,combatStatsStatIcon('AttackInterval'),' s'),
      sortValue(attacks.join('<br>'),Math.max(0,...data.maxHits.map(hit=>hit.maxHit)),true),numericCell(data.protectionRating),
      coins.join('<br>')||'—',bones.join('<br>')||'—',
      data.locations.map(location=>{const target=publicNode(location.type,location.id);return target?link(target):escape(location.name);}).join('<br>')||'—']];
  });
  main.innerHTML='<h1>Table of Monsters</h1>'+table(['Monster','Combat Level','Hitpoints','Attack Speed','Base Max Hit',
    'Protection Rating','Coins','Bones','Locations'],rows,true);
  main.querySelector('table').classList.add('monster-table','monster-compact');
}
function itemEntry(value, source, withChance = false) {
  if (bare(value?.Currency) === 'GoldPieces') {
    const currency = publicNode('Currency', value.Currency), min = value.Quantity ?? value.MinQuantity, max = value.MaxQuantity ?? min;
    return '<span class="item-line">' + (currency ? link(currency, true) : 'Gold') + (min == null ? '' : ' ' + number(min) + (max > min ? '–' + number(max) : '')) + (withChance && value.Chance < 1 ? ' · ' + publicChanceDisplay(value.Chance) : '') + '</span>';
  }
  const chance = withChance && Number.isFinite(value.Chance) && value.Chance < 1
    ? ' · ' + publicChanceDisplay(value.Chance) : '';
  const entry = formatV2OriginalItemEntry(chance ? {...value, Chance: undefined} : value, source, withChance)
    .replace(/<\/span>$/, chance + '</span>');
  const min = value.Quantity ?? value.MinQuantity;
  return min === 1 && !(value.MaxQuantity > 1) ? entry.replace('> ×1</span>', '></span>') : entry;
}
function formatV2Percent(text) {
  if(wikiNumberLocale()==='en-US')return String(text);
  return String(text).replace(/(-?\d[\d,]*\.\d{3,})%/g, (_, amount) => {
    const n = Number(amount.replace(/,/g, ''));
    return polishNumber(n) + '%';
  });
}
function table(headers, rows, sortable = false, options = {}) {
  let names = headers.map(h => String(h).replace(/^Base XP$/, 'XP').replace(/^Base Chance$|^Chance \/ Trigger$/, 'Chance'));
  const text = c => String(c && typeof c === 'object' ? c.html : c ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  const omit = new Set(), shared = [], originalFields = headers.map((_,i)=>i);
  const qty = names.findIndex(heading => /^(?:Qty|Quantity|Expected quantity)$/i.test(heading));
  if (qty >= 0 && names.length > 1) {
    const item = names.findIndex(heading => /^(?:Item|Product|Potion|Output|Food|Reward|Entry|Source|Name)$/i.test(heading));
    const column = item >= 0 ? item : qty === 0 ? 1 : 0;
    rows = rows.map(row => {
      const amount = text(row[qty]);
      if (!amount || /^(1|—)$/.test(amount) || ['—',''].includes(text(row[column]))) return row;
      const copy = [...row], label = row[column];
      const suffix = ' <span class="quantity">×' + escape(amount) + '</span>';
      const append = html => html.includes('<span class="subtle">')
        ? html.replace('<span class="subtle">', suffix + '<span class="subtle">') : html + suffix;
      copy[column] = label && typeof label === 'object' ? {...label, html: append(label.html)} : append(label);
      return copy;
    });
    omit.add(qty);
  }
  names.forEach((heading,i) => {
    if (omit.has(i)) return;
    const values = rows.map(r=>text(r[i]));
    if(rows.length && values.every(v=>!v || /^[—–-]$/.test(v))) omit.add(i);
    else if(!options.preserveColumns && (rows.length > 1 || /^Creation Time$/i.test(heading)) && !/^(?:Name|Item|Potion|Product|Source|Skill|Monster|Pet|Rank|Objective|Task|Action|Levels?|Tier)/i.test(heading) && values.every(v=>v===values[0]) && values[0] && !/^(?:XP|XP\/s|Value|Sell Price|Quantity|Qty|Points|Count|Chance|Result|Effects?|Bonuses?|Modifiers?)$/i.test(heading)) {
      omit.add(i);
      const shownAbove = pageBaseInterval != null && /(?:Time|Interval)$/i.test(heading) &&
        values[0].replace(/\s+/g, '') === number(pageBaseInterval / 1000) + 's';
      if (!shownAbove) shared.push('<p class="table-shared"><strong>'+escape(heading)+':</strong> '+String(rows[0][i]&&typeof rows[0][i]==='object'?rows[0][i].html:rows[0][i])+'</p>');
    }
  });
  if(omit.size){names=names.filter((_,i)=>!omit.has(i));rows=rows.map(r=>r.filter((_,i)=>!omit.has(i)));}
  const prepared = rows.map(row => row.map((cell, i) => {
    const obj = cell && typeof cell === 'object';
    let html = String(obj ? cell.html : cell ?? '—');
    const percentText=html.trim();
    const percentValue = /^\d[\d,.]*%$/.test(percentText) ?
      (obj&&Number.isFinite(cell.sort)?cell.sort/100:Number(wikiNumberLocale()==='it-IT'?
        percentText.replaceAll('.','').replace(',','.').replace('%',''):percentText.replace(/[, %]/g,''))/100) : null;
    if (!html.includes('class="drop-odds"')) html = formatV2Percent(html);
    if (names[i] === 'Chance' && percentValue != null) return lootChanceCell(percentValue);
    return obj ? {...cell, html} : html;
  }));
  const keptFields=originalFields.filter(i=>!omit.has(i));
  return shared.join('') + formatV2OriginalTable(names, prepared, sortable).replace(/data-sort-field="(\d+)"/g,(_,i)=>'data-sort-field="'+keptFields[Number(i)]+'"');
}
function formatV2Reference(id, type, source) {
  const n = publicNode(type, id) || targets(id, [type], source)[0];
  return n ? link(n, true) : escape(human(id));
}
function wikiTaskCondition(condition, task) {
  const d = condition?.Data || {}, type = bare(condition?.Type), amount = number(d.Quantity ?? d.Value ?? d.Count ?? 1);
  const ref = (key, kind = key) => formatV2Reference(d[key], kind, task);
  const objective = (subject, status) => '<span class="objective-line"><span class="objective-subject">'+
    subject+'</span> <span class="objective-status">'+status+'</span></span>';
  if (type === 'ItemStatistic') {
    const state = /Sold/.test(d.Statistic) ? 'sold' : /Used|Consumed/.test(d.Statistic) ? 'used' : /Found/.test(d.Statistic) ? 'found' : 'gained';
    return objective(ref('Item'), '×' + amount + ' ' + state);
  }
  if (type === 'CurrencyStatistic') return ref('Currency') + ' ' + amount + (/Sale|Sold/.test(d.Statistic) ? ' earned from sales' : /Spent/.test(d.Statistic) ? ' spent' : ' gained');
  if (type === 'EnemyStatistic') return objective(ref('Enemy'), '×' + amount + (/TasksCompleted/.test(d.Statistic) ? ' Slayer tasks completed' : ' defeated'));
  if (type === 'DungeonStatistic') return objective(ref('Dungeon'), '×' + amount + ' completed');
  if (type === 'FarmingRecipe') {
    const recipe=publicNode('FarmingRecipe',d.Recipe),item=publicNode('Item',recipe?.data.Products?.[0]?.Item||d.Recipe);
    return objective(item?link(item,true):formatV2Reference(d.Recipe,'FarmingRecipe',task), '×'+amount+' harvested');
  }
  if (type === 'HuntingAnimalStatistic') return objective(ref('Animal', 'HuntingAnimal'), '×' + amount + ' trapped');
  if (type === 'EquipmentSlotEquipped') return 'Equip an item in the ' + escape(human(d.Slot).toLowerCase()) + ' slot';
  if (type === 'Level') {
    const skill = publicNode('Skill', d.Component?.Entity);
    const level = 'Level ' + number(d.Level);
    return skill ? '<span class="wiki-level-requirement">' +
      link(skill, true) + ' <span class="wiki-level-value">' + level + '</span></span>' : level;
  }
  if (d.Quest) return (type === 'QuestComplete' ? 'Complete ' : 'During ') + ref('Quest') + (type === 'QuestComplete' ? '' : ': step ' + number((d.Step ?? 0) + 1) + (d.Task != null ? ', objective ' + number(d.Task + 1) : ''));
  return formatV2OriginalTaskCondition(condition, task);
}
function requirements(node) {
  const d = node.data, caps = d.Capabilities || {};
  const entries = [...(d.Requirements || []), ...(d.UnlockRequirements || []), ...(d.AccessRequirements || []), ...(d.DisplayRequirements || []), ...(caps['MelvorBase:Toolbelt']?.Requirements || []), ...(caps['MelvorBase:Equipment']?.Requirements || [])];
  const seen = new Set(), unique = entries.filter(r => {const key = JSON.stringify(r); if(seen.has(key)) return false; seen.add(key); return true;});
  const lines = unique.map(req => {
    const data = req.Data || {}, type = bare(req.Type);
    let text;
    if (type === 'ShopPurchase') text = formatV2Reference(data.ShopPurchase, 'ShopPurchase', node) + ' purchased';
    else if (type === 'MasteryGuildRank') text = formatV2Reference(data.Rank, 'MasteryGuildRank', node) + ' rank';
    else if (/^(Equipment|Toolbelt)ItemEquipped$/.test(type)) text = formatV2Reference(data.Item, 'Item', node) + ' equipped';
    else text = wikiTaskCondition(req, node);
    return (data.IsOr ? '<span class="requirement-or">or</span>' : '') + '<div class="requirement">' + text + '</div>';
  });
  return sortValue(lines.join('') || '—', unique.find(r => bare(r.Type) === 'Level')?.Data?.Level, true);
}
function wikiPetChance(pet) {
  const t = pet.data.Trigger, d = t?.Data;
  if (bare(t?.Type) === 'ChancePerExperience' && d?.ScaleFactor) {
    const skill = publicNode('Skill', d.Component?.Entity);
    return 'Earn ' + (skill ? link(skill, true) : 'skill') + ' XP (<a href="#/pets?section=drop-rates">Drop Rates</a>)';
  }
  if (pet.data.Goal) return wikiTaskObjective({...pet, data: {Goal: pet.data.Goal}});
  return t ? wikiTaskCondition(t, pet) : 'Unlock conditions are not specified.';
}
function formatV2Pets() {
  const pets = byType.get('Pet') || [];
  main.innerHTML = '<h1>Pets</h1><p>Pet bonuses stay active once unlocked. Each effect shows where it applies, which can differ from the skill used to unlock the pet.</p>' +
    wikiSection('drop-rates', 'Drop Rates', '<p>For pets earned through skill XP, each XP gain gives a separate roll. Divide the XP from that gain by the pet’s scale factor to find its chance. Most skill pets use <strong>13,034,431</strong>.</p><p>For example, a 100 XP gain gives about <strong>' + publicChanceDisplay(100 / 13034431) + '</strong> per roll. A 1,000 XP gain gives about <strong>' + publicChanceDisplay(1000 / 13034431) + '</strong>. Larger XP gains improve each roll; faster actions give more rolls.</p><p>Every roll is independent. A long dry streak does not improve the next roll, and reaching 13 million total XP does not guarantee a pet. With 100 XP per action and a scale factor of 13,034,431, at least ' + number(dropEstimateAttempts(100/13034431,.5)) + ' actions give a 50% chance of finding it at least once.</p><p>Some pets instead require a task or a specific event. Their own pages list those conditions.</p>') +
    wikiSection('drop-calculator', 'Drop Rate Calculator', dropEstimateMarkup([],{guide:true})) +
    wikiSection('pet-list', 'Pet List', table(['Pet', 'Unlock Conditions', 'Effect'], pets.map(p => [link(p, true), wikiPetChance(p), wikiAllBonusText(p.data.Bonuses, p)]), true));
  dropEstimateBind([],{guide:true});
}
function publicRoute(screen, params) {
  if(screen==='categoria'&&params.get('id')==='skills'){catalogSkillsPage();return true;}
  if(screen==='categoria'&&params.get('id')==='quests'){catalogQuestPage();return true;}
  if (screen === 'famiglie') {
    catalogIndex();
    return true;
  }
  if (screen === 'famiglia' && params.get('id') === 'Imbuement') {
    main.innerHTML = '<h1>Magic Imbuements</h1>' + catalogImbuements(true);
    return true;
  }
  if (screen === 'record') {
    const node = byKey.get(params.get('id'));
    if (!node) return false;
    catalogRecord(node,true);
    return true;
  }
  if (screen === 'idle') {idlePage(params);return true;}
  if (screen === 'activity') {
    main.innerHTML='<h1>Player Activity</h1><p><a href="https://db.melvor.aevv.net/live">View Player Activity on aevv</a></p>';
    return true;
  }
  if (screen === 'combat-planner' || screen === 'combat-simulator') {wikiSavePage(params,true);return true;}
  if (screen === 'patch') {wikiPatchPage();return true;}
  if (screen === 'save') {wikiSavePage(params);return true;}
  const saveReport={'save-stats':'stats','save-combat-history':'combat','save-thieving-history':'thieving','save-luck':'luck','save-bank':'bank'}[screen];
  if(saveReport){wikiSavePage(params,false,saveReport);return true;}
  if (screen === 'money') {moneyGuide(params);return true;}
  if (screen === 'pets' || ((screen === 'categoria' || screen === 'famiglia') && /^(pets|Pet)$/.test(params.get('id')))) {formatV2Pets();return true;}
  if (screen === 'guides') {publicGuides();return true;}
  if (screen === 'guide') {publicGuides(params.get('id'));return true;}
  if (screen === 'suggest') {publicSuggest(params);return true;}
  if (screen === 'categoria' && params.get('id') === 'shops' && params.has('category')) return shopPurchaseDirectory(params);
  if ((screen === 'categoria' && params.get('id') === 'enemies') || (screen === 'famiglia' && params.get('id') === 'Enemy')) {publicMonsterList();return true;}
  return false;
}
// Keep informational boxes beside long articles without covering text as
// the reader scrolls. The prerenderer also invokes this shared finish hook.
function wikiMountArticleRail() {
  const info=main.querySelector(':scope > aside.wiki-infobox');
  if(!info||!info.nextElementSibling)return;
  const rail=document.createElement('div'),copy=document.createElement('div');
  rail.className='wiki-article-rail';
  copy.className='wiki-article-rail-copy';
  info.before(rail);
  while(info.nextSibling)copy.append(info.nextSibling);
  rail.append(info,copy);
}

function publicFinishPage() {
  queueMicrotask(()=>{
    wikiLocalSaveStart();
    wikiSaveHomeWelcome();
    wikiNumberFormatControl();
    // Keep the home page's search title concise; leave all article titles untouched.
    if(main.querySelector('#wiki-welcome-player')) document.title='Melvor 2 Wiki';
  });
  formatV2OriginalFinishPage();
  astrologyBind();
  wikiMountArticleRail();
  main.querySelectorAll('section#requirements').forEach(s => {
    const heading = s.querySelector('h2'); if (heading) heading.remove();
    const text = s.innerHTML; s.innerHTML = table(['Requirements'], [[text]]); s.classList.add('compact-requirements');
  });
  main.querySelectorAll('.facts > div').forEach(d => {if (/^Required Level$/i.test(d.querySelector('dt')?.textContent || '') && main.querySelector('.compact-requirements')) d.remove();});
  main.querySelectorAll('h2,h3,dt,th,.sort-head').forEach(el => {
    if (el.childElementCount && !el.matches('.sort-head')) return;
    for (const node of el.childNodes) if (node.nodeType === 3) node.textContent = node.textContent.replace(/Base XP/g, 'XP').replace(/Chance \/ Trigger/g, 'Chance').replace(/Special Products/g, 'Special Items');
  });
  main.querySelectorAll('section#details > h2').forEach(h => {if(h.parentElement.querySelector('h3')) h.remove();else h.textContent = 'Effects';});
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode;
    if (!text.parentElement.closest('script,style,input,textarea,code,pre,.currency-value,.drop-odds')) {
      const splitGold = /(-?\d[\d,.]*\s+GP\b)/g;
      text.textContent = text.textContent.split(splitGold).map((part,i)=>i%2
        ? polishGoldText(part)
        : polishDecimalText(formatV2Percent(part)).replace(/&lt;/g, '<').replace(/\s*·\s*(?=Level\b)/g,' ')).join('');
    }
  }
}

function polishGoldText(text) {
  let raw = text.replace(/\s+GP$/, '');
  if(wikiNumberLocale()==='en-US'){
    const value=Number(raw.replaceAll(',',''));
    return Number.isFinite(value)?goldNumber(value)+' GP':text;
  }
  if (/^-?[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(raw) || raw.lastIndexOf(',') > raw.lastIndexOf('.')) {
    const englishGroups = /^-?[1-9]\d{0,2}(?:,\d{3})+$/.test(raw);
    raw = englishGroups ? raw.replaceAll(',', '') : raw.replaceAll('.', '').replace(',', '.');
  } else raw = raw.replaceAll(',', '');
  const value = Number(raw);
  return Number.isFinite(value) ? goldNumber(value) + ' GP' : text;
}

// Use the same quiet inline treatment as the Completion Guide status.
// An entity definition is not proof of a registered in-game quest.
function wikiRegistered(node,owner,field) {
  const rows=game.EntityConfig[namespaced(owner)]?.[field];
  return Array.isArray(rows) ? rows.some(row=>namespaced(typeof row==='string'?row:row.Id)===node.id) : null;
}
function wikiQuestRegistered(node) {return wikiRegistered(node,'Quests','Quests');}
function wikiInactiveCategory(node) {
  const owner=({QuestCategory:'Quests',FarmingCategory:'Farming',ShopCategory:'Shop'})[node.type];
  return !!owner && wikiRegistered(node,owner,'Categories')===false;
}
function wikiSideQuestSectionUnavailable(title) {
  if(title!=='Side Quests')return false;
  const rows=(byType.get('Quest')||[]).filter(node=>bare(node.data.Category||'')==='SideQuests');
  return rows.length>0&&rows.every(node=>wikiQuestRegistered(node)===false);
}
function wikiBonfireHeading(title, unavailable = title === 'Bonfires' || wikiSideQuestSectionUnavailable(title)) {
  return escape(title) + (unavailable ? ' <span class="completion-wip">(NOT IN GAME YET)</span>' : '');
}
function wikiRecordHeading(node) {
  return wikiBonfireHeading(node.name, node.type === 'FiremakingBonfire' ||
    node.key === 'ShopPurchase/MelvorBase:UnlockBonfire' ||
    (node.type==='Quest'&&wikiQuestRegistered(node)===false) ||
    (node.type==='ShopPurchase'&&wikiRegistered(node,'Shop','Purchases')===false) ||
    wikiInactiveCategory(node));
}
