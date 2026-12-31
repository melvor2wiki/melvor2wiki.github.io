"""Reconstruct the checked static release without network access or dependencies."""
import base64,hashlib,io,json,zipfile,os,re,shutil
from pathlib import Path
root=Path(__file__).resolve().parent
manifest=json.loads((root/'release-manifest.json').read_text())
parts=sorted((root/'release').glob('site-*.b64'))
assert len(parts)==manifest['parts'], 'Release part count mismatch'
data=base64.b64decode(''.join(p.read_text() for p in parts),validate=True)
assert len(data)==manifest['bytes'] and hashlib.sha256(data).hexdigest()==manifest['sha256'], 'Release integrity check failed'
out=root/'public';out.mkdir(exist_ok=True)
with zipfile.ZipFile(io.BytesIO(data)) as archive:
    for entry in archive.infolist():
        target=(out/entry.filename).resolve()
        assert target.is_relative_to(out.resolve()) and not entry.is_dir(), 'Invalid release path'
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_bytes(archive.read(entry))
print('Verified static release:',len(parts),'parts')

# Replace undersized thumbnails with artwork extracted from the installed game.
data_path = out / 'data.js'
assignment = data_path.read_text(encoding='utf-8')
prefix, encoded = assignment.split('=', 1)
payload = json.loads(json.loads(encoded.strip().removesuffix(';')))
with zipfile.ZipFile(root / 'release/artwork-refresh.zip') as artwork:
    replacements = json.loads(artwork.read('images.json'))
    for key, target in replacements.items():
        assert re.fullmatch(r'assets/\d+-[a-f0-9]{12}\.webp', target)
        asset = artwork.read(target)
        assert hashlib.sha256(asset).hexdigest()[:12] == Path(target).stem.rsplit('-', 1)[1]
        (out / target).write_bytes(asset)
        assert key in payload['images']
    old_paths = set(payload['images'].values())
    payload['images'].update(replacements)
    for old in old_paths - set(payload['images'].values()):
        assert re.fullmatch(r'assets/\d+\.webp', old)
        (out / old).unlink()
