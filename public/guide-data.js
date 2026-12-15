// The Tutorial game (DESIGN.md "Rules wiki and tutorials"): one whole game against the practice bot,
// started from the main screen, that walks a new player through every part of a turn. The server sets
// it up from TUTORIAL (server/practice.js setupTutorial): a fixed opening hand and the first draws, the
// rest of each practice deck shuffled under them. The table shows one step at a time in the coach panel
// and makes the thing to click glow (public/table/coach.js).
//
//   guideTip(state, me, progress, fallback) -> a tip, as coachTip gives them, plus
//     guide: { n, of, ack? }   the step's number in the opening turns, and a button label when the
//                              step waits for "Got it" rather than for something done on the table
//     target: { uids } | { sel } | null   what to make glow
//   progress: { done: Set, shown: Set, acked: Set } of step ids, kept by the caller between states
//   fallback(state, me): the practice coach's own tip, used once the opening turns are over
//
// Two kinds of step. The SPINE is the opening five turns in order: each belongs to a turn, and is done
// when what it asks for has happened (or its turn has gone by). MOMENTS come up whenever their moment
// does (being attacked, the bot casting something, a fight Giant Growth would win) and each is shown
// once; they go first, since the moment passes.

export const TUTORIAL = {
  you: {
    hand: ['Forest', 'Mountain', 'Forest', 'Grizzly Bears', 'Gray Ogre', 'Lightning Bolt', 'Giant Growth'],
    top: ['Mountain', 'Trained Armodon', 'Forest'], // the next draws, in order
  },
  bot: {
    hand: ['Island', 'Plains', 'Island', 'Coral Eel', 'Horned Turtle', 'Wind Drake', 'Divination'],
    top: ['Plains', 'Island', 'Serra Angel'],
  },
};

const STEPS = ['untap', 'upkeep', 'draw', 'main1', 'beginCombat', 'attackers', 'blockers', 'damage', 'endCombat', 'main2', 'end', 'cleanup'];
const stepAt = (st) => STEPS.indexOf(st.turn?.step);
const isType = (card, t) => new RegExp(`\\b${t}\\b`).test(card?.type || card?.faces?.[0]?.type || '');
const nameOf = (st, o) => o?.token?.name || st.cards?.[o?.card]?.name || 'a card';
const hasKw = (o, k) => (o.live?.keywords || []).some((x) => String(x).toLowerCase() === k);
const bf = (st, pid, t) => (st.zones?.battlefield || []).map((u) => st.objects?.[u]).filter((o) => o && o.controller === pid && (!t || isType(st.cards?.[o.card], t)));
const hand = (st, me) => (st.zones?.byPlayer?.[me]?.hand || []).map((u) => st.objects?.[u]).filter(Boolean);
const opp = (st, me) => st.players?.find((p) => p.id !== me);
const mineTurn = (st, me) => st.turn?.active === me;
const inMain = (st) => st.turn?.step === 'main1' || st.turn?.step === 'main2';
const quiet = (st) => !st.priority?.mine && !(st.zones?.stack || []).length && !st.choice?.mine;
// faces I could play right now, by uid
function playable(st, pred) {
  const out = [];
  for (const [uid, faces] of Object.entries(st.mana?.castable || {})) if ((faces || []).some((f) => f && f.now && f.ok && pred(f))) out.push(uid);
  return out;
}
const landsToPlay = (st, me) => {
  const p = st.players?.find((x) => x.id === me);
  return (p?.landsPlayed || 0) < (p?.landsAllowed || 1) ? playable(st, (f) => f.land) : [];
};
const creaturesToCast = (st) => playable(st, (f) => !f.land && f.permanent).filter((u) => isType(st.cards?.[st.objects?.[u]?.card], 'Creature'));
const readyAttackers = (st, me) => bf(st, me, 'Creature').filter((o) => !o.tapped && (!o.summoningSick || hasKw(o, 'haste')) && !hasKw(o, 'defender'));
const named = (st, me, name) => hand(st, me).find((o) => nameOf(st, o) === name);
const castableNamed = (st, name) => playable(st, (f) => f.name === name);
const PRIMARY = { sel: '[data-act="primary"]' };
const END_TURN = { sel: '.tb-endturn' };
const uids = (list) => (list.length ? { uids: list.map((o) => (typeof o === 'string' ? o : o.uid)) } : null);
// the lands in hand worth playing first: the colour the next spell needs
const landTarget = (st, me, prefer) => {
  const ok = landsToPlay(st, me);
  const best = ok.filter((u) => nameOf(st, st.objects[u]) === prefer);
  return uids((best.length ? best : ok).slice(0, 1));
};

