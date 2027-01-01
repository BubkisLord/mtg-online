// The players' seats: plates (life, counters, emblems, commander damage) and piles (library, graveyard, exile, command zone).
// A part of the game table: mountTable (table.js) installs it and shares its state through `tp`. Split out of table.js on 27 Dec 2026.
import { EMBLEM_ICON, shortSource } from './table.js';
import { renderCard } from '../card-frame.js';
import { backOf } from '../sleeves.js';
import { damageAhead, spellDamage } from './say.js';
import { h, esc, cardOf, cardName, playerColour, initials, ICON, manaPipHTML, cardBack, COLORS, COLOR_NAME, plural } from './util.js';

export function installSeats(tp, { ctx, openCardMenu }) {
  // A tap on a card in hand raises it (and keeps it up); null puts it down
  function tapHand(uid) {
    if (!uid && !ctx.handTapped) return;
    clearTimeout(tp.handHoverTimer);
    ctx.handTapped = uid; ctx.handHover = uid;
    tp.layoutHandNodes();
  }
  function setHandHover(uid, leaving) {
    clearTimeout(tp.handHoverTimer);
    if (tp.drag.active) return;
    if (uid == null) {
      tp.handHoverTimer = setTimeout(() => { if (ctx.handHover === leaving) { ctx.handHover = null; tp.layoutHandNodes(); } }, 70);
      return;
    }
    if (ctx.handHover !== uid) { ctx.handHover = uid; tp.layoutHandNodes(); }
  }
  function setPileHover(key, leaving) {
    clearTimeout(tp.pileTimer);
    if (tp.drag.active) return;
    if (key == null) { tp.pileTimer = setTimeout(() => { if (ctx.hoverPile === leaving) { ctx.hoverPile = null; tp.layoutField(); } }, 120); return; }
    if (ctx.hoverPile !== key) { ctx.hoverPile = key; tp.layoutField(); }
  }
  // whose side of the table this is: mine; the seat a replay is seen from (state.seat); else the first player's
  function selfId() { const id = ctx.me || ctx.state.seat; return id && ctx.state.players.some((p) => p.id === id) ? id : ctx.state.players[0]?.id; }
  function opponents() {
    const ps = ctx.state.players, me0 = selfId();
    const i = ps.findIndex((p) => p.id === me0);
    return [...ps.slice(i + 1), ...ps.slice(0, Math.max(0, i))].filter((p) => p.id !== me0);
  }
  const isCommander = () => !!(ctx.state.mode?.commander || ctx.state.options?.mode === 'commander');
  function buildPlate(pid, mine) {
    const plate = h(`div.tb-plate${mine ? '.mine' : '.opp'}`, { dataset: { pid } });
    const portrait = h('button.tb-portrait', { type: 'button', dataset: { act: 'player-menu', pid }, title: 'Player tools' }, h('span.tb-mono'), h('span.tb-ring'));
    const name = h('div.tb-pname');
    const life = h('div.tb-life', { dataset: { pid } },
      h('button.tb-lifebtn.minus', { type: 'button', dataset: { act: 'life', pid, d: '-1' }, 'aria-label': 'Lose 1 life', text: '−' }),
      h('span.tb-life-n'), h('span.tb-life-next'),
      h('button.tb-lifebtn.plus', { type: 'button', dataset: { act: 'life', pid, d: '1' }, 'aria-label': 'Gain 1 life', text: '+' }),
      h('span.tb-life-delta'));
    const chips = h('div.tb-chips');
    const info = h('div.tb-pinfo', {}, name, chips);
    plate.append(portrait, life, info);
    const parts = { plate, portrait, name, life, chips, badge: h('b.tb-dmgbadge', { hidden: true }) };
    if (!mine) {
      parts.handbacks = h('div.tb-handbacks', { dataset: { pile: 'hand', pid }, title: 'Cards in hand' });
      parts.minipiles = h('div.tb-minipiles');
      for (const z of ['library', 'graveyard', 'exile', 'command']) parts.minipiles.append(makePile(pid, z, true));
      plate.append(parts.handbacks, parts.minipiles);
      parts.foot = h('div.tb-seatfoot', {}, h('div.tb-cmdrow')); // with several opponents: their commander, and their piles beside it
    } else {
      parts.mana = h('div.tb-mana');
      plate.append(parts.mana);
    }
    plate.append(parts.badge);
    return parts;
  }
  const PILE_LABEL = { library: 'Library', graveyard: 'Graveyard', exile: 'Exile', command: 'Command' };
  const PILE_ICON = { library: ICON.library, graveyard: ICON.grave, exile: ICON.exile, command: ICON.crown };
  function makePile(pid, zone, mini) {
    const p = h(`div.tb-pile${mini ? '.mini' : ''}`, { dataset: { pile: zone, pid, drop: zone, owner: pid } },
      h('div.tb-pile-card', {}, h('span.tb-pile-glyph', { html: PILE_ICON[zone] }), h('div.tb-pile-top'), h('span.tb-pile-n')),
      mini ? null : h('div.tb-pile-cap', { text: PILE_LABEL[zone] }));
    p.dataset.act = 'pile';
    p.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const top = pileUids(pid, zone).at(zone === 'graveyard' ? -1 : 0);
      if (zone === 'library') { tp.openLibraryMenu(pid, p); return; }
      if (top) openCardMenu(top, p);
    });
    // drag the top card of your own graveyard / exile / command pile
    tp.drag.bind(p, () => {
      if (pid !== ctx.me || zone === 'library') return null;
      const top = pileUids(pid, zone).at(zone === 'graveyard' ? -1 : 0);
      return top ? { uid: top, from: zone } : null;
    });
    return p;
  }
  function pileUids(pid, zone) {
    const z = ctx.state.zones;
    if (zone === 'exile') return z.exile.filter((u) => ctx.state.objects[u]?.owner === pid);
    return z.byPlayer?.[pid]?.[zone] || [];
  }
  function updatePile(p, pid, zone) {
    const pl = ctx.state.players.find((x) => x.id === pid);
    const uids = zone === 'library' ? (ctx.state.zones.byPlayer?.[pid]?.libraryTop || []) : pileUids(pid, zone);
    const n = zone === 'library' ? (pl?.counts?.library ?? 0) : uids.length;
    const top = zone === 'graveyard' ? uids.at(-1) : uids[0];
    const box = p.querySelector('.tb-pile-top');
    const depth = Math.min(6, Math.ceil(n / 8));
    const sig = `${zone}|${top || ''}|${n > 0}|${pl?.sleeve || ''}`;
    p.style.setProperty('--depth', depth);
    if (box._sig !== sig) {
      box._sig = sig;
      box.replaceChildren();
      const obj = top && ctx.state.objects[top];
      const c = obj && cardOf(ctx.state, obj);
      if (n > 0 && c && !obj.faceDown) {
        const cn = renderCard(c, { size: 'stack', face: obj.face || 0 });
        cn.style.setProperty('--w', 'var(--pw)');
        box.append(cn);
      } else if (n > 0) box.append(cardBack('', pl?.sleeve));
      p.classList.toggle('revealed', zone === 'library' && !!c);
    }
    p.classList.toggle('is-empty', n === 0);
    p.querySelector('.tb-pile-n').textContent = n;
    let tax = '';
    let taxes = ''; // two commanders: a tax each, in the order they sit in the zone
    if (zone === 'command' && pl?.commanderTax) {
      const here = uids.map((u) => ctx.state.objects[u]).filter((o) => o?.isCommander);
      const by = here.map((o) => [cardName(cardOf(ctx.state, o)), 2 * (pl.commanderTax[o.commanderId] || 0)]);
      if (by.some(([, n]) => n)) { taxes = by.map(([, n]) => `+${n}`).join(' / '); tax = ` · tax: ${by.map(([nm, n]) => `${nm} +${n}`).join(', ')}`; }
    } else if (zone === 'command' && pl?.commanderCasts) { taxes = `+${pl.commanderCasts * 2}`; tax = ` · tax ${taxes}`; }
    const whose = pid === ctx.me ? '' : `${ctx.state.players.find((x) => x.id === pid)?.name || 'Their'}’s `;
    p.title = `${whose}${whose ? PILE_LABEL[zone].toLowerCase() : PILE_LABEL[zone]}: ${plural(n, 'card')}${tax}${pid === ctx.me ? (zone === 'library' ? ' · click for draw, mill, scry…' : ' · click to open, drag the top card out') : zone === 'library' ? '' : ' · click to open; right-click a card to play it if a card lets you'}`;
    p.classList.toggle('taxed', !!tax);
    p.dataset.tax = taxes;
    p.hidden = zone === 'command' && !isCommander();
    // another player's exile stays in view even when empty, so there is always somewhere to look (and click)
    if (p.classList.contains('mini') && zone === 'command') p.hidden = n === 0 && !isCommander();
  }
  // a player's emblems, the same one twice shown once (×2), in the order they got them
  function emblemGroups(p) {
    const out = [];
    (p.emblems || []).forEach((e, i) => {
      const same = out.find((g) => g.e.from === e.from && g.e.text === e.text && g.e.lasts === e.lasts);
      if (same) same.n++; else out.push({ e, i, n: 1 });
    });
    return out;
  }
  // An emblem as a card to read (opened from its chip): the card that made it lends its art.
  async function openEmblem(pid, i, anchor) {
    const p = ctx.state.players.find((x) => x.id === pid);
    const e = p?.emblems?.[i];
    if (!e || !ctx.preview?.openPreview) return;
    const name = e.from.replace(/ \(.*\)$/, '');
    const src = (e.card && ctx.state.cards?.[e.card]) || await ctx.preview.getCardByName?.(name).catch(() => null);
    const n = emblemGroups(p).find((g) => g.e.from === e.from && g.e.text === e.text)?.n || 1;
    const card = {
      id: src?.id || `emblem:${e.from}`, art: src?.art || src?.faces?.[0]?.art || null, artId: src?.artId, name: e.lasts ? `${shortSource(e.from)}'s effect` : `${shortSource(e.from)} emblem`,
      type: e.lasts ? `Effect — until ${e.lasts === 'eot' ? 'end of turn' : `${p.name}'s next turn`}` : 'Emblem', cost: '', colors: [], text: n > 1 ? `${e.text}\n(${p.name} has ${n} of these.)` : e.text,
      flavor: `${p.name} got it from ${e.from}.`, isEmblem: true, set: src?.set || 'EMBLEM', status: 'full',
    };
    ctx.preview.openPreview(card, { anchor });
  }
  function updatePlate(parts, p) {
    const { state } = ctx;
    const active = state.turn?.active === p.id, mineP = p.id === selfId();
    parts.plate.style.setProperty('--seat', playerColour(state, p.id));
    parts.plate.classList.toggle('active', active && state.phase === 'playing');
    parts.plate.classList.toggle('out', !!(p.lost || p.conceded));
    parts.plate.classList.toggle('offline', p.connected === false);
    parts.portrait.querySelector('.tb-mono').textContent = initials(p.name);
    const nameHtml = `<span class="tb-pn">${esc(p.name)}</span>${p.id === ctx.me ? '' : ''}${p.connected === false && !p.bot ? '<span class="tb-tag">away</span>' : ''}${p.lost || p.conceded ? `<span class="tb-tag">${p.conceded ? 'conceded' : 'out'}</span>` : ''}${state.suggestLoss?.pid === p.id && p.id !== ctx.me && !p.lost && !p.conceded ? `<span class="tb-tag danger" title="${esc(state.suggestLoss.text || '')}">${{ life: 'no life', poison: 'poisoned', commanderDamage: 'cmdr dmg', emptyLibrary: 'decked' }[state.suggestLoss.reason] || 'lost?'}</span>` : ''}`;
    if (parts.name._h !== nameHtml) { parts.name.innerHTML = nameHtml; parts.name._h = nameHtml; }
    const pend = ctx.lifePending.get(p.id);
    const lifeN = parts.life.querySelector('.tb-life-n');
    const lv = p.life + (pend?.delta || 0);
    if (lifeN.textContent !== String(lv)) {
      const was = Number(lifeN.textContent);
      lifeN.textContent = lv;
      if (lifeN.textContent && !Number.isNaN(was) && ctx.settings.duration) lifeN.animate([{ transform: 'scale(1.18)', color: lv < was ? '#ff9b85' : '#b9f0c4' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    }
    parts.life.classList.toggle('low', lv <= 5);
    const d = parts.life.querySelector('.tb-life-delta');
    d.textContent = pend?.delta ? (pend.delta > 0 ? `+${pend.delta}` : `${pend.delta}`) : '';
    d.classList.toggle('show', !!pend?.delta);
    d.classList.toggle('neg', (pend?.delta || 0) < 0);
    // chips: poison, counters, commander damage
    let ch = '';
    if (p.poison) ch += `<span class="tb-chip poison" title="Poison counters: ten and they lose" data-act="poison" data-pid="${esc(p.id)}">${p.poison} poison</span>`;
    if (state.monarch === p.id) ch += '<span class="tb-chip monarch" title="The monarch: draws a card at the beginning of their end step. Deal combat damage to them to take it.">Monarch</span>';
    if (state.initiative === p.id) ch += '<span class="tb-chip dungeon" title="The initiative: ventures into Undercity as their upkeep begins. Deal combat damage to them to take it.">Initiative</span>';
    if (p.dungeon) { const r = p.dungeon.rooms[p.dungeon.room]; ch += `<span class="tb-chip dungeon" title="${esc(`${p.dungeon.name}, room ${p.dungeon.room + 1} of ${p.dungeon.rooms.length}: ${r?.name} — ${r?.text}${r?.leads?.length ? ` Next: ${r.leads.map((j) => p.dungeon.rooms[j]?.name).join(' or ')}.` : ' The last room: the dungeon is completed once its ability resolves.'}`)}">Dungeon ${p.dungeon.room + 1}/${p.dungeon.rooms.length}</span>`; }
    if (p.dungeonsDone?.length) ch += `<span class="tb-chip dungeon done" title="${esc(`Completed: ${p.dungeonsDone.join(', ')}`)}">${p.dungeonsDone.length} dungeon${p.dungeonsDone.length === 1 ? '' : 's'} done</span>`;
    // emblems: a medallion each, named for the card that made it (two the same: ×2); click to read it
    for (const { e, i, n } of emblemGroups(p)) ch += e.from === 'The Ring' && p.ring
      ? `<span class="tb-chip emblem ring" title="${esc(`The Ring (tempted ${p.ring.times} time${p.ring.times === 1 ? '' : 's'}; Ring-bearer: ${p.ring.bearer && state.objects[p.ring.bearer] ? cardName(cardOf(state, state.objects[p.ring.bearer])) : 'none'}): ${e.text}`)}">The Ring ${p.ring.level}/4</span>`
      : `<button type="button" class="tb-chip emblem${e.lasts ? ' lasting' : ''}" data-act="emblem" data-pid="${esc(p.id)}" data-i="${i}" title="${esc(`${e.lasts ? `Until ${e.lasts === 'eot' ? 'end of turn' : 'their next turn'}` : 'Emblem'} from ${e.from}${n > 1 ? ` (×${n})` : ''}: ${e.text}\nClick to read it.`)}">${EMBLEM_ICON}<span>${esc(shortSource(e.from))}</span>${n > 1 ? `<b>×${n}</b>` : ''}</button>`;
    if (p.speed) ch += `<span class="tb-chip" title="Speed ${p.speed} of 4: goes up once on each of their turns in which an opponent loses life">${p.speed >= 4 ? 'Max speed' : `Speed ${p.speed}`}</span>`;
    for (const [k, v] of Object.entries(p.counters || {})) if (v && k !== 'poison') ch += `<span class="tb-chip" title="${esc(k)}">${esc(k[0].toUpperCase() + k.slice(1))} ${v}</span>`;
    if (isCommander()) {
      for (const src of commanderSources(p.id)) {
        const n = p.commanderDamage?.[src.uid] || 0;
        if (!n || (mineP && state.players.length > 2)) continue; // what was done to you stands on each opponent's own panel; the player menu changes any of it
        ch += `<button type="button" class="tb-chip cmd${n >= 15 ? ' hot' : ''}" style="--src:${src.colour}" data-act="cmd" data-pid="${esc(p.id)}" data-from="${esc(src.uid)}" title="Commander damage from ${esc(src.name)} (click +1, right-click −1)">${ICON.sword}<b>${n}</b></button>`;
      }
    }
    if (!mineP && state.players.length > 2) { // room for one quiet line: what their commander has done to you, else their deck
      const dealt = ctx.me ? Math.max(0, ...Object.entries(state.players.find((x) => x.id === ctx.me)?.commanderDamage || {}).filter(([k]) => k.startsWith(`cmd-${p.id}-`)).map(([, n]) => n)) : 0;
      if (dealt) ch = `<span class="tb-sub dealt">Dealt you ${dealt} of 21</span>${ch}`; else if (!ch && p.deckName) ch = `<span class="tb-sub">${esc(p.deckName)}</span>`;
    }
    if (parts.chips._h !== ch) { parts.chips.innerHTML = ch; parts.chips._h = ch; }
    if (parts.handbacks) {
      const n = p.counts?.hand ?? 0;
      const hb = `<span class="tb-hbfan">${Array.from({ length: Math.min(n, 5) }, (_, i) => `<i style="--i:${i - (Math.min(n, 5) - 1) / 2}"></i>`).join('')}</span><b>${n}</b><span class="tb-hbw">${n === 1 ? 'card' : 'cards'}</span>`;
      if (parts.handbacks._h !== hb) { parts.handbacks.innerHTML = hb; parts.handbacks._h = hb; }
      const { a, b, m } = backOf(p.sleeve);
      parts.handbacks.style.cssText = `--sl-hi: #${a}; --sl-lo: #${b}; --sl-metal: #${m}`;
      parts.handbacks.title = `${plural(n, 'card')} in hand`;
    }
    if (parts.foot) drawCommander(parts, p);
    if (parts.minipiles) for (const pile of parts.minipiles.children) updatePile(pile, p.id, pile.dataset.pile);
    if (parts.mana) {
      const pool = p.manaPool || {};
      const mh = COLORS.map((c) => `<button type="button" class="tb-mana-pip${pool[c] ? ' on' : ''}" data-act="mana" data-c="${c}" title="${COLOR_NAME[c]} mana: ${pool[c] || 0} (click +1, right-click −1)">${manaPipHTML(c)}<b>${pool[c] || 0}</b></button>`).join('');
      if (parts.mana._h !== mh) { parts.mana.innerHTML = mh; parts.mana._h = mh; }
    }
  }
  // With several opponents, the last line of each panel: their commander, where it is, and what it would cost them now.
  function drawCommander(parts, p) {
    const st = ctx.state, row = parts.foot.firstChild, many = ctx.state.players.length > 2;
    const mine = many && isCommander() ? Object.values(st.objects).filter((o) => o.isCommander && o.owner === p.id) : [];
    const say = mine.map((o) => {
      const on = st.zones.battlefield.includes(o.uid), c = cardOf(st, o);
      const more = 2 * (p.commanderTax?.[o.commanderId] || 0);
      const at = o.attacking && on ? `Attacking ${o.attacking === ctx.me ? 'you' : st.players.find((x) => x.id === o.attacking)?.name || ''}` : on ? 'In play' : st.zones.stack.includes(o.uid) ? 'Being cast' : more ? `Costs ${more} more` : 'Ready to cast';
      return { o, c, name: c ? cardName(c, 0) : 'Commander', at };
    });
    const key = say.map((x) => `${x.o.uid}|${x.at}`).join(';');
    if (row._key === key) return;
    row._key = key;
    row.replaceChildren(...say.slice(0, 2).map((x) => {
      const pic = x.c ? renderCard(x.c, { size: 'stack' }) : null;
      pic?.style.setProperty('--w', 'var(--cmdw)');
      const b = h('button.tb-cmdr', { type: 'button', title: `${x.name}: ${x.at.toLowerCase()}` }, pic, h('span', {}, h('b', { text: x.name }), h('span', { text: x.at })));
      b.addEventListener('click', () => openCardMenu(x.o.uid, b));
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); openCardMenu(x.o.uid, b); });
      return b;
    }));
  }
  // my commander, over my plate while it waits in the command zone
  function sayCommander(pile, p) {
    const st = ctx.state, here = pileUids(p.id, 'command').map((u) => st.objects[u]).filter((o) => o?.isCommander);
    pile.parentNode.hidden = !here.length || !isCommander();
    if (pile.parentNode.hidden) return;
    const o = here[0], can = st.mana?.castable?.[o.uid]?.some((f) => f.ok && f.now !== false);
    const more = here.map((x) => 2 * (p.commanderTax?.[x.commanderId] || 0));
    pile.classList.toggle('ready', !!can);
    const html = `<b>${here.length > 1 ? 'Your commanders' : 'Your commander'}</b><span>${can ? 'Ready to cast' : more.some(Boolean) ? `Costs ${more.filter(Boolean).join(' / ')} more` : 'In the command zone'}</span>`;
    const cap = pile.querySelector('.tb-pile-cap');
    if (cap._h !== html) { cap._h = html; cap.innerHTML = html; }
  }
  // the panel that stands for a player: their plate, or with several opponents the whole of their side
  const panelOf = (pid) => { const s = tp.seatEls.get(pid); return pid === selfId() ? ctx.myParts?.plate : s && ctx.root.classList.contains('ffa') ? s.seat : s?.parts.plate; };
  // What is about to happen to each player's life: an attack going at them lights their panel red with the damage on its
  // corner; a spell aimed at them shows what it would leave ("18 → 15").
  function showAhead() {
    const st = ctx.state, hurt = damageAhead(st), top = st.phase === 'playing' ? st.objects[st.zones.stack.at(-1)] : null, spell = top && spellDamage(st, top);
    for (const p of st.players) {
      const parts = p.id === selfId() ? ctx.myParts : tp.seatEls.get(p.id)?.parts;
      if (!parts) continue;
      const n = hurt.get(p.id) || 0, at = st.phase === 'playing' && st.combat && !st.combat.damage && st.zones.battlefield.some((u) => st.objects[u]?.attacking === p.id && !st.objects[u].attackPerm);
      panelOf(p.id)?.classList.toggle('attacked', !!at);
      if (panelOf(p.id) !== parts.plate) parts.plate.classList.remove('attacked');
      parts.badge.hidden = !n;
      if (n) parts.badge.textContent = `−${n}`;
      const next = parts.life.querySelector('.tb-life-next'), to = spell?.pid === p.id ? p.life - spell.n : null;
      const html = to == null ? '' : `${ICON.arrow}<b>${to}</b>`;
      if (next._h !== html) { next._h = html; next.innerHTML = html; }
    }
  }
  // commander damage is keyed by the stable commanderId ('cmd-<pid>-<n>'), not the uid
  function commanderSources(pid) {
    const out = new Map();
    for (const o of Object.values(ctx.state.objects)) {
      if (!o.isCommander || !o.commanderId || o.owner === pid || out.has(o.commanderId)) continue;
      const c = cardOf(ctx.state, o);
      out.set(o.commanderId, { uid: o.commanderId, name: c ? cardName(c) : 'their commander', colour: playerColour(ctx.state, o.owner), owner: o.owner });
    }
    const p = ctx.state.players.find((x) => x.id === pid);
    for (const k of Object.keys(p?.commanderDamage || {})) if (!out.has(k)) {
      const owner = /^cmd-(.+)-\d+$/.exec(k)?.[1];
      const on = ctx.state.players.find((x) => x.id === owner);
      out.set(k, { uid: k, name: on ? `${on.name}’s commander` : 'a commander', colour: owner ? playerColour(ctx.state, owner) : '#9a8f80', owner });
    }
    return [...out.values()];
  }

  Object.assign(tp, { tapHand, setHandHover, setPileHover, selfId, opponents, isCommander, buildPlate, makePile, updatePile, openEmblem, updatePlate, panelOf, showAhead, sayCommander });
}
