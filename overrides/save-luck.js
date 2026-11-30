function wikiLuckExact(pmf,tries,observed) {
  const max=pmf.length-1, min=pmf.findIndex(p=>p>0);
  if(min<0)return null;
  const lower=observed-min*tries, upper=max*tries-observed;
  if(lower<0)return {low:0,high:1,approx:false};
  if(upper<0)return {low:1,high:0,approx:false};
  const reverse=upper<lower, target=Math.min(lower,upper)+1;
  if(target>2048)return null;
  const base=pmf.slice(min);
  if(reverse)base.reverse();
  // Truncated convolution with an absorbing overflow bin. Bound per-record work.
  let budget=8000000;
  function combine(a,b) {
    budget-=a.length*b.length;
    if(budget<0)return null;
    const c=new Float64Array(Math.min(target+1,a.length+b.length-1));
    for(let i=0;i<a.length;i++)if(a[i])
      for(let j=0;j<b.length;j++)if(b[j])c[Math.min(target,i+j)]+=a[i]*b[j];
    return c;
  }
  let power=new Float64Array(Math.min(target+1,base.length));
  for(let i=0;i<base.length;i++)power[Math.min(target,i)]+=base[i];
  let dist=new Float64Array([1]), remaining=tries;
  while(remaining>0){
    if(remaining%2){dist=combine(dist,power);if(!dist)return null;}
    remaining=Math.floor(remaining/2);
    if(remaining){power=combine(power,power);if(!power)return null;}
  }
  const at=target-1;
  let low=0;
  for(let i=0;i<=at&&i<dist.length;i++)low+=dist[i];
  const high=(dist[at]||0)+(dist[target]||0);
  const clamp=p=>Math.max(0,Math.min(1,p));
  return {low:clamp(reverse?high:low),high:clamp(reverse?low:high),approx:false};
}

