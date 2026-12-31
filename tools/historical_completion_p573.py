"""Read-only historical walkthrough, old native source snapshot only.

No current save import, no hydration against new game data, no global time guarantee."""

import pathlib,json,zipfile,io,html,hashlib,math

H=lambda b:hashlib.sha256(b).hexdigest()

esc=lambda x:html.escape(str(x),quote=True)

N='MelvorBase:'

def old_nodes(game):

 nodes={}

 for typ,rows in game['Objects'].items():

  for row in rows:

   id=row['Id']if ':'in row['Id']else N+row['Id'];name=row.get('DisplayName')or row.get('Name')or row['Id']

   if isinstance(name,dict):name=name.get('Singular')or name.get('Plural')or row['Id']

   nodes[typ+'/'+id]={'id':id,'type':typ,'data':row,'name':name}

 return nodes

def node_key(v):return v.get('$node')if isinstance(v,dict)else None

def visible_rows(route,game):

 """Equivalent historical completionWalkthroughSteps scope, version pinned 27079290."""

 nodes=old_nodes(game);recipes=game['EntityConfig'][N+'Crafting']['Recipes']

 canon=lambda x:x if ':'in x else N+x

 active={canon(x if isinstance(x,str)else x['Id'])for x in recipes}

 def inactive(v):

  n=nodes.get(node_key(v))

  return bool(n and n['type']=='Item' and (n['id']==N+'TaintedTreantLeaf' or n['id']==N+'ToragTrap'and n['id']not in active))

 out=[];displayed={}

 for step in route['steps']:

  act=step['action']

  if act=='Find item'and inactive(step['node']) or act=='Obtain'and inactive(step['target']):continue

  if act=='Verify guild progress' and step['seconds']==0:continue

  task=nodes.get(node_key(step.get('guildTask')));data=task['data']if task else {};trigger=data.get('TriggerGoal');condition=(step.get('extra')or{}).get('condition')

  # JS JSON.stringify compares both values and object key ordering.

  stringify=lambda x:json.dumps(x,ensure_ascii=False,separators=(',',':'))

  key=stringify(trigger)if task and trigger else None

  if key and act in ('Meet requirement','Activate guild task') and condition and stringify(condition)==key:displayed[task['id']]=key

  target=nodes.get(node_key(step.get('target')))

  if key and target and target['id']==task['id']and act=='Verify guild task'and not data.get('Goal')and not data.get('ConditionGoal'):

   d=trigger.get('Data')or{};automatic=trigger['Type'].split(':')[-1]in ('EquipmentItemEquipped','ToolbeltItemEquipped','RanchingSameAnimalCount')and d.get('Chance')in (None,1) and not d.get('Conditions')

   if step['seconds']==1 and automatic or displayed.get(task['id'])==key:continue

  out.append((len(out)+1,step))

 return out

