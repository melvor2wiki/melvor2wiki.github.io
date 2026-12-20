'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const routeSrc=fs.readFileSync('overrides/completion-route.js','utf8');
const guideSrc=fs.readFileSync('overrides/completion-guide.js','utf8');
const block=(s,start,end)=>s.slice(s.indexOf('function '+start+'('),s.indexOf('function '+end+'('));
const bare=s=>String(s||'').split(':').at(-1);
const box={bare,human:s=>bare(s).replace(/([a-z])([A-Z])/g,'$1 $2'),Map,Number,Object,RegExp,Math,Set};
vm.runInNewContext(block(routeSrc,'completionRouteTiming','completionChooseRoute')+
  block(guideSrc,'completionPassiveBreakdown','completionPassiveDetails'),box);
const {completionRouteTiming:legacy,completionPassiveBreakdown:correct}=box;
const load=pub=>{
  const file=fs.readFileSync(pub,'utf8');
  return JSON.parse(JSON.parse(file.slice(file.indexOf('=')+1).trim().replace(/;\s*$/,'')));
};
const game=load('public/data.js').game;
const all=new Map(Object.entries(game.Objects).flatMap(([type,rows])=>rows.map(data=>{
  const id=game.Namespace+':'+data.Id;
  return [type+'/'+id,{type,id,name:data.DisplayName?.Singular||data.DisplayName||data.Name||data.Id,data}];
})));
const raw=execFileSync('unzip',['-p','release/completion-default.zip','completion-default.json'],{maxBuffer:24*1024*1024});
const {route}=JSON.parse(raw,(_,x)=>x?.$node?all.get(x.$node)||null:x);
const t=legacy(route), result=correct(route,t), guild=result.get('Mastery Guild');
const rounded=d=>(d/86400).toFixed(2);
assert.equal(rounded(Math.max(...t.groups.get('Mastery Guild').lanes.values())),'954.18');
assert.equal(rounded(result.get('Main walkthrough').workloads[0].seconds),'20.14');
assert.equal(result.get('Main walkthrough').workloads[0].name,'Herbs');
assert.equal(rounded(guild.workloads[0].seconds),'353.60');
assert.equal(guild.workloads[0].name,'Allotments');
const chicken=guild.workloads.find(x=>x.kind==='RanchingAnimal'&&/chicken/i.test(x.name));
assert.equal(rounded(chicken.seconds),'252.18');
assert(!guild.workloads.some(x=>x.name==='Animals'||rounded(x.seconds)==='954.18'));
assert.equal(route.steps.length,9987);
assert.equal(route.steps.filter(s=>s.seconds===null).length,route.unknown);
const item=(n)=>'MelvorBase:'+n;
const node=(type,id,data={})=>({type,id:item(id),name:id,data});
const pay=(food)=>({Items:food?[{Item:item(food),Quantity:10}]:[],Currencies:[{Currency:item('GoldPieces'),Quantity:100}]});
const animal=(name,feed=false)=>node('RanchingAnimal',name,{Eats:feed?[{Item:item('Grain'),Quantity:10}]:[],Products:[{Item:item(name+'Loot'),Quantity:1}]});
const step=(action,node,target,extra,seconds=1,amount=1,phase='Mastery Guild')=>({action,node,target,extra,seconds,amount,phase,note:''});
function cohort(name,plotName,{feed=false,input=null,skipLand=false}={}){
  const x=animal(name,feed), land=node('RanchingLand',plotName), pen=node('RanchingEnclosure',name+'Pen',{AnimalLimit:4,Animals:[x.id]});
  const prep=[step('Buy ranching land',land,null,{forAnimal:x,cost:pay()}),
    step('Prepare enclosure',pen,land,{forAnimal:x,cost:pay('OakLog')}),
    step('Buy animals',x,pen,{},1,4)];
  if(skipLand)prep.shift();
  return {prep,batch:[step('Fund ranch production',x,pen,{cost:pay(input||'RepairWood'),cohortCount:4,repairs:1,replacements:4}),
    step('Obtain',x,null,{ranchProduction:{pen,count:4,hours:10}},36000)]};
}
const A=cohort('AnimalA','Land1'), B=cohort('AnimalB','Land2');
function calc(steps){const r={steps};return correct(r,legacy(r)).get('Mastery Guild');}
const overlap=(A,B,barrier=[])=>calc([...A.prep,...B.prep,...A.batch,...barrier,...B.batch]).overlap;
assert.equal(overlap(A,B).saved,36000);
assert.equal(overlap(A,cohort('AnimalB','Land1')).saved,0);
assert.equal(overlap(A,cohort('AnimalB','Land2',{feed:true})).saved,0);
assert.equal(overlap(A,cohort('AnimalB','Land2',{input:'AnimalALoot'})).saved,0);
assert.equal(overlap(A,cohort('AnimalB','Land2',{skipLand:true})).saved,0);
assert.equal(overlap(A,B,[step('Unestimated dependency',node('Skill','X'),null,{},null)]).saved,0);
assert.equal(overlap(A,B,[step('Craft supplies',node('FarmingRecipe','X'),null,{})]).saved,0);
assert.equal(calc([...A.prep,...A.batch,...A.batch]).overlap.saved,0);
assert.equal(calc([...A.prep,...B.prep,...A.batch,...B.batch.map(s=>({...s,phase:'Side quests'}))]).overlap.saved,0);
console.log('PASS public 954.18 → species-specific workloads; untouched rows;',route.unknown,'missing; 8 overlap and guard cases');
