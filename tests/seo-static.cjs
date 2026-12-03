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
console.log('Verified', paths.length, 'unique static pages.');
