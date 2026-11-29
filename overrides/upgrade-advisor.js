function upgradePayback(xp, baseline, improved, seconds) {
  if (![xp, baseline, improved, seconds].every(Number.isFinite) ||
      xp <= 0 || baseline <= 0 || improved <= 0 || seconds < 0) return null;
  const without = xp * 3600 / baseline;
  const withUpgrade = seconds + xp * 3600 / improved;
  return {
    without, withUpgrade, saved: without - withUpgrade,
    breakEven: improved > baseline ? seconds / (1 - baseline / improved) : null,
  };
}

function upgradeResources(save, profile, model, goldRate = model.gpPerSecond * 3600) {
  // Each alternative starts with the same bank. Resources cannot be spent twice inside one plan.
  return function plan(steps) {
    const stock = new Map(profile.stock);
    const work = new Map();
    let time = 0, gold = 0;
    const cash = (costs, count) => {
      for (const cost of costs || []) {
        if (bare(cost.Currency) !== 'GoldPieces' || !Number.isFinite(cost.Quantity) || cost.Quantity < 0) return false;
        gold += cost.Quantity * count;
      }
      return true;
    };
    function item(id, quantity, route = model.paths.get(id)) {
      const available = stock.get(id) || 0;
      const banked = Math.min(quantity, available);
      if (banked) stock.set(id, available - banked);
      const missing = quantity - banked;
      if (missing <= 1e-9) return true;
      if (!route || !Number.isFinite(route.actionSeconds) || !(route.qty > 0)) return false;
      if (route.node.data.Ingredients?.Currencies?.some(cost => bare(cost.Currency) !== 'GoldPieces')) return false;
      const configured = (route.node.data.Products || [route.node.data.Product]).find(output => output?.Item === id);
      const deterministic = Number.isInteger(route.qty) && (route.node.type === 'ShopPurchase' ||
        configured?.Quantity === route.qty && (configured.Chance ?? 1) === 1 && !/FishingRecipe|MiningRecipe|CookingRecipe/.test(route.node.type));
      const actions = deterministic ? Math.ceil(missing / route.qty) : missing / route.qty;
      for (const input of route.inputs || []) {
        if (!item(input.path.id, input.qty * actions, input.path)) return false;
      }
      time += route.actionSeconds * actions;
      gold += (route.actionCash || 0) * actions;
      work.set(route.node, (work.get(route.node) || 0) + actions);
      if (deterministic && actions * route.qty > missing) {
        stock.set(id, (stock.get(id) || 0) + actions * route.qty - missing);
      }
      return true;
    }
    for (const step of steps) {
      if (!cash(step.costs?.Currencies, 1)) return null;
      for (const part of step.costs?.Items || []) {
        if (!(part.Quantity > 0) || !item(part.Item, part.Quantity)) return null;
      }
      if (step.item && !item(step.item.id, 1)) return null;
      time += step.seconds;
      if (step.node) work.set(step.node, (work.get(step.node) || 0) + 1);
    }
    const missingGold = Math.max(0, gold - Math.max(0, Number(save.gold)));
    if (missingGold && !(goldRate > 0)) return null;
    const goldSeconds = missingGold ? missingGold * 3600 / goldRate : 0;
    return {seconds: time + goldSeconds, gold, missingGold, goldSeconds, work, goldRate};
  };
}

function upgradeShopChain(save, profile, purchase) {
  const visiting = new Set(), planned = new Set(), steps = [];
  function collect(node) {
    if (!node || visiting.has(node.id) || node.data.DefaultBuyLimit !== 1) return false;
    if (planned.has(node.id) || save.shop.get(node.id) > 0) return true;
    visiting.add(node.id);
    const groups = [];
    for (const gate of [...guideV2ReqList(node), ...(node.data.DisplayRequirements || [])]) {
      if (gate.Data?.IsOr && groups.length) groups.at(-1).push(gate);
      else groups.push([gate]);
    }
    for (const group of groups) {
      if (group.some(gate => profile.test(gate, node))) continue;
      const gate = group[0];
      if (group.length !== 1 || bare(gate.Type) !== 'ShopPurchase' || (gate.Data.Amount ?? 1) !== 1 ||
          !collect(publicNode('ShopPurchase', gate.Data.ShopPurchase))) return false;
    }
    visiting.delete(node.id);
    planned.add(node.id);
    steps.push({node, seconds: 1, costs: node.data.Costs});
    return true;
  }
  return collect(purchase) ? steps : null;
}

