const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const directory = process.argv[2] || 'public';
const read = file => fs.readFileSync(path.join(directory, file), 'utf8');
const appSource = read('app.js');
assert.match(appSource, /<th aria-label="B, difference from A">B<\/th>/);
assert.match(appSource, /Number\.isFinite\(x\)\&\&Number\.isFinite\(y\)\?y-x:null/);
assert.match(appSource, /optTarget\.innerHTML=combatOption\('','All Available'\)/);
assert.doesNotMatch(appSource, /combatOption\('monsters','All available monsters'\)/);
assert.match(appSource, /const entries=optTarget\.value===''\?optEntries:\[optEntries/);
assert.match(appSource, /id="combat-opt-safe"> Idle Safe Only/);
const home = read('index.html');
assert.match(home, /<main\b[^>]*>\s*[\s\S]*?Welcome to the Melvor 2 Wiki!/i, 'Readable home content must be present in raw HTML');
const navRelease = JSON.parse(fs.readFileSync(path.join(__dirname, '../release-manifest.json'), 'utf8'));
const navDataSource = read('data.js');
const navPayload = JSON.parse(JSON.parse(navDataSource.slice(navDataSource.indexOf('=') + 1).trim().replace(/;$/, '')));
const navLabelPattern = (label, version) => new RegExp(label + ':\\s*<a[^>]*>' + version.replaceAll('.', '\\.') + '<\\/a>', 'i');
assert.match(home, navLabelPattern('Wiki data', navPayload.gameVersion), 'Show verified data version');
if (navRelease.latestGameVersion !== navPayload.gameVersion) {
  assert.match(home, navLabelPattern('Latest game', navRelease.latestGameVersion), 'Show official latest game separately from wiki data');
}
assert.match(home, /href="\/money-making-guide\/"/, 'The guide needs a crawlable link');
const guide = read('money-making-guide/index.html');
assert.match(guide, /<main\b[^>]*>[\s\S]*?<h1[^>]*>[^<]*Money Making Guide/i);
assert.match(guide, /rel="canonical" href="https:\/\/melvor2wiki\.github\.io\/money-making-guide\/"/);
const paths = [...read('sitemap.xml').matchAll(/<loc>https:\/\/melvor2wiki\.github\.io\/([^<]*)<\/loc>/g)].map(m => m[1] + 'index.html');
assert(paths.length > 500, 'Include game reference pages as well as guides');
assert.equal(new Set(paths).size, paths.length);
assert(!read('sitemap.xml').includes('.html</loc>'), 'No .html URLs in the sitemap');
const stat=read('stats-and-effects/attack-interval/index.html');
assert.match(stat, /<link rel="canonical" href="https:\/\/melvor2wiki\.github\.io\/stats-and-effects\/attack-interval\/"/);
const view=read('view/index.html');
assert.match(view,/name="robots" content="noindex, follow"/);
const app = read('app/index.html');
assert.match(app, /data-wiki-compat="true"/);
assert.match(app, /name="robots" content="noindex, follow"/);
assert(!paths.includes('app/index.html'));
for (const file of paths) {
  const page = read(file);
  assert.match(page, /<main\b[^>]*>\s*[^<\s]*[\s\S]*?<h1[\s>]/i, file);
  assert(!page.includes('name="robots" content="noindex'), file);
  assert(!/href="#\//.test(page), 'Route hash must not be a standalone link in '+file);
  for (const [, target] of page.matchAll(/href="\/([a-z0-9][a-z0-9-]*\/)(?:[#?"][^"]*)?/g)) {
    assert(fs.existsSync(path.join(directory,target,'index.html')), file+' links to missing '+target);
  }
  if(file!=='index.html'&&!file.startsWith('stats-and-effects/')){
    const older = file.replace('/index.html','.html');
    assert.match(read(older), /data-wiki-destination="\/[^"]+\/"/, older);
  }

}
const staggering=read('attack-staggering-lash/index.html');
const staggeringSources=staggering.match(/<section[^>]*id="attack-users"[\s\S]*?<\/section>/)?.[0] || '';
assert.match(staggeringSources, /href="\/item-staggering-lash-greatsword\/"/, 'Special attack links to its equipment');
assert.match(staggeringSources, /href="\/enemy-wyvern\/"/, 'Special attack links to its monster');
const effect=read('damage-over-time-effect-asphyxiate/index.html');
assert.match(effect, /<h1[^>]*>Asphyxiate<\/h1>/i);
assert.match(effect, /rel="canonical" href="https:\/\/melvor2wiki\.github\.io\/damage-over-time-effect-asphyxiate\/"/);
const files=fs.readdirSync(directory,{recursive:true}).map(String);
for(const file of files.filter(file=>file==='index.html'||file.endsWith('/index.html'))){
  const html=read(file);
  assert(!/href="(?:\/app\/?)?#\//.test(html),file+' must not link to a legacy route');
  assert(!/href="\/view\/\?page=scheda(?:&|")/.test(html),file+' must link directly to each detail');
}
console.log('Verified', paths.length, 'unique indexable pages and scanned all generated routes.');

// Bonfire records are documented, but their shop unlock is hidden in this build.
const bonfireBadge = ' <span class="completion-wip">(NOT IN GAME YET)</span>';
assert(read('skill-firemaking/index.html').includes('Bonfires' + bonfireBadge + '</h2>'),
  'Firemaking must label Bonfires as unavailable');
assert(read('skill-crafting/index.html').includes('Bonfires' + bonfireBadge + '</h3>'),
  'Skill boosters must label Bonfires as unavailable');
const bonfirePages = fs.readdirSync(directory).filter(name=>/^firemaking-bonfire-/.test(name) && fs.statSync(path.join(directory,name)).isDirectory());
assert.equal(bonfirePages.length, 8, 'Keep all eight Bonfire reference pages');
for (const name of bonfirePages) {
  assert(read(name+'/index.html').includes('Bonfire' + bonfireBadge + '</h1>'),
    name + ' must label its Bonfire as unavailable');
}
assert(read('shoppurchase-unlock-bonfire/index.html').includes('Unlock Bonfire' + bonfireBadge + '</h1>'),
  'The hidden shop purchase must be labeled as unavailable');

// Only native active quest registrations may be presented without an unavailable label.
const questCatalog=read('category-quests/index.html');
assert(questCatalog.includes('Side Quests'+bonfireBadge+'</h2>'));
for(const [file,title] of [
  ['quest-the-sealed-grove','The Sealed Grove'],
  ['farming-category-distillery','Distillery'],
  ['shop-category-general-upgrades','General Upgrades'],
  ['quest-category-act-3','Act 3'],
]){
  assert(read(file+'/index.html').includes(title+bonfireBadge+'</h1>'),file+' must label inactive native records');
}
assert(!read('quest-pointy-preparation/index.html').includes('Pointy Preparation'+bonfireBadge));
assert(!read('shoppurchase-copper-axe-head/index.html').includes(bonfireBadge+'</h1>'));

// Sacrificial Anvil is a Smithing mode, not a Shop Purchase.
const anvil = read('sacrificial-anvil/index.html');
assert.match(anvil, /<h1>Sacrificial Anvil<\/h1>/);
assert.match(anvil, /Iridan/);
const unlock = anvil.match(/<h2[^>]*>How to Unlock<\/h2><ol>(.*?)<\/ol>/s)?.[1];
assert(unlock, 'Unlock instructions should be a numbered list directly under its heading');
assert.equal((unlock.match(/<li>/g)||[]).length,2);
assert.match(unlock.replace(/<[^>]+>/g,''), /Astrology Level 45 and either Smithing Level 8 or Attack Level 8\./);
assert.match(unlock, /Activate 4 minor nodes, then select .*?Major 1<\/a>\./);
assert.doesNotMatch(unlock, /class="requirement(?:-or)?"/);
assert.match(anvil, /50[,.]000/);
assert.match(anvil, /750[,.]000/);
const collectables = [...anvil.matchAll(/<td[^>]*>[^<]*<a[^>]*href="\/(item-[^"]+-c)\//g)].map(m=>m[1]);
assert.equal(new Set(collectables).size,20,'All 20 collectables link back to their item pages');
for (const item of collectables) {
  assert.match(read(item+'/index.html'), /href="\/sacrificial-anvil\/"[^>]*>[^<]*(?:<img[^>]*>|<span[^>]*>[^<]*<\/span>)?Sacrificial Anvil<\/a>[\s\S]{0,800}per step/, item);
}
assert.match(read('skill-smithing/index.html'), /href="\/sacrificial-anvil\//);
assert.match(read('astrology-constellation-iridan/index.html'), /href="\/sacrificial-anvil\//);
assert.match(read('item-adamant-platebody-c/index.html'), /href="\/sacrificial-anvil\//);
assert.match(read('sacrificial-anvil-reward-mode-sacrificial-anvil/index.html'), /data-wiki-destination="\/sacrificial-anvil\//);

require('./astral-offerings-source.cjs');
