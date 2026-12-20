const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
const port=process.env.SAVE_MODE_PORT||18981,base='http://127.0.0.1:'+port;
const server=spawn('python3',['-m','http.server',port,'--bind','127.0.0.1','--directory','public'],{stdio:'ignore'});
(async()=>{
 let b;
 try{
  for(let i=0;;i++){
   try{if((await fetch(base)).ok)break;}catch{}
   if(i===50)throw Error('Server did not start');
   await new Promise(r=>setTimeout(r,100));
  }
  b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const p=await b.newPage({viewport:{width:390,height:844}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base+'/pet-caramel/');
  const calc=p.locator('#drop-calculator'), xp=calc.locator('[name=xp]');
  const save=calc.getByRole('radio',{name:'Save',exact:true}), manual=calc.getByRole('radio',{name:'Manual',exact:true});
  assert(await save.isChecked());
  assert.equal(await xp.isVisible(),false);
  await manual.check();
  assert.equal(await xp.isEnabled(),true);
  await xp.fill('500');
  await calc.locator('.drop-estimate-odds strong').waitFor();
  await save.check();
  assert.equal(await xp.isDisabled(),true);
  assert.equal(await calc.locator('.drop-estimate-odds strong').count(),0);
  assert.match(await calc.locator('.drop-estimate-odds').innerText(),/Import a save/);
  await manual.check();
  assert.equal(await xp.inputValue(),'500');
  await p.goto(base+'/can-i-idle/');
  const idleManual=p.locator('[data-idle-manual] > summary'), idleSave=p.locator('[data-idle-save] > summary');
  const hp=p.locator('#idle-profile [name=hp]');
  assert.equal(await hp.isDisabled(),true);
  await idleManual.click();
  await hp.fill('2000');
  await p.waitForFunction(()=>document.querySelector('#idle-threshold')?.textContent?.includes('Auto Eat triggers at'));
  await idleSave.click();
  await p.getByText('Import a save to calculate your setup, or select Manual.',{exact:true}).waitFor();
  assert.equal(await hp.isDisabled(),true);
  await idleManual.click();
  assert.equal(await hp.inputValue(),'2000');
  const saved=await p.evaluate(()=>{
    const target=document.querySelector('#idle-profile');
    const original=wikiLocalSaveState().record;
    const synthetic={player:'Fixture',ticks:0n,skills:new Map()};
    window.__restoreIdleTest=()=>wikiLocalSaveAccept(original||null);
    window.combatOwnedContext=()=>({tier:1});
    window.dropSavedCombatBuild=()=>({hp:1000,style:'Melee',armour:120,threshold:.2,eatLimit:.9,heal:60,
      protection:()=>120,defenceMod:0,resistance:0,max:66,invalid:[],safetyUnknown:new Set(),input:{}});
    wikiLocalSaveAccept({save:synthetic});
    return target.isConnected;
  });
  assert.equal(saved,true);
  await p.getByText('Auto Eat triggers at 200 HP.',{exact:true}).waitFor();
  assert.equal(await hp.isDisabled(),true);
  assert.equal(await hp.inputValue(),'2000','Do not overwrite manual setup with imported stats');
  await p.evaluate(()=>window.__restoreIdleTest());
  assert.equal(await hp.isDisabled(),true);
  await p.getByText('Import a save to calculate your setup, or select Manual.',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('XP and idle stats cannot leak from Manual into Save; unused values remain editable in Manual.');
 } finally{if(b)await b.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
