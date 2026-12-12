function wikiPrivacyPage() {
  const canChangeAnalytics = location.origin === 'https://melvor2wiki.github.io' &&
    window.WIKI_CONFIG?.analytics && !navigator.globalPrivacyControl && navigator.doNotTrack !== '1';
  main.innerHTML = '<h1>Privacy and cookies</h1><section class="wiki-section"><h2>Traffic analytics</h2>' +
    '<p>Traffic analytics are off until you opt in. If you decline or withdraw consent, the wiki sends no further analytics requests. You can still use the whole wiki.</p>' +
    '<p><strong>Counts only:</strong> we send the public page and section and whether this starts a new visit to Supabase. A timestamp stored for the browser session helps group visits. The database keeps daily totals, with no visitor identifier in this mode.</p>' +
    '<p><strong>Detailed analytics:</strong> we also estimate unique browsers, active time, country, device, browser and broad traffic source. The browser keeps a random identifier for up to 90 days; the database uses hashed identifiers for visit statistics. The wiki uses analytics to understand and improve the site, not for advertising profiles.</p>' +
    '<p>Supabase hosts the analytics project in the EU. Its API infrastructure logs request metadata including IP address, user-agent and country. On the current plan, standard API logs are retained for up to one day. These technical logs are separate from the wiki’s daily totals and the optional analytics identifiers. GitHub Pages serves the site and processes the network data needed to deliver it.</p>' +
    (canChangeAnalytics ? '<p><button type="button" data-analytics-settings>Analytics preferences</button></p>' : '') + '</section>' +
    '<section class="wiki-section"><h2>Save files and browser settings</h2><p>The wiki reads imported saves in your browser and stores them locally so you can reuse them. They are not sent to Supabase. Use Clear save to remove the stored save. The wiki also remembers preferences such as number format and your analytics choice.</p></section>' +
    '<section class="wiki-section"><h2>Suggestions and privacy requests</h2><p>If you submit a suggestion, Supabase receives the text and the wiki page it refers to. Suggestions go to the wiki maintainer’s private inbox; a hashed network identifier helps prevent spam. Do not include passwords, save files or other sensitive material.</p><p>To contact the wiki maintainer about privacy or exercise your data rights, use the private <a href="#/suggest">contact form</a>. You also have the right to complain to a data protection authority.</p></section>';
}

