const assert = require('node:assert/strict');

module.exports = async function checkSmithingSupplyQuantities(browser, base) {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try {
    await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
    await page.goto(base+'training-smithing/');
    const section=page.locator('#training-plan-result');
    const range=text=>section.locator('tbody tr').filter({has:page.getByRole('cell',{name:text,exact:true})});
    await range('1 → 2').getByRole('link',{name:'Stone',exact:true}).waitFor();
    assert.match(await range('1 → 2').locator('td').last().innerText(),/28\s*×\s*Stone/);
    const copper=await range('5 → 10').locator('td').last().innerText();
    const ore=copper.match(/(\d+)\s*×\s*Copper Ore/);
    const bars=copper.match(/(\d+)\s*×\s*Copper Bar/);
    assert.deepEqual([ore?.[1],bars?.[1]],['70','70'],'Show raw ore and its intermediate bars separately');
    assert.match(await page.locator('main').innerText(),/Stock and preservation are not deducted/);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No viewport overflow');
    await page.waitForFunction(()=>typeof trainingPlan==='function');
    const manual=page.locator('[data-training-extra]');
    if(!await manual.evaluate(d=>d.open))await manual.locator('summary').click();
    await page.getByLabel('Extra XP bonus (%)').fill('100');
    await page.waitForFunction(()=>/14\s*×/.test(document.querySelector('#training-plan-result tbody tr td:last-child')?.textContent||''),null,{timeout:5000});
    assert.equal(await section.locator('table').count(),1);
  } finally { await page.close(); }
};