function upgradeTrainingSnapshot(save, analysis, skill) {
  const {profile, model} = analysis;
  const level = profile.levelFor(skill);
  const record = publicNode('Skill', skill);
  if (!record || !level) return null;
  const actions = readerCandidates(skill).map(action => ({action, node:guideV2Node(action)})).filter(({node}) => node);
  const equipped = save.toolbelts.get(skill) || new Map();
  const equippedIds = new Set([...equipped.values()].map(item => item.id));
  const pool = readerBoosterPool(record);
  const permanentItem = node => {
    const tool = node.data.Capabilities?.['MelvorBase:Toolbelt'];
    return tool?.FitsInSlot && !tool.ConsumesOn?.length ? tool : null;
  };
  const active = pool.filter(({node}) => {
    if (node.type === 'Item') return equippedIds.has(node.id) && permanentItem(node);
    if (node.type === 'ShopPurchase') return save.shop.get(node.id) > 0;
    if (node.type === 'AstrologyNode') return profile.nodes.has(node.id);
    if (node.type === 'Pet') return profile.petIds.has(node.id);
    return node.type === 'MasteryGuildBonus' && profile.eligible(node, skill);
  });
  const baselineSetup = {sources:active, equipped, purchases:new Set()};
  const upgrades = [];
  for (const source of pool) {
    const {node} = source;
    if (node.type === 'ShopPurchase' && !save.shop.get(node.id)) {
      const steps = upgradeShopChain(save, profile, node);
      if (steps?.length) {
        const grant = new Set(steps.map(step => step.node.id));
        upgrades.push({node, steps, equipped, purchases:grant, sources:[...active, ...pool.filter(row => grant.has(row.node.id))]});
      }
      continue;
    }
    if (node.type === 'AstrologyNode' && !profile.nodes.has(node.id)) {
      const parent = astrologyNodeParent(node);
      if (!parent || !profile.eligible(parent, 'Astrology') || !profile.eligible(node, 'Astrology')) continue;
      const progress = save.astrology.get(parent.id);
      const minor = progress?.minor.length ?? 0, major = progress?.major.length ?? 0;
      const {MinorNodeUnlockKnowledge, MinorNodesPerMajorNode} = parent.data;
      const canClaim = node.data.NodeType === 'Minor'
        ? progress?.knowledge >= MinorNodeUnlockKnowledge?.[minor]
        : MinorNodesPerMajorNode > 0 && Math.floor(minor / MinorNodesPerMajorNode) > major;
      if (canClaim) upgrades.push({node, steps:[{node,seconds:1}], equipped, purchases:new Set(), sources:[...active,source]});
      continue;
    }
    const tool = node.type === 'Item' && permanentItem(node);
    if (!tool || equippedIds.has(node.id) || !profile.eligible(node, skill)) continue;
    const slots = (game.EntityConfig[record.id]?.ToolbeltSlots || []).map(row => publicNode('ToolbeltSlot', row.Id))
      .filter(slot => slot?.data.FitsType === tool.FitsInSlot && profile.eligible(slot, skill));
    for (const slot of slots) {
      const old = equipped.get(slot.id)?.id;
      // Replacing a finite-charge supply changes the baseline assumptions.
      if (old && !permanentItem(publicNode('Item', old) || {data:{}})) continue;
      const updated = new Map(equipped);
      updated.set(slot.id, {id:node.id, quantity:1});
      const replaces = old && publicNode('Item', old);
      const stillEquipped = [...updated.values()].some(item => item.id === old);
      upgrades.push({node, replaces, steps:[{item:node, seconds:1}], equipped:updated, purchases:new Set(),
        sources:[...active.filter(row => row.node.id !== old || stillEquipped), source]});
    }
  }
  const gpRate = analysis.gold[0]?.rate || model.gpPerSecond * 3600;
  const acquire = upgradeResources(save, profile, model, gpRate);
  const miningSources = skill === 'Mining' ? new Map(miningBoosterSources().pool.map(row => [row.node.id,row])) : null;
  function eligible(node, actionLevel, setup, atLevel) {
    if (actionLevel > atLevel) return false;
    const area = [
      ['FishingLocation',node.data.Location], ['HuntingLocation',node.data.Location],
      ['AgilityLocation',node.data.Location], ['ThievingLocation',node.data.Category],
    ].map(([type,id]) => publicNode(type,id)).find(Boolean);
    return [node, area].filter(Boolean).every(record => [
      guideV2ReqList(record), record.data.SecondaryRequirements || [], record.data.DisplayRequirements || [],
    ].every(gates => {
      const groups = [];
      for (const gate of gates) {
        const d = gate.Data || {}, type = bare(gate.Type);
        let passes;
        if (type === 'Level' && bare(d.Component?.Entity) === skill) passes = atLevel >= d.Level;
        else if (type === 'ShopPurchase' && (d.Amount ?? 1) === 1 && setup.purchases.has(d.ShopPurchase)) passes = true;
        else if (type === 'ToolbeltItemEquipped' && bare(d.Component?.Entity || skill) === skill) {
          passes = [...setup.equipped.values()].some(item => item.id === d.Item && Math.max(1,item.quantity) >= (d.Quantity ?? 1));
        } else passes = profile.test(gate, {...record,skill});
        if (d.IsOr && groups.length) groups[groups.length-1] ||= passes;
        else groups.push(passes);
      }
      return groups.every(Boolean);
    }));
  }
  const cycles = new Map();
  function strongest(setup, atLevel) {
    if (!cycles.has(setup)) cycles.set(setup, new Map());
    const cached = cycles.get(setup);
    if (cached.has(atLevel)) return cached.get(atLevel);
    const modifiers = setup.sources.flatMap(row => row.mods);
    let best = null;
    for (const {action,node} of actions) {
      if (!eligible(node, action.level, setup, atLevel)) continue;
      const input = moneyRecurringInputs(node);
      const cash = node.data.Ingredients?.Currencies || [];
      if (!input || cash.some(cost => bare(cost.Currency) !== 'GoldPieces')) continue;
      const paths = input.map(row => ({qty:row.Quantity, path:model.paths.get(row.Item)}));
      if (paths.some(row => !row.path)) continue;
      let activeSeconds, cycleXp, thieving = null;
      if (miningSources) {
        const values = {};
        for (const {node:boost} of setup.sources) for (const {mod,key} of miningSources.get(boost.id)?.mods || []) {
          const ctx = mod.LocalContext || {};
          const levelScale = bare(mod.Scaling?.Type) === 'Level' ? bare(mod.Scaling.Data?.Experience?.Entity) : '';
          if (mod.Scaling && !levelScale || ['Recipe','Category','Subcategory'].some(field => ctx[field] &&
              ctx[field] !== (field === 'Recipe' ? node.id : node.data[field]))) continue;
          const multiplier = levelScale === skill ? atLevel : levelScale ? profile.levelFor(levelScale) : 1;
          values[key] = (values[key] || 0) + mod.Value * multiplier;
        }
        const cycle = miningCycle(node, values);
        activeSeconds = cycle?.active;
        cycleXp = cycle?.xp;
      } else {
        const cycle = readerBoostedRate(action, atLevel, skill, modifiers, true);
        activeSeconds = cycle?.seconds;
        cycleXp = cycle?.xp;
        if (skill === 'Thieving' && cycle) thieving = thievingFood(node,
          thievingTiming(node, atLevel, cycle.values), cycle.values, () => model);
      }
      if (!(activeSeconds > 0) || !(cycleXp > 0) || (skill === 'Thieving' && !thieving)) continue;
      paths.push(...(thieving?.inputs || []));
      const gold = cash.reduce((sum, cost) => sum + cost.Quantity, 0) + paths.reduce((sum, row) => sum + row.qty * row.path.cash, 0);
      if (gold > 0 && !(gpRate > 0)) continue;
      const prep = paths.reduce((sum, row) => sum + row.qty * row.path.seconds, 0) + (gold ? gold * 3600 / gpRate : 0);
      const rate = 3600 * cycleXp / (activeSeconds + prep);
      if (!best || rate > best.rate) best = {node, rate, activeSeconds, prep};
    }
    cached.set(atLevel, best);
    return best;
  }
  const baseline = strongest(baselineSetup, level);
  if (!baseline) return null;
  const acquisition = new Map(upgrades.map(setup => [setup,acquire(setup.steps)]));
  const xp = save.skills.get(skill);
  function compare(goal) {
    const intervals = [];
    for (let at = level; at < goal; at++) {
      const current = strongest(baselineSetup, at);
      if (!current) return null;
      const needed = trainingXP(at+1) - Math.max(xp,trainingXP(at));
      intervals.push({at, needed, current, time:needed*3600/current.rate});
    }
    const without = intervals.reduce((total,interval) => total + interval.time,0);
    const alternatives = [];
    for (const setup of upgrades) {
      const cost = acquisition.get(setup);
      let elapsed = 0, training = 0, breakEven = null, started;
      let valid = true;
      for (const interval of intervals) {
        const row = strongest(setup, interval.at);
        if (!row) { valid = false; break; }
        started ||= row;
        const time = interval.needed*3600/row.rate;
        const remaining = cost ? cost.seconds + training - elapsed : Infinity;
        const gain = interval.time - time;
        if (breakEven === null && gain > 0 && remaining >= 0 && gain >= remaining) {
          breakEven = elapsed + interval.time * remaining / gain;
        }
        elapsed += interval.time;
        training += time;
      }
      if (!valid || !started || training >= without) continue;
      const withUpgrade = cost ? training + cost.seconds : null;
      alternatives.push({...setup, after:started, acquisition:cost,
        roi:cost ? {without, withUpgrade, saved:without-withUpgrade, breakEven} : null});
    }
    return {without, alternatives};
  }
  return {baseline, compare, level, xp};
}