(() => {
  const config=window.WIKI_CONFIG?.analytics;
  const site='https://melvor2wiki.github.io';
  if (location.origin!==site||!config||navigator.globalPrivacyControl||navigator.doNotTrack==='1') return;
  const endpoint=config.url.replace(/record_wiki_pageview$/,'record_wiki_traffic');
  const sections={'':'home',scheda:'entry',categoria:'category',cerca:'search',famiglia:'family',famiglie:'family',
    esperienza:'experience',idle:'idle',money:'money',pets:'pets',guides:'guides',guide:'guide',suggest:'feedback',
    completion:'completion',save:'save','combat-planner':'combat',patch:'patch'};
  const preferenceKey='wiki-analytics-preference-v1', sessionKey='wiki-analytics-session-v1';
  const legacyKey='wiki-traffic-last-page', timeout=30*60*1000, lifetime=90*86400000;
  const storage={
    get(store,key) { try { return JSON.parse(window[store].getItem(key)); } catch { return null; } },
    set(store,key,value) { try { window[store].setItem(key,JSON.stringify(value)); return true; } catch { return false; } },
    remove(store,key) { try { window[store].removeItem(key); } catch {} }
  };
  let preference=storage.get('localStorage',preferenceKey);
  if (!(preference?.expires>Date.now())) preference=null;
  let session=preference?.mode==='allow'?storage.get('sessionStorage',sessionKey):null;
  let lastPage='', lastView=Number(storage.get('sessionStorage',legacyKey))||0;
  const optedIn=p=>p?.mode==='counts'||p?.mode==='allow';
  function clearTrafficState() {
    session=null; lastPage=''; lastView=0;
    storage.remove('sessionStorage',sessionKey);
    storage.remove('sessionStorage',legacyKey);
  }
  if(!optedIn(preference))clearTrafficState();
  let tickAt=Date.now(), interactionAt=tickAt, visible=document.visibilityState==='visible';

  function source() {
    const campaign=new URLSearchParams(location.search).get('utm_source')?.toLowerCase();
    const names={google:'Google',reddit:'Reddit',discord:'Discord',steam:'Steam',bing:'Bing',youtube:'YouTube',
      duckduckgo:'DuckDuckGo',github:'GitHub',facebook:'Facebook',twitter:'X',x:'X'};
    if (Object.hasOwn(names,campaign)) return names[campaign];
    let host;
    try { host=new URL(document.referrer).hostname.toLowerCase(); } catch { return 'Direct / unknown'; }
    if (host===location.hostname) return 'Direct / unknown';
    const matches=(...domains)=>domains.some(domain=>host===domain||host.endsWith('.'+domain));
    if (/^(?:[a-z0-9-]+\.)*google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host)) return 'Google';
    if (matches('reddit.com','redd.it')) return 'Reddit';
    if (matches('discord.com','discordapp.com','discord.gg')) return 'Discord';
    if (matches('bing.com')) return 'Bing';
    if (matches('duckduckgo.com')) return 'DuckDuckGo';
    if (matches('search.yahoo.com','brave.com','ecosia.org','startpage.com','yandex.ru','baidu.com')) return 'Other search';
    if (matches('steampowered.com','steamcommunity.com')) return 'Steam';
    if (matches('youtube.com','youtu.be')) return 'YouTube';
    if (matches('twitter.com','x.com','t.co')) return 'X';
    if (matches('facebook.com','fb.com')) return 'Facebook';
    if (matches('github.com')) return 'GitHub';
    return 'Other sites';
  }
  const userAgent=navigator.userAgent||'';
  const device=/iPad|Tablet|Silk|PlayBook/i.test(userAgent)||(/Macintosh/i.test(userAgent)&&navigator.maxTouchPoints>1)||
    (/Android/i.test(userAgent)&&!(/Mobile/i.test(userAgent)))?'Tablet':/Mobi|iPhone|iPod|Android/i.test(userAgent)?'Mobile':userAgent?'Desktop':'Unknown';
  const browser=[[/Edg(?:e|A|iOS)?\//i,'Edge'],[/SamsungBrowser\//i,'Samsung Internet'],[/OPR\/|Opera|OPiOS/i,'Opera'],
    [/Firefox\/|FxiOS\//i,'Firefox'],[/Chrome\/|Chromium\/|CriOS\//i,'Chrome'],[/Safari\//i,'Safari']]
    .find(([pattern])=>pattern.test(userAgent))?.[1]||'Other';

  function accountTime(now) {
    if(session&&visible&&tickAt<interactionAt+60000) {
      session.active+=Math.max(0,Math.min(now,interactionAt+60000)-tickAt);
      session.activity=Math.max(session.activity,Math.min(now,interactionAt+60000));
    }
    tickAt=now;
  }
  function hasConsent() {
    if(preference&&preference.expires<=Date.now()){
      preference=null;
      clearTrafficState();
      storage.remove('localStorage',preferenceKey);
      preferences(true);
    }
    return optedIn(preference);
  }
  function transmit(page,ensureSession=false) {
    if(!hasConsent())return;
    const now=Date.now();
    accountTime(now);
    const body=page||{section_name:null,page_key:null,new_visit:false};
    if(preference?.mode==='allow') {
      const fresh=!session||session.visitor!==preference.visitor||now-session.activity>=timeout;
      if(fresh&&(page||ensureSession)&&visible) {
        session={id:crypto.randomUUID(),visitor:preference.visitor,active:0,sent:0,activity:now,source:source(),started:false};
      }
      if(session&&(!fresh||page||ensureSession)) {
        const seconds=Math.min(43200,Math.floor(session.active/1000));
        if(!page&&session.started&&seconds<=session.sent&&!ensureSession)return;
        Object.assign(body,{visitor_token:preference.visitor,session_token:session.id,active_time:seconds});
        if(!session.started) Object.assign(body,{device_kind:device,browser_kind:browser,traffic_source:session.source});
        session.sent=seconds;
        session.started=true;
        storage.set('sessionStorage',sessionKey,session);
      }
    }
    if(!page&&!body.visitor_token)return;
    fetch(endpoint,{method:'POST',keepalive:true,credentials:'omit',referrerPolicy:'no-referrer',
      headers:{apikey:config.publishableKey,'Content-Type':'application/json'},
      body:JSON.stringify(body)}).catch(()=>{});
  }
  function pageView() {
    if(!hasConsent()||document.visibilityState!=='visible')return;
    const [screen,raw]=location.hash.slice(2).split('?',2);
    if(!Object.hasOwn(sections,screen))return;
    const section=sections[screen];
    const id=new URLSearchParams(raw).get('id')||'';
    const identity=section==='entry'?byKey.get(id)?.key:
      section==='guide'&&Object.hasOwn(payload.guides.skills,id)?id:
      section==='family'&&byType.has(id)?id:
      section==='money'&&byKey.has(id)?id:null;
    const publicId=identity&&/^[A-Za-z0-9_:/.-]{1,92}$/.test(identity)?identity:'';
    const page=section==='home'?'/':section+(publicId?'/'+publicId:'');
    const visitKey=page+(section==='category'&&/^[a-z-]{1,32}$/.test(id)?'/'+id:'');
    if (visitKey===lastPage)return;
    lastPage=visitKey;
    const now=Date.now(), newVisit=now-lastView>=timeout;
    lastView=now;
    storage.set('sessionStorage',legacyKey,now);
    transmit({section_name:section,page_key:visitKey,new_visit:newVisit});
  }
  function preferences(open) {
    let panel=document.querySelector('#wiki-analytics-preference');
    if (!panel) {
      panel=document.createElement('aside');
      panel.id='wiki-analytics-preference';
      panel.setAttribute('aria-label','Traffic analytics');
      panel.innerHTML='<button type="button" class="analytics-close" data-choice="decline" aria-label="Close and decline analytics">×</button><p><strong>Help improve the wiki</strong><br>Select OK to allow optional traffic analytics. This helps us see which pages people use and where they find the wiki.</p>'+
        '<div><button type="button" data-choice="allow">OK</button><button type="button" data-choice="decline">Decline</button><button type="button" data-analytics-options aria-expanded="false" aria-controls="wiki-analytics-options">View other options</button></div>'+
        '<section id="wiki-analytics-options" hidden><p>Counts only measures aggregate page views and visits. Detailed analytics also measures device, country, source and active time, and keeps a random identifier for up to 90 days. Save files are excluded. <a href="#/privacy">Privacy and cookies</a>.</p>'+
        '<button type="button" data-choice="counts">Allow counts only</button></section>';
      document.body.append(panel);
      panel.addEventListener('click',event=>{
        const toggle=event.target.closest('[data-analytics-options]');
        if(toggle){
          const options=panel.querySelector('#wiki-analytics-options');
          options.hidden=!options.hidden;
          toggle.setAttribute('aria-expanded',String(!options.hidden));
          return;
        }
        const mode=event.target.closest('button[data-choice]')?.dataset.choice;
        if(!['decline','counts','allow'].includes(mode))return;
        const previous=preference;
        const next={mode,expires:Date.now()+lifetime,...(mode==='allow'?{visitor:previous?.visitor||crypto.randomUUID()}:{})};
        if(!storage.set('localStorage',preferenceKey,next)){
          // Even when storage is unavailable, an in-page refusal overrides an active session.
          preference=null;clearTrafficState();panel.hidden=true;return;
        }
        preference=next;
        if(mode==='decline')clearTrafficState();
        else {
          if(mode!=='allow'){session=null;storage.remove('sessionStorage',sessionKey);}
          if(!optedIn(previous))pageView();
          else if(mode==='allow'&&previous?.mode!=='allow'){interactionAt=Date.now();transmit(null,true);}
        }
        panel.hidden=true;
      });
    }
    panel.querySelector('#wiki-analytics-options').hidden=true;
    panel.querySelector('[data-analytics-options]').setAttribute('aria-expanded','false');
    panel.hidden=!open;
  }
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-analytics-settings]'))preferences(true);
  });
  window.addEventListener('storage',event=>{
    if(event.key!==preferenceKey&&event.key!==null)return;
    const next=storage.get('localStorage',preferenceKey);
    const previous=preference;
    preference=next?.expires>Date.now()?next:null;
    if(!optedIn(preference))clearTrafficState();
    else if(preference.mode!=='allow'||preference.visitor!==previous?.visitor){
      session=null;storage.remove('sessionStorage',sessionKey);
    }
    if(preference)preferences(false);
  });
  function interaction() {
    const now=Date.now();
    if(now-interactionAt<1000)return;
    accountTime(now);
    interactionAt=now;
    if(session&&now-session.activity>=timeout)transmit(null,true);
  }
  for(const event of ['pointerdown','keydown','scroll','touchstart'])window.addEventListener(event,interaction,{passive:true});
  window.addEventListener('hashchange',pageView);
  document.addEventListener('visibilitychange',()=>{
    accountTime(Date.now());
    visible=document.visibilityState==='visible';
    if(visible){pageView();interaction();}
    else transmit(null);
  });
  window.addEventListener('pagehide',()=>transmit(null));
  setInterval(()=>{if(visible&&preference?.mode==='allow')transmit(null);},60000);
  if(!preference)preferences(true);
  pageView();
})();
