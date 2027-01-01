// The practice game's coach (DESIGN.md "Rules wiki and tutorials"): one tip for what is in front of
// the learner right now, read from the state the table already has. No DOM, so tests import it.
//
// coachTip(state, me) -> { id, title, text, wiki? } or null. `id` names the situation (the same tip
// for the same moment), `text` may use **bold**, and `wiki` is a wiki key ("article:…", "term:…",
// "tutorial:…") for "Read more".
//
// In a lesson (state.lesson, public/lesson-data.js) the tip is the lesson's own: its brief while it runs,
// with `lesson` { id, state: 'playing' | 'won' | 'failed', goal, hint, takeaway, next } and `step` (the
// usual tip for this moment, as a line under it); then the result, with what comes next.
import { lessonById, lessonResult, nextLesson } from '../lesson-data.js';
import { guideTip, newProgress } from '../guide-data.js';

// What a tip makes glow on the table (coach.js): cards by uid, or a button by selector.
const PRIMARY = { sel: '[data-act="primary"]' };
const END_TURN = { sel: '.tb-endturn' };
const glow = (list) => (list.length ? { uids: list.map((o) => (typeof o === 'string' ? o : o.uid)) } : null);

const isType = (card, t) => new RegExp(`\\b${t}\\b`).test(card?.type || card?.faces?.[0]?.type || '');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const list = (names) => (names.length <= 1 ? names[0] || '' : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`);
const nameOf = (st, o) => o?.token?.name || st.cards?.[o?.card]?.name || 'a card';

function creatures(st, pid) {
  return (st.zones?.battlefield || []).map((u) => st.objects?.[u]).filter((o) => o && o.controller === pid && isType(st.cards?.[o.card], 'Creature'));
}
const hasKw = (o, k) => (o.live?.keywords || []).some((x) => String(x).toLowerCase() === k);
// One line for a keyword that matters in this fight, on the creature that has it. Two at most, so a
// tip stays short; the first time a keyword shows up in a game is the one worth explaining.
const KEYWORD_NOTES = {
  flying: (n, mine) => (mine ? `**${n}** has flying: only fliers and reach creatures can block it.` : `**${n}** has flying: only your fliers or reach creatures can block it.`),
  reach: (n) => `**${n}** has reach: it can block fliers.`,
  vigilance: (n) => `**${n}** has vigilance: attacking doesn't tap it, so it can still block next turn.`,
  'first strike': (n) => `**${n}** has first strike: it deals combat damage before creatures without it.`,
  'double strike': (n) => `**${n}** has double strike: it deals combat damage twice, first and then again.`,
  trample: (n) => `**${n}** has trample: damage beyond what its blocker needs goes through to the player.`,
  deathtouch: (n) => `**${n}** has deathtouch: any damage it deals destroys a creature.`,
  lifelink: (n) => `**${n}** has lifelink: its damage also gains its controller that much life.`,
  menace: (n) => `**${n}** has menace: it can only be blocked by two or more creatures.`,
  defender: (n) => `**${n}** has defender: it can block but never attack.`,
  prowess: (n) => `**${n}** has prowess: it gets +1/+1 until end of turn whenever its controller casts a noncreature spell.`,
};
function keywordNotes(st, objs, me, max = 2) {
  const out = [], seen = new Set();
  for (const o of objs) {
    for (const k of (o.live?.keywords || []).map((x) => String(x).toLowerCase())) {
      if (!KEYWORD_NOTES[k] || seen.has(k)) continue;
      seen.add(k);
      out.push(KEYWORD_NOTES[k](nameOf(st, o), o.controller === me));
      if (out.length >= max) return out;
    }
  }
  return out;
}
const notes = (st, objs, me) => { const n = keywordNotes(st, objs, me); return n.length ? ` ${n.join(' ')}` : ''; };

const canAttack = (o) => !o.tapped && (!o.summoningSick || hasKw(o, 'haste')) && !hasKw(o, 'defender');

// The Tutorial game (state.tutorial) keeps its place in `progress` (guide-data.js newProgress).
export function coachTip(st, me, progress = null) {
  if (!st || !me || !st.practice) return null;
  if (st.tutorial) return guideTip(st, me, progress || newProgress(), gameTip);
  const lesson = st.lesson && lessonById(st.lesson);
  return lesson ? lessonTip(st, me, lesson) : gameTip(st, me);
}

function lessonTip(st, me, l) {
  const result = lessonResult(st, me);
  const n = nextLesson(l.id);
  const lesson = { id: l.id, state: result, goal: l.goal, hint: l.hint, takeaway: l.takeaway, next: n ? { id: n.id, title: n.title } : null };
  if (result === 'won') return { id: `lesson-won:${l.id}`, title: 'Lesson won!', text: l.takeaway, wiki: l.wiki, lesson };
  if (result === 'failed') return { id: `lesson-failed:${l.id}`, title: 'Not this time', text: `${l.fail || 'The turn ended with the bot still in the game.'} **Try again** sets the same board up. ${l.hint}`, wiki: l.wiki, lesson };
  if (!result) return null;
  const step = gameTip(st, me);
  return { id: `lesson:${l.id}:${step?.id || ''}`, title: l.title, text: l.brief, wiki: l.wiki, lesson, step: step ? step.text : null, target: step?.target || null };
}

