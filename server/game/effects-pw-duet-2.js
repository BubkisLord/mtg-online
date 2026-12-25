// Planeswalker effects added by Duet, batches 12 to 15 (Estrid, the Masked … ).
// Merged into EFFECTS at the bottom of effects.js, like effects-pw-duet.js (split out of it on 25 Dec 2026).
import { EFFECTS, dealDamage, who } from './effects.js';
import { zoneList, moveObject, shuffleLibrary, newObject, drawCards, setController, becomeCopy } from './zones.js';
import { characteristics } from './layers.js';
import { scriptByName } from '../cards/registry.js';
import { putCounters } from './counters.js';
import { matches, manaValueOf } from './targets-filter.js';
import { rand } from './util.js';
import { record } from './triggers.js';
import { phaseOut } from './phasing.js';
import { playerOf, PW_DUET_EFFECTS } from './effects-pw-duet.js';

// "Enchant creature you control" → 'creature.you' (an Aura with no script)
function auraFilterOf(text) {
  const m = /^Enchant ([a-z ]+?)(?: you control)?$/im.exec(text || '');
  if (!m) return 'permanent';
  const w = m[1].trim().split(' ').pop();
  const kind = { creature: 'creature', permanent: 'permanent', land: 'land', artifact: 'artifact', enchantment: 'enchantment', planeswalker: 'planeswalker' }[w] || 'permanent';
  return /you control$/im.test(m[0]) ? `${kind}.you` : kind;
}

export function pwDuetEffects2() { return {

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
}; }
