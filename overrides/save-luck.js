function wikiLuckTails(drop,tries) {
  const {observed,expected,variance,tables}=drop;
  if(!Number.isSafeInteger(observed)||observed<0||!Number.isSafeInteger(tries)||tries<1||!(variance>0))return null;
  if(observed<=48) {
    const target=observed+1;
    let remaining=tries, power=dropQuantityDistribution(tables,target);
    let distribution=Array(target+1).fill(0);
    distribution[0]=1;
    while(remaining>0) {
      if(remaining%2===1)distribution=dropCombine(distribution,power,target);
      remaining=Math.floor(remaining/2);
      if(remaining>0)power=dropCombine(power,power,target);
    }
    return {low:Math.min(1,distribution.slice(0,target).reduce((a,b)=>a+b,0)),
      high:observed===0?1:Math.min(1,distribution[observed]+distribution[target]),approx:false};
  }
  // A continuity-corrected normal approximation is only shown for well-populated samples.
  if(variance<25||tries*drop.p<30||tries*(1-drop.p)<30)return null;
  function tail(z) {
    const t=1/(1+.2316419*Math.abs(z));
    const p=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*
      (.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
    return z>=0?p:1-p;
  }
  const sigma=Math.sqrt(variance);
  return {low:tail((expected-observed-.5)/sigma),high:tail((observed-.5-expected)/sigma),approx:true};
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
  if(p===0)return '≈0%';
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
  return '<section class="save-luck-card"><h3>'+title+'</h3><p class="save-luck-drop"><strong>'+number(card.got)+' × '+wikiLuckLink(item,images)+'</strong> from '+
    (card.estimated?'~':'')+number(card.tries)+' '+basis+' · '+wikiLuckLink(source,images)+'</p>'+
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
    '<p><a href="#/save-luck">See your Luck and Drops</a></p>';
  return true;
}

