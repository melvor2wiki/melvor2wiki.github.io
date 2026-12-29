const assert=require('node:assert/strict'),{chromium}=require('playwright'),{spawn}=require('node:child_process');
const port=process.env.PORT||18841,base='http://127.0.0.1:'+port+'/';
const server=spawn(process.platform==='win32'?'python':'python3',['-m','http.server',port,'--bind','127.0.0.1','--directory','public'],{stdio:'ignore'});
(async()=>{let b;
try{
  for(let i=0;;i++){try{if((await fetch(base)).ok)break;}catch{} if(i===50)throw Error('Preview server unavailable');await new Promise(r=>setTimeout(r,100));}
  b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  const p=await b.newPage();await p.goto(base+'#/scheda?id=Attack%2FMelvorBase%3ANova');
  await p.getByRole('heading',{name:'Nova',exact:true}).first().waitFor();
  const a=await p.evaluate(()=>{
    const bareId=id=>typeof id==='string'?id.split(':').pop():'';
    const at=(arr,id,k)=>Array.isArray(arr)&&arr.some(x=>bareId(typeof x==='string'?x:x?.[k])===id);
    const raw=game.Objects;
    const result={wrong:[],attackWith:0,attackWithout:[],passiveWith:0,passiveWithout:[],combatEffectWith:0,combatEffectWithout:[],spellCount:0,directWeaponEffects:0};
    function links(id){return [...main.querySelectorAll('#'+id+' a')].map(x=>new URLSearchParams(x.hash.split('?')[1]).get('id')).filter(Boolean).sort();}
    const linkId=(type,o)=>type+'/MelvorBase:'+o.Id;
    function compare(name,provided,expected){
      if(JSON.stringify(provided)!==JSON.stringify(expected))result.wrong.push([name,provided.slice(0,5),expected.slice(0,5),provided.length,expected.length]);
    }
    for(const a of raw.Attack){
      const r=[];
      for(const i of raw.Item)if(Object.values(i.Capabilities||{}).some(t=>at(t?.Attacks,a.Id,'Attack')))r.push(linkId('Item',i));
      for(const e of raw.Enemy)if(at(e.Attacks,a.Id,'Attack')||(a.Id==='Normal'&&(e.Attacks||[]).reduce((s,x)=>s+Math.max(0,x.Chance??1),0)<1))r.push(linkId('Enemy',e));
      for(const s of raw.MagicSpell)if(bareId(s.AttackOverride)===a.Id){r.push(linkId('MagicSpell',s));result.spellCount++;}
      main.innerHTML=entityV2AttackUsers(publicNode('Attack',a.Id));
      compare(a.Id,links('attack-users'),[...new Set(r)].sort());
      if(r.length)result.attackWith++;else if(main.querySelector('#attack-users'))result.attackWithout.push(a.Id);
    }
    for(const a of raw.CombatPassive){
      const r=[];
      for(const t of ['Enemy','CombatArea','Dungeon'])for(const e of raw[t])if(at(e.Passives,a.Id,'Passive'))r.push(linkId(t,e));
      main.innerHTML=typeof entityV2PassiveUsers==='function'?entityV2PassiveUsers(publicNode('CombatPassive',a.Id)):'';
      compare(a.Id,links('passive-users'),[...new Set(r)].sort());
      if(r.length)result.passiveWith++;else if(main.querySelector('#passive-users'))result.passiveWithout.push(a.Id);
    }
    const index=combatStatsEffectsIndex();
    for(const [id,topic] of index)if(topic.group==='Effects'){
      if(topic.sources.size)result.combatEffectWith++;else result.combatEffectWithout.push(id);
    }
    for(const i of raw.Item)for(const c of Object.values(i.Capabilities||{}))for(const e of c?.Bonuses?.CombatEffect||[]){
      const id=bareId(e.Modifier?.Effect?.Data?.Effect);
      if(!id)continue;
      result.directWeaponEffects++;
      if(!index.get(id)?.sources.get(linkId('Item',i))?.entries.size)result.wrong.push(['direct combat effect',i.Id,id]);
    }
    return result;
  });
  console.log(JSON.stringify(a,null,2));
  assert.deepEqual(a.wrong,[]);
  assert.equal(a.attackWith,197);assert.deepEqual(a.attackWithout,['ForwardStab']);
  assert.equal(a.spellCount,16);
  assert.equal(a.passiveWith,50);assert.deepEqual(a.passiveWithout,['RangedMagicImmunity']);
  assert.equal(a.directWeaponEffects,85);
  assert.equal(a.combatEffectWith,84);
  assert.equal(a.combatEffectWithout.length,9);
  const bleed=await p.evaluate(()=>{
    const id='MelvorBase:Bleed';
    const dt=publicNode('DamageOverTimeEffect',id), other=publicNode('BleedEffect',id);
    const ref={Type:'MelvorBase:DamageOverTime',Data:{Effect:id}};
    const untyped={Data:{Effect:id}};
    return {type:entityV2EffectNode(ref)?.type ?? null, unresolved:entityV2EffectNode(untyped)===null,
      normal:combatStatsEffectSourceSection(dt).body, separate:combatStatsEffectSourceSection(other).body};
  });
  assert.equal(bleed.type,'DamageOverTimeEffect');assert.equal(bleed.unresolved,true);
  assert.match(bleed.normal,/Slicing Cuts/);assert.doesNotMatch(bleed.separate,/Slicing Cuts/);
  assert.match(bleed.separate,/No sources are recorded/);
  await p.goto(base+'#/scheda?id=TurnCountingEffect%2FMelvorBase%3AStaggered');
  const sources=p.locator('#combat-effect-sources');
  assert.ok(await sources.getByRole('link',{name:'Staggering Lash',exact:true}).count()>0);
  assert.ok(await sources.getByRole('link',{name:'Staggering Lash Greatsword',exact:true}).count()>0);
  await p.goto(base+'#/scheda?id=TurnCountingEffect%2FMelvorBase%3ABurnImmunity');
  assert.match(await p.locator('#combat-effect-sources').innerText(),/No sources are recorded/);
  await p.goto(base+'#/scheda?id=CombatPassive%2FMelvorBase%3ADesert');
  assert.ok(await p.locator('#passive-users a').count()>0);
  if(!process.argv.includes('--legacy-only')){
   const raw=await b.newPage({javaScriptEnabled:false,viewport:{width:390,height:844}});
   await raw.goto(base+'attack-nova/');
   assert.equal(await raw.locator('#attack-users a[href="/magicspell-nova/"]').count(),1);
   await raw.goto(base+'combat-passive-desert/');
   assert.ok(await raw.locator('#passive-users a').count()>0);
   await raw.goto(base+'turn-counting-effect-staggered/');
   assert.ok(await raw.locator('#combat-effect-sources a[href="/attack-staggering-lash/"]').count()>0);
   await raw.goto(base+'damage-over-time-effect-bleed/');
   assert.match(await raw.locator('#combat-effect-sources').innerText(),/Slicing Cuts/);
   await raw.goto(base+'bleed-effect-bleed/');
   assert.match(await raw.locator('#combat-effect-sources').innerText(),/No sources are recorded/);
   await raw.goto(base+'attack-forward-stab/');
   assert.match(await raw.locator('#attack-users').innerText(),/No source is recorded/);
  }
  console.log('Special attack and passive source coverage matches the raw native fields.');
}finally{await b?.close();server.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
