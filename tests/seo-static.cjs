const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const directory = process.argv[2] || 'public';
const read = file => fs.readFileSync(path.join(directory, file), 'utf8');
const home = read('index.html');
assert.match(home, /<main\b[^>]*>\s*[\s\S]*?Welcome to the Melvor 2 Wiki!/i, 'Readable home content must be present in raw HTML');
assert.match(home, /href="money-making-guide\.html"/, 'The guide needs a crawlable link');
const guide = read('money-making-guide.html');
assert.match(guide, /<main\b[^>]*>[\s\S]*?<h1[^>]*>[^<]*Money Making Guide/i);
assert.match(guide, /rel="canonical" href="https:\/\/melvor2wiki\.github\.io\/money-making-guide\.html"/);
const paths = [...read('sitemap.xml').matchAll(/<loc>https:\/\/melvor2wiki\.github\.io\/([^<]*)<\/loc>/g)].map(m => m[1] || 'index.html');
assert(paths.length > 500, 'Include game reference pages as well as guides');
assert.equal(new Set(paths).size, paths.length);
const app = read('app.html');
assert.match(app, /data-wiki-compat="true"/);
assert.match(app, /name="robots" content="noindex, follow"/);
assert(!paths.includes('app.html'));
for (const file of paths) {
  const page = read(file);
  assert.match(page, /<main\b[^>]*>\s*[^<\s]*[\s\S]*?<h1[\s>]/i, file);
  assert(!page.includes('name="robots" content="noindex'), file);
  assert(!/href="#\//.test(page), 'Route hash must not be a standalone link in '+file);
  for (const [, target] of page.matchAll(/href="([a-z0-9][a-z0-9-]*\.html)(?:[#?"][^"]*)?/g)) {
    assert(fs.existsSync(path.join(directory,target)), file+' links to missing '+target);
  }

}
console.log('Verified', paths.length, 'unique static pages.');
