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
    (d.TrapType ? huntingTrapTable(d.TrapType) : '') + trapless);
}

function huntingRelatedSection(node) {
  const animals = (byType.get('HuntingAnimal') || []).filter(animal =>
    node.type === 'HuntingTrapType' ? animal.data.TrapType === node.id :
    node.type === 'HuntingTool' ? animal.data.Tool === node.id :
    node.type === 'HuntingAnimalSpecies' && animal.data.RareSpecies?.some(x=>x.Species===node.id));
  if (!animals.length) return null;
  return {id:'hunting-targets',title:node.type==='HuntingAnimalSpecies'?'Parent Hunts':'Hunting Targets',
    body:table(['Hunt','Location','Tracking tool','Trap type','Preferred bait'],animals.sort(wikiByLevel).map(animal=>[
      link(animal,true), entityV2Named('HuntingLocation',animal.data.Location),
      animal.data.Tool ? entityV2Named('HuntingTool',animal.data.Tool) : '—',
      animal.data.TrapType ? entityV2Named('HuntingTrapType',animal.data.TrapType) : '—',
      animal.data.PreferredBait ? entityV2Named('Item',animal.data.PreferredBait) : '—'
    ]),true)};
}