// ── The opening turns ───────────────────────────────────────────────────────────────────────
// turn: the game's turn number the step belongs to (1, 3 and 5 are the learner's, who plays first).
const SPINE = [
  {
    id: 'welcome', turn: 1, ack: 'Let’s play',
    title: 'Welcome to Magic',
    text: 'This is a whole game against a bot, and I’ll walk you through it. You both start at **20 life**: bring the bot to 0 and you win. Your hand is at the bottom of the screen and the bot’s side of the table is at the top. Whatever you should click next will glow.',
    when: (st, me) => mineTurn(st, me),
  },
  {
    id: 'land1', turn: 1,
    title: 'Play a land',
    text: 'Lands make the mana you pay for every other card with, and you may play one land each turn. **Double-click** the glowing Forest in your hand (or drag it up onto the table).',
    when: (st, me) => mineTurn(st, me) && inMain(st) && quiet(st) && landsToPlay(st, me).length > 0,
    done: (st, me) => bf(st, me, 'Land').length >= 1,
    target: (st, me) => landTarget(st, me, 'Forest'),
  },
  {
    id: 'end1', turn: 1,
    title: 'That’s your first turn',
    text: 'Every other card in your hand costs at least two mana, and one land makes one, so they wait for later turns. Press **End turn** to hand the turn to the bot.',
    when: (st, me) => mineTurn(st, me) && quiet(st),
    target: () => END_TURN,
  },
  {
    id: 'bot1', turn: 2,
    title: 'The bot’s turn',
    text: 'The bot plays its turn just like yours: it untaps, draws a card and may play a land and cast spells. Nothing for you to do yet: watch the top of the table.',
    when: (st, me) => !mineTurn(st, me),
  },
  {
    id: 'draw', turn: 3, ack: 'Got it',
    title: 'A new turn, a new card',
    text: 'At the start of each of your turns your lands untap and you **draw a card**: a new one has just joined your hand. Players take turns like this until someone wins.',
    when: (st, me) => mineTurn(st, me),
  },
  {
    id: 'land2', turn: 3,
    title: 'Another land',
    text: 'Play a land again: **double-click** the glowing Mountain. Two lands make two mana a turn.',
    when: (st, me) => mineTurn(st, me) && inMain(st) && quiet(st) && landsToPlay(st, me).length > 0,
    done: (st, me) => bf(st, me, 'Land').length >= 2,
    target: (st, me) => landTarget(st, me, 'Mountain'),
  },
  {
    id: 'cast1', turn: 3,
    title: 'Cast a creature',
    text: 'Grizzly Bears costs **{1}{G}**: one green mana and one of any colour, which your Forest and Mountain make. **Double-click** it, and the table taps your lands to pay. A creature stays on the table and fights for you.',
    when: (st, me) => mineTurn(st, me) && inMain(st) && quiet(st) && castableNamed(st, 'Grizzly Bears').length > 0,
    done: (st, me) => bf(st, me, 'Creature').length >= 1 || !named(st, me, 'Grizzly Bears'),
    target: (st) => uids(castableNamed(st, 'Grizzly Bears')),
  },
  {
    id: 'sick', turn: 3,
    title: 'Summoning sickness',
    text: 'A creature can’t attack on the turn it arrives: it has to start one of your turns on the table first. So the Bears will attack next turn. Press **End turn**.',
    when: (st, me) => mineTurn(st, me) && quiet(st),
    target: () => END_TURN,
  },
  {
    id: 'bot2', turn: 4,
    title: 'The bot’s turn',
    text: 'When the bot casts a spell, it waits for a moment on the **stack**, the list at the right, before it happens. That moment is your chance to answer it. Watch for it.',
    when: (st, me) => !mineTurn(st, me),
  },
  {
    id: 'land3', turn: 5,
    title: 'Land first',
    text: 'You drew Trained Armodon. Play your land for the turn first: **double-click** the glowing Forest. Then you’ll have three mana.',
    when: (st, me) => mineTurn(st, me) && inMain(st) && quiet(st) && landsToPlay(st, me).length > 0,
    done: (st, me) => bf(st, me, 'Land').length >= 3,
    target: (st, me) => landTarget(st, me, 'Forest'),
  },
  {
    id: 'tocombat', turn: 5,
    title: 'Time to attack',
    text: 'Your Bears have been here since last turn, so they can attack now. Press **To combat**. (You can cast creatures before combat or after it: we’ll do it after.)',
    when: (st, me) => mineTurn(st, me) && st.turn?.step === 'main1' && quiet(st) && readyAttackers(st, me).length > 0,
    done: (st) => stepAt(st) > STEPS.indexOf('main1'),
    target: () => PRIMARY,
  },
  {
    id: 'attackers', turn: 5,
    title: 'Choose your attackers',
    text: 'Click your **Grizzly Bears**: it moves forward to attack. Then press **Attack**. Attacking taps a creature, so it can’t block on the bot’s turn.',
    when: (st, me) => mineTurn(st, me) && st.turn?.step === 'attackers' && st.combat && !st.combat.declared,
    done: (st) => !!st.combat?.declared || stepAt(st) > STEPS.indexOf('attackers'),
    target: (st, me) => (bf(st, me, 'Creature').some((o) => o.attacking) ? PRIMARY : uids(readyAttackers(st, me).filter((o) => !o.attacking))),
  },
  {
    id: 'damage', turn: 5,
    title: 'Blocks, then damage',
    text: 'Now the bot decides whether to **block**. An unblocked attacker deals its damage to the bot; a blocked one fights the blocker instead, and each deals damage equal to its power. When the button says so, press **Deal damage**.',
    when: (st, me) => mineTurn(st, me) && (st.turn?.step === 'blockers' || st.turn?.step === 'damage'),
    done: (st) => stepAt(st) >= STEPS.indexOf('endCombat'),
    target: () => PRIMARY,
  },
  {
    id: 'main2', turn: 5,
    title: 'After combat',
    text: 'Combat is over, but your turn isn’t: you can still cast spells. **Double-click** a glowing creature to cast it, then press **End turn**.',
    when: (st, me) => mineTurn(st, me) && st.turn?.step === 'main2' && quiet(st) && creaturesToCast(st).length > 0,
    done: (st, me) => mineTurn(st, me) && stepAt(st) >= STEPS.indexOf('main2') && quiet(st) && !creaturesToCast(st).length,
    target: (st) => uids(creaturesToCast(st)),
  },
  {
    id: 'end3', turn: 5,
    title: 'End your turn',
    text: 'That’s everything for this turn. Press **End turn**.',
    when: (st, me) => mineTurn(st, me) && quiet(st),
    target: () => END_TURN,
  },
  {
    id: 'free', ack: 'Got it',
    title: 'You know how a turn goes',
    text: 'Play a land, cast spells, attack, end your turn: that’s every turn of Magic. Play on until one of you reaches 0 life. I’ll keep a tip up for each step and step in when something new comes up.',
    when: (st) => (st.turn?.number || 0) >= 6,
  },
];

