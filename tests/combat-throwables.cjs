const assert=require('node:assert/strict');
module.exports=async (page,base)=>{
  await page.goto(base+'#/combat-simulator');
  await page.locator('#combat-planner').waitFor();
  const setup=page.locator('.combat-setup');
  await setup.locator('[data-levels-value]').fill('70');
  const select=(slot,id)=>setup.locator('select[name="'+slot+'"]').selectOption(id?'MelvorBase:'+id:'',{force:true});
  const ammoWarning=setup.locator('.combat-key-stats');
  await select('Weapon','Mithril2HThrowHammer');
  assert.doesNotMatch(await ammoWarning.textContent(),/Equip the ammunition/);
  const selectedAmmo=await page.evaluate(()=>{
    const weapon=publicNode('Item','Mithril2HThrowHammer');
    const stance=publicNode('AttackStance',publicNode('WeaponType',weapon.data.Capabilities['MelvorBase:Weapon'].Type).data.Stances[0]);
    const slots=new Map([['MelvorBase:Weapon',weapon]]);
    const levels=Object.fromEntries(['Attack','Strength','Defence','Hitpoints','Ranged','Magic','Prayer','Slayer'].map(s=>[s,70]));
    const model=combatPlannerBuild({weapon,stance,slots,equipment:[weapon],levels});
    return {invalid:model.invalid,ammo:model.ammo?.id,cost:combatSupplyCostPerAttack(model),price:moneyQuote(weapon.id)};
  });
  assert.deepEqual(selectedAmmo.invalid,[]);
  assert.equal(selectedAmmo.ammo,'MelvorBase:Mithril2HThrowHammer');
  assert.equal(selectedAmmo.cost,selectedAmmo.price);
  await page.locator('input[name=hours]').fill('1');
  await page.locator('.combat-primary').click();
  await page.locator('#combat-results tbody tr,#combat-target-detail table tbody tr').first().waitFor({timeout:25000});
  await select('Weapon','OakBoomerang');
  assert.equal(await ammoWarning.isVisible(),false);
  const ordinary=await page.evaluate(()=>byType.get('Item').find(n=>{
    const c=n.data.Capabilities?.['MelvorBase:Weapon'];return c?.RequiredAmmoType==='MelvorBase:Arrows'&&!(n.data.Capabilities['MelvorBase:Equipment'].OccupiesSlots||[]).includes('MelvorBase:Ammo');
  })?.id);
  assert.ok(ordinary);
  await select('Weapon',ordinary.split(':')[1]);
  assert.match(await ammoWarning.textContent(),/Equip the ammunition/);
  await select('Ammo','CopperArrows');
  assert.doesNotMatch(await ammoWarning.textContent(),/Equip the ammunition/);
  await select('Weapon','Mithril2HThrowHammer');
  assert.equal(await setup.locator('select[name=Ammo]').inputValue(),'');
  assert.equal(await ammoWarning.isVisible(),false);
};
