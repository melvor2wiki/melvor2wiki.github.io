const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const port=process.env.PORT||18787;
const base='http://127.0.0.1:'+port+'/';
const server=spawn('python3',['-m','http.server',port,'--bind','127.0.0.1','--directory','public'],{stdio:'ignore'});
(async()=>{
  let browser;
  try {
    for(let i=0;;i++){
      try { if((await fetch(base)).ok)break; } catch {}
      if(i===50)throw Error('Local HTTP server did not start');
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    const preview=process.argv.includes('--preview');
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});

    async function checkEditToolbar(tab){
      const toolbar=tab.locator('.article-tabs');
      assert.deepEqual(await toolbar.locator('a').allTextContents(),['Suggest an edit']);
      assert.equal(await toolbar.locator('.wiki-release').count(),0);
      const release = tab.locator('main > footer.community-footer .wiki-release');
      assert.match(await release.innerText(), /^Wiki v\d+\.\d+ \(Patch notes on Ko-fi\)$/);
      assert.equal(await release.locator('a').getAttribute('href'),'https://ko-fi.com/sectex');
      assert.equal(await release.locator('a').getAttribute('rel'),'noopener noreferrer');
      const visual = await release.evaluate(el=>{
        const note=el.parentElement, a=el.querySelector('a'), prefix=el.previousSibling;
        return {inline:getComputedStyle(el).display==='inline', followsNote:prefix?.textContent.endsWith('respective owners. '),
          inFooter:note.parentElement.matches('footer.community-footer'), colorsDiffer:getComputedStyle(a).color!==getComputedStyle(el).color};
      });
      assert.deepEqual(visual,{inline:true,followsNote:true,inFooter:true,colorsDiffer:true});
      const top=await toolbar.boundingBox(), title=await tab.locator('main h1').boundingBox();
      assert(top&&title&&top.y+top.height<=title.y,'Suggest an edit must be above the page title');
    }
    const raw=await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:844}});
    await raw.goto(base); await raw.getByText('Welcome to the Melvor 2 Wiki!',{exact:true}).waitFor();
    // The pre-rendered home must not flash the fallback navigation before JS.
    for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
      await raw.setViewportSize(viewport);
      await raw.reload();
      assert.equal(await raw.locator('h2:visible').filter({hasText:/^Main Navigation$/}).count(),1,
        'Only one home navigation on refresh without JavaScript');
      assert.equal(await raw.locator('#wiki-number-format:visible,#wiki-number-format-mobile:visible,#wiki-number-format-home:visible').count(),1,
        'Only one visible number-format control on the home');
    }

    const checkQuestCompletionLevels = require('./quest-completion-levels.cjs');
    await checkQuestCompletionLevels(raw,base+'category-quests/');
    const questLegacy = await browser.newPage({viewport:{width:1440,height:900}});
    await checkQuestCompletionLevels(questLegacy,base+'#/categoria?id=quests');
    await questLegacy.close();
    await raw.goto(base);
    await checkEditToolbar(raw);
    const guideLink = await raw.locator('a[href="/money-making-guide/"]:visible').first().getAttribute('href');
    await raw.goto(new URL(guideLink, raw.url()).href);
    assert.match(raw.url(),/money-making-guide\/$/);
    await raw.locator('main h1').filter({hasText:'Money Making Guide'}).waitFor();
    const item=[...(await(await fetch(base+'sitemap.xml')).text()).matchAll(/<loc>[^<]+\/(item-[^<]+\/)<\/loc>/g)][0]?.[1];
    assert(item,'sitemap contains item pages');
    await raw.goto(base+item);
    const title=await raw.locator('main h1').innerText(); assert(title.trim().length>0);
    if(preview) assert.equal(await raw.locator('meta[name=robots]').getAttribute('content'),'noindex, nofollow');
    async function checkGloveSlot(tab, skill) {
      const cell = tab.locator('.entity-infobox dt').filter({hasText:/^Toolbelt Slot$/}).locator('+ dd');
      const links = cell.locator('a');
      assert.deepEqual(await links.allTextContents(), [skill]);
      assert.equal(await links.getAttribute('href'), '/skill-'+skill.toLowerCase()+'/');
      assert.equal(await links.locator('img.icon').count(), 1);
      assert.equal(await cell.evaluate(el=>[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim()), 'Gloves');
    }
    await raw.goto(base+'item-snakeskin-farm-gloves/');
    await checkGloveSlot(raw, 'Farming');
    await raw.goto(base+'item-stonehopper-gloves/');
    await checkGloveSlot(raw, 'Hunting');
    async function checkSkillLevelBaseline(tab, locator) {
      const row = tab.locator(locator).first();
      const bounds = await row.evaluate(el=>{
        const anchor = el.querySelector('a');
        const text = [...anchor.childNodes].find(n=>n.nodeType===3 && n.textContent.trim());
        const r = document.createRange();
        r.selectNode(text);
        const a = r.getBoundingClientRect();
        r.selectNodeContents(el.querySelector('.wiki-level-value'));
        const b = r.getBoundingClientRect();
        return [a.top,b.top,a.height,b.height];
      });
      assert(Math.abs(bounds[0]-bounds[1])<=1 && Math.abs(bounds[2]-bounds[3])<=1,
        'Skill and level must share a text baseline and size: '+bounds);
    }
    await raw.setViewportSize({width:1241,height:900});
    await raw.goto(base+'skill-hunting/');
    await checkSkillLevelBaseline(raw,'.hunting-overview .wiki-level-requirement');
    assert.equal(await raw.locator('.hunting-tool-stack').first().locator('a').count(),2);
    const huntingSpacing=await raw.locator('.hunting-tool-stack').first().evaluate(n=>{
      const [first,second]=n.querySelectorAll('a');
      return {gap:second.getBoundingClientRect().top-first.getBoundingClientRect().bottom,
        inset:parseFloat(getComputedStyle(n.closest('td')).paddingBlockStart)};
    });
    assert(huntingSpacing.gap>=16 && huntingSpacing.inset>=12,JSON.stringify(huntingSpacing));
    await raw.goto(base+'hunting-animal-wild-chicken/');
    await checkSkillLevelBaseline(raw,'.entity-infobox .wiki-level-requirement');
    for (const [slug,icon] of [['bank-chest-key-half-a',true],['ground-dreamleaf',true]]) {
      await raw.goto(base+'item-'+slug+'/');
      const art = raw.locator('.entity-infobox .infobox-art img');
      assert.equal(await art.count(),Number(icon));
      assert((await raw.request.get(new URL(await art.getAttribute('src'),base).href)).ok(),slug);
    }
    await raw.goto(base+'hunting-animal-shadow-fox/');
    assert.equal(await raw.locator('.entity-infobox .infobox-art img').count(),0,'No borrowed art for Shadow Fox');
    // Pet effects must describe the target, not the skill that rolled the pet.
    const expectedPetScopes = {
      Momo:'Agility', Ash:'Firemaking', Fen:'Combat', Bruno:'Combat',
      Aaron:'Combat', Toby:'Combat', Sparrow:'Ranged', Jinx:'Magic',
      Pip:'Prayer', Arya:'Slayer',
    };
    await raw.goto(base+'pets/');
    const petRows = raw.locator('#pet-list tbody tr');
    for (const [pet,scope] of Object.entries(expectedPetScopes)) {
      const row = petRows.filter({has:raw.getByRole('link',{name:pet,exact:true})});
      assert.deepEqual(await row.locator('.bonus-scope').allTextContents(),[scope],pet+' catalog scope');
    }
    const effectRows = await petRows.evaluateAll(rows=>rows.map(row=>{
      const cell=row.cells[2];
      return [row.cells[0].innerText.trim(),cell.innerText.trim(),cell.querySelectorAll('.bonus-scope').length];
    }));
    assert(effectRows.length>=35);
    for(const [pet,effect,count] of effectRows) {
      if(effect==='—')assert.equal(count,0,pet+' has no stated effect');
      else assert(count>0,pet+' effect has a labeled scope');
    }
    const momo=petRows.filter({has:raw.getByRole('link',{name:'Momo',exact:true})});
    assert.match(await momo.locator('td').last().innerText(),/-0[.,]1\s+s action interval in Agility/);
    const ash=petRows.filter({has:raw.getByRole('link',{name:'Ash',exact:true})});
    assert.match(await ash.locator('td').last().innerText(),/ in Firemaking/);
    for(const row of [momo,ash]) {
      const colors=await row.locator('td').last().evaluate(td=>[...td.querySelectorAll('.bonus-line,.bonus-scope')].map(n=>getComputedStyle(n).color));
      assert.equal(colors.length,2);
      assert.equal(colors[0],colors[1],'Skill scope uses exactly the same color as its effect');
      assert.equal(await row.locator('.buff .bonus-scope').count(),1);
    }
    const momoUrl=new URL(await momo.getByRole('link',{name:'Momo',exact:true}).getAttribute('href'),base).href;
    await raw.goto(momoUrl);
    assert.deepEqual(await raw.locator('#pet-effect .bonus-scope').allTextContents(),['Agility']);
    await raw.goto(base+'skill-agility/');
    const momoBoost=raw.locator('tbody tr').filter({has:raw.getByRole('link',{name:'Momo',exact:true})});
    assert(await momoBoost.locator('.bonus-scope').filter({hasText:'Agility'}).count()>0,'Momo Skill Boosts table');
    const momoInfobox=raw.locator('.wiki-infobox dd,.entity-infobox dd').filter({has:raw.getByRole('link',{name:'Momo',exact:true})});
    assert.deepEqual(await momoInfobox.locator('.bonus-scope').allTextContents(),['Agility']);

    await raw.goto(base+'pet-pippa/');
    assert.equal(await raw.locator('.entity-infobox .infobox-art img').count(),1,'Existing pet art is preserved');
    await raw.setViewportSize({width:390,height:844});
    // The setup is usable before hydration, including quest/nonstandard traps.
    await raw.goto(base+'hunting-animal-wild-chicken/');
    const chicken = raw.locator('#hunting-setup');
    for (const label of ['Tracking Stick','Seed Bait','Basic Snare','Reinforced Snare','Fortified Snare','Dragonrune Snare'])
      assert(await chicken.getByRole('link',{name:label,exact:true}).count()>0,label);
    assert.match(await chicken.innerText(),/Crafting\s+Level 3\b/);
    assert.match(await chicken.innerText(),/Hunting\s+Level 40\b/);
    assert.match(await chicken.innerText(),/Strength\s+Level 30\b/);
    assert.match(await chicken.innerText(),/-10% Trapping Interval/);
    await raw.goto(base+'hunting-animal-stonehopper-whelp/');
    assert.deepEqual(await raw.locator('#hunting-setup .hunting-trap-list tbody tr td:first-child a').allTextContents(),['Weighted Rock Net']);
    assert.match(await raw.locator('#hunting-setup').innerText(),/No preferred bait/);
    await raw.goto(base+'hunting-animal-green-butterfly/');
    assert.match(await raw.locator('#hunting-setup').innerText(),/None required/);
    await raw.goto(base+'hunting-animal-species-golden-chicken/');
    assert.equal(await raw.locator('#hunting-targets').getByRole('link',{name:'Wild Chicken',exact:true}).count(),1);
    await raw.goto(base+'hunting-trap-type-snare/');
    assert.equal(await raw.locator('#hunting-traps').getByRole('link',{name:'Dragonrune Snare',exact:true}).first().getAttribute('href'),'/item-dragonrune-snare/');
    for (const width of [1440,1241,1024,390]) {
      await raw.setViewportSize({width,height:900});
      await raw.goto(base+'skill-hunting/');
      const frame=raw.getByRole('region',{name:'Animals and Traps table'});
      const layout=await frame.evaluate(el=>{
        const product=el.querySelector('tbody tr:nth-child(3) td:last-child');
        const longest=product.querySelector('.item-line:last-of-type') || product.lastElementChild;
        return {area:el.clientWidth,table:el.scrollWidth,page:document.documentElement.scrollWidth,
          clipped:!!longest && longest.getBoundingClientRect().right > product.getBoundingClientRect().right+1};
      });
      assert(layout.page<=width && !layout.clipped, JSON.stringify({width,...layout}));
      if (width>=1024) assert(layout.table-layout.area<=1,JSON.stringify({width,...layout}));
      else assert(layout.table>layout.area,'Mobile scroll stays in the table region');
    }
    const page=await (await browser.newContext()).newPage();
    await page.route('**/*',r=>r.request().url().startsWith(base) ? r.continue() : r.abort());
    const errors=[];
    page.on('response',response=>{
      const url=new URL(response.url());
      if(response.status()>=400 && url.origin===new URL(base).origin && /\.(?:js|css)$/.test(url.pathname))
        errors.push('Failed asset '+url.pathname+' '+response.status());
    });
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'item-snakeskin-farm-gloves/');
    await page.waitForFunction(()=>typeof entityV2ToolbeltSlot==='function' && typeof byType !== 'undefined');
    await checkGloveSlot(page, 'Farming');
    const gloveAudit = await page.evaluate(() => (byType.get('ToolbeltSlot')||[])
      .filter(slot=>bare(publicNode('ToolbeltSlotType', slot.data.FitsType)?.data.Category || '')==='Gloves')
      .map(slot=>{
        const skill = slot.name.replace(/ Gloves$/, '');
        const template = document.createElement('template');
        template.innerHTML = entityV2ToolbeltSlot(slot.id);
        const link = template.content.querySelector('a');
        const href = link?.getAttribute('href');
        return {skill, ok:link?.textContent===skill && !!link.querySelector('img.icon') &&
          (wikiRouting.links[href] || href)==='/skill-'+skill.toLowerCase()+'/' &&
          template.content.lastChild?.textContent===' Gloves'};
      }));
    assert(gloveAudit.length>=17 && gloveAudit.every(row=>row.ok),JSON.stringify(gloveAudit));
    const farmingLink = page.locator('.entity-infobox').getByRole('link',{name:'Farming',exact:true});
    await farmingLink.click();
    await page.waitForURL(base+'skill-farming/');
    await page.getByRole('heading',{name:'Farming',exact:true}).first().waitFor();
    // Current Shop config is authoritative, but old detail/save IDs must still resolve.
    await page.goto(base+'completion-guide/');
    const quick=page.locator('#completion-simple'), full=page.locator('#completion-walkthrough');
    assert.equal(await quick.isVisible(),false);
    assert.equal(await full.isVisible(),false);
    assert.equal(await quick.locator('tbody').count(),0);
    await page.getByRole('button',{name:'Quick Walkthrough',exact:true}).click();
    await quick.locator('tbody').waitFor();
    await quick.locator('tbody').evaluate(el=>el.dataset.cacheCheck='quick');
    await page.getByRole('button',{name:'Full Walkthrough',exact:true}).click();
    await full.locator('#completion-route-table tbody').waitFor();
    await full.locator('#completion-route-table tbody').evaluate(el=>el.dataset.cacheCheck='full');
    await page.getByRole('button',{name:'Quick Walkthrough',exact:true}).click();
    assert.equal(await quick.locator('tbody').getAttribute('data-cache-check'),'quick');
    await page.getByRole('button',{name:'Full Walkthrough',exact:true}).click();
    assert.equal(await full.locator('#completion-route-table tbody').getAttribute('data-cache-check'),'full');
    const guildRows=await page.evaluate(async () => {
      const {steps}=await completionPreparedRoute();
      const before=JSON.stringify(steps);
      const visible=completionWalkthroughSteps({steps});
      if(JSON.stringify(steps)!==before)throw Error('Display changed the planner');
      const first=steps.findIndex(step=>step.action==='Verify guild progress'&&step.seconds===0);
      const following=visible[first];
      const type=namespaced('RanchingSameAnimalCount');
      const trigger={Type:type,Data:{Animal:namespaced('Wolf'),MinimumCount:6,SameEnclosure:true}};
      const task={id:namespaced('Fixture'),data:{TriggerGoal:trigger}};
      const other={...task,id:namespaced('Other')};
      const random={...task,id:namespaced('Random'),data:{TriggerGoal:{...trigger,Data:{...trigger.Data,Chance:.5}}}};
      const verify=(guildTask,seconds)=>({number:99,action:'Verify guild task',seconds,guildTask,target:guildTask});
      const condition=(guildTask,d)=>({number:99,action:'Meet requirement',seconds:null,guildTask,extra:{condition:d}});
      const sample=completionWalkthroughSteps({steps:[
        verify(task,1),condition(task,trigger),verify(task,null),verify(other,null),
        verify(random,1),{number:99,action:'Raise animals',seconds:3600}
      ]});
      return {displayCount:visible.length,hiddenCount:steps.length-visible.length,
        measuredChecks:steps.filter(step=>step.action==='Verify guild task'&&step.seconds===1).length,
        missingCount:visible.filter(step=>step.seconds==null).length,
        verifiedCount:visible.filter(step=>step.action.startsWith('Verify guild')).length,
        keptRanching:visible.filter(step=>step.action==='Meet requirement'&&['RanchingTask225','RanchingTask227'].includes(bare(step.guildTask?.id))).length,
        fundedRanching:steps.filter(step=>step.action==='Verify guild task'&&step.seconds===1&&['RanchingTask222','RanchingTask230'].includes(bare(step.guildTask?.id))).length,
        sample:sample.map(row=>[row.number,row.action,row.guildTask?.id??null,row.seconds]),
        following:{number:following?.number,action:following?.action,phase:following?.phase}};
    });
    assert(guildRows.hiddenCount>guildRows.measuredChecks&&guildRows.measuredChecks>0);
    assert.equal(guildRows.verifiedCount,0,'The shipped route has no standalone Guild verification rows');
    assert.equal(guildRows.keptRanching,2,'Unmet Ranching requirements remain actionable');
    assert.equal(guildRows.fundedRanching,2,'Funded Elk and Caribou requirements verify without adding visible check-only rows');
    assert.deepEqual(guildRows.sample,[
      [1,'Meet requirement','MelvorBase:Fixture',null],
      [2,'Verify guild task','MelvorBase:Other',null],
      [3,'Verify guild task','MelvorBase:Random',1],
      [4,'Raise animals',null,3600]
    ]);
    const routeSearch=full.locator('#completion-step-query'), routeRows=full.locator('#completion-route-table tbody tr');
    const routeNumbers=text=>Number(text.replace(/[,\.\s]/g,''));
    const summary=await full.locator('#completion-route-summary p').first().textContent();
    assert.equal(routeNumbers(summary.split(' steps')[0]),guildRows.displayCount);
    assert.equal(routeNumbers(summary.split('·')[1].replace('not yet estimated','')),guildRows.missingCount);
    const missingTotal=await full.locator('#completion-route-summary .completion-timing-totals tbody tr td:last-child').allTextContents();
    assert.equal(missingTotal.reduce((sum,value)=>sum+routeNumbers(value),0),guildRows.missingCount);
    const conditionalWurm=await page.evaluate(async ()=>
      (await completionPreparedRoute()).priority.includes('wurm-shared-loot'));
    if(conditionalWurm){
      const modes=await page.evaluate(async ()=>{
        const full=(await completionPreparedRoute()).priority;
        return {full,fresh:completionGuideRoutePriority(full,false),personal:completionGuideRoutePriority(full,true)};
      });
      assert.equal(modes.full,modes.fresh);
      if(modes.full.includes('griffin-batch-quote')){
        assert(modes.personal.includes('early-gem-heads'));
        assert(!/Beastcrafting:\d+/.test(modes.personal)&&!modes.personal.includes('griffin-batch-quote'));
      }
      await routeSearch.fill('Sandstorm Ring');
      const ring=routeRows.filter({hasText:'Skip if the ring dropped while hunting the Wurm Lure'});
      assert.equal(await ring.count(),1);
      assert.match(await ring.textContent(),/If missing:.*chance of needing this step/);
    }
    await routeSearch.fill('Verify guild');
    assert.equal(await full.locator('#completion-route-range').textContent(),'0 matching steps');
    assert.equal(await routeRows.count(),0);
    await routeSearch.fill(String(guildRows.following.number));
    assert.equal(await routeRows.count(),1);
    assert.equal(routeNumbers(await routeRows.locator('td').first().textContent()),guildRows.following.number);
    assert.equal(await routeRows.locator('td').nth(1).textContent(),guildRows.following.phase);
    assert((await routeRows.locator('td').nth(2).textContent()).startsWith(guildRows.following.action));
    await routeSearch.fill('');
    await full.locator('#completion-route-next').click();
    assert.equal(await routeRows.first().locator('td').first().textContent(),'41');
    await full.locator('#completion-route-prev').click();
    const shopAudit=await page.evaluate(async () => {
      const prepared=await completionPreparedRoute();
      const inactive=['Cowhide','BlackDragonhide','BlueDragonhide','RedDragonhide','GreenDragonhide',
        'GrainStarterPack','CherryTreeSeed'].map(id=>publicNode('ShopPurchase',namespaced(id)));
      const cowhide=publicNode('Item',namespaced('Cowhide'));
      const bowstring=publicNode('Item',namespaced('Bowstring'));
      const supplies=moneySourceModel(99).paths;
      const steps=prepared.steps.filter(row=>row.node?.type==='ShopPurchase');
      return {
        allLegacyIdsResolve:inactive.every(Boolean),
        inactiveFlagged:inactive.every(node=>!activeShopPurchase(node)),
        falseSources:(incoming.get(cowhide.key)||[]).filter(r=>r.role==='source'&&r.from.type==='ShopPurchase').length,
        trueSources:(incoming.get(bowstring.key)||[]).some(r=>r.role==='source'&&activeShopPurchase(r.from)),
        badPlanSource:[...supplies.values()].some(p=>p.node.type==='ShopPurchase'&&!activeShopPurchase(p.node)),
        retiredSteps:steps.filter(row=>!activeShopPurchase(row.node)).length,
        activeSteps:steps.length,
        otherCowhideMethods:prepared.steps.some(row=>row.target?.id===cowhide.id&&row.node?.type!=='ShopPurchase')
      };
    });
    assert(shopAudit.activeSteps>0,'The published guide must still include real purchases');
    delete shopAudit.activeSteps;
    assert.deepEqual(shopAudit,{allLegacyIdsResolve:true,inactiveFlagged:true,falseSources:0,trueSources:true,
      badPlanSource:false,retiredSteps:0,otherCowhideMethods:true});
    const timedGuildAudit=await page.evaluate(async () => {
      if(payload.build!==27079290&&String(payload.build)!=='27079290')return null;
      const {steps}=await completionPreparedRoute();
      const task=(id)=>steps.filter(row=>row.guildTask?.id===namespaced(id));
      const timed=(id,type)=>task(id).find(row=>row.node?.type===type&&row.action==='Complete objective'&&row.seconds>0);
      const thief=timed('ThievingTask14','ThievingRecipe');
      const potion=timed('HerbloreTask76','HerbloreRecipe');
      const prerequisite=task('HerbloreTask76').find(row=>row.node?.id===namespaced('MiningPotionP1A')&&row.amount>=750);
      const artisan=timed('BeastcraftingTask25','ArtisanRecipe');
      const kill=timed('AttackTask9','Enemy');
      const killRecord=kill&&payload.monsters.enemies[bare(kill.node.id)];
      const stance=kill?.extra.combat?.stance;
      return {
        measuredMelee:Boolean(killRecord?.combatLevel>=1&&killRecord.combatLevel<=9&&
          stance?.data.CombatStyle===namespaced('Melee')&&kill.extra.count===100&&kill.extra.combat.weapon&&
          kill.node.data.Stances.every(row=>publicNode('AttackStance',row.Stance)?.data.CombatStyle===namespaced('Ranged'))),
        npcInLowtown:thief?.node.data.RecipeType===namespaced('NPC')&&thief.node.data.Category===namespaced('LowtownDistrict'),
        potionUnlock:Boolean(potion&&prerequisite&&prerequisite.number<potion.number&&potion.node.data.Potency===namespaced('Potency2')),
        artisanSteps:Boolean(artisan&&artisan.node.data.Subcategory===namespaced('BeastcraftingFurCamo')&&
          artisan.amount*artisan.node.data.Steps>=artisan.extra.count),
      };
    });
    if(timedGuildAudit)assert.deepEqual(timedGuildAudit,{measuredMelee:true,npcInLowtown:true,potionUnlock:true,artisanSteps:true});
    await page.goto(base+'#/scheda?id='+encodeURIComponent('ShopPurchase/MelvorBase:Cowhide'));
    await page.getByText('Not listed in the in-game Shop for this build.',{exact:true}).waitFor();
    // A raw artisan roll above 100% is one guaranteed payout, not extra quantity.
    const platebody='MelvorBase:IronsteelPlatebody';
    await page.goto(base+'#/money?id='+encodeURIComponent('ArtisanRecipe/'+platebody)+'&level=78');
    await page.getByRole('heading',{name:'Smithing Ironsteel Platebody',exact:true}).waitFor();
    const ironsteel=await page.evaluate(id=>{
      const entry=moneyRows().find(row=>row.n.key==='ArtisanRecipe/'+id);
      const baseOutput=moneyGatheredOutputs(entry,entry.seconds).get(id);
      const cycle=moneyExplorerCycle(entry,{
        level:78,price:moneyQuote,ingredients:'bank',cost:0
      },null,null);
      const boosted=moneyCombinationCycle(entry,78,[
        {mods:[{Stat:{Name:'DoublingChance'},Value:1}]}
      ],cycle,true,moneyQuote);
      const item=publicNode('Item',id);
      const recipeRef=(incoming.get(item.key)||[]).find(ref=>
        ref.from.key===entry.n.key&&ref.path[0]==='Products');
      return {baseOutput,gross:entry.gross,explorerGross:cycle.gp,
        doubledGross:boosted.gp,sourceChance:lootReference(recipeRef).p};
    },platebody);
    assert.deepEqual(ironsteel,{baseOutput:1,gross:753,explorerGross:753,doubledGross:1506,sourceChance:1});
    await page.goto(base+'money-making-guide/');
    // Direct entry replaces the pre-rendered guide: tables must survive initialization.
    await raw.goto(base+'training-farming/');
    await raw.locator('#farming-training-sources table').waitFor();
    await page.goto(base+'training-farming/');
    assert.deepEqual(errors,[],'Farming must initialize without browser errors on direct entry');
    const farmingTable=page.locator('#farming-training-sources table');
    await farmingTable.waitFor();
    const farmingResult=page.locator('#farming-training-result');
    const initialFarmingResult=await farmingResult.innerText();
    assert.equal(await page.locator('#farming-training [name=to]').isVisible(),false);
    await page.locator('#farming-training [data-training-extra] summary').click();
    await page.locator('#farming-training [name=to]').fill('5');
    await farmingResult.getByText('XP left to level 5').waitFor();
    assert.notEqual(await farmingResult.innerText(),initialFarmingResult);
    await farmingTable.waitFor();
    await page.reload();
    await farmingTable.waitFor();
    assert.deepEqual(errors,[],'Farming must initialize without browser errors on reload');
    await page.goto(base+'training-mining/');
    await page.locator('main h1').filter({hasText:'Mining/Training'}).waitFor();
    assert.deepEqual(errors,[],'Other training guides must initialize without browser errors');
    // Match the visible route to the selected interval, not just the XP total.
    await page.goto(base+'training-ranching/');
    const ranchFrom=page.locator('#training-manual [name=from]');
    const ranchTo=page.locator('#training-manual [name=to]');
    const ranchRows=page.locator('#leveling table tbody tr td:first-child');
    assert.equal(Number(await ranchRows.first().textContent()),1);
    assert.equal(await ranchFrom.isVisible(),false);
    await page.locator('#training-manual [data-training-extra] summary').click();
    await ranchFrom.fill('66');
    await page.getByRole('heading',{name:'Training (66–99)',exact:true}).waitFor();
    assert.ok((await ranchRows.allTextContents()).map(Number).every(level=>level>=66&&level<=99));
    assert.equal(Number(await ranchRows.first().textContent()),70);
    const startingOption=page.locator('#ranching-starting-option');
    await startingOption.getByText('Levels 66–69:',{exact:true}).waitFor();
    assert.match(await startingOption.innerText(),/Raise Elk if you have trapped Tame Elk.*Otherwise, raise Cow/s);
    await ranchFrom.fill('67');
    await startingOption.getByText('Levels 67–69:',{exact:true}).waitFor();
    await ranchFrom.fill('66');
    await ranchTo.fill('80');
    await page.getByRole('heading',{name:'Training (66–80)',exact:true}).waitFor();
    assert.deepEqual((await ranchRows.allTextContents()).map(Number),[70,75,78,80]);
    await ranchTo.fill('68');
    await page.getByText('No new animals unlock in this level range.',{exact:false}).waitFor();
    assert.equal(await ranchRows.count(),0);
    await startingOption.getByText('Levels 66–68:',{exact:true}).waitFor();
    await ranchTo.fill('80');
    await ranchFrom.fill('70');
    await page.getByRole('heading',{name:'Training (70–80)',exact:true}).waitFor();
    await startingOption.waitFor({state:'hidden'});
    assert.equal(await startingOption.count(),0);
    assert.equal(Number(await ranchRows.first().textContent()),70);
    await page.goto(base+'training-hunting/');
    await page.locator('#training-manual [data-training-extra] summary').click();
    await page.locator('#training-manual [name=from]').fill('66');
    await page.locator('#training-manual [name=to]').fill('80');
    await page.getByRole('heading',{name:'Training (66–80)',exact:true}).waitFor();
    await page.getByRole('heading',{name:'Hunting Journal',exact:true}).waitFor();
    await page.getByText('Show Journal level bonuses',{exact:true}).click();
    const journalDetails=page.locator('details').filter({hasText:'Show Journal level bonuses'});
    assert.equal(await journalDetails.locator('tbody tr').count(),24);
    const huntLevels=await page.locator('#leveling table').first().locator('tbody tr td:first-child').allTextContents();
    assert.ok(huntLevels.length&&/^66(?:–|$)/.test(huntLevels[0]));
    assert.ok(huntLevels.flatMap(label=>label.split('–').map(Number)).every(level=>level>=66&&level<=80));
    await raw.goto(base+'hunting-animal-wild-elk/');
    await raw.getByRole('heading',{name:'Rare Species',exact:true}).waitFor();
    assert.equal(await raw.getByRole('row').filter({hasText:/Standard Wild Elk/}).count(),1);
    const tameRow=raw.getByRole('row').filter({hasText:/Tame Elk.*No extra item/});
    assert.match(await tameRow.innerText(),/0[,.]62%/);
    const starRow=raw.getByRole('row').filter({hasText:/Starhorn Elk.*Starhorn Antler/});
    assert.match(await starRow.innerText(),/20[,.]00%/);
    await raw.goto(base+'hunting-animal-species-tame-elk/');
    await raw.getByRole('heading',{name:'About This Variant',exact:true}).waitFor();
    assert.match(await raw.locator('main').innerText(),/not a separate hunt/);
    assert.match(await raw.getByRole('row').filter({hasText:/Wild Elk.*Steppes/}).innerText(),/0[,.]62%/);
    assert.equal(await raw.getByRole('link',{name:'Elk',exact:true}).count(),1);
    // A master page shows the exact static assignment pool even without JavaScript.
    const expectedPools={kuren:10,allevia:5,satsgar:5,fells:10,galan:5,hans:10,feriken:10,telbran:10,mariabelle:5,zaos:10};
    for(const [master,count] of Object.entries(expectedPools)){
      await raw.goto(base+'slayer-master-'+master+'/');
      const pool=raw.locator('#assignment-pool');
      assert.equal(await pool.locator('tbody tr').count(),count,master+' assignment count');
      assert.equal(await pool.locator('tbody tr td:first-child a').count(),count,master+' linked enemies');
      assert.equal(await raw.locator('#slayer-block-slots tbody tr').count(),3,master+' block slots');
    }
    await raw.goto(base+'slayer-master-galan/');
    const galanPool=raw.locator('#assignment-pool');
    assert.deepEqual((await galanPool.locator('tbody tr td:first-child a').allTextContents()).map(s=>s.trim()),
      ['Wolf','Harpy','Dire Wolf','Stone Elemental','Savage Dire Wolf']);
    assert.equal(await galanPool.locator('.table-shared a').filter({hasText:'Towering Divide'}).count(),1);
    assert.equal(await raw.locator('#slayer-area-unlocks').count(),0);
    assert.match(await galanPool.locator('.table-shared').filter({hasText:'Base roll chance'}).innerText(),/20[,.]00%/);
    await page.goto(base+'slayer-master-hans/');
    await page.getByRole('heading',{name:'Assignment Pool',exact:true}).waitFor();
    assert.equal(await page.locator('#slayer-area-unlocks tbody tr').count(),2);
    // Show one tool/rate per chest and keep optional location controls collapsed.
    await raw.goto(base+'training-thieving/');
    const rawChests=raw.locator('#training-chest-comparison tbody tr');
    assert.equal(await rawChests.count(),4);
    assert.deepEqual((await rawChests.locator('td:first-child').allTextContents()).map(text=>text.trim()).sort(),
      ['Locked Bank Chest','Locked Beast Chest','Locked Ranchers Chest','Locked Thug Chest']);
    assert.equal(await rawChests.getByText('Key halves',{exact:true}).count(),4);
    assert.equal(await raw.getByText('Compare training routes',{exact:true}).count(),0);
    assert.equal(await raw.getByText('Chest keys available',{exact:true}).count(),0);
    await page.goto(base+'training-thieving/');
    const thieving=page.locator('#training-plan');
    const chestRoute=page.locator('#training-plan-result');
    const chestFrom=thieving.locator('[name=from]');
    await thieving.locator('[data-training-extra] summary').click();
    await chestFrom.fill('64');
    await page.getByRole('heading',{name:'Training (64–99)',exact:true}).waitFor();
    assert.equal(await thieving.getByRole('radio').count(),0);
    const chestComparison=page.locator('#training-chest-comparison tbody');
    const bank=chestComparison.getByRole('row').filter({hasText:'Locked Bank Chest'});
    const thug=chestComparison.getByRole('row').filter({hasText:'Locked Thug Chest'});
    assert.match(await bank.locator('td').nth(3).textContent(),/12[.,]18% success/);
    assert.match(await bank.locator('td').nth(3).textContent(),/picks\/h/);
    const beforeThug=await thug.locator('td').nth(3).textContent();
    const beforeBank=await bank.locator('td').nth(3).textContent();
    await thieving.locator('.training-distractions summary').click();
    await thieving.getByRole('checkbox',{name:/Gold Rings on a String/}).check();
    await page.waitForFunction(old=>[...document.querySelectorAll('#training-chest-comparison tbody tr')]
      .find(row=>row.cells[0].textContent.includes('Locked Thug Chest')).cells[3].textContent!==old,beforeThug);
    assert.equal(await bank.locator('td').nth(3).textContent(),beforeBank,'A Lowtown bonus must not change the Bank Chest');
    const picks=thieving.getByRole('checkbox',{name:/Allow Lockpicks/});
    await picks.uncheck();
    await chestRoute.getByRole('link',{name:'Stone Mason'}).waitFor();
    assert.equal(await chestRoute.getByRole('link',{name:/Chest Key|Lockpick/}).count(),0);
    assert.equal(await chestRoute.getByRole('link',{name:/Shark/}).count(),0,'Unlimited food adds no gathering steps');
    await page.waitForFunction(()=>[...document.querySelectorAll('#training-chest-comparison tbody tr')]
      .find(row=>row.cells[0].textContent.includes('Locked Bank Chest'))?.cells[3]?.textContent==null || document.querySelectorAll('#training-chest-comparison tbody tr')[0]?.cells[3]?.textContent==='—');
    await picks.check();
    const beast=chestComparison.getByRole('row').filter({hasText:'Locked Beast Chest'});
    await beast.getByText('Locked',{exact:true}).waitFor();
    await thieving.locator('[name=hunting]').fill('80');
    await beast.getByText(/success/).first().waitFor();
    assert.match(await beast.locator('td').nth(1).textContent(),/Hunting 80/);
    assert.ok((await chestRoute.locator('tbody td:first-child').allTextContents()).every(text=>Number(text.split(' → ')[0])>=64));
    // Lockpicks are counted per attempt, and their source time is part of the optimizer.
    const modeled=await page.evaluate(()=>{
      const chest=trainingChestRows().find(x=>x.key.id==='MelvorBase:BankChestKey');
      const action=readerCandidates('Thieving').find(x=>x.id===chest.node.id);
      const profile={mode:'supply',support:99,hunting:80,lockpickSupply:()=>({
        node:publicNode('ThievingRecipe','Thug'),seconds:100,xp:4
      })};
      const model=()=>moneySourceModel(99,'Thieving',64,false);
      const noFood=trainingChoice(action,'Thieving',64,profile,()=>{throw Error('Food must not trigger supply modeling');},{tool:chest.key,mods:chest.mods});
      const exact=trainingChoice(action,'Thieving',64,profile,model,{tool:chest.lockpick,lockpick:true});
      const reusable=trainingChoice(action,'Thieving',64,profile,model,{tool:chest.key,mods:chest.mods});
      return {chargedExtra:exact.prep>=thievingTiming(chest.node,64).attempts*100-1e-8,
        source:exact.lockpickSource.name, faster:reusable.rate>exact.rate, foodPrep:noFood.prep};
    });
    assert.deepEqual(modeled,{chargedExtra:true,source:'Thug',faster:true,foodPrep:0});
    assert.deepEqual(errors,[],'Thieving must render and recalculate without browser errors');
    await page.goto(base+'#/money');
    await page.waitForURL(/money-making-guide\/$/);
    await page.locator('main h1').filter({hasText:'Money Making Guide'}).waitFor();
    await checkEditToolbar(page);
    await page.locator('.article-tabs').getByRole('link',{name:'Suggest an edit',exact:true}).click();
    await page.locator('#suggest-form').waitFor();
    assert.equal(await page.locator('#suggest-form input[name=page]').inputValue(),'Money Making Guide');
    await page.goBack();
    await page.waitForURL(/money-making-guide\/$/);
    await checkEditToolbar(page);
    const selector='#wiki-number-format';
    await page.locator(selector).selectOption('en-US');
    await page.waitForLoadState();
    await page.goto(base+'#/combat-planner');
    await page.waitForURL(/combat-simulator\/$/);
    await page.locator('main h1').filter({hasText:'Combat Simulator'}).waitFor();
    assert.equal(await page.locator(selector).inputValue(),'en-US','locale persists across clean pages');
    await page.goto(base+item);
    assert.equal((await page.locator('main h1').innerText()).trim(),title.trim());

    // Parameterized views must preserve UI state and keep fragments off the server.
    await page.goto(base+'#/cerca?q=bronze');
    await page.waitForURL(/view\/\?page=cerca$/,{timeout:6000});
    await page.locator('main h1').filter({hasText:'Results for'}).waitFor();
    assert.equal(await page.locator('#query').inputValue(),'bronze');
    assert.equal(await page.locator('meta[name=robots]').count(),1);
    await page.goto(base+'#/categoria?id=items&pagina=2');
    await page.waitForURL(/view\/\?page=categoria&id=items&pagina=2$/);
    await page.locator('main h1').filter({hasText:'Items'}).waitFor();
    await page.goto(base+'#/famiglia?id=ArtisanRecipe');
    await page.waitForURL(/view\/\?page=famiglia&id=ArtisanRecipe$/);
    await page.locator('main h1').filter({hasText:'Artisan Recipe'}).waitFor();
    await page.goto(base+'#/scheda?id=Skill%2FMelvorBase%3AThieving');
    await page.waitForURL(/skill-thieving\/$/);
    await page.locator('main h1').filter({hasText:'Thieving'}).waitFor();

    // Last release's .html bookmarks must also migrate without losing URL state.
    await page.goto(base+'combat-simulator.html?source=bookmark');
    await page.waitForURL(/combat-simulator\/\?source=bookmark$/);
    await page.locator('#combat-planner').waitFor();
    await page.goto(base+'app.html#/cerca?q=bronze');
    await page.waitForURL(/view\/\?page=cerca$/);
    assert.equal(await page.locator('#query').inputValue(),'bronze');
    await page.goto(base+'skill-thieving.html#skill-reference');
    await page.waitForURL(/skill-thieving\/$/);
    assert.equal(await page.evaluate(()=>document.baseURI),base);
    const bad=await page.locator('a[href^="/"][href$=".html"]').count();
    assert.equal(bad,0,'No flat .html URLs in navigation');

    await page.goto(base+'money-making-guide/');
    const personal = page.getByRole('link',{name:'Best for My Save',exact:true});
    await personal.waitFor();
    assert.equal(await personal.getAttribute('href'),'/money-making-guide/personal/');
    await page.evaluate(()=>wikiSaveCache('write','safe-test-value','seo-route-test'));
    await page.goto(base+'app/#/money?view=personal');
    await page.waitForURL(/money-making-guide\/personal\/$/,{timeout:6000});
    await page.locator('[data-personal-money]').waitFor({state:'attached'});
    assert.equal(await personal.getAttribute('aria-current'),'page');
    assert.equal(await page.evaluate(()=>wikiSaveCache('read',null,'seo-route-test')),'safe-test-value');
    await page.evaluate(()=>wikiSaveCache('remove',null,'seo-route-test'));
    assert.equal(await page.locator('meta[name=robots]').count(),1);
    assert(!(await(await fetch(base+'sitemap.xml')).text()).includes('/money-making-guide/personal/'));
    await page.goto(base+'money-making-guide/');
    await page.evaluate(()=>window.__sameWikiDocument = 71);
    await page.locator('a[href="/money-making-guide/personal/"]').first().evaluate(a=>a.click());
    await page.waitForURL(/money-making-guide\/personal\/$/);
    await page.locator('[data-personal-money]').waitFor({state:'attached'});
    assert.equal(await page.evaluate(()=>window.__sameWikiDocument),71,'Money tabs must not reload the document');
    await page.goBack();
    await page.waitForURL(/money-making-guide\/$/);
    assert.equal(await page.evaluate(()=>window.__sameWikiDocument),71,'Back must stay in the same document');
    await page.locator('#money-explorer').waitFor({state:'attached'});

    await page.locator('a[href="/combat-simulator/"]').first().evaluate(a=>a.click());
    await page.waitForURL(/combat-simulator\/$/);
    await page.locator('#combat-planner').waitFor();
    assert.equal(await page.evaluate(()=>window.__sameWikiDocument),71,'The simulator must reuse the warm document');
    assert(await page.evaluate(()=>wikiLocalSaveState().restored),'Local save state stays initialized');
    await page.goBack();
    await page.waitForURL(/money-making-guide\/$/);
    await page.locator('#money-explorer').waitFor({state:'attached'});

    await page.goto(base);
    await page.evaluate(()=>window.__sameWikiDocument=72);
    await page.locator('a[href="/combat-simulator/"]').first().evaluate(a=>a.click());
    await page.waitForURL(/combat-simulator\/$/);
    await page.locator('#combat-planner').waitFor();
    assert.equal(await page.evaluate(()=>window.__sameWikiDocument),72,'Home-to-simulator must keep the document');
    assert.equal(await page.evaluate(()=>document.baseURI),base,'Assets stay rooted after tab navigation');
    await page.goBack();
    await page.waitForURL(base);
    await page.getByText('Welcome to the Melvor 2 Wiki!',{exact:true}).waitFor();

    // Exercise a real compressed synthetic save through the normal IndexedDB restore.
    const saveI32=value=>{const b=Buffer.alloc(4);b.writeInt32LE(value);return b;};
    const saveName=value=>Buffer.concat([Buffer.from([Buffer.byteLength(value)]),Buffer.from(value)]);
    const saveRegion=value=>Buffer.concat([saveI32(value.length),value]);
    const saveComponent=Buffer.concat([saveI32(1),saveName('Experience'),saveRegion(Buffer.alloc(8))]);
    const ranchXP=Buffer.alloc(8); ranchXP.writeDoubleLE(536716);
    const ranchComponent=Buffer.concat([saveI32(1),saveName('Experience'),saveRegion(ranchXP)]);
    const compressed=require('node:zlib').brotliCompressSync(Buffer.concat([
      saveI32(33),Buffer.alloc(16),saveName('Reload Test'),saveName('MelvorBase:Standard'),Buffer.alloc(8),
      Buffer.alloc(4),saveI32(1),Buffer.alloc(17),saveI32(2),saveName('MelvorBase:Woodcutting'),saveRegion(saveComponent),saveName('MelvorBase:Ranching'),saveRegion(ranchComponent),
    ]));
    await page.evaluate(bytes=>wikiSaveCache('write',new File([new Uint8Array(bytes)],'test.sav')),Array.from(compressed));
    const cold=await page.context().newPage();
    let releaseWelcomeData;
    const welcomeDataHold=new Promise(resolve=>{releaseWelcomeData=resolve;});
    await cold.route('**/data.js?*',async request=>{await welcomeDataHold;await request.continue();});
    try {
      await cold.goto(base,{waitUntil:'commit'});
      await cold.locator('#navigation-home h2').waitFor();
      await cold.waitForFunction(()=>[...document.styleSheets].some(sheet=>sheet.href?.includes('style.css')));
      assert.equal(await cold.getByRole('heading',{name:'Main Navigation',exact:true}).count(),1,
        'Only the static home navigation should be visible while game data loads');
      assert.equal(await cold.locator('#wiki-welcome-player').isVisible(),false,
        'A saved player must not see the generic welcome while the game data loads');
    } finally {releaseWelcomeData();}
    await cold.getByRole('heading',{name:'Welcome, Reload Test!',exact:true}).waitFor();
    await cold.evaluate(()=>window.__sameWelcomeDocument=1);
    await cold.locator('a[href="/combat-simulator/"]').first().evaluate(anchor=>anchor.click());
    await cold.waitForURL(base+'combat-simulator/');
    await cold.goBack();
    await cold.waitForURL(base);
    assert.equal(await cold.evaluate(()=>window.__sameWelcomeDocument),1);
    await cold.getByRole('heading',{name:'Welcome, Reload Test!',exact:true}).waitFor();
    await cold.goto(base+'training-ranching/');
    await cold.getByRole('heading',{name:'Training (66–99)',exact:true}).waitFor();
    assert.equal(await cold.locator('#training-manual [name=from]').inputValue(),'66');
    assert.equal(await cold.locator('#training-manual [name=from]').isVisible(),false);
    assert.equal(await cold.locator('#training-manual [name=currentXP]').isVisible(),false);
    assert.equal(Number(await cold.locator('#leveling table tbody tr td:first-child').first().textContent()),70);
    const thievingXP=Buffer.alloc(8); thievingXP.writeDoubleLE(433545);
    const huntingXP=Buffer.alloc(8); huntingXP.writeDoubleLE(1986068);
    const slot=Buffer.concat([saveI32(1),saveName('MelvorBase:ThievingTool'),
      saveRegion(Buffer.concat([saveI32(1),Buffer.from([1]),saveName('MelvorBase:BankChestKey')]))]);
    const bankItems=Buffer.concat([saveI32(0),saveI32(1),Buffer.alloc(14),saveI32(3),
      saveI32(1),Buffer.alloc(2),saveName('MelvorBase:RanchersChestKey'),
      saveI32(1),Buffer.from([1,0]),saveName('MelvorBase:ThugChestKey'),
      saveI32(1),Buffer.alloc(2),saveName('MelvorBase:ThugChestKeyHalfA'),
      saveName('Bank'),saveI32(0),Buffer.alloc(1)]);
    const thievingSave=require('node:zlib').brotliCompressSync(Buffer.concat([
      saveI32(33),Buffer.alloc(16),saveName('Thieving Test'),saveName('MelvorBase:Standard'),Buffer.alloc(8),
      Buffer.alloc(4),saveI32(1),Buffer.alloc(17),saveI32(4),
      saveName('MelvorBase:Thieving'),saveRegion(Buffer.concat([saveI32(2),saveName('Experience'),saveRegion(thievingXP),
        saveName('Toolbelt'),saveRegion(slot)])),
      saveName('MelvorBase:Hunting'),saveRegion(Buffer.concat([saveI32(1),saveName('Experience'),saveRegion(huntingXP)])),
      saveName('MelvorBase:Bank'),saveRegion(Buffer.concat([saveI32(1),saveName('Inventory'),saveRegion(bankItems)])),
      saveName('MelvorBase:Shop'),saveRegion(Buffer.concat([saveI32(1),saveName('Shop'),
        saveRegion(Buffer.concat([Buffer.alloc(11),saveI32(1),saveI32(1),saveName('MelvorBase:GoldRingsonStrings')]))])),
    ]));
    await cold.evaluate(bytes=>wikiSaveCache('write',new File([new Uint8Array(bytes)],'thieving.sav')),Array.from(thievingSave));
    await cold.goto(base+'training-thieving/');
    await cold.getByRole('heading',{name:'Training (64–99)',exact:true}).waitFor();
    const importedChests=cold.locator('#training-chest-comparison tbody');
    const importedBank=importedChests.getByRole('row').filter({hasText:'Locked Bank Chest'});
    const importedRanchers=importedChests.getByRole('row').filter({hasText:'Locked Ranchers Chest'});
    const importedThug=importedChests.getByRole('row').filter({hasText:'Locked Thug Chest'});
    await importedBank.getByText('Keep', {exact:false}).first().waitFor();
    assert.match(await importedBank.locator('td').nth(2).textContent(),/Keep Bank Chest Key equipped|Keep Bank Chest Key/);
    assert.match(await importedRanchers.locator('td').nth(2).textContent(),/Equip Ranchers Chest Key/);
    assert.match(await importedBank.locator('td').nth(3).textContent(),/49[.,]29% success/);
    assert.doesNotMatch(await importedBank.locator('td').nth(3).textContent(),/picks\/h|12[.,]18%/);
    assert.match(await importedThug.locator('td').nth(2).textContent(),/One half owned:.*Half/);
    assert.equal(await cold.locator('#training-plan [name=hunting]').inputValue(),'80');
    assert.equal(await cold.locator('[name=locationBonus][value$=":GoldRingsonaString"]').isChecked(),true);
    assert.equal(await cold.locator('[name=locationBonus][value$=":RareFind"]').isChecked(),false);
    await cold.locator('#training-plan-result').getByRole('link',{name:'Bank Chest Key'}).waitFor();
    // Exercise every skill icon shown in the personalized next-level table.
    const iconSkills=['Fletching','Crafting','Cooking','Runecrafting','Smithing','Woodcutting','Mining','Astrology','Fishing','Firemaking'];
    const iconXP=Buffer.alloc(8); iconXP.writeDoubleLE(273742);
    const iconExperience=saveRegion(Buffer.concat([saveI32(1),saveName('Experience'),saveRegion(iconXP)]));
    const completionSave=require('node:zlib').brotliCompressSync(Buffer.concat([
      saveI32(33),Buffer.alloc(16),saveName('Completion Test'),saveName('MelvorBase:Standard'),Buffer.alloc(8),
      Buffer.alloc(4),saveI32(1),Buffer.alloc(17),saveI32(2+iconSkills.length),
      saveName('MelvorBase:Thieving'),saveRegion(Buffer.concat([saveI32(1),saveName('Experience'),saveRegion(thievingXP)])),
      ...iconSkills.flatMap(skill=>[saveName('MelvorBase:'+skill),iconExperience]),
      saveName('MelvorBase:Quests'),saveRegion(Buffer.concat([saveI32(1),saveName('Quests'),
        saveRegion(Buffer.concat([saveI32(1),saveName('MelvorBase:MQ9'),
          saveRegion(Buffer.concat([saveI32(1),saveI32(0)]))]))])),
    ]));
    // Farming state tags are int32: 0 locked, 1–4 already purchased.
    const farmRow=(id,state)=>Buffer.concat([saveName('MelvorBase:'+id),
      saveRegion(Buffer.concat([Buffer.alloc(8),saveI32(state)]))]);
    const farmingBytes=Buffer.concat([Buffer.alloc(9),saveI32(3),
      farmRow('Allotment1',1),farmRow('Allotment2',2),farmRow('Allotment3',0)]);
    const farmSave=Buffer.concat([saveI32(33),Buffer.alloc(16),saveName('Farm Test'),
      saveName('MelvorBase:Standard'),Buffer.alloc(8),Buffer.alloc(4),saveI32(1),Buffer.alloc(17),saveI32(1),
      saveName('MelvorBase:Farming'),saveRegion(Buffer.concat([saveI32(2),saveName('Experience'),
        saveRegion(thievingXP),saveName('Passive'),saveRegion(farmingBytes)]))]);
    const completionTab=await browser.newPage();
    await completionTab.goto(base);
    await completionTab.evaluate(()=>wikiLocalSaveState().ready);
    const owned=await completionTab.evaluate(bytes=>Array.from(wikiSaveParse(new Uint8Array(bytes)).farmingPlots),Array.from(farmSave));
    assert.deepEqual(owned,['MelvorBase:Allotment1','MelvorBase:Allotment2']);

    await completionTab.evaluate(bytes=>wikiSaveCache('write',new File([new Uint8Array(bytes)],'completion.sav')),Array.from(completionSave));
    await completionTab.goto(base+'completion-guide/');
    await completionTab.locator('.completion-active-quests').getByRole('link',{name:'Sand in the Wind'}).waitFor();
    const completionSkills=await completionTab.locator('#completion-next tbody tr td:first-child').evaluateAll(async cells=>{
      const bundles=await Promise.all(performance.getEntriesByType('resource').map(e=>e.name)
        .filter(url=>/\/(?:combat|guide)-icons\.js(?:\?|$)/.test(url)).map(url=>import(url)));
      const arts=Object.assign({},...bundles.map(module=>module.default));
      return Promise.all(cells.map(async cell=>{
        const image=cell.querySelector('img.icon'), label=cell.textContent.trim();
        const skill=(byType.get('Skill')||[]).find(node=>node.name===label);
        if (image) await image.decode();
        const official=skill&&privateWikiIcon(skill,arts), src=image?.getAttribute('src');
        return [label,Boolean(official&&official===src&&src.startsWith('data:image/webp;base64,')&&image.naturalWidth)];
      }));
    });
    const allCompletionSkills=['Agility','Astrology','Attack','Beastcrafting','Cooking','Crafting','Defence',
      'Farming','Firemaking','Fishing','Fletching','Herblore','Hitpoints','Hunting','Magic','Mining','Prayer',
      'Ranching','Ranged','Runecrafting','Slayer','Smithing','Strength','Thieving','Woodcutting'];
    assert.equal(completionSkills.length,25);
    assert.deepEqual(completionSkills.map(([label])=>label).sort(),allCompletionSkills.sort());
    assert.deepEqual(completionSkills.filter(([,ok])=>!ok),[],'Every skill renders its bundled official game icon without a per-skill image request');
    const nextLevelOrder=await completionTab.locator('#completion-next tbody tr td:last-child').evaluateAll(cells=>
      cells.map(td=>td.hasAttribute('data-sort')?Number(td.getAttribute('data-sort')):null));
    const timedNextLevels=nextLevelOrder.filter(seconds=>Number.isFinite(seconds));
    assert(timedNextLevels.length>=11,'Keep previously modeled next levels');
    assert(timedNextLevels.every((seconds,i)=>i===0||seconds>=timedNextLevels[i-1]),'Known times start in ascending order');
    assert.deepEqual(nextLevelOrder.slice(0,timedNextLevels.length),timedNextLevels,'Unknown entries are not ranked ahead of modeled times');
    assert.equal(await completionTab.locator('#completion-simple').isVisible(),false);
    assert.equal(await completionTab.locator('#completion-walkthrough').isVisible(),false);
    for(const width of [1241,390]){
      await completionTab.setViewportSize({width,height:900});
      const baseline=await completionTab.locator('.completion-active-quests').evaluate(p=>{
        const r=document.createRange(), label=p.firstChild;
        r.setStart(label,0);r.setEnd(label,label.textContent.trimEnd().length);
        const a=r.getBoundingClientRect();
        r.selectNodeContents(p.querySelector('a')); const b=r.getBoundingClientRect();
        return [a.top,b.top,a.height,b.height];
      });
      assert(Math.abs(baseline[0]-baseline[1])<=1 && Math.abs(baseline[2]-baseline[3])<=1,
        'Active quest label and name must share a baseline: '+baseline);
    }
    await completionTab.close();
    await raw.goto(base+'item-rusty-ancient-dagger/');
    const rareCatch=raw.locator('#location-distractions');
    await rareCatch.getByRole('link',{name:'Rare Catch',exact:true}).waitFor();
    assert.match(await rareCatch.textContent(),/Seashade Port/);
    assert.match(await rareCatch.textContent(),/5%/);
    assert.doesNotMatch(await rareCatch.textContent(),/Capital Marketplace|<span|Placeholder/);
    const fishingSlots=['FishingHelmet','FishingTorso','FishingLegs'];
    const fishingPieces=['IntermediateFishingHat','IntermediateFishingBody','IntermediateFishingPants'];
    const lines=['BasicFishingLine','WrappedFishingLine','LoopedFishingLine','ReinforcedFishingLine','BolsteredFishingLine','FortifiedFishingLine'];
    const fishingXP=Buffer.alloc(8); fishingXP.writeDoubleLE(3000000);
    const bytes=({length})=>require('node:zlib').brotliCompressSync(Buffer.concat([
      saveI32(33),Buffer.alloc(16),saveName('Fishing Test'),saveName('MelvorBase:Standard'),Buffer.alloc(8),
      Buffer.alloc(4),saveI32(1),Buffer.alloc(17),saveI32(2),
      saveName('MelvorBase:Fishing'),saveRegion(Buffer.concat([saveI32(2),
        saveName('Experience'),saveRegion(fishingXP),saveName('Toolbelt'),
        saveRegion(Buffer.concat([saveI32(length),...fishingSlots.slice(0,length).flatMap((slot,i)=>[
          saveName('MelvorBase:'+slot),saveRegion(Buffer.concat([saveI32(1),Buffer.from([1]),saveName('MelvorBase:'+fishingPieces[i])]))])]))])),
      saveName('MelvorBase:Shop'),saveRegion(Buffer.concat([saveI32(1),saveName('Shop'),
        saveRegion(Buffer.concat([Buffer.alloc(11),saveI32(lines.length),...lines.flatMap(id=>[saveI32(1),saveName('MelvorBase:'+id)])]))])),
    ]));
    // Manual overrides are opt-in, including on a fresh character and custom odds.
    const freshRates=await browser.newPage({viewport:{width:390,height:844}});
    try {
      for(const route of ['pet-caramel/','pets/','item-seaweed-clump/']){
        await freshRates.goto(base+route);
        const manual=freshRates.locator('#drop-calculator details[data-drop-manual]');
        if(route.startsWith('item-')) {
          await freshRates.waitForFunction(()=>typeof dropEstimateBind==='function');
          await freshRates.locator('#drop-calculator select[name=source]').selectOption('custom');
        }
        await manual.locator('summary').waitFor();
        await freshRates.waitForFunction(()=>typeof dropEstimateBind==='function'&&
          document.querySelector('#drop-calculator .drop-estimate-basis')?.textContent.length>0);
        assert.equal(await manual.getAttribute('open'),null,route+' must start folded');
        const field=manual.locator(route.startsWith('item-')?'[name=chance]':'[name=xp]');
        assert.equal(await field.isVisible(),false);
        await manual.locator('summary').click();
        assert.equal(await field.isVisible(),true);
        await field.fill('5');
        await manual.locator('summary').click();
        assert.equal(await manual.getAttribute('open'),null);
      }
    } finally { await freshRates.close(); }
    await cold.goto(base+'item-seaweed-clump/');
    await cold.evaluate(()=>wikiLocalSaveState().ready);
    const calculator=cold.locator('#drop-calculator');
    const importFishing=async length=>{
      await calculator.locator('#wiki-save-file').setInputFiles({name:'fishing.sav',mimeType:'application/octet-stream',buffer:bytes({length})});
      await calculator.locator('select[name=source]').selectOption({label:'Sea Edge · per cast'});
    };
    await importFishing(2);
    await calculator.getByText('40%',{exact:true}).waitFor();
    assert.equal(await calculator.locator('[name=specialRelative]').isVisible(),false);
    await calculator.getByText('Manual overrides (optional)',{exact:true}).click();
    assert.equal(await calculator.getByLabel('Increased Special Item Chance (%)',{exact:true}).inputValue(),'40');
    await calculator.getByLabel('Increased Special Item Chance (%)',{exact:true}).fill('30');
    await importFishing(3);
    await cold.waitForFunction(()=>document.querySelector('.drop-fishing-rates strong')?.textContent==='50%');
    assert.equal(await calculator.locator('[name=specialRelative]').inputValue(),'50');
    assert.equal(await calculator.locator('[name=specialRelative]').isVisible(),false);
    const sharedSets=await cold.evaluate(()=>{
      const save=wikiLocalSaveState().record.save, profile=wikiSaveProfile(save);
      const n=publicNode('FishingRecipe','SeaEdge');
      const money=wikiSaveMoneyBoosters(save,profile)({skill:'Fishing',n}).flatMap(x=>x.mods);
      const mining=publicNode('MiningRecipe','CopperRocks')||(byType.get('MiningRecipe')||[])[0];
      const pieces=['Hat','Body','Pants'].map(part=>'MelvorBase:IntermediateMining'+part);
      const slots=new Map(pieces.map((id,i)=>['slot'+i,{id,quantity:1}]));
      const miningSet=wikiSaveSkillValues(save,profile,'Mining',mining,slots)('PercentOnHitItemChance');
      return {special:money.filter(m=>m.Stat.Name==='IncreasedSpecialProductChance').reduce((s,m)=>s+m.Value,0),miningSet};
    });
    assert(Math.abs(sharedSets.special-.5)<1e-12 && sharedSets.miningSet===.2,JSON.stringify(sharedSets));
    await cold.goto(base+'training-fishing/');
    await cold.getByText(/Using permanent bonuses from your save where modeled/).waitFor();
    assert.equal(await cold.locator('#training-plan [name=xpBonus]').isVisible(),false);
    assert.equal(await cold.locator('#training-plan [name=to]').isVisible(),false);

    await cold.goto(base);
    await cold.evaluate(()=>wikiSaveCache('remove'));
    await cold.reload();
    await cold.getByRole('heading',{name:'Welcome to the Melvor 2 Wiki!',exact:true}).waitFor();
    await cold.goto(base+'training-ranching/');
    await cold.getByRole('heading',{name:'Training (1–99)',exact:true}).waitFor();
    assert.equal(await cold.locator('#training-manual [name=from]').inputValue(),'1');
    assert.equal(await cold.locator('#training-manual [name=from]').isVisible(),false);
    await cold.close();

    const slow = await browser.newPage();
    await slow.route('**/app.js?*',async request=>{
      const response=await request.fetch(), body=await response.text();
      const marker="    const file=await wikiSaveCache('read').catch(()=>null);";
      assert(body.includes(marker),'Expected saved-game restoration entry point');
      await request.fulfill({response,body:body.replace(marker,'    await new Promise(resolve=>setTimeout(resolve,1500));\n'+marker)});
    });
    await slow.goto(base+'money-making-guide/personal/',{waitUntil:'domcontentloaded'});
    await slow.locator('[data-save-restoring]').waitFor({state:'attached'});
    assert.equal(await slow.getByText('Load a save to see methods available to your character.',{exact:true}).count(),0);
    await slow.locator('[data-save-restoring]').waitFor({state:'detached'});
    await slow.getByText('Load a save to see methods available to your character.',{exact:true}).waitFor();
    await slow.close();

    for (const route of ['can-i-idle/','money-making-guide/personal/','completion-guide/','how-lucky-are-you/','combat-simulator/','save-analyzer/']) {
      const response=await fetch(base+route), html=await response.text();
      assert.equal(response.status,200,route);
      const file=html.indexOf('id="wiki-save-file"'), string=html.indexOf('id="wiki-save-string"');
      assert(file>=0 && string>file,route+' should offer the file picker before the save string');
    }
    await page.goto(base+'can-i-idle/');
    await page.locator('#wiki-save-file').setInputFiles({name:'invalid.sav',mimeType:'application/octet-stream',buffer:Buffer.from('bad')});
    await page.waitForFunction(()=>document.querySelector('#wiki-save-status')?.textContent.includes('Could not read the save'));
    await page.locator('#wiki-save-string').fill('bad!');
    await page.locator('[data-import-save-string]').evaluate(el=>el.click());
    await page.waitForFunction(()=>document.querySelector('.save-paste-status')?.textContent.includes('Could not read the save string'));

    for (const route of ['combat-simulator/','save-analyzer/']) {
      const expected=(route==='combat-simulator/');
      const html=await(await fetch(base+route)).text();
      assert.equal((html.match(/id="wiki-save-date"/g)||[]).length,1,route+' should have one save date');
      assert.equal(html.includes('class="save-overview-status"'),expected,route+' combat-only status line');
      if(expected){
        assert.match(html, /class="save-overview-status"[^>]*><span id="wiki-save-date"[^>]*><\/span> <a href="\/save-analyzer\/">Save Analyzer<\/a><\/p>/);
        assert(html.indexOf('id="wiki-save-date"')<html.indexOf('id="wiki-save-file"'), 'Date should be above the file picker');
      }
    }
    await page.goto(base+'combat-simulator/');
    const saveStatus=page.locator('.save-overview-status');
    await saveStatus.getByRole('link',{name:'Save Analyzer',exact:true}).waitFor();
    assert.equal(await saveStatus.getByRole('link',{name:'Save Analyzer',exact:true}).getAttribute('href'),'/save-analyzer/');

    const formattedDates=await page.evaluate(async()=>{
      await wikiLocalSaveState().ready;
      const results=[];
      for (const [settings,topDate] of [[false,false],[true,false],[true,true]]) {
        const sample=document.createElement('div');
        sample.innerHTML=wikiSaveControls(settings,topDate);
        document.body.append(sample);
        wikiBindSaveControls(sample,()=>{});
        const watcher=sample.querySelector(settings?'#wiki-save-file':'[data-save-overview]');
        const date=sample.querySelector(settings?'#wiki-save-date':'[data-save-overview-info]');
        const apply=wikiLocalSaveState().views.get(watcher);
        const record={save:{ticks:639003600000000000n}};
        apply({restored:true,record});
        const link=sample.querySelector('.save-overview-status a');
        results.push({
          date:date.querySelector('strong')?.textContent,
          link:link?.textContent,
          boldLink:!!link?.closest('strong'),
          style:link?getComputedStyle(link).fontWeight:null
        });
        apply({restored:true,record:null});
        results.at(-1).boldWithoutSave=!!date.querySelector('strong');
        sample.remove();
        wikiLocalSaveState().views.delete(watcher);
      }
      return results;
    });
    for(const result of formattedDates){
      assert.match(result.date,/^Save date /);
      assert.equal(result.boldWithoutSave,false);
      assert.equal(result.boldLink,false);
      if(result.link){assert.equal(result.link,'Save Analyzer');assert.equal(result.style,'400');}
    }

    await page.goto(base+'combat-simulator/');
    await require('./combat-throwables.cjs')(page,base);
    await page.goto(base+'combat-simulator/');
    const opt=page.locator('#combat-optimize');
    assert.equal(await opt.locator('#combat-opt-run').textContent(),'Simulate');
    assert.equal(await opt.locator('#combat-opt-target option').first().textContent(),'All Available');
    assert.equal(await opt.locator('#combat-opt-target option[value="monsters"]').count(),0);
    const optimizeView=await page.evaluate(()=>{
      const player={style:'Melee',input:{slots:new Map(),stance:{id:'MelvorBase:Slash'}},activeSets:[]};
      const enemies=byType.get('Enemy').slice(0,12);
      const rows=enemies.map((node,i)=>({
        entry:{target:{node}},player,rate:{xp:1200-i,net:2500-i},
        safety:i===0?{margin:5}:i===1?{margin:-1}:i===2?null:{margin:1}
      }));
      const duplicates=Array.from({length:24},()=>({...rows[0]}));
      const pool=combatOptimizeDistinctPool([...duplicates,...rows.slice(1)],24);
      const reports=['Attack','gold'].map(skill=>{
        const {html}=combatOptimizeMarkup({ranked:pool,hours:24},{stock:new Map()},skill,()=>null);
        const box=document.createElement('template'); box.innerHTML=html;
        const body=box.content.querySelector('tbody');
        return {tables:box.content.querySelectorAll('table').length,rows:body.rows.length,
          scores:[...body.rows].map(row=>Number(row.cells[3].dataset.sort)),
          checks:[...body.rows].slice(0,3).map(row=>[row.cells[4].textContent,row.cells[4].firstElementChild?.className]),
          rateNotes:box.content.querySelectorAll('.combat-rate-note').length,
          header:box.content.querySelector('thead').textContent};
      });
      return {unique:new Set(pool.map(row=>row.entry)).size,reports};
    });
    assert.equal(optimizeView.unique,12,'Repeated gear for one target must not crowd out other encounters');
    for(const [i,result] of optimizeView.reports.entries()){
      assert.equal(result.tables,1);
      assert.equal(result.rows,10);
      assert.match(result.header,i===0?/XP\/h/:/GP\/h \(items included\)/);
      assert.equal(result.rateNotes,0);
      assert.match(result.header,/Idle Check:/);
      assert.deepEqual(result.scores,[...result.scores].sort((a,b)=>b-a));
      assert.deepEqual(result.checks.map(([status])=>status),['CAN IDLE','CAN NOT IDLE','—']);
      assert.match(result.checks[0][1],/combat-compare-better/);
      assert.match(result.checks[1][1],/combat-compare-worse/);
    }
    await page.goto(base+'?source=bookmark#');
    await page.waitForURL(base+'?source=bookmark');
    await page.getByText('Welcome to the Melvor 2 Wiki!',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>location.href),base+'?source=bookmark');

    const asphyxiate='damage-over-time-effect-asphyxiate/';
    await raw.goto(base+asphyxiate);
    await raw.getByRole('heading',{name:'Asphyxiate',exact:true,level:1}).waitFor({timeout:3000});
    await page.goto(base+'view/?page=scheda&id=DamageOverTimeEffect%2FMelvorBase%3AAsphyxiate');
    await page.waitForURL(base+asphyxiate,{timeout:3000});
    await page.getByRole('heading',{name:'Asphyxiate',exact:true,level:1}).waitFor();
    await page.goto(base+'stats-and-effects/');
    const accuracy=page.getByRole('link',{name:'Accuracy Rating',exact:true}).first();
    await accuracy.waitFor();
    assert.equal(await accuracy.getAttribute('href'),'/stats-and-effects/accuracy-rating/');
    // An href changed after insertion must never enter browser history as a hash.
    await page.evaluate(()=>{
      window.__sameWikiDocument=74;
      window.__legacyHashEvents=0;
      addEventListener('hashchange',()=>window.__legacyHashEvents++);
      const anchor=document.createElement('a');
      anchor.textContent='Route regression';
      anchor.href='/app/#/stats-effects?id=AccuracyRating';
      document.querySelector('main').append(anchor);
      anchor.click();
    });
    await page.waitForURL(base+'stats-and-effects/accuracy-rating/');
    assert.equal(await page.evaluate(()=>window.__sameWikiDocument),74);
    assert.equal(await page.evaluate(()=>window.__legacyHashEvents),0);
    await page.goBack();
    await page.waitForURL(base+'stats-and-effects/');

    const legacySlow=await browser.newPage();
    let releaseData;
    const hold=new Promise(resolve=>{releaseData=resolve;});
    await legacySlow.route('**/data.js?*',async request=>{await hold;await request.continue();});
    try{
      await legacySlow.goto(base+'app/#/stats-effects?id=AccuracyRating',{waitUntil:'commit'});
      await legacySlow.waitForURL(base+'stats-and-effects/accuracy-rating/',{waitUntil:'commit'});
      assert.equal(await legacySlow.locator('main h1').count(),0,'The bookmark URL is cleaned before game data and UI load');
    }finally{releaseData();}
    await legacySlow.getByRole('heading',{name:'Accuracy Rating',exact:true,level:1}).waitFor();
    await legacySlow.close();

    await page.goto(base+'app/#/stats-effects?id=AttackInterval');
    await page.waitForURL(/stats-and-effects\/attack-interval\/$/);
    await page.locator('main h1').waitFor();
    assert.equal(await page.evaluate(()=>location.hash),'');
    const readableStat=await(await fetch(base+'stats-and-effects/attack-interval/')).text();
    assert(readableStat.includes('<h1'));
    await page.goto(base);
    await page.evaluate(()=>window.__sameWikiDocument=73);
    await page.locator('#query').fill('anvil');
    await page.locator('#search').evaluate(form=>form.requestSubmit());
    const anvilResult=page.locator('main').getByRole('link',{name:'Sacrificial Anvil',exact:true});
    await anvilResult.waitFor();
    assert.equal(await anvilResult.getAttribute('href'),'/sacrificial-anvil/');
    assert.equal(await page.locator('main').getByRole('link',{name:/^(Adamant|Copper|Dawnsteel|Dragon|Iron|Mithril|Rune|Steel) Anvil$/}).count(),8);
    await anvilResult.click();
    await page.waitForURL(base+'sacrificial-anvil/');
    await page.locator('main h1').filter({hasText:/^Sacrificial Anvil$/}).waitFor();
    await page.goto(base);
    await page.evaluate(()=>window.__sameWikiDocument=73);
    await page.locator('#query').fill('bronze');
    await page.locator('#search').evaluate(form=>form.requestSubmit());
    await page.waitForURL(/view\/\?page=cerca$/);
    assert.equal(await page.locator('#query').inputValue(),'bronze');
    assert.equal(await page.evaluate(()=>window.__sameWikiDocument),73,'Search must not reload the document');
    assert(!page.url().includes('bronze'),'Search text stays out of network URLs');
    await page.reload();
    assert.equal(await page.locator('#query').inputValue(),'bronze','Local route survived reload');
    await page.goBack();
    await page.waitForURL(base);
    await page.getByText('Welcome to the Melvor 2 Wiki!',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    if(preview){
      assert.equal((await fetch(base+'config.js')).status,404);
      assert.equal((await fetch(base+'preview-config.js')).status,200);
      assert.equal(await page.locator('meta[name=google-adsense-account]').count(),0);
    }
    await require('./training-save-import.cjs')(browser,base);
    await require('./agility-guide.cjs')(browser,base);
    await require('./smithing-supply-quantities.cjs')(browser,base);
    console.log('Verified mobile without JS, static item, legacy money and simulator links, and local preferences.');
  }finally{if(browser)await browser.close();server.kill();}
})().catch(err=>{console.error(err);process.exitCode=1;});
