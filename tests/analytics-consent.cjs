const {readFileSync}=require('node:fs');const vm=require('node:vm');const assert=require('node:assert/strict');
const js=readFileSync('overrides/analytics.js','utf8');
const key='wiki-analytics-preference-v1', legacy='wiki-traffic-last-page', detail='wiki-analytics-session-v1';
const setup=({mode,gpc=false,dnt=false,expired=false}={})=>{
 const posts=[], writes=[], listeners={}, clicks=[];
 let now=Date.now(); let page='#/'; const loc=new URL('https://melvor2wiki.github.io/#/'); let seq=0;
 const storage=(id,initial={})=>{let m=new Map(Object.entries(initial));return {
  getItem:k=>m.get(k),setItem:(k,v)=>{writes.push([id,k]);m.set(k,v)},removeItem:k=>m.delete(k)}};
 const ls=storage('localStorage',mode?{[key]:JSON.stringify({mode,expires:now+(expired?-1:60000),visitor:mode==='allow'?'old-identifier':undefined})}:{});
 const ss=storage('sessionStorage',mode&&mode!=='allow'?{[legacy]:JSON.stringify(now-1000)}:{});
 const w={WIKI_CONFIG:{analytics:{url:'https://test.invalid/rest/v1/rpc/record_wiki_pageview',publishableKey:'dummy'}},localStorage:ls,sessionStorage:ss,addEventListener:(k,f)=>listeners[k]=f};
 let child={hidden:true,setAttribute(){}};let p={setAttribute(){},addEventListener:(kind,f)=>clicks.push(f),querySelector:()=>child};
 let doc={visibilityState:'visible',body:{append(){}},querySelector:()=>clicks.length?p:null,createElement:()=>p,addEventListener:(k,f)=>listeners['doc:'+k]=f};
 class Clock extends Date{static now(){return now}}
 vm.runInNewContext(js,{window:w,document:doc,location:loc,
   navigator:{globalPrivacyControl:gpc,doNotTrack:dnt?'1':'0',userAgent:'Chrome'},URL,URLSearchParams,Date:Clock,crypto:{randomUUID:()=>String(++seq)},
   fetch:(url,opt)=>{posts.push({url,credentials:opt.credentials,body:JSON.parse(opt.body)});return Promise.resolve()},
   byKey:new Map(),byType:new Map(),payload:{guides:{skills:{}}},wikiPageHash:()=>page,setInterval:()=>{}});
 return {posts,writes,ss,ls,choose:choice=>clicks[0]({target:{closest:s=>s==='[data-analytics-options]'?null:{dataset:{choice}}}}),
  nav:h=>{page=h;loc.hash=h;(listeners['wiki:navigate']||listeners.hashchange)?.()},hide:()=>listeners.pagehide?.(),expire:()=>now+=1000*60*60*24*91,
  remoteDecline:()=>{const newValue=JSON.stringify({mode:'decline',expires:now+60000});ls.setItem(key,newValue);listeners.storage?.({key,newValue,storageArea:ls});}};
};
const basic=(x,paths)=>{assert.deepEqual(x.posts.map(p=>p.body.page_key),paths);assert.ok(x.posts.every(p=>!p.body.visitor_token&&!p.body.session_token&&p.credentials==='omit'&&!JSON.stringify(p).includes('DEMO_MARKER')))};
let x=setup(); x.nav('#/cerca?q=DEMO_MARKER');x.hide();assert.equal(x.posts.length,0,'no analytics before deciding');assert.equal(x.writes.length,0,'no analytics page storage before deciding');
x.choose('decline');x.nav('#/save?save=DEMO_MARKER');assert.equal(x.posts.length,0); assert.equal(x.ss.getItem(legacy),undefined);
let old=setup({mode:'decline'});old.nav('#/save');assert.equal(old.posts.length,0);assert.equal(old.ss.getItem(legacy),undefined);
let c=setup();c.choose('counts');c.nav('#/save?save=DEMO_MARKER');c.nav('#/cerca?q=DEMO_MARKER');basic(c,['/','save','search']);assert.equal(c.ss.getItem(detail),undefined);
let y=setup();y.choose('allow');assert.equal(y.posts.length,1);assert.ok(y.posts[0].body.visitor_token&&y.posts[0].body.session_token);
y.choose('counts');y.nav('#/save');assert.ok(!y.posts.at(-1).body.visitor_token);assert.equal(y.ss.getItem(detail),undefined);
y.choose('decline');y.nav('#/completion');y.hide();assert.equal(y.posts.length,2,'no new events after revocation');
let t=setup({mode:'allow'});t.remoteDecline();t.nav('#/completion');t.hide();assert.equal(t.posts.length,1,'revocation disables other open tabs');
let e=setup({mode:'allow'});e.expire();e.nav('#/save');e.hide();assert.equal(e.posts.length,1,'expired consent stops requests');
assert.deepEqual(setup({mode:'allow',gpc:true}).posts,[]);assert.deepEqual(setup({mode:'allow',dnt:true}).posts,[]);
console.log('Analytics consent: all checks passed');
