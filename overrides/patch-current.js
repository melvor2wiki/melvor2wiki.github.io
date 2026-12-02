function wikiPatch0118Rows() {
  // A list of confirmed changes, never an inferred replacement for loot weights.
  return [
    ['HobgolbinChiefCape','HobgolbinChest','+23%'],
    ['BoneScythe','HarvestFarmChest','+23%'],
    ['NecromancerAcolyteRing','HarvestFarmChest','+23%'],
    ['ToxicStrikesBow','VenomChest','+33%'],
    ['VenomQueenBody','VenomChest','+33%'],
    ['PestilenceRing','VenomChest','+17%'],
    ['PumpkinHead','JackOLantern','+28%'],
    ['BasicWizardMitts','RainbowSlime','+33%'],
    ['ScarabCharm','SilkbackScarab','+100%'],
    ['SiltspinnerCoif','Siltspinner','+100%'],
    ['SiltShellShield','SiltScuttler','+100%']
  ];
}
function wikiPatch0118Ref(type,id) {
  const node=publicNode(type,id);
  return node?link(node,true):escape(human(id));
}
function wikiPatch0118CoreInfo() {
  const ref=wikiPatch0118Ref;
  return '<p>Since <a href="#/patch">v0.11.8-alpha</a>, '+ref('Item','BlessedCore')+' and '+ref('Item','BlessedIronCore')+
    ' can be burned in '+ref('Skill','Firemaking')+' to obtain '+ref('Currency','PrayerPoints')+
    ' and '+ref('Item','MoltenGlass')+'. Both Firemaking and Smithing levels are required. Exact recipe requirements, yields, XP and burn times await the new game data.</p>';
}
function wikiPatch0118Page() {
  const info=payload.partialPatch,ref=wikiPatch0118Ref;
  const rows=info.applied.map(row=>row.kind==='loot'?
    [ref('Item',row.item),ref('Enemy',row.enemy),number(row.before*100)+'% → '+number(row.after*100)+'% table activation']:
    [ref('Item',row.upgrade),ref('Item',row.item),number(row.before)+' → '+number(row.after)+' required']);
  const pending=wikiPatch0118Rows().map(([item,source,change])=>[ref('Item',item),
    ref(publicNode('Item',source)?'Item':'Enemy',source),escape(change)+' relative']);
  main.innerHTML='<h1>Patch Notes</h1><p><strong>Game Update — v0.11.8-alpha</strong> · 2 December 2026</p>'+
    '<p class="wiki-note">Wiki data: Steam build '+escape(payload.build)+' (v0.11.7) with verified balance changes from '+escape(info.version)+
    '. The complete Steam build '+escape(info.targetBuild)+' has not yet been imported. Remaining values and estimates may still reflect v0.11.7.</p>'+
    '<h2>Verified balance changes</h2>'+table(['Item','Source or material','Change'],rows,true)+
    '<p>These exact changes are applied to the shared database, including dependent loot and upgrade calculations.</p>'+
    '<h2>Further drop-rate buffs</h2><p>The official notes specify relative increases but not the complete new loot tables. Previous weights remain until verified data is available.</p>'+
    table(['Item','Source','Announced increase'],pending,true)+
    '<h2>Firemaking and Prayer</h2>'+wikiPatch0118CoreInfo()+
    '<p><strong>Blessed Core:</strong> Stone Elementals, Blackstone Rollers, Blackstone Shooters and Stone Gargoyles.<br>'+
    '<strong>Blessed Iron Core:</strong> Blackstone Golems, Sand Sentinels and Scar Golems.</p>'+
    '<h2>Other gameplay changes</h2><p>The game also updates set-bonus handling, Thieving Fortune, quest and Guild requirements, item classifications, Hunting visibility and Ranching upgrades. Exact data and behavioral changes require the updated game package; they are not assumed in current estimates.</p>'+
    '<p><a href="'+escape(info.source)+'" target="_blank" rel="noopener">Read the official full changelog</a>.</p>';
}
function wikiPatchContext() {
  if(!payload.partialPatch||main.querySelector('[data-patch-context]'))return;
  const hash=location.hash.slice(2),[screen,query='']=hash.split('?');
  if(screen==='patch')return;
  const id=new URLSearchParams(query).get('id')||'';
  const node=byKey.get(id),short=bare(node?.id||id);
  const isCore=['BlessedCore','BlessedIronCore','Firemaking','Prayer'].includes(short);
  const pending=wikiPatch0118Rows().some(([item,source])=>item===short||source===short);
  const tools=['combat-planner','combat-simulator','idle','save-luck','money','completion','guide','guides','pets'];
  const home=Boolean(main.querySelector('#wiki-welcome-player'));
  if(!home&&!isCore&&!pending&&!tools.includes(screen))return;
  const title=main.querySelector('h1');
  if(!title)return;
  const text=isCore?wikiPatch0118CoreInfo():pending?
    '<p class="wiki-note">This loot table has a confirmed buff in <a href="#/patch">v0.11.8-alpha</a>. Exact new weights are not yet verified; displayed rates still use the previous table.</p>':
    '<p class="wiki-note">Data: v0.11.7 with verified v0.11.8 balance changes. <a href="#/patch">Patch coverage</a></p>';
  title.insertAdjacentHTML('afterend','<div data-patch-context>'+text+'</div>');
}