function wikiLuckNormalTail(z) {
  const t=1/(1+.2316419*Math.abs(z));
  const p=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*
    (.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
  return z>=0?p:1-p;
}

function wikiLuckSaddleTail(pmf,tries,x,upper,expected,variance) {
  const max=pmf.length-1,min=pmf.findIndex(p=>p>0);
  if(x<=min*tries)return upper?1:0;
  if(x>=max*tries)return upper?0:1;
  const atoms=pmf.flatMap((p,k)=>p>0?[[k,Math.log(p)]]:[]);
  function cumulants(t){
    const shift=t>=0?max*t:min*t;
    let s=0,a=0,b=0;
    for(const [k,logp] of atoms){const w=Math.exp(logp+k*t-shift);s+=w;a+=w*k;b+=w*k*k;}
    const mean=a/s;
    return {k:tries*(Math.log(s)+shift),mean:tries*mean,variance:tries*Math.max(0,b/s-mean*mean)};
  }
  const normal=()=>wikiLuckNormalTail((upper?x-expected:expected-x)/Math.sqrt(variance));
  const z=(x-expected)/Math.sqrt(variance);
  if(Math.abs(z)<.015)return normal();
  let lo=-1,hi=1;
  while(cumulants(lo).mean>x&&lo>-128)lo*=2;
  while(cumulants(hi).mean<x&&hi<128)hi*=2;
  for(let i=0;i<56;i++){
    const mid=(lo+hi)/2;
    if(cumulants(mid).mean<x)lo=mid;else hi=mid;
  }
  const t=(lo+hi)/2,c=cumulants(t);
  const w=Math.sign(t)*Math.sqrt(Math.max(0,2*(t*x-c.k))),u=2*Math.sinh(t/2)*Math.sqrt(c.variance);
  if(!Number.isFinite(w)||!Number.isFinite(u)||Math.abs(w)<.01||Math.abs(u)<1e-8)return normal();
  const correction=Math.exp(-w*w/2)/Math.sqrt(2*Math.PI)*(1/w-1/u);
  const p=wikiLuckNormalTail(upper?w:-w)+(upper?-correction:correction);
  return Number.isFinite(p)?Math.max(0,Math.min(1,p)):normal();
}

function wikiLuckTails(drop,tries) {
  const {observed,expected,variance,tables}=drop;
  if(!Number.isSafeInteger(observed)||observed<0||!Number.isSafeInteger(tries)||tries<1||
    !Number.isFinite(expected)||!Number.isFinite(variance)||variance<0||!Array.isArray(tables))return null;
  if(variance===0)return {low:observed>=expected?1:0,high:observed<=expected?1:0,approx:false};
  // Keep the exact, inexpensive path for small observed quantities.
  if(observed<=48){
    const target=observed+1;
    let remaining=tries,power=dropQuantityDistribution(tables,target);
    let distribution=Array(target+1).fill(0);distribution[0]=1;
    while(remaining>0){
      if(remaining%2===1)distribution=dropCombine(distribution,power,target);
      remaining=Math.floor(remaining/2);
      if(remaining>0)power=dropCombine(power,power,target);
    }
    return {low:Math.min(1,distribution.slice(0,target).reduce((a,b)=>a+b,0)),
      high:observed===0?1:Math.min(1,distribution[observed]+distribution[target]),approx:false};
  }
  const max=tables.reduce((sum,entries)=>sum+Math.max(0,...entries.filter(row=>row.p>0).map(row=>row.high)),0);
  if(Number.isSafeInteger(max)&&max>0&&max<=4096){
    const pmf=dropQuantityDistribution(tables,max+1).slice(0,max+1);
    const mass=pmf.reduce((a,b)=>a+b,0);
    if(mass>0&&Math.abs(mass-1)<1e-8){
      for(let i=0;i<pmf.length;i++)pmf[i]/=mass;
      while(pmf.length>1&&pmf.at(-1)===0)pmf.pop();
      const exact=wikiLuckExact(pmf,tries,observed);
      if(exact)return exact;
      return {low:wikiLuckSaddleTail(pmf,tries,observed+.5,false,expected,variance),
        high:wikiLuckSaddleTail(pmf,tries,observed-.5,true,expected,variance),approx:true};
    }
  }
  // Large stack ranges: continuity-corrected normal estimate, not a missing value.
  const sigma=Math.sqrt(variance);
  return {low:wikiLuckNormalTail((expected-observed-.5)/sigma),
    high:wikiLuckNormalTail((observed-.5-expected)/sigma),approx:true};
}

function wikiLuckMonsterRolls(node,record,profile) {
  const locations=(payload.monsters.enemies[bare(node.id)]?.locations||[]).map(row=>publicNode(row.type,row.id)).filter(Boolean);
  if(!locations.some(location=>location.type==='CombatArea'&&!location.data.Rewards))return null;
  const dungeons=locations.filter(location=>location.type==='Dungeon');
  let subtract=0;
  for(const dungeon of dungeons) {
    const clears=profile.statistic({Statistic:namespaced('CombatDungeonCompleted'),Dungeon:dungeon.id});
    for(const wave of dungeon.data.Enemies||[]){
      const enemies=wave.Enemies||[];
      if(!enemies.some(row=>row.Enemy===node.id))continue;
      if(enemies.length!==1&&clears>0)return null;
      subtract+=clears*(wave.Count||1);
    }
  }
  if(locations.some(location=>location.type==='CombatArea'&&location.data.Rewards))return null;
  const count=record.count-subtract;
  return count>0?{count,approx:dungeons.length>0}:null;
}

function wikiLuckPercent(p) {
  if(p===0)return '0%';
  if(p===1)return '100%';
  return p>0?escape(number(p*100))+'%':'—';
}

function wikiLuckIcons() {
  return wikiLuckIcons.kit ||= {};
}
function wikiLuckLoadIcons() {
  if(location.protocol==='file:')return Promise.resolve();
  return wikiLuckLoadIcons.pending ||= Promise.allSettled([import('./combat-icons.js'),import('./guide-icons.js')]).then(modules=>{
    for(const result of modules)if(result.status==='fulfilled')Object.assign(wikiLuckIcons(),result.value.default);
  });
}
function wikiLuckLink(node,images) {
  if(!node)return '—';
  if(!images)return link(node,true);
  const src=privateWikiIcon(node,images);
  const artwork=typeof src==='string'&&/^data:image\/(?:png|webp|jpeg|gif);base64,[A-Za-z0-9+/=]+$/.test(src)
    ?'<img class="icon" alt="" src="'+escape(src)+'">':'';
  return '<span class="save-luck-entity">'+artwork+link(node)+'</span>';
}
// Mid-distribution percentile handles discrete stacks and zero-drop ties.
function wikiLuckOrder(entry) {
  const tails=entry[4];
  return tails&&Number.isFinite(tails.low)&&Number.isFinite(tails.high)
    ?(tails.low+1-tails.high)/2:Infinity;
}
function wikiLuckClass(drop,tails) {
  if(!tails)return '';
  if(drop.observed<drop.expected&&tails.low<=.1)return 'low';
  if(drop.observed>drop.expected&&tails.high<=.1)return 'high';
  return '';
}
function wikiLuckCardMarkup(card,images=null) {
  const item=publicNode('Item',card.item), source=byKey.get(card.source);
  if(!item||!source)return '';
  const title=card.direction==='high'?'Best drop luck':'Worst drop luck';
  const basis=source.type==='Enemy'?'kills':'successful stages';
  return '<section class="save-luck-card"><h3>'+title+'</h3><p class="save-luck-drop"><strong class="save-luck-quantity"><span>'+number(card.got)+' ×</span> '+wikiLuckLink(item,images)+'</strong> <span>from '+
    number(card.tries)+' '+basis+'</span> <span class="save-luck-source"><span aria-hidden="true">·</span> '+wikiLuckLink(source,images)+'</span></p>'+
    '<div class="save-luck-score '+(card.direction==='high'?'high':'low')+'"><strong'+(card.approx?' title="Approximate probability"':'')+'>'+wikiLuckPercent(card.probability)+'</strong><span>'+
    (card.direction==='high'?'Chance of doing this good or better':'Chance of doing this bad or worse')+'</span></div>'+
    '<p class="save-luck-expected">Expected '+number(card.expected)+'</p></section>';
}

function wikiLuckShared(params) {
  const text=params.get('card');
  if(!text||text.length>900)return false;
  let card;
  try{card=JSON.parse(text);}catch{return false;}
  if(!card||!['high','low'].includes(card.direction)||!['Enemy','ThievingRecipe'].includes(byKey.get(card.source)?.type)||
    !publicNode('Item',card.item)||!Number.isSafeInteger(card.got)||card.got<0||!Number.isSafeInteger(card.tries)||card.tries<1||
    !Number.isFinite(card.expected)||card.expected<0||!Number.isFinite(card.probability)||card.probability<0||card.probability>1)return false;
  const name=typeof card.name==='string'?card.name.trim().slice(0,48):'';
  main.innerHTML='<h1>Shared drop streak</h1>'+(name?'<p>'+escape(name)+'</p>':'')+wikiLuckCardMarkup(card)+
    '<p><a href="#/save-luck">How Lucky Are You?</a></p>';
  return true;
}