function upgradeRateCell(rate) {
  return sortValue(number(rate) + ' XP/h', rate, true);
}

function upgradeDurationCell(seconds) {
  return typeof seconds === 'number' && Number.isFinite(seconds) ? sortValue(wikiSaveDuration(seconds), seconds, true) : '—';
}

function upgradeAcquisitionDetails(acquisition, linkFor) {
  if (!acquisition.work.size && !acquisition.gold) return '';
  const tasks = [...acquisition.work].map(([node, actions]) =>
    linkFor(node) + ' ×' + number(actions)).join('<br>');
  const cost = acquisition.gold ? '<br>Gold spent: ' + wikiSaveGP(acquisition.gold) +
    (acquisition.missingGold ? ' · Earn ' + wikiSaveGP(acquisition.missingGold) + ' (' + wikiSaveDuration(acquisition.goldSeconds) + ')' : ' · In wallet') : '';
  return '<details><summary>Acquisition steps</summary>' + tasks + cost + '</details>';
}

function upgradeTable(baseline, candidates, xp, linkFor, baselineTime = xp * 3600 / baseline) {
  const measured = candidates.filter(row => row.acquisition).map(row => ({
    ...row, roi: row.roi || upgradePayback(xp, baseline, row.after.rate, row.acquisition.seconds),
  })).filter(row => row.roi).sort((a,b) => b.roi.saved - a.roi.saved);
  const unknown = candidates.filter(row => !row.acquisition).sort((a,b) => b.after.rate - a.after.rate);
  const winner = measured.find(row => row.roi.saved > 0);
  const summary = '<p><strong>Keep current setup:</strong> ' + wikiSaveDuration(baselineTime) +
    (winner ? ' · <strong>Best measured upgrade:</strong> ' + linkFor(winner.node) + ' saves ' + wikiSaveDuration(winner.roi.saved) :
      ' · No priced upgrade in this comparison saves time before the goal.') + '</p>';
  const ranked = measured.length ? table(['Upgrade','Starting action','Starting XP/h','Setup time','Break-even','Time to goal','Time saved'], measured.map(row => [
    linkFor(row.node) + (row.replaces ? '<br><small>Replaces ' + linkFor(row.replaces) + '</small>' : '') +
      upgradeAcquisitionDetails(row.acquisition, linkFor),
    row.after.node ? linkFor(row.after.node) : 'Selected fight',
    upgradeRateCell(row.after.rate), upgradeDurationCell(row.acquisition.seconds), upgradeDurationCell(row.roi.breakEven),
    upgradeDurationCell(row.roi.withUpgrade), sortValue((row.roi.saved < 0 ? '−' : '') +
      wikiSaveDuration(Math.abs(row.roi.saved)), row.roi.saved, true),
  ]), true) : '';
  const uncertain = unknown.length ? '<details><summary>' + number(unknown.length) + ' faster options with unknown acquisition time</summary>' +
    table(['Upgrade','XP/h'], unknown.map(row => [linkFor(row.node), upgradeRateCell(row.after.rate)]), true) + '</details>' : '';
  return summary + ranked + uncertain;
}