function wikiPatchPage() {
  if(payload.partialPatch)return wikiPatch0118Page();
  const notes='https://news.melvoridle.com/game-update-v0-11-7-alpha/';
  const ref=(type,id)=>wikiSaveRef(type,id);
  const rows=[
    [ref('Skill','Thieving'),'Keltesta Mining Town gains the '+ref('ThievingDistraction','CoalMiner')+' distraction. Mine 20,000 Coal to unlock −5% Perception there. Existing progress counts.'],
    [ref('Skill','Farming'),'Wine costs for Allotment, Herb, Compost and Mill Farm automation are one-third lower.'],
    [ref('Skill','Hunting'),'Basic traps gain +2% trap chance after a failure.'],
    [ref('Skill','Cooking'),'Journeyman Chef gives +30 Proficiency.'],
    [ref('Skill','Smithing'),'Abyssal Bar and Abyssal Vault Key give less Smithing XP. Sacrificial Anvil excludes quest items.'],
    [ref('Skill','Herblore'),'Fixed catalyst consumption and the unlock for '+ref('Item','SuperRunecraftingPotionP2B')+'.'],
    [ref('Skill','Fishing'),'Bait preservation now applies.'],
    [ref('Skill','Agility'),'Mark Shop gear is organized by skill. The Night Sprints description was corrected.'],
    [ref('Skill','Beastcrafting'),ref('Item','PhantomShield')+' appears under Shields.'],
    ['Combat','Sharp Spin from '+ref('Enemy','BlightedTorfish')+' now buffs the enemy. Stance tooltips display XP splits. Item tooltips and the bank show set bonuses.'],
    ['Bank','The 50-slot purchase unlocked after ten Kraken’s Domain clears is available. Bank tabs can use item icons, and openable items can mark previously found drops.'],
    ['Player Activity','The game refreshes its presence counter every 30 seconds.']
  ];
  main.innerHTML='<h1>Patch Notes</h1><p><strong>Melvor Idle 2 '+escape(payload.gameVersion)+' · Steam build '+escape(payload.build)+'</strong></p>'+
    '<p>The wiki uses this Steam build for items, skills, loot, monsters and training estimates.</p>'+
    '<h2>Gameplay changes</h2>'+table(['Area','Change'],rows)+
    '<p>Interface, accessibility, performance and Steam Deck changes are listed in the <a href="'+notes+'">official patch notes</a>.</p>';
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
