// Effects for the cards that finish the library Commander decks and raise the precons (scripts-decks.js).
import { EFFECTS, dealDamage } from './effects.js';
import { moveObject, zoneList } from './zones.js';
import { matches, countOf, withAmounts } from './targets-filter.js';
import { characteristics } from './layers.js';
import { putCounters } from './counters.js';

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
  returnDiedTransformed(game, ctx) {
    const o = game.objects.get(ctx.event?.uid);
    if (!o || o.zone !== 'graveyard' || (game.card(o.card)?.faces?.length || 0) < 2) return null;
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner, enter: { face: 1 } });
    if (!obj) return null;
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
    const n = ctx.event?.n || 0;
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
  exileTopOfEventPlayer(game, ctx) {
    const pid = ctx.event?.player;
    const u = pid && zoneList(game, 'library', pid)[0];
    if (!u) return null;
    const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
    if (!obj) return null;
    obj.playableBy = { pid: ctx.controller, turn: game.turn?.number, castOnly: true, anyMana: true };
    return `exiled ${game.cardName(obj)} (castable this turn)`;
  },
  // Bitter Triumph-style "discard a card or pay N life" settled on cast (sandbox.js); nothing at resolution
  // Eliminate the Competition: "Destroy X target creatures" (X = creatures sacrificed as it was cast)
};
