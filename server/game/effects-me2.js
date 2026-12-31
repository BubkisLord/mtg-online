// Effects for the last Middle-earth precon cards (scripts-me2.js).
import { EFFECTS, who } from './effects.js';
import { moveObject, zoneList, drawCards } from './zones.js';
import { characteristics } from './layers.js';
import { manaValueOf } from './targets-filter.js';
import { copySpellFor } from './demonstrate.js';
import { shuffle } from './util.js';
import { parseCost, solve, manaSources, applyPayment, poolFor } from './mana.js';

const typeOf = (game, o) => characteristics(game, o).type || '';
const CARD_TYPES = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Land', 'Planeswalker', 'Sorcery'];
// a choice on the resolving stack object, asked of any player (oneOf asks only the controller)
function askOf(game, ctx, key, pid, prompt, options) {
  const st = game.objects.get(ctx.stackUid)?.resolving || {};
  if (st[key] != null) return { value: st[key] };
  if (!ctx.answer) return { wait: { pid, kind: 'resolve', prompt: `${ctx.name}: ${prompt}`, options: options.map((o, i) => ({ ...o, ...(i === 0 && { primary: true }) })), min: 1, max: 1 } };
  st[key] = String(ctx.answer[0]);
  ctx.answer = null;
  return { value: st[key] };
}
const exiledWith = (game, src) => [...game.objects.values()].filter((o) => o.zone === 'exile' && o.exiledWith === src);

export const ME2_EFFECTS = {
  // The Black Gate: "Choose a player with the most life or tied for most life. Target creature can't be
  // blocked by creatures that player controls this turn." (combat.js cantBlock reads temp.unblockableBy)
  unblockableByMostLife(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    if (!o || o.zone !== 'battlefield') return null;
    const live = game.players.filter((p) => !p.lost);
    const top = Math.max(...live.map((p) => p.life));
    const tied = live.filter((p) => p.life === top);
    const p = tied.find((x) => x.id !== ctx.controller) || tied[0]; // an opponent when one is tied for the most
    o.temp = { ...o.temp, unblockableBy: [...(o.temp?.unblockableBy || []), p.id] };
    return `${game.cardName(o)} can't be blocked by ${p.name}'s creatures this turn`;
  },
};
Object.assign(ME2_EFFECTS, {
  // dash: the permanent goes back to its owner's hand (a delayed trigger at the next end step)
  bounceUid(game, ctx, uid) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') return 'it has left the battlefield';
    moveObject(game, o, 'hand', { by: null, quiet: true });
    return `${game.cardName(o)} returned to its owner's hand`;
  },
  // Nothing happens but the line in the log: { note: 'it has no counter' }
  note(game, ctx, text) { return `${ctx.name}: ${text}`; },
  // warp: exiled at the end step; its owner may cast it from there on a later turn, at its own cost
  warpOut(game, ctx, uid) {
    const o = game.objects.get(uid);
    if (!o || o.zone !== 'battlefield') return 'it has left the battlefield';
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj && obj.zone === 'exile') obj.playableBy = { pid: obj.owner, turn: game.turn?.number, after: true, castOnly: true };
    return `${game.cardName(obj || o)} was exiled (warp)`;
  },
  // "Return all creature cards with power N or less from your graveyard to your hand." (Dawn)
  yardCreaturesToHand(game, ctx, maxPower) {
    const yard = (game.zones.byPlayer[ctx.controller]?.graveyard || []).filter((u) => {
      const c = game.card(game.objects.get(u).card);
      const f = c?.faces?.[0] || c;
      return /\bCreature\b/.test(f?.type || c?.type || '') && Number((f?.pt || c?.pt || [])[0] ?? 99) <= maxPower;
    });
    for (const u of [...yard]) moveObject(game, game.objects.get(u), 'hand', { by: null, quiet: true });
    return `${yard.length} creature card${yard.length === 1 ? '' : 's'} returned to ${game.playerName(ctx.controller)}'s hand`;
  },
  // Selfless Squire: "Prevent all damage that would be dealt to you this turn." (effects.js playerShielded)
  preventAllToYou(game, ctx) {
    if (!game.turn) return null;
    (game.turn.preventAllTo ||= {})[ctx.controller] = game.turn.number;
    return `all damage to ${game.playerName(ctx.controller)} is prevented this turn`;
  },
  // Flamerush Rider: "create a token that's a copy of another target attacking creature and that's tapped
  // and attacking. Exile the token at end of combat."
  copyAttacking(game, ctx) {
    const src = game.objects.get(ctx.targets?.[0]);
    if (!src || src.zone !== 'battlefield' || !src.attacking) return null;
    const said = EFFECTS.copyToken(game, ctx, 1, { to: 'target' });
    const t = game.objects.get(game.zones.battlefield.at(-1));
    if (!t?.token) return said;
    t.tapped = true; t.attacking = src.attacking; t.attackPerm = src.attackPerm ?? null; t.exileAtEndCombat = game.turn?.number ?? 0;
    return `${said}, tapped and attacking (exiled at end of combat)`;
  },
  // The Balrog of Moria: "you may exile it. When you do, for each opponent, exile up to one target creature
  // that player controls." The targets were picked with the trigger, at most one per opponent.
  balrogExile(game, ctx) {
    const me = game.objects.get(ctx.event?.uid);
    if (!me || me.zone !== 'graveyard') return 'The Balrog of Moria has left the graveyard';
    moveObject(game, me, 'exile', { by: null, quiet: true });
    const seen = new Set(), out = [];
    for (const u of ctx.targets || []) {
      const o = game.objects.get(u);
      if (!o || o.zone !== 'battlefield' || o.controller === ctx.controller || seen.has(o.controller)) continue;
      seen.add(o.controller);
      moveObject(game, o, 'exile', { by: null, quiet: true });
      out.push(game.cardName(o));
    }
    return `The Balrog of Moria was exiled${out.length ? `, and so were ${out.join(', ')}` : ''}`;
  },
});