function gameTip(st, me) {
  const meP = st.players?.find((p) => p.id === me);
  const opp = st.players?.find((p) => p.id !== me);
  if (!meP) return null;

  if (st.phase === 'mulligan') {
    if (!meP.kept) {
      const hand = st.zones?.byPlayer?.[me]?.hand || [];
      const lands = hand.filter((u) => isType(st.cards?.[st.objects?.[u]?.card], 'Land')).length;
      const verdict = lands >= 2 && lands <= 4 ? `You have **${plural(lands, 'land')}**: a good hand. Press **Keep**.`
        : lands < 2 ? `You have only **${plural(lands, 'land')}**: you may not be able to cast much. A **Mulligan** shuffles it away for a new hand, one card smaller.`
        : `You have **${plural(lands, 'land')}**: lots of mana but little to spend it on. Keeping is fine; a **Mulligan** gives a new hand, one card smaller.`;
      return { id: `mulligan:${lands}`, title: 'Your opening hand', text: `Count the lands first: they make the mana that pays for everything else. Two to four is the sweet spot. ${verdict}`, wiki: 'article:mulligan rule' };
    }
    if (meP.toBottom > 0) return { id: 'bottom', title: 'Put cards on the bottom', text: `After a mulligan you keep seven and put ${plural(meP.toBottom, 'card')} on the bottom of your library. Click the ones you want least.`, wiki: 'article:mulligan rule' };
    return { id: 'waiting-mulligan', title: 'Nearly ready', text: 'Waiting for the bot to keep its hand.' };
  }

  if (st.phase === 'ended') {
    const won = st.winner === me || (meP && !meP.lost && opp?.lost);
    return won
      ? { id: 'won', title: 'You won!', text: `That's a whole game of Magic. Try the short tutorials on the main screen, or set up a real table with friends.`, wiki: 'tutorial:ffa' }
      : { id: 'lost', title: 'Good game', text: 'The bot won this one. Have another go from the main screen: attack when the bot has no good blocks, and keep Lightning Bolt for a flier.', wiki: 'tutorial:basics' };
  }
  if (st.phase !== 'playing') return null;
  if (meP.lost) return null;

  const step = st.turn?.step;
  const mine = st.turn?.active === me;
  const choice = st.choice;
  if (choice?.mine) return { id: `choice:${choice.kind}`, title: 'Your choice', text: `A card needs a decision from you: ${choice.prompt || 'make your pick'} in the dialog.` };

  // A window to respond: something on the stack, or a step another player may act in.
  const pr = st.priority;
  if (pr?.mine) {
    const top = st.objects?.[st.zones?.stack?.at(-1)];
    const instants = Object.values(st.mana?.castable || {}).flat().filter((f) => f && !f.land && f.ok && f.now).map((f) => f.name);
    const can = instants.length ? ` You could cast **${list([...new Set(instants)])}** now.` : '';
    if (top && top.controller !== me) return { id: `respond:${top.uid}`, title: 'The bot cast something', text: `**${nameOf(st, top)}** is on the stack and hasn't happened yet. This is your window to answer it with an instant.${can} Otherwise press **Pass** (Space) and it resolves.`, wiki: 'article:response window', target: PRIMARY };
    return { id: `window:${step}`, title: 'A chance to act', text: `You could cast an instant here.${can} Press **Pass** to move on.`, wiki: 'article:response window', target: PRIMARY };
  }
  const top = st.objects?.[st.zones?.stack?.at(-1)];
  if (top && top.controller === me) return { id: `own:${top.uid}`, title: 'Your spell is on the stack', text: `**${nameOf(st, top)}** waits a moment in case the bot answers it, then resolves by itself.`, wiki: 'term:the stack' };
  if (top) return null;
  if (mine && st.discard > 0) return { id: 'discard', title: 'Too many cards', text: `At the end of your turn you can hold at most seven cards. Pick ${plural(st.discard, 'card')} to discard.`, wiki: 'article:turn' };

  const castable = st.mana?.castable || {};
  const faces = Object.values(castable).flat().filter(Boolean);
  const lands = faces.filter((f) => f.land && f.now);
  const spells = faces.filter((f) => !f.land && f.ok && f.now);
  const myCreatures = creatures(st, me);
  const ready = myCreatures.filter(canAttack);
  const sick = myCreatures.filter((o) => o.summoningSick && !hasKw(o, 'haste') && !o.tapped);

  if (mine) {
    if ((step === 'main1' || step === 'main2') && lands.length && (meP.landsPlayed || 0) < (meP.landsAllowed || 1)) {
      return { id: `land:${st.turn.number}`, title: 'Play a land', text: `Once each turn you may play a land. **Double-click** a ${list([...new Set(lands.map((f) => f.name))])} in your hand (or drag it onto the battlefield). Lands make the mana you pay for spells with.`, wiki: 'article:land', target: glow(Object.keys(castable).filter((u) => castable[u]?.some((f) => f?.land && f.now)).slice(0, 1)) };
    }
    if ((step === 'main1' || step === 'main2') && spells.length) {
      const names = [...new Set(spells.map((f) => f.name))];
      const creature = spells.some((f) => f.permanent);
      const prowess = spells.some((f) => !f.permanent) ? notes(st, myCreatures.filter((o) => hasKw(o, 'prowess')), me) : '';
      return { id: `cast:${st.turn.number}:${step}:${names.join(',')}`, title: 'Cast a spell', text: `You have the mana for **${list(names)}**. Double-click it in your hand: the table taps your lands to pay.${creature ? ' A new creature has summoning sickness, so it can attack from your next turn.' : ''}${step === 'main1' && ready.length ? ' Or go **To combat** first.' : ''}${prowess}`, wiki: 'article:playing cards', target: glow(Object.keys(castable).filter((u) => castable[u]?.some((f) => f && !f.land && f.ok && f.now))) };
    }
    if (step === 'main1' && ready.length) return { id: `tocombat:${st.turn.number}`, title: 'Time to attack?', text: `${plural(ready.length, 'creature')} can attack. Press **To combat** to choose attackers.`, wiki: 'article:combat phase', target: PRIMARY };
    if (step === 'attackers' && st.combat && !st.combat.declared) {
      const blockers = creatures(st, opp?.id).filter((o) => !o.tapped);
      return { id: `attack:${st.turn.number}`, title: 'Choose attackers', text: `Click each creature you want to attack with, then press **Attack**. ${blockers.length ? `The bot has ${plural(blockers.length, 'untapped creature')} that could block: a blocked attacker fights the blocker instead of hitting the bot.` : 'The bot has nothing to block with, so every attacker hits.'}${sick.length ? ` Creatures that arrived this turn can't attack yet.` : ''}${notes(st, [...ready, ...blockers], me)}`, wiki: 'article:attacking in the app', target: myCreatures.some((o) => o.attacking) ? PRIMARY : glow(ready) };
    }
    if (step === 'blockers' && st.combat?.declared && st.combat.waiting?.length) return { id: `waitblocks:${st.turn.number}`, title: 'The bot is blocking', text: 'The bot is choosing which of its creatures block yours.', wiki: 'term:block' };
    if (step === 'blockers' && st.combat?.declared) return { id: `dealing:${st.turn.number}`, title: 'Combat damage', text: 'Blocks are in. Press **Deal damage**: every creature deals damage equal to its power, unblocked attackers to the bot.', wiki: 'term:combat damage', target: PRIMARY };
    if (step === 'main2') return { id: `main2:${st.turn.number}`, title: 'Second main phase', text: 'After combat you can still play a land or cast spells. When you are done, press **End turn**.', wiki: 'article:turn', target: END_TURN };
    return { id: `next:${st.turn.number}:${step}`, title: 'Your turn', text: 'Nothing else to do right now. Press the **gold button** to move on, or **End turn** to pass the turn to the bot.', wiki: 'article:turn', target: PRIMARY };
  }

  // The bot's turn
  const c = st.combat;
  if (step === 'blockers' && c?.declared && c.defenders?.includes(me) && !c.blocksDone?.includes(me)) {
    const attackers = (st.zones?.battlefield || []).map((u) => st.objects?.[u]).filter((o) => o?.attacking);
    const blockers = myCreatures.filter((o) => !o.tapped);
    const kw = keywordNotes(st, [...attackers, ...blockers], me);
    return { id: `block:${st.turn.number}`, title: 'You are being attacked', text: `${plural(attackers.length, 'creature')} attack${attackers.length === 1 ? 's' : ''} you. ${blockers.length ? `To block, click one of your untapped creatures, then the attacker it should block.${kw.length ? '' : ' A creature with flying can only be blocked by flying or reach.'} Then press **Block** (or **No blocks** to take the damage).` : 'You have nothing untapped to block with: press **No blocks**.'}${kw.length ? ` ${kw.join(' ')}` : ''}`, wiki: 'term:block', target: glow(blockers) || PRIMARY };
  }
  return { id: `theirs:${st.turn?.number}`, title: "The bot's turn", text: 'Watch what it plays. When it casts a spell or attacks, you get a short window to answer with an instant such as Lightning Bolt or Giant Growth.', wiki: 'article:turn flow' };
}