def apply_game_patch(path, checksum):
    patch_bytes = path.read_bytes()
    assert hashlib.sha256(patch_bytes).hexdigest() == checksum
    with zipfile.ZipFile(io.BytesIO(patch_bytes)) as patch:
        delta = json.loads(patch.read('delta.json'))
        assert payload['build'] == delta['from'], 'Game patch requires a different base build'
        payload['build'] = delta['build']
        payload['gameVersion'] = delta['version']
        payload['game']['EntityConfig'].update(delta['config'])
        if 'componentModifierDescriptions' in delta:
            payload['game']['ComponentModifierDescriptions'] = delta['componentModifierDescriptions']
        for kind, changes in delta['types'].items():
            rows = {row['Id']: row for row in payload['game']['Objects'].get(kind, [])}
            for removed in changes['removed']:
                del rows[removed]
            rows.update((row['Id'], row) for row in changes['updated'])
            order = changes.get('order', rows.keys())
            assert len(order) == len(rows)
            payload['game']['Objects'][kind] = [rows[key] for key in order]
        for key in ('guides','monsters'):
            payload[key] = json.loads(patch.read(key+'.json'))
        for target in set(delta['imagePaths'].values()):
            assert re.fullmatch(r'assets/patch-[a-f0-9]{20}\.webp', target)
            asset = patch.read(target)
            assert hashlib.sha256(asset).hexdigest()[:20] == Path(target).stem.removeprefix('patch-')
            (out / target).write_bytes(asset)
        payload['images'].update(delta['imagePaths'])
        if 'registryCanonicalSHA256' in delta:
            canonical = json.dumps(payload['game'], sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()
            assert hashlib.sha256(canonical).hexdigest() == delta['registryCanonicalSHA256'], 'Native registry mismatch'
            payload['priorNames'] = delta['priorNames']
            payload['registrySHA256'] = delta['registryRawSHA256']

apply_game_patch(root/'release/game-26886380.zip', 'de114adf37a8345be04b80d2e8c3219adb9257c3cf1d181ef58edd1e58c72201')
apply_game_patch(root/'release/game-27079290.zip', '88b636297a0ad6743c719d50f031d732af8ef2e8fd0d1fd176adb67f9e530d4f')
# Restore missing thumbnails from the same game's packed texture imports.
mini_icons = {}
if payload['build'] == '27079290':
    missing_icons = (root/'release/missing-icons-27079290.zip').read_bytes()
    assert hashlib.sha256(missing_icons).hexdigest() == '98b2854c2a7b7028ad5af3bc8641c25364db25c64127dd1ebf3712570b0ad64f'
    with zipfile.ZipFile(io.BytesIO(missing_icons)) as archive:
        icons = json.loads(archive.read('images.json'))
        mini_icons = json.loads(archive.read('mini-icons.json'))
        assert {k.removeprefix('res://') for k in mini_icons} == set(icons)
        assert all(v.startswith('data:image/webp;base64,') for v in mini_icons.values())
        assert not set(icons).intersection(payload['images']), 'Missing-icon patch would overwrite originals'
        assert all(key.startswith('Assets/Items/') for key in icons)
        for target in set(icons.values()):
            assert re.fullmatch(r'assets/patch-[a-f0-9]{20}\.webp', target)
            asset = archive.read(target)
            assert hashlib.sha256(asset).hexdigest()[:20] == Path(target).stem.removeprefix('patch-')
            (out / target).write_bytes(asset)
        payload['images'].update(icons)
# Preserve the exact old walkthrough against its original build, never against current data.
import sys
sys.path.insert(0,str(root/'tools'))
from historical_completion_p573 import render as historical_render
historical_proof = historical_render(root,out,payload)
assert historical_proof['visible_steps']==9148 and historical_proof['pages']==46
# Verified native registry delta, including updated and restored art.
native_release = root/'release/game-27559172.zip'
apply_game_patch(native_release, '628df1e7ca5ea07184b3527104c597ff63c28061af7b89786572ac25e1c1d227')
with zipfile.ZipFile(native_release) as native:
    mini_icons.update(json.loads(native.read('mini-icons.json')))
# Artisan primary rewards compare Chance to one roll in [0, 1].
# A value above 1 is guaranteed; quantity and doubling are separate.
# Normalize for all wiki consumers without altering the source game archives.
for recipe in payload['game']['Objects'].get('ArtisanRecipe', []):
    for product in recipe.get('Products') or []:
        if product.get('Chance', 1) > 1:
            product['Chance'] = 1
data_path.write_text(prefix + '= ' + json.dumps(json.dumps(payload, separators=(',', ':'))) + ';\n', encoding='utf-8')

# One fixed bundle of 40 px icons keeps imported equipment choices out of request URLs.
icon_bytes = (root / 'release/combat-icons-26886380.zip').read_bytes()
assert hashlib.sha256(icon_bytes).hexdigest() == 'c7213ceb6ca40f804b75a06534f3f8ac865e12812a2f9832b0d0357ef8d3cade'
with zipfile.ZipFile(io.BytesIO(icon_bytes)) as icons:
    combat_module = icons.read('combat-icons.js').decode('utf-8')
    combat_icons = json.loads(combat_module.removeprefix('export default ').strip().removesuffix(';'))
    combat_icons.update(mini_icons)
    (out / 'combat-icons.js').write_text('export default '+json.dumps(combat_icons,separators=(',',':'))+';\n',encoding='utf-8')
guide_icon_bytes = (root / 'release/guide-icons-26886380.zip').read_bytes()
assert hashlib.sha256(guide_icon_bytes).hexdigest() == 'df5bea186d42d3ab13fc14d4ee4b6b6a5e2bf2d983231d854478da08f358a052'
with zipfile.ZipFile(io.BytesIO(guide_icon_bytes)) as icons:
    guide_module = icons.read('guide-icons.js').decode('utf-8')
    guide_icons = json.loads(guide_module.removeprefix('export default ').strip().removesuffix(';'))
    # Load a fixed bundle, never individual images selected by the user's save.
    guide_icons.update(mini_icons)
    # Private recommendations only render inline art from fixed bundles.
    # Include every skill, so creating the table never requests save-selected assets.
    for skill in payload['game']['Objects'].get('LegacySkillNavigationOption', []):
        key = skill.get('Icon')
        if not key or key in guide_icons:
            continue
        art = payload['images'].get(key.removeprefix('res://'))
        if not art:
            continue
        if art.startswith('assets/'):
            art = base64.b64encode((out / art).read_bytes()).decode('ascii')
        guide_icons[key] = 'data:image/webp;base64,' + art
    (out / 'guide-icons.js').write_text('export default '+json.dumps(guide_icons,separators=(',',':'))+';\n',encoding='utf-8')

# Reader-facing form changes are maintained separately from the large game-data release.
app_path=out/'app.js'
app=app_path.read_text(encoding='utf-8')
# Game data retains retired purchases for legacy saves and reference links,
# but only the Shop entity's configured IDs are candidates for new purchases.
shop_id_marker = 'const bare = value => String(value ?? "").split(":").at(-1);'
assert app.count(shop_id_marker) == 1
app = app.replace(shop_id_marker, shop_id_marker + '''
const shopPurchaseIds = new Set((game.EntityConfig[namespaced("Shop")]?.Purchases || [])
  .map(row => typeof row === "string" ? row : row?.Id)
  .filter(id => typeof id === "string" && id.length).map(namespaced));
function activeShopPurchase(node) {
  return node?.type === "ShopPurchase" && shopPurchaseIds.has(node.id);
}
function activeShopPurchases() {
  return (byType.get("ShopPurchase") || []).filter(activeShopPurchase);
}
''')
shop_category_marker = 'n => ["ShopPurchase", "ItemUpgrade"].includes(n.type)'
assert app.count(shop_category_marker) == 1
app = app.replace(shop_category_marker, 'n => activeShopPurchase(n) || n.type === "ItemUpgrade"')
ref_marker = '  walk(data, [], (value, path, parent) => {'
assert app.count(ref_marker) == 1
app = app.replace(ref_marker, '  if (node.type === "ShopPurchase" && !activeShopPurchase(node)) continue;\n' + ref_marker)
start=app.index('function publicSuggest(')
end=app.index('function publicRoute(',start)
app=app[:start]+(root/'overrides/public-suggest.js').read_text(encoding='utf-8-sig')+app[end:]
app=app.replace('const results = records.filter(node => (!type || node.type === type) &&',
                'const matches = records.filter(node => (!type || node.type === type) &&', 1)
marker='  const values = {\n    nome: n => n.name,'
assert app.count(marker)==1
app=app.replace(marker, '  const results = catalogUnique(matches, screen === "cerca" && !type);\n'+marker)
app=app.replace('const brand = imageSource(visuals.logo);','const brand = "data:image/webp;base64,'+base64.b64encode((root/'overrides/logo-high-resolution.webp').read_bytes()).decode()+'";')
favicon_override = 'document.getElementById("wiki-favicon").href = brand;'
assert app.count(favicon_override) == 1, 'Unexpected favicon override'
app=app.replace(favicon_override, 'if (location.protocol === "file:") ' + favicon_override)
app=app.replace('const number = value => italian.format(value);','const number = value => polishNumber(value);')
app=app.replace('Currency: "Currency", Prayer: "Prayer", MagicSpell: "Spell",',
    'Currency: "Currency", Prayer: "Prayer", MagicSpell: "Spell", Imbuement: "Magic Imbuement",')
app=app.replace('n => /Spell|Prayer|CombatStat|Attack|Effect|CombatPassive/.test(n.type)', 'n => catalogCombatType(n.type)')
app=app.replace('SpellBook: ["SpellBook"],', 'SpellBook: ["SpellBook"], Book: ["SpellBook"], Imbuements: ["Imbuement"],')
app=app.replace('Astrology: ["meccaniche", "gilda", "mantelli", "pet", "voci", "pozioni", "bonus"],',
    'Astrology: ["meccaniche", "gilda", "mantelli", "pet", "voci", "constellation-nodes", "pozioni", "bonus"],')
app=app.replace('typeName(node.type) + " " +\n    [...(owners.get(node.key)',
    'typeName(node.type) + (node.type === "Imbuement" ? " imbuements " : " ") +\n    [...(owners.get(node.key)',1)
app=app.replace('const sourcePath = ', '''for (const [skillId, types] of Object.entries(catalogSkillTypes())) {
  const skill = byKey.get("Skill/" + namespaced(skillId));
  if (!skill) continue;
  for (const type of types) for (const node of byType.get(type) || []) {
    if (!owners.has(node.key)) owners.set(node.key, new Set());
    owners.get(node.key).add(skill);
  }
}
const sourcePath = ''', 1)
app=app.replace('function dataRows(records) {', 'function dataRows(records, reference = false) {')
app=app.replace('sortValue(link(node, true), node.name),', 'sortValue(reference ? catalogDirectoryLink(node) : link(node, true), node.name),', 1)
app=app.replace('const results = catalogUnique(matches, screen === "cerca" && !type);',
    'const results = screen === "famiglia" ? matches : catalogUnique(matches, screen === "cerca" && !type);')
app=app.replace('dataRows(results.slice((page - 1) * pageSize, page * pageSize))',
    'dataRows(results.slice((page - 1) * pageSize, page * pageSize), screen === "famiglia")')
app=app.replace('escape(typeName(node.type)), [...(owners.get(node.key) || [])].map(owner => link(owner)).join(" · ") || "—",',
    'escape(typeName(node.type)), catalogSystems(node).map(owner => link(owner)).join(" · ") || "—",')
app=app.replace('  const ordering = params.get("ordine") || "nome";',
    '  const itemIndex = screen === "categoria" && ["items","equipment"].includes(params.get("id"));\n'
    '  const requestedOrder = params.get("ordine");\n'
    '  const ordering = itemIndex && requestedOrder==="sistema" ? "skill-source" : itemIndex && ["tipo", "tempo", "xp"].includes(requestedOrder) ? "nome" : requestedOrder || "nome";\n'
    '  const orderKeys = itemIndex ? ["nome","skill-source","skill-use","prezzo"] : listOrderKeys;')
app=app.replace('sistema: n => [...(owners.get(n.key) || [])].map(owner => owner.name).join(" · "),',
    'sistema: n => catalogSystems(n).map(owner => owner.name).join(" · "),\n'
    '    "skill-source": n => catalogItemSkills(n,"source").map(skill=>skill.name).join(" · "),\n'
    '    "skill-use": n => catalogItemSkills(n,"use").map(skill=>skill.name).join(" · "),')
app=app.replace('[["nome", "Name"], ["tipo", "Type"], ["sistema", "Skill / System"],\n'
    '      ["prezzo", "Sell Price"], ["tempo", "Time"], ["xp", "XP"]], ordering)',
    '[["nome", "Name"], ...(types.length > 1 ? [["tipo", "Type"]] : []), ...(itemIndex ? [["skill-source","Skill Source"],["skill-use","Skill Use"]] : [["sistema", "Skill / System"]]),\n'
    '      ["prezzo", "Sell Price"], ...(itemIndex ? [] : [["tempo", "Time"], ["xp", "XP"]])], ordering)')
app=app.replace('table(listHeaders, dataRows(results.slice((page - 1) * pageSize, page * pageSize), screen === "famiglia"), true)',
    'table(itemIndex ? ["Name","Skill Source","Skill Use","Sell Price"] : listHeaders, itemIndex ? '
    'catalogItemSkillRows(results.slice((page - 1) * pageSize, page * pageSize)) : dataRows(results.slice((page - 1) * pageSize, page * pageSize), screen === "famiglia"), true)')
app=app.replace('listOrderKeys.indexOf(ordering)', 'orderKeys.indexOf(ordering)').replace('listOrderKeys[Number(header.dataset.sortField)]','orderKeys[Number(header.dataset.sortField)]')
app=app.replace("n.type === 'Enemy' || actionTypes.has(n.type) ||", "n.type === 'Enemy' || actionTypes.has(n.type) || catalogFeatured(n.type) ||",1)
app=app.replace('if (name === "Magic") sections.push(...wikiSpellSections());',
    'if (name === "Magic") sections.push(...wikiSpellSections(), ["imbuements", "Magic Imbuements", catalogImbuements(false)]);')
app=app.replace('  wikiReferenceOrder(name, sections);', '''  const reference = catalogSkillReference(name);
  if (reference) sections.push(["skill-reference", "Related Game Data", reference]);
  wikiReferenceOrder(name, sections);''',1)
app=app.replace('const coreRecords = name === "Magic" ? byType.get("MagicSpell") || [] :',
    'const coreRecords = name === "Magic" ? [...(byType.get("MagicSpell") || []), ...catalogImbuementNodes(true)] :')
app=app.replace('    \'<a href="#/guides">Skill Training Guides</a>\',\n  ]);',
    '    \'<a href="#/guides">Skill Training Guides</a>\',\n    \'<a href="#/famiglia?id=Imbuement">Magic Imbuements</a>\',\n    \'<a href="#/famiglie">Game Data Index</a>\',\n  ]);',1)
# Keep all loot views on the same probability model.
for name, marker in [
    ('wikiFish', 'function wikiMiningRocks('),
    ('publicRefChance', 'function publicItem('),
    ('publicFraction', 'function publicEnemyValue('),
    ('wikiProductRows', 'function wikiThievingAreas('),
]:
    start = app.index('function ' + name + '(')
    end = app.index(marker, start)
    app = app[:start] + app[end:]
start = app.index('  const dropTable = (heading, entries, activation = null)')
end = app.index('  if (node.type === "Item")', start)
app = app[:start] + '''  const dropTable = (heading, entries, activation = 1) => {
    chunks.push(lootTable(heading, node, entries, row => lootWeightedChance(entries, row, activation),
      node.type === 'ThievingRecipe' ? (heading === 'Completion Loot' ? 'Base chance per completed target.' : 'Base chance per successful stage.') : ''));
  };
''' + app[end:]
app = app.replace('["CompletionDropTable", "Completion Loot", null]', '["CompletionDropTable", "Completion Loot", 1]')
app = app.replace('itemTable("Special Products", d.SpecialProducts);',
    'chunks.push(lootTable("Special Items", node, d.SpecialProducts, row => lootActionChance(node, "SpecialProducts", row)));')
app = app.replace('if (d.Levels?.length) chunks.push', '''if (node.type === "FishingRecipe") chunks.push(
    lootTable("Fish", node, d.RandomProducts, row => lootActionChance(node, "RandomProducts", row), "Base chance per fishing action.")
  );
  if (d.Levels?.length) chunks.push''', 1)
app = app.replace('itemList(n.data.RandomProducts, n), itemList(n.data.SpecialProducts, n)', 'lootItemList(n, "RandomProducts"), lootItemList(n, "SpecialProducts")')
app = app.replace('itemEntry(item, node, true)).join("<br>")', 'itemEntry({...item, Chance: lootActionChance(node, "SpecialProducts", item)}, node, true)).join("<br>")')
app = app.replace('Within a table, item chance equals its weight divided by the total weight. Table activation is a separate roll.',
    'Chances include the table activation roll and use the base rates for a successful stage or a completed target.')
app = app.replace('escape(publicRefChance(r))', 'publicRefChance(r)')
start = app.index('    let chance = typeof p.Chance')
end = app.index('    const skill = [...(owners.get(ref.from.key)', start)
app = app[:start] + '''    const chance = publicRefChance(ref);
''' + app[end:]
app = app.replace('"Quantity", "Chance or Weight"], computed.map', '"Quantity", "Chance"], computed.map')
app = app.replace("amount + '</span>', escape(chance)", "amount + '</span>', chance")

app = app.replace('numericCell(p.Quantity), numericCell(p.Chance * 100, "%")',
    'numericCell(p.Quantity), lootChanceCell(p.Chance)')
app = app.replace('numericCell(d.BaseCurrencyLootChance * 100, "%")', 'lootChanceCell(d.BaseCurrencyLootChance)')
app = app.replace('numericCell(n.data.BaseProductChance * 100, "%")', 'lootChanceCell(n.data.BaseProductChance)')
app = app.replace('function time(node) {\n  const data = node.data;',
    'function time(node) {\n  const data = node.data;\n'
    '  if (node.type === "FarmingRecipe" && Number.isFinite(data.BaseInterval)) return farmingDuration(data.BaseInterval / 1000);')
app = app.replace('const label = node.type === "ArtisanRecipe" && node.data.Steps > 1',
    'const label = node.type === "FarmingRecipe" ? "Growth time" :\n      node.type === "ArtisanRecipe" && node.data.Steps > 1')
app = app.replace('numericCell(n.data.BaseInterval / 1000, " s"), numericCell(n.data.BaseExperience),\n      wikiCountedItems',
    'sortValue(farmingDuration(n.data.BaseInterval / 1000), n.data.BaseInterval, true), numericCell(n.data.BaseExperience),\n      wikiCountedItems')
app = app.replace('numericCell(n.data.Regrows),',
    'n.data.Regrows > 0 ? sortValue(number(n.data.Regrows) + " × " + farmingDuration(n.data.RegrowInterval / 1000), n.data.Regrows, true) : numericCell(n.data.Regrows),')
app = app.replace('"Base Product Chance"', '"Early Break Chance"')
app = app.replace('numericCell(n.data.FishChance * 100, "%")', 'lootChanceCell(n.data.FishChance)')
app = app.replace('link(n) + " · " + number(n.data.FishChance * 100) + "%"',
    'link(n) + " · " + publicChanceDisplay(n.data.FishChance)')
app = app.replace('  const itemTable = (heading, entries) => {\n    if (!entries?.length) return;',
    '  const itemTable = (heading, entries) => {\n    if (!entries?.length) return;\n    const showChance = entries.some(p => Number.isFinite(p.Chance) && p.Chance < 1);')
app = app.replace('item?.data.SellsFor ? escape(value(item)) : "—", numericCell(p.Chance != null ? p.Chance * 100 : 100, "%")',
    'item?.data.SellsFor ? escape(value(item)) : "—", ...(showChance ? [lootChanceCell(p.Chance ?? 1)] : [])')
app = app.replace('"Sell Price per Unit", "Base Chance"], entries.map',
    '"Sell Price per Unit", ...(showChance ? ["Chance"] : [])], entries.map')
start = app.index('function publicDetail(')
end = app.index('function publicGuides(', start)
detail = app[start:end]
technique_anchor = '  const d=n.data;'
assert detail.count(technique_anchor) == 1, 'Unexpected detail renderer'
detail = detail.replace(technique_anchor, technique_anchor + '''
  if(n.type==='Attack')out+=entityV2AttackUsers(n);
  if(n.type==='CombatPassive')out+=entityV2PassiveUsers(n);
  if(n.type==='AgilityTechnique' && d.DifficultyMetBonuses?.length){
    const effects=wikiAllBonusText(d.DifficultyMetBonuses,n);
    if(effects)out+=wikiSection('technique-bonus','Technique Bonus',
      '<p>Applies to obstacles that use this technique when its level meets or exceeds the obstacle difficulty.</p>'+effects);
  }
''', 1)
detail = detail.replace('n=publicCanonical(n);', 'n=publicCanonical(n);\n  if(astrologyDetail(n)||catalogDetail(n))return true;',1)
detail = detail.replace('let out=publicHead(n);', "let out=n.type==='HuntingAnimal'?huntingAnimalSetup(n):'';")
detail = re.sub(r"  const req=requirements\(n\);[^\n]*\n\s*if\(d\.BaseExperience[^\n]*\n", '', detail, count=1)
detail = detail.replace("if(properties.length && n.type!=='MasteryGuildRank')",
    "if(properties.length && !['MasteryGuildRank','ThievingRecipe'].includes(n.type))")
detail = detail.replace("/Interval/.test(k)?number(v/1000)+' s':number(v)",
    "/Interval/.test(k)?(n.type==='FarmingRecipe'?farmingDuration(v/1000):number(v/1000)+' s'):number(v)")
detail = detail.replace('main.innerHTML=out;return true;', '''const facts = entityV2RecordFacts(n);
  if (facts.length) {
    const description = d.Description ? '<p>' + escape(clean(displayText(d.Description))) + '</p>' : '';
    entityV2Render(n,facts,[],description+out);
  } else main.innerHTML=publicHead(n)+out;
  return true;''')
app = app[:start] + detail + app[end:]
start = app.index('  if (type === "HuntingAnimal") return table(')
end = app.index('  if (type === "AgilityCourse")', start)
hunting_table = app[start:end]
assert hunting_table.endswith('  ]), true);\n')
hunting_table = hunting_table.replace('return table(', """return '<div class="hunting-overview">' + table(""", 1)
hunting_tools = 'reference(n.data.Tool, ["HuntingTool"]) + "<br>" + reference(n.data.TrapType, ["HuntingTrapType"]),'
assert hunting_table.count(hunting_tools) == 1
hunting_table = hunting_table.replace(hunting_tools, """
    '<div class="hunting-tool-stack">' + ([n.data.Tool && reference(n.data.Tool, ["HuntingTool"]),
      n.data.TrapType && reference(n.data.TrapType, ["HuntingTrapType"])].filter(Boolean).join("") || "—") + "</div>",
""".strip())
app = app[:start] + hunting_table.replace('  ]), true);', """  ]), true).replace(
    '<div class="table-frame">', '<div class="table-frame" role="region" aria-label="Animals and Traps table" tabindex="0">'
  ) + '</div>';""") + app[end:]

# Keep shared primitives available to the focused reader-facing overrides.
for original, saved in [('link','formatV2OriginalLink'),('icon','formatV2OriginalIcon'),('table','formatV2OriginalTable'),('itemEntry','formatV2OriginalItemEntry'),
                        ('wikiTaskCondition','formatV2OriginalTaskCondition'),
                        ('wikiSkillCoreSections','cleanOriginalCoreSections'),
                        ('wikiReferenceOrder','cleanOriginalReferenceOrder'),
                        ('wikiInfobox','cleanOriginalInfobox'),
                        ('wikiBonusText','cleanOriginalBonusText'),
                        ('numericCell','polishOriginalNumericCell'),
                        ('publicFinishPage','formatV2OriginalFinishPage')]:
    marker='function '+original+'('
    assert app.count(marker)==1, 'Unexpected primitive declaration: '+original
    app=app.replace(marker,'function '+saved+'(',1)
# The bundled formatter handles declared global modifiers; component modifiers use wikiBonusText.
bonus_start=app.index('function wikiAllBonusText(')
bonus_end=app.index('function wikiHasGlobalSkillBoost(',bonus_start)
bonus_formatter=app[bonus_start:bonus_end]
global_end = '''(bonus.Condition ? ' · conditional' : "") + '</span>';'''
assert bonus_formatter.count(global_end) == 1, 'Unexpected global bonus formatter'
global_start = '''    return '<span class="bonus-line ' '''
assert bonus_formatter.count(global_start) == 1, 'Unexpected global bonus markup'
bonus_formatter=bonus_formatter.replace(global_start, global_start.replace('return ', 'const markup = ')).replace(
    global_end, global_end + '\n    return wikiAttachBonusScope(markup, bonus, source);')
app=app[:bonus_start]+bonus_formatter+app[bonus_end:]
for module in ['wiki-format','training-guides','entity-pages','hunting-reference','skill-cleanup','training-reader','layout-polish']:
    app+='\n'+(root/'overrides'/f'{module}.js').read_text(encoding='utf-8-sig')
app+='\n'+(root/'overrides/catalog-coverage.js').read_text(encoding='utf-8')
app+='\n'+(root/'overrides/astrology.js').read_text(encoding='utf-8')
app+='\n'+(root/'overrides/money-guide.js').read_text(encoding='utf-8')
app+='\n'+(root/'overrides/money-supply.js').read_text(encoding='utf-8-sig')
app+='\n'+(root/'overrides/money-combos.js').read_text(encoding='utf-8-sig')
app+='\n'+(root/'overrides/money-explorer.js').read_text(encoding='utf-8-sig')
app+='\n'+(root/'overrides/money-supplement.js').read_text(encoding='utf-8-sig')
app+='\n'+(root/'overrides/idle-calculator.js').read_text(encoding='utf-8')
app+='\n'+(root/'overrides/drop-odds.js').read_text(encoding='utf-8')
app+='\n'+(root/'overrides/drop-calculator.js').read_text(encoding='utf-8')
app+='\n'+(root/'overrides/training-route.js').read_text(encoding='utf-8')
app+='\n'+(root/'overrides/farming-training.js').read_text(encoding='utf-8')
app+='\n'+(root/'overrides/mining-training.js').read_text(encoding='utf-8')
for module in ['save-reader','save-analysis','save-luck','save-dashboard','combat-model','combat-optimizer','combat-planner','upgrade-advisor','completion-route','completion-guide','patch-current']:
    app+='\n'+(root/'overrides'/f'{module}.js').read_text(encoding='utf-8')
shutil.copytree(root/'overrides/save-vendor',out/'save-vendor',dirs_exist_ok=True)
shutil.copyfile(root/'overrides/save-string-menu.png',out/'assets/save-string-menu.png')
shutil.copytree(root/'overrides/combat-stat-icons',out/'assets/combat-stat-icons',dirs_exist_ok=True)
app+='\n'+(root/'overrides/analytics.js').read_text(encoding='utf-8')
app+='\n'+(root/'overrides/combat-stats-effects.js').read_text(encoding='utf-8')
effect_label = "(e?' · '+escape(e.name):'')"
assert app.count(effect_label) == 1, 'Unexpected standalone combat effect markup'
app = app.replace(effect_label, "(e?' · '+combatStatsTopicLink(e.id,e.name):'')")
assert app.count('  if(d.Enemies?.length)out+=') == 1, 'Unexpected combat area detail markup'
app = app.replace('  if(d.Enemies?.length)out+=', '  out+=combatStatsEntityInteractions(n);\n  if(d.Enemies?.length)out+=')
purchase_list_marker = "const purchases = byType.get('ShopPurchase') || [];"
assert app.count(purchase_list_marker) == 1
app = app.replace(purchase_list_marker, 'const purchases = activeShopPurchases();')
shop_location_marker = 'function shopPurchaseLocation(n) {'
assert app.count(shop_location_marker) == 1
app = app.replace(shop_location_marker, shop_location_marker +
    '\n  if (!activeShopPurchase(n)) return "Not listed in the in-game Shop for this build.";')
shop_bonus_marker = 'const shop = (byType.get("ShopPurchase") || []).filter('
assert app.count(shop_bonus_marker) == 1
app = app.replace(shop_bonus_marker, 'const shop = activeShopPurchases().filter(')
# Serve the reproducible fresh-character route only to readers who open the walkthrough.
compiled_path = root / ('release/completion-default-'+str(payload['build'])+'.zip')
if not compiled_path.exists():
    compiled_path = root/'release/completion-default.zip'
with zipfile.ZipFile(compiled_path) as compiled:
    prepared_raw=compiled.read('completion-default.json')
    prepared=json.loads(prepared_raw)
    if prepared['build']==payload['build']:
        app+='\nconst completionPublishedPriority='+json.dumps(prepared['route']['priority'])+';\n'
        saved_base=prepared.get('savedBasePriority')
        if isinstance(saved_base,str) and saved_base:
            app+='const completionPublishedSavedBasePriority='+json.dumps(saved_base)+';\n'
    namespace = payload['game']['Namespace']
    def shop_key(row):
        key = row if isinstance(row, str) else row['Id']
        return 'ShopPurchase/' + (key if ':' in key else namespace + ':' + key)
    active_shop_keys = {shop_key(row) for row in payload['game']['EntityConfig'][namespace + ':Shop']['Purchases']}
    active_quest_keys = {
        'Quest/' + (key if ':' in key else namespace + ':' + key)
        for row in payload['game']['EntityConfig'][namespace + ':Quests']['Quests']
        for key in [row if isinstance(row, str) else row['Id']]
    }
    def available_step(row):
        # Prior work, resources, quest contexts and rewards belong to the same
        # chronology. Reject an obsolete compiled route rather than filtering
        # just its display and accidentally keeping rewards or XP.
        if isinstance(row, list):
            return all(map(available_step, row))
        if not isinstance(row, dict):
            return True
        key = row.get('$node', '')
        if key.startswith('Quest/') and key not in active_quest_keys:
            return False
        if key.startswith('ShopPurchase/') and key not in active_shop_keys:
            return False
        quest_id = row.get('Quest')
        if isinstance(quest_id, str) and 'Quest/' + (quest_id if ':' in quest_id else namespace + ':' + quest_id) not in active_quest_keys:
            return False
        return all(map(available_step, row.values()))
    if prepared['build']==payload['build'] and all(map(available_step, prepared['route']['steps'])):
        assert all(row['number']==i for i,row in enumerate(prepared['route']['steps'],1))
        version=hashlib.sha256(prepared_raw).hexdigest()[:12]
        filename=f'completion-default-{version}.js'
        (out/filename).write_text('export default '+json.dumps(json.dumps(prepared['route'],separators=(',',':')))+';\n',encoding='utf-8')
        app+=('\nasync function completionPreparedRoute() { const source=await import("./'+filename+'"); '
              'return JSON.parse(source.default,(_,value)=>value?.$node ? byKey.get(value.$node)||null : value); }\n')
# A skill ID can also be the ID of an unrelated entity. Resolve combat
# requirements by type before the legacy generic reference fallback.
task_ref = 'function wikiTaskRef(id, key, task) {'
assert app.count(task_ref)==1
app=app.replace(task_ref,task_ref+'''
  if (id && (key === 'Style' || key === 'Stance')) {
    const target=publicNode(key==='Style'?'CombatStyle':'AttackStance',id);
    return target ? link(target,true) : escape(human(id));
  }''')
# Keep the separate benchmark out of the landing-page download.
training_raw=(root/'release/completion-p127.json').read_bytes()
training=json.loads(training_raw)
assert len(training['stages'])==268
elapsed=0
for row in training['stages']:
    assert row['days']>=0 and row['label'].strip()
    elapsed+=row['days']
    assert abs(elapsed-row['total'])<1e-8
assert abs(elapsed-1092.2782038050293)<1e-8
for suffix in [' level 99',' rank 5']:
    assert len({goal for row in training['stages'] for goal in row['goals'] if goal.endswith(suffix)})==25
training_file='completion-training-'+hashlib.sha256(training_raw).hexdigest()[:12]+'.js'
(out/training_file).write_text('export default '+json.dumps(training,separators=(',',':'))+';\n',encoding='utf-8')
app+='\nasync function completionCalendarData(){return (await import("./'+training_file+'")).default;}\n'
app, community_count = re.subn(r' \+\n    wikiSection\("community-home", "Community", .*\);\n', ';\n', app)
assert community_count == 1, 'Unexpected community section markup'
app, reference_count = re.subn(r' \+\n    wikiSection\("reference-home", "Reference Tables", table\(.*?\n    \]\), true\)\);\n', ';\n', app, flags=re.S)
assert reference_count == 1, 'Unexpected home reference table markup'
app = app.replace('const groupCounts = new Map(groups.map(([id, , test]) => [id, all.filter(test).length]));\n', '')
app = app.replace('"Magic and Combat"', '"Combat"')
app = app.replace("escape(title) +\n  '</strong> '", "escape(title) +\n  ':</strong> '")
app = app.replace('["items", "equipment", "skills", "actions", "areas", "enemies", "combat"].map(navGroup)',
                  '["items", "equipment", "skills", "areas", "enemies", "combat"].map(navGroup)')
app = app.replace('>Experience Table</a>', '>XP Table</a>').replace('<h1>Experience Table</h1>', '<h1>XP Table</h1>')
app = app.replace('table(["Level", "Cumulative XP", "XP from Previous Level"], rows, true);',
    '\'<div class="xp-table-grid">\' + [rows.slice(0,50),rows.slice(50)].map(part=>table(["LVL","Cumulative XP","XP from Previous Level"],part,true)).join("") + \'</div>\';')
app = app.replace('+ escape(title) +\n  \':</strong> \'', '+ (title==="Combat" ? navGroup("combat") : escape(title)) +\n  \':</strong> \'')
app = app.replace('<h2>Welcome to the Melvor 2 Wiki!</h2>', '<h2 id="wiki-welcome-player" data-wiki-welcome-pending>Welcome to the Melvor 2 Wiki!</h2>')
app = app.replace('    \'<a href="#/famiglie">Game Data Index</a>\',\n', '')
app, outline_count = re.subn(r'  const outline = document.getElementById\("article-outline"\);\n.*?(?=  publicFinishPage\(\);)', '', app, flags=re.S)
assert outline_count == 1
app, outline_listener_count = re.subn(r'document.getElementById\("article-outline"\)\.addEventListener\("click", event => \{.*?\n\}\);\n', '', app, flags=re.S)
assert outline_listener_count == 1
other_nav = '    navGroup("quests"), navGroup("shops"), navGroup("mastery"), navGroup("pets"),\n'
assert app.count(other_nav) == 1
app = app.replace("  if (screen === 'patch')", "  if (screen === 'categoria' && params.get('id') === 'combat') {wikiCombatDirectory();return true;}\n  if (screen === 'stats-effects') {combatStatsEffectsPage(params);return true;}\n  if (screen === 'privacy') {wikiPrivacyPage();return true;}\n  if (screen === 'completion') {completionGuidePage(params);return true;}\n  if (screen === 'patch')", 1)
combat_nav = 'navRow("Combat", combatSkills.map(navSkill))'
assert app.count(combat_nav) == 1, 'Unexpected combat navigation markup'
app = app.replace(combat_nav, 'navRow("Combat", [...combatSkills.map(navSkill), combatStatsEffectsLink()])')
app = app.replace('<h1>Skill Training Guides</h1><p>', "<h1>Skill Training Guides</h1><p>'+completionGuideHref()+'</p><p>", 1)
app = app.replace('navRow("Other",', 'navRow("Others",', 1)
other_activity = '    \'<a href="https://db.melvor.aevv.net/live" target="_blank" rel="noopener">Player Activity ↗</a>\',\n'
assert app.count(other_nav + other_activity) == 1, 'Unexpected home tools navigation'
player_activity_label = 'Player Activity <svg aria-hidden="true" focusable="false" width="0.8em" height="0.8em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12 12 4M5 4h7v7"/></svg></a>'
app = app.replace(other_nav + other_activity, """    '<a class="row-link" href="#/save">Save Analyzer</a>',
    '<a class="row-link" href="#/idle">' + wikiIdleIcon() + 'Can I Idle?</a>',
    '<a class="row-link" href="#/combat-simulator">' + combatStatsArt('AttacksIcon') + 'Combat Simulator</a>',
    moneyNavLink(),
    '<a class="row-link" href="#/save-luck">' + icon(publicNode('Item','DrownedOrb')) + ' How Lucky Are You?</a>',
    completionGuideHref(),
""" + other_activity.replace('Player Activity ↗</a>', player_activity_label) + other_nav, 1)
# Keep the data build distinct from the latest official game patch.
latest_game_version = manifest.get('latestGameVersion', payload['gameVersion'])
assert re.fullmatch(r'\d+\.\d+\.\d+-alpha', latest_game_version), 'Invalid latest game version'
nav_game_version = "escape(payload.build) + ' · Wiki data: <a href=\"#/patch\">' + escape(payload.gameVersion) + '</a>"
if latest_game_version != payload['gameVersion']:
    nav_game_version += ' · Latest game: <a href="#/patch">' + latest_game_version + '</a>'
nav_game_version += "</div>'"
assert "escape(payload.build) + '</div>'" in app, 'Missing game version header'
app = app.replace("escape(payload.build) + '</div>'", nav_game_version, 1)
for character in '\u2013\u2014\u2019\u00d7\u00b7':
    assert character.encode('utf-8').decode('cp1252') not in app, 'Corrupted text in app.js'
app=app.replace('toLocaleString("en-US", {', 'toLocaleString(wikiNumberLocale(), { useGrouping: "always",')
app=app.replace('toLocaleString("en-US")', 'toLocaleString(wikiNumberLocale(), { useGrouping: "always" })')
# The version belongs beside the existing attribution in the shared footer.
wiki_release = manifest['wikiVersion']
assert re.fullmatch(r'\d+\.\d+', wiki_release), 'Invalid wiki version'
footer_attribution = '<span>Unofficial Melvor Idle 2 community wiki. Game names and artwork belong to their respective owners.</span>'
assert app.count(footer_attribution) == 1, 'Unexpected footer markup'
release_markup = (
    f'<span class="wiki-release">Wiki v{wiki_release} ('
    '<a href="https://ko-fi.com/sectex" target="_blank" rel="noopener noreferrer">Patch notes on Ko-fi</a>)</span>'
)
app = app.replace(footer_attribution,
    ' · <a href="#/privacy">Privacy and cookies</a>' +
    footer_attribution.removesuffix('</span>') + ' ' + release_markup + '</span>', 1)
# Keep the version visible on the suggestion page, without adding a link to itself.
footer_gate = "  if(!document.getElementById('suggest-form')){"
footer_append = "main.append(footer);"
assert app.count(footer_gate) == 1 and app.count(footer_append) == 1, 'Unexpected shared footer renderer'
app = app.replace(footer_gate, "  {", 1).replace(footer_append,
    "if(document.getElementById('suggest-form')){footer.firstElementChild.remove();footer.firstChild.remove();}"
    + footer_append, 1)
# Keep the toolbar mounted above main; updating its link must not move it after h1.
for placement in (
    "  const tabs=main.querySelector('.page-head .article-tabs'); if(tabs)main.querySelector('.page-head').after(tabs);",
    '  const tabs = document.querySelector(".article-tabs");',
    '  if (tabs) document.querySelector(".wiki-content").prepend(tabs);',
    '  if (title && tabs) title.after(tabs);',
):
    assert app.count(placement) == 1, 'Unexpected article toolbar placement'
    app = app.replace(placement+'\n', '', 1)
toolbar_links = "main.querySelectorAll('.article-tabs a')"
assert app.count(toolbar_links) == 1, 'Unexpected article toolbar link'
app = app.replace(toolbar_links, "document.querySelectorAll('.wiki-content > .article-tabs a')", 1)
# Mark unavailable Bonfires at their shared section and record headings only.
for original, updated in (
    ("'\"><h2>' + escape(heading)", "'\"><h2>' + wikiBonfireHeading(heading)"),
    ("icon(n) + '<h1>' + escape(n.name) + '</h1></header>'", "icon(n) + '<h1>' + wikiRecordHeading(n) + '</h1></header>'"),
    ("main.innerHTML = '<h1>' + escape(title) + '</h1>' + (hint", "main.innerHTML = '<h1>' + wikiBonfireHeading(title, screen === 'famiglia' && params.get('id') === 'FiremakingBonfire') + '</h1>' + (hint"),
):
    assert app.count(original) == 1, 'Unexpected Bonfire heading renderer: ' + original
    app = app.replace(original, updated, 1)
# Expose the Smithing mechanic as a reference page, not a purchase or a recipe.
for original, updated in (
    ("|FiremakingBonfire|RanchingAnimalVariant|", "|FiremakingBonfire|SacrificialAnvilRewardMode|RanchingAnimalVariant|"),
    ("  if(astrologyDetail(n)||catalogDetail(n))return true;", "  if(anvilDetail(n)||astrologyDetail(n)||catalogDetail(n))return true;"),
):
    assert app.count(original) == 1, 'Unexpected Sacrificial Anvil integration point: ' + original
    app = app.replace(original, updated, 1)
# The bundled shell used to render before overrides initialized their shared state.
# Direct links now resolve during that first render, so start only after all code is loaded.
initial_render = 'window.addEventListener("hashchange", render);\nrender();'
assert app.count(initial_render) == 1, 'Unexpected initial render'
app = app.replace(initial_render, 'window.addEventListener("hashchange", render);', 1)
app += '\nrender();\n'
guide_icons_version=hashlib.sha256((out / 'guide-icons.js').read_bytes()).hexdigest()[:12]
app=app.replace("import('./guide-icons.js')","import('./guide-icons.js?v="+guide_icons_version+"')")
app_path.write_text(app,encoding='utf-8')
style=out/'style.css'
style.write_text(style.read_text(encoding='utf-8')+'\n'+(root/'overrides/suggest.css').read_text(encoding='utf-8-sig'),encoding='utf-8')
for module in ['wiki-format','training-guides','entity-pages','skill-cleanup','training-reader','layout-polish','idle-calculator','save-dashboard','combat-planner','analytics','combat-stats-effects']:
    style.write_text(style.read_text(encoding='utf-8')+'\n'+(root/'overrides'/f'{module}.css').read_text(encoding='utf-8-sig'),encoding='utf-8')
html=out/'index.html'
html.write_text(html.read_text(encoding='utf-8').replace("connect-src 'none'",'connect-src https://ijmztvsjdzypvxnlicbf.supabase.co').replace('<strong>Melvor 2 Wiki</strong>','<strong>MELVOR 2</strong>'),encoding='utf-8')
support_arrow = '<svg aria-hidden="true" focusable="false" width="11" height="11" viewBox="0 0 12 12"><path d="M2 10 10 2M4 2h6v6" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>'
hitpoints_icon = 'assets/0058-c06ce21e390d.webp'
assert (out / hitpoints_icon).is_file(), 'Missing existing Hitpoints asset'
support_sidebar = (
    '<div class="sidebar-group sidebar-support"><h3>Support the Wiki</h3>'
    '<a href="https://ko-fi.com/sectex" target="_blank" rel="noopener noreferrer">'
    f'<img src="{hitpoints_icon}" width="17" height="17" alt=""><span>Ko-fi</span>{support_arrow}</a></div>'
)
markup=html.read_text(encoding='utf-8')
markup,count=re.subn(r'(<div class="sidebar-group"><h3>Tools</h3>).*?(<a href="https://db\.melvor\.aevv\.net/live"[^<]*</a>)(</div>)',
    lambda m: support_sidebar + '\n      ' + m[1] + '<a class="save-analyzer-link" href="#/save">Save Analyzer</a>'
    '<a href="https://www.nexusmods.com/melvoridle2/mods/95" target="_blank" rel="noopener noreferrer"><strong>Add button:</strong> View on the Wiki '+player_activity_label.removeprefix('Player Activity ')+m[2] +
    '<label class="wiki-number-preference" for="wiki-number-format"><span>Number format</span><select id="wiki-number-format"><option value="it-IT">1.234,56</option><option value="en-US">1,234.56</option></select></label>'+m[3], markup)
assert count == 1, 'Unexpected sidebar tools markup'
# The desktop sidebar is hidden at 850px and below. Keep the same preference
# accessible immediately above Main Navigation without changing article headings.
mobile_number_format = (
    '<div class="wiki-mobile-preferences"><label for="wiki-number-format-mobile">'
    '<span>Number format</span><select id="wiki-number-format-mobile">'
    '<option value="it-IT">1.234,56</option><option value="en-US">1,234.56</option>'
    '</select></label></div>'
)
page_tab = '<div class="article-tabs"><a href="#">Page</a>'
assert markup.count(page_tab) == 1, 'Unexpected Page tab'
markup = markup.replace(page_tab, '<div class="article-tabs">', 1)
navigation_marker = '<section class="navigation" aria-labelledby="navigation-title">'
assert markup.count(navigation_marker) == 1, 'Unexpected main navigation wrapper'
markup = markup.replace(navigation_marker, mobile_number_format+'\n    '+navigation_marker, 1)

assert markup.count('Player Activity ↗</a>') == 1, 'Unexpected sidebar activity arrow'
markup = markup.replace('Player Activity ↗</a>', player_activity_label, 1)
markup = markup.replace('<a href="#/categoria?id=equipment">Equipment</a><a href="#/categoria?id=enemies">Monsters</a>',
                        '<a href="#/categoria?id=combat">Combat</a>')
markup = markup.replace('<a href="#/categoria?id=areas">Combat Areas and Dungeons</a>', '')
markup, rightbar_count = re.subn(r'^    <aside class="wiki-rightbar"[^\n]*</aside>\n', '', markup, flags=re.M)
assert rightbar_count == 1, 'Unexpected article sidebar markup'
html.write_text(markup,encoding='utf-8')
feedback=json.loads((root/'feedback-config.json').read_text(encoding='utf-8-sig'))
assert re.fullmatch(r'https://ijmztvsjdzypvxnlicbf\.supabase\.co/functions/v1/submit-feedback',feedback['suggestionEndpoint']), 'Invalid public form endpoint'
config={'issueRepository':os.environ.get('GITHUB_REPOSITORY','melvor2wiki/melvor2wiki.github.io'),**feedback}
config['analytics']=json.loads((root/'analytics-config.json').read_text(encoding='utf-8'))
(out/'config.js').write_text('window.WIKI_CONFIG = '+json.dumps(config)+';\n',encoding='utf-8')
print('Anonymous suggestion form configured; no email address or private key embedded')

# Refresh only changed browser files after a deployment; keep the large data cache.
html=out/'index.html'
markup=html.read_text(encoding='utf-8')
placeholder = '<link id="wiki-favicon" rel="icon" type="image/webp">'
assert markup.count(placeholder) == 1, 'Unexpected favicon markup'
markup = markup.replace(placeholder,
    '<link id="wiki-favicon" rel="icon" type="image/png" href="favicon.png" sizes="256x256">\n'
    '  <link rel="apple-touch-icon" href="favicon.png">')
assert markup.count('<title>Melvor 2 Wiki</title>') == 1, 'Unexpected home page title'
site_name_schema = json.dumps({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    'name': 'Melvor 2 Wiki',
    'url': 'https://melvor2wiki.github.io/',
    'alternateName': 'Melvor Idle 2 Wiki',
}, separators=(',', ':'))
markup = markup.replace('<title>Melvor 2 Wiki</title>',
    '<title>Melvor 2 Wiki</title>\n'
    '  <meta name="google-adsense-account" content="ca-pub-9764347514663410">\n'
    '  <link rel="canonical" href="https://melvor2wiki.github.io/">\n'
    '  <meta property="og:site_name" content="Melvor 2 Wiki">\n'
    '  <meta property="og:title" content="Melvor 2 Wiki">\n'
    '  <meta property="og:url" content="https://melvor2wiki.github.io/">\n'
    '  <script type="application/ld+json">' + site_name_schema + '</script>')
markup = markup.replace("script-src 'self';", "script-src 'self' 'wasm-unsafe-eval';")
markup = markup.replace('connect-src https://', "connect-src 'self' https://")
for filename in ('favicon.ico','favicon.png'):
    (out/filename).write_bytes((root/'overrides'/filename).read_bytes())
for filename in ['app.js','config.js','style.css','data.js']:
    version=hashlib.sha256((out/filename).read_bytes()).hexdigest()[:12]
    markup=markup.replace('"'+filename+'"','"'+filename+'?v='+version+'"')
html.write_text(markup,encoding='utf-8')

# Preserve the Google Search Console verification file in each static deployment.
shutil.copyfile(root / 'googleb39f1963ab09b921.html', out / 'googleb39f1963ab09b921.html')

# Publish the AdSense seller declaration without loading ad scripts.
shutil.copyfile(root / 'ads.txt', out / 'ads.txt')