function upgradeSaveAdvisor(save, analysis, container) {
  const skills = [...analysis.training.keys()].filter(id => analysis.profile.levelFor(id) < 99);
  const active = bare(save.activeSkill);
  if (!skills.length) {
    container.textContent = 'No unfinished skill has a training rate this calculator can compare.';
    return;
  }
  container.innerHTML = '<p>Compare permanent shop boosts, toolbelt changes and Astrology choices you can claim. The goal uses your exact saved XP.</p>' +
    '<form class="combat-reference-controls"><label>Skill <select name="skill">' +
    skills.map(id => '<option value="' + escape(id) + '"' + (id === active ? ' selected' : '') + '>' + escape(id) + '</option>').join('') +
    '</select></label><label>Goal level <input type="number" name="level" min="2" max="99" required></label>' +
    '<button type="submit">Compare upgrades</button></form><div aria-live="polite"></div>' +
    '<p>Compares actions again at each level as you train. Other skill levels and quest progress stay as in your save. Rate estimates include modeled supply replacement. Setup time uses banked materials and gold before gathering more, and excludes XP earned while preparing.</p>' +
    '<p>For combat gear, open <a href="#/save?view=combat">Combat Planner</a>, simulate a target and choose <strong>Compare upgrade payback</strong>.</p>';
  const form = container.querySelector('form'), output = form.nextElementSibling;
  const cache = new Map();
  const linkFor = node => {
    const constellation = node.type === 'AstrologyNode' && astrologyNodeParent(node);
    return (constellation ? link(constellation, false) + ' · ' : '') + link(node, false);
  };
  const render = () => {
    const id = form.elements.skill.value;
    if (!cache.has(id)) cache.set(id, upgradeTrainingSnapshot(save, analysis, id));
    const snapshot = cache.get(id);
    if (!snapshot) {
      output.textContent = 'The current action or its supplies lack a comparable XP rate for this skill.';
      return;
    }
    const goal = Number(form.elements.level.value);
    const xp = trainingXP(goal) - snapshot.xp;
    if (xp <= 0) {
      output.textContent = 'You have already reached this level. Choose a higher goal.';
      return;
    }
    const plan = snapshot.compare(goal);
    if (!plan) {
      output.textContent = 'The modeled route does not reach the selected goal. Try a lower level.';
      return;
    }
    output.innerHTML = '<p><strong>' + number(xp) + ' XP left</strong> · Current action: ' + linkFor(snapshot.baseline.node) +
      ' · ' + number(snapshot.baseline.rate) + ' XP/h</p>' +
      upgradeTable(snapshot.baseline.rate, plan.alternatives, xp, linkFor, plan.without);
  };
  const setGoal = () => {
    const level = analysis.profile.levelFor(form.elements.skill.value);
    form.elements.level.min = level+1;
    form.elements.level.value = Math.min(level+5,99);
  };
  let revision = 0;
  const schedule = () => {
    const request = ++revision;
    output.textContent = 'Comparing training routes…';
    requestAnimationFrame(() => {
      if (output.isConnected && request === revision) render();
    });
  };
  form.elements.skill.addEventListener('change', () => {setGoal(); schedule();});
  form.addEventListener('submit', event => {event.preventDefault(); schedule();});
  setGoal();
  schedule();
}