def render(root,out,old_payload):

 assert old_payload['build']=='27079290'
 src=(root/'overrides/completion-guide.js').read_text(encoding='utf-8')
 chunk=src[src.index('function completionWalkthroughSteps('):src.index('function completionActiveQuest(')]
 # The new build shares the old Tainted Treant Leaf exclusion; normalize only that added branch.
 chunk=chunk.replace("if((build==='27079290'||build==='27559172')&&node.id===namespaced('TaintedTreantLeaf'))","if(build==='27079290'&&node.id===namespaced('TaintedTreantLeaf'))")
 assert H(chunk.encode())=='60add5614c738b826121a123a3a9e224f6b1037a72a369713182b22187098c9b','historical display filter changed; revalidate before publishing'

 archive=(root/'release/completion-default.zip').read_bytes()

 with zipfile.ZipFile(io.BytesIO(archive))as z:prep=json.loads(z.read('completion-default.json'))

 assert prep['build']=='27079290'

 old_game=old_payload['game'];route=prep['route'];rows=visible_rows(route,old_game);nodes=old_nodes(old_game)

 assert len(route['steps'])==9880 and all(row['number']==i for i,row in enumerate(route['steps'],1))

 # Every raw reference remains in exact archive; historical visible rows mirror the old filter.

 dir0=out/'history'/'build-27079290';dir0.mkdir(parents=True,exist_ok=True)

 page_size=200;count=math.ceil(len(rows)/page_size)

 def label(v):

  key=node_key(v)

  return ''if key is None else esc(nodes.get(key,{}).get('name',key))

 def page_link(i):return '/history/build-27079290/'+(''if i==1 else f'page-{i:03d}/')

 note='<p><strong>Historical 0.11.8-alpha / Steam build 27079290.</strong> This walkthrough is preserved from the old compiled model. It is not a verified 0.11.9-alpha route, has incomplete timing, and does not apply or import current saves. Do not combine amounts or timings with current guides. <a href="/completion-guide/">Back to current WIP guide</a> · <a href="/completion-historical-27079290.zip" download>Exact original route archive</a>.</p>'

 style='body{background:#211b23;color:#f1e8ed;font:15px system-ui;margin:16px;max-width:1400px}a{color:#e2afaf}.history-table-scroll{overflow-x:auto;max-width:100%}table{border-collapse:collapse;width:100%;min-width:760px}td,th{padding:7px;border:1px solid #66525f;text-align:left;vertical-align:top}th{position:sticky;top:0;background:#31252f}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-width:60vw}nav a{display:inline-block;margin:4px}small{display:block;color:#dcc7ce}'

 for page in range(1,count+1):

  subset=rows[(page-1)*page_size:page*page_size]

  nav='<nav aria-label="Historical pages">'+''.join(f'<a href="{page_link(i)}"'+(' aria-current="page"'if i==page else '')+f'>{i}</a>'for i in range(1,count+1))+'</nav>'

  trs=[]

  for display,step in subset:

   amount=''if step.get('amount')is None else esc(step['amount']);sec='Unknown'if step.get('seconds')is None else esc(step['seconds'])+' s'

   raw=esc(json.dumps(step,ensure_ascii=False,separators=(',',':')))

   trs.append(f'<tr id="step-{display}" data-original-step="{step["number"]}"><td>{display}</td><td>{esc(step["phase"])}</td><td>{esc(step["action"])}</td><td>{label(step.get("node"))}</td><td>{label(step.get("target"))}</td><td>{amount}</td><td>{sec}</td><td>{esc(step.get("note")or"")}<details><summary>Original step record</summary><pre>{raw}</pre></details></td></tr>')

  body='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, follow"><title>Historical Completion Guide – 0.11.8-alpha</title><style>'+style+'</style></head><body><main><h1>Historical Completion Guide</h1>'+note+f'<p>Page {page}/{count}, steps {subset[0][0]}–{subset[-1][0]} of {len(rows)} historical displayed steps. The original compiled archive retains {len(route["steps"])} raw records.</p>'+nav+'<div class="history-table-scroll" tabindex="0" role="region" aria-label="Historical walkthrough rows"><table><thead><tr><th>#</th><th>Phase</th><th>Action</th><th>Source</th><th>Target</th><th>Amount</th><th>Original estimate</th><th>Note / exact record</th></tr></thead><tbody>'+''.join(trs)+'</tbody></table></div>'+nav+'</main></body></html>'

  d=dir0 if page==1 else dir0/f'page-{page:03d}';d.mkdir(parents=True,exist_ok=True);(d/'index.html').write_text(body,encoding='utf-8')

 (out/'history'/'index.html').write_text('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, follow"><title>Historical wiki guides</title></head><body><main><h1>Historical wiki guides</h1><p><a href="/history/build-27079290/">Historical Completion Guide 0.11.8-alpha / Steam 27079290</a></p><p><a href="/completion-guide/">Current WIP guide</a></p></main></body></html>',encoding='utf-8')
 (out/'completion-historical-27079290.zip').write_bytes(archive)

 meta={'historical_build':'27079290','raw_steps':len(route['steps']),'visible_steps':len(rows),'pages':count,'unknown_raw_steps':route['unknown'],'original_archive_sha256':H(archive),'visible_original_numbers':[step['number']for _,step in rows],'current_save_import':False,'current_derived_claim':False}

 (dir0/'view-proof.json').write_text(json.dumps(meta,sort_keys=True,separators=(',',':')),encoding='utf-8')

 return meta

