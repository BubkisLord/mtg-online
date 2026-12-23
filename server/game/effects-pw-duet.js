// Planeswalker effects added by Duet (see HANDOFF-planeswalkers.md). Merged into EFFECTS at the bottom of
// effects.js, the same way effects-pw.js is.
import { EFFECTS, who, dealDamage } from './effects.js';
import { moveObject, setController, drawCards, newObject, zoneList, shuffleLibrary, becomeCopy } from './zones.js';
import { characteristics, typeLineOf } from './layers.js';
import { scriptByName } from '../cards/registry.js';
import { putCounters } from './counters.js';
import { matches, countOf, manaValueOf } from './targets-filter.js';
import { copyFor, retarget } from './demonstrate.js';
import { castFaces } from './mana.js';
import { rand, shuffle } from './util.js';
import { record, untapOne } from './triggers.js';
import { phaseOut } from './phasing.js';

const playerOf = (game, t) => { const p = typeof t === 'string' ? game.playerById(t) : null; return p && !p.lost ? p : null; };

export const PW_DUET_EFFECTS = {
  // Sorin, Lord of Innistrad −6: "Destroy up to three target creatures and/or other planeswalkers. Return each
  // card put into a graveyard this way to the battlefield under your control." { destroyAndTake: true }
  destroyAndTake(game, ctx, _v, eff) {
    const targets = new Set(who(game, ctx, eff.to).map((t) => (typeof t === 'string' ? t : t?.uid)));
    const from = (game.trig ||= []).length;
    const said = EFFECTS.destroy(game, ctx, true, eff);
    const back = [];
    for (const ev of game.trig.slice(from)) {
      if (ev.type !== 'move' || ev.from !== 'battlefield' || ev.to !== 'graveyard' || !targets.has(ev.oldUid)) continue;
      const card = game.objects.get(ev.newUid);
      if (!card || card.zone !== 'graveyard') continue;
      moveObject(game, card, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      back.push(game.cardName(card));
    }
    return [said, back.length ? `${back.join(', ')} returned under ${game.playerName(ctx.controller)}'s control` : null].filter(Boolean).join('; ') || null;
  },

  // Liliana of the Veil −6: "Separate all permanents target player controls into two piles. That player
  // sacrifices all permanents in the pile of their choice." { sacrificePile: true, to: 'target' }
  sacrificePile(game, ctx, _v, eff) {
    const p = who(game, ctx, eff.to || 'target').map((t) => playerOf(game, t)).find(Boolean);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.sacPile ||= { all: game.zones.battlefield.filter((u) => game.objects.get(u).controller === p.id), split: null });
    const label = (u) => game.cardName(game.objects.get(u));
    if (!st.split) {
      if (!ctx.answer && st.all.length) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: separate ${p.name}'s permanents into two piles — choose pile 1 (the rest are pile 2)`, options: st.all.map((u) => ({ value: u, label: label(u), card: game.objects.get(u).card })), min: 0, max: st.all.length } };
      const one = [].concat(ctx.answer || []).filter((u) => st.all.includes(u));
      st.split = [one, st.all.filter((u) => !one.includes(u))];
      ctx = { ...ctx, answer: null };
    }
    if (!ctx.answer && st.all.length) {
      const name = (pile) => (pile.length ? pile.map(label).join(', ') : 'nothing');
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: sacrifice which pile?`, options: [{ value: '0', label: `Pile 1: ${name(st.split[0])}` }, { value: '1', label: `Pile 2: ${name(st.split[1])}` }], min: 1, max: 1 } };
    }
    const k = [].concat(ctx.answer || [])[0] === '1' ? 1 : 0;
    const gone = (st.split[k] || []).map((u) => game.objects.get(u)).filter((o) => o?.zone === 'battlefield' && o.controller === p.id);
    for (const o of gone) moveObject(game, o, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
    delete r.sacPile;
    return `${p.name} sacrificed pile ${k + 1}${gone.length ? `: ${gone.map((o) => game.cardName(o)).join(', ')}` : ' (nothing)'}`;
  },
  // "Put a loyalty counter on ~ for each creature you control" (Huatli, Radiant Champion): { loyaltyForEach: 'creature.you' }
  // "… for each creature target opponent controls" (Gideon, Champion of Justice): { loyaltyForEach: { filter: 'creature', ofTarget: true } }
  loyaltyForEach(game, ctx, v) {
    const self = game.objects.get(ctx.source);
    if (!self || self.zone !== 'battlefield') return null;
    const spec = typeof v === 'string' ? { filter: v } : v;
    const owner = spec.ofTarget ? (ctx.targets || []).find((t) => playerOf(game, t)) : null;
    const n = spec.ofTarget
      ? game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === owner && matches(game, spec.filter, o, { controller: ctx.controller, source: ctx.source }); }).length
      : countOf(game, spec.filter, { controller: ctx.controller, source: ctx.source });
    if (!n) return `no loyalty counters for ${game.cardName(self)}`;
    const put = putCounters(game, self, 'loyalty', n, ctx.controller);
    return `${put} loyalty counter${put === 1 ? '' : 's'} on ${game.cardName(self)}`;
  },

  // "Until end of turn, Gideon becomes a Human Soldier creature with power and toughness each equal to the
  // number of loyalty counters on him" (Gideon, Champion of Justice): { animateLoyalty: { types, keywords } }
  animateLoyalty(game, ctx, spec) {
    const self = game.objects.get(ctx.source);
    if (!self || self.zone !== 'battlefield') return null;
    const n = self.counters?.loyalty || 0;
    return EFFECTS.animate(game, ctx, { ...spec, pt: [n, n] }, { to: 'self' });
  },

  // "Then if your library has no cards in it, you win the game." (Jace, Wielder of Mysteries −8): { winIfLibraryEmpty: true }
  winIfLibraryEmpty(game, ctx) {
    const lib = game.zones.byPlayer[ctx.controller]?.library || [];
    if (lib.length) return `${game.playerName(ctx.controller)}'s library still has ${lib.length} card${lib.length === 1 ? '' : 's'}`;
    if (!game.winFor(ctx.controller)) return `${game.playerName(ctx.controller)}'s library is empty, but an opponent can't lose the game`;
    return `${game.playerName(ctx.controller)}'s library is empty: they win the game`;
  },

  // Dack Fayden's emblem: "Whenever you cast a spell that targets one or more permanents, gain control of
  // those permanents." On a youCast trigger: { stealSpellTargets: true }
  stealSpellTargets(game, ctx) {
    const spell = game.objects.get(ctx.event?.uid);
    const out = [];
    for (const t of spell?.targets || []) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      if (setController(game, o, ctx.controller)) out.push(game.cardName(o));
    }
    return out.length ? `${game.playerName(ctx.controller)} gained control of ${out.join(', ')}` : null;
  },

  // Chandra, the Firebrand −2: "When you next cast an instant or sorcery spell this turn, copy that spell. You
  // may choose new targets for the copy." The ability leaves an until-your-turn emblem whose youCastSpell
  // trigger does { copyEventSpell: { turn } }: once, this turn only; it goes away when it is used.
  nextSpellCopy(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const turn = game.turn?.number ?? 0;
    EFFECTS.emblem(game, ctx, { text: 'When you next cast an instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy.', untilYourTurn: true,
      triggers: [{ on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'Copy that spell. You may choose new targets for the copy.', do: [{ copyEventSpell: { turn } }] }] }, {});
    return `${p.name}'s next instant or sorcery spell this turn will be copied`;
  },
  copyEventSpell(game, ctx, spec) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const mine = (e) => (e.triggers || []).some((t) => (t.do || []).some((d) => d.copyEventSpell?.turn === spec.turn));
    const had = (p.emblems || []).some(mine);
    p.emblems = (p.emblems || []).filter((e) => !mine(e));
    const spell = game.objects.get(ctx.event?.uid);
    if (!had || (game.turn?.number ?? 0) !== spec.turn || !spell || spell.zone !== 'stack') return null;
    const name = castFaces(game.card(spell.card))[spell.face || 0]?.name || game.cardName(spell);
    const cp = copyFor(game, spell, p, name);
    retarget(game, cp, name);
    return `${p.name} copied ${name}`;
  },

  // Aminatou, the Fateshifter −6: "Choose left or right. Each player gains control of all nonland permanents
  // other than Aminatou controlled by the next player in the chosen direction." { rotateControl: 'left' | 'right' }
  // Left is the next seat in turn order.
  rotateControl(game, ctx, dir) {
    const seats = game.players.filter((q) => !q.lost);
    if (seats.length < 2) return null;
    const step = dir === 'right' ? -1 : 1;
    const from = new Map(seats.map((q, i) => [q.id, seats[(i + step + seats.length) % seats.length].id]));
    const moves = [];
    for (const u of game.zones.battlefield) {
      const o = game.objects.get(u);
      if (o.uid === ctx.source || /\bLand\b/.test(typeLineOf(game, o))) continue;
      const taker = [...from].find(([, giver]) => giver === o.controller)?.[0];
      if (taker && taker !== o.controller) moves.push([o, taker]);
    }
    for (const [o, taker] of moves) setController(game, o, taker);
    return `each player took the nonland permanents of the player to their ${dir} (${moves.length} changed hands)`;
  },

  // ---- batch 4

  // Tamiyo, Field Researcher +1: "Choose up to two target creatures. Until your next turn, whenever either of
  // those creatures deals combat damage, you draw a card." { watchCombatDamage: { do } } (an until-your-turn
  // effect kept with the emblems, its trigger naming the creatures)
  watchCombatDamage(game, ctx, spec, eff) {
    const list = who(game, ctx, eff.to || 'target').map((t) => game.objects.get(t)).filter((o) => o?.zone === 'battlefield');
    if (!list.length) return null;
    const names = list.map((o) => game.cardName(o)).join(' and ');
    EFFECTS.emblem(game, ctx, { untilYourTurn: true, text: `Until your next turn, whenever ${names} deals combat damage, you draw a card.`, triggers: [{ on: 'watchedDealsCombatDamage', uids: list.map((o) => o.uid), text: `${names} dealt combat damage: draw a card.`, do: spec.do }] }, {});
    return `until ${game.playerName(ctx.controller)}'s next turn, combat damage from ${names} draws a card`;
  },

  // "… this turn" on an emblem-like effect (Jace, Cunning Castaway +1): { emblemThisTurn: { text, triggers?, static? } }.
  // Kept until your next turn, its triggers stamped with this turn so they act only now.
  emblemThisTurn(game, ctx, spec) {
    const turn = game.turn?.number ?? 0;
    EFFECTS.emblem(game, ctx, { untilYourTurn: true, text: spec.text, ...(spec.triggers && { triggers: spec.triggers.map((t) => ({ ...t, turn })) }), ...(spec.static && { static: spec.static.map((t) => ({ ...t, turn })) }) }, {});
    return `this turn: ${spec.text}`;
  },

  // Jace, Cunning Castaway −5: "Create two tokens that are copies of Jace, except they’re not legendary."
  // { copySelfWalkers: 2 }: token copies that enter with the card's printed loyalty
  // { copySelfWalkers: { n, loyalty } }: "its starting loyalty is 1" (Jace, Mirror Mage)
  copySelfWalkers(game, ctx, v) {
    const n = typeof v === 'object' ? v.n || 1 : v;
    // Jace is usually gone by now (−5 from 5 loyalty): the copies come from the card itself (last known information)
    const cardId = game.objects.get(ctx.source)?.card ?? game.objects.get(ctx.stackUid)?.card;
    const card = cardId && game.card(cardId);
    const p = game.playerById(ctx.controller);
    if (!card || !p) return null;
    const script = scriptByName(card.name, card);
    for (let i = 0; i < (n || 1); i++) {
      const o = newObject(game, { card: card.id, owner: p.id, controller: p.id, zone: 'battlefield', token: { name: card.name, pt: null, colors: [...(card.colors || [])], types: `Token ${String(card.type).replace(/\bLegendary\s+/, '')}`, text: card.text || '', keywords: [...(card.keywords || [])], copy: true, notLegendary: true, ...(script && { script }) } });
      game.zones.battlefield.push(o.uid);
      o.counters.loyalty = typeof v === 'object' && v.loyalty != null ? v.loyalty : Number(card.loyalty) || 0; o.loyaltySet = true;
      (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: card.id, face: 0, controller: p.id, owner: p.id, token: true, creature: false, land: false, keywords: [], counters: { ...o.counters } });
    }
    return `${p.name} created ${n > 1 ? `${n} tokens that are copies` : 'a token that is a copy'} of ${card.name}, not legendary${typeof v === 'object' && v.loyalty != null ? `, with loyalty ${v.loyalty}` : ''}`;
  },

  // Dovin, Hand of Control −1: "Until your next turn, prevent all damage that would be dealt to and dealt by
  // target permanent an opponent controls." { pacifyBoth: true }
  pacifyBoth(game, ctx, v, eff) {
    const said = EFFECTS.pacify(game, ctx, v, eff);
    for (const t of who(game, ctx, eff.to || 'target')) { const o = game.objects.get(t); if (o?.pacified) o.pacified.both = true; }
    return said ? said.replace('deals no damage', 'deals and is dealt no damage') : null;
  },

  // The Eternal Wanderer +1: "Exile up to one target artifact or creature. Return that card to the battlefield
  // under its owner's control at the beginning of that player's next end step." { exileUntilOwnersEnd: true }
  exileUntilOwnersEnd(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const name = game.cardName(o), owner = o.owner;
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj && !o.token) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, turnOf: owner, controller: ctx.controller, card: null, do: [{ returnFrom: { uid: obj.uid, from: 'exile', to: 'battlefield', controller: owner } }], text: `${ctx.name}: return ${name} to the battlefield` });
      out.push(`exiled ${name} until ${game.playerName(owner)}'s next end step`);
    }
    return out.join(', ') || null;
  },

  // The Eternal Wanderer −4: "For each player, choose a creature that player controls. Each player sacrifices
  // all creatures they control not chosen this way." { keepOneEach: true } (you choose, player by player)
  keepOneEach(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    const st = (r.keepOne ||= { i: 0, kept: [] });
    const creatures = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && matches(game, 'creature', o, { controller: ctx.controller, source: ctx.source }); });
    const order = game.players.filter((p) => !p.lost).map((p) => p.id);
    if (ctx.answer != null && st.i < order.length) {
      const list = creatures(order[st.i]);
      const pick = [].concat(ctx.answer).find((u) => list.includes(u));
      if (pick) st.kept.push(pick);
      st.i++;
    }
    while (st.i < order.length) {
      const list = creatures(order[st.i]);
      if (list.length > 1) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: choose the creature ${game.playerName(order[st.i])} keeps`, options: list.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
      if (list.length) st.kept.push(list[0]);
      st.i++;
    }
    const gone = [];
    for (const pid of order) for (const u of creatures(pid)) {
      if (st.kept.includes(u)) continue;
      const o = game.objects.get(u);
      gone.push(game.cardName(o));
      moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
    }
    delete r.keepOne;
    return gone.length ? `sacrificed ${gone.join(', ')}` : 'nobody had a creature to sacrifice';
  },

  // Ajani Vengeant −7: "Destroy all lands target player controls." { destroyAllOfTarget: 'land' }
  destroyAllOfTarget(game, ctx, filter, eff) {
    const p = who(game, ctx, eff.to || 'target').map((t) => playerOf(game, t)).find(Boolean);
    return p ? EFFECTS.destroyAll(game, { ...ctx, controller: p.id }, { filter: `${filter}.you` }) : null;
  },

  // ---- batch 5

  // Tibalt, the Fiend-Blooded +1: "Draw a card, then discard a card at random." { discardRandom: 1 }
  discardRandom(game, ctx, n, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'you')) {
      const p = playerOf(game, t);
      if (!p) continue;
      const hand = game.zones.byPlayer[p.id].hand, gone = [];
      for (let i = 0; i < (n ?? 1) && hand.length; i++) { const u = hand[Math.floor(rand() * hand.length)]; gone.push(game.cardName(game.objects.get(u))); moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true }); }
      if (gone.length) (game.trig ||= []).push({ type: 'discards', pid: p.id, n: gone.length });
      out.push(`${p.name} discarded ${gone.join(', ') || 'nothing'} at random`);
    }
    return out.join('; ') || null;
  },

  // Tibalt, the Fiend-Blooded −4: "Tibalt deals damage equal to the number of cards in target player's hand to
  // that player." { damageByHand: true }
  damageByHand(game, ctx, _v, eff) {
    const p = who(game, ctx, eff.to || 'target').map((t) => playerOf(game, t)).find(Boolean);
    const n = p ? game.zones.byPlayer[p.id].hand.length : 0;
    return p && n ? EFFECTS.damage(game, ctx, n, { to: 'target' }) : null;
  },

  // Basri Ket −2's trigger: "create that many 1/1 white Soldier creature tokens that are tapped and attacking",
  // that many being the nontoken creatures attacking. { tokensPerAttacker: tokenSpec }
  tokensPerAttacker(game, ctx, spec) {
    const n = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.attacking && !o.token && matches(game, 'creature', o, { controller: ctx.controller, source: ctx.source }); }).length;
    return n ? EFFECTS.createToken(game, ctx, { ...spec, n, attacking: true }, {}) : null;
  },

  // Chandra, Acolyte of Flame 0: "Create two 1/1 red Elemental creature tokens. They gain haste. Sacrifice them
  // at the beginning of the next end step." { tokensSacrificedAtEnd: tokenSpec }
  tokensSacrificedAtEnd(game, ctx, spec) {
    const before = new Set(game.zones.battlefield);
    const said = EFFECTS.createToken(game, ctx, spec, {});
    const made = game.zones.battlefield.filter((u) => !before.has(u));
    if (made.length) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: made.map((u) => ({ sacrificeUid: u })), text: `${ctx.name}: sacrifice the tokens` });
    return said ? `${said}; they're sacrificed at the next end step` : null;
  },

  // ---- batch 6
  // Liliana, Waker of the Dead +1: "Each player discards a card. Each opponent who can't loses 3 life."
  // { discardEachOrLose: 3 }: who can't is worked out before anyone discards.
  discardEachOrLose(game, ctx, n) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    r.cantDiscard ??= game.players.filter((p) => !p.lost && p.id !== ctx.controller && !game.zones.byPlayer[p.id].hand.length).map((p) => p.id);
    const said = EFFECTS.discard(game, ctx, 1, { to: 'eachPlayer' });
    if (said && typeof said === 'object') return said;
    const lost = r.cantDiscard.map((pid) => game.players.find((p) => p.id === pid)).filter(Boolean);
    delete r.cantDiscard;
    for (const p of lost) { p.life -= n; p.lostLifeThisTurn = true; }
    return [said, lost.length ? `${lost.map((p) => p.name).join(', ')} lost ${n} life (no card to discard)` : null].filter(Boolean).join('; ') || null;
  },

  // Tyvar Kell's emblem: "Whenever you cast an Elf spell, it gains haste until end of turn" (the permanent it
  // becomes has haste this turn, zones.js). { spellGainsHaste: true }
  spellGainsHaste(game, ctx) {
    const s = game.objects.get(ctx.event?.uid);
    if (!s || s.zone !== 'stack') return null;
    s.hasteOnEntry = game.turn?.number;
    return `${game.cardName(s)} gains haste until end of turn`;
  },

  // ---- batch 7
  // Xenagos, the Reveler +1: "Add X mana in any combination of {R} and/or {G}, where X is the number of creatures
  // you control." { addManaSplit: { colors: ['R', 'G'], count: 'creature.you' } }: one choice, how many of the first.
  addManaSplit(game, ctx, spec) {
    const p = game.players.find((x) => x.id === ctx.controller);
    if (!p) return null;
    const [a, b] = spec.colors;
    const n = countOf(game, spec.count, { controller: ctx.controller, source: ctx.source });
    if (!n) return `${p.name} added no mana`;
    const label = (k) => `${`{${a}}`.repeat(k)}${`{${b}}`.repeat(n - k)}`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: add which mana?`, options: Array.from({ length: n + 1 }, (_, i) => n - i).map((k) => ({ value: String(k), label: `Add ${label(k)}` })), min: 1, max: 1 } };
    const k = Math.max(0, Math.min(n, Number([].concat(ctx.answer)[0]) || 0));
    p.manaPool[a] = (p.manaPool[a] || 0) + k;
    p.manaPool[b] = (p.manaPool[b] || 0) + n - k;
    return `${p.name} added ${label(k)}`;
  },

  // Ral, Izzet Viceroy −3: "Ral deals damage to target creature equal to the total number of instant and sorcery
  // cards you own in exile and in your graveyard." { damageBySpellsOwned: true }
  damageBySpellsOwned(game, ctx) {
    const spell = (u) => { const o = game.objects.get(u); return o?.owner === ctx.controller && !o.token && /\b(Instant|Sorcery)\b/.test(game.card(o.card)?.type || ''); };
    const n = game.zones.byPlayer[ctx.controller].graveyard.filter(spell).length + game.zones.exile.filter(spell).length;
    return n ? EFFECTS.damage(game, ctx, n, { to: 'target' }) : 'no damage (no instant or sorcery cards)';
  },

  // ---- batch 8
  // Jace, Mirror Mage 0: "Draw a card and reveal it. Remove a number of loyalty counters equal to that card's mana
  // value from Jace." { drawRevealLoseLoyalty: true }
  drawRevealLoseLoyalty(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const [card] = drawCards(game, p.id, 1, { quiet: true });
    if (!card) return `${p.name} drew nothing`;
    const mv = manaValueOf(game, card);
    const me = game.objects.get(ctx.source);
    if (me?.zone === 'battlefield' && mv > 0) { me.counters.loyalty = Math.max(0, (me.counters.loyalty || 0) - mv); me.loyaltySet = true; }
    game.emit('reveal', { pid: p.id, card: card.card, text: `${p.name} drew and revealed ${game.cardName(card)}.` }, { by: null, manual: false });
    return `${p.name} drew and revealed ${game.cardName(card)} (mana value ${mv})${mv > 0 && me ? `: ${mv} loyalty off ${game.cardName(me)}` : ''}`;
  },

  // Dovin, Grand Arbiter +1: "Until end of turn, whenever a creature you control deals combat damage to a player,
  // put a loyalty counter on Dovin." { loyaltyOnHitThisTurn: true }: a this-turn trigger that names Dovin.
  loyaltyOnHitThisTurn(game, ctx) {
    const me = game.objects.get(ctx.source);
    if (!me) return null;
    const name = game.cardName(me);
    return EFFECTS.emblemThisTurn(game, ctx, { text: `Until end of turn, whenever a creature you control deals combat damage to a player, put a loyalty counter on ${name}.`, triggers: [{ on: 'combatDamagePlayer', who: 'creature.you', text: `A creature dealt combat damage to a player: a loyalty counter on ${name}.`, do: [{ loyaltyOn: me.uid }] }] });
  },
  // a loyalty counter on one walker named by uid, if it's still there: { loyaltyOn: uid }
  loyaltyOn(game, _ctx, uid) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') return null;
    o.counters.loyalty = (o.counters.loyalty || 0) + 1; o.loyaltySet = true;
    return `a loyalty counter on ${game.cardName(o)} (${o.counters.loyalty})`;
  },

  // Kaya, Orzhov Usurper +1: "Exile up to two target cards from a single graveyard. You gain 2 life if at least one
  // creature card was exiled this way." { exileCardsGainIfCreature: 2 }
  exileCardsGainIfCreature(game, ctx, n, eff) {
    const cards = who(game, ctx, eff.to || 'target').map((t) => game.objects.get(t)).filter((o) => o?.zone === 'graveyard');
    if (!cards.length) return null;
    const creature = cards.some((o) => /\bCreature\b/.test(game.card(o.card)?.type || ''));
    const names = cards.map((o) => game.cardName(o));
    for (const o of cards) moveObject(game, o, 'exile', { by: null, quiet: true });
    const gain = creature ? EFFECTS.gainLife(game, ctx, n, {}) : null;
    return [`exiled ${names.join(', ')}`, gain].filter(Boolean).join('; ');
  },
  // Kaya, Orzhov Usurper −5: "Kaya deals damage to target player equal to the number of cards that player owns in
  // exile and you gain that much life." { drainByExiled: true }
  drainByExiled(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const p = playerOf(game, t);
      if (!p) continue;
      const n = game.zones.exile.filter((u) => { const o = game.objects.get(u); return o?.owner === p.id && !o.token; }).length;
      if (!n) { out.push(`${p.name} owns no cards in exile`); continue; }
      const src = game.objects.get(ctx.source);
      out.push(dealDamage(game, src?.zone === 'battlefield' ? src : null, p.id, n, ctx), EFFECTS.gainLife(game, ctx, n, {}));
    }
    return out.filter(Boolean).join('; ') || null;
  },

  // Vivien on the Hunt +2: "You may sacrifice a creature. If you do, search your library for a creature card with mana
  // value equal to 1 plus the sacrificed creature's mana value, put it onto the battlefield, then shuffle."
  // After { sacrificeEach: …, to: 'you', mark }: { searchSacrificedMvPlus: 1 } (ifMarked)
  searchSacrificedMvPlus(game, ctx, k) {
    const last = (game.objects.get(ctx.stackUid)?.sacrificed || []).at(-1);
    if (!last) return null;
    return EFFECTS.search(game, ctx, { type: 'Creature', to: 'battlefield', mvEq: (last.mv || 0) + (k || 1) });
  },
  // Vivien on the Hunt +1: "Mill five cards, then put any number of creature cards milled this way into your hand."
  // { millThenTake: { n: 5, type: 'Creature' } }: the milled cards are kept on the resolving ability for the choice.
  millThenTake(game, ctx, spec) {
    const p = playerOf(game, ctx.controller);
    const r = game.objects.get(ctx.stackUid)?.resolving;
    if (!p) return null;
    const fits = (o) => o?.zone === 'graveyard' && new RegExp(`\\b${spec.type}\\b`).test(game.card(o.card)?.type || '');
    if (!ctx.answer) {
      const milled = zoneList(game, 'library', p.id).slice(0, spec.n).map((u) => moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true }).obj).filter(Boolean);
      const said = `${p.name} milled ${milled.length}${milled.length ? ` (${milled.map((o) => game.cardName(o)).join(', ')})` : ''}`;
      const options = milled.filter(fits).map((o) => ({ value: o.uid, label: game.cardName(o), card: o.card }));
      if (!options.length || !r) return said;
      r.milled = options.map((x) => x.value);
      game.emit('reveal', { pid: p.id, text: `${said}.` }, { by: null, manual: false });
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put any number of the milled ${spec.type.toLowerCase()} cards into your hand`, options, min: 0, max: options.length } };
    }
    const picks = [...new Set([].concat(ctx.answer))].filter((u) => (r?.milled || []).includes(u)).map((u) => game.objects.get(u)).filter(fits);
    for (const o of picks) moveObject(game, o, 'hand', { by: null, quiet: true });
    return picks.length ? `${p.name} put ${picks.map((o) => game.cardName(o)).join(', ')} into their hand` : `${p.name} kept the milled cards in the graveyard`;
  },

  // Domri, Chaos Bringer +1: "Add {R} or {G}. If that mana is spent on a creature spell, it gains riot."
  // { addManaRiot: ['R', 'G'] }: the mana goes in the pool with a rider (mana.js spendRiot, p.manaRiot).
  addManaRiot(game, ctx, colors) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: add which mana?`, options: colors.map((c) => ({ value: c, label: `Add {${c}}` })), min: 1, max: 1 } };
    const c = String([].concat(ctx.answer)[0]);
    if (!colors.includes(c)) return null;
    p.manaPool[c] = (p.manaPool[c] || 0) + 1;
    const r = (p.manaRiot ||= []).find((x) => x.c === c);
    if (r) r.n += 1; else p.manaRiot.push({ c, n: 1 });
    return `${p.name} added {${c}} (a creature spell it pays for gains riot)`;
  },

  // Dovin Baan's emblem, at the beginning of each opponent's upkeep: the active player, whose untap step
  // untapped nothing (turns.js untapPermanents), untaps up to N tapped permanents of their choice.
  untapOwed(game, ctx) {
    const p = playerOf(game, game.turn?.active);
    if (!p || !(p.untapOwed > 0)) return null;
    const tapped = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === p.id && o.tapped);
    const n = p.untapOwed;
    if (!tapped.length) { delete p.untapOwed; return null; }
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `Untap up to ${n} permanents (${ctx.name})`, options: tapped.map((o) => ({ value: o.uid, label: game.cardName(o), card: o.card })), min: 0, max: Math.min(n, tapped.length) } };
    delete p.untapOwed;
    const picks = [...new Set([].concat(ctx.answer))].slice(0, n).map((u) => game.objects.get(u)).filter((o) => o?.zone === 'battlefield' && o.controller === p.id && o.tapped);
    for (const o of picks) untapOne(game, o);
    return picks.length ? `${p.name} untapped ${picks.map((o) => game.cardName(o)).join(', ')}` : `${p.name} untapped nothing`;
  },

  // Ellywick Tumblestrum −2: dig for a creature card; "If it's legendary, you gain 3 life."
  // { digGainIfLegendary: { dig spec, life: 3 } }
  digGainIfLegendary(game, ctx, spec, eff) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    if (!ctx.answer) return EFFECTS.dig(game, ctx, spec, eff);
    const pick = [].concat(ctx.answer).map((u) => game.objects.get(u)).find((o) => o?.zone === 'library' && o.owner === p.id);
    const inHand = () => (pick ? zoneList(game, 'hand', p.id).filter((u) => game.objects.get(u).card === pick.card).length : 0);
    const was = inHand();
    const r = EFFECTS.dig(game, ctx, spec, eff);
    if (!pick || inHand() <= was || !/\bLegendary\b/.test(game.card(pick.card)?.type || '')) return r;
    const gained = EFFECTS.gainLife(game, ctx, spec.life || 3, {});
    return [r, gained].filter(Boolean).join('; ');
  },

  // ---- Duet batch 10
  // Lord Windgrace +2: "Discard a card, then draw a card. If a land card is discarded this way, draw an
  // additional card." { windgraceLoot: true }
  windgraceLoot(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const hand = zoneList(game, 'hand', p.id);
    if (hand.length && !ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: discard a card (a land draws you two)`, options: hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const u = hand.length ? ([].concat(ctx.answer).find((x) => hand.includes(x)) ?? hand[0]) : null;
    let land = false, name = null;
    if (u) {
      const o = game.objects.get(u);
      land = /\bLand\b/.test(game.card(o.card)?.type || '');
      name = game.cardName(o);
      moveObject(game, o, 'graveyard', { by: p.id, quiet: true });
      record(game, { type: 'discard', pid: p.id, card: o.card });
      record(game, { type: 'discards', pid: p.id, n: 1 });
    }
    drawCards(game, p.id, land ? 2 : 1, { quiet: true });
    return `${p.name} ${name ? `discarded ${name} and ` : ''}drew ${land ? 'two cards' : 'a card'}`;
  },
  // Sorin the Mirthless +1: "Look at the top card of your library. You may reveal that card and put it into
  // your hand. If you do, you lose life equal to its mana value." { sorinTop: true }
  sorinTop(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const top = game.objects.get(zoneList(game, 'library', p.id)[0]);
    if (!top) return null;
    const mv = manaValueOf(game, top);
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: the top card is ${game.cardName(top)}. Put it into your hand and lose ${mv} life?`, options: [{ value: 'take', label: `Take it (lose ${mv} life)`, card: top.card, primary: true }, { value: 'leave', label: 'Leave it on top' }], min: 1, max: 1 } };
    if ([].concat(ctx.answer)[0] !== 'take') return `${p.name} left the top card where it is`;
    const name = game.cardName(top);
    moveObject(game, top, 'hand', { by: null, quiet: true });
    game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${name}.` }, { by: null, manual: false });
    const lost = mv ? EFFECTS.loseLife(game, ctx, mv, { to: 'you' }) : null;
    return [`${p.name} put ${name} into their hand`, lost].filter(Boolean).join(', ');
  },
  // Huatli, Warrior Poet −X: "X damage divided as you choose among any number of target creatures. Creatures
  // dealt damage this way can't block this turn." { huatliSplit: X } (each target takes at least 1, so at
  // most X of them count)
  huatliSplit(game, ctx, x) {
    const n = Number(x) || 0;
    const ts = (ctx.targets || []).filter((t) => t != null && game.objects.get(t)?.zone === 'battlefield').slice(0, n);
    if (!n || !ts.length) return null;
    const before = new Map(ts.map((t) => [t, game.objects.get(t)?.damage || 0]));
    const r = EFFECTS.damageSplit(game, { ...ctx, targets: ts }, n);
    if (r?.wait) return r;
    const out = [];
    for (const t of ts) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield' || (o.damage || 0) <= before.get(t)) continue;
      o.temp = { ...o.temp, keywords: [...new Set([...(o.temp?.keywords || []), 'cantBlock'])] };
      out.push(game.cardName(o));
    }
    return [r, out.length ? `${out.join(', ')} can't block this turn` : null].filter(Boolean).join('; ') || null;
  },
  // Archangel Elspeth −2: "Put two +1/+1 counters on target creature. It becomes an Angel in addition to its
  // other types and gains flying." (for as long as it stays) { angelify: 2 }
  angelify(game, ctx, n, eff) {
    const list = who(game, ctx, eff.to || 'target').map((t) => (typeof t === 'string' ? game.objects.get(t) : t)).filter((o) => o?.zone === 'battlefield');
    for (const o of list) {
      putCounters(game, o, '+1/+1', n || 2, ctx.controller);
      if (!(o.addTypes || []).includes('Angel')) o.addTypes = [...(o.addTypes || []), 'Angel'];
      if (!(o.keywordsKept || []).includes('flying')) o.keywordsKept = [...(o.keywordsKept || []), 'flying'];
    }
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} got two +1/+1 counters and became an Angel with flying` : null;
  },
  // Narset of the Ancient Way −2: "Draw a card, then you may discard a card. When you discard a nonland card
  // this way, Narset deals damage equal to that card's mana value to target creature or planeswalker."
  // The target is picked with the ability (up to one), since the engine has no reflexive triggers. { narsetLoot: true }
  narsetLoot(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving;
    if (r && !r.narsetDrew) { drawCards(game, p.id, 1, { quiet: true }); r.narsetDrew = true; }
    else if (!r && !ctx.answer) drawCards(game, p.id, 1, { quiet: true });
    const hand = zoneList(game, 'hand', p.id);
    if (!ctx.answer) {
      if (!hand.length) return `${p.name} drew a card`;
      return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: you may discard a card (a nonland card deals damage equal to its mana value to the target)`, options: hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: 1 } };
    }
    const u = [].concat(ctx.answer).find((x) => hand.includes(x));
    if (!u) return `${p.name} drew a card and kept their hand`;
    const o = game.objects.get(u);
    const name = game.cardName(o), mv = manaValueOf(game, o), land = /\bLand\b/.test(game.card(o.card)?.type || '');
    moveObject(game, o, 'graveyard', { by: p.id, quiet: true });
    record(game, { type: 'discard', pid: p.id, card: o.card });
    record(game, { type: 'discards', pid: p.id, n: 1 });
    const t = (ctx.targets || []).map((x) => game.objects.get(x)).find((x) => x?.zone === 'battlefield');
    const src = game.objects.get(ctx.source);
    const hit = !land && mv > 0 && t ? dealDamage(game, src?.zone === 'battlefield' ? src : null, t.uid, mv, ctx) : null;
    return [`${p.name} drew a card and discarded ${name}`, hit].filter(Boolean).join('; ');
  },
  // Kiora, Master of the Depths +1: "Untap up to one target creature and up to one target land." (at most one
  // of each kind among the targets) { kioraUntap: true }
  kioraUntap(game, ctx) {
    const got = { creature: false, land: false }, out = [];
    for (const o of (ctx.targets || []).map((t) => game.objects.get(t)).filter((x) => x?.zone === 'battlefield')) {
      const type = String(game.card(o.card)?.type || '');
      const kind = !got.creature && /\bCreature\b/.test(type) ? 'creature' : !got.land && /\bLand\b/.test(type) ? 'land' : null;
      if (!kind) continue;
      got[kind] = true;
      if (o.tapped) { untapOne(game, o); out.push(game.cardName(o)); }
    }
    return out.length ? `untapped ${out.join(', ')}` : null;
  },

  // ---- batch 11

  // Vraska, Betrayal's Sting −2: "Target creature becomes a Treasure artifact with "{T}, Sacrifice this artifact:
  // Add one mana of any color" and loses all other card types and abilities." For good: it shows as a Treasure
  // (o.copied, the way a "becomes a copy" does) that keeps its name and colours. { becomeTreasure: true }
  becomeTreasure(game, ctx, _v, eff) {
    const list = who(game, ctx, eff.to || 'target').map((t) => (typeof t === 'string' ? game.objects.get(t) : t)).filter((o) => o?.zone === 'battlefield');
    for (const o of list) {
      const name = game.cardName(o), colors = characteristics(game, o).colors || [];
      if (o.temp?.copied) delete o.temp.copied;
      if (o.untilTurn) o.untilTurn = o.untilTurn.filter((e) => !e.copied && !e.animate);
      o.addTypes = null; o.keywordsKept = null;
      o.copied = { card: null, face: 0, name, token: { name, types: 'Artifact — Treasure', text: '{T}, Sacrifice this artifact: Add one mana of any color.', script: { manaSac: { tap: true } }, colors, keywords: [] } };
    }
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} became a Treasure` : null;
  },
  // Vraska, Betrayal's Sting −9: "If target player has fewer than nine poison counters, they get a number of
  // poison counters equal to the difference." { poisonUpTo: 9 }
  poisonUpTo(game, ctx, n, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const p = playerOf(game, t);
      if (!p || (p.poison || 0) >= n) continue;
      p.poison = n;
      out.push(`${p.name} now has ${n} poison counters`);
    }
    return out.join(', ') || null;
  },
  // "Target player gets two poison counters." { addPoison: 2, to }
  addPoison(game, ctx, n, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const p = playerOf(game, t);
      if (!p) continue;
      p.poison = (p.poison || 0) + n;
      out.push(`${p.name} got ${n} poison counter${n === 1 ? '' : 's'} (${p.poison})`);
    }
    return out.join(', ') || null;
  },
  // Vivien, Champion of the Wilds −2: "Look at the top three cards of your library. Exile one face down and put
  // the rest on the bottom of your library in any order. For as long as it remains exiled, you may look at that
  // card and you may cast it if it's a creature card." Exiled face up here (the table hides nothing in exile it
  // shows its owner), castable while it stays there when it's a creature card. { vivienExile: true }
  vivienExile(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id);
    const top = lib.slice(0, 3);
    if (!top.length) return `${p.name}'s library is empty`;
    if (!ctx.answer && top.length > 1) return { wait: { pid: p.id, kind: 'resolve', private: true, must: true, prompt: `${ctx.name}: exile one of these (you may cast it later if it's a creature card); the rest go to the bottom.`, options: top.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const pick = top.includes([].concat(ctx.answer || [])[0]) ? [].concat(ctx.answer)[0] : top[0];
    const creature = /\bCreature\b/.test(game.card(game.objects.get(pick).card)?.type || '');
    const { obj } = moveObject(game, game.objects.get(pick), 'exile', { by: null, quiet: true });
    if (obj && creature) obj.playableBy = { pid: p.id, turn: game.turn?.number, whileExiled: true, castOnly: true };
    for (const u of top.filter((x) => x !== pick && game.objects.get(x)?.zone === 'library')) { lib.splice(lib.indexOf(u), 1); lib.push(u); }
    return `${p.name} exiled a card from the top three${creature ? ' (a creature: castable while it stays exiled)' : ''} and put the rest on the bottom`;
  },
  // Narset Transcendent +1: "Look at the top card of your library. If it's a noncreature, nonland card, you may
  // reveal it and put it into your hand." (otherwise it stays on top) { narsetTop: true }
  narsetTop(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id)[0];
    if (!top) return `${p.name}'s library is empty`;
    const o = game.objects.get(top), name = game.cardName(o);
    if (/\b(Creature|Land)\b/.test(game.card(o.card)?.type || '')) return `${p.name} looked at the top card of their library and left it there`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: the top card is ${name}. Reveal it and put it into your hand?`, options: [{ value: 'take', label: `Take ${name}`, card: o.card, primary: true }, { value: 'leave', label: 'Leave it on top' }], min: 1, max: 1 } };
    if ([].concat(ctx.answer)[0] !== 'take') return `${p.name} looked at the top card of their library and left it there`;
    moveObject(game, o, 'hand', { by: null, quiet: true });
    game.emit('reveal', { pid: p.id, card: o.card, text: `${p.name} revealed ${name} and put it into their hand.` }, { by: null, manual: false });
    return `${p.name} put ${name} into their hand`;
  },
  // Narset Transcendent −2: "When you next cast an instant or sorcery spell from your hand this turn, it gains
  // rebound." (sandbox.js reads p.reboundNext) { reboundNext: true }
  reboundNext(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    p.reboundNext = game.turn?.number ?? 0;
    return `${p.name}'s next instant or sorcery spell from their hand this turn gains rebound`;
  },
  // Tamiyo, Collector of Tales +1: "Choose a nonland card name, then reveal the top four cards of your library.
  // Put all cards with the chosen name from among them into your hand and the rest into your graveyard."
  // The names offered are the nonland cards the player owns (any name could be chosen; others never hit).
  // { tamiyoName: true }
  tamiyoName(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    if (!ctx.answer) {
      const names = new Set();
      for (const o of game.objects.values()) {
        if (o.owner !== p.id || o.token || !o.card) continue;
        const c = game.card(o.card);
        if (c && !/\bLand\b/.test(c.type || '')) names.add(c.name);
      }
      const list = [...names].sort();
      if (list.length) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: choose a nonland card name`, options: list.map((n) => ({ value: n, label: n })), min: 1, max: 1 } };
    }
    const name = [].concat(ctx.answer || [])[0] || null;
    const top = zoneList(game, 'library', p.id).slice(0, 4);
    if (!top.length) return `${p.name}'s library is empty`;
    const seen = top.map((u) => game.cardName(game.objects.get(u)));
    game.emit('reveal', { pid: p.id, text: `${p.name} named ${name || 'nothing'} and revealed ${seen.join(', ')}.` }, { by: null, manual: false });
    let hits = 0;
    for (const u of top) {
      const o = game.objects.get(u);
      const hit = name && game.card(o.card)?.name === name;
      if (hit) hits++;
      moveObject(game, o, hit ? 'hand' : 'graveyard', { by: null, quiet: true });
    }
    return `${p.name} named ${name || 'nothing'}: ${hits} into their hand, ${top.length - hits} into their graveyard`;
  },
  // Mordenkainen −10: "Exchange your hand and library, then shuffle." { swapHandLibrary: true }
  swapHandLibrary(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const hand = [...zoneList(game, 'hand', p.id)], lib = [...zoneList(game, 'library', p.id)];
    for (const u of lib) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    for (const u of hand) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true });
    shuffleLibrary(game, p.id);
    return `${p.name} exchanged their hand (${hand.length}) and library (${lib.length}), then shuffled`;
  },
  // Jaya, Fiery Negotiator −1: "Exile the top two cards of your library. Choose one of them. You may play that
  // card this turn." { exileTwoPlayOne: true }
  exileTwoPlayOne(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    if (!r.jayaEx) {
      const ex = [];
      for (const u of zoneList(game, 'library', p.id).slice(0, 2)) { const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); if (obj) ex.push(obj.uid); }
      r.jayaEx = ex;
      if (!ex.length) return `${p.name}'s library is empty`;
      if (ex.length > 1) return { wait: { pid: p.id, kind: 'resolve', must: true, prompt: `${ctx.name}: choose the card you may play this turn`, options: ex.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    }
    const ex = r.jayaEx;
    delete r.jayaEx;
    const pick = ex.includes([].concat(ctx.answer || [])[0]) ? [].concat(ctx.answer)[0] : ex[0];
    const o = game.objects.get(pick);
    if (!o || o.zone !== 'exile') return null;
    o.playableBy = { pid: p.id, turn: game.turn?.number };
    return `${p.name} exiled ${ex.map((u) => game.cardName(game.objects.get(u))).join(' and ')} and may play ${game.cardName(o)} this turn`;
  },
  // Jaya, Fiery Negotiator −2: "Choose target creature an opponent controls. Whenever you attack this turn, Jaya
  // deals damage equal to the number of attacking creatures to that creature." A this-turn effect kept with the
  // emblems whose youAttack trigger names the creature. { jayaMark: true }
  jayaMark(game, ctx) {
    const t = (ctx.targets || []).map((x) => game.objects.get(x)).find((o) => o?.zone === 'battlefield');
    if (!t) return null;
    const name = game.cardName(t);
    EFFECTS.emblemThisTurn(game, ctx, { text: `Whenever you attack this turn, Jaya deals damage equal to the number of attacking creatures to ${name}.`,
      triggers: [{ on: 'youAttack', text: `Jaya deals damage equal to the number of attacking creatures to ${name}.`, do: [{ attackersBurn: { uid: t.uid, source: ctx.source } }] }] });
    return `whenever ${game.playerName(ctx.controller)} attacks this turn, Jaya deals damage to ${name}`;
  },
  attackersBurn(game, ctx, spec) {
    const t = game.objects.get(spec.uid);
    const n = ctx.event?.uids?.length || 0;
    if (!t || t.zone !== 'battlefield' || !n) return null;
    const src = game.objects.get(spec.source);
    return dealDamage(game, src?.zone === 'battlefield' ? src : null, t.uid, n, ctx);
  },
  // Jaya's emblem: "Whenever you cast a red instant or sorcery spell, copy it twice. You may choose new targets
  // for the copies." { copyEventSpellN: 2 }
  copyEventSpellN(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    const spell = game.objects.get(ctx.event?.uid);
    if (!p || !spell || spell.zone !== 'stack') return null;
    const name = castFaces(game.card(spell.card))[spell.face || 0]?.name || game.cardName(spell);
    for (let i = 0; i < (n || 1); i++) retarget(game, copyFor(game, spell, p, name), name);
    return `${p.name} copied ${name} ${n === 2 ? 'twice' : `${n} times`}`;
  },
  // Kaya, Ghost Assassin 0: "Exile Kaya or up to one target creature. Return that card to the battlefield under its
  // owner's control at the beginning of your next upkeep." With no target, Kaya goes. { kayaBlink: true }
  kayaBlink(game, ctx) {
    const t = (ctx.targets || []).map((x) => game.objects.get(x)).find((o) => o?.zone === 'battlefield');
    const o = t || game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    const name = game.cardName(o);
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (!obj || o.token) return `${name} was exiled`;
    (game.delayed ||= []).push({ step: 'upkeep', afterTurn: game.turn?.number ?? 0, turnOf: ctx.controller, controller: ctx.controller, card: null, text: `${ctx.name}: return ${name} to the battlefield`, do: [{ returnFrom: { uid: obj.uid, from: 'exile', to: 'battlefield' } }] });
    return `${name} was exiled until ${game.playerName(ctx.controller)}'s next upkeep`;
  },
  // Ajani, Sleeper Agent +1: "Reveal the top card of your library. If it's a creature or planeswalker card, put it
  // into your hand. Otherwise, you may put it on the bottom of your library." { ajaniTop: true }
  ajaniTop(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id);
    const top = lib[0];
    if (!top) return `${p.name}'s library is empty`;
    const o = game.objects.get(top), name = game.cardName(o);
    if (!ctx.answer) game.emit('reveal', { pid: p.id, card: o.card, text: `${p.name} revealed ${name}.` }, { by: null, manual: false });
    if (/\b(Creature|Planeswalker)\b/.test(game.card(o.card)?.type || '')) { moveObject(game, o, 'hand', { by: null, quiet: true }); return `${p.name} revealed ${name} and put it into their hand`; }
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put ${name} on the bottom of your library?`, options: [{ value: 'bottom', label: 'Put it on the bottom' }, { value: 'top', label: 'Leave it on top', primary: true }], min: 1, max: 1 } };
    if ([].concat(ctx.answer)[0] !== 'bottom') return `${p.name} revealed ${name} and left it on top`;
    lib.splice(lib.indexOf(top), 1); lib.push(top);
    return `${p.name} revealed ${name} and put it on the bottom`;
  },

  // ---- Duet batch 12
  // Estrid, the Masked +2: "Untap each enchanted permanent you control." { untapEnchanted: true }
  untapEnchanted(game, ctx) {
    const field = game.zones.battlefield.map((u) => game.objects.get(u));
    const list = field.filter((o) => o.controller === ctx.controller && o.tapped && field.some((a) => a.attachedTo === o.uid && /\bAura\b/.test(characteristics(game, a).type)));
    for (const o of list) { o.tapped = false; record(game, { type: 'untapped', uid: o.uid, controller: o.controller }); }
    return list.length ? `${game.playerName(ctx.controller)} untapped ${list.map((o) => game.cardName(o)).join(', ')}` : 'no enchanted permanent to untap';
  },
  // Estrid, the Masked −1: "Create a white Aura enchantment token named Mask attached to another target permanent.
  // The token has enchant permanent and umbra armor." { maskToken: true }
  maskToken(game, ctx) {
    const t = (ctx.targets || []).map((x) => game.objects.get(x)).find((o) => o?.zone === 'battlefield');
    if (!t) return null;
    const from = (game.trig ||= []).length;
    EFFECTS.createToken(game, ctx, { name: 'Mask', pt: null, colors: ['W'], types: 'Token Enchantment — Aura', text: 'Enchant permanent\nUmbra armor', keywords: [], script: { aura: 'permanent' } }, {});
    const made = game.trig.slice(from).find((e) => e.type === 'move' && e.to === 'battlefield' && e.token);
    const o = made && game.objects.get(made.newUid);
    if (!o) return null;
    o.attachedTo = t.uid;
    return `${game.playerName(ctx.controller)} created a Mask token attached to ${game.cardName(t)}`;
  },
  // Estrid, the Masked −7: "Mill seven cards. Return all non-Aura enchantment cards from your graveyard to the
  // battlefield, then do the same for Aura cards." Each Aura is attached to a permanent it could enchant (asked
  // when there's a choice); one with nothing to enchant stays in the graveyard. { estridReturn: true }
  estridReturn(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    if (!r.estrid) {
      const said = [EFFECTS.mill(game, ctx, 7, { to: 'you' }), EFFECTS.reanimateAll(game, ctx, { filter: 'Enchantment', whose: 'you', non: ['Aura'] })];
      const auras = zoneList(game, 'graveyard', p.id).filter((u) => /\bAura\b/.test(game.card(game.objects.get(u).card)?.type || ''));
      r.estrid = { left: auras, said: said.filter(Boolean), placed: [], moved: [] };
    }
    const st = r.estrid;
    const place = (a, host) => {
      const name = game.cardName(a);
      const { obj } = moveObject(game, a, 'battlefield', { by: null, quiet: true, controller: p.id });
      if (!obj) return;
      obj.attachedTo = host.uid;
      st.moved.push(obj.uid);
      st.placed.push(`${name} on ${game.cardName(host)}`);
    };
    if (st.asking) {
      const a = game.objects.get(st.asking), host = game.objects.get([].concat(ctx.answer || [])[0]);
      const ok = st.hosts.includes(host?.uid) && host.zone === 'battlefield';
      if (a?.zone === 'graveyard') place(a, ok ? host : game.objects.get(st.hosts.find((u) => game.objects.get(u)?.zone === 'battlefield')) || null);
      delete st.asking; delete st.hosts;
    }
    while (st.left.length) {
      const a = game.objects.get(st.left.shift());
      if (!a || a.zone !== 'graveyard') continue;
      const card = game.card(a.card);
      const filter = scriptByName(card.name, card)?.aura || auraFilterOf(card.text);
      const hosts = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => !st.moved.includes(o.uid) && matches(game, filter, o, { controller: p.id }));
      if (!hosts.length) continue;
      if (hosts.length === 1) { place(a, hosts[0]); continue; }
      st.asking = a.uid; st.hosts = hosts.map((o) => o.uid);
      return { wait: { pid: p.id, kind: 'resolve', must: true, prompt: `${ctx.name}: attach ${card.name} to which permanent?`, options: hosts.map((o) => ({ value: o.uid, label: `${game.cardName(o)} (${game.playerName(o.controller)})`, card: o.card })), min: 1, max: 1 } };
    }
    delete r.estrid;
    return [...st.said, st.placed.length ? `returned ${st.placed.join(', ')}` : null].filter(Boolean).join('; ');
  },
  // Grand Master of Flowers +1: "Search your library and/or graveyard for a card named Monk of the Open Hand, reveal
  // it, and put it into your hand. If you search your library this way, shuffle." { searchNamed: 'Monk of the Open Hand' }
  searchNamed(game, ctx, name) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const pool = [...zoneList(game, 'library', p.id), ...zoneList(game, 'graveyard', p.id)].filter((u) => game.card(game.objects.get(u).card)?.name === name);
    if (!ctx.answer) {
      const opts = pool.map((u) => ({ value: u, label: `${name} (${game.objects.get(u).zone})`, card: game.objects.get(u).card }));
      return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: search your library and graveyard for ${name}`, options: [...opts, { value: 'none', label: 'Find nothing' }], min: 1, max: 1 } };
    }
    const o = game.objects.get([].concat(ctx.answer)[0]);
    if (!o || !pool.includes(o.uid)) { shuffleLibrary(game, p.id); return `${p.name} searched and found no ${name}`; }
    const fromLib = o.zone === 'library';
    moveObject(game, o, 'hand', { by: null, quiet: true });
    if (fromLib) shuffleLibrary(game, p.id);
    game.emit('reveal', { pid: p.id, card: o.card, text: `${p.name} revealed ${name} and put it into their hand.` }, { by: null, manual: false });
    return `${p.name} put ${name} from their ${fromLib ? 'library' : 'graveyard'} into their hand`;
  },
  // "Exile the top N cards of your library. You may cast <some> of them …" (Lukka, Coppercoat Outcast; the
  // Chandras): { exileTopPlayable: { n, kinds?: ['Creature'] (any of), red?, untilNext?, whileExiled?, group?, ifControl? } }
  exileTopPlayable(game, ctx, spec) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const turn = game.turn?.number ?? 0;
    const group = spec.group ? `${ctx.stackUid || ctx.source}:${turn}` : null;
    const all = [], ok = [];
    for (const u of zoneList(game, 'library', p.id).slice(0, spec.n || 1)) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (!obj) continue;
      const c = characteristics(game, obj), name = game.cardName(obj);
      all.push(name);
      if (spec.kinds && !spec.kinds.some((w) => new RegExp(`\\b${w}\\b`).test(c.type))) continue;
      if (spec.red && !(c.colors || []).includes('R')) continue;
      if (/\bLand\b/.test(c.type)) continue; // cast, not play
      obj.playableBy = { pid: p.id, turn, castOnly: true, ...(spec.untilNext && { untilNext: true }), ...(spec.whileExiled && { whileExiled: true }), ...(group && { group }), ...(spec.ifControl && { ifControl: spec.ifControl }) };
      ok.push(name);
    }
    if (!all.length) return `${p.name}'s library is empty`;
    const when = spec.whileExiled ? `while they control a ${spec.ifControl || ''} planeswalker`.replace('  ', ' ') : spec.untilNext ? 'until the end of their next turn' : 'this turn';
    return `${p.name} exiled ${all.join(', ')}${ok.length ? `; may cast ${spec.group ? 'one of ' : ''}${ok.join(', ')} ${when}` : ''}`;
  },
  // Lukka, Coppercoat Outcast −2: "Exile target creature you control, then reveal cards from the top of your library
  // until you reveal a creature card with greater mana value. Put that card onto the battlefield and the rest on the
  // bottom of your library in a random order." { lukkaDig: true }
  lukkaDig(game, ctx) {
    const p = playerOf(game, ctx.controller);
    const t = (ctx.targets || []).map((x) => game.objects.get(x)).find((o) => o?.zone === 'battlefield');
    if (!p || !t) return null;
    const mv = manaValueOf(game, t), tName = game.cardName(t);
    moveObject(game, t, 'exile', { by: null, quiet: true });
    const lib = zoneList(game, 'library', p.id);
    const seen = [];
    let hit = null;
    for (const u of [...lib]) {
      const o = game.objects.get(u);
      if (/\bCreature\b/.test(game.card(o.card)?.type || '') && manaValueOf(game, o) > mv) { hit = o; break; }
      seen.push(u);
    }
    const names = [...seen.map((u) => game.cardName(game.objects.get(u))), ...(hit ? [game.cardName(hit)] : [])];
    game.emit('reveal', { pid: p.id, text: `${p.name} revealed ${names.join(', ') || 'nothing'}.` }, { by: null, manual: false });
    if (hit) moveObject(game, hit, 'battlefield', { by: null, quiet: true, controller: p.id });
    for (const u of seen) lib.splice(lib.indexOf(u), 1);
    const rest = [...seen];
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    lib.push(...rest);
    return `${p.name} exiled ${tName}${hit ? ` and put ${game.cardName(hit)} onto the battlefield` : ' and revealed no creature with greater mana value'}; ${rest.length} to the bottom`;
  },
  // Lukka, Coppercoat Outcast −7: "Each creature you control deals damage equal to its power to each opponent."
  // { creaturesHitOpponents: true }
  creaturesHitOpponents(game, ctx) {
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature);
    const opps = game.players.filter((q) => q.id !== ctx.controller && !q.lost);
    const out = [];
    for (const o of mine) {
      const n = characteristics(game, o).power || 0;
      if (n > 0) for (const q of opps) dealDamage(game, o, q.id, n, ctx);
      if (n > 0) out.push(`${game.cardName(o)} ${n}`);
    }
    return out.length ? `each opponent was dealt damage: ${out.join(', ')}` : 'no creature had power to deal damage';
  },
  // Vivien, Monsters' Advocate +1: "Create a 3/3 green Beast creature token. Put your choice of a reach counter, a
  // vigilance counter, or a trample counter on it." { tokenCounterChoice: { token, kinds } }
  tokenCounterChoice(game, ctx, spec) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    if (!r.tcc) {
      const from = (game.trig ||= []).length;
      EFFECTS.createToken(game, ctx, spec.token, {});
      const made = game.trig.slice(from).find((e) => e.type === 'move' && e.to === 'battlefield' && e.token);
      if (!made) return null;
      r.tcc = made.newUid;
      return { wait: { pid: ctx.controller, kind: 'resolve', must: true, prompt: `${ctx.name}: which counter on the ${spec.token.name}?`, options: spec.kinds.map((k) => ({ value: k, label: `A ${k} counter` })), min: 1, max: 1 } };
    }
    const o = game.objects.get(r.tcc);
    delete r.tcc;
    const k = spec.kinds.includes([].concat(ctx.answer || [])[0]) ? [].concat(ctx.answer)[0] : spec.kinds[0];
    if (!o || o.zone !== 'battlefield') return null;
    putCounters(game, o, k, 1, ctx.controller);
    return `${game.playerName(ctx.controller)} created a 3/3 ${spec.token.name} with a ${k} counter`;
  },
  // Vivien, Monsters' Advocate −2 (its emblem-like trigger): "search your library for a creature card with lesser
  // mana value, put it onto the battlefield, then shuffle." { searchLesserCreature: true }
  searchLesserCreature(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    if (r.lesserMv == null) { const sp = game.objects.get(ctx.event?.uid); r.lesserMv = sp ? manaValueOf(game, sp) : 0; }
    const said = EFFECTS.search(game, ctx, { type: 'Creature', mvLe: r.lesserMv - 1, to: 'battlefield' });
    if (!said?.wait) delete r.lesserMv;
    return said;
  },
  // Tamiyo, Compleated Sage −X: "Exile target nonland permanent card with mana value X from your graveyard. Create a
  // token that's a copy of that card." (A card whose mana value isn't X is an illegal target: nothing happens.)
  // { tamiyoCopy: true }
  tamiyoCopy(game, ctx) {
    const t = (ctx.targets || []).map((x) => game.objects.get(x)).find((o) => o?.zone === 'graveyard');
    if (!t) return null;
    const x = game.objects.get(ctx.stackUid)?.x || 0, mv = manaValueOf(game, t), name = game.cardName(t);
    if (mv !== x) return `${name} has mana value ${mv}, not ${x}: nothing happens`;
    const from = (game.trig ||= []).length;
    EFFECTS.copyToken(game, ctx, 1, { to: 'target', fromGraveyard: true });
    const made = game.trig.slice(from).find((e) => e.type === 'move' && e.to === 'battlefield' && e.token);
    const copy = made && game.objects.get(made.newUid);
    const card = game.card(t.card);
    if (copy && /\bPlaneswalker\b/.test(card?.type || '') && Number(card.loyalty) > 0) putCounters(game, copy, 'loyalty', Number(card.loyalty), ctx.controller, { replace: false });
    moveObject(game, t, 'exile', { by: null, quiet: true });
    return `${game.playerName(ctx.controller)} exiled ${name} and created a token copy of it`;
  },
  // Teferi, Who Slows the Sunset +1: "Choose up to one target artifact, up to one target creature, and up to one
  // target land. Untap the chosen permanents you control. Tap the chosen permanents you don't control." The targets
  // (up to three) must fit one kind each. { teferiTapUntap: true }
  teferiTapUntap(game, ctx) {
    const list = (ctx.targets || []).map((x) => game.objects.get(x)).filter((o) => o?.zone === 'battlefield');
    const kinds = ['Artifact', 'Creature', 'Land'];
    const fits = (o, k) => new RegExp(`\\b${k}\\b`).test(characteristics(game, o).type);
    // the largest set of targets that can each take a different kind
    const take = (i, used) => {
      if (i >= list.length) return [];
      let best = take(i + 1, used);
      for (const k of kinds) if (!used.has(k) && fits(list[i], k)) { const r = [list[i], ...take(i + 1, new Set([...used, k]))]; if (r.length > best.length) best = r; }
      return best;
    };
    const out = [];
    for (const o of take(0, new Set())) {
      if (o.controller === ctx.controller) { if (o.tapped) { o.tapped = false; record(game, { type: 'untapped', uid: o.uid, controller: o.controller }); } out.push(`untapped ${game.cardName(o)}`); }
      else { o.tapped = true; out.push(`tapped ${game.cardName(o)}`); }
    }
    return out.length ? `${game.playerName(ctx.controller)} ${out.join(', ')}` : null;
  },

  // ---- Duet batch 13

  // Lolth, Spider Queen's emblem: "Whenever an opponent is dealt combat damage by one or more creatures you control, if
  // that player lost less than 8 life this turn, they lose life equal to the difference." { lolthDrain: 8 }
  // (triggers.js counts p.lifeLostThisTurn)
  lolthDrain(game, ctx, n) {
    const p = playerOf(game, ctx.event?.player);
    if (!p || p.id === ctx.controller) return null;
    const diff = n - (p.lifeLostThisTurn || 0);
    if (diff <= 0) return `${p.name} has lost ${n} or more life this turn`;
    p.life -= diff; p.lostLifeThisTurn = true;
    return `${p.name} lost ${diff} life`;
  },
  // Wrenn and Realmbreaker −2: "Mill three cards. You may put a permanent card from among the milled cards into your
  // hand." { millPick: { n, kinds: ['Permanent'] } }
  millPick(game, ctx, spec) {
    const p = playerOf(game, ctx.controller);
    const st = game.objects.get(ctx.stackUid);
    if (!p) return null;
    const r = st?.resolving || {};
    if (!r.milled) {
      r.milled = [];
      for (const u of zoneList(game, 'library', p.id).slice(0, spec.n)) { const { obj } = moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true }); if (obj) r.milled.push(obj.uid); }
      const fits = r.milled.filter((u) => { const t = game.card(game.objects.get(u)?.card)?.type || ''; return !/\b(Instant|Sorcery)\b/.test(t); });
      if (!fits.length) { const k = r.milled.length; delete r.milled; return `${p.name} milled ${k}: no permanent card`; }
      if (st) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: you may put a permanent card from among the milled cards into your hand`, options: [...fits.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), { value: 'none', label: 'Take none' }], min: 1, max: 1 } };
    }
    const milled = r.milled; delete r.milled;
    const o = game.objects.get([].concat(ctx.answer || [])[0]);
    if (!o || !milled.includes(o.uid) || o.zone !== 'graveyard') return `${p.name} milled ${milled.length} and took none`;
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${p.name} milled ${milled.length} and put ${game.cardName(o)} into their hand`;
  },
  // Vivien, Arkbow Ranger −5: "You may reveal a creature card you own from outside the game and put it into your hand."
  // Outside the game is the deck's sideboard (engine.js keeps it as p.sideboard; none in Commander). { wishCreature: true }
  wishCreature(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const side = (p.sideboard || []).map((ref, i) => ({ ref, i })).filter(({ ref }) => /\bCreature\b/.test(game.card(ref)?.type || ''));
    if (!side.length) return `${p.name} has no creature card outside the game`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: you may reveal a creature card from outside the game (your sideboard) and put it into your hand`, options: [...side.map(({ ref, i }) => ({ value: String(i), label: game.card(ref)?.name || 'a card', card: ref })), { value: 'none', label: 'Take none' }], min: 1, max: 1 } };
    const pick = side.find(({ i }) => String(i) === String([].concat(ctx.answer)[0]));
    if (!pick) return `${p.name} took nothing from outside the game`;
    p.sideboard.splice(pick.i, 1);
    const o = newObject(game, { card: pick.ref, owner: p.id, zone: 'hand' });
    zoneList(game, 'hand', p.id).push(o.uid);
    game.emit('reveal', { pid: p.id, card: pick.ref, text: `${p.name} revealed ${game.card(pick.ref)?.name} from outside the game and put it into their hand.` }, { by: null, manual: false });
    return `${p.name} put ${game.card(pick.ref)?.name} from outside the game into their hand`;
  },
  // Kaya the Inexorable +1: "Put a ghostform counter on up to one target nontoken creature. It gains …" (the ability:
  // triggers.js GHOSTFORM, read from o.ghostform as it leaves) { ghostform: true }
  ghostform(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield' || o.token) continue;
      putCounters(game, o, 'ghostform', 1, ctx.controller);
      o.ghostform = true;
      out.push(`${game.cardName(o)} got a ghostform counter`);
    }
    return out.join(', ') || null;
  },
  // the ghostform ability: "return it to its owner's hand and create a 1/1 white Spirit creature token with flying."
  ghostformReturn(game, ctx) {
    const o = game.objects.get(ctx.event?.uid);
    const back = o && ['graveyard', 'exile'].includes(o.zone) && !o.token ? (moveObject(game, o, 'hand', { by: null, quiet: true }), `${game.cardName(o)} returned to ${game.playerName(o.owner)}'s hand`) : null;
    const made = EFFECTS.createToken(game, ctx, { name: 'Spirit', pt: [1, 1], colors: ['W'], types: 'Token Creature — Spirit', keywords: ['flying'], text: 'Flying' }, {});
    return [back, made].filter(Boolean).join('; ') || null;
  },
  // Niko Aris +1: "Up to one target creature you control can't be blocked this turn. Whenever that creature deals
  // damage this turn, return it to its owner's hand." { nikoUnblockable: true }
  nikoUnblockable(game, ctx) {
    const o = game.objects.get(who(game, ctx, 'target')[0]);
    if (!o || o.zone !== 'battlefield') return null;
    EFFECTS.grantKeyword(game, { ...ctx, targets: [o.uid] }, 'unblockable', { to: 'target' });
    const name = game.cardName(o);
    PW_DUET_EFFECTS.emblemThisTurn(game, ctx, { text: `Whenever ${name} deals damage this turn, return it to its owner's hand.`, triggers: [{ on: 'watchedDealsDamage', uids: [o.uid], text: `${name} dealt damage: return it to its owner's hand.`, do: [{ toHand: true, to: 'eventObject' }] }] });
    return `${name} can't be blocked this turn, and returns to its owner's hand when it deals damage`;
  },
  // Tevesh Szat +1: "You may sacrifice another creature or planeswalker. If you do, draw two cards, then draw another
  // card if the sacrificed permanent was a commander." { teveshSacrifice: true }
  teveshSacrifice(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const pool = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.uid !== ctx.source && o.controller === p.id && /\b(Creature|Planeswalker)\b/.test(characteristics(game, o).type));
    if (!pool.length) return `${p.name} has nothing else to sacrifice`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: you may sacrifice another creature or planeswalker to draw two cards (three if it's a commander)`, options: [...pool.map((o) => ({ value: o.uid, label: `Sacrifice ${game.cardName(o)}${o.isCommander ? ' (a commander)' : ''}`, card: o.card })), { value: 'none', label: 'Sacrifice nothing' }], min: 1, max: 1 } };
    const o = pool.find((x) => x.uid === [].concat(ctx.answer)[0]);
    if (!o) return `${p.name} sacrificed nothing`;
    const name = game.cardName(o), cmd = !!o.isCommander;
    moveObject(game, o, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
    drawCards(game, p.id, cmd ? 3 : 2);
    return `${p.name} sacrificed ${name} and drew ${cmd ? 3 : 2} cards`;
  },
  // Tevesh Szat −10: "Gain control of all commanders. Put all commanders from the command zone onto the battlefield
  // under your control." { takeCommanders: true }
  takeCommanders(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const got = [];
    for (const u of [...game.zones.battlefield]) { const o = game.objects.get(u); if (o?.isCommander && o.controller !== p.id) { setController(game, o, p.id); got.push(game.cardName(o)); } }
    for (const q of game.players) for (const u of [...zoneList(game, 'command', q.id)]) {
      const o = game.objects.get(u);
      if (!o?.isCommander) continue;
      const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: p.id });
      if (obj) got.push(game.cardName(obj));
    }
    return got.length ? `${p.name} took control of ${got.join(', ')}` : 'there are no commanders to take';
  },

  // ---- Duet batch 14
  // "Target creature you don't control phases out." (Teferi, Master of Time −3; phasing.js) { phaseOut: true, to }
  phaseOut(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) { const o = typeof t === 'object' ? t : game.objects.get(t); if (o?.zone === 'battlefield' && phaseOut(game, o).length) out.push(game.cardName(o)); }
    return out.length ? `${out.join(', ')} phased out` : null;
  },
  // Kaito Shizuki: "At the beginning of your end step, if Kaito entered this turn, he phases out." { kaitoPhase: true }
  kaitoPhase(game, ctx) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || o.enteredTurn !== game.turn?.number) return null;
    phaseOut(game, o);
    return `${game.cardName(o)} phased out`;
  },
  // Kaito Shizuki +1: "Then discard a card unless you attacked this turn." { discardUnlessAttacked: 1 }
  discardUnlessAttacked(game, ctx, n, eff) {
    if (game.turn?.active === ctx.controller && (game.turn.attackedWith || 0) > 0) return null;
    return EFFECTS.discard(game, ctx, n, { ...eff, to: 'you' });
  },
  // Karn Liberated +4: "Target player exiles a card from their hand." (remembered as exiled with Karn); also Ashiok,
  // Nightmare Muse −3's "then that player exiles a card from their hand" ({ to: 'bounced' }) { exileCardFromHand: true }
  exileCardFromHand(game, ctx, _v, eff) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const pid = eff.to === 'bounced' ? r.bouncedOwner : who(game, ctx, eff.to || 'target').find((t) => playerOf(game, t));
    const p = playerOf(game, pid);
    if (!p) return null;
    const hand = zoneList(game, 'hand', p.id);
    if (!hand.length) return `${p.name} has no card in hand to exile`;
    let u = hand.length === 1 ? hand[0] : null;
    if (!u) {
      if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: exile a card from your hand`, options: hand.map((x) => ({ value: x, label: game.cardName(game.objects.get(x)), card: game.objects.get(x).card })), min: 1, max: 1, must: true } };
      u = [].concat(ctx.answer).find((x) => hand.includes(x)) || hand[0];
    }
    const name = game.cardName(game.objects.get(u));
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true });
    if (obj && eff.withSelf !== false) obj.exiledWith = ctx.source;
    return `${p.name} exiled ${name} from their hand`;
  },
  // Karn Liberated −3: "Exile target permanent." (remembered as exiled with Karn) { exileWithSelf: true }
  exileWithSelf(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = game.objects.get(t);
      if (!o || !['battlefield', 'graveyard'].includes(o.zone)) continue;
      const name = game.cardName(o);
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) obj.exiledWith = ctx.source;
      out.push(name);
    }
    return out.length ? `${out.join(', ')} exiled` : null;
  },
  // Karn Liberated −14: restart the game (restart.js, once the ability has left the stack) { karnRestart: true }
  karnRestart(game, ctx) {
    const keep = (game.zones.exile || []).filter((u) => {
      const o = game.objects.get(u);
      if (!o || o.exiledWith !== ctx.source || o.token || !o.card) return false;
      const t = game.card(o.card)?.faces?.[0]?.type || game.card(o.card)?.type || '';
      return /\b(Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(t) && !/\bAura\b/.test(t);
    });
    game.restartPending = { pid: ctx.controller, keep };
    return `${game.playerName(ctx.controller)} restarts the game, keeping ${keep.length} card${keep.length === 1 ? '' : 's'} exiled with ${ctx.name}`;
  },
  // Karn, the Great Creator +1: "Until your next turn, up to one target noncreature artifact becomes an artifact creature
  // with power and toughness each equal to its mana value." (read as it resolves) { animateByMv: true }
  animateByMv(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const mv = manaValueOf(game, o);
      (o.untilTurn ||= []).push({ pid: ctx.controller, animate: { artifact: true, pt: [mv, mv] } });
      out.push(`${game.cardName(o)} is a ${mv}/${mv} artifact creature until ${game.playerName(ctx.controller)}'s next turn`);
    }
    return out.join(', ') || null;
  },
  // Karn, the Great Creator −2: "You may reveal an artifact card you own from outside the game or choose a face-up
  // artifact card you own in exile. Put that card into your hand." (outside the game: the sideboard) { wishArtifact: true }
  wishArtifact(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const isArt = (ref) => /\bArtifact\b/.test(game.card(ref)?.type || '');
    const side = (p.sideboard || []).map((ref, i) => ({ ref, i })).filter(({ ref }) => isArt(ref));
    const ex = (game.zones.exile || []).filter((u) => { const o = game.objects.get(u); return o && o.owner === p.id && !o.faceDown && o.card && isArt(o.card); });
    if (!side.length && !ex.length) return `${p.name} has no artifact card outside the game or in exile`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: put an artifact card from outside the game (your sideboard) or from exile into your hand`, options: [...side.map(({ ref, i }) => ({ value: `side:${i}`, label: `${game.card(ref)?.name} (sideboard)`, card: ref })), ...ex.map((u) => ({ value: u, label: `${game.cardName(game.objects.get(u))} (exile)`, card: game.objects.get(u).card })), { value: 'none', label: 'Take none' }], min: 1, max: 1 } };
    const v = String([].concat(ctx.answer)[0]);
    if (v.startsWith('side:')) {
      const pick = side.find(({ i }) => `side:${i}` === v);
      if (!pick) return `${p.name} took nothing`;
      p.sideboard.splice(pick.i, 1);
      const o = newObject(game, { card: pick.ref, owner: p.id, zone: 'hand' });
      zoneList(game, 'hand', p.id).push(o.uid);
      game.emit('reveal', { pid: p.id, card: pick.ref, text: `${p.name} revealed ${game.card(pick.ref)?.name} from outside the game and put it into their hand.` }, { by: null, manual: false });
      return `${p.name} put ${game.card(pick.ref)?.name} from outside the game into their hand`;
    }
    const o = game.objects.get(v);
    if (!o || !ex.includes(v)) return `${p.name} took nothing`;
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${p.name} put ${game.cardName(o)} from exile into their hand`;
  },
  // "each opponent exiles the top two cards of their library" (Ashiok, Nightmare Muse's Nightmare) { exileTopEachOpponent: 2 }
  // `withSelf`: one target opponent, remembered as exiled with the source (Ashiok, Nightmare Weaver +2)
  exileTopEachOpponent(game, ctx, n, eff) {
    const pids = eff.withSelf ? who(game, ctx, eff.to || 'target').filter((t) => playerOf(game, t)) : game.players.filter((x) => !x.lost && x.id !== ctx.controller).map((x) => x.id);
    const out = [];
    for (const pid of pids) {
      const top = zoneList(game, 'library', pid).slice(0, n);
      for (const u of top) { const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); if (obj && eff.withSelf) obj.exiledWith = ctx.source; }
      if (top.length) out.push(`${game.playerName(pid)} exiled the top ${top.length === 1 ? 'card' : `${top.length} cards`} of their library`);
    }
    return out.join(', ') || null;
  },
  // Ashiok, Nightmare Muse −3: "Return target nonland permanent to its owner's hand, then that player exiles a card from
  // their hand." { bounceThenExile: true }
  bounceThenExile(game, ctx, _v, eff) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    if (!ctx.answer && r.bouncedOwner == null) {
      const o = game.objects.get(who(game, ctx, eff.to || 'target')[0]);
      if (!o || o.zone !== 'battlefield') return null;
      r.bouncedOwner = o.owner;
      r.bounced = game.cardName(o);
      moveObject(game, o, 'hand', { by: null, quiet: true });
    }
    const said = EFFECTS.exileCardFromHand(game, ctx, true, { to: 'bounced', withSelf: false });
    if (said && typeof said === 'object') return said;
    const b = r.bounced; delete r.bouncedOwner; delete r.bounced;
    return `${b} returned to its owner's hand${said ? `; ${said}` : ''}`;
  },
  // Ashiok, Nightmare Weaver −X: "Put a creature card with mana value X exiled with Ashiok onto the battlefield under
  // your control. That creature is a Nightmare in addition to its other types." { reanimateExiledX: 'Nightmare' }
  reanimateExiledX(game, ctx, type) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const fits = (game.zones.exile || []).filter((u) => { const o = game.objects.get(u); return o && o.exiledWith === ctx.source && /\bCreature\b/.test(game.card(o.card)?.type || '') && manaValueOf(game, o) === x; });
    if (!fits.length) return `no creature card with mana value ${x} is exiled with ${ctx.name}`;
    let u = fits[0];
    if (fits.length > 1) {
      if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: put a creature card exiled with it onto the battlefield`, options: fits.map((f) => ({ value: f, label: game.cardName(game.objects.get(f)), card: game.objects.get(f).card })), min: 1, max: 1, must: true } };
      u = [].concat(ctx.answer).find((f) => fits.includes(f)) || fits[0];
    }
    const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (obj && type && !(obj.addTypes || []).includes(type)) obj.addTypes = [...(obj.addTypes || []), type];
    return obj ? `${game.cardName(obj)} entered under ${game.playerName(ctx.controller)}'s control` : null;
  },
  // Ashiok, Nightmare Weaver −10: "Exile all cards from all opponents' hands and graveyards." { exileOpponentsHandsYards: true }
  exileOpponentsHandsYards(game, ctx) {
    let n = 0;
    for (const p of game.players.filter((x) => !x.lost && x.id !== ctx.controller)) for (const z of ['hand', 'graveyard']) for (const u of [...zoneList(game, z, p.id)]) { moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); n++; }
    return `exiled ${n} card${n === 1 ? '' : 's'} from opponents' hands and graveyards`;
  },
  // Chandra Ablaze +1: "Discard a card. If a red card is discarded this way, Chandra deals 4 damage to any target." { discardRedBurn: 4 }
  discardRedBurn(game, ctx, n, eff) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const hand = zoneList(game, 'hand', p.id);
    if (!hand.length) return `${p.name} has no card to discard`;
    let u = hand.length === 1 ? hand[0] : null;
    if (!u) {
      if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: discard a card (a red one deals ${n} damage)`, options: hand.map((x) => ({ value: x, label: game.cardName(game.objects.get(x)), card: game.objects.get(x).card })), min: 1, max: 1, must: true } };
      u = [].concat(ctx.answer).find((x) => hand.includes(x)) || hand[0];
    }
    const o = game.objects.get(u), name = game.cardName(o);
    const red = (game.card(o.card)?.colors || []).includes('R');
    moveObject(game, o, 'graveyard', { by: p.id, quiet: true });
    (game.trig ||= []).push({ type: 'discards', pid: p.id, n: 1 });
    if (!red) return `${p.name} discarded ${name}`;
    const hit = EFFECTS.damage(game, ctx, n, { ...eff, to: eff.to || 'target' });
    return `${p.name} discarded ${name}${hit ? `; ${hit}` : ''}`;
  },
  // Chandra Ablaze −2: "Each player discards their hand, then draws three cards." { discardHandsDraw: 3 }
  discardHandsDraw(game, ctx, n) {
    const ps = game.players.filter((x) => !x.lost);
    for (const p of ps) {
      const hand = [...zoneList(game, 'hand', p.id)];
      for (const u of hand) moveObject(game, game.objects.get(u), 'graveyard', { by: p.id, quiet: true });
      if (hand.length) (game.trig ||= []).push({ type: 'discards', pid: p.id, n: hand.length });
    }
    for (const p of ps) drawCards(game, p.id, n);
    return `each player discarded their hand and drew ${n}`;
  },

  // ---- Duet batch 15
  // Davriel, Rogue Shadowmage: "At the beginning of each opponent's upkeep, if that player has one or fewer cards in
  // hand, Davriel deals 2 damage to them." (checked as it resolves) { stingSmallHand: { n: 2, le: 1 } }
  stingSmallHand(game, ctx, spec) {
    const pid = game.turn?.active;
    const p = playerOf(game, pid);
    if (!p || pid === ctx.controller) return null;
    const held = zoneList(game, 'hand', pid).length;
    if (held > spec.le) return `${p.name} has ${held} cards in hand`;
    const src = game.objects.get(ctx.source);
    return dealDamage(game, src?.zone === 'battlefield' ? src : null, pid, spec.n, ctx);
  },
  // Jace, the Perfected Mind −2: "Then if a graveyard has twenty or more cards in it, you draw three cards.
  // Otherwise, you draw a card." { drawIfAnyGraveyard: { at: 20, many: 3, few: 1 } }
  drawIfAnyGraveyard(game, ctx, spec) {
    const big = game.players.some((p) => zoneList(game, 'graveyard', p.id).length >= spec.at);
    const n = big ? spec.many : spec.few;
    drawCards(game, ctx.controller, n);
    return `${game.playerName(ctx.controller)} drew ${n}${big ? ` (a graveyard has ${spec.at} or more cards)` : ''}`;
  },
  // Jace, the Perfected Mind −X: "Target player mills three times X cards." { millTimesX: 3 }
  millTimesX(game, ctx, times, eff) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    return EFFECTS.mill(game, ctx, times * x, { ...eff, to: eff.to || 'target' });
  },
  // Nicol Bolas, the Arisen −12: "Exile all but the bottom card of target player's library." { exileAllButBottom: true }
  exileAllButBottom(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const p = playerOf(game, t);
      if (!p) continue;
      const lib = [...zoneList(game, 'library', p.id)];
      const go = lib.slice(0, Math.max(0, lib.length - 1));
      for (const u of go) moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      out.push(`${p.name} exiled ${go.length} cards from their library`);
    }
    return out.join(', ') || null;
  },
  // Lukka, Wayward Bonder +1: "You may discard a card. If you do, draw a card. If a creature card was discarded this
  // way, draw two cards instead." { lukkaLoot: true }
  lukkaLoot(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const hand = zoneList(game, 'hand', p.id);
    if (!hand.length) return `${p.name} has nothing to discard`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: you may discard a card (a creature card draws two)`, options: [...hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), { value: 'none', label: 'Don’t discard' }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((x) => hand.includes(x));
    if (!u) return `${p.name} didn't discard`;
    const o = game.objects.get(u);
    const creature = /\bCreature\b/.test(game.card(o.card)?.faces?.[0]?.type ?? game.card(o.card)?.type ?? '');
    const name = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: p.id, quiet: true });
    (game.trig ||= []).push({ type: 'discards', pid: p.id, n: 1 });
    drawCards(game, p.id, creature ? 2 : 1);
    return `${p.name} discarded ${name} and drew ${creature ? 2 : 1}`;
  },
  // Lukka, Wayward Bonder −2: "Return target creature card from your graveyard to the battlefield. It gains haste.
  // Exile it at the beginning of your next upkeep." { reanimateUntilUpkeep: true }
  reanimateUntilUpkeep(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to)) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'graveyard') continue;
      const name = game.cardName(o);
      const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
      if (!obj) continue;
      obj.temp = { ...obj.temp, keywords: [...(obj.temp?.keywords || []), 'haste'] };
      (game.delayed ||= []).push({ step: 'upkeep', afterTurn: game.turn?.number ?? 0, turnOf: ctx.controller, controller: ctx.controller, card: null, text: `${ctx.name}: exile ${name}`, do: [{ exileUid: obj.uid }] });
      out.push(`${name} returned with haste until ${game.playerName(ctx.controller)}'s next upkeep`);
    }
    return out.join(', ') || null;
  },
  // Lukka's emblem: "Whenever a creature you control enters, it deals damage equal to its power to any target."
  // { enteredDeals: 'power' }: the creature that entered is the source
  enteredDeals(game, ctx, _v, eff) {
    const o = game.objects.get(ctx.event?.uid);
    if (!o || o.zone !== 'battlefield') return null;
    const n = Math.max(0, characteristics(game, o).power || 0);
    if (!n) return `${game.cardName(o)} has no power`;
    return who(game, ctx, eff.to || 'target').map((t) => dealDamage(game, o, t, n, { ...ctx, controller: o.controller })).filter(Boolean).join(', ') || null;
  },
  // Mila, Crafty Companion: "put a loyalty counter on each planeswalker you control." { loyaltyOnEachYours: 1 }
  loyaltyOnEachYours(game, ctx, n) {
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && /\bPlaneswalker\b/.test(characteristics(game, o).type));
    for (const o of mine) putCounters(game, o, 'loyalty', n);
    return mine.length ? `a loyalty counter on ${mine.map((o) => game.cardName(o)).join(', ')}` : null;
  },
  // Valki, God of Lies: "{X}: Choose a creature card exiled with Valki with mana value X. Valki becomes a copy of
  // that card." (the cards its enters ability exiled until it leaves) { valkiCopy: true }
  valkiCopy(game, ctx) {
    const me = game.objects.get(ctx.source);
    if (!me || me.zone !== 'battlefield') return null;
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const fits = (game.zones.exile || []).filter((u) => { const o = game.objects.get(u); return o && o.exiledUntil === me.uid && /\bCreature\b/.test(game.card(o.card)?.type || '') && manaValueOf(game, o) === x; });
    if (!fits.length) return `no creature card with mana value ${x} is exiled with ${ctx.name}`;
    let u = fits[0];
    if (fits.length > 1) {
      if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: choose a creature card for it to copy`, options: fits.map((f) => ({ value: f, label: game.cardName(game.objects.get(f)), card: game.objects.get(f).card })), min: 1, max: 1, must: true } };
      u = [].concat(ctx.answer).find((f) => fits.includes(f)) || fits[0];
    }
    return becomeCopy(game, me, game.objects.get(u), {}, ctx.controller);
  },
  // Tibalt, Cosmic Impostor: cards exiled with him stay playable by his controller (the emblem: "You may play cards
  // exiled with Tibalt, Cosmic Impostor, and you may spend mana as though it were mana of any color to cast those
  // spells."). { tibaltExile: 'eachLibraryTop' | 'target' | 'graveyards' }
  tibaltExile(game, ctx, what, eff) {
    const pid = ctx.controller;
    const mark = (obj) => { if (obj && !obj.token) Object.assign(obj, { exiledWith: ctx.source, playableBy: { pid, whileExiled: true, anyMana: true } }); };
    const names = [];
    const go = (o) => { if (!o) return; names.push(game.cardName(o)); const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true }); mark(obj); };
    if (what === 'eachLibraryTop') for (const p of game.players.filter((x) => !x.lost)) go(game.objects.get(zoneList(game, 'library', p.id)[0]));
    else if (what === 'graveyards') { for (const p of game.players) for (const u of [...zoneList(game, 'graveyard', p.id)]) go(game.objects.get(u)); return names.length ? `exiled every graveyard (${names.length} cards)` : 'every graveyard was empty'; }
    else for (const t of who(game, ctx, eff.to || 'target')) { const o = game.objects.get(t); if (o?.zone === 'battlefield') go(o); }
    return names.length ? `exiled ${names.join(', ')}` : null;
  },
  // Huatli, the Sun's Heart −3: "You gain life equal to the greatest toughness among creatures you control."
  // { gainGreatestToughness: true }
  gainGreatestToughness(game, ctx) {
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature);
    const n = Math.max(0, ...mine.map((o) => characteristics(game, o).toughness || 0));
    if (!n) return 'no creature with toughness above 0';
    return EFFECTS.gainLife(game, ctx, n, { to: 'you' });
  },
  // ---- Duet batch 16
  // Liliana, Dreadhorde General −9: "Each opponent chooses a permanent they control of each permanent type and
  // sacrifices the rest." { keepOnePerType: true } (each opponent chooses, type by type)
  keepOnePerType(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    const TYPES = ['Artifact', 'Creature', 'Enchantment', 'Land', 'Planeswalker', 'Battle'];
    const st = (r.keepType ||= { i: 0, k: 0, kept: [] });
    const order = game.players.filter((p) => !p.lost && p.id !== ctx.controller).map((p) => p.id);
    const perms = (pid) => game.zones.battlefield.filter((u) => game.objects.get(u)?.controller === pid);
    const ofType = (pid, ty) => perms(pid).filter((u) => new RegExp(`\\b${ty}\\b`).test(characteristics(game, game.objects.get(u)).type));
    if (ctx.answer != null && st.i < order.length) {
      const list = ofType(order[st.i], TYPES[st.k]);
      const pick = [].concat(ctx.answer).find((u) => list.includes(u));
      st.kept.push(pick || list[0]);
      st.k++;
    }
    while (st.i < order.length) {
      if (st.k >= TYPES.length) { st.i++; st.k = 0; continue; }
      const pid = order[st.i], ty = TYPES[st.k];
      const list = ofType(pid, ty);
      if (list.length > 1) return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: choose the ${ty.toLowerCase()} you keep (the rest of your permanents are sacrificed)`, options: list.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card, primary: st.kept.includes(u) })), min: 1, max: 1, must: true } };
      if (list.length) st.kept.push(list[0]);
      st.k++;
    }
    const out = [];
    for (const pid of order) {
      const gone = perms(pid).filter((u) => !st.kept.includes(u));
      for (const u of gone) moveObject(game, game.objects.get(u), 'graveyard', { by: pid, quiet: true, sacrifice: true });
      out.push(`${game.playerName(pid)} sacrificed ${gone.length} permanent${gone.length === 1 ? '' : 's'}`);
    }
    delete r.keepType;
    return out.join(', ') || null;
  },
  // Lukka, Bound to Ruin −4: "Lukka deals X damage divided as you choose among any number of target creatures and/or
  // planeswalkers, where X is the greatest power among creatures you controlled as you activated this ability."
  // { greatestPowerSplit: true } (X read once, as it starts resolving)
  greatestPowerSplit(game, ctx) {
    const so = game.objects.get(ctx.stackUid);
    let n = so?.splitX;
    if (n == null) {
      n = Math.max(0, ...game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature).map((o) => characteristics(game, o).power || 0));
      if (so) so.splitX = n;
    }
    if (!(n > 0)) return 'no damage: you control no creature with power above 0';
    return EFFECTS.damageSplit(game, ctx, n);
  },
  // Nahiri, Heir of the Ancients +1: "… You may attach an Equipment you control to it." { attachToCreated: true }
  attachToCreated(game, ctx) {
    const st = game.objects.get(ctx.stackUid);
    const t = st && game.objects.get(st.created);
    if (!t || t.zone !== 'battlefield') return null;
    const eqs = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && /\bEquipment\b/.test(characteristics(game, o).type); });
    if (!eqs.length) return null;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: attach an Equipment to ${game.cardName(t)}?`, options: [...eqs.map((u, i) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card, primary: i === 0 })), { value: 'none', label: "Don't" }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((x) => eqs.includes(x));
    if (!u) return null;
    const eq = game.objects.get(u);
    eq.attachedTo = t.uid;
    return `${game.cardName(eq)} is now attached to ${game.cardName(t)}`;
  },
  // Nahiri, the Unforgiving 0: "Exile target creature or Equipment card with mana value less than Nahiri's loyalty
  // from your graveyard. Create a token that's a copy of it. That token gains haste. Exile it at the beginning of
  // the next end step." { nahiriCopy: true }
  nahiriCopy(game, ctx) {
    const me = game.objects.get(ctx.source);
    const loyalty = me?.zone === 'battlefield' ? me.counters?.loyalty || 0 : 0;
    const fits = zoneList(game, 'graveyard', ctx.controller).filter((u) => { const o = game.objects.get(u); return /\b(Creature|Equipment)\b/.test(game.card(o.card)?.type || '') && manaValueOf(game, o) < loyalty; });
    if (!fits.length) return `no creature or Equipment card in your graveyard has mana value less than ${loyalty}`;
    let u = fits[0];
    if (fits.length > 1) {
      if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: exile which card and make a token copy of it?`, options: fits.map((f) => ({ value: f, label: game.cardName(game.objects.get(f)), card: game.objects.get(f).card })), min: 1, max: 1, must: true } };
      u = [].concat(ctx.answer).find((f) => fits.includes(f)) || fits[0];
    }
    const made = EFFECTS.copyToken(game, { ...ctx, targets: [u] }, 1, { to: 'target', fromGraveyard: true, haste: true, exileAtEnd: true });
    const card = game.objects.get(u);
    const name = game.cardName(card);
    moveObject(game, card, 'exile', { by: null, quiet: true });
    return `exiled ${name}; ${made}`;
  },
  // Oko, Thief of Crowns +1: "Target artifact or creature loses all abilities and becomes a green Elk creature with base
  // power and toughness 3/3." (for good) { elk: true }
  elk(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const legendary = /\bLegendary\b/.test(characteristics(game, o).type);
      o.animated = { main: legendary ? 'Legendary Creature' : 'Creature', types: ['Elk'], colors: ['G'], pt: [3, 3] };
      o.loseAll = true;
      out.push(`${game.cardName(o)} lost all abilities and became a 3/3 green Elk creature`);
    }
    return out.join(', ') || null;
  },
  // Oko, Thief of Crowns −5: "Exchange control of target artifact or creature you control and target creature an
  // opponent controls with power 3 or less." { exchangeControl: true } (nothing happens if either is gone)
  exchangeControl(game, ctx) {
    const [a, b] = (ctx.targets || []).map((t) => game.objects.get(t));
    if (!a || !b || a.zone !== 'battlefield' || b.zone !== 'battlefield') return 'one of them is gone: no exchange';
    const ca = a.controller, cb = b.controller;
    if (ca === cb) return null;
    setController(game, a, cb);
    setController(game, b, ca);
    return `${game.playerName(ca)} and ${game.playerName(cb)} exchanged control of ${game.cardName(a)} and ${game.cardName(b)}`;
  },
  // Kaya, Spirits' Justice: "… you may choose a creature card from among them. Until end of turn, target token you
  // control becomes a copy of it, except it has flying." { kayaCopy: true } (the cards exiled together, settle round)
  kayaCopy(game, ctx) {
    const tok = game.objects.get(ctx.targets?.[0]);
    if (!tok || tok.zone !== 'battlefield' || !tok.token) return null;
    const round = ctx.event?.round;
    const fits = (game.zones.exile || []).filter((u) => { const o = game.objects.get(u); return o && !o.token && o.exileRound === round && o.exiledFrom === ctx.controller && /\bCreature\b/.test(game.card(o.card)?.type || ''); });
    if (!fits.length) return 'no creature card to copy';
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: ${game.cardName(tok)} becomes a copy of which card until end of turn (with flying)?`, options: [...fits.map((f, i) => ({ value: f, label: game.cardName(game.objects.get(f)), card: game.objects.get(f).card, primary: i === 0 })), { value: 'none', label: "Don't" }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((f) => fits.includes(f));
    if (!u) return null;
    tok.temp ||= {};
    return becomeCopy(game, tok, game.objects.get(u), { until: 'eot', keywords: ['flying'] }, ctx.controller);
  },
  // Kaya, Spirits' Justice +2: "… then exile a card from a graveyard." { exileFromAGraveyard: true }
  exileFromAGraveyard(game, ctx) {
    const all = game.players.filter((p) => !p.lost).flatMap((p) => zoneList(game, 'graveyard', p.id));
    if (!all.length) return 'no card in any graveyard';
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: exile a card from a graveyard`, options: all.map((u) => ({ value: u, label: `${game.cardName(game.objects.get(u))} (${game.playerName(game.objects.get(u).owner)}'s graveyard)`, card: game.objects.get(u).card })), min: 1, max: 1, must: true } };
    const u = [].concat(ctx.answer).find((x) => all.includes(x)) || all[0];
    const o = game.objects.get(u);
    const name = game.cardName(o);
    moveObject(game, o, 'exile', { by: null, quiet: true });
    return `exiled ${name}`;
  },
  // Kaya, Spirits' Justice −2: "Exile target creature you control. For each other player, exile up to one target creature
  // that player controls." { kayaExile: true } (one per controller, and only with a creature of yours among them)
  kayaExile(game, ctx) {
    const ts = (ctx.targets || []).map((t) => game.objects.get(t)).filter((o) => o && o.zone === 'battlefield');
    if (!ts.some((o) => o.controller === ctx.controller)) return 'no creature you control among the targets: nothing is exiled';
    const seen = new Set(), names = [];
    for (const o of ts) {
      if (seen.has(o.controller)) continue;
      seen.add(o.controller);
      names.push(game.cardName(o));
      moveObject(game, o, 'exile', { by: null, quiet: true });
    }
    return `exiled ${names.join(', ')}`;
  },
  // Kaya, Intangible Slayer 0: "Draw two cards. Then each opponent may scry 1." { opponentsScry: 1 }
  opponentsScry(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    const st = (r.oppScry ||= { i: 0, out: [] });
    const order = game.players.filter((p) => !p.lost && p.id !== ctx.controller).map((p) => p.id);
    if (ctx.answer != null && st.i < order.length) {
      const pid = order[st.i], top = zoneList(game, 'library', pid)[0];
      if (top && [].concat(ctx.answer)[0] === 'bottom') { const lib = game.zones.byPlayer[pid].library; lib.splice(lib.indexOf(top), 1); lib.push(top); st.out.push(`${game.playerName(pid)} put the top card of their library on the bottom`); }
      st.i++;
    }
    while (st.i < order.length) {
      const pid = order[st.i], top = zoneList(game, 'library', pid)[0];
      if (top) return { wait: { pid, kind: 'resolve', private: true, prompt: `${ctx.name}: scry 1. Keep ${game.cardName(game.objects.get(top))} on top, or put it on the bottom?`, options: [{ value: 'top', label: 'Keep it on top', card: game.objects.get(top).card, primary: true }, { value: 'bottom', label: 'Put it on the bottom' }], min: 1, max: 1 } };
      st.i++;
    }
    const out = st.out.join(', ');
    delete r.oppScry;
    return out || 'each opponent kept their top card';
  },
  // Kaya, Intangible Slayer −3: "Exile target creature or enchantment. If it wasn't an Aura, create a token that's a copy
  // of it, except it's a 1/1 white Spirit creature with flying in addition to its other types." { kayaSpirit: true }
  kayaSpirit(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const c = characteristics(game, o);
    const name = game.cardName(o);
    const card = o.card ? game.card(o.card) : null;
    const script = o.token ? o.token.script : card ? scriptByName(c.name, card) : null;
    moveObject(game, o, 'exile', { by: null, quiet: true });
    if (/\bAura\b/.test(c.type)) return `exiled ${name} (an Aura: no token)`;
    let [main, sub = ''] = String(c.type).replace(/^Token\s+/, '').split(/\s*—\s*/);
    if (!/\bCreature\b/.test(main)) main = `${main} Creature`;
    if (!/\bSpirit\b/.test(sub)) sub = `${sub} Spirit`.trim();
    const keywords = [...new Set([...c.keywords, 'flying'])];
    const made = EFFECTS.createToken(game, ctx, { name: c.name, pt: [1, 1], colors: ['W'], types: `Token ${main} — ${sub}`, keywords, text: c.text || '', ...(script && { script }) }, {});
    return `exiled ${name}; ${made}`;
  },

  // ---- Duet batch 17
  // Ashiok, Wicked Manipulator +1: "Look at the top two cards of your library. Exile one of them and put the other into your
  // hand." { ashiokLook: true }
  ashiokLook(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, 2);
    if (!top.length) return null;
    let ex = top[0];
    if (top.length > 1) {
      if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', private: true, must: true, prompt: `${ctx.name}: exile which card? The other goes into your hand.`, options: top.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
      ex = top.includes([].concat(ctx.answer)[0]) ? [].concat(ctx.answer)[0] : top[0];
    }
    const keep = top.find((u) => u !== ex);
    moveObject(game, game.objects.get(ex), 'exile', { by: p.id, quiet: true });
    if (keep) moveObject(game, game.objects.get(keep), 'hand', { by: p.id, quiet: true });
    return `${p.name} exiled one card and put ${keep ? 'the other' : 'nothing'} into their hand`;
  },
  // Ashiok, Wicked Manipulator −7: "Target player exiles the top X cards of their library, where X is the total mana value of
  // cards you own in exile." { exileTopByExiledMv: true }
  exileTopByExiledMv(game, ctx, _v, eff) {
    const x = (game.zones.exile || []).map((u) => game.objects.get(u)).filter((o) => o && o.owner === ctx.controller && o.card).reduce((n, o) => n + manaValueOf(game, o), 0);
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const q = playerOf(game, t);
      if (!q) continue;
      const cards = zoneList(game, 'library', q.id).slice(0, x);
      for (const u of cards) moveObject(game, game.objects.get(u), 'exile', { by: q.id, quiet: true });
      out.push(`${q.name} exiled the top ${cards.length} card${cards.length === 1 ? '' : 's'} of their library (X = ${x})`);
    }
    return out.join('; ') || null;
  },
  // Kaito, Dancing Shadow: "Whenever one or more creatures you control deal combat damage to a player, you may return one of
  // them to its owner's hand. If you do, you may activate loyalty abilities of Kaito twice this turn rather than only once."
  // { kaitoReturn: true }
  kaitoReturn(game, ctx) {
    const fits = (ctx.event?.uids || []).filter((u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' && o.controller === ctx.controller && characteristics(game, o).creature; });
    if (!fits.length) return null;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: return one of them to its owner's hand? (Kaito's loyalty abilities can then be activated twice this turn)`, options: [...fits.map((u) => ({ value: u, label: `Return ${game.cardName(game.objects.get(u))}`, card: game.objects.get(u).card })), { value: 'none', label: 'Return none' }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer)[0];
    if (!fits.includes(u)) return `${game.playerName(ctx.controller)} returned nothing`;
    const o = game.objects.get(u);
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: ctx.controller, quiet: true });
    const me = game.objects.get(ctx.source);
    if (me?.zone === 'battlefield') me.loyaltyTwice = game.turn?.number;
    return `${name} returned to its owner's hand; Kaito's loyalty abilities can be activated twice this turn`;
  },
  // Nissa of Shadowed Boughs −5: "You may put a creature card with mana value less than or equal to the number of lands you
  // control onto the battlefield from your hand or graveyard with two +1/+1 counters on it." { nissaPut: true }
  nissaPut(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const lands = countOf(game, 'land.you', { controller: p.id, source: ctx.source });
    const fits = [...zoneList(game, 'hand', p.id), ...zoneList(game, 'graveyard', p.id)].filter((u) => { const o = game.objects.get(u); return /\bCreature\b/.test(game.card(o.card)?.type || '') && manaValueOf(game, o) <= lands; });
    if (!fits.length) return `${p.name} has no creature card with mana value ${lands} or less in hand or graveyard`;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put a creature card (mana value ${lands} or less) onto the battlefield with two +1/+1 counters?`, options: [...fits.map((u) => { const o = game.objects.get(u); return { value: u, label: `${game.cardName(o)} (from your ${o.zone})`, card: o.card }; }), { value: 'none', label: 'None' }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer)[0];
    if (!fits.includes(u)) return `${p.name} put nothing onto the battlefield`;
    const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: p.id, quiet: true, controller: p.id });
    if (obj) putCounters(game, obj, '+1/+1', 2, p.id);
    return `${p.name} put ${game.cardName(obj || game.objects.get(u))} onto the battlefield with two +1/+1 counters`;
  },
  // Nissa, Ascended Animist +1: "Create an X/X green Phyrexian Horror creature token, where X is Nissa's loyalty."
  // { horrorByLoyalty: true }
  horrorByLoyalty(game, ctx) {
    const x = Math.max(0, game.objects.get(ctx.source)?.counters?.loyalty || 0);
    return EFFECTS.createToken(game, ctx, { name: 'Phyrexian Horror', pt: [x, x], colors: ['G'], types: 'Token Creature — Phyrexian Horror', keywords: [], text: '' }, {});
  },
  // Nissa, Ascended Animist −7: "Until end of turn, creatures you control get +1/+1 for each Forest you control and gain
  // trample." { pumpPerForest: true }
  pumpPerForest(game, ctx) {
    const n = countOf(game, 'land.you.Forest', { controller: ctx.controller, source: ctx.source });
    const a = EFFECTS.pump(game, ctx, [n, n], { to: 'all:creature.you' });
    EFFECTS.grantKeyword(game, ctx, 'trample', { to: 'all:creature.you' });
    return a ? `creatures got +${n}/+${n} and trample until end of turn` : null;
  },
  // Casualty X (Ob Nixilis, the Adversary): "As you cast this spell, you may sacrifice a creature with power X or greater.
  // When you do, copy this spell. The copy isn't legendary and has starting loyalty X." Asked as a cast trigger; X is the
  // sacrificed creature's power. { casualtyCopy: { loyalty: true } }
  casualtyCopy(game, ctx, spec) {
    const p = playerOf(game, ctx.controller);
    const spell = game.objects.get(ctx.event?.subject);
    if (!p || !spell || spell.zone !== 'stack') return null;
    const fits = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && characteristics(game, o).creature && (characteristics(game, o).power || 0) >= (spec?.min || 0); });
    if (!fits.length) return null;
    const name = game.cardName(spell);
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `Casualty (${name}): sacrifice a creature to copy it?${spec?.loyalty ? ' The copy isn\u2019t legendary and has starting loyalty equal to its power.' : ''}`, options: [...fits.map((u) => { const o = game.objects.get(u); return { value: u, label: `Sacrifice ${game.cardName(o)} (power ${characteristics(game, o).power || 0})`, card: o.card }; }), { value: 'none', label: 'No casualty' }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer)[0];
    if (!fits.includes(u)) return `${p.name} didn't pay casualty`;
    const o = game.objects.get(u);
    const x = Math.max(0, characteristics(game, o).power || 0);
    const fodder = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
    const cp = copyFor(game, spell, p, name);
    if (spec?.loyalty) Object.assign(cp.token, { notLegendary: true, loyalty: x });
    if (!spec?.loyalty) retarget(game, cp, name);
    return `${p.name} sacrificed ${fodder} (casualty ${x}); a copy of ${name} goes on the stack${spec?.loyalty ? ` with starting loyalty ${x}` : ''}`;
  },
  // "If you control a Demon or Devil, you gain 2 life." { gainIfControl: { n: 2, filters: ['permanent.you.Demon', 'permanent.you.Devil'] } }
  gainIfControl(game, ctx, spec) {
    const ok = spec.filters.some((f) => countOf(game, f, { controller: ctx.controller, source: ctx.source }) > 0);
    return ok ? EFFECTS.gainLife(game, ctx, spec.n, {}) : null;
  },
  // Discover N: "Exile cards from the top of your library until you exile a nonland card with mana value N or less. Cast it
  // without paying its mana cost or put it into your hand. Put the rest on the bottom in a random order." { discover: 4 }
  discover(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id);
    const missed = [];
    let hit = null;
    while (lib.length) {
      const { obj } = moveObject(game, game.objects.get(lib[0]), 'exile', { by: null, quiet: true });
      if (!obj) break;
      const card = game.card(obj.card);
      if (!/\bLand\b/.test(card?.faces?.[0]?.type ?? card?.type ?? '') && manaValueOf(game, obj) <= n) { hit = obj; break; }
      missed.push(obj.uid);
    }
    for (const u of shuffle([...missed])) { const o = game.objects.get(u); if (o?.zone === 'exile') moveObject(game, o, 'library', { index: -1, by: null, quiet: true }); }
    if (!hit) return `${p.name} discovered nothing (no nonland card with mana value ${n} or less)`;
    const name = game.cardName(hit);
    const said = EFFECTS.castFromHandFree(game, ctx, { zones: ['exile'], only: [hit.uid], orHand: hit.uid, prompt: `cast ${name} without paying its mana cost? If you don't, it goes into your hand.` });
    return `${p.name} discovered ${name}${said ? `; ${said}` : ''}`;
  },
  // Quintorius Kand −6: "Exile any number of target cards from your graveyard. Add {R} for each card exiled this way. You
  // may play those cards this turn." { exileYardForMana: true }
  exileYardForMana(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const yard = zoneList(game, 'graveyard', p.id);
    if (!yard.length) return null;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: exile which cards from your graveyard? Each adds {R}, and you may play them this turn.`, options: yard.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: yard.length } };
    const picks = [].concat(ctx.answer).filter((u) => yard.includes(u));
    const names = [];
    for (const u of picks) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true });
      if (!obj) continue;
      obj.playableBy = { pid: p.id, turn: game.turn?.number };
      names.push(game.cardName(obj));
    }
    if (!names.length) return `${p.name} exiled nothing`;
    p.manaPool.R = (p.manaPool.R || 0) + names.length;
    return `${p.name} exiled ${names.join(', ')}, added ${'{R}'.repeat(names.length)} and may play them this turn`;
  },

  // ---- Duet batch 18
  // Rowan, Scholar of Sparks +1: "Rowan deals 1 damage to each opponent. If you've drawn three or more cards this turn,
  // she deals 3 damage to each opponent instead." { rowanPing: true }
  rowanPing(game, ctx) {
    const n = (game.turn?.drawn?.[ctx.controller] || 0) >= 3 ? 3 : 1;
    return EFFECTS.damage(game, ctx, n, { to: 'eachOpponent' });
  },
  // Will, Scholar of Frost −7: "Exile up to five target permanents. For each permanent exiled this way, its controller
  // creates a 4/4 blue and red Elemental creature token." { exileForElementals: tokenSpec }
  exileForElementals(game, ctx, spec) {
    const out = [];
    for (const t of ctx.targets || []) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const pid = o.controller, name = game.cardName(o);
      const { obj } = moveObject(game, o, 'exile', { by: ctx.controller });
      if (!obj) continue;
      EFFECTS.createToken(game, { ...ctx, controller: pid }, spec, {});
      out.push(`${name} exiled; ${game.playerName(pid)} created a 4/4 Elemental`);
    }
    return out.join('; ') || null;
  },
  // Saheeli, Filigree Master +1 (after the scry): "You may tap an untapped artifact you control. If you do, draw a
  // card." { tapArtifactDraw: true }
  tapArtifactDraw(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && !o.tapped && /\bArtifact\b/.test(characteristics(game, o).type); });
    if (!mine.length) return null;
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: tap an untapped artifact you control to draw a card?`, options: mine.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: 1 } };
    const u = [].concat(ctx.answer).find((v) => mine.includes(v));
    const o = u && game.objects.get(u);
    if (!o || o.tapped) return `${p.name} tapped nothing`;
    o.tapped = true;
    drawCards(game, p.id, 1);
    return `${p.name} tapped ${game.cardName(o)} and drew a card`;
  },
  // Teferi, Temporal Pilgrim −12: "Target opponent chooses a permanent they control and returns it to its owner's hand.
  // Then they shuffle each nonland permanent they control into its owner's library." { teferiReset: true }
  teferiReset(game, ctx) {
    const opp = playerOf(game, (ctx.targets || [])[0]);
    if (!opp) return null;
    const theirs = () => game.zones.battlefield.filter((u) => game.objects.get(u).controller === opp.id);
    let said = '';
    if (theirs().length && !ctx.answer) return { wait: { pid: opp.id, kind: 'resolve', prompt: `${ctx.name}: choose a permanent you control to return to its owner's hand`, options: theirs().map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1, must: true } };
    const pick = [].concat(ctx.answer || []).find((u) => theirs().includes(u));
    if (pick) { const o = game.objects.get(pick); said = `${opp.name} returned ${game.cardName(o)} to hand`; moveObject(game, o, 'hand', { by: ctx.controller }); }
    const owners = new Set();
    let n = 0;
    for (const u of theirs()) {
      const o = game.objects.get(u);
      if (/\bLand\b/.test(characteristics(game, o).type)) continue;
      owners.add(o.owner);
      if (moveObject(game, o, 'library', { by: ctx.controller }).obj) n++;
    }
    for (const pid of owners) shuffleLibrary(game, pid);
    return `${said ? `${said}; ` : ''}${opp.name} shuffled ${n} nonland permanent${n === 1 ? '' : 's'} into their library`;
  },
  // Tezzeret, Master of the Bridge −8: "Exile the top ten cards of your library. Put all artifact cards from among them
  // onto the battlefield." { exileTopArtifactsIn: 10 }
  exileTopArtifactsIn(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, n);
    if (!top.length) return null;
    const exiled = top.map((u) => moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true }).obj).filter(Boolean);
    const arts = exiled.filter((o) => /\bArtifact\b/.test(String(game.card(o.card)?.faces?.[0]?.type ?? game.card(o.card)?.type ?? '')));
    const names = [];
    for (const o of arts) { const r = moveObject(game, o, 'battlefield', { by: p.id, controller: p.id }); if (r.obj) names.push(game.cardName(r.obj)); }
    return `${p.name} exiled the top ${exiled.length}${names.length ? ` and put ${names.join(', ')} onto the battlefield` : '; no artifacts among them'}`;
  },
  // "Whenever this token deals damage to a planeswalker, destroy that planeswalker." (Vraska's Assassin) { destroyHitWalker: true }
  destroyHitWalker(game, ctx) {
    const o = game.objects.get(ctx.event?.perm);
    if (!o || o.zone !== 'battlefield') return null;
    return EFFECTS.destroy(game, { ...ctx, targets: [o.uid] }, true, { to: 'target' });
  },

  // ---- Duet batch 19
  // "Then shuffle." { shuffleYours: true }
  shuffleYours(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    shuffleLibrary(game, p.id);
    return `${p.name} shuffled`;
  },
  // Ajani, Valiant Protector +1: "Reveal cards from the top of your library until you reveal a creature card. Put that card
  // into your hand and the rest on the bottom of your library in a random order." { revealUntilToHand: ['Creature'] }
  revealUntilToHand(game, ctx, kinds) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id);
    const seen = [];
    let hit = null;
    for (const u of [...lib]) {
      const o = game.objects.get(u);
      const line = String(game.card(o.card)?.faces?.[0]?.type ?? game.card(o.card)?.type ?? '');
      if (kinds.some((k) => new RegExp(`\\b${k}\\b`).test(line))) { hit = o; break; }
      seen.push(u);
    }
    const name = hit && game.cardName(hit);
    if (hit) moveObject(game, hit, 'hand', { by: p.id, quiet: true });
    const rest = shuffle([...seen]);
    for (const u of rest) lib.splice(lib.indexOf(u), 1);
    lib.push(...rest);
    return hit ? `${p.name} revealed ${seen.length + 1} cards and put ${name} into their hand` : `${p.name} revealed their library and found no ${kinds.join(' or ').toLowerCase()} card`;
  },
  // Ajani Unrelenting −3: "Ajani deals 4 damage to each creature except for tokens you control." { damageAllButYourTokens: 4 }
  damageAllButYourTokens(game, ctx, n) {
    const src = game.objects.get(ctx.source);
    const hit = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => characteristics(game, o).creature && !(o.token && o.controller === ctx.controller));
    for (const o of hit) dealDamage(game, src?.zone === 'battlefield' ? src : null, o.uid, n, ctx);
    return hit.length ? `${n} damage to each of ${hit.length} creature${hit.length === 1 ? '' : 's'}` : 'no creature to damage';
  },
  // "Angrath deals 1 damage to target opponent or planeswalker and each creature that player or that planeswalker's
  // controller controls" (Angrath, Minotaur Pirate +2); "Chandra deals 10 damage to target player and each creature and
  // planeswalker they control" (Chandra, Bold Pyromancer −7). { damageTargetAndTheirs: { n, kinds: 'creature' | 'creature|planeswalker' } }
  damageTargetAndTheirs(game, ctx, spec) {
    const t = (ctx.targets || [])[0];
    if (t == null) return null;
    const src = game.objects.get(ctx.source);
    const from = src?.zone === 'battlefield' ? src : null;
    const pid = game.playerById(t) ? t : game.objects.get(t)?.controller;
    const kinds = String(spec.kinds || 'creature').split('|');
    const theirs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === pid && o.uid !== t && kinds.some((k) => (k === 'creature' ? characteristics(game, o).creature : /\bPlaneswalker\b/.test(characteristics(game, o).type))));
    const out = [dealDamage(game, from, t, spec.n, ctx)];
    for (const o of theirs) out.push(dealDamage(game, from, o.uid, spec.n, ctx));
    return out.filter(Boolean).join(', ') || null;
  },
  // Angrath, Minotaur Pirate −11: "Destroy all creatures target opponent controls. Angrath deals damage to that player
  // equal to their total power." { angrathEnd: true }
  angrathEnd(game, ctx) {
    const opp = playerOf(game, (ctx.targets || [])[0]);
    if (!opp) return null;
    const theirs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === opp.id && characteristics(game, o).creature);
    const power = theirs.reduce((n, o) => n + Math.max(0, characteristics(game, o).power || 0), 0);
    const said = EFFECTS.destroy(game, { ...ctx, targets: theirs.map((o) => o.uid) }, true, { to: 'target' });
    const src = game.objects.get(ctx.source);
    const hit = power > 0 ? dealDamage(game, src?.zone === 'battlefield' ? src : null, opp.id, power, ctx) : null;
    return [said, hit].filter(Boolean).join('; ') || `${opp.name} had no creatures`;
  },
  // Ashiok, Sculptor of Fears −11: "Gain control of all creatures target opponent controls." { stealCreaturesOf: true }
  stealCreaturesOf(game, ctx) {
    const opp = playerOf(game, (ctx.targets || [])[0]);
    if (!opp) return null;
    const theirs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === opp.id && characteristics(game, o).creature);
    if (!theirs.length) return `${opp.name} controls no creatures`;
    return EFFECTS.gainControl(game, { ...ctx, targets: theirs.map((o) => o.uid) }, true, { to: 'target' });
  },

  // ---- Duet batch 20
  // Chandra, Chill of Compliance +1: "Surveil 1. If you put a noncreature, nonland card into your graveyard this
  // way, put that card into your hand." { surveilKeepSpell: true }
  surveilKeepSpell(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving;
    if (!ctx.answer) {
      const top = zoneList(game, 'library', p.id)[0];
      if (r && top) r.chill = { uid: top, card: game.objects.get(top).card };
      return EFFECTS.surveil(game, ctx, 1);
    }
    const said = EFFECTS.surveil(game, ctx, 1);
    const seen = r?.chill;
    if (!seen || zoneList(game, 'library', p.id).includes(seen.uid)) return said; // kept on top
    // the graveyard's top is its last card: the one surveiled there just now
    const yard = zoneList(game, 'graveyard', p.id);
    const o = yard.length ? game.objects.get(yard[yard.length - 1]) : null;
    if (!o || o.card !== seen.card) return said;
    if (!o) return said;
    const type = String(game.card(o.card)?.faces?.[0]?.type ?? game.card(o.card)?.type ?? '');
    if (/\b(Creature|Land)\b/.test(type)) return said;
    const name = game.cardName(o);
    moveObject(game, o, 'hand', { by: p.id, quiet: true });
    return `${said}; ${name} went to their hand`;
  },
  // Chandra, Legacy of Fire 0: "Remove a loyalty counter from each of any number of permanents you control. Exile
  // that many cards from the top of your library. You may play them this turn." { loyaltyForImpulse: true }
  loyaltyForImpulse(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const have = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === p.id && (o.counters?.loyalty || 0) > 0);
    if (!ctx.answer) {
      if (!have.length) return null;
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: remove a loyalty counter from which permanents? (that many cards are exiled for you to play this turn)`, options: have.map((o) => ({ value: o.uid, label: `${game.cardName(o)} (${o.counters.loyalty})`, card: o.card })), min: 0, max: have.length } };
    }
    const picks = have.filter((o) => [].concat(ctx.answer).includes(o.uid));
    for (const o of picks) { o.counters.loyalty -= 1; if (!o.counters.loyalty) o.counters.loyalty = 0; }
    if (!picks.length) return `${p.name} removed no loyalty counters`;
    const ex = EFFECTS.impulse(game, ctx, picks.length, {});
    return [`${p.name} removed a loyalty counter from ${picks.map((o) => game.cardName(o)).join(', ')}`, ex].filter(Boolean).join('; ');
  },
  // Chandra, Spark Hunter +2: "You may sacrifice an artifact or discard a card. If you do, draw a card." { sacOrDiscardDraw: true }
  sacOrDiscardDraw(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const arts = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === p.id && /\bArtifact\b/.test(characteristics(game, o).type));
    const hand = zoneList(game, 'hand', p.id);
    if (!ctx.answer) {
      if (!arts.length && !hand.length) return `${p.name} had nothing to sacrifice or discard`;
      const options = [...arts.map((o) => ({ value: o.uid, label: `Sacrifice ${game.cardName(o)}`, card: o.card })), ...hand.map((u) => ({ value: u, label: `Discard ${game.cardName(game.objects.get(u))}`, card: game.objects.get(u).card }))];
      return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: you may sacrifice an artifact or discard a card to draw a card`, options, min: 0, max: 1 } };
    }
    const u = [].concat(ctx.answer)[0];
    const o = u != null ? game.objects.get(u) : null;
    let did = null;
    if (o?.zone === 'battlefield' && arts.includes(o)) did = EFFECTS.sacrificeUid(game, ctx, o.uid);
    else if (o?.zone === 'hand' && hand.includes(u)) {
      const name = game.cardName(o);
      moveObject(game, o, 'graveyard', { by: p.id, quiet: true });
      record(game, { type: 'discard', pid: p.id, card: o.card });
      record(game, { type: 'discards', pid: p.id, n: 1 });
      did = `${p.name} discarded ${name}`;
    }
    if (!did) return `${p.name} didn't sacrifice or discard`;
    drawCards(game, p.id, 1, { by: p.id });
    return `${did} and drew a card`;
  },
  // Dihada, Binder of Wills −3: "Reveal the top four cards of your library. Put any number of legendary cards from
  // among them into your hand and the rest into your graveyard. Create a Treasure token for each card put into your
  // graveyard this way." { dihadaDig: 4 }
  dihadaDig(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const r = game.objects.get(ctx.stackUid)?.resolving;
    const st = r ? (r.dihada ||= { uids: zoneList(game, 'library', p.id).slice(0, n) }) : { uids: zoneList(game, 'library', p.id).slice(0, n) };
    const seen = st.uids.map((u) => game.objects.get(u)).filter((o) => o?.zone === 'library');
    const legendary = seen.filter((o) => /\bLegendary\b/.test(String(game.card(o.card)?.faces?.[0]?.type ?? game.card(o.card)?.type ?? '')));
    if (!ctx.answer && legendary.length) {
      return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put any number of the revealed legendary cards into your hand (the rest go to your graveyard)`, options: legendary.map((o) => ({ value: o.uid, label: game.cardName(o), card: o.card })), min: 0, max: legendary.length } };
    }
    const keep = legendary.filter((o) => [].concat(ctx.answer || []).includes(o.uid));
    const rest = seen.filter((o) => !keep.includes(o));
    for (const o of keep) moveObject(game, o, 'hand', { by: p.id, quiet: true });
    for (const o of rest) moveObject(game, o, 'graveyard', { by: p.id, quiet: true });
    if (rest.length) EFFECTS.createToken(game, ctx, { kind: 'Treasure', n: rest.length }, {});
    const names = (xs) => xs.map((o) => game.cardName(o)).join(', ');
    return `${p.name} revealed ${names(seen) || 'nothing'}${keep.length ? `; kept ${names(keep)}` : ''}${rest.length ? `; ${rest.length} to the graveyard and ${rest.length} Treasure` : ''}`;
  },
  // Dihada, Binder of Wills −11: "Gain control of all nonland permanents until end of turn. Untap them. They gain
  // haste until end of turn." { takeAllNonland: true }
  takeAllNonland(game, ctx) {
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => !/\bLand\b/.test(characteristics(game, o).type));
    const theirs = all.filter((o) => o.controller !== ctx.controller);
    if (theirs.length) EFFECTS.gainControl(game, { ...ctx, targets: theirs.map((o) => o.uid) }, 'eot', { to: 'target' });
    for (const o of all) {
      if (o.zone !== 'battlefield' || o.controller !== ctx.controller) continue;
      untapOne(game, o);
      o.temp = { ...o.temp, keywords: [...new Set([...(o.temp?.keywords || []), 'haste'])] };
    }
    return `took ${theirs.length} nonland permanent${theirs.length === 1 ? '' : 's'} until end of turn, untapped everything and gave it haste`;
  },
  // Dovin, Architect of Law −9: "Tap all permanents target opponent controls. That player skips their next untap
  // step." { tapAllSkipUntap: true } (turns.js reads skipUntapSteps)
  tapAllSkipUntap(game, ctx) {
    const opp = playerOf(game, (ctx.targets || [])[0]);
    if (!opp) return null;
    const theirs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === opp.id);
    for (const o of theirs) o.tapped = true;
    opp.skipUntapSteps = (opp.skipUntapSteps || 0) + 1;
    return `tapped ${theirs.length} permanent${theirs.length === 1 ? '' : 's'} of ${opp.name}; they skip their next untap step`;
  },

  // ---- Duet batch 21
  // Elspeth, Undaunted Hero −2: "Search your library and/or graveyard for a card named Sunlit Hoplite and put it onto
  // the battlefield. If you search your library this way, shuffle." { fetchNamed: 'Sunlit Hoplite' }
  fetchNamed(game, ctx, name) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const isIt = (u) => game.cardName(game.objects.get(u)) === name;
    const yard = zoneList(game, 'graveyard', p.id).filter(isIt);
    const lib = zoneList(game, 'library', p.id).filter(isIt);
    const opts = [...(yard.length ? [{ value: yard[yard.length - 1], label: `${name} from your graveyard`, card: game.objects.get(yard[yard.length - 1]).card }] : []), ...(lib.length ? [{ value: lib[0], label: `${name} from your library`, card: game.objects.get(lib[0]).card }] : [])];
    if (!opts.length) { shuffleLibrary(game, p.id); return `${p.name} found no ${name} and shuffled`; }
    if (!ctx.answer && opts.length > 1) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put ${name} onto the battlefield from where?`, options: opts, min: 1, max: 1 } };
    const u = opts.length > 1 ? ([].concat(ctx.answer).find((v) => opts.some((o) => o.value === v)) ?? opts[0].value) : opts[0].value;
    const fromLib = lib.includes(u);
    moveObject(game, game.objects.get(u), 'battlefield', { by: p.id, quiet: true });
    shuffleLibrary(game, p.id); // the library was searched either way unless only the graveyard was
    return `${p.name} put ${name} onto the battlefield from their ${fromLib ? 'library' : 'graveyard'}`;
  },
  // Garruk, Veiled Butcher −2: "… If you sacrificed a creature this way, create a 4/4 green Beast creature token with
  // trample." (after a sacrificeEach) { ifYouSacrificed: tokenSpec }
  ifYouSacrificed(game, ctx, spec) {
    const so = game.objects.get(ctx.stackUid);
    if (!(so?.sacrificedBy || []).includes(ctx.controller)) return `${game.playerName(ctx.controller)} sacrificed nothing`;
    return EFFECTS.createToken(game, ctx, spec, {});
  },
  // Garruk, Veiled Butcher −3: "Each opponent discards two cards. For each opponent who didn't discard two nonland cards
  // this way, you draw a card." { discardTwoOrDraw: true }
  discardTwoOrDraw(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving;
    const opps = (game.players || []).filter((x) => !x.lost && x.id !== ctx.controller);
    const st = r ? (r.garruk ||= { yard: Object.fromEntries(opps.map((x) => [x.id, zoneList(game, 'graveyard', x.id).length])) }) : { yard: Object.fromEntries(opps.map((x) => [x.id, zoneList(game, 'graveyard', x.id).length])) };
    const said = EFFECTS.discard(game, ctx, 2, { to: 'eachOpponent' });
    if (said?.wait) return said;
    let n = 0;
    for (const x of opps) {
      const fresh = zoneList(game, 'graveyard', x.id).slice(st.yard[x.id] ?? 0).map((u) => game.objects.get(u));
      if (fresh.filter((o) => !/\bLand\b/.test(String(game.card(o.card)?.type || ''))).length < 2) n++;
    }
    if (n) drawCards(game, ctx.controller, n, { by: ctx.controller });
    return [said, n ? `${game.playerName(ctx.controller)} drew ${n}` : null].filter(Boolean).join('; ');
  },

  // ---- Duet batch 22
  // Jared Carthalion −3: "For each of them, put a number of +1/+1 counters on it equal to the number of colors it is."
  countersByColors(game, ctx, _v, eff) {
    const out = [];
    for (const t of who(game, ctx, eff.to || 'target')) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const n = new Set(characteristics(game, o).colors || []).size;
      if (n) putCounters(game, o, '+1/+1', n, ctx.controller);
      out.push(`${game.cardName(o)} got ${n} +1/+1 counter${n === 1 ? '' : 's'}`);
    }
    return out.join(', ') || null;
  },
  // Jared Carthalion −6: "Return target multicolored card from your graveyard to your hand. If that card was all
  // colors, draw a card and create two Treasure tokens." { jaredReturn: true }
  jaredReturn(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'graveyard') return 'the card is gone';
    const all = new Set(characteristics(game, o).colors || []).size >= 5;
    moveObject(game, o, 'hand', { by: null, quiet: true });
    if (!all) return `${game.cardName(o)} returned to hand`;
    drawCards(game, ctx.controller, 1, { by: ctx.controller });
    EFFECTS.createToken(game, ctx, { kind: 'Treasure', n: 2 }, {});
    return `${game.cardName(o)} returned to hand; it was all colors: drew a card and made two Treasures`;
  },
  // Liliana, the Necromancer −7 (second half): "Put up to two creature cards from graveyards onto the battlefield
  // under your control." { reanimateAnyTwo: 2 }
  reanimateAnyTwo(game, ctx, n) {
    const cards = (game.players || []).flatMap((x) => zoneList(game, 'graveyard', x.id)).filter((u) => /\bCreature\b/.test(String(game.card(game.objects.get(u).card)?.type || '')));
    if (!ctx.answer) {
      if (!cards.length) return 'no creature cards in graveyards';
      return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: put up to ${n} creature cards from graveyards onto the battlefield under your control`, options: cards.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: Math.min(n, cards.length) } };
    }
    const picks = [...new Set(ctx.answer.filter((u) => cards.includes(u)))].slice(0, n);
    const names = picks.map((u) => game.cardName(game.objects.get(u)));
    for (const u of picks) moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    return picks.length ? `${game.playerName(ctx.controller)} put ${names.join(', ')} onto the battlefield` : 'nothing returned';
  },
  // Nicol Bolas, the Deceiver +3: "Each opponent loses 3 life unless that player sacrifices a nonland permanent of
  // their choice or discards a card." Each opponent in turn picks a nonland permanent, a card in hand, or 'lose'.
  bolasDeceiver(game, ctx, life) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.bolas ||= { i: 0, said: [] });
    const opps = (game.players || []).filter((x) => !x.lost && x.id !== ctx.controller).map((x) => x.id);
    const lose = (pid) => { const p = playerOf(game, pid); p.life -= life; p.lostLifeThisTurn = true; st.said.push(`${p.name} lost ${life} life`); };
    const perms = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && !/\bLand\b/.test(String(characteristics(game, o).type || '')); });
    if (ctx.answer && st.i < opps.length) {
      const pid = opps[st.i];
      const a = ctx.answer[0];
      if (perms(pid).includes(a)) { const o = game.objects.get(a); st.said.push(`${game.playerName(pid)} sacrificed ${game.cardName(o)}`); moveObject(game, o, 'graveyard', { by: pid, quiet: true, sacrifice: true }); }
      else if (zoneList(game, 'hand', pid).includes(a)) { const o = game.objects.get(a); st.said.push(`${game.playerName(pid)} discarded ${game.cardName(o)}`); const c = o.card; moveObject(game, o, 'graveyard', { by: pid, quiet: true }); record(game, { type: 'discard', pid, card: c }); }
      else lose(pid);
      st.i++;
    }
    for (; st.i < opps.length; st.i++) {
      const pid = opps[st.i];
      const ps = perms(pid), hand = zoneList(game, 'hand', pid);
      if (!ps.length && !hand.length) { lose(pid); continue; }
      const opt = (u, verb) => ({ value: u, label: `${verb} ${game.cardName(game.objects.get(u))}`, card: game.objects.get(u).card });
      return { wait: { pid, kind: 'resolve', private: true, prompt: `${ctx.name}: sacrifice a nonland permanent, discard a card, or lose ${life} life`, options: [...ps.map((u) => opt(u, 'Sacrifice')), ...hand.map((u) => opt(u, 'Discard')), { value: 'lose', label: `Lose ${life} life` }], min: 1, max: 1 } };
    }
    delete r.bolas;
    return st.said.join(', ') || null;
  },
  // Nissa, Genesis Mage +2: "Untap up to two target creatures and up to two target lands." One target list of up to
  // four creatures and lands: at most two of each are untapped. { untapTwoAndTwo: true }
  untapTwoAndTwo(game, ctx) {
    let c = 0, l = 0;
    const out = [];
    for (const t of ctx.targets || []) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield') continue;
      const ch = characteristics(game, o);
      if (ch.creature && c < 2) c++;
      else if (/\bLand\b/.test(String(ch.type || '')) && l < 2) l++;
      else continue;
      untapOne(game, o);
      out.push(game.cardName(o));
    }
    return out.length ? `untapped ${out.join(', ')}` : null;
  },
  // Nissa, Nature's Artisan −4: "Reveal the top two cards of your library. Put all land cards from among them onto the
  // battlefield and the rest into your hand." { revealTwoLands: 2 }
  revealTwoLands(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, n);
    if (!top.length) return `${p.name}'s library is empty`;
    const names = top.map((u) => game.cardName(game.objects.get(u)));
    for (const u of top) {
      const o = game.objects.get(u);
      const land = /\bLand\b/.test(String(game.card(o.card)?.type || ''));
      moveObject(game, o, land ? 'battlefield' : 'hand', { by: null, quiet: true, controller: p.id });
    }
    return `${p.name} revealed ${names.join(', ')}`;
  },

  // ---- Duet batch 23
  // Saheeli, the Gifted +1: "The next spell you cast this turn has affinity for artifacts." An end-of-turn emblem
  // with costLess 'perArtifact'; its youCast trigger drops it, so only the next spell is cheaper. { saheeliAffinity: true }
  saheeliAffinity(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const tag = `affinity:${ctx.stackUid ?? ''}:${game.turn?.number ?? 0}`;
    EFFECTS.emblem(game, ctx, { text: 'The next spell you cast this turn has affinity for artifacts.', untilEot: true, tag,
      static: [{ costLess: 'perArtifact', anySpell: true }],
      triggers: [{ on: 'youCast', text: 'That spell was the one with affinity for artifacts.', do: [{ dropEmblem: tag }] }] }, {});
    return `${p.name}'s next spell this turn has affinity for artifacts`;
  },
  dropEmblem(game, ctx, tag) {
    const p = playerOf(game, ctx.controller);
    if (!p?.emblems?.some((e) => e.tag === tag)) return null;
    p.emblems = p.emblems.filter((e) => e.tag !== tag);
    return null;
  },

  // ---- Duet batch 24
  // Teferi, Timeless Voyager −8: "Each creature target opponent controls phases out. Until the end of your next turn,
  // they can't phase in." (o.phaseHold, read by phasing.js phaseIn and turns.js) { phaseOutHeld: true }
  phaseOutHeld(game, ctx) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const out = [];
    for (const o of game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === pid && characteristics(game, x).creature)) {
      if (o.zone !== 'battlefield') continue; // gone with what it was attached to
      for (const x of phaseOut(game, o)) { x.phaseHold = { pid: ctx.controller }; if (x.uid === o.uid) out.push(game.cardName(o)); }
    }
    return out.length ? `${out.join(', ')} phased out until the end of ${game.playerName(ctx.controller)}'s next turn` : 'no creatures to phase out';
  },
  // Tezzeret, Master of Metal −8: "Gain control of all artifacts and creatures target opponent controls." { gainAllFrom: true }
  gainAllFrom(game, ctx) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const out = [];
    for (const o of game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === pid && (characteristics(game, x).creature || /\bArtifact\b/.test(characteristics(game, x).type)))) {
      if (setController(game, o, ctx.controller)) out.push(game.cardName(o));
    }
    return out.length ? `${game.playerName(ctx.controller)} gained control of ${out.join(', ')}` : null;
  },
  // "For each opponent, return up to one target … that player controls to its owner's hand." (The Theorist, Vronos):
  // up to one per controller is returned. { bouncePerOpponent: true }
  bouncePerOpponent(game, ctx) {
    const seen = new Set(), out = [];
    for (const t of ctx.targets || []) {
      const o = game.objects.get(t);
      if (!o || o.zone !== 'battlefield' || o.controller === ctx.controller || seen.has(o.controller)) continue;
      seen.add(o.controller);
      const name = game.cardName(o);
      moveObject(game, o, 'hand', { by: null, quiet: true });
      out.push(name);
    }
    return out.length ? `returned ${out.join(', ')} to ${out.length === 1 ? "its owner's hand" : "their owners' hands"}` : null;
  },
  // Tezzeret, Cruel Captain 0: "Untap target artifact or creature. If it's an artifact creature, put a +1/+1 counter on
  // it." { untapArtifactCounter: true }
  untapArtifactCounter(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    untapOne(game, o);
    const c = characteristics(game, o);
    const both = c.creature && /\bArtifact\b/.test(c.type);
    if (both) putCounters(game, o, '+1/+1', 1, ctx.controller);
    return `untapped ${game.cardName(o)}${both ? ' and put a +1/+1 counter on it' : ''}`;
  },
  // Tezzeret, Cruel Captain's emblem: "put three +1/+1 counters on target artifact you control. If it's not a creature,
  // it becomes a 0/0 Robot artifact creature." { robotCounters: 3 }
  robotCounters(game, ctx, n) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    putCounters(game, o, '+1/+1', n, ctx.controller);
    const made = !characteristics(game, o).creature;
    if (made) o.animated = { artifact: true, pt: [0, 0], types: ['Robot'] };
    return `${game.cardName(o)} got ${n} +1/+1 counters${made ? ' and became a 0/0 Robot artifact creature' : ''}`;
  },
  // Vronos, Masked Inquisitor +1: "Up to two other target planeswalkers you control phase out at the beginning of the
  // next end step." { phaseOutAtEnd: true }
  phaseOutAtEnd(game, ctx) {
    const ts = (ctx.targets || []).filter((t) => game.objects.get(t)?.zone === 'battlefield');
    if (!ts.length) return null;
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ phaseOutUids: ts }], text: `${ctx.name}: ${ts.map((t) => game.cardName(game.objects.get(t))).join(' and ')} phase out` });
    return `${ts.map((t) => game.cardName(game.objects.get(t))).join(' and ')} will phase out at the beginning of the next end step`;
  },
  phaseOutUids(game, ctx, uids) {
    const out = [];
    for (const u of uids) { const o = game.objects.get(u); if (o?.zone === 'battlefield' && phaseOut(game, o).length) out.push(game.cardName(o)); }
    return out.length ? `${out.join(', ')} phased out` : null;
  },
  // Vronos, Masked Inquisitor −7: "Target artifact you control becomes a 9/9 Construct artifact creature and gains
  // vigilance, indestructible, and 'This creature can't be blocked.'" (for good) { becomeConstruct: [9, 9] }
  becomeConstruct(game, ctx, pt) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    o.animated = { artifact: true, pt: [...pt], types: ['Construct'], keywords: ['vigilance', 'indestructible', 'unblockable'] };
    return `${game.cardName(o)} is a ${pt.join('/')} Construct artifact creature with vigilance, indestructible and can't be blocked`;
  },
  // "Partner with Rowan Kenrith" (Will Kenrith): "When this enters, target player may search their library for a card
  // named Rowan Kenrith, reveal it, put it into their hand, then shuffle." { partnerFetch: 'Rowan Kenrith' }
  partnerFetch(game, ctx, name) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t)) ?? ctx.controller;
    const p = playerOf(game, pid);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id).filter((u) => game.cardName(game.objects.get(u)) === name);
    if (!ctx.answer) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: search your library for ${name}?`, options: [...(lib.length ? [{ value: lib[0], label: `Put ${name} into your hand`, card: game.objects.get(lib[0]).card }] : []), { value: 'no', label: lib.length ? "Don't" : `No ${name} in your library: shuffle` }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((v) => lib.includes(v));
    if (u) moveObject(game, game.objects.get(u), 'hand', { by: p.id, quiet: true });
    shuffleLibrary(game, p.id);
    return u ? `${p.name} revealed ${name} and put it into their hand` : `${p.name} didn't take ${name}`;
  },


  // ---- Duet batch 25
  // Garruk the Slayer −10: "Destroy target creature. Put loyalty counters on Garruk the Slayer equal to that creature's
  // toughness." (its toughness as it last existed) { destroyGainLoyalty: true }
  destroyGainLoyalty(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const n = Math.max(0, characteristics(game, o).toughness || 0);
    const out = EFFECTS.destroy(game, ctx, true, { to: 'target' });
    const self = game.objects.get(ctx.source);
    if (self?.zone === 'battlefield' && n) putCounters(game, self, 'loyalty', n, ctx.controller);
    return [out, n && self?.zone === 'battlefield' ? `${game.cardName(self)} got ${n} loyalty counters` : null].filter(Boolean).join(', ') || null;
  },
  // Ugin, Eye of the Storms −11: "Search your library for any number of colorless nonland cards, exile them, then shuffle.
  // Until end of turn, you may cast those cards without paying their mana costs." { exileColorlessFree: true }
  exileColorlessFree(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const lib = zoneList(game, 'library', p.id).filter((u) => { const c = game.card(game.objects.get(u).card); return c && !/\bLand\b/.test(c.type || '') && !(c.colors || []).length; });
    if (ctx.answer == null && lib.length) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: exile any number of colorless nonland cards to cast free this turn`, options: lib.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: lib.length } };
    const picked = [].concat(ctx.answer ?? []).filter((u) => lib.includes(u));
    const names = [];
    for (const u of picked) {
      const o = game.objects.get(u);
      names.push(game.cardName(o));
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) obj.playableBy = { pid: p.id, turn: game.turn?.number, free: true, castOnly: true };
    }
    shuffleLibrary(game, p.id);
    return names.length ? `${p.name} exiled ${names.join(', ')} and may cast them free this turn` : `${p.name} exiled nothing`;
  },
  // Tezzeret, Cruel Machinist −7: "Put any number of cards from your hand onto the battlefield face down. They're 5/5
  // artifact creatures." (o.faceDownAs, read by layers.js) { handFaceDown: [5, 5] }
  handFaceDown(game, ctx, pt) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const hand = zoneList(game, 'hand', p.id).slice();
    if (ctx.answer == null && hand.length) return { wait: { pid: p.id, kind: 'resolve', private: true, prompt: `${ctx.name}: put any number of cards from your hand onto the battlefield face down as ${pt.join('/')} artifact creatures`, options: hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: hand.length } };
    const picked = [].concat(ctx.answer ?? []).filter((u) => hand.includes(u));
    for (const u of picked) {
      const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, faceDown: true, controller: p.id });
      if (obj) obj.faceDownAs = { type: 'Artifact Creature', pt: [...pt] };
    }
    return `${p.name} put ${picked.length} card${picked.length === 1 ? '' : 's'} onto the battlefield face down as ${pt.join('/')} artifact creatures`;
  },
  // Minsc & Boo −2: "Sacrifice a creature. When you do, Minsc & Boo deals X damage to any target, where X is that
  // creature's power. If the sacrificed creature was a Hamster, draw X cards." (the target is chosen with the ability)
  // { flingHamster: true }
  flingHamster(game, ctx) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const mine = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === p.id && characteristics(game, o).creature; });
    if (!mine.length) return `${p.name} has no creature to sacrifice`;
    if (ctx.answer == null) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: sacrifice a creature`, options: mine.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((v) => mine.includes(v)) ?? mine[0];
    const o = game.objects.get(u);
    const c = characteristics(game, o);
    const x = Math.max(0, c.power || 0), hamster = /\bHamster\b/.test(c.type || ''), name = game.cardName(o);
    moveObject(game, o, 'graveyard', { by: p.id, quiet: true, sacrifice: true });
    const src = game.objects.get(ctx.source);
    const t = ctx.targets?.[0];
    const out = [`${p.name} sacrificed ${name}`];
    if (t != null && x > 0) out.push(dealDamage(game, src?.zone === 'battlefield' ? src : null, t, x, ctx));
    if (hamster && x > 0) { drawCards(game, p.id, x, { by: null }); out.push(`${p.name} drew ${x}`); }
    return out.filter(Boolean).join(', ');
  },
  // Dakkon, Shadow Slayer −6: "You may put an artifact card from your hand or graveyard onto the battlefield."
  // { artifactFromHandOrYard: true }
  artifactFromHandOrYard(game, ctx, v) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const word = typeof v === 'string' ? v : 'Artifact'; // 'Equipment': Nahiri, the Lithomancer −2
    const art = (u) => new RegExp(`\\b${word}\\b`).test(game.card(game.objects.get(u)?.card)?.type || '');
    const list = [...zoneList(game, 'hand', p.id), ...zoneList(game, 'graveyard', p.id)].filter(art);
    if (!list.length) return `${p.name} has no ${word.toLowerCase()} card in hand or graveyard`;
    if (ctx.answer == null) return { wait: { pid: p.id, kind: 'resolve', prompt: `${ctx.name}: put ${/^[AEIOU]/.test(word) ? 'an' : 'a'} ${word.toLowerCase()} card from your hand or graveyard onto the battlefield?`, options: [...list.map((u) => ({ value: u, label: `${game.cardName(game.objects.get(u))} (${game.objects.get(u).zone})`, card: game.objects.get(u).card })), { value: 'none', label: "Don't" }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((v) => list.includes(v));
    if (!u) return `${p.name} put nothing onto the battlefield`;
    const name = game.cardName(game.objects.get(u));
    moveObject(game, game.objects.get(u), 'battlefield', { by: p.id, quiet: true, controller: p.id });
    return `${p.name} put ${name} onto the battlefield`;
  },

  // ---- Duet batch 26
  // Arzakon −7: "Each player shuffles their hand and graveyard into their library, then draws seven cards."
  // { everyoneReshufflesDraws: 7 }
  everyoneReshufflesDraws(game, ctx, n) {
    const ps = game.players.filter((x) => !x.lost);
    for (const p of ps) {
      for (const z of ['hand', 'graveyard']) for (const u of [...zoneList(game, z, p.id)]) moveObject(game, game.objects.get(u), 'library', { by: null, quiet: true });
      shuffleLibrary(game, p.id);
    }
    for (const p of ps) drawCards(game, p.id, n, { by: null });
    return `each player shuffled their hand and graveyard into their library and drew ${n}`;
  },
  // Greensleeves −3: "Mill three cards. Put all permanent cards from among them into your hand." { millPermanentsToHand: 3 }
  millPermanentsToHand(game, ctx, n) {
    const p = playerOf(game, ctx.controller);
    if (!p) return null;
    const top = zoneList(game, 'library', p.id).slice(0, n);
    const milled = top.map((u) => moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true }).obj).filter(Boolean);
    const perm = milled.filter((o) => castFaces(game.card(o.card)).some((f) => /\b(?:Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(f.type || '')) || /\bLand\b/.test(game.card(o.card)?.type || ''));
    const names = perm.map((o) => game.cardName(o));
    for (const o of perm) moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${p.name} milled ${milled.length}${names.length ? ` and put ${names.join(', ')} into their hand` : ''}`;
  },
  // Lord of the Pit's upkeep: "sacrifice another creature. If you can't, this deals 7 damage to you." (after a
  // sacrificeEach) { damageIfNoSacrifice: 7 }
  damageIfNoSacrifice(game, ctx, n) {
    if ((game.objects.get(ctx.stackUid)?.sacrificedBy || []).includes(ctx.controller)) return null;
    const src = game.objects.get(ctx.source);
    return dealDamage(game, src?.zone === 'battlefield' ? src : null, ctx.controller, n, ctx);
  },
  // Sifa Grent −6: "Each opponent exiles the top two cards of their library. Until end of turn, you may play those
  // cards without paying their mana costs." { exileTopOpponentsFree: 2 }
  exileTopOpponentsFree(game, ctx, n) {
    const names = [];
    for (const q of game.players.filter((x) => !x.lost && x.id !== ctx.controller)) {
      for (const u of zoneList(game, 'library', q.id).slice(0, n)) {
        const o = game.objects.get(u);
        names.push(game.cardName(o));
        const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
        if (obj) obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true };
      }
    }
    return names.length ? `exiled ${names.join(', ')}; ${game.playerName(ctx.controller)} may play them free this turn` : null;
  },

  // ---- Duet batch 27
  // A Note token leaving: "put two loyalty counters on a Huatli planeswalker you control" (one of yours, chosen)
  // { loyaltyOnOne: { filter, n } }
  loyaltyOnOne(game, ctx, spec) {
    const list = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && matches(game, spec.filter, o, { controller: ctx.controller }); });
    if (!list.length) return null;
    if (list.length > 1 && ctx.answer == null) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: which one gets ${spec.n} loyalty counters?`, options: list.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const u = list.length === 1 ? list[0] : [].concat(ctx.answer).find((v) => list.includes(v)) ?? list[0];
    const o = game.objects.get(u);
    putCounters(game, o, 'loyalty', spec.n, ctx.controller);
    return `${game.cardName(o)} got ${spec.n} loyalty counters`;
  },
  // Inzerva, Master of Insights −2: "Look at the top two cards of each other player's library, then put any number of
  // them on the bottom of that library and the rest on top in any order." (the ones left keep their order)
  // { topTwoEachOtherPlayer: 2 }
  topTwoEachOtherPlayer(game, ctx, n) {
    const r = game.objects.get(ctx.stackUid)?.resolving || {};
    const st = (r.inzerva ||= { i: 0, said: [] });
    const others = game.players.filter((x) => !x.lost && x.id !== ctx.controller).map((x) => x.id);
    if (ctx.answer != null && st.i < others.length) {
      const pid = others[st.i], lib = zoneList(game, 'library', pid);
      const down = [].concat(ctx.answer).filter((u) => lib.slice(0, n).includes(u));
      for (const u of down) { lib.splice(lib.indexOf(u), 1); lib.push(u); }
      st.said.push(`${down.length} of ${game.playerName(pid)}'s to the bottom`);
      st.i++;
    }
    for (; st.i < others.length; st.i++) {
      const pid = others[st.i], top = zoneList(game, 'library', pid).slice(0, n);
      if (!top.length) continue;
      return { wait: { pid: ctx.controller, kind: 'resolve', private: true, prompt: `${ctx.name}: the top of ${game.playerName(pid)}'s library. Choose any to put on the bottom.`, options: top.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: top.length } };
    }
    delete r.inzerva;
    return st.said.length ? `${game.playerName(ctx.controller)} put ${st.said.join(', ')}` : null;
  },
  // Inzerva's emblem: "Whenever an opponent draws a card, this emblem deals 1 damage to them." { pingDrawer: 1 }
  pingDrawer(game, ctx, n) {
    const pid = ctx.event?.player ?? ctx.event?.pid;
    if (!pid || !game.playerById(pid)) return null;
    return dealDamage(game, null, pid, n, ctx);
  },
  // Elminster: "Whenever you scry, the next instant or sorcery spell you cast this turn costs {X} less to cast, where X is
  // the number of cards looked at while scrying this way." { scryDiscount: true }
  scryDiscount(game, ctx) {
    const n = ctx.event?.n || 0;
    if (!n) return null;
    const tag = `scry:${ctx.stackUid ?? ''}:${game.turn?.number ?? 0}`;
    EFFECTS.emblem(game, ctx, { text: `The next instant or sorcery spell you cast this turn costs {${n}} less to cast.`, untilEot: true, tag,
      static: [{ costLess: n, spells: 'Instant|Sorcery' }],
      triggers: [{ on: 'youCastSpell', spell: 'spell.instantOrSorcery', text: 'That spell was the cheaper one.', do: [{ dropEmblem: tag }] }] }, {});
    return `${game.playerName(ctx.controller)}'s next instant or sorcery this turn costs {${n}} less`;
  },
  // Elminster −3: "Exile the top card of your library. Create a number of 1/1 blue Faerie Dragon creature tokens with
  // flying equal to that card's mana value." { exileTopFaerieDragons: true }
  exileTopFaerieDragons(game, ctx) {
    const top = zoneList(game, 'library', ctx.controller)[0];
    if (!top) return null;
    const o = game.objects.get(top);
    const name = game.cardName(o), mv = manaValueOf(game, o) || 0;
    moveObject(game, o, 'exile', { by: null, quiet: true });
    const made = mv ? EFFECTS.createToken(game, ctx, { name: 'Faerie Dragon', pt: [1, 1], colors: ['U'], types: 'Token Creature — Faerie Dragon', keywords: ['flying'], text: 'Flying', n: mv }, {}) : null;
    return `exiled ${name} (mana value ${mv})${made ? `; ${made}` : ''}`;
  },
  // Mr. Monopoly −2, Heist!: "Exile the top two cards of target opponent's library. Until end of turn, you may play
  // those cards, and mana of any type can be spent to cast them." { heist: 2 }
  heist(game, ctx, n) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const names = [];
    for (const u of zoneList(game, 'library', pid).slice(0, n)) {
      const o = game.objects.get(u);
      names.push(game.cardName(o));
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj) obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, anyMana: true };
    }
    return names.length ? `exiled ${names.join(', ')}; ${game.playerName(ctx.controller)} may play them this turn` : null;
  },
  // Tasha, Unholy Archmage +1: "Until your next turn, whenever a creature attacks you or Tasha, put a -1/-1 counter on
  // that creature." (an until-your-next-turn emblem whose trigger knows Tasha) { tashaWatch: true }
  tashaWatch(game, ctx) {
    const text = 'Until your next turn, whenever a creature attacks you or Tasha, put a -1/-1 counter on that creature.';
    EFFECTS.emblem(game, ctx, { text, untilYourTurn: true, triggers: [{ on: 'creatureAttacksYouOrPw', pw: ctx.source, text: 'Put a -1/-1 counter on that creature.', do: [{ addCounter: { n: 1, kind: '-1/-1' }, to: 'eventObject' }] }] }, {});
    return `until ${game.playerName(ctx.controller)}'s next turn, creatures attacking them or Tasha get a -1/-1 counter`;
  },
  // Tasha −2: "Target opponent puts a creature card of their choice from their graveyard onto the battlefield under
  // your control. That creature gains ward {2}." { theirCreatureToMe: true }
  theirCreatureToMe(game, ctx) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const list = zoneList(game, 'graveyard', pid).filter((u) => /\bCreature\b/.test(game.card(game.objects.get(u).card)?.type || ''));
    if (!list.length) return `${game.playerName(pid)} has no creature card in their graveyard`;
    if (ctx.answer == null) return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: choose a creature card from your graveyard to put onto the battlefield under ${game.playerName(ctx.controller)}'s control`, options: list.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((v) => list.includes(v)) ?? list[0];
    const name = game.cardName(game.objects.get(u));
    const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (obj) obj.keywordsKept = [...(obj.keywordsKept || []), 'ward {2}'];
    return `${name} entered under ${game.playerName(ctx.controller)}'s control with ward {2}`;
  },
  // Tasha −6: "Target opponent reveals cards from the top of their library until they reveal three creature cards. Put
  // those cards onto the battlefield under your control. That player puts the rest into their graveyard."
  // { revealThreeCreatures: 3 }
  revealThreeCreatures(game, ctx, n) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const lib = zoneList(game, 'library', pid);
    const got = [], rest = [];
    for (const u of [...lib]) {
      if (got.length >= n) break;
      (/\bCreature\b/.test(game.card(game.objects.get(u).card)?.type || '') ? got : rest).push(u);
    }
    const names = got.map((u) => game.cardName(game.objects.get(u)));
    game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${[...got, ...rest].map((u) => game.cardName(game.objects.get(u))).join(', ') || 'nothing'}.` }, { by: null, manual: false });
    for (const u of got) moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    for (const u of rest) moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true });
    return `${game.playerName(ctx.controller)} put ${names.join(', ') || 'nothing'} onto the battlefield; ${rest.length} went to the graveyard`;
  },

  // ---- Duet batch 28
  // Ajani, Nacatl Avenger −4: "Each opponent chooses an artifact, a creature, an enchantment, and a planeswalker from
  // among the nonland permanents they control, then sacrifices the rest." { keepOneOfEachType: true }
  keepOneOfEachType(game, ctx) {
    const TYPES = ['Artifact', 'Creature', 'Enchantment', 'Planeswalker'];
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    const st = (r.keepTypes ||= { i: 0, k: 0, kept: [], said: [] });
    const opps = game.players.filter((x) => !x.lost && x.id !== ctx.controller).map((x) => x.id);
    const nonland = (pid) => game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && !/\bLand\b/.test(characteristics(game, o).type || ''); });
    const finish = (pid) => {
      for (const u of nonland(pid).filter((v) => !st.kept.includes(v))) { const o = game.objects.get(u); st.said.push(`${game.playerName(pid)} sacrificed ${game.cardName(o)}`); moveObject(game, o, 'graveyard', { by: pid, quiet: true, sacrifice: true }); }
      st.i++; st.k = 0;
    };
    if (ctx.answer != null && st.i < opps.length) { const v = [].concat(ctx.answer)[0]; if (nonland(opps[st.i]).includes(v)) st.kept.push(v); st.k++; }
    while (st.i < opps.length) {
      const pid = opps[st.i];
      if (st.k >= TYPES.length) { finish(pid); continue; }
      const t = TYPES[st.k];
      const list = nonland(pid).filter((u) => !st.kept.includes(u) && new RegExp(`\\b${t}\\b`).test(characteristics(game, game.objects.get(u)).type || ''));
      if (!list.length) { st.k++; continue; }
      return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: choose ${/^[AEIOU]/.test(t) ? 'an' : 'a'} ${t.toLowerCase()} to keep (the nonland permanents you don't keep are sacrificed)`, options: list.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    }
    delete r.keepTypes;
    return st.said.join(', ') || 'nothing was sacrificed';
  },
  // Tamiyo, Seasoned Scholar −3: "Return target instant or sorcery card from your graveyard to your hand. If it's a green
  // card, add one mana of any color." { toHandGreenMana: true }
  toHandGreenMana(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'graveyard') return null;
    const name = game.cardName(o), green = (game.card(o.card)?.colors || []).includes('G');
    moveObject(game, o, 'hand', { by: null, quiet: true });
    if (green) return EFFECTS.addManaCombo(game, ctx, { n: 1 }, {}) ?? `returned ${name}`;
    return `returned ${name} to hand`;
  },
  // Tamiyo −7: "Draw cards equal to half the number of cards in your library, rounded up." { drawHalfLibrary: true }
  drawHalfLibrary(game, ctx) {
    const n = Math.ceil(zoneList(game, 'library', ctx.controller).length / 2);
    if (n) drawCards(game, ctx.controller, n, { by: null });
    return `${game.playerName(ctx.controller)} drew ${n}`;
  },
  // Ral, Monsoon Mage: "flip a coin. If you lose the flip, Ral deals 1 damage to you. If you win the flip, you may exile
  // Ral. If you do, return him to the battlefield transformed under his owner's control." { ralFlip: true }
  ralFlip(game, ctx) {
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    if (r.flip == null) {
      r.flip = rand() < 0.5 ? 'win' : 'lose';
      game.emit('coin', { pid: ctx.controller, text: `${game.playerName(ctx.controller)} flipped a coin for ${ctx.name}: ${r.flip === 'win' ? 'won' : 'lost'}.` }, { by: null, manual: false });
      if (r.flip === 'lose') { const src = game.objects.get(ctx.source); return dealDamage(game, src?.zone === 'battlefield' ? src : null, ctx.controller, 1, ctx); }
      if (game.objects.get(ctx.source)?.zone !== 'battlefield') return 'won the flip';
      return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: you won the flip. Exile Ral and return him transformed?`, options: [{ value: 'yes', label: 'Transform' }, { value: 'no', label: "Don't" }], min: 1, max: 1 } };
    }
    if (r.flip === 'lose') return null;
    return [].concat(ctx.answer)[0] === 'yes' ? EFFECTS.exileReturnTransformed(game, ctx, true, {}) : 'won the flip; Ral stays';
  },
  // Ral, Leyline Prodigy −8: "Exile the top eight cards of your library. You may cast instant and sorcery spells from
  // among them this turn without paying their mana costs." { exileTopCastSpellsFree: 8 }
  exileTopCastSpellsFree(game, ctx, n) {
    const names = [];
    for (const u of zoneList(game, 'library', ctx.controller).slice(0, n)) {
      const o = game.objects.get(u);
      const spell = /\b(?:Instant|Sorcery)\b/.test(game.card(o.card)?.type || '');
      names.push(game.cardName(o));
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (obj && spell) obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, castOnly: true };
    }
    return names.length ? `exiled ${names.join(', ')}` : null;
  },
  // Chandra, Flameshaper +2: "Exile the top three cards of your library. Choose one. You may play that card this turn."
  // { exileThreePlayOne: 3 }
  exileThreePlayOne(game, ctx, n) {
    const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
    if (!r.chandra) {
      r.chandra = [];
      for (const u of zoneList(game, 'library', ctx.controller).slice(0, n)) { const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }); if (obj) r.chandra.push(obj.uid); }
      if (r.chandra.length > 1) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: choose one to play this turn`, options: r.chandra.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    }
    const u = r.chandra.length === 1 ? r.chandra[0] : [].concat(ctx.answer ?? []).find((v) => r.chandra.includes(v));
    const o = u && game.objects.get(u);
    if (o?.zone === 'exile') o.playableBy = { pid: ctx.controller, turn: game.turn?.number };
    return o ? `${game.playerName(ctx.controller)} may play ${game.cardName(o)} this turn` : null;
  },

  // ---- Duet batch 29
  // "Each opponent loses N life. You gain life equal to the life lost this way." (Ob Nixilis of the Black Oath +2)
  // { drainEachOpponent: 1 }
  drainEachOpponent(game, ctx, n) {
    const opps = game.players.filter((x) => !x.lost && x.id !== ctx.controller);
    for (const q of opps) { q.life -= n; q.lostLifeThisTurn = true; }
    const total = opps.length * n;
    const gained = total ? EFFECTS.gainLife(game, ctx, total, {}) : null;
    return [`each opponent lost ${n} life`, gained].filter(Boolean).join(', ');
  },
  // Ral Zarek, Guest Lecturer −7: "Flip five coins. Target opponent skips their next X turns, where X is the number of
  // coins that came up heads." (p.skipTurns, read by turns.js passTurn) { flipSkipTurns: 5 }
  flipSkipTurns(game, ctx, n) {
    const pid = (ctx.targets || []).find((t) => game.playerById(t));
    if (!pid) return null;
    const flips = Array.from({ length: n }, () => (rand() < 0.5 ? 'heads' : 'tails'));
    const heads = flips.filter((f) => f === 'heads').length;
    game.emit('coin', { pid: ctx.controller, text: `${game.playerName(ctx.controller)} flipped ${n} coins for ${ctx.name}: ${flips.join(', ')}.` }, { by: null, manual: false });
    const p = game.playerById(pid);
    if (heads) p.skipTurns = (p.skipTurns || 0) + heads;
    return `${game.playerName(pid)} skips their next ${heads} turn${heads === 1 ? '' : 's'}`;
  },
  // Vraska, Scheming Gorgon −10: "Until end of turn, creatures you control gain deathtouch and 'Whenever this creature
  // deals damage to an opponent, that player loses the game.'" (o.temp.hitLoses, read by triggers.js) { vraskaDoom: true }
  vraskaDoom(game, ctx) {
    const list = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature);
    for (const o of list) { o.temp.keywords = [...new Set([...(o.temp.keywords || []), 'deathtouch'])]; o.temp.hitLoses = true; }
    return list.length ? `${list.map((o) => game.cardName(o)).join(', ')} gained deathtouch and “whenever this creature deals damage to an opponent, that player loses the game”` : null;
  },
};

// "Enchant creature you control" → 'creature.you' (an Aura with no script)
function auraFilterOf(text) {
  const m = /^Enchant ([a-z ]+?)(?: you control)?$/im.exec(text || '');
  if (!m) return 'permanent';
  const w = m[1].trim().split(' ').pop();
  const kind = { creature: 'creature', permanent: 'permanent', land: 'land', artifact: 'artifact', enchantment: 'enchantment', planeswalker: 'planeswalker' }[w] || 'permanent';
  return /you control$/im.test(m[0]) ? `${kind}.you` : kind;
}
