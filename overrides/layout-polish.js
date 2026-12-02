function wikiNumberLocale() {
  if(!wikiNumberLocale.value){
    let saved='';
    try {saved=localStorage.getItem('melvor-wiki-number-format')||'';}catch {}
    wikiNumberLocale.value=saved==='en-US'?'en-US':'it-IT';
  }
  return wikiNumberLocale.value;
}
function wikiNumberFormat(options={}) {
  return new Intl.NumberFormat(wikiNumberLocale(),{useGrouping:'always',...options});
}
function wikiParseWholeNumber(value) {
  const s=String(value).trim();
  if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.test(s))return NaN;
  const n=Number(s.replace(/[,.]/g,''));
  return Number.isSafeInteger(n)&&n>=0?n:NaN;
}
function wikiNumberFormatControl(){
  // The home article renders its own Main Navigation inside main, separately
  // from the static navigation in index.html. Mount the mobile preference there.
  const homeHeading=main.querySelector('#wiki-welcome-player')&&
    [...main.querySelectorAll('h1,h2,h3')].find(el=>el.textContent.trim()==='Main Navigation');
  const staticControl=document.getElementById('wiki-number-format-mobile')?.closest('.wiki-mobile-preferences');
  if(homeHeading&&!main.querySelector('#wiki-number-format-home')){
    const control=document.createElement('div');
    control.className='wiki-mobile-preferences';
    control.innerHTML='<label for="wiki-number-format-home"><span>Number format</span>'+
      '<select id="wiki-number-format-home"><option value="it-IT">1.234,56</option>'+
      '<option value="en-US">1,234.56</option></select></label>';
    homeHeading.before(control);
  }
  if(staticControl)staticControl.style.display=homeHeading?'none':'';
  const controls=document.querySelectorAll('#wiki-number-format, #wiki-number-format-mobile, #wiki-number-format-home');
  for(const select of controls){
    select.value=wikiNumberLocale();
    if(select.dataset.bound)continue;
    select.dataset.bound='1';
    select.addEventListener('change',()=>{
      const value=select.value;
      if(!['it-IT','en-US'].includes(value)||value===wikiNumberLocale()){
        for(const control of controls)control.value=wikiNumberLocale();
        return;
      }
      try {localStorage.setItem('melvor-wiki-number-format',value);}
      catch {for(const control of controls)control.value=wikiNumberLocale();return;}
      for(const control of controls)control.value=value;
      location.reload();
    });
  }
}

function polishNumber(value) {
  const n=Number(value),a=Math.abs(n);
  polishNumber.regular ||=wikiNumberFormat({useGrouping:'always',maximumFractionDigits:2});
  polishNumber.small ||=wikiNumberFormat({useGrouping:'always',maximumFractionDigits:8});
  polishNumber.tiny ||=wikiNumberFormat({useGrouping:'always',maximumSignificantDigits:4});
  return a>0&&a<1?(a<1e-8?polishNumber.tiny:polishNumber.small).format(n):polishNumber.regular.format(n);
}
function polishDecimalText(text) {
  if(wikiNumberLocale()==='en-US')return String(text);
  return String(text).replace(/\d[\d,.]*/g, token => {
    if (/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(token) || !/^\d[\d,]*\.\d{3,}$/.test(token)) return token;
    const value = Number(token.replaceAll(',', ''));
    return Math.abs(value) >= 1 ? polishNumber(value) : token;
  });
}
function goldNumber(value) {
  return Math.round(value).toLocaleString(wikiNumberLocale(),{useGrouping:'always'});
}
function numericCell(value,suffix='',digits) {
  const valid=typeof value==='number'&&Number.isFinite(value),currency=valid&&suffix===' GP'?publicNode('Currency','GoldPieces'):null;
  const text=valid?(suffix===' GP'?goldNumber(value):polishNumber(value))+suffix:'—';
  return sortValue(currency?'<span class="currency-value">'+escape(text)+icon(currency)+'</span>':text,valid?value:null,true);
}
function polishSourceLevel(n) {
  if(n.type==='Enemy'){
    const stats=payload.monsters?.enemies?.[bare(n.id)];
    return stats?'<span class="level-line">'+icon(publicNode('Skill','Attack'))+'Level '+number(stats.combatLevel)+'</span>':'—';
  }
  if(n.type==='Item'&&n.data.Capabilities?.['MelvorBase:Openable'])return 'Chest';
  const levels=guideV2ReqList(n).filter(r=>bare(r.Type)==='Level');
  if(levels.length)return levels.map(r=>{const s=publicNode('Skill',r.Data.Component?.Entity);return '<span class="level-line">'+(s?'<a href="'+detailUrl(s)+'" title="'+escape(s.name)+'" aria-label="'+escape(s.name)+'">'+icon(s)+'</a>':'')+'Level '+number(r.Data.Level)+'</span>';}).join('');
  return ({MiningRecipe:'Mining',WoodcuttingRecipe:'Woodcutting',ShopPurchase:'Shop',CombatArea:'Combat area',Dungeon:'Dungeon'})[n.type]||'—';
}
function polishLootSources(refs,item) {
  const html=table(['Source','Level','Chance'],refs.map(r=>{
    const amount=publicQty(r.parent||{});
    const drop=amount!=='1' && item ? '<br>'+itemEntry({...(r.parent || {}),Item:item.id},r.from) : '';
    return [link(publicCanonical(r.from),true)+drop,polishSourceLevel(r.from),publicRefChance(r)];
  }),true);
  return '<div class="loot-sources">'+html+'</div>';
}
function catalogUnique(records, preferItem) {
  const entries = new Map();
  for (const record of records) {
    const canonical = publicCanonical(record);
    const key = canonical.key;
    const previous = entries.get(key);
    if (!previous || record.key === key) entries.set(key, preferItem ? canonical : record);
  }
  return [...entries.values()];
}