function combatUpgradeSustainedRate(result, build, skill, model) {
  if (!result || result.benchmark || result.deaths !== 0 || !(result.kills > 0)) return null;
  const rate = combatPlannerRate(result, build, skill);
  if (!(rate?.xp > 0)) return null;
  if (!model) return rate.xp;
  // Prayer point replenishment is outside the modeled repeatable item routes.
  if (build.input.prayer || build.input.prayer2) return null;
  const consumables = [[build.input.food?.id, rate.food],
    [build.ammo?.id, rate.attacks], ...build.runes.map(rune => [rune.Item, rune.Quantity * rate.attacks])];
  let replenishment = 0;
  for (const [id, perHour] of consumables) {
    if (!id || !perHour) continue;
    const route = model.paths.get(id);
    if (!route || (route.cash > 0 && !(model.gpPerSecond > 0))) return null;
    replenishment += perHour * (route.seconds + (route.cash ? route.cash / model.gpPerSecond : 0));
  }
  return rate.xp / (1 + replenishment / 3600);
}

function combatUpgradeComparison(target, current, skill, context) {
  const profile = context.profile;
  const save = context.save;
  if (Object.entries(current.input.levels).some(([id, value]) => value !== context.levels[id])) return null;
  if (current.input.equipment.some(item => !context.stock.has(item.id))) return null;
  profile.mining ||= wikiSaveMining(save, profile);
  context.upgradeModel ||= moneySourceModel(null, null, null, false, profile);
  const model = context.upgradeModel;
  const acquire = upgradeResources(save, {...profile, stock:context.stock}, model);
  const baselineResult = combatPlannerFight(target.node, target.area, current, 192, 26886380);
  const baseline = combatUpgradeSustainedRate(baselineResult, current, skill, model);
  if (!baseline) return null;
  const farmScale = combatPlannerRate(baselineResult, current, skill).xp / baseline;
  const input = current.input, candidates = [];
  const equipGates = (node, slots) => profile.eligible(node, null, {slots, stock:context.stock, style:current.style});
  if (!equipGates(target.node, input.slots) || target.area && !equipGates(target.area, input.slots)) return null;
  for (const item of byType.get('Item') || []) {
    const cap = combatEquipCap(item);
    if (!cap || cap.ConsumesOn?.length || bare(cap.Type) === 'Ammo' || input.equipment.includes(item)) continue;
    for (const slot of byType.get('EquipmentSlot') || []) {
      if (slot.data.FitsType !== cap.Type || !equipGates(slot, input.slots)) continue;
      const slots = new Map(input.slots);
      const replaces = slots.get(slot.id);
      slots.set(slot.id, item);
      let weapon = input.weapon, stance = input.stance;
      if (bare(slot.id) === 'Weapon') {
        weapon = item;
        const type = item.data.Capabilities?.['MelvorBase:Weapon']?.Type;
        const stances = (publicNode('WeaponType', type)?.data.Stances || []).map(id => publicNode('AttackStance', id));
        stance = stances.find(option => option?.id === input.stance.id) ||
          stances.find(option => option?.data.CombatStyle === input.stance.data.CombatStyle);
        if (!stance) continue;
      }
      const equipment = [...slots.values()];
      if (equipment.some(piece => combatEquipCap(piece).OccupiesSlots?.some(id => slots.has(id)) || !equipGates(piece, slots))) continue;
      if (!equipGates(target.node, slots) || (target.area && !equipGates(target.area, slots))) continue;
      const alternative = combatPlannerBuild({...input, equipment, slots, weapon, stance});
      if (alternative.invalid.length) continue;
      const result = combatPlannerFight(target.node, target.area, alternative, 192, 26886380);
      const improved = combatUpgradeSustainedRate(result, alternative, skill, model);
      if (!(improved > baseline)) continue;
      const path = acquire([{item, seconds:1}]);
      const p = 1 - (baselineResult.reward.drops.get(item.id)?.miss ?? 1);
      // A direct drop is estimated by rolls to the first copy, not by average stack size.
      const lootTime = p > 0 ? 1 + farmScale * baselineResult.time / (baselineResult.kills * p) : Infinity;
      const loot = lootTime < (path?.seconds ?? Infinity)
        ? {seconds:lootTime, gold:0, work:new Map([[target.node,1/p]])} : null;
      candidates.push({node:item, replaces, after:{rate:improved}, acquisition:loot || path});
    }
  }
  return {baseline, candidates};
}

