const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const directory=process.argv[2]||'public';
for(const [name,band] of [['simple','1–79'],['charitable','80–99']]) {
  const file=path.join(directory,'item-'+name+'-gift-of-ceedyr','index.html');
  const html=fs.readFileSync(file,'utf8');
  const section=html.match(/<section\b[^>]*id="sources"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert(section,name+' gift must have Item Sources');
  assert.match(section,/<h2>Item Sources<\/h2>/);
  assert.match(section,/<h3 id="astral-offerings">Astral Offerings<\/h3>/);
  assert.match(section,/href="\/skill-beastcrafting\/"/);
  assert.match(section,/href="\/astrology-constellation-ceedyr\/"/);
  assert.match(section,/Major 4<\/a>/);
  const plain=section.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
  assert.match(plain,/Astrology Level 35 and either Hunting Level 8 or Beastcrafting Level 8/);
  assert.match(plain,/Activate 4 minor nodes, then select Major 4/);
  assert.match(section,/Beast Weapons/);assert.match(section,/Beast Armour/);
  assert(section.includes(band),name+' gift has the documented recipe level band');
  assert.match(section,/required level, not your current Beastcrafting level/);
  assert.match(section,/successful eligible craft/);
  assert.match(html,/data-jump="astral-offerings"/);
  assert.match(html,/<dt>Source<\/dt><dd>[\s\S]*?href="\/skill-beastcrafting\/"/);
}
const unrelated=fs.readFileSync(path.join(directory,'item-copper-ore','index.html'),'utf8');
assert.doesNotMatch(unrelated,/id="astral-offerings"/);
console.log('PASS both Ceedyr gifts have Astral Offerings sources; unrelated item unchanged.');
