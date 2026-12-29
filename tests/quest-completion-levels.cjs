const assert = require('node:assert/strict');

module.exports = async function checkQuestCompletionLevels(page, url) {
  await page.goto(url);
  const scope=page.locator('main');
  const row=scope.locator('tr').filter({has:page.locator('td:first-child').getByRole('link',{name:"Fishin' for Trouble",exact:true})});
  await row.waitFor();
  const headings=row.locator('xpath=ancestor::table').locator('th');
  assert.deepEqual(await headings.allTextContents(),['Quest','Requirements','Completion levels','Objectives','Rewards']);
  const cell=row.locator('td').nth(2);
  assert.match(await cell.innerText(),/Required\s+Fishing\s+Level 6/);
  assert.match(await cell.innerText(),/Recommended\s+Smithing\s+Level 6/);
  assert.doesNotMatch(await cell.innerText(),/Combat/,'An enemy combat level is not a player skill requirement');
  assert.equal(await cell.getByRole('link',{name:'Fishing'}).getAttribute('href'),'/skill-fishing/');
  assert(await row.getByText('View objectives').isVisible());
  const starlit=scope.locator('tr').filter({has:page.locator('td:first-child').getByRole('link',{name:'Starlit Sky',exact:true})}).locator('td').nth(2);
  for(const name of ['Climbing','Jumping','Evading']) {
    assert.match(await starlit.innerText(),new RegExp(name+'\\s+Level 20'));
    assert.equal(await starlit.getByRole('link',{name,exact:true}).count(),1);
  }
  assert.match(await starlit.innerText(),/Astrology\s+Level 55/);
  const side=scope.locator('section').filter({has:page.getByRole('heading',{name:'Side Quests (NOT IN GAME YET)',exact:true})});
  assert.equal(await side.locator('tbody tr').count(),10);
  assert.equal(await scope.locator('#quests-act1 tbody tr,#quests-act2 tbody tr').count(),17);
  assert.match(await side.locator('.table-shared').innerText(),/Completion levels:\s+Not listed/);
  assert.match(await scope.innerText(),/separate from the requirements to start a quest/i);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Quest tables must not expand the page horizontally');
};
