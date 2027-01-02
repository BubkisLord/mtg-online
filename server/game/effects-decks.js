// Effects for the cards that finish the library Commander decks and raise the precons (scripts-decks.js).
import { EFFECTS, dealDamage, who, objOf } from './effects.js';
import { moveObject, zoneList, shuffleLibrary, drawCards, newObject, setController, becomeCopy } from './zones.js';
import { putAbility, record } from './triggers.js';
import { scriptByName } from '../cards/registry.js';
import { matches, countOf, withAmounts, manaValueOf } from './targets-filter.js';
import { rand, shuffle, blocksOf } from './util.js';
import { characteristics, isCreature } from './layers.js';
import { putCounters, playerCountersAfter } from './counters.js';
import { copyFor, retarget } from './demonstrate.js';
import { castFaces } from './mana.js';

// what `pid`'s creatures may attack besides players (combat.js has the same; imported here it would loop)
const attackablePermanents = (game, pid) => game.zones.battlefield.map((u) => game.objects.get(u)).map((o) => {
  const t = characteristics(game, o).type;
  const d = /\bPlaneswalker\b/.test(t) ? o.controller : /\bBattle\b/.test(t) ? o.protector : null;
  return d && d !== pid && !game.playerById(d)?.lost ? { uid: o.uid, defender: d } : null;
}).filter(Boolean);
const WARRIOR = { name: 'Warrior', pt: [1, 1], colors: ['R'], types: 'Token Creature — Warrior', keywords: [], text: '' };
const SERVO = { name: 'Servo', pt: [1, 1], colors: [], types: 'Token Artifact Creature — Servo', keywords: [], text: '' };
const textOf = (game, o) => { const card = o?.card && game.card(o.card); return (o?.face && card?.faces?.[o.face]?.text) || card?.text || o?.token?.text || ''; };
// a resolving spell's or ability's own scratch state (a choice asked of several players in turn)
const scratch = (game, ctx, key) => { const r = game.objects.get(ctx.stackUid)?.resolving; return r ? ((r[key] ||= {})) : {}; };
const opponentsOf = (game, pid) => game.players.filter((p) => !p.lost && p.id !== pid);
const isLand = (game, o) => /\bLand\b/.test(game.card(o?.card)?.type || '');

// Token copies of a card in a graveyard or exile (Feldon, Osgir): `artifact` adds the type in front
// ("except it's an artifact in addition to its other types"); `haste`: it gains haste. Returns the tokens.
export function cardCopyTokens(game, pid, src, n, { artifact = false, haste = false } = {}) {
  const card = game.card(src.card);
  if (!card) return [];
  const c = characteristics(game, src);
  const script = scriptByName(c.name, card);
  const made = [];
  for (let i = 0; i < n; i++) {
    const o = newObject(game, { card: src.card, owner: pid, controller: pid, zone: 'battlefield', token: { name: c.name, pt: null, colors: [...(c.colors || [])], types: `Token ${c.type}`, text: c.text || '', keywords: [...(card.keywords || [])], copy: true, ...(script && { script }) } });
    if (artifact && !/\bArtifact\b/.test(c.type)) becomeCopy(game, o, src, { front: ['Artifact'] }, pid);
    game.zones.battlefield.push(o.uid);
    o.summoningSick = true; o.enteredTurn = game.turn?.number ?? 0;
    if (haste) o.temp.keywords = [...(o.temp.keywords || []), 'haste'];
    (game.trig ||= []).push({ type: 'move', from: null, to: 'battlefield', oldUid: null, newUid: o.uid, card: src.card, face: 0, controller: pid, owner: pid, token: true, creature: c.creature, land: /\bLand\b/.test(c.type), keywords: [...(card.keywords || [])], counters: {} });
    made.push(o);
  }
  return made;
}
const sacrificeAtEnd = (game, pid, objs, name) => { if (objs.length) (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: pid, card: null, do: objs.map((o) => ({ sacrificeUid: o.uid })), text: `${name}: sacrifice the token${objs.length > 1 ? 's' : ''}` }); };
const isType = (game, o, t) => new RegExp(`\\b${t}\\b`).test(game.card(o?.card)?.type || '');