Object.assign(ME2_EFFECTS, {
  // Lobelia: "look at the top card of each opponent's library and exile those cards face down"
  lobeliaExile(game, ctx) {
    const out = [];
    for (const p of game.players.filter((x) => !x.lost && x.id !== ctx.controller)) {
      const top = zoneList(game, 'library', p.id)[0];
      if (!top) continue;
      const { obj } = moveObject(game, game.objects.get(top), 'exile', { by: null, quiet: true, faceDown: true });
      if (obj) { obj.exiledWith = ctx.source; obj.revealedTo = [ctx.controller]; out.push(`${p.name}'s top card`); }
    }
    return out.length ? `exiled face down: ${out.join(', ')}` : null;
  },
  // "Until end of turn, you may play a card exiled with Lobelia without paying its mana cost." (one of them)
  lobeliaPlay(game, ctx) {
    const cards = exiledWith(game, ctx.source);
    for (const o of cards) { o.faceDown = false; o.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, group: `lobelia:${ctx.source}:${game.turn?.number}` }; }
    return cards.length ? `${game.playerName(ctx.controller)} may play one of ${cards.map((o) => game.cardName(o)).join(', ')} free this turn` : 'nothing is exiled with Lobelia';
  },
  // Shelob: "Whenever a nontoken creature an opponent controls dies, exile it." (remembered as exiled with Shelob)
  exileDiedWithSelf(game, ctx) {
    const o = game.objects.get(ctx.event?.uid);
    if (!o || o.zone !== 'graveyard') return null;
    const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
    if (obj) obj.exiledWith = ctx.source;
    return `exiled ${game.cardName(o)} with ${ctx.name}`;
  },
  // "{2}{B}, Put a creature card exiled with Shelob into its owner's graveyard: Put two +1/+1 counters on Shelob. Draw a card."
  shelobFeed(game, ctx) {
    const c = exiledWith(game, ctx.source).find((o) => /\bCreature\b/.test(typeOf(game, o)));
    if (!c) return 'no creature card is exiled with Shelob';
    moveObject(game, c, 'graveyard', { by: null, quiet: true });
    const me = game.objects.get(ctx.source);
    if (me?.zone === 'battlefield') me.counters['+1/+1'] = (me.counters['+1/+1'] || 0) + 2;
    drawCards(game, ctx.controller, 1, { quiet: true });
    return `${game.cardName(c)} went to the graveyard; two +1/+1 counters and a card`;
  },
  // "{X}{1}{B}: Put target creature card with mana value X exiled with Shelob onto the battlefield tapped under your control."
  shelobReturn(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? ctx.x ?? 0;
    const c = exiledWith(game, ctx.source).find((o) => /\bCreature\b/.test(typeOf(game, o)) && manaValueOf(game, o) === x);
    if (!c) return `no creature card with mana value ${x} is exiled with Shelob`;
    const { obj } = moveObject(game, c, 'battlefield', { by: null, quiet: true, controller: ctx.controller });
    if (obj) obj.tapped = true;
    return `${game.cardName(c)} entered tapped under ${game.playerName(ctx.controller)}'s control`;
  },
  // Gríma: "that player exiles cards from the top of their library until they exile an instant or sorcery
  // card. You may cast that card without paying its mana cost. Then that player puts the exiled cards that
  // weren't cast this way on the bottom of their library in a random order." (castable free this turn)
  grimaExile(game, ctx) {
    const pid = who(game, ctx, 'eventPlayer')[0];
    if (!pid) return null;
    const rest = [];
    let hit = null;
    for (const u of [...zoneList(game, 'library', pid)]) {
      const { obj } = moveObject(game, game.objects.get(u), 'exile', { by: null, quiet: true });
      if (!obj) continue;
      if (/\b(Instant|Sorcery)\b/.test(typeOf(game, obj))) { hit = obj; break; }
      rest.push(obj);
    }
    const lib = zoneList(game, 'library', pid);
    for (const o of shuffle(rest)) { const { obj } = moveObject(game, o, 'library', { by: null, quiet: true }); if (obj) { lib.splice(lib.indexOf(obj.uid), 1); lib.push(obj.uid); } }
    if (hit) hit.playableBy = { pid: ctx.controller, turn: game.turn?.number, free: true, castOnly: true };
    return `${game.playerName(pid)} exiled ${rest.length + (hit ? 1 : 0)} cards${hit ? `; ${game.playerName(ctx.controller)} may cast ${game.cardName(hit)} free this turn` : ''}`;
  },
  // Summons of Saruman: "Mill X cards. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost."
  millCastOne(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? 0;
    const lib = zoneList(game, 'library', ctx.controller);
    const milled = [];
    for (const u of lib.slice(0, x)) { const { obj } = moveObject(game, game.objects.get(u), 'graveyard', { by: null, quiet: true }); if (obj) milled.push(obj); }
    const fits = milled.filter((o) => /\b(Instant|Sorcery)\b/.test(typeOf(game, o)) && manaValueOf(game, o) <= x);
    const group = `summons:${ctx.stackUid}`;
    for (const o of fits) o.playableBy = { pid: ctx.controller, turn: game.turn?.number, fromGraveyard: true, free: true, exileAfter: false, group };
    return `milled ${milled.length}${fits.length ? `; may cast one of ${fits.map((o) => game.cardName(o)).join(', ')} free this turn` : ''}`;
  },
  // Gollum: "choose land or nonland. An opponent guesses whether the top card of your library is the chosen
  // kind. Reveal that card. If they guessed right, remove Gollum from combat. Otherwise, you draw a card and
  // Gollum can't be blocked this turn."
  gollumGuess(game, ctx) {
    const kind = askOf(game, ctx, 'gollumKind', ctx.controller, 'choose land or nonland', [{ value: 'land', label: 'Land' }, { value: 'nonland', label: 'Nonland' }]);
    if (kind.wait) return kind;
    const me = game.objects.get(ctx.source);
    const opp = (me?.attacking && game.playerById(me.attacking) ? me.attacking : null) || game.players.find((x) => !x.lost && x.id !== ctx.controller)?.id;
    const guess = askOf(game, ctx, 'gollumGuess', opp, `${game.playerName(ctx.controller)} chose land or nonland. Is the top card of their library the chosen kind?`, [{ value: 'yes', label: 'Yes, it is' }, { value: 'no', label: "No, it isn't" }]);
    if (guess.wait) return guess;
    const top = game.objects.get(zoneList(game, 'library', ctx.controller)[0]);
    const isLand = top ? /\bLand\b/.test(typeOf(game, top)) : false;
    const matchesKind = !!top && (kind.value === 'land') === isLand;
    const right = (guess.value === 'yes') === matchesKind;
    const shown = top ? game.cardName(top) : 'nothing';
    if (right) {
      if (me?.zone === 'battlefield') { me.attacking = null; me.attackPerm = null; }
      return `revealed ${shown}; ${game.playerName(opp)} guessed right: Gollum is removed from combat`;
    }
    drawCards(game, ctx.controller, 1, { quiet: true });
    if (me?.zone === 'battlefield') me.temp = { ...me.temp, keywords: [...(me.temp?.keywords || []), 'unblockable'] };
    return `revealed ${shown}; ${game.playerName(opp)} guessed wrong: a card, and Gollum can't be blocked this turn`;
  },
  // Gandalf, Westward Voyager: "each opponent reveals the top card of their library. If any of those cards
  // shares a card type with that spell, copy that spell, you may choose new targets for the copy, and each
  // opponent draws a card. Otherwise, you draw a card."
  gandalfReveal(game, ctx) {
    const spell = game.objects.get(ctx.event?.uid);
    const types = spell ? CARD_TYPES.filter((t) => new RegExp(`\\b${t}\\b`).test(typeOf(game, spell))) : [];
    const opps = game.players.filter((x) => !x.lost && x.id !== ctx.controller);
    const tops = opps.map((p) => game.objects.get(zoneList(game, 'library', p.id)[0])).filter(Boolean);
    const shown = tops.map((o) => game.cardName(o)).join(', ') || 'nothing';
    if (spell?.zone === 'stack' && tops.some((o) => types.some((t) => new RegExp(`\\b${t}\\b`).test(typeOf(game, o))))) {
      copySpellFor(game, spell, game.playerById(ctx.controller));
      for (const p of opps) drawCards(game, p.id, 1, { quiet: true });
      return `revealed ${shown}: a shared type, so ${game.cardName(spell)} is copied and each opponent draws a card`;
    }
    drawCards(game, ctx.controller, 1, { quiet: true });
    return `revealed ${shown}: no shared type, so ${game.playerName(ctx.controller)} draws a card`;
  },
  // Mirkwood Trapper: "that player chooses an attacking creature. It gets +2/+0 until end of turn." (their biggest)
  pumpOneAttacker(game, ctx) {
    const atk = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.attacking && o.controller === game.turn?.active);
    if (!atk.length) return null;
    const best = atk.sort((a, b) => (characteristics(game, b).power || 0) - (characteristics(game, a).power || 0))[0];
    best.temp = { ...best.temp, pump: [...(best.temp?.pump || []), [2, 0]] };
    return `${game.cardName(best)} gets +2/+0 until end of turn`;
  },
  // Champions of Minas Tirith: "that opponent may pay {X}, where X is the number of cards in their hand. If they don't, they can't attack you this combat."
  minasTirithTax(game, ctx) {
    const pid = game.turn?.active;
    const p = game.playerById(pid);
    if (!p || pid === ctx.controller) return null;
    const x = zoneList(game, 'hand', pid).length;
    const block = () => { (game.turn.cantAttackThisCombat ||= []).push(ctx.controller); return `${p.name} can't attack ${game.playerName(ctx.controller)} this combat`; };
    const ans = askOf(game, ctx, 'minasPay', pid, `pay {${x}} to be able to attack ${game.playerName(ctx.controller)} this combat?`, [{ value: 'pay', label: `Pay {${x}}` }, { value: 'no', label: "Don't pay" }]);
    if (ans.wait) return ans;
    if (ans.value !== 'pay') return block();
    if (x === 0) return `${p.name} paid {0}`;
    const paid = payGeneric(game, p, x);
    return paid ? `${p.name} paid {${x}}` : `${p.name} couldn't pay {${x}}; ${block()}`;
  },
  // Combat Celebrant: "you may exert it as it attacks. When you do, untap all other creatures you control and after this phase, there is an additional combat phase."
  exertCelebrant(game, ctx) {
    const me = game.objects.get(ctx.source);
    if (!me || me.zone !== 'battlefield' || me.exertedTurn === game.turn?.number) return "it's already been exerted this turn";
    me.exertedTurn = game.turn?.number;
    EFFECTS.skipNextUntap(game, ctx, true, { to: 'self' });
    EFFECTS.untapAll(game, ctx, 'creature.you.other', {});
    return `exerted: ${EFFECTS.extraCombat(game, ctx, 1)}`;
  },
  // Gilraen: "Exile another target creature you control. You may return that card to the battlefield under its owner's control. If you don't, at the beginning of the next end step, return that card … with a vigilance counter and a lifelink counter on it."
  gilraenExile(game, ctx) {
    const o = game.objects.get(ctx.targets?.[0]);
    const st = game.objects.get(ctx.stackUid)?.resolving || {};
    let uid = st.gilraen;
    if (!uid) {
      if (!o || o.zone !== 'battlefield') return null;
      const { obj } = moveObject(game, o, 'exile', { by: null, quiet: true });
      if (!obj) return null;
      uid = st.gilraen = obj.uid;
    }
    const name = game.cardName(game.objects.get(uid));
    const ans = askOf(game, ctx, 'gilraenNow', ctx.controller, `return ${name} now, or at the next end step with vigilance and lifelink counters?`, [{ value: 'later', label: 'At the next end step, with counters' }, { value: 'now', label: 'Return it now' }]);
    if (ans.wait) return ans;
    const ex = game.objects.get(uid);
    if (!ex || ex.zone !== 'exile') return `${name} has left exile`;
    if (ans.value === 'now') { moveObject(game, ex, 'battlefield', { by: null, quiet: true, controller: ex.owner }); return `${name} returned to the battlefield`; }
    (game.delayed ||= []).push({ step: 'end', afterTurn: -1, controller: ctx.controller, card: null, text: `${ctx.name}: return ${name} with a vigilance counter and a lifelink counter`, do: [{ returnWithCounters: { uid, counters: { vigilance: 1, lifelink: 1 } } }] });
    return `${name} returns at the beginning of the next end step`;
  },
  returnWithCounters(game, ctx, v) {
    const o = game.objects.get(v.uid);
    if (!o || o.zone !== 'exile') return 'it has left exile';
    const { obj } = moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: o.owner });
    if (obj) for (const [k, n] of Object.entries(v.counters)) obj.counters[k] = (obj.counters[k] || 0) + n;
    return `${game.cardName(o)} returned with ${Object.keys(v.counters).join(' and ')} counters`;
  },
  // Genesis Wave: "Reveal the top X cards of your library. You may put any number of permanent cards with mana
  // value X or less from among them onto the battlefield. Then put all cards revealed this way that weren't put
  // onto the battlefield into your graveyard." (all that fit go in)
  genesisWave(game, ctx) {
    const x = game.objects.get(ctx.stackUid)?.x ?? 0;
    const top = zoneList(game, 'library', ctx.controller).slice(0, x).map((u) => game.objects.get(u));
    const put = [], yard = [];
    for (const o of top) {
      const t = typeOf(game, o);
      if (/\b(Artifact|Battle|Creature|Enchantment|Land|Planeswalker)\b/.test(t) && manaValueOf(game, o) <= x) { moveObject(game, o, 'battlefield', { by: null, quiet: true, controller: ctx.controller }); put.push(game.cardName(o)); } else { moveObject(game, o, 'graveyard', { by: null, quiet: true }); yard.push(game.cardName(o)); }
    }
    return `revealed ${top.length}: ${put.length} onto the battlefield${put.length ? ` (${put.join(', ')})` : ''}, ${yard.length} into the graveyard`;
  },
});

// Pay {n} generic from a player's pool and untapped mana sources (Champions of Minas Tirith)
export function payGeneric(game, p, n) {
  const pay = solve(parseCost(`{${n}}`), { pool: poolFor(game, p), sources: manaSources(game, p.id), life: p.life });
  if (!pay) return false;
  applyPayment(game, p, pay);
  return true;
}
