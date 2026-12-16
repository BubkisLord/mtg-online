// Dev only (table-dev.html): mock states built from docs/sample-state*.json plus real card data, and a
// tiny local reducer so sandbox actions (drag, tap, draw, life…) feel real without a game server.

const named = async (name) => { const r = await fetch(`/api/cards/named?name=${encodeURIComponent(name)}`); return r.ok ? r.json() : null; };
let uidN = 1;
const newUid = () => `m${(uidN++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const baseObj = (o) => ({ tapped: false, faceDown: false, face: 0, counters: {}, attachedTo: null, damage: 0, summoningSick: false, isCommander: false, commanderId: null, token: null, temp: { pt: null, keywords: [] }, revealedTo: [], attacking: null, note: '', revealed: false, ...o });

export async function loadMock(kind) {
  const big = kind === 'ffa8';
  if (big) kind = 'ffa';
  const file = kind === 'ffa' ? '/table/mock-sample-state-ffa.json' : '/table/mock-sample-state.json';
  let st = null;
  try { const r = await fetch(file); if (r.ok) st = await r.json(); } catch { /* not served */ }
  if (!st) throw new Error(`Could not load ${file}`);
  st = structuredClone(st);
  if (big) { // eight players: four more seats, each copying an opponent's board
    const names = ['Riley', 'Jordan', 'Casey', 'Morgan'];
    const opps = st.players.filter((p) => p.id !== st.you);
    for (let i = 0; i < 4; i++) {
      const src = opps[i % opps.length], id = `pmock${i}`;
      st.players.push({ ...structuredClone(src), id, name: names[i], account: names[i].toLowerCase(), life: 40 - i * 3 });
      st.zones.byPlayer[id] = structuredClone(st.zones.byPlayer[src.id]);
      for (const u of [...st.zones.battlefield]) { const o = st.objects[u]; if (o.controller !== src.id || o.attachedTo) continue; const nu = `${u}x${i}`; st.objects[nu] = { ...structuredClone(o), uid: nu, owner: id, controller: id, attacking: null }; st.zones.battlefield.push(nu); }
    }
  }
  const me = st.you;
  const opp = st.players.find((p) => p.id !== me).id;
  const lib = {}; // pid -> [card ids] hidden library
  const add = (card, o) => { st.cards[card.id] = card; const uid = newUid(); st.objects[uid] = baseObj({ uid, card: card.id, owner: o.owner, controller: o.controller ?? o.owner, ...o }); return uid; };
  const cards = {};
  const want = ['Goblin Guide', 'Monastery Swiftspear', 'Lightning Bolt', 'Mountain', 'Plains', 'Island', 'Pacifism', 'Jace, Vryn\'s Prodigy', 'Counterspell', 'Lava Spike', 'Shock', 'Hallowed Fountain', 'Detention Sphere', 'Hellrider', 'Wrath of God', 'Sol Ring', 'Command Tower', 'Swords to Plowshares'];
  await Promise.all(want.map(async (n) => { const c = await named(n); if (c) cards[n] = c; }));
  const C = (n) => cards[n];

  if (kind !== 'ffa') {
    const bf = st.zones.battlefield;
    // richer board: piles, tapped, attacking, aura on the opponent's creature, planeswalker, stack
    for (let i = 0; i < 3; i++) bf.push(add(C('Mountain'), { owner: opp, zone: 'battlefield', tapped: i < 2 }));
    bf.push(add(C('Goblin Guide'), { owner: opp, zone: 'battlefield', attacking: me, tapped: true }));
    const swift = add(C('Monastery Swiftspear'), { owner: opp, zone: 'battlefield' });
    bf.push(swift);
    bf.push(add(C('Plains'), { owner: me, zone: 'battlefield' }));
    bf.push(add(C('Plains'), { owner: me, zone: 'battlefield', tapped: true }));
    bf.push(add(C('Hallowed Fountain'), { owner: me, zone: 'battlefield', tapped: true }));
    bf.push(add(C('Pacifism'), { owner: me, zone: 'battlefield', attachedTo: swift }));
    bf.push(add(C('Detention Sphere'), { owner: me, zone: 'battlefield' }));
    bf.push(add(C('Jace, Vryn\'s Prodigy'), { owner: me, zone: 'battlefield', counters: {}, face: 1, note: 'Flipped last turn' }));
    const jace = bf.at(-1); st.objects[jace].counters = { loyalty: 5 };
    st.zones.stack.push(add(C('Lightning Bolt'), { owner: opp, zone: 'stack' }));
    const gy = st.zones.byPlayer[me].graveyard;
    gy.push(add(C('Counterspell'), { owner: me, zone: 'graveyard' }), add(C('Swords to Plowshares'), { owner: me, zone: 'graveyard' }));
    st.zones.byPlayer[opp].graveyard.push(add(C('Lava Spike'), { owner: opp, zone: 'graveyard' }), add(C('Shock'), { owner: opp, zone: 'graveyard' }));
    st.zones.exile.push(add(C('Hellrider'), { owner: opp, zone: 'exile' }));
    const pMe = st.players.find((p) => p.id === me); pMe.counts.graveyard = 2; pMe.manaPool.W = 1; pMe.manaPool.U = 2;
    const pOpp = st.players.find((p) => p.id === opp); pOpp.counts.graveyard += 2; pOpp.counts.exile = 1; pOpp.life = 14; pOpp.poison = 2;
    st.turn.active = opp; st.turn.step = 'attackers';
  }
  const known = Object.values(cards).map((c) => c.id).concat(Object.keys(st.cards));
  for (const p of st.players) lib[p.id] = Array.from({ length: p.counts.library }, (_, i) => known[(i * 7 + p.id.length) % known.length]);

  if (kind === 'mulligan') {
    st.phase = 'mulligan';
    st.turn = { number: 0, active: st.firstPlayer, step: null };
    for (const p of st.players) { p.kept = p.id !== me ? Math.random() > 0.5 : false; p.mulligans = 0; p.toBottom = 0; }
    const hand = st.zones.byPlayer[me].hand;
    while (hand.length < 7) { const id = lib[me].shift(); hand.push(add(st.cards[id], { owner: me, zone: 'hand' })); }
    st.zones.stack = [];
  }
  if (kind !== 'peek') st.peek = null;
  if (kind === 'results') {
    st.phase = 'ended';
    st.winner = me;
    st.players.find((p) => p.id !== me).life = 0;
    st.results = { life: Object.fromEntries(st.players.map((p) => [p.id, p.id === me ? [20, 20, 18, 18, 15, 16, 18] : [20, 17, 17, 12, 9, 4, 0]])) };
  }
  return { state: st, lib };
}

// apply a sandbox action locally; returns the events it produced
export function applyMock(world, a) {
  const st = world.state, me = st.you;
  const P = (id) => st.players.find((p) => p.id === id);
  const ev = [];
  let seq = (st.log.at(-1)?.seq || 0);
  const E = (type, f) => { const e = { seq: ++seq, at: Date.now(), type, by: me, manual: true, ...f }; ev.push(e); st.log.push(e); if (st.log.length > 100) st.log.shift(); return e; };
  const name = (uid) => { const o = st.objects[uid]; return o?.token?.name || st.cards[o?.card]?.name || 'a card'; };
  const removeFrom = (uid) => {
    const z = st.zones;
    for (const list of [z.battlefield, z.stack, z.exile, ...Object.values(z.byPlayer).flatMap((b) => [b.hand, b.graveyard, b.command, b.libraryTop])]) {
      if (!list) continue; const i = list.indexOf(uid); if (i >= 0) list.splice(i, 1);
    }
    if (st.peek) st.peek.uids = st.peek.uids.filter((u) => u !== uid);
  };
  const recount = () => { for (const p of st.players) { const b = st.zones.byPlayer[p.id]; p.counts.graveyard = b.graveyard.length; p.counts.command = b.command.length; p.counts.exile = st.zones.exile.filter((u) => st.objects[u]?.owner === p.id).length; if (b.hand) p.counts.hand = b.hand.length; p.counts.library = world.lib[p.id].length; } };
  const moveTo = (uid, to, { index = 0, faceDown = false } = {}) => {
    const o = st.objects[uid]; if (!o) return;
    const from = o.zone;
    removeFrom(uid);
    delete st.objects[uid];
    if (o.token && to !== 'battlefield') { E('zoneChange', { uid, newUid: null, from, to, owner: o.owner, text: `${name(uid)} ceases to exist.` }); return; }
    if (to === 'library') { world.lib[o.owner].splice(index === -1 ? world.lib[o.owner].length : index, 0, o.card); E('zoneChange', { uid, newUid: null, from, to, owner: o.owner, text: `${P(me).name} puts a card on the ${index === -1 ? 'bottom' : 'top'} of their library.` }); recount(); return; }
    const nu = newUid();
    st.objects[nu] = baseObj({ uid: nu, card: o.card, token: o.token, owner: o.owner, controller: to === 'battlefield' || to === 'stack' ? me : o.owner, zone: to, faceDown, isCommander: o.isCommander, commanderId: o.commanderId });
    const z = st.zones, b = z.byPlayer[o.owner];
    ({ battlefield: z.battlefield, stack: z.stack, exile: z.exile, hand: b.hand, graveyard: b.graveyard, command: b.command })[to]?.push(nu);
    E('zoneChange', { uid, newUid: nu, card: o.card, from, to, owner: o.owner, text: `${P(me).name} moves ${name(nu)} from ${from} to ${to}.` });
    recount();
  };
  const draw = (pid, n) => { for (let i = 0; i < n && world.lib[pid].length; i++) { const id = world.lib[pid].shift(); const u = newUid(); st.objects[u] = baseObj({ uid: u, card: id, owner: pid, controller: pid, zone: 'hand' }); st.zones.byPlayer[pid].hand?.push(u); } E('draw', { pid, n, text: `${P(pid).name} draws ${n}.` }); recount(); };
  const o = a.uid && st.objects[a.uid];
  switch (a.type) {
    case 'move': moveTo(a.uid, a.to, a); break;
    case 'cast': moveTo(a.uid, a.to || 'stack', a); break;
    case 'tap': if (o) { o.tapped = a.tapped ?? !o.tapped; E('tap', { uid: a.uid, tapped: o.tapped, text: `${name(a.uid)} ${o.tapped ? 'taps' : 'untaps'}.` }); } break;
    case 'untapAll': for (const u of st.zones.battlefield) if (st.objects[u].controller === me) st.objects[u].tapped = false; E('untapAll', { text: `${P(me).name} untaps everything.` }); break;
    case 'flip': if (o) o.faceDown = !o.faceDown; break;
    case 'transform': if (o) o.face = o.face ? 0 : 1; break;
    case 'attach': if (o) o.attachedTo = a.to; break;
    case 'control': if (o) o.controller = a.to; break;
    case 'counter':
      if (a.pid) { const p = P(a.pid); if (a.kind === 'poison') p.poison = Math.max(0, p.poison + a.delta); else p.counters[a.kind] = Math.max(0, (p.counters[a.kind] || 0) + a.delta); }
      else if (o) { o.counters[a.kind] = Math.max(0, (o.counters[a.kind] || 0) + a.delta); if (!o.counters[a.kind]) delete o.counters[a.kind]; }
      E('counter', { ...a, text: `Counter ${a.kind} ${a.delta > 0 ? '+' : ''}${a.delta}.` }); break;
    case 'life': { const p = P(a.pid); p.life += a.delta; E('life', { pid: a.pid, delta: a.delta, life: p.life, text: `${p.name} ${a.delta > 0 ? 'gains' : 'loses'} ${Math.abs(a.delta)} life (${p.life}).` }); break; }
    case 'cmdDamage': { const p = P(a.pid); p.commanderDamage[a.from] = Math.max(0, (p.commanderDamage[a.from] || 0) + a.delta); break; }
    case 'token': for (let i = 0; i < (a.count || 1); i++) { const u = newUid(); st.objects[u] = baseObj({ uid: u, card: null, owner: me, controller: me, zone: 'battlefield', token: { name: a.name, pt: a.pt, colors: a.colors, types: a.types, text: a.text } }); st.zones.battlefield.push(u); E('token', { uid: u, text: `${P(me).name} creates a ${a.name} token.` }); } break;
    case 'draw': draw(me, a.n || 1); break;
    case 'mill': for (let i = 0; i < a.n; i++) { const id = world.lib[me].shift(); if (!id) break; const u = newUid(); st.objects[u] = baseObj({ uid: u, card: id, owner: me, controller: me, zone: 'graveyard' }); st.zones.byPlayer[me].graveyard.push(u); } E('mill', { pid: me, n: a.n, text: `${P(me).name} mills ${a.n}.` }); recount(); break;
    case 'shuffle': world.lib[me].sort(() => Math.random() - 0.5); E('shuffle', { pid: me, text: `${P(me).name} shuffles.` }); break;
    case 'peek': {
      if (a.of) { const uids = []; for (let i = 0; i < P(a.of).counts.hand; i++) { const u = newUid(); st.objects[u] = baseObj({ uid: u, card: world.lib[a.of][i], owner: a.of, controller: a.of, zone: 'hand' }); uids.push(u); } st.peek = { uids, from: 'hand', of: a.of, reason: 'look at hand' }; break; }
      const n = Math.min(a.n, world.lib[me].length); const uids = [];
      for (let i = 0; i < n; i++) { const u = newUid(); st.objects[u] = baseObj({ uid: u, card: world.lib[me][i], owner: me, controller: me, zone: 'library' }); uids.push(u); }
      st.peek = { uids, from: 'library', of: me, reason: a.n >= 99 ? 'search' : `look at the top ${n}` }; break;
    }
    case 'peekDone': {
      if (st.peek?.from === 'library') {
        const card = (u) => st.objects[u]?.card;
        const n = st.peek.uids.length + 0;
        const rest = world.lib[me].slice(n);
        const gone = (a.graveyard || []).map((u) => { const nu = newUid(); st.objects[nu] = baseObj({ uid: nu, card: card(u), owner: me, controller: me, zone: 'graveyard' }); st.zones.byPlayer[me].graveyard.push(nu); return u; });
        world.lib[me] = [...(a.top || []).map(card), ...rest, ...(a.bottom || []).map(card)];
        for (const u of [...(a.top || []), ...(a.bottom || []), ...gone]) delete st.objects[u];
      }
      st.peek = null; recount(); break;
    }
    case 'reveal': E('reveal', { uid: a.uid, card: o?.card, text: `${P(me).name} reveals ${name(a.uid)}.` }); break;
    case 'mana': { const p = P(me); p.manaPool[a.color] = Math.max(0, (p.manaPool[a.color] || 0) + a.delta); break; }
    case 'pt': if (o) o.temp = { pt: a.pt, keywords: a.keywords || [] }; break;
    case 'attack': if (o) { o.attacking = a.target; o.attackPerm = a.target ? a.at || null : null; if (a.target) o.tapped = true; } break;
    case 'note': if (o) o.note = a.text; break;
    case 'nextStep': {
      const S = ['untap', 'upkeep', 'draw', 'main1', 'beginCombat', 'attackers', 'blockers', 'damage', 'endCombat', 'main2', 'end', 'cleanup'];
      const i = S.indexOf(st.turn.step);
      if (i >= S.length - 1) return applyMock(world, { type: 'endTurn' });
      st.turn.step = S[i + 1];
      E('step', { step: st.turn.step, active: st.turn.active, text: `${P(st.turn.active).name}: ${st.turn.step}.` });
      if (st.turn.step === 'draw') draw(st.turn.active, 1);
      if (st.turn.step === 'endCombat') for (const u of st.zones.battlefield) st.objects[u].attacking = null;
      break;
    }
    case 'endTurn': {
      const ids = st.players.map((p) => p.id); const next = ids[(ids.indexOf(st.turn.active) + 1) % ids.length];
      for (const u of st.zones.battlefield) { st.objects[u].attacking = null; if (st.objects[u].controller === next) st.objects[u].tapped = false; }
      st.turn = { number: st.turn.number + 1, active: next, step: 'main1' };
      E('turn', { number: st.turn.number, active: next, text: `Turn ${st.turn.number}: ${P(next).name}.` });
      for (const p of st.players) p.landsPlayed = 0;
      break;
    }
    case 'keep': { const p = P(me); p.kept = true; const free = st.mode.freeMulligan; p.toBottom = free ? Math.max(0, p.mulligans - 1) : p.mulligans; E('keep', { pid: me, text: `${p.name} keeps.` }); if (!p.toBottom) maybeStart(); break; }
    case 'mulligan': { const p = P(me); p.mulligans++; const hand = st.zones.byPlayer[me].hand; for (const u of hand.splice(0)) { world.lib[me].push(st.objects[u].card); delete st.objects[u]; } world.lib[me].sort(() => Math.random() - 0.5); for (let i = 0; i < 7; i++) { const id = world.lib[me].shift(); const u = newUid(); st.objects[u] = baseObj({ uid: u, card: id, owner: me, controller: me, zone: 'hand' }); hand.push(u); } E('mulligan', { pid: me, n: p.mulligans, text: `${p.name} mulligans.` }); recount(); break; }
    case 'bottom': for (const u of a.uids) moveTo(u, 'library', { index: -1 }); P(me).toBottom = 0; maybeStart(); break;
    case 'chat': E('chat', { pid: me, message: a.text, text: `${P(me).name}: ${a.text}` }); break;
    case 'emote': E('emote', { pid: me, kind: a.kind, text: `${P(me).name}: ${a.kind}` }); break;
    case 'concede': P(me).conceded = true; st.phase = 'ended'; st.winner = st.players.find((p) => p.id !== me).id; break;
    case 'rematch': location.reload(); break;
    default: console.warn('mock: unhandled action', a);
  }
  function maybeStart() {
    for (const p of st.players) p.kept = true;
    st.phase = 'playing'; st.turn = { number: 1, active: st.firstPlayer, step: 'main1' };
    E('turn', { number: 1, active: st.firstPlayer, text: `Turn 1: ${P(st.firstPlayer).name}.` });
  }
  return ev;
}