export const DECK_EFFECTS = {
  // Echo (keywords.js): "sacrifice it unless you pay its echo cost", once, in the first upkeep it's due
  echo(game, ctx, _v, eff) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || !o.echoDue) return null;
    const cost = /^Echo ((?:\{[^}]+\})+)/m.exec(game.card(o.card)?.text || '')?.[1];
    if (!cost) { delete o.echoDue; return null; }
    const r = EFFECTS.mayPay(game, ctx, cost, eff);
    if (r && typeof r === 'object' && r.wait) return r;
    delete o.echoDue;
    if (typeof r === 'string' && / paid /.test(r)) return `${r} (echo)`;
    moveObject(game, o, 'graveyard', { by: null, quiet: true, sacrifice: true });
    game.emit('sacrifice', { uid: o.uid, text: `${game.playerName(o.controller)} didn't pay the echo cost, so ${game.cardName(o)} was sacrificed.` }, { by: null, manual: false });
    return `${game.cardName(o)} was sacrificed (echo not paid)`;
  },
  // "When ~ dies, return it to the battlefield transformed under its owner's control." (Edgar, Charmed Groom)
  returnDiedTransformed(game, ctx, _v, eff) {
    const o = game.objects.get(ctx.event?.uid);
    if (!o || o.zone !== 'graveyard') return 'it is no longer in the graveyard, so it stays where it is';
    if ((game.card(o.card)?.faces?.length || 0) < 2) return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: eff?.yours ? ctx.controller : o.owner, enter: { face: 1 } });
    if (!obj) return null;
    if (eff?.tapped) obj.tapped = true;
    game.emit('transform', { uid: obj.uid, face: 1, text: `${ctx.name}: it returned to the battlefield transformed into ${game.cardName(obj)}.` }, { by: null, manual: false });
    return `returned transformed as ${game.cardName(obj)}`;
  },
  // Shadowspear: "Permanents your opponents control lose hexproof and indestructible until end of turn." (layers.js)
  stripHexInd(game, ctx) {
    if (!game.turn) return null;
    game.turn.stripHexInd = [...new Set([...(game.turn.stripHexInd || []), ctx.controller])];
    return `permanents ${game.playerName(ctx.controller)}'s opponents control lose hexproof and indestructible until end of turn`;
  },
  // "Whenever ~ deals combat damage to a player, they get that many poison counters." (Etali, Primal Sickness)
  poisonEvent(game, ctx) {
    const p = game.playerById(ctx.event?.player);
    const n = playerCountersAfter(game, ctx.controller, ctx.event?.n || 0, ctx.event?.player);
    if (!p || !n) return null;
    p.poison = (p.poison || 0) + n;
    return `${p.name} got ${n} poison counter${n === 1 ? '' : 's'} (${p.poison})`;
  },
  // Etali, Primal Conqueror: "each player exiles cards from the top of their library until they exile a
  // nonland card. You may cast any number of spells from among the nonland cards exiled this way without
  // paying their mana costs." (castable free this turn, like Jace's −8)
  eachExileUntilNonland(game, ctx) {
    const said = [];
    for (const p of game.players.filter((x) => !x.lost)) {
      for (;;) {
        const top = zoneList(game, 'library', p.id)[0];
        if (!top) break;
        const { obj } = moveObject(game, game.objects.get(top), 'exile', { by: null, quiet: true });
        if (!obj) break;
        if (isLand(game, obj)) continue;
        obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, castOnly: true };
        said.push(game.cardName(obj));
        break;
      }
    }
    return said.length ? `exiled ${said.join(', ')}; ${game.playerName(ctx.controller)} may cast them free this turn` : 'nothing exiled';
  },
  // "Each player sacrifices all permanents they control that are one or more colors." (All Is Dust): { sacrificeAll: { filter } }
  sacrificeAll(game, ctx, { filter }) {
    const all = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => matches(game, filter, o, { controller: ctx.controller, source: ctx.source }));
    for (const o of all) moveObject(game, o, 'graveyard', { by: o.controller, quiet: true, sacrifice: true });
    return all.length ? `sacrificed ${all.map((o) => game.cardName(o)).join(', ')}` : 'nothing to sacrifice';
  },
  // Misleading Signpost: "When ~ enters during the declare attackers step, you may reselect which player
  // or permanent target attacking creature is attacking."
  redirectAttack(game, ctx, _v, eff) {
    const a = game.objects.get(ctx.targets?.[0]);
    // the declare attackers step: before any blockers are declared
    if (!a || a.zone !== 'battlefield' || !a.attacking || !(game.turn?.step === 'attackers' || (game.turn?.step === 'blockers' && !game.combat?.blocksDone?.length))) return null;
    const players = game.players.filter((p) => !p.lost && p.id !== a.controller).map((p) => ({ value: p.id, label: p.name }));
    const perms = attackablePermanents(game, a.controller).map(({ uid }) => ({ value: uid, label: game.cardName(game.objects.get(uid)) }));
    const opts = [...players, ...perms];
    if (ctx.answer) {
      const v = ctx.answer[0];
      if (!opts.some((x) => x.value === v)) return `${game.cardName(a)} keeps attacking where it was`;
      const perm = game.objects.get(v);
      if (perm) { a.attacking = attackablePermanents(game, a.controller).find((x) => x.uid === v).defender; a.attackPerm = v; } else { a.attacking = v; a.attackPerm = null; }
      return `${game.cardName(a)} now attacks ${perm ? game.cardName(perm) : game.playerName(v)}`;
    }
    if (opts.length < 2) return null;
    return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: what should ${game.cardName(a)} attack? (or choose none to leave it)`, options: opts, min: 0, max: 1 } };
  },
  // Myr Battlesphere: "you may tap X untapped Myr you control. If you do, this creature gets +X/+0 until
  // end of turn and deals X damage to the player or planeswalker it's attacking."
  battlesphere(game, ctx) {
    const me = game.objects.get(ctx.source);
    if (!me || me.zone !== 'battlefield') return null;
    const myr = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.uid !== me.uid && !o.tapped && o.controller === ctx.controller && /\bMyr\b/.test(characteristics(game, o).type); });
    if (ctx.answer) {
      const picked = ctx.answer.filter((u) => myr.includes(u));
      if (!picked.length) return 'tapped no Myr';
      for (const u of picked) game.objects.get(u).tapped = true;
      const x = picked.length;
      EFFECTS.pump(game, ctx, [x, 0], { to: 'self' });
      const target = me.attackPerm || me.attacking;
      const hit = target ? dealDamage(game, me, target, x, { controller: ctx.controller }) : null;
      return `tapped ${x} Myr: +${x}/+0${hit ? ` and ${x} damage to ${game.objects.get(target) ? game.cardName(game.objects.get(target)) : game.playerName(target)}` : ''}`;
    }
    if (!myr.length) return null;
    return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: tap any number of untapped Myr you control (or none)`, options: myr.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)) })), min: 0, max: myr.length } };
  },
  // Duplicant: "you may exile target nontoken creature" and take on the last exiled creature card's
  // power, toughness and creature types (layers.js reads o.imprint)
  imprintExile(game, ctx) {
    const t = game.objects.get(ctx.targets?.[0]);
    const me = game.objects.get(ctx.source);
    if (!t || t.zone !== 'battlefield') return null;
    const { obj } = moveObject(game, t, 'exile', { by: null, quiet: true });
    if (!obj) return null;
    const card = game.card(obj.card);
    const f = card?.faces?.[0] || card;
    if (me?.zone === 'battlefield' && /\bCreature\b/.test(f?.type || '')) {
      const pt = (f.pt || card.pt || [0, 0]).map((v) => Number(v) || 0);
      const subtypes = String(f.type).split(/\s*—\s*/)[1]?.split(/\s+/).filter(Boolean) || [];
      me.imprint = { pt, subtypes, card: obj.card };
    }
    return `exiled ${game.cardName(obj)} (imprinted on ${ctx.name})`;
  },

  // Mobilize N (keywords.js): N tapped and attacking 1/1 red Warrior tokens, attacking what the creature
  // attacks, sacrificed at the beginning of the next end step. { mobilize: 'text' } reads N from the
  // card ("Mobilize 2"); { mobilize: 'subjectPower' } is X = the attacking creature's power (Infantry Shield).
  mobilize(game, ctx, v) {
    const sub = game.objects.get(ctx.event?.subject ?? ctx.event?.uid ?? ctx.source);
    if (!sub || sub.zone !== 'battlefield' || !sub.attacking) return null;
    const n = v === 'text' ? Number(/mobilize (\d+)/i.exec(textOf(game, sub))?.[1] || 1)
      : v === 'subjectPower' ? Math.max(0, characteristics(game, sub).power || 0) : withAmounts(game, v, ctx);
    if (!(n > 0)) return null;
    return EFFECTS.createToken(game, ctx, { ...WARRIOR, n, tapped: true, attacking: true, attackingPlayer: sub.attacking, sacrificeAtEnd: true }, {});
  },
  // Renown N, Adapt N: +1/+1 counters, once (renown) or while it has none (adapt)
  renown(game, ctx, n) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield' || o.renowned) return null;
    o.renowned = true;
    const put = putCounters(game, o, '+1/+1', n, ctx.controller);
    return `${game.cardName(o)} became renowned with ${put} +1/+1 counter${put === 1 ? '' : 's'}`;
  },
  adapt(game, ctx, v) {
    const o = game.objects.get(ctx.source), n = v === 'X' ? game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0 : v;
    if (!o || o.zone !== 'battlefield') return null;
    const fresh = !!o.temp?.adaptFresh;
    if (fresh) delete o.temp.adaptFresh; // Biomancer's Familiar: once, whatever counters it has
    if (o.counters?.['+1/+1'] > 0 && !fresh) return `${game.cardName(o)} already has a +1/+1 counter, so it doesn't adapt`;
    const put = putCounters(game, o, '+1/+1', n, ctx.controller);
    return `${game.cardName(o)} adapted: ${put} +1/+1 counter${put === 1 ? '' : 's'}`;
  },
  // Modular: the counters it had as it died, on the target
  modular(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]), n = ctx.event?.counters?.['+1/+1'] || 0;
    if (!o || o.zone !== 'battlefield' || !n) return null;
    const put = putCounters(game, o, '+1/+1', n, ctx.controller);
    return `${game.cardName(o)} got ${put} +1/+1 counter${put === 1 ? '' : 's'} (modular)`;
  },
  ingest(game, ctx) {
    const pid = ctx.event?.player, top = pid && zoneList(game, 'library', pid)[0];
    if (!top) return null;
    const name = game.cardName(game.objects.get(top));
    moveObject(game, game.objects.get(top), 'exile', { by: null, quiet: true });
    return `${game.playerName(pid)} exiled ${name}`;
  },
  rampage(game, ctx, n) {
    const o = game.objects.get(ctx.source), more = Math.max(0, game.zones.battlefield.filter((u) => blocksOf(game.objects.get(u)).includes(o?.uid)).length - 1);
    return o && more ? EFFECTS.pump(game, ctx, [n * more, n * more], { to: 'self' }) : null;
  },
  // Fabricate N: "put N +1/+1 counters on it or create N 1/1 colorless Servo artifact creature tokens"
  fabricate(game, ctx, v) {
    const me = game.objects.get(ctx.source);
    const n = v === 'text' ? Number(/fabricate (\d+)/i.exec(textOf(game, me))?.[1] || 1) : Number(v) || 1;
    const servos = () => EFFECTS.createToken(game, ctx, { ...SERVO, n }, {});
    if (!me || me.zone !== 'battlefield') return servos(); // it can't get the counters: the Servos (rule 702.123b)
    if (ctx.answer) {
      if (ctx.answer[0] === 'servos') return servos();
      putCounters(game, me, '+1/+1', n, ctx.controller);
      return `${game.cardName(me)} got ${n} +1/+1 counter${n === 1 ? '' : 's'} (fabricate)`;
    }
    return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: fabricate ${n}`, options: [{ value: 'counters', label: `Put ${n} +1/+1 counter${n === 1 ? '' : 's'} on it` }, { value: 'servos', label: `Create ${n} 1/1 Servo${n === 1 ? '' : 's'}` }], min: 1, max: 1 } };
  },
  // "for each opponent, create a … token that's tapped and attacking that player" (Adeline, Ainok Strike Leader)
  attackingTokensEach(game, ctx, token) {
    if (!game.combat) return null;
    const said = [];
    for (const opp of opponentsOf(game, ctx.controller)) { const r = EFFECTS.createToken(game, ctx, { ...token, tapped: true, attacking: true, attackingPlayer: opp.id }, {}); if (r) said.push(`${r} attacking ${opp.name}`); }
    return said.join('; ') || null;
  },
  // Neriv: exile the top N cards (N = differently named tokens you control); you may play them during any
  // turn you attacked with a commander (mana.js playableFromExile)
  nerivExile(game, ctx) {
    const n = countOf(game, 'differentTokenNames', ctx);
    const names = [];
    for (const u of zoneList(game, 'library', ctx.controller).slice(0, n)) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (obj) { obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, commanderAttack: true }; names.push(game.cardName(obj)); }
    }
    return names.length ? `exiled ${names.join(', ')} (playable during any turn you attacked with a commander)` : 'exiled nothing';
  },
  // Within Range: "each opponent loses life equal to the number of creatures attacking them"
  attackersDrain(game, ctx) {
    const said = [];
    for (const opp of opponentsOf(game, ctx.controller)) {
      const n = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.attacking === opp.id && !o.attackPerm; }).length;
      if (n) { opp.life -= n; said.push(`${opp.name} lost ${n} life`); }
    }
    return said.join(', ') || null;
  },
  // Redoubled Stormsinger: "for each creature token you control that entered this turn, create a tapped and
  // attacking token that's a copy of that token. At the beginning of the next end step, sacrifice those tokens."
  stormsinger(game, ctx) {
    const me = game.objects.get(ctx.source);
    const fresh = game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === ctx.controller && o.token && o.enteredTurn === (game.turn?.number ?? 0) && characteristics(game, o).creature; });
    const said = [];
    for (const u of fresh) {
      const before = new Set(game.zones.battlefield);
      const r = EFFECTS.copyToken(game, { ...ctx, targets: [u] }, 1, { to: 'target' });
      for (const nu of game.zones.battlefield.filter((x) => !before.has(x))) {
        const o = game.objects.get(nu);
        o.tapped = true;
        if (game.combat) o.attacking = me?.attacking ?? game.combat.defenders?.[0] ?? null;
        (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ sacrificeUid: nu }], text: `${ctx.name}: sacrifice the copy of ${game.cardName(o)}` });
      }
      if (r) said.push(r);
    }
    return said.join('; ') || null;
  },
  // Tempting offer (Tempt with Vengeance): you create X tokens; each opponent may create X too, and for
  // each who does, you create X more. { tempt: token } (token n is X)
  tempt(game, ctx, token) {
    const st = scratch(game, ctx, 'tempt');
    const opps = opponentsOf(game, ctx.controller);
    st.i ??= 0; st.took ??= [];
    if (ctx.answer && st.i < opps.length) { if (ctx.answer[0] === 'yes') st.took.push(opps[st.i].id); st.i++; }
    if (st.i < opps.length) {
      const n = withAmounts(game, token.n, ctx);
      return { wait: { pid: opps[st.i].id, kind: 'resolve', prompt: `${ctx.name} (tempting offer): create ${n} ${token.name} token${n === 1 ? '' : 's'} too? ${game.playerName(ctx.controller)} then creates ${n} more.`, options: [{ value: 'yes', label: 'Yes, create them' }, { value: 'no', label: 'No' }], min: 1, max: 1 } };
    }
    const n = withAmounts(game, token.n, ctx);
    const said = [EFFECTS.createToken(game, ctx, { ...token, n: n * (1 + st.took.length) }, {})];
    for (const pid of st.took) said.push(EFFECTS.createToken(game, { ...ctx, controller: pid }, { ...token, n }, {}));
    return said.filter(Boolean).join('; ');
  },
  // Gix: "its controller may pay 1 life. If they do, they draw a card." (the creature that dealt the damage)
  payLifeDraw(game, ctx) {
    const sub = ctx.event?.snap || game.objects.get(ctx.event?.subject ?? ctx.event?.uid);
    const pid = sub?.controller ?? ctx.controller;
    const p = game.playerById(pid);
    if (!p || p.lost) return null;
    if (ctx.answer) {
      if (ctx.answer[0] !== 'yes' || p.life < 1) return `${p.name} didn't pay`;
      p.life -= 1;
      EFFECTS.draw(game, { ...ctx, controller: pid }, 1, {});
      return `${p.name} paid 1 life and drew a card`;
    }
    return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: pay 1 life to draw a card?`, options: [{ value: 'yes', label: 'Pay 1 life, draw' }, { value: 'no', label: 'No' }], min: 1, max: 1 } };
  },
  // Gix's {4}{B}{B}{B} ability: discard X cards, exile the top X of target opponent's library; play them free.
  // (X is chosen as it resolves: the cards to discard)
  gixExile(game, ctx) {
    const opp = (ctx.targets || []).find((t) => game.playerById(t));
    const hand = zoneList(game, 'hand', ctx.controller);
    if (!opp) return null;
    if (!ctx.answer) {
      if (!hand.length) return 'discarded nothing';
      return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: discard X cards (X is how many of ${game.playerName(opp)}'s cards you exile)`, options: hand.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: hand.length } };
    }
    const picked = ctx.answer.filter((u) => hand.includes(u));
    for (const u of picked) { moveObject(game, game.objects.get(u), 'graveyard', { by: ctx.controller, quiet: true }); }
    const names = [];
    for (const u of zoneList(game, 'library', opp).slice(0, picked.length)) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (obj) { obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, whileExiled: true, free: true }; names.push(game.cardName(obj)); }
    }
    return `discarded ${picked.length} and exiled ${names.join(', ') || 'nothing'} (playable free)`;
  },
  // Grenzo: "Exile the top card of that player's library. Until end of turn, you may cast that card and you
  // may spend mana as though it were mana of any color to cast that spell."
  // 'itsMana': its own colours are needed (Ragavan)
  exileTopOfEventPlayer(game, ctx, v) {
    const pid = ctx.event?.player;
    const u = pid && zoneList(game, 'library', pid)[0];
    if (!u) return null;
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    if (!obj) return null;
    obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, castOnly: true, ...(v !== 'itsMana' && { anyMana: true }) };
    return `exiled ${game.cardName(obj)} (castable this turn)`;
  },

  // ---- Temur Roar ----
  // Riot's haste: kept for as long as the permanent stays (layers.js o.keywordsKept). { keepKeyword: 'haste', to: 'self' }
  keepKeyword(game, ctx, k, eff) {
    const o = (eff.to === 'self' || !eff.to) ? game.objects.get(ctx.source) : game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    o.keywordsKept = [...new Set([...(o.keywordsKept || []), k])];
    return `${game.cardName(o)} has ${k}`;
  },
  // Exert (rule 701.43): it won't untap during your next untap step. { exert: true }
  exert(game, ctx) {
    const me = game.objects.get(ctx.source);
    if (!me || me.zone !== 'battlefield') return null;
    me.exertedTurn = game.turn?.number;
    EFFECTS.skipNextUntap(game, ctx, true, { to: 'self' });
    return `${game.cardName(me)} was exerted`;
  },
  // Will of the Temur: "a token that's a copy of target permanent, except it's a 4/4 Dragon creature with flying in addition to its other types"
  dragonCopy(game, ctx) {
    const before = new Set(game.zones.battlefield);
    const r = EFFECTS.copyToken(game, ctx, 1, { to: 'target' });
    for (const u of game.zones.battlefield.filter((x) => !before.has(x))) {
      const o = game.objects.get(u);
      if (o.token) o.token.pt = [4, 4];
      const t = characteristics(game, o).type;
      o.addTypes = [...(o.addTypes || []), ...(/\bCreature\b/.test(t) ? [] : ['Creature']), ...(/\bDragon\b/.test(t) ? [] : ['Dragon'])];
      o.keywordsKept = [...new Set([...(o.keywordsKept || []), 'flying'])];
    }
    return r && `${r}, a 4/4 Dragon creature with flying`;
  },
  // Parapet Thrasher: "This creature deals 4 damage to each other opponent" (other than the one hit)
  damageOtherOpponents(game, ctx, n) {
    const src = game.objects.get(ctx.source);
    const hit = opponentsOf(game, ctx.controller).filter((p) => p.id !== ctx.event?.player).map((p) => dealDamage(game, src?.zone === 'battlefield' ? src : null, p.id, n, ctx)).filter(Boolean);
    return hit.join(', ') || 'no other opponent';
  },
  // Vengeful Ancestor: "Whenever a goaded creature attacks, it deals 1 damage to its controller."
  subjectDamagesController(game, ctx, n) {
    const o = game.objects.get(ctx.event?.subject ?? ctx.event?.uid);
    if (!o || o.zone !== 'battlefield') return null;
    return dealDamage(game, o, o.controller, n, ctx);
  },
  // "Switch target creature's power and toughness until end of turn": after everything else that changes them (layers.js)
  // "remove an ice counter from this creature" (Thing in the Ice); { all } takes every counter ("remove them and transform it")
  takeCounters(game, ctx, { kind, n = 1, all }) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    if (all) { o.counters = {}; return `removed the counters from ${game.cardName(o)}`; }
    if (!(o.counters?.[kind] > 0)) return null;
    const off = Math.min(n, o.counters[kind]);
    o.counters[kind] -= off;
    if (!o.counters[kind]) delete o.counters[kind];
    return `removed ${off === 1 ? 'a' : off} ${kind} counter${off === 1 ? '' : 's'} from ${game.cardName(o)}`;
  },
  // "return this card to the battlefield transformed under your control" (Skin Invasion): the source, from its owner's graveyard
  returnSourceTransformed(game, ctx, v, eff) {
    const card = game.objects.get(ctx.stackUid)?.card ?? ctx.card, src = game.objects.get(ctx.source);
    const o = src?.zone === 'graveyard' ? src : game.players.flatMap((p) => zoneList(game, 'graveyard', p.id)).map((u) => game.objects.get(u)).filter((x) => x?.card === card).at(-1);
    if (!o || (game.card(o.card)?.faces?.length || 0) < 2) return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: v === 'you' ? ctx.controller : o.owner, enter: { face: 1 } });
    if (!obj) return null;
    if (eff?.tapped) obj.tapped = true;
    game.emit('transform', { uid: obj.uid, face: 1, text: `${ctx.name}: it returned to the battlefield transformed into ${game.cardName(obj)}.` }, { by: null, manual: false });
    return `returned transformed as ${game.cardName(obj)}`;
  },
  switchPt(game, ctx, v, eff) {
    const list = who(game, ctx, eff.to).map((u) => objOf(game, u)).filter((o) => o?.zone === 'battlefield' && isCreature(game, o));
    for (const o of list) o.temp = { ...o.temp, switched: !o.temp?.switched };
    return list.length ? `switched ${list.map((o) => game.cardName(o)).join(', ')}'s power and toughness` : null;
  },
  // Stormbreath Dragon: "it deals damage to each opponent equal to the number of cards in that player's hand"
  damageEachOppHandSize(game, ctx) {
    const src = game.objects.get(ctx.source);
    return opponentsOf(game, ctx.controller).map((p) => { const n = zoneList(game, 'hand', p.id).length; return n ? dealDamage(game, src?.zone === 'battlefield' ? src : null, p.id, n, ctx) : null; }).filter(Boolean).join(', ') || 'no cards in hand';
  },
  // "N damage divided as you choose among any number of targets" (Dragonlord Atarka, Skarrgan Hellkite):
  // each target but the last is asked how much it takes (at least 1 each); the last takes the rest
  damageSplit(game, ctx, n) {
    const ts = (ctx.targets || []).filter((t) => t != null && (game.playerById(t) || game.objects.get(t)?.zone === 'battlefield'));
    if (!ts.length) return null;
    const src = game.objects.get(ctx.source);
    const sc = scratch(game, ctx, 'split');
    sc.amounts ||= [];
    const label = (t) => (game.playerById(t) ? game.playerName(t) : game.cardName(game.objects.get(t)));
    const used = () => sc.amounts.reduce((a, b) => a + b, 0);
    if (ctx.answer && sc.amounts.length < ts.length - 1) sc.amounts.push(Math.max(1, Number([].concat(ctx.answer)[0]) || 1));
    while (sc.amounts.length < ts.length - 1) {
      const max = n - used() - (ts.length - 1 - sc.amounts.length);
      if (max <= 1) { sc.amounts.push(1); continue; }
      const t = ts[sc.amounts.length];
      return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: how much of the ${n} damage goes to ${label(t)}? (${n - used()} left)`, options: Array.from({ length: max }, (_, i) => ({ value: String(max - i), label: `${max - i} to ${label(t)}` })), min: 1, max: 1 } };
    }
    const amounts = [...sc.amounts, n - used()];
    delete sc.amounts;
    return ts.map((t, i) => (amounts[i] > 0 ? dealDamage(game, src?.zone === 'battlefield' ? src : null, t, amounts[i], ctx) : null)).filter(Boolean).join(', ') || null;
  },
  // Hellkite Courser: "you may put a commander you own from the command zone onto the battlefield. It gains
  // haste. Return it to the command zone at the beginning of the next end step."
  courserCommander(game, ctx) {
    const list = zoneList(game, 'command', ctx.controller).filter((u) => { const o = game.objects.get(u); return o && o.owner === ctx.controller && /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(game.card(o.card)?.type || ''); });
    if (!list.length) return 'no commander in the command zone';
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: put a commander onto the battlefield? (it returns to the command zone at the next end step)`, options: [...list.map((u, i) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card, primary: i === 0 })), { value: 'no', label: "Don't" }], min: 1, max: 1 } };
    const u = [].concat(ctx.answer).find((x) => list.includes(x));
    if (!u) return 'put no commander onto the battlefield';
    const { obj } = moveObject(game, game.objects.get(u), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (!obj) return null;
    obj.temp = { ...obj.temp, keywords: [...(obj.temp?.keywords || []), 'haste'] };
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, do: [{ toCommandUid: obj.uid }], text: `${ctx.name}: return ${game.cardName(obj)} to the command zone` });
    return `${game.cardName(obj)} entered with haste (back to the command zone at the next end step)`;
  },
  toCommandUid(game, ctx, uid) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') return null;
    moveObject(game, o, 'command', { by: null, quiet: true });
    return `${game.cardName(o)} returned to the command zone`;
  },
  // Opportunistic Dragon: "gain control of that permanent, it loses all abilities, and it can't attack or
  // block" for as long as the source stays (layers.js, combat.js read o.lockedBy)
  lockAndTake(game, ctx) {
    const src = game.objects.get(ctx.source), o = game.objects.get(ctx.targets?.[0]);
    if (!src || src.zone !== 'battlefield' || !o || o.zone !== 'battlefield') return null;
    const r = EFFECTS.gainControl(game, ctx, 'source', { to: 'target' });
    o.lockedBy = src.uid;
    return r && `${r}; it loses all abilities and can't attack or block`;
  },
  // Territorial Hellkite: "choose an opponent at random that this creature didn't attack during your last
  // combat. This creature attacks that player this combat if able. If you can't choose an opponent this way, tap this creature."
  territorial(game, ctx) {
    const me = game.objects.get(ctx.source);
    if (!me || me.zone !== 'battlefield') return null;
    const opts = opponentsOf(game, ctx.controller).filter((p) => p.id !== me.lastCombat);
    if (!opts.length) { me.tapped = true; return `${game.cardName(me)} has no opponent to choose, so it's tapped`; }
    const pick = opts[Math.floor(rand() * opts.length)];
    me.mustAttack = { player: pick.id, turn: game.turn?.number };
    return `${game.cardName(me)} attacks ${pick.name} this combat if able (chosen at random)`;
  },
  // Selvala's Stampede, one wild vote: "Reveal cards from the top of your library until you reveal a creature
  // card … Put those creature cards onto the battlefield" (the rest stay in the library, shuffled after)
  stampedeWild(game, ctx) {
    const lib = zoneList(game, 'library', ctx.controller);
    const i = lib.findIndex((u) => /\bCreature\b/.test(game.card(game.objects.get(u)?.card)?.type || ''));
    if (i < 0) return 'no creature card in the library';
    const shown = lib.slice(0, i + 1).map((u) => game.cardName(game.objects.get(u)));
    const { obj } = moveObject(game, game.objects.get(lib[i]), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    const sc = scratch(game, ctx, 'stampede'); sc.wild = true;
    game.emit('reveal', { pid: ctx.controller, text: `${game.playerName(ctx.controller)} revealed ${shown.join(', ')}.` }, { by: null, manual: false });
    return obj ? `${game.cardName(obj)} onto the battlefield` : null;
  },
  stampedeShuffle(game, ctx) {
    if (!scratch(game, ctx, 'stampede').wild) return null;
    shuffleLibrary(game, ctx.controller);
    return `${game.playerName(ctx.controller)} shuffled the rest into their library`;
  },
  // Breaching Dragonstorm: "exile cards from the top of your library until you exile a nonland card. You may cast
  // it without paying its mana cost if that spell's mana value is 8 or less. If you don't, put that card into your hand."
  breachingExile(game, ctx) {
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    let uid = st.breached;
    if (!uid) {
      let hit = null;
      for (const u of [...zoneList(game, 'library', ctx.controller)]) {
        const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
        if (obj && !isLand(game, obj)) { hit = obj; break; }
      }
      if (!hit) return 'no nonland card';
      uid = st.breached = hit.uid;
    }
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'exile') return null;
    const name = game.cardName(o);
    const cheap = manaValueOf(game, o) <= 8;
    if (cheap && !ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: you exiled ${name}. Cast it without paying its mana cost?`, options: [{ value: 'cast', label: `Cast ${name} free`, primary: true, card: o.card }, { value: 'no', label: 'Put it into my hand' }], min: 1, max: 1 } };
    delete st.breached;
    if (cheap && [].concat(ctx.answer)[0] === 'cast') {
      o.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, castOnly: true };
      return `${game.playerName(ctx.controller)} may cast ${name} without paying its mana cost (now, from exile)`;
    }
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${name} went into ${game.playerName(ctx.controller)}'s hand`;
  },
  // Reflections of Littjara: "Whenever you cast a spell of the chosen type, copy that spell." (a permanent
  // spell's copy becomes a token; an instant's or sorcery's may choose new targets)
  copyCastSpell(game, ctx) {
    const p = game.playerById(ctx.controller), spell = game.objects.get(ctx.event?.uid);
    if (!p || !spell || spell.zone !== 'stack') return null;
    const name = castFaces(game.card(spell.card))[spell.face || 0]?.name || game.cardName(spell);
    const cp = copyFor(game, spell, p, name);
    if (cp) retarget(game, cp, name);
    return `${p.name} copied ${name}`;
  },
  // Frontier Siege and the other Sieges: "As this enchantment enters, choose Khans or Dragons." (o.siege)
  setSiege(game, ctx, v) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    o.siege = v;
    return `${game.cardName(o)}: ${v} chosen`;
  },
  // Bitter Triumph-style "discard a card or pay N life" settled on cast (sandbox.js); nothing at resolution
  // Eliminate the Competition: "Destroy X target creatures" (X = creatures sacrificed as it was cast)

  // ---- Lorehold Legacies ----
  // Combustible Gearhulk: "target opponent may have you draw three cards. If the player doesn't, you mill three
  // cards, then this creature deals damage to that player equal to the total mana value of those cards."
  gearhulk(game, ctx) {
    const opp = (ctx.targets || []).find((t) => typeof t === 'string' && game.playerById(t) && !game.playerById(t).lost);
    if (!opp) return null;
    const me = game.playerName(ctx.controller);
    if (!ctx.answer) return { wait: { pid: opp, kind: 'resolve', prompt: `${ctx.name}: let ${me} draw three cards? If you don't, they mill three cards and you take damage equal to those cards' total mana value.`, options: [{ value: 'draw', label: `${me} draws three` }, { value: 'mill', label: 'Mill three, take the damage' }], min: 1, max: 1 } };
    if ([].concat(ctx.answer)[0] === 'draw') { drawCards(game, ctx.controller, 3, { by: null }); return `${game.playerName(opp)} let ${me} draw three cards`; }
    let n = 0;
    const names = [];
    for (const u of zoneList(game, 'library', ctx.controller).slice(0, 3)) { const o = game.objects.get(u); n += manaValueOf(game, o); names.push(game.cardName(o)); moveObject(game, o, 'graveyard', { by: null, quiet: true }); }
    const src = game.objects.get(ctx.source);
    const hit = n ? dealDamage(game, src?.zone === 'battlefield' ? src : null, opp, n, ctx) : null;
    return `${me} milled ${names.join(', ') || 'nothing'} (total mana value ${n})${hit ? `: ${hit}` : ''}`;
  },
  // Audacious Reshapers: "Reveal cards from the top of your library until you reveal an artifact card. Put that card
  // onto the battlefield and the rest on the bottom of your library in a random order. This creature deals damage
  // to you equal to the number of cards revealed this way."
  reshape(game, ctx) {
    const pid = ctx.controller;
    const lib = zoneList(game, 'library', pid);
    let k = 0, hit = null;
    for (const u of lib) { k++; if (isType(game, game.objects.get(u), 'Artifact')) { hit = u; break; } }
    const misses = lib.slice(0, k).filter((u) => u !== hit);
    if (k) game.emit('reveal', { pid, text: `${game.playerName(pid)} revealed ${lib.slice(0, k).map((u) => game.cardName(game.objects.get(u))).join(', ')}.` }, { by: null, manual: false });
    const hitName = hit && game.cardName(game.objects.get(hit));
    if (hit) moveObject(game, game.objects.get(hit), 'battlefield', { by: null, quiet: true, controller: pid });
    const now = zoneList(game, 'library', pid);
    for (const u of misses) now.splice(now.indexOf(u), 1);
    now.push(...shuffle([...misses]));
    const src = game.objects.get(ctx.source);
    const dmg = k ? dealDamage(game, src?.zone === 'battlefield' ? src : null, pid, k, ctx) : null;
    return `${hit ? `${hitName} was put onto the battlefield` : 'no artifact was revealed'}${dmg ? `; ${dmg}` : ''}`;
  },
  // Feldon of the Third Path: a token copy of the target creature card, an artifact too, with haste; sacrificed
  // at the beginning of the next end step.
  feldonCopy(game, ctx) {
    const src = game.objects.get((ctx.targets || [])[0]);
    if (!src || src.zone !== 'graveyard') return null;
    const made = cardCopyTokens(game, ctx.controller, src, 1, { artifact: true, haste: true });
    sacrificeAtEnd(game, ctx.controller, made, ctx.name);
    return made.length ? `${game.playerName(ctx.controller)} created a token copy of ${game.cardName(src)} (an artifact, with haste); it's sacrificed at the next end step` : null;
  },
  // Osgir: "{X}, {T}, Exile an artifact card with mana value X from your graveyard: Create two tokens that are
  // copies of the exiled card." The card is chosen (and exiled) as it resolves.
  osgirCopies(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const fits = zoneList(game, 'graveyard', ctx.controller).filter((u) => { const o = game.objects.get(u); return isType(game, o, 'Artifact') && manaValueOf(game, o) === x; });
    if (!fits.length) return `no artifact card with mana value ${x} in ${game.playerName(ctx.controller)}'s graveyard`;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: exile an artifact card with mana value ${x} to copy twice`, options: fits.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 1, max: 1 } };
    const pick = [].concat(ctx.answer).find((u) => fits.includes(u));
    if (!pick) return null;
    const { obj } = moveObject(game, game.objects.get(pick), 'exile', { by: null, quiet: true });
    const made = cardCopyTokens(game, ctx.controller, obj, 2);
    return `${game.playerName(ctx.controller)} exiled ${game.cardName(obj)} and created two token copies of it (${made.length})`;
  },
  // Hellkite Tyrant: "gain control of all artifacts that player controls"
  takeArtifacts(game, ctx) {
    const from = ctx.event?.player;
    if (!from) return null;
    const got = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === from && /\bArtifact\b/.test(characteristics(game, o).type));
    for (const o of got) setController(game, o, ctx.controller);
    return got.length ? `${game.playerName(ctx.controller)} gained control of ${got.map((o) => game.cardName(o)).join(', ')}` : `${game.playerName(from)} controls no artifacts`;
  },
  // "you win the game"
  winGame(game, ctx) {
    const out = game.players.filter((q) => q.id !== ctx.controller && !q.lost).map((q) => q.name);
    if (!game.winFor(ctx.controller)) return `${game.playerName(ctx.controller)} can't win the game now: an opponent can't lose`;
    return `${game.playerName(ctx.controller)} wins the game${out.length ? ` (${out.join(', ')} lost)` : ''}`;
  },
  // Hoard-Smelter Dragon: "Destroy target artifact. This creature gets +X/+0 until end of turn, where X is that
  // artifact's mana value."
  smelt(game, ctx) {
    const t = game.objects.get((ctx.targets || [])[0]);
    const mv = t && t.zone === 'battlefield' && !(t.token && !t.card) ? manaValueOf(game, t) : 0;
    const said = t?.zone === 'battlefield' ? EFFECTS.destroy(game, ctx, true, { destroy: true, to: 'target' }) : null;
    const me = game.objects.get(ctx.source);
    if (me?.zone === 'battlefield' && mv) me.temp.pump = [...(me.temp.pump || []), [mv, 0]];
    return [said, me?.zone === 'battlefield' && mv ? `${game.cardName(me)} gets +${mv}/+0` : null].filter(Boolean).join('; ') || null;
  },
  // Wake the Past: "Return all artifact cards from your graveyard to the battlefield. They gain haste until end of turn."
  wakeThePast(game, ctx) {
    const all = zoneList(game, 'graveyard', ctx.controller).map((u) => game.objects.get(u)).filter((o) => isType(game, o, 'Artifact'));
    const names = [];
    for (const o of all) { const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller }); if (obj) { obj.temp.keywords = [...(obj.temp.keywords || []), 'haste']; names.push(game.cardName(obj)); } }
    return names.length ? `${names.join(', ')} returned to the battlefield with haste` : 'no artifact cards to return';
  },
  // Reconstruct History: "Return up to one target artifact card, up to one target enchantment card, up to one target
  // instant card, up to one target sorcery card, and up to one target planeswalker card from your graveyard to your
  // hand." Chosen as it resolves: each card picked fills one type it has that no earlier pick filled.
  reconstruct(game, ctx) {
    const TYPES = ['Artifact', 'Enchantment', 'Instant', 'Sorcery', 'Planeswalker'];
    const fits = zoneList(game, 'graveyard', ctx.controller).filter((u) => u !== ctx.source && TYPES.some((t) => isType(game, game.objects.get(u), t)));
    if (!fits.length) return 'nothing to return';
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: return up to one artifact, enchantment, instant, sorcery and planeswalker card`, options: fits.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: Math.min(5, fits.length) } };
    const used = new Set(), back = [];
    for (const u of [].concat(ctx.answer).filter((v) => fits.includes(v))) {
      const t = TYPES.find((w) => !used.has(w) && isType(game, game.objects.get(u), w));
      if (!t) continue;
      used.add(t);
      back.push(game.cardName(game.objects.get(u)));
      moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    }
    return back.length ? `${game.playerName(ctx.controller)} returned ${back.join(', ')} to their hand` : 'nothing returned';
  },
  // Battlemage's Bracers: "copy that ability" (the activated ability the event names, still on the stack; same targets)
  copyActivated(game, ctx) {
    const st = game.objects.get(ctx.event?.stackUid);
    if (!st || st.zone !== 'stack' || !st.ability) return 'the ability has already left the stack';
    const cp = putAbility(game, { source: st.ability.source, card: st.card, controller: ctx.controller, def: st.ability.def, event: st.ability.event, targets: st.targets ? [...st.targets] : null, kind: 'activated', name: st.ability.name });
    if (st.x != null) cp.x = st.x;
    if (st.sacrificed) cp.sacrificed = st.sacrificed;
    return `${game.playerName(ctx.controller)} copied ${st.ability.name}'s ability`;
  },
  // ---- Animated Army ----
  // A Class gains its next level ("{1}{R}: Level 2"): { levelUp: 2 }
  levelUp(game, ctx, n) {
    const o = game.objects.get(ctx.source);
    if (!o || o.zone !== 'battlefield') return null;
    o.level = Math.max(o.level || 1, Number(n) || 2);
    record(game, { type: 'becameLevel', uid: o.uid, n: o.level, controller: o.controller }); // "When this Class becomes level 3" (Druid Class)
    return `${game.cardName(o)} is now level ${o.level}`;
  },
  // Unnatural Growth: "double the power and toughness of each creature you control until end of turn"
  doublePtYours(game, ctx) {
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature);
    for (const o of mine) { const c = characteristics(game, o); (o.temp.pump ||= []).push([Math.max(0, c.power || 0), Math.max(0, c.toughness || 0)]); }
    return mine.length ? `doubled the power and toughness of ${mine.length === 1 ? game.cardName(mine[0]) : `${mine.length} creatures`} until end of turn` : null;
  },
  // Evercoat Ursine: "you may play one of them without paying its mana cost" (the cards hidden away with it)
  playOneHidden(game, ctx) {
    const src = game.objects.get(ctx.source);
    const cards = (src?.hidden || []).map((u) => game.objects.get(u)).filter((o) => o?.zone === 'exile');
    if (!cards.length) return `${ctx.name}: no cards exiled with it`;
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: play one of the exiled cards without paying its mana cost?`, options: cards.map((o) => ({ value: o.uid, label: game.card(o.card)?.name || 'a card', card: o.card })), min: 0, max: 1 } };
    const o = cards.find((x) => [].concat(ctx.answer).includes(x.uid));
    if (!o) return `${game.playerName(ctx.controller)} played none of them`;
    o.faceDown = false;
    o.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true };
    return `${game.playerName(ctx.controller)} may play ${game.cardName(o)} free this turn`;
  },
  // Sunbird's Invocation: "reveal the top X cards of your library, where X is that spell's mana value. You may cast a
  // spell with mana value X or less from among cards revealed this way without paying its mana cost. Put the rest on
  // the bottom of your library in a random order." (the chosen one may be cast free this turn)
  sunbird(game, ctx) {
    const x = countOf(game, 'eventMv', ctx);
    const keep = game.objects.get(ctx.stackUid) || (game.sunbirdKeep ||= {});
    if (!ctx.answer) {
      const top = zoneList(game, 'library', ctx.controller).slice(0, x);
      if (!top.length) return 'nothing to reveal';
      const shown = top.map((u) => moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true }).obj).filter(Boolean);
      game.emit('reveal', { pid: ctx.controller, text: `${game.playerName(ctx.controller)} revealed ${shown.map((o) => game.cardName(o)).join(', ')} (${ctx.name}).` }, { by: null, manual: false });
      keep.revealed = shown.map((o) => o.uid);
      const fits = shown.filter((o) => castFaces(game.card(o.card)).some((f) => !/\bLand\b/.test(f.type || '') && manaValueOf(game, { ...o, face: f.face }) <= x));
      if (fits.length) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: cast one with mana value ${x} or less without paying its mana cost?`, options: fits.map((o) => ({ value: o.uid, label: game.cardName(o), card: o.card })), min: 0, max: 1 } };
    }
    const pick = ctx.answer ? [].concat(ctx.answer)[0] : null;
    const rest = (keep.revealed || []).filter((u) => u !== pick && game.objects.get(u)?.zone === 'exile');
    for (const u of shuffle([...rest])) moveObject(game, game.objects.get(u), 'library', { index: -1, by: null, quiet: true });
    const o = pick && game.objects.get(pick);
    if (o?.zone === 'exile') { o.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true }; return `${game.playerName(ctx.controller)} may cast ${game.cardName(o)} free this turn; the rest went to the bottom`; }
    return 'the revealed cards went to the bottom';
  },
  // Kodama of the East Tree: "you may put a permanent card with equal or lesser mana value from your hand onto the battlefield"
  kodamaPut(game, ctx) {
    const entered = game.objects.get(ctx.event?.subject ?? ctx.event?.uid);
    if (!entered || entered.viaKodama) return null;
    const mv = manaValueOf(game, entered);
    const fits = zoneList(game, 'hand', ctx.controller).filter((u) => { const o = game.objects.get(u); const t = game.card(o.card)?.type || ''; return /\b(Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(t) && manaValueOf(game, o) <= mv; });
    if (!fits.length) return 'no permanent card to put';
    if (!ctx.answer) return { wait: { pid: ctx.controller, kind: 'resolve', prompt: `${ctx.name}: put a permanent card with mana value ${mv} or less from your hand onto the battlefield?`, options: fits.map((u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card })), min: 0, max: 1 } };
    const pick = [].concat(ctx.answer).find((u) => fits.includes(u));
    if (!pick) return `${game.playerName(ctx.controller)} put nothing`;
    const { obj } = moveObject(game, game.objects.get(pick), 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (obj) obj.viaKodama = true;
    return obj ? `${game.playerName(ctx.controller)} put ${game.cardName(obj)} onto the battlefield` : null;
  },
  // Grothama: "each player draws cards equal to the amount of damage dealt to Grothama this turn by sources they controlled"
  grothamaDraws(game, ctx) {
    const uid = ctx.event?.oldUid ?? ctx.event?.snap?.uid ?? ctx.source;
    const by = {};
    for (const rec of [game.turn?.dmgBy?.[uid], ...(game.turn?.combatDmgBy || []).map((d) => d[uid])]) for (const [pid, n] of Object.entries(rec || {})) by[pid] = (by[pid] || 0) + n;
    const out = [];
    for (const p of game.players.filter((x) => !x.lost && by[x.id] > 0)) { drawCards(game, p.id, by[p.id]); out.push(`${p.name} drew ${by[p.id]}`); }
    return out.join(', ') || 'no one dealt it damage this turn';
  },
  // Grothama's grant: "you may have it fight Grothama" ({ fightWith: '$granter' })
  fightWith(game, ctx, uid) {
    const a = game.objects.get(ctx.source), b = game.objects.get(uid);
    if (!a || !b) return null;
    return EFFECTS.fight(game, { ...ctx, targets: [a.uid, b.uid] }, 'targets');
  },

};
