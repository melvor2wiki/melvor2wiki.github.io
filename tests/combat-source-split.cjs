const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const port = process.env.PORT || 18842;
const base = `http://127.0.0.1:${port}/`;
const server = spawn(process.platform === 'win32' ? 'python' : 'python3', ['-m','http.server',port,'--bind','127.0.0.1','--directory','public'], {stdio:'ignore'});
(async () => {
 let browser;
 try {
  for(let i=0;;i++){try{if((await fetch(base)).ok)break;}catch{} if(i===80)throw Error('Preview unavailable');await new Promise(r=>setTimeout(r,100));}
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {});
  const page = await browser.newPage();
  await page.goto(base+'#/stats-effects?id=WardDamage');
  await page.locator('#effect-sources-player').waitFor();
  const result = await page.evaluate(() => {
    const index = combatStatsEffectsIndex(), errors=[], kinds={}, counts={topics:0,entries:0,playerRows:0,enemyRows:0,shared:0,unknown:0};
    const cases={};
    for (const [id, topic] of index) {
      counts.topics++;
      const split=combatStatsSplitSources(topic), allSeen=new Set();
      const bySide={Player:[],Enemy:[]};
      for(const side of ['Player','Enemy'])for(const {node,entries} of split[side]){
        bySide[side].push(node.name);
        counts[side==='Player'?'playerRows':'enemyRows']++;
        kinds[node.type]=(kinds[node.type]||0)+1;
        if(side==='Player'&&node.type==='Enemy')errors.push([id,node.name,'enemy in player']);
        if(side==='Enemy'&&['Item','Prayer','Pet','MagicSpell','EquipmentSetBonus'].includes(node.type))errors.push([id,node.name,'player in enemy']);
        for(const {row,shared} of entries){allSeen.add(row); if(shared)counts.shared++;}
      }
      for(const {entries} of topic.sources.values())for(const row of entries.values()){
        counts.entries++;
        if(!allSeen.has(row))errors.push([id,'lost entry']);
      }
      if(['WardDamage','Stun','Staggered','BurnImmunity'].includes(id))cases[id]=bySide;
    }
    return {counts,errors,kinds,cases};
  });
  assert.deepEqual(result.errors,[]);
  assert.ok(result.counts.topics>100);
  assert.ok(result.counts.entries>1000);
  assert.ok(result.cases.WardDamage.Player.some(n=>n.includes('Ward Breaker')));
  assert.ok(result.cases.Stun.Enemy.length>0);
  assert.equal(await page.locator('[data-combat-reference-filters], [data-combat-reference-count]').count(),0);
  assert.equal(await page.getByRole('heading',{name:'Player Sources',exact:true}).count(),1);
  assert.equal(await page.getByRole('heading',{name:'Enemy Sources',exact:true}).count(),1);
  await page.goto(base+'#/stats-effects?id=Stun');
  assert.ok(await page.locator('#effect-sources-enemy tbody tr').count()>0);
  await page.goto(base+'#/stats-effects?id=BurnImmunity');
  assert.match(await page.locator('#effect-sources-player').innerText(),/No sources are recorded|Burn/);
  await page.goto(base+'#/scheda?id=TurnCountingEffect%2FMelvorBase%3AStaggered');
  const effect=page.locator('#combat-effect-sources');
  await effect.waitFor();
  assert.equal(await effect.getByRole('heading',{name:'Player Sources'}).count(),1);
  assert.equal(await effect.getByRole('heading',{name:'Enemy Sources'}).count(),1);
  assert.ok(await effect.getByRole('link',{name:'Staggering Lash Greatsword',exact:true}).count()>0);
  await page.goto(base+'#/stats-effects');
  assert.equal(await page.locator('[data-combat-reference-query]').count(),1);
  console.log(JSON.stringify({counts:result.counts,kinds:result.kinds,WardDamage:result.cases.WardDamage,Stun:result.cases.Stun},null,2));
 } finally { await browser?.close(); server.kill(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