// ── Moments: shown once each, whenever they come up ─────────────────────────────────────────
function attackersOn(st, me) { return (st.zones?.battlefield || []).map((u) => st.objects?.[u]).filter((o) => o?.attacking && o.controller !== me); }
const blocking = (st, me) => {
  const c = st.combat;
  return st.turn?.step === 'blockers' && c?.declared && c.defenders?.includes(me) && !c.blocksDone?.includes(me);
};
// my creature in a fight (attacking and blocked, or blocking), before damage
function myFight(st, me) {
  if (!['blockers', 'damage'].includes(st.turn?.step) || !st.combat?.declared) return null;
  const all = (st.zones?.battlefield || []).map((u) => st.objects?.[u]).filter(Boolean);
  return bf(st, me, 'Creature').find((o) => o.blocking || (o.attacking && (o.blocked || all.some((b) => b.controller !== me && b.blocking === o.uid)))) || null;
}

const MOMENTS = [
  {
    id: 'attacked',
    title: 'You’re being attacked',
    text: (st, me) => {
      const a = attackersOn(st, me);
      const fly = a.find((o) => hasKw(o, 'flying'));
      const blockers = bf(st, me, 'Creature').filter((o) => !o.tapped);
      return `The bot attacks you with **${a.map((o) => nameOf(st, o)).join(', ')}**. ${blockers.length
        ? 'To **block**, click one of your glowing creatures, then the attacker it should stop: the blocker takes the hit instead of you, and they deal damage to each other. Then press **Block**, or **No blocks** to take the damage yourself.'
        : 'You have nothing untapped to block with, so press **No blocks** and take the damage.'}${fly ? ` **${nameOf(st, fly)}** has flying: only creatures with flying or reach can block it.` : ''}`;
    },
    when: (st, me) => blocking(st, me),
    target: (st, me) => uids(bf(st, me, 'Creature').filter((o) => !o.tapped)) || PRIMARY,
  },
  {
    id: 'stack',
    title: 'The bot cast a spell',
    text: (st, me) => {
      const top = st.objects?.[st.zones?.stack?.at(-1)];
      const bolt = castableNamed(st, 'Lightning Bolt').length;
      return `**${nameOf(st, top)}** is on the stack at the right. It hasn’t happened yet: until the timer runs out, you could answer it with an **instant**, a card you can cast even on the bot’s turn.${bolt ? ' Your Lightning Bolt is one: keep it for a creature once this one is on the table.' : ''} Press **Pass** to let it happen.`;
    },
    when: (st, me) => !!st.priority?.mine && !!st.objects?.[st.zones?.stack?.at(-1)] && st.objects[st.zones.stack.at(-1)].controller !== me,
    target: () => PRIMARY,
  },
  {
    id: 'bolt', ack: 'Not now',
    title: 'Lightning Bolt',
    text: (st, me) => {
      const t = bf(st, opp(st, me)?.id, 'Creature').sort((x, y) => (hasKw(y, 'flying') - hasKw(x, 'flying')))[0];
      return `Lightning Bolt is an **instant**: you can cast it at almost any time, even during the bot’s turn. It deals 3 damage to any target, which destroys most small creatures. **Double-click** it, then click the bot’s **${nameOf(st, t)}**. (Or keep it for later.)`;
    },
    when: (st, me) => (st.turn?.number || 0) >= 6 && bf(st, opp(st, me)?.id, 'Creature').length > 0 && castableNamed(st, 'Lightning Bolt').length > 0 && (st.priority?.mine || (mineTurn(st, me) && inMain(st) && quiet(st))),
    done: (st, me) => !named(st, me, 'Lightning Bolt'),
    target: (st) => uids(castableNamed(st, 'Lightning Bolt')),
  },
  {
    id: 'growth',
    title: 'Win the fight',
    text: (st, me) => `Your **${nameOf(st, myFight(st, me))}** is in a fight. **Giant Growth** gives a creature +3/+3 until the end of the turn: cast it now, before damage, and click your creature. Tricks like this are why it pays to hold an instant.`,
    when: (st, me) => !!myFight(st, me) && castableNamed(st, 'Giant Growth').length > 0,
    target: (st) => uids(castableNamed(st, 'Giant Growth')),
  },
];

