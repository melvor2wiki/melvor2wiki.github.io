/* Compile the same fresh-character route that the browser uses. */
'use strict';
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

(async () => {
  const output = process.argv[2];
  if (!output) throw new Error('Provide an output JSON path.');
  const port = process.env.PORT || 18889;
  const url = 'http://127.0.0.1:' + port + '/';
  const server = spawn('python3', ['-m', 'http.server', port, '--bind', '127.0.0.1', '--directory', 'public'], {stdio:'ignore'});
  let browser;
  try {
    for (let i=0;;i++) {
      if ((await fetch(url).catch(() => null))?.ok) break;
      if (i===100) throw new Error('Local HTTP server did not start');
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {});
    const tab = await browser.newPage();
    await tab.route('**/*', req => req.request().url().startsWith(url) ? req.continue() : req.abort());
    await tab.goto(url, {waitUntil:'domcontentloaded'});
    await tab.waitForFunction(() => typeof completionRoutePlan === 'function' && typeof publicNode === 'function');
    const priorityOverride=process.env.COMPLETION_PRIORITY || null;
    const serialized = await tab.evaluate(priorityOverride => {
      const priority = priorityOverride || (typeof completionPublishedPriority === 'string' ? completionPublishedPriority : 'armour-focus');
      const plan = completionRoutePlan(null,null,()=>false,priority);
      let result;
      do { result=plan.next(); } while(!result.done);
      if (!result.value.steps.length) throw Error('Empty route');
      if (result.value.steps.some(row=>row.node?.type==='ShopPurchase'&&!activeShopPurchase(row.node)))
        throw Error('Route contains a retired purchase');
      return JSON.stringify({build:payload.build,route:result.value}, (_,value) =>
        value?.key && byKey.get(value.key)===value ? {$node:value.key} : value);
    }, priorityOverride);
    await fs.writeFile(output, serialized);
    const {build,route} = JSON.parse(serialized);
    console.log(build, route.priority, route.steps.length, 'steps;', route.unknown, 'unmodeled times');
  } finally {
    await browser?.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