function combatUpgradePanel(container, target, initial, comparison, A, B, skill, context) {
  if (target.kind) return;
  const base = combatUpgradeSustainedRate(initial, A, skill, null);
  const candidate = B && combatUpgradeSustainedRate(comparison, B, skill, null);
  container.innerHTML = '<details><summary><strong>Compare upgrade payback</strong></summary>' +
    '<p>Choose how much XP to earn from this encounter. The comparison includes acquisition time and requires a modeled fight with zero sampled deaths. Zero sampled deaths alone does not establish idle safety.</p>' +
    '<form class="combat-reference-controls"><label>XP goal <input name="xp" type="number" min="1" max="1000000000" step="1" required value="' +
      Math.min(1000000000, Math.max(1, Math.round((base || 10000) * 10))) + '"></label>' +
    (candidate ? '<label>Setup B preparation (minutes) <input name="minutes" type="number" min="0" max="1000000" step="any" value="0" required></label>' : '') +
    '<button type="submit">Compare upgrades</button></form><div aria-live="polite"></div></details>';
  const form = container.querySelector('form'), output = form.nextElementSibling;
  let evaluated;
  let revision = 0;
  form.addEventListener('submit', event => {
    event.preventDefault();
    const xp = Number(form.elements.xp.value);
    const minutes = Number(form.elements.minutes?.value || 0);
    const request = ++revision;
    output.textContent = 'Comparing rates and acquisition…';
    requestAnimationFrame(() => {
      if (!output.isConnected || request !== revision) return;
      const linkFor = node => link(node, !context);
      const result = [];
      if (candidate && base) {
        const roi = upgradePayback(xp, base, candidate, minutes * 60);
        if (roi) result.push('<h3>Setup A vs Setup B</h3><p>Fight time only. Include any extra preparation in Setup B’s time.</p>' +
          table(['Setup A XP/h','Setup B XP/h','Without upgrade','With upgrade','Break-even','Time saved'], [[
            upgradeRateCell(base), upgradeRateCell(candidate), upgradeDurationCell(roi.without),
            upgradeDurationCell(roi.withUpgrade), upgradeDurationCell(roi.breakEven),
            (roi.saved < 0 ? '−' : '') + wikiSaveDuration(Math.abs(roi.saved)),
          ]]));
      }
      if (context && base) {
        if (evaluated === undefined) evaluated = combatUpgradeComparison(target, A, skill, context);
        result.push('<h3>Single-slot upgrades from your save</h3>' + (evaluated
          ? '<p>Uses your bank, currently eligible equipment and recipes, or drops from this fight. XP/h includes modeled food, ammo and runes. Consumable preservation is excluded. Results use 192 trials per setup.</p>' +
            upgradeTable(evaluated.baseline, evaluated.candidates, xp, linkFor)
          : '<p>There is no supported, repeatable baseline for this target and setup. Use the saved levels and owned equipment in Setup A, and check your supplies or active prayers.</p>'));
      }
      output.innerHTML = result.join('') || (base
        ? '<p>Import a save to rank gear by acquisition time, or enable a valid Setup B to enter preparation time yourself.</p>'
        : '<p>This encounter or loadout does not have a comparable simulated XP rate.</p>');
    });
  });
}
