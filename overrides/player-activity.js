function playerActivityPage(params) {
  const ranges=new Map([['6h',6],['24h',24],['7d',168],['28d',672]]);
  const range=ranges.has(params.get('range'))?params.get('range'):'24h';
  main.innerHTML='<h1>Player Activity</h1><p>Concurrent Steam players in Melvor Idle 2. Updates roughly every 15 minutes.</p>'+
    '<p role="status" data-activity-status>Loading Steam player counts…</p>'+
    '<section><h2>Activity over time</h2><label>Range <select data-activity-range>'+
    [...ranges.keys()].map(key=>moneyOption(key,{ '6h':'Last 6 hours','24h':'Last 24 hours','7d':'Last 7 days','28d':'Last 28 days'}[key],range)).join('')+
    '</select></label><div data-activity-chart></div></section>'+
    '<p class="wiki-note">Source: <a href="https://partner.steamgames.com/doc/webapi/ISteamUserStats#GetNumberOfCurrentPlayers">Steam</a>. Counts cover players connected to Steam, across all activities.</p>';
  const status=main.querySelector('[data-activity-status]');
  const output=main.querySelector('[data-activity-chart]');
  const select=main.querySelector('[data-activity-range]');
  const stamp=at=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(at*1000)+' UTC';
  select.addEventListener('change',()=>{location.hash=route('activity',{range:select.value});});
  fetch('https://raw.githubusercontent.com/melvor2wiki/melvor2wiki.github.io/activity-data/steam.json',{credentials:'omit'})
    .then(response=>{if(!response.ok)throw new Error('Steam counts unavailable');return response.json();})
    .then(points=>{
      if(!status.isConnected)return;
      const updates=points.filter(point=>Array.isArray(point)&&point.length===2&&point.every(Number.isSafeInteger)&&point[0]>0&&point[1]>=0)
        .sort((a,b)=>a[0]-b[0]);
      if(!updates.length)throw new Error('No valid sample');
      const [at,players]=updates.at(-1);
      status.innerHTML='<strong class="activity-total">'+number(players)+'</strong> playing on Steam<br>Last updated '+escape(stamp(at));
      const samples=updates.filter(([date])=>date>Date.now()/1000-ranges.get(range)*3600);
      if(samples.length<2) {
        output.textContent='History will appear as more readings are collected.';
        return;
      }
      output.classList.add('activity-chart');
      output.innerHTML='<canvas width="880" height="230" role="img" aria-label="Concurrent Steam player counts over time"></canvas>';
      const canvas=output.querySelector('canvas'),ctx=canvas.getContext('2d');
      const floor=samples[0][0], ceiling=samples.at(-1)[0];
      const min=Math.floor(Math.min(...samples.map(([,count])=>count))/1000)*1000;
      const max=Math.max(min+1000,Math.ceil(Math.max(...samples.map(([,count])=>count))/1000)*1000);
      const left=65,right=865,top=12,bottom=192;
      const x=date=>left+(right-left)*(date-floor)/(ceiling-floor);
      const y=count=>bottom-(bottom-top)*(count-min)/(max-min);
      ctx.font='13px system-ui';
      ctx.fillStyle='#e0e8f0';ctx.strokeStyle='#586473';
      for(let i=0;i<=4;i++){
        const count=min+i*(max-min)/4,row=y(count);
        ctx.beginPath();ctx.moveTo(left,row);ctx.lineTo(right,row);ctx.stroke();
        ctx.fillText(number(Math.round(count)),3,row+4);
      }
      ctx.fillText(stamp(floor),left,218);
      ctx.textAlign='right';ctx.fillText(stamp(ceiling),right,218);
      ctx.strokeStyle='#42b7ee';ctx.lineWidth=2;
      ctx.beginPath();
      samples.forEach(([date,count],i)=>{
        if(i===0||date-samples[i-1][0]>3600)ctx.moveTo(x(date),y(count));else ctx.lineTo(x(date),y(count));
      });
      ctx.stroke();
      ctx.fillStyle='#42b7ee';
      for(const [date,count] of samples){ctx.beginPath();ctx.arc(x(date),y(count),2,0,2*Math.PI);ctx.fill();}
      const tableRows=samples.slice().reverse().map(([date,count])=>[escape(stamp(date)),numericCell(count)]);
      output.insertAdjacentHTML('beforeend','<details><summary>Player counts table</summary>'+
        table(['Time (UTC)','Concurrent Steam players'],tableRows)+'</details>');
    }).catch(()=>{
      if(status.isConnected)status.textContent='Steam player counts are temporarily unavailable.';
    });
}
