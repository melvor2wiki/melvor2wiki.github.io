function wikiPatchPage() {
  const ref=wikiSaveRef;
  const notes='https://news.melvoridle.com/game-update-v0-11-8-alpha/';
  const latestNotes='https://news.melvoridle.com/game-update-v0-11-9-alpha/';
  const cores=['BlessedCore','BlessedIronCore'].map(id=>{
    const recipe=publicNode('FiremakingRecipe',id), d=recipe.data;
    const levels=d.Requirements.map(row=>ref('Skill',row.Data.Component.Entity)+' '+number(row.Data.Level)).join('<br>');
    const products=d.Products.map(row=>ref('Item',row.Item)+' ×'+number(row.Quantity)).join('<br>');
    return [ref('Item',id),levels,products,number(d.CurrencyReward.Quantity),
      number(d.BaseExperience),number(d.BaseInterval/1000)+' s'];
  });
  const drops=[
    ['HobgolbinChiefCape','HobgolbinChest'],['BoneScythe','HarvestFarmChest'],['NecromancerAcolyteRing','HarvestFarmChest'],
    ['ToxicStrikesBow','VenomChest'],['VenomQueenBody','VenomChest'],['PestilenceRing','VenomChest'],
    ['ToxicRazorsScimitar','ToxicRazorfish'],['ToxicPowderWand','ToxicMoth'],['EnsnaringBoots','CreeperVines'],
    ['MantisDefender','MangroveMantis'],['SpiderSilkVambraces','MurkwoodSpinner'],['SpiderSilkBoots','MurkwoodTrapper'],
    ['PumpkinHead','JackOLantern'],['AmuletOfMelee','GreenSlime'],['AmuletOfRanged','RedSlime'],['AmuletOfMagic','BlueSlime'],
    ['BasicWizardMitts','RainbowSlime'],['ScarabCharm','SilkbackScarab'],['SiltspinnerCoif','Siltspinner'],['SiltShellShield','SiltScuttler']
  ];
  const dropRows=drops.map(([item,source])=>{
    const chest=publicNode('Item',source)?.data.Capabilities?.['MelvorBase:Openable'];
    const enemy=publicNode('Enemy',source);
    const tables=chest?.DropTable?[{Table:chest.DropTable}]:enemy?.data.Drops?.ItemTables||[];
    let miss=1;
    for(const {Table,Chance=1} of tables) {
      const drop=Table.find(row=>bare(row.Item)===item);
      if(drop)miss*=1-lootWeightedChance(Table,drop,Chance);
    }
    return [ref('Item',item),ref(chest?'Item':'Enemy',source),miss<1?lootChanceCell(1-miss):'—'];
  });
  main.innerHTML='<h1>Patch Notes</h1>'+
    '<h2>0.11.9-alpha · 16 December 2026</h2>'+
    '<p><strong>Game update summary.</strong> Wiki tables and calculators currently use '+escape(payload.gameVersion)+' (Steam build '+escape(payload.build)+'). The current registry reflects this update. Changes below summarize the developer’s announcement; tool estimates remain subject to model limitations.</p>'+
    '<h3>Pets, drops and bank</h3><ul>'+
    '<li>Newly unlocked pets record skill XP and level, activity time and character age. Old unlocks are not backfilled.</li>'+
    '<li>The game can display drop odds as fractions; percentage display uses less rounding.</li>'+
    '<li>The Locked Bank Chest’s Bank Box can buy one upgrade of 50 bank slots.</li></ul>'+
    '<h3>Combat, skills and quests</h3><ul>'+
    '<li>Treants drop tree seeds more often. Waking Helmet gains 187 Protection; Treant Necklace gains 2 Focused Attack.</li>'+
    '<li>Fishing bait stats now apply. The Ceedyr Knife grants 10% more Beast consumable quantity; butterflies in jars are consumed 25% of the time.</li>'+
    '<li>Some early Agility obstacles now use Jumping instead of Balance. Agility intervals update when an Aurora is activated.</li>'+
    '<li>Dungeon Breakout has a Hunting requirement. Regular enemy loot is not rolled from those enemies inside dungeons.</li></ul>'+
    '<p><a href="'+latestNotes+'" target="_blank" rel="noopener">Read the official 0.11.9-alpha changelog</a>.</p>'+
    '<h2>0.11.8-alpha · 2 December 2026</h2>'+
    '<h2>Firemaking and Prayer</h2><p>Burn one core per action for Molten Glass and Prayer Points.</p>'+
    table(['Fuel','Required skills','Products','Prayer Points','Firemaking XP','Base time'],cores)+
    '<h2>Early combat drop buffs</h2><p>Open each item page for the wiki’s drop chance and calculator.</p>'+
    table(['Item','Source','Drop chance'],dropRows,true)+
    '<h2>Other gameplay changes</h2><ul><li>'+ref('Item','RainbowStaff')+' needs one '+ref('Item','RainbowSlime')+
    ' to upgrade. '+ref('Item','RoyalBeeRing')+' needs two '+ref('Item','RoyalHoney')+'.</li>'+
    '<li>Updated wizard gear requirements, quest gates, Mastery Guild tasks and recipe categories.</li>'+
    '<li>Thieving loot uses the corrected Fortune stat. The Fire Wizard set lists the corrected equipment scope.</li></ul>'+
    '<p><a href="'+notes+'" target="_blank" rel="noopener">Read the official full changelog</a>.</p>';
}

function wikiThievingDistractions() {
  const rows=(byType.get('ThievingLocation')||[]).flatMap(location=>(location.data.AvailableDistractions||[]).flatMap(id=>{
    const distraction=publicNode('ThievingDistraction',id);
    if (!distraction) return [];
    const effects=(distraction.data.Bonuses||[]).map(x=>wikiBonusText(x,distraction)).join('<br>');
    return [[link(location,true),escape(distraction.name),guideV2Requirements(distraction),effects]];
  }));
  return rows.length?table(['Location','Distraction','Requirements','Effect'],rows,true):'';
}

function wikiEquipmentSetsFor(item) {
  const sets=(byType.get('EquipmentSetBonus')||[]).filter(set=>set.data.Items?.includes(item.id));
  const rows=sets.flatMap(set=>(set.data.Bonuses||[]).map(tier=>[
    escape(set.name),numericCell(tier.ItemCount),set.data.Items.map(id=>wikiSaveRef('Item',id)).join('<br>'),
    wikiAllBonusText(tier.Modifiers,item)
  ]));
  return rows.length?{id:'set-bonuses',title:'Set Bonuses',body:table(['Set','Pieces equipped','Items','Effect'],rows,true)}:null;
}
