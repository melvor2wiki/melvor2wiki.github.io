/* Generate crawlable HTML with the original wiki renderer, not a second copy of its content. */
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { chromium } = require('playwright');
const output = path.resolve(process.argv[2] || 'public');
const preview = process.argv.includes('--preview');
const origin = 'https://melvor2wiki.github.io/';
const index = path.join(output, 'index.html');
const shell = fs.readFileSync(index, 'utf8');
if (!shell.includes('<main id="main"></main>')) throw Error('Run python3 build.py before prerendering.');
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const digest = s => crypto.createHash('sha256').update(s).digest('hex').slice(0,12);
const slug = s => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,72) || 'entry';
const personalRoute = '#/money?view=personal';
const personalFile = 'money-making-guide/personal.html';
const tools = {
  money:'money-making-guide', 'combat-simulator':'combat-simulator', idle:'can-i-idle', save:'save-analyzer',
  'save-luck':'how-lucky-are-you',completion:'completion-guide',guides:'skill-training-guides',
  'stats-effects':'stats-and-effects',pets:'pets',patch:'patch-notes',esperienza:'xp-table',privacy:'privacy',famiglie:'game-data-index'
};
// Only known public route parameters may leave the browser. Search text,
// personal calculations and previously shared save cards stay in history state.
const publicRouteKeys={
  categoria:['id','categoria','categoria2','category','tipo','pagina','ordine','direzione'],
  famiglia:['id','categoria','categoria2','category','tipo','pagina','ordine','direzione'],
  scheda:['id'],record:['id'],guide:['id'],'stats-effects':['id'],
  money:['id','view','level','seconds','cost','skill','group','pagina','ordine','direzione'],
  idle:['group','target','show'],save:['view','section'],completion:[],
  'combat-simulator':[],'combat-planner':[], 'save-luck':[],
};
function wikiDestination(links, hash, allowed) {
  if (!hash.startsWith('#/')) return Object.hasOwn(links,hash) ? {href:links[hash]} : null;
  if (Object.hasOwn(links,hash)) return {href:links[hash]};
  const mark=hash.indexOf('?'), screen=hash.slice(2,mark===-1?undefined:mark);
  if (!/^[a-z][a-z-]{0,40}$/.test(screen)) return {href:'/',local:hash};
  const query=new URLSearchParams(mark===-1?'':hash.slice(mark+1));
  query.sort();
  const normalized='#/'+screen+(query.size?'?'+query:'');
  if (Object.hasOwn(links,normalized)) return {href:links[normalized]};
  const keys=Object.hasOwn(allowed,screen)?allowed[screen]:[];
  const output=new URLSearchParams({page:screen});
  for (const [key,value] of query) {
    if (!keys.includes(key)||value.length>240||/[\r\n]/.test(value)) return {href:'/view/?'+output,local:hash};
  }
  for(const [key,value] of query)output.append(key,value);
  return {href:'/view/?'+output};
}
const flat = s => s.replace(/\s+/g,' ').trim();
const write = (p,s) => {
  const file=path.join(output,p);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,s);
};
const cleanPath = file => file==='index.html' ? '/' : '/'+file.replace(/\.html$/,'/');
async function run(){
  const server = http.createServer((req,res)=>{
    const filename = new URL(req.url,'http://localhost').pathname.slice(1) || 'index.html';
    if (!/^[\w./-]+$/.test(filename)||filename.split('/').includes('..')) return res.writeHead(404).end();
    const file = path.join(output,filename);
    if (!fs.existsSync(file)||!fs.statSync(file).isFile()) return res.writeHead(404).end();
    const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.wasm':'application/wasm'};
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {});
    const base = 'http://127.0.0.1:'+server.address().port+'/';
    const page=await browser.newPage({serviceWorkers:'block'});
    await page.route('**/*',r=>r.request().url().startsWith(base) && r.request().resourceType()!=='image'?r.continue():r.abort());
    await page.goto(base,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>typeof all!=='undefined' && !!document.querySelector('#main h1'));
    const catalog=await page.evaluate(()=>{
      const specs=[...groups.filter(([id])=>id!=='pets').map(([id])=>[route('categoria',{id}),'category-'+id])];
      for(const node of all){
        if(!publicLinkable(node)||publicCanonical(node)!==node) continue;
        if(!/^(Item|Skill|Enemy|CombatArea|Dungeon|Quest|Pet|ShopPurchase|ItemUpgrade|MagicSpell|Imbuement|Prayer|SpellBook)$/.test(node.type)) continue;
        specs.push([detailUrl(node), node.type+'-'+node.name]);
        if(node.type==='Skill') specs.push([route('guide',{id:bare(node.id)}),'training-'+bare(node.id)]);
      }
      for(const id of combatStatsEffectsIndex().keys())
        specs.push([route('stats-effects',{id}),'@stat:'+id]);
      return specs;
    });
    const requested=[['#',''],...Object.entries(tools).map(([route,name])=>['#/'+route,name]),...catalog,[personalRoute,'personal']];
    const seen=new Set(), files=new Set(['index.html','app.html']), descriptors=[];
    for(const [hash,label] of requested){
      if(seen.has(hash))continue; seen.add(hash);
      let file=hash===personalRoute?personalFile:label.startsWith('@stat:')?'stats-and-effects/'+slug(label.slice(6).replace(/([a-z0-9])([A-Z])/g,'$1-$2'))+'.html':label?slug(label)+'.html':'index.html';
      if(label&&files.has(file)) file=slug(label)+'-'+digest(hash)+'.html';
      if(label&&files.has(file))throw Error('Duplicate output '+file);
      files.add(file); descriptors.push({hash,file});
    }
    const collected=[];
    for(let i=0;i<descriptors.length;i+=25){
      const records=await page.evaluate(async batch=>{
        const out=[];
        for(const row of batch){
          history.replaceState(null,'',row.hash);
          try { render(); } catch (e) { throw Error(row.hash+': '+e.stack); }
          await Promise.resolve();
          const title=main.querySelector('h1')?.textContent?.trim();
          if(!title) throw Error('No heading for '+row.hash);
          const copy=main.cloneNode(true);
          copy.querySelectorAll('.article-tabs').forEach(el=>el.remove());
          // A static snapshot cannot know whether this browser has a local save.
          copy.querySelector('[data-personal-money]')?.replaceChildren();
          const savedStatus=copy.querySelector('[data-save-overview-info]');
          if(savedStatus){
            savedStatus.textContent='';
            savedStatus.parentElement.setAttribute('data-save-restoring','');
          }
          copy.querySelector('.save-import-footer')?.setAttribute('data-save-restoring','');

          const paragraphs=[...copy.querySelectorAll('p')].map(p=>p.textContent).filter(p=>p.trim().length>85);
          const flags={};
          if(row.hash==='#') flags.navigation=nav.innerHTML;
          out.push({...row,title,article:copy.innerHTML,description:paragraphs[0]||title+' in Melvor Idle 2: browse related game data, requirements and guides.',...flags});
        }
        return out;
      },descriptors.slice(i,i+25));
      collected.push(...records);
      if (i % 250 === 0) console.log('Rendered', i + records.length, 'of', descriptors.length);
    }
    const links=Object.fromEntries(collected.map(({hash,file})=>[hash,cleanPath(file)]));
    // Earlier simulator bookmarks use the old route name.
    links['#/combat-planner']=links['#/combat-simulator'];
    links['#/categoria?id=pets']=links['#/pets'];
    links['#/famiglia?id=Pet']=links['#/pets'];
    links['#/famiglia?id=Enemy']=links['#/categoria?id=enemies'];
    const normalizeLinks = (s,pathname) => s.replace(/(\bhref=")(#[^"]*)"/g,(_,attr,hash)=>{
      const decoded=hash.replaceAll('&amp;','&');
      const dest=wikiDestination(links,decoded,publicRouteKeys);
      if(!dest)return attr+esc(decoded)+'"';
      return attr+esc(dest.href)+'"'+(dest.local?' data-wiki-local-route="'+esc(dest.local)+'"':'');
    });
    const appFile=path.join(output,'app.js');
    let app=fs.readFileSync(appFile,'utf8');
    // The existing renderers consume route keys; the address bar does not.
    const appRouter = `const wikiToolRoutes=new Map([["/money-making-guide/","#/money"],["/money-making-guide/personal/","#/money?view=personal"],["/combat-simulator/","#/combat-simulator"],["/save-analyzer/","#/save"],["/can-i-idle/","#/idle"],["/how-lucky-are-you/","#/save-luck"]]);
function wikiViewRoute(url) {
  if(url.pathname!=='/view/'&&url.pathname!=='/view') return '';
  const params=new URLSearchParams(url.search);const screen=params.get('page');
  if(!screen||!/^[a-z][a-z-]{0,40}$/.test(screen))return '';
  params.delete('page');
  for(const key of [...params.keys()])if(/^utm_/.test(key)||key==='gclid'||key==='fbclid')params.delete(key);
  return '#/'+screen+(params.size?'?'+params:'');
}
const wikiPageHash=()=>location.hash.startsWith('#/')?location.hash:
  (history.state?.wikiLocalRoute||wikiViewRoute(location)||wikiToolRoutes.get(location.pathname)||document.documentElement.dataset.wikiRoute||'');
const wikiGo=(route,replace=false,redraw=true)=>{
  if(window.wikiCleanNavigate)window.wikiCleanNavigate(route,replace,redraw);
};
let wikiPreserveScroll=false;
`;
    app=app.replace('"use strict";','"use strict";\n'+appRouter);
    if (!app.includes('location.hash.slice(2).split')) throw Error('Unexpected router source');
    app=app.replaceAll('location.hash.slice(2).split','wikiPageHash().slice(2).split')
      .replaceAll("location.hash||'#'","wikiPageHash()||'#'")
      .replace('!location.hash || location.hash === "#"','!wikiPageHash()')
      .replace(/location\.hash\s*=\s*((?:route|url)\([^;\n]*\));/g,'wikiGo($1);')
      .replace("if (form.isConnected && location.hash !== nextHash) history.replaceState(history.state, '', nextHash);",
        "if (form.isConnected && wikiPageHash() !== nextHash) wikiGo(nextHash,true,false);")
      .replace("window.addEventListener('hashchange',pageView);",
        "window.addEventListener('hashchange',pageView); window.addEventListener('wiki:navigate',pageView);");
    if(!app.includes('window.scrollTo(0, 0);')) throw Error('Unexpected wiki scroll handler');
    app=app.replace('window.scrollTo(0, 0);','if (!wikiPreserveScroll) window.scrollTo(0, 0);');
    write('app.js',app);
    const runtime = `'use strict';
(() => {
  const links=${JSON.stringify(links)}, keys=${JSON.stringify(publicRouteKeys)};
  const destination=${wikiDestination.toString()};
  const reverse=new Map();
  for(const [route,path] of Object.entries(links))if(!reverse.has(path))reverse.set(path,route);
  const syncMeta=()=>{
    const pathname=location.pathname;
    const privateView=pathname==='/view/'||pathname==='/app/'||
      ['/money-making-guide/personal/','/save-analyzer/','/how-lucky-are-you/','/privacy/'].includes(pathname);
    let entry=document.querySelector('meta[name="robots"]');
    if(${JSON.stringify(preview)}||privateView){
      if(!entry){entry=document.createElement('meta');entry.name='robots';document.head.append(entry);}
      entry.content=${JSON.stringify(preview)}?'noindex, nofollow':'noindex, follow';
    }else entry?.remove();
    let canonical=document.querySelector('link[rel="canonical"]');
    if(pathname==='/view/'||pathname==='/app/')canonical?.remove();
    else {
      if(!canonical){canonical=document.createElement('link');canonical.rel='canonical';document.head.append(canonical);}
      canonical.href=new URL(pathname,${JSON.stringify(origin)});
    }
  };
  const moneyPath = path => path==='/money-making-guide/' || path==='/money-making-guide/personal/';
  let previousPath=location.pathname, lastView=wikiPageHash();
  const redraw=(oldPath,focus)=>{
    wikiPreserveScroll=moneyPath(oldPath)&&moneyPath(location.pathname);
    try { render(); } finally { wikiPreserveScroll=false; }
    if(focus) document.querySelector('nav[aria-label="Money making views"] [aria-current="page"]')?.focus({preventScroll:true});
    window.dispatchEvent(new Event('wiki:navigate'));
  };
  const navigate=(route,replace=false,redrawNow=true,focus=false,keepCampaign=false)=>{
    const dest=destination(links,route,keys);
    if(!dest)return;
    const url=new URL(dest.href,location.origin);
    if(keepCampaign){
      for(const [key,value] of new URLSearchParams(location.search))
        if(/^utm_/.test(key)||key==='gclid'||key==='fbclid')url.searchParams.set(key,value);
    }
    const before=location.pathname;
    const state=replace?{...history.state}:{};
    // Keep the exact internal route on this history entry without broadcasting it.
    state.wikiLocalRoute=route==='#'?'':route;
    if(url.href!==location.href||wikiPageHash()!==route)
      history[replace?'replaceState':'pushState'](state,'',url);
    previousPath=location.pathname;
    lastView=wikiPageHash();
    syncMeta();
    if(redrawNow)redraw(before,focus);
  };
  window.wikiCleanNavigate=navigate;
  const stripAnchor = () => {
    if (!location.href.includes('#')) return;
    if (location.hash.startsWith('#/')) {
      // The app already rendered the old route; change its address, not the document.
      navigate(location.hash,true,false,false,true);
    } else {
      if(location.hash.length>1){
        try{document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();}catch{}
      }
      history.replaceState(history.state,'',location.pathname+location.search);
    }
  };
  stripAnchor();
  syncMeta();
  window.addEventListener('hashchange',stripAnchor);

  const rewrite=root=>{
    if(!(root instanceof Element))return;
    const anchors=[...root.querySelectorAll('a[href^="#"]')];
    if(root.matches('a[href^="#"]'))anchors.push(root);
    for(const a of anchors){
      const hash=a.getAttribute('href'),dest=destination(links,hash,keys);
      if(dest){
        a.setAttribute('href',dest.href);
        if(dest.local)a.dataset.wikiLocalRoute=dest.local;
      }else if(hash.length>1){
        a.dataset.wikiSection=hash.slice(1);
        a.setAttribute('href',location.pathname+location.search);
      }
    }
  };
  document.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const a=event.target.closest('a[href]');
    if(!a||a.origin!==location.origin||a.target||a.hasAttribute('download'))return;
    let section=a.dataset.wikiSection;
    if(!section&&a.hash&&!a.hash.startsWith('#/')&&a.pathname===location.pathname)section=a.hash.slice(1);
    if(section){
      let id;try{id=decodeURIComponent(section);}catch{return;}
      const target=document.getElementById(id);
      if(target){event.preventDefault();target.scrollIntoView();}
      return;
    }
    const local=a.dataset.wikiLocalRoute, view=wikiViewRoute(a);
    const route=local||view||(wikiToolRoutes.has(a.pathname)&&!a.search?reverse.get(a.pathname):'');
    if(!route)return;
    event.preventDefault();
    if(route===wikiPageHash())return;
    navigate(route,false,true,!!a.closest('nav[aria-label="Money making views"]'));
  });
  window.addEventListener('popstate',()=>{
    const now=wikiPageHash();
    if(now===lastView&&location.pathname===previousPath)return;
    const before=previousPath;previousPath=location.pathname;lastView=now;
    if(!location.hash.startsWith('#/')){syncMeta();redraw(before,false);}
  });
  rewrite(document.body);
  new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(rewrite)))
    .observe(document.body,{childList:true,subtree:true});
})();
`;
    write('wiki-clean-links.js',runtime);
    const redirect = "'use strict';\nconst next = new URL(document.documentElement.dataset.wikiDestination, location.origin);\nnext.search = location.search;\nnext.hash = location.hash;\nif (next.origin === location.origin) location.replace(next.href);\n";
    write('wiki-url-redirect.js',redirect);
    const alias = (file,pathname,title,indexable) => write(file,
      '<!doctype html><html lang="en" data-wiki-destination="'+esc(pathname)+'"><head><meta charset="utf-8">'+
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; base-uri \'none\'">'+
      '<meta name="viewport" content="width=device-width, initial-scale=1">'+
      '<title>'+esc(title)+'</title>'+
      '<link rel="canonical" href="'+esc(new URL(pathname,origin).href)+'">'+
      (preview||!indexable?'<meta name="robots" content="noindex, follow">':'')+
      '<script src="/wiki-url-redirect.js?v='+digest(redirect)+'"></script>'+
      '<noscript><meta http-equiv="refresh" content="0; url='+esc(pathname)+'"></noscript>'+
      '</head><body><p>This page has moved. <a href="'+esc(pathname)+'">'+esc(title)+'</a></p></body></html>\n');
    // Keep browser assets rooted at the origin while articles live in directories.
    const articleBase = html => html.replace("base-uri 'none'","base-uri 'self'")
      .replace('  <meta name="referrer"', '  <base href="/">\n  <meta name="referrer"');
    const sitemap=[];
    let template=shell.replace(/app\.js\?v=[a-f0-9]+/,'app.js?v='+digest(app))
      .replace('</body>', '<script src="wiki-clean-links.js?v='+digest(runtime)+'"></script>\n</body>');
    if(preview) {
      template=template.replace(/\s*<meta name="google-adsense-account"[^>]+>/,'')
        .replace('</head>','  <meta name="robots" content="noindex, nofollow">\n</head>')
        .replace(/connect-src 'self' https:\/\/[^;]+/,"connect-src 'self'")
        .replace(/config\.js\?v=[a-f0-9]+/,'preview-config.js');
      write('preview-config.js','window.WIKI_CONFIG = {};\n');
      fs.rmSync(path.join(output,'config.js'));
      for(const filename of fs.readdirSync(output))if(/^google[a-f0-9]+\.html$/.test(filename))fs.rmSync(path.join(output,filename));
    }
    for(const page of collected){
      const isHome=page.file==='index.html', pathname=cleanPath(page.file), url=new URL(pathname,origin).href;
      const isPersonal=page.hash===personalRoute;
      const title=isHome?'Melvor 2 Wiki':(isPersonal?'Best for My Save | ':'')+page.title+' | Melvor 2 Wiki';
      // Account-dependent tools remain interactive, not stand-alone search landing pages.
      const indexable=!isPersonal&&!['save-analyzer.html','how-lucky-are-you.html','privacy.html'].includes(page.file);
      const html=articleBase(template)
        .replace('<html lang="en">',()=>'<html lang="en"'+(isHome?'':' data-wiki-route="'+esc(page.hash)+'"')+'>')
        .replace('<main id="main"></main>',()=>'<main id="main">'+normalizeLinks(page.article,pathname)+'</main>')
        .replace('id="brand-icon"></span>','id="brand-icon"><img alt="" src="favicon.png"></span>')
        .replace('id="wiki-logo-icon"></span>','id="wiki-logo-icon"><img alt="" src="favicon.png"></span>')
        .replace('<nav id="nav" aria-label="Database Categories"></nav>',()=>'<nav id="nav" aria-label="Database Categories">'+normalizeLinks(page.navigation||'',pathname)+'</nav>')
        .replace('<title>Melvor 2 Wiki</title>',()=>'<title>'+esc(title)+'</title>')
        .replace(/(<meta name="description" content=")[^"]+/,(_,head)=>head+esc(flat(page.description).slice(0,165)))
        .replace(/(<link rel="canonical" href=")[^"]+/,(_,head)=>head+url)
        .replace(/(<meta property="og:url" content=")[^"]+/,(_,head)=>head+url)
        .replace(/(<meta property="og:title" content=")[^"]+/,(_,head)=>head+esc(title))
        .replace('</head>',()=>!indexable&&!preview?'<meta name="robots" content="noindex, follow">\n</head>':'</head>');
      write(pathname.slice(1)+'index.html',normalizeLinks(html,pathname));
      if(!isHome&&!isPersonal&&!page.file.startsWith('stats-and-effects/')) alias(page.file,pathname,title,indexable);
      if(indexable)sitemap.push(url);
    }
    const legacyShell = articleBase(template)
      .replace('<html lang="en">','<html lang="en" data-wiki-compat="true">')
      .replace('<link rel="canonical" href="'+origin+'">','')
      .replace('<main id="main"></main>', '<main id="main"><noscript><p>This interactive view needs JavaScript. <a href="./">Read the wiki home and guides instead.</a></p></noscript></main>')
      .replace('</head>',()=>preview?'</head>':'<meta name="robots" content="noindex, follow">\n</head>');
    write('app/index.html',normalizeLinks(legacyShell,'/app/'));
    write('view/index.html',normalizeLinks(legacyShell,'/view/'));
    alias('app.html','/app/','Interactive Melvor 2 Wiki',false);
    write('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+sitemap.map(url=>'  <url><loc>'+esc(url)+'</loc></url>').join('\n')+'\n</urlset>\n');
    write('robots.txt',preview?'User-agent: *\nAllow: /\n':'User-agent: *\nAllow: /\nSitemap: '+origin+'sitemap.xml\n');
    console.log('Rendered '+collected.length+' pages; '+sitemap.length+' URLs in the candidate sitemap.');
  }finally{if(browser)await browser.close(); await new Promise(resolve=>server.close(resolve));}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