export const GUIDE_STEPS = SPINE.length;
const STEP_IDS = [...SPINE.map((s) => s.id), ...MOMENTS.map((m) => m.id)];
export { STEP_IDS };

const val = (v, st, me) => (typeof v === 'function' ? v(st, me) : v);

export function newProgress(saved) {
  return { done: new Set(saved?.done || []), shown: new Set(saved?.shown || []), acked: new Set(saved?.acked || []) };
}
export const saveProgress = (p) => ({ done: [...p.done], shown: [...p.shown], acked: [...p.acked] });

function asTip(step, st, me, n) {
  return {
    id: `guide:${step.id}`,
    title: step.title,
    text: val(step.text, st, me),
    guide: { step: step.id, n, of: n ? SPINE.length : 0, ack: step.ack || null },
    target: step.target ? step.target(st, me) || null : null,
  };
}

export function guideTip(st, me, progress, fallback = () => null) {
  if (!st || !me || !st.tutorial) return null;
  const p = progress;
  if (st.phase === 'ended') {
    const won = st.winner === me;
    return { id: `guide:end:${won ? 'won' : 'lost'}`, title: won ? 'You won your first game!' : 'Good game', text: won ? 'That’s a whole game of Magic. The short tutorials on the main screen each teach one more idea, like flying, the stack or blocking, in a minute or two.' : 'The bot won this time. Play the tutorial again, or try the short tutorials on the main screen: each one teaches a single idea in a minute or two.', guide: { step: 'end', n: 0, of: 0, ack: null }, target: null, end: won ? 'won' : 'lost' };
  }
  if (st.phase !== 'playing') return fallback(st, me);
  const n = st.turn?.number || 0;
  // what's finished: done on the table, acknowledged, its turn gone by, or (a moment) shown and over
  for (const s of SPINE) {
    if (p.done.has(s.id)) continue;
    // a step's own `done` counts only in its turn (combat on turn 1 isn't the attack turn 5 asks for);
    // one with neither `done` nor `ack` (End turn, watch the bot) lasts until its turn goes by
    if ((s.turn && n > s.turn) || (s.ack && p.acked.has(s.id)) || (!s.ack && s.done && (!s.turn || n === s.turn) && s.done(st, me))) p.done.add(s.id);
  }
  for (const m of MOMENTS) {
    if (p.done.has(m.id)) continue;
    if ((m.ack && p.acked.has(m.id)) || (m.done && m.done(st, me)) || (p.shown.has(m.id) && !m.when(st, me))) p.done.add(m.id);
  }
  if (st.choice?.mine) return fallback(st, me); // a decision dialog: the usual words for it
  const moment = MOMENTS.find((m) => !p.done.has(m.id) && m.when(st, me));
  if (moment) { p.shown.add(moment.id); return asTip(moment, st, me, 0); }
  const i = SPINE.findIndex((s) => !p.done.has(s.id));
  if (i >= 0) {
    const s = SPINE[i];
    if (s.when(st, me)) { p.shown.add(s.id); return asTip(s, st, me, i + 1); }
  }
  // between steps, and after the opening turns: the practice coach's tip, still with its glow
  const tip = fallback(st, me);
  return tip ? { ...tip, guide: { step: null, n: 0, of: 0, ack: null } } : null;
}

// Whether this browser has finished the Tutorial game (the main screen says "Play again" then).
const DONE_KEY = 'mtg.tutorial.done';
export function tutorialGameDone() { try { return !!globalThis.localStorage?.getItem(DONE_KEY); } catch { return false; } }
export function markTutorialGameDone() { try { globalThis.localStorage?.setItem(DONE_KEY, '1'); } catch { /* blocked */ } }
