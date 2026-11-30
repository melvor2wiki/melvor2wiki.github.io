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

function wikiLuckCardMarkup(card) {
  const item=publicNode('Item',card.item), source=byKey.get(card.source);
  if(!item||!source)return '';
  const title=card.direction==='high'?'Best drop streak':'Worst drop streak';
  const basis=source.type==='Enemy'?'kills':'successful stages';
  return '<section class="save-luck-card"><h3>'+title+'</h3><p><strong>'+number(card.got)+' × '+link(item,true)+'</strong> from '+
    (card.estimated?'~':'')+number(card.tries)+' '+basis+' · '+link(source,true)+'</p>'+
    '<p class="save-luck-score '+(card.direction==='high'?'high':'low')+'"><strong>'+wikiLuckPercent(card.probability)+'</strong> '+
    (card.direction==='high'?'this good or better':'this bad or worse')+'</p>'+
    '<p>Expected '+number(card.expected)+' at base odds.'+(card.approx?' Probability is approximate.':'')+'</p></section>';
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

function wikiLuckBindShare(container,save) {
  container.onclick=async event=>{
    const button=event.target.closest('[data-luck-share]');
    if(!button)return;
    const card=JSON.parse(button.dataset.luckShare);
    if(container.querySelector('[data-luck-name]')?.checked&&typeof save.character==='string')card.name=save.character.slice(0,48);
    const hash=route('save-luck',{card:JSON.stringify(card)});
    const url=new URL(hash,location.href);
    const output=button.nextElementSibling;
    try {
      await navigator.clipboard.writeText(url.href);
      output.textContent='Link copied';
    } catch{
      const field=document.createElement('input');
      field.readOnly=true;
      field.value=url.href;
      field.setAttribute('aria-label','Link to copy');
      output.replaceChildren(field);
      field.select();
    }
  };
}
