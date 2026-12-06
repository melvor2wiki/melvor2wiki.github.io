/* Reader-facing Hunting reference, derived from action and item data. */
function huntingTrapIndex() {
  if (huntingTrapIndex.cache) return huntingTrapIndex.cache;
  const byTrap = new Map(), recipes = new Map(), purchases = new Map();
  const append = (map, key, value) => {
    if (!map.has(key)) map.set(key, []);
    if (!map.get(key).includes(value)) map.get(key).push(value);
  };
  for (const item of byType.get('Item') || []) {
    const cap = item.data.Capabilities?.['MelvorBase:HuntingTrap'];
    if (cap?.TrapType) append(byTrap, namespaced(cap.TrapType), item);
  }
  for (const recipe of byType.get('ArtisanRecipe') || [])
    for (const row of recipe.data.Products || [])
      if (row.Item && (row.Chance ?? 1) > 0) append(recipes, namespaced(row.Item), recipe);
  for (const purchase of activeShopPurchases())
    for (const row of purchase.data.Provides?.Items || [])
      if (row.Item && row.Quantity > 0) append(purchases, namespaced(row.Item), purchase);
  return huntingTrapIndex.cache = {byTrap, recipes, purchases};
}

function huntingMatchingTraps(id) {
  return typeof id === 'string' ? huntingTrapIndex().byTrap.get(namespaced(id)) || [] : [];
}

function huntingTrapSources(item) {
  const {recipes, purchases} = huntingTrapIndex();
  const craft = (recipes.get(item.id) || []).map(n =>
    '<div class="hunting-source">Craft: '+link(n)+
    (entityV2HasRequirements(n) ? entityV2Requirements(n) : '') +
    wikiCosts(n.data.Ingredients, n) + '</div>');
  const shop = (purchases.get(item.id) || []).map(n =>
    '<div class="hunting-source">Buy: '+link(n)+
    (entityV2HasRequirements(n) ? entityV2Requirements(n) : '') +
    wikiCosts(n.data.Costs, n) + '</div>');
  const extra = (incoming.get(item.key) || []).some(r => r.role === 'source' &&
    r.from.type !== 'ArtisanRecipe' && r.from.type !== 'ShopPurchase' && publicLinkable(r.from));
  return [...craft,...shop, ...(extra ? ['<div>Other sources: '+link(item)+' page</div>'] : [])].join('') || 'No acquisition source listed';
}

function huntingTrapTable(id) {
  const traps = huntingMatchingTraps(id);
  if (!traps.length) return '<p>No matching trap item is listed for this type in the current data.</p>';
  const rows = traps.map(item => {
    const cap = item.data.Capabilities['MelvorBase:HuntingTrap'];
    return [link(item,true), wikiAllBonusText(cap.TrapBonuses,item),
      wikiAllBonusText(cap.FailBonuses,item), huntingTrapSources(item)];
  });
  return '<div class="hunting-trap-list">'+
    table(['Compatible Trap','Trap Bonuses','On Failed Trap','How to Get It'],rows,true)+'</div>' +
    '<p class="wiki-note">Bonuses to trapping success chance shown here are flat percentage points.</p>';
}

function huntingAnimalSetup(n) {
  const d = n.data;
  const trap = d.TrapType ? entityV2Named('HuntingTrapType', d.TrapType) : 'None listed';
  const tool = d.Tool ? entityV2Named('HuntingTool', d.Tool) : 'None required';
  const bait = d.PreferredBait ? entityV2Named('Item', d.PreferredBait) : 'No preferred bait';
  const baitEffect = wikiAllBonusText(d.BaitModifierTemplate,n);
  const setup = [['Trap type', trap], ['Tracking tool',tool], ['Preferred bait',bait +
    (baitEffect !== '—' ? '<br>'+baitEffect : '')]];
  const trapless = d.EnableTrapless
    ? '<p><strong>Trapless Hunting</strong></p>' +
      (d.TraplessRequirements?.length ? entityV2Requirements({...n,data:{Requirements:d.TraplessRequirements}}) : '') +
      (d.TraplessBonuses?.length ? '<p>'+wikiAllBonusText(d.TraplessBonuses,n)+'</p>' : '')
    : '<p>Trapless hunting is not available for this target.</p>';
  return wikiSection('hunting-setup','Hunting Setup',table(['Setup','Required or Preferred'],setup)+
    (d.TrapType ? huntingTrapTable(d.TrapType) : '') + trapless)+huntingSpeciesSection(n)+huntingJournalSection(n);
}

function huntingRelatedSection(node) {
  const animals = (byType.get('HuntingAnimal') || []).filter(animal =>
    node.type === 'HuntingTrapType' ? animal.data.TrapType === node.id :
    node.type === 'HuntingTool' ? animal.data.Tool === node.id :
    node.type === 'HuntingAnimalSpecies' && animal.data.RareSpecies?.some(x=>x.Species===node.id));
  if (!animals.length) return null;
  const variant=node.type==='HuntingAnimalSpecies';
  return {id:'hunting-targets',title:variant?'Parent Hunts':'Hunting Targets',
    body:(variant?'<p>Base chance per species roll, before Journal or equipment bonuses. See the parent hunt for the full variant pool.</p>':'')+
    table(['Hunt','Location','Tracking tool','Trap type','Preferred bait',...(variant?['Base variant chance']:[])],animals.sort(wikiByLevel).map(animal=>[
      link(animal,true), entityV2Named('HuntingLocation',animal.data.Location),
      animal.data.Tool ? entityV2Named('HuntingTool',animal.data.Tool) : '—',
      animal.data.TrapType ? entityV2Named('HuntingTrapType',animal.data.TrapType) : '—',
      animal.data.PreferredBait ? entityV2Named('Item',animal.data.PreferredBait) : '—',
      ...(variant?[publicChanceDisplay(huntingSpeciesOdds(animal).find(x=>x.id===node.id)?.base)]:[])
    ]),true)};
}

