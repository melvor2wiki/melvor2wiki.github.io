const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const port=process.env.PORT||18888,base='http://127.0.0.1:'+port+'/';
const server=spawn('python3',['-m','http.server',port,'--bind','127.0.0.1','--directory','public'],{stdio:'ignore'});
(async()=>{
 let browser;
 try {
  for(let i=0;;i++){if((await fetch(base).catch(()=>null))?.ok)break;if(i===80)throw Error('Local server missing');await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.goto(base+'#/patch');
  await page.waitForFunction(()=>typeof payload!=='undefined'&&typeof combatPlannerBuild==='function');
  const data=await page.evaluate(()=>{
   const item=id=>publicNode('Item',id), d=id=>item(id).data;
   const box=publicNode('ShopPurchase','BankSpaceThieving4');
   const weapon=item('Mithril2HThrowHammer');
   const stance=publicNode('AttackStance',publicNode('WeaponType',weapon.data.Capabilities['MelvorBase:Weapon'].Type).data.Stances[0]);
   const levels=Object.fromEntries(['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer'].map(s=>[s,70]));
   const input={weapon,stance,slots:new Map([['MelvorBase:Weapon',weapon]]),equipment:[weapon],levels};
   const charm=item('MeleeEvasionCharm'), plain=combatPlannerBuild(input), boosted=combatPlannerBuild({...input,utilities:[charm]});
   const enemyStances=['Melee','Magic','Ranged'].map(s=>byType.get('AttackStance').find(x=>x.data.CombatStyle===namespaced(s)).data);
   const ratio=enemyStances.map(s=>[plain.evasion(s),boosted.evasion(s)]);
   const cooking=payload.guides.skills.Cooking.rankings.find(x=>bare(x.id)==='LobsterSandwich');
   const seedOdds=(id,seed)=>{const t=publicNode('Enemy',id).data.Drops.ItemTables[0];return lootWeightedChance(t.Table,t.Table.find(x=>bare(x.Item)===seed),t.Chance);};
   const knife=d('CeedyrKnife').Capabilities['MelvorBase:Toolbelt'].Bonuses.Component;
   const quest=publicNode('Quest','MQ6').data.VisualOnlyRequiredRequirements.Conditions;
   return {build:payload.build,version:payload.gameVersion,sha:payload.registrySHA256,bankPrice:d('BankBox').SellsFor.Quantity,
    lobsterPrice:d('LobsterSandwich').SellsFor.Quantity,lobsterGuide:cooking.expectedOutputSaleGP,
    oak:seedOdds('OakTreant','OakTreeSeed'),willow:seedOdds('WillowTreant','WillowTreeSeed'),
    protection:d('WakingHelmet').Capabilities['MelvorBase:Equipment'].Stats.ProtectionRatings[0].Value,
    focused:d('TreantNecklace').Capabilities['MelvorBase:Equipment'].Stats.Stats.find(s=>bare(s.Stat)==='DefensiveAttackBonus').Value,
    knife:knife.find(m=>m.Stat.Name==='PercentProductQuantity')?.Value,
    butterfly:d('GreenButterflyinaJar').Capabilities['MelvorBase:Toolbelt'].ConsumesOn[0].Data.Chance,
    hunting:quest.find(q=>q.Data.Component.Entity===namespaced('Hunting'))?.Data.Level,
    active:activeShopPurchase(box),boxCost:box.data.Costs.Items,
    slots:box.data.Provides.Bonuses.Component[0].Value,
    mode:combatUtilityMode(charm),ratio,invalid:boosted.invalid,unknownCost:boosted.utilityConsumptionUnknown,
    mini:payload.images['Assets/Pets/Aaron.png'],legacy:payload.priorNames['Item/MelvorBase:RanchersBelt']};
  });
  assert.equal(data.build,'27559172');assert.equal(data.version,'0.11.9-alpha');
  assert.equal(data.sha,'a4bf5dec9432f133c4d3d09251b53ccbb041ab4e1e5be327258befdc85de636a');
  assert.equal(data.bankPrice,127250);assert.equal(data.lobsterPrice,225);assert.equal(data.lobsterGuide,450);
  assert(Math.abs(data.oak-.6*8/604)<1e-12);assert(Math.abs(data.willow-.5*11/1660)<1e-12);
  assert.equal(data.protection,187);assert.equal(data.focused,2);assert.equal(data.knife,.1);assert.equal(data.butterfly,.25);assert.equal(data.hunting,23);
  assert(data.active);assert.deepEqual(data.boxCost,[{Item:'MelvorBase:BankBox',Quantity:1}]);assert.equal(data.slots,50);
  assert.equal(data.mode,'enemy');assert.deepEqual(data.invalid,[]);assert(data.unknownCost);
  assert(data.ratio[0][1]>data.ratio[0][0]);assert.equal(data.ratio[1][1],data.ratio[1][0]);assert.equal(data.ratio[2][1],data.ratio[2][0]);
  assert.match(data.mini,/^assets\/patch-/);assert.equal(data.legacy,'Ranchers Belt');
  assert.equal((await fetch(base+data.mini)).status,200);
  assert.deepEqual(errors,[]);
  console.log('Native registry / economy / Shop / enemy-scoped utility / artwork / legacy SEO: passed',JSON.stringify(data));
 }finally{await browser?.close();server.kill();}
})().catch(err=>{console.error(err);process.exitCode=1;});