function huntingSpeciesOdds(animal) {
  const d=animal.data, pool=(d.RareSpecies||[]).filter(row=>Number.isFinite(row.Weight)&&row.Weight>0);
  const sum=pool.reduce((a,r)=>a+r.Weight,0), base=d.BaseRareSpeciesChance;
  if(!sum||!Number.isFinite(base)||base<0||base>1)return [];
  const shares=new Map();
  for(const row of pool)shares.set(row.Species,(shares.get(row.Species)||0)+row.Weight/sum);
  return [...shares].map(([id,share])=>({id,share,base:base*share}));
}

function huntingJournalRules() {
  const config=payload.game?.EntityConfig?.['MelvorBase:Hunting'];
  return (config?.JournalLevelBonuses||[]).map(r=>publicNode('HuntingJournalBonus',r.Id)).filter(Boolean)
    .sort((a,b)=>a.data.UnlockLevel-b.data.UnlockLevel);
}

function huntingJournalSection(animal) {
  if(animal&&!animal.data.LogToJournal)return '';
  const rules=huntingJournalRules();
  if(!rules.length)return '';
  let accumulated=0;
  const rows=rules.map(n=>{
    const modifiers=n.data.JournalModifierTemplate||[];
    accumulated+=modifiers.filter(m=>m.Stat?.Name==='IncreasedRareSpeciesChance'&&!m.Condition&&!m.FromContext&&!m.Scaling)
      .reduce((a,m)=>a+m.Value,0);
    return [numericCell(n.data.UnlockLevel),wikiAllBonusText(modifiers,n),numericCell(accumulated*100,'%')];
  });
  const xp=animal?'<p>'+numericCell(animal.data.BaseJournalTrackingExperience).html+
    ' Journal XP per tracking progress after discovery; '+numericCell(animal.data.BaseJournalTrappingExperience).html+
    ' Journal XP per successful trap.</p>':'';
  return wikiSection('hunting-journal','Hunting Journal','<p>Each logged animal has its own Journal level. Bonuses from unlocked levels stack for that animal. The rare-species bonus increases the chance to roll any rare variant, not its weight within the pool.</p>'+xp+
    '<details><summary>Show Journal level bonuses</summary>'+table(['Journal level','Unlocked bonus','Cumulative rare chance boost'],rows,true)+'</details>');
}

function huntingSpeciesProducts(species) {
  return (species?.data.ExtraProducts||[]).filter(x=>x.Item&&x.Chance>0);
}

function huntingSpeciesSection(animal) {
  const odds=huntingSpeciesOdds(animal);
  if(!odds.length)return '';
  const base=animal.data.BaseRareSpeciesChance;
  const rows=[['Standard '+escape(animal.name),publicChanceDisplay(1-base),'Regular hunt products'],
    ...odds.sort((a,b)=>b.base-a.base).map(row=>{
      const species=publicNode('HuntingAnimalSpecies',row.id);
      const drops=huntingSpeciesProducts(species);
      return [species?link(species,true):escape(human(row.id)),publicChanceDisplay(row.base),
        drops.map(x=>entityV2Named('Item',x.Item)+' ×'+number(x.Quantity)+' at '+publicChanceDisplay(x.Chance)).join('<br>')||'No extra item'];
    })];
  return wikiSection('hunting-rare-species','Rare Species','<p>'+number(odds.length)+' rare variants plus the standard '+escape(animal.name)+'. Base chance of rolling any rare variant: '+publicChanceDisplay(base)+'.</p>'+
    '<p class="wiki-note">Variant chances are per species roll when the hunt reaches trapping, before Journal or other bonuses. An extra item rolls separately when you successfully trap that variant.</p>'+
    table(['Variant','Base chance','Extra item on a successful trap'],rows,true));
}

function huntingSpeciesUnlocks(species) {
  return (byType.get('RanchingAnimal')||[]).filter(n=>guideV2ReqList(n).some(r=>
    bare(r.Type)==='HuntingAnimalSpecies'&&r.Data?.Species===species.id));
}

function huntingSpeciesOverview(species) {
  const unlocks=huntingSpeciesUnlocks(species);
  const drops=huntingSpeciesProducts(species);
  const notes=['<p>This is a rare variant of the hunt below, not a separate hunt you can select.</p>'];
  if(unlocks.length)notes.push('<p>Trap this variant to meet the species requirement for '+unlocks.map(n=>link(n,true)).join(', ')+' in Ranching. The Ranching level requirement still applies.</p>');
  notes.push(drops.length?table(['Extra item','Quantity','Chance after trapping this variant'],drops.map(x=>[
    entityV2Named('Item',x.Item),numericCell(x.Quantity),publicChanceDisplay(x.Chance)]),true):'<p>No extra item. Regular hunt products still apply.</p>');
  return {id:'hunting-variant',title:'About This Variant',body:notes.join('')};
}
