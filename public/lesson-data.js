// Lessons (DESIGN.md "Rules wiki and tutorials"): short puzzles on a board set up for one idea, each
// won this turn by the right play. The server builds the board from this list (server/practice.js);
// the table's coach shows the brief, the hint and the result (public/table/coach-data.js). No DOM.
//
// A side: { life, battlefield: [card names], hand: [card names] }. Every permanent starts untapped and
// able to attack. Both libraries get basic lands, so no one draws from an empty library. The learner
// plays first: turn 1, first main phase, and wins by putting the bot out this turn. A `defend` lesson
// starts on the bot's turn 1 instead, with the bot's `attack` creatures already attacking the learner
// (or its `cast` spell on the stack, aimed at the learner), and is won by reaching the learner's turn
// with none of the bot's `destroy` creatures left and all of the learner's `keep` creatures there.

export const LESSONS = [
  {
    id: 'first-attack', title: 'Your first attack', minutes: 1,
    blurb: 'Attack with creatures that are ready.',
    takeaway: "Creatures that have been on the battlefield since your last turn can attack. Anything the bot doesn't block hits it.",
    brief: 'The bot is down to 4 life and has no creatures. Your two Grizzly Bears can finish it.',
    goal: 'Win this turn.',
    hint: 'Press **To combat**, click both Bears, then press **Attack**. Each deals 2 damage to the bot.',
    wiki: 'article:attacking in the app',
    you: { life: 20, battlefield: ['Grizzly Bears', 'Grizzly Bears', 'Forest', 'Forest'], hand: [] },
    bot: { life: 4, battlefield: ['Plains', 'Island'], hand: [] },
  },
  {
    id: 'haste', title: 'Summoning sickness and haste', minutes: 2,
    blurb: 'New creatures wait a turn, unless they have haste.',
    takeaway: 'A creature has to wait a turn before it attacks (or taps for {T}). Haste lets it skip the wait.',
    brief: 'The bot has 1 life left. You have two creatures in hand and mana for both, but a creature can\'t attack on the turn it arrives… unless it has haste.',
    goal: 'Win this turn.',
    hint: 'Cast **Monastery Swiftspear** (it has haste), go to combat and attack with it. Grizzly Bears would have to wait a turn.',
    wiki: 'term:haste',
    you: { life: 20, battlefield: ['Mountain', 'Forest', 'Forest'], hand: ['Grizzly Bears', 'Monastery Swiftspear'] },
    bot: { life: 1, battlefield: ['Plains', 'Island'], hand: [] },
  },
  {
    id: 'flying', title: 'Flying over blockers', minutes: 2,
    blurb: 'Get past big blockers through the air.',
    takeaway: 'Flying creatures can only be blocked by flying or reach creatures, so they often get through.',
    brief: 'The bot has 2 life and two big ground creatures ready to block. Your Wind Drake has flying: only creatures with flying or reach can block it.',
    goal: 'Win this turn.',
    hint: 'Attack with **Wind Drake**. Attacking with the Bears too is fine, but the bot can block those.',
    wiki: 'term:flying',
    you: { life: 20, battlefield: ['Wind Drake', 'Grizzly Bears', 'Island', 'Forest'], hand: [] },
    bot: { life: 2, battlefield: ['Horned Turtle', 'Coral Eel', 'Plains', 'Island'], hand: [] },
  },
  {
    id: 'menace', title: 'Menace', minutes: 2,
    blurb: 'One blocker isn\'t enough to stop it.',
    takeaway: 'A creature with menace can\'t be blocked except by two or more creatures. Against a lone blocker, it gets through.',
    brief: 'The bot has 3 life and one creature, a Horned Turtle (1/4). Your Boggart Brute has menace: it can only be blocked by two or more creatures at once.',
    goal: 'Win this turn.',
    hint: 'Attack with **Boggart Brute**. The Turtle alone can\'t block it, so its 3 damage goes to the bot.',
    wiki: 'term:menace',
    you: { life: 20, battlefield: ['Boggart Brute', 'Mountain'], hand: [] },
    bot: { life: 3, battlefield: ['Horned Turtle', 'Plains', 'Island'], hand: [] },
  },
  {
    id: 'trample', title: 'Trample', minutes: 2,
    blurb: 'Damage left over after a block goes through.',
    takeaway: 'A blocked creature with trample deals lethal damage to its blockers and the rest to the player. A small blocker barely slows it down.',
    brief: 'The bot has 2 life and a Horned Turtle (1/4) to block with. Your Rampaging Baloths (6/6) has trample: when it\'s blocked, whatever damage the blocker doesn\'t need carries on to the bot.',
    goal: 'Win this turn.',
    hint: 'Attack with **Rampaging Baloths**. If the Turtle blocks, 4 damage is enough to destroy it and the other 2 trample over to the bot.',
    wiki: 'term:trample',
    you: { life: 20, battlefield: ['Rampaging Baloths', 'Forest'], hand: [] },
    bot: { life: 2, battlefield: ['Horned Turtle', 'Plains', 'Island'], hand: [] },
  },
  {
    id: 'blocking', title: 'Blocking', minutes: 2, defend: true,
    blurb: 'The bot attacks: choose your blocks to stay alive.',
    takeaway: 'Blocking costs you nothing but the risk to your creature, and an attacker you block deals its damage to the blocker instead of you. Flying attackers can only be blocked by flying or reach creatures.',
    brief: 'It\'s the bot\'s turn and it attacks with three creatures, 2 damage each. You have 3 life. Your Horned Turtle (1/4) and Grizzly Bears (2/2) can each block one attacker, but Wind Drake has flying, and neither of yours can block a flier.',
    goal: 'Survive until your turn.',
    hint: 'Block **Gray Ogre** with one of your creatures and the bot\'s **Grizzly Bears** with the other. Only the Drake\'s 2 damage gets through, and you\'re left on 1.',
    fail: 'Too much damage got through.',
    wiki: 'term:block',
    you: { life: 3, battlefield: ['Horned Turtle', 'Grizzly Bears', 'Forest', 'Island'], hand: [] },
    bot: { life: 20, battlefield: ['Gray Ogre', 'Grizzly Bears', 'Wind Drake', 'Mountain', 'Island'], hand: [], attack: ['Gray Ogre', 'Grizzly Bears', 'Wind Drake'] },
  },
  {
    id: 'first-strike', title: 'First strike', minutes: 2, defend: true,
    blurb: 'Block with the creature that hits first.',
    takeaway: 'A creature with first strike deals its combat damage before creatures without it. If that damage destroys the other creature, it never gets to hit back.',
    brief: 'The bot attacks with Grizzly Bears (2/2) and you have 2 life, so you need to block. Your own Grizzly Bears would trade with it: both deal 2, both die. Your Ash Zealot (2/2) has first strike: it deals its combat damage before creatures without first strike.',
    goal: 'Survive, destroy the attacker and keep both your creatures.',
    hint: 'Block with **Ash Zealot**. Its 2 damage comes first, the Bears die before they can strike back, and the Zealot is unhurt.',
    fail: 'Not quite: the goal was to survive, destroy the bot\'s Bears and keep both of yours.',
    wiki: 'term:first strike',
    you: { life: 2, battlefield: ['Ash Zealot', 'Grizzly Bears', 'Mountain', 'Forest'], hand: [], keep: ['Ash Zealot', 'Grizzly Bears'] },
    bot: { life: 20, battlefield: ['Grizzly Bears', 'Forest'], hand: [], attack: ['Grizzly Bears'], destroy: ['Grizzly Bears'] },
  },
  {
    id: 'deathtouch', title: 'Deathtouch', minutes: 2, defend: true,
    blurb: 'A tiny blocker that takes down a giant.',
    takeaway: 'Any damage from a creature with deathtouch destroys the creature it hits, however big. Deathtouch creatures make great blockers.',
    brief: 'The bot attacks with Craw Wurm (6/4) and you have 5 life. Your Typhoid Rats is only 1/1, but it has deathtouch: any amount of damage it deals to a creature is enough to destroy it.',
    goal: 'Survive and destroy the Craw Wurm.',
    hint: 'Block the Wurm with **Typhoid Rats**. The Rats die, but so does the Wurm.',
    fail: 'The Craw Wurm is still around.',
    wiki: 'term:deathtouch',
    you: { life: 5, battlefield: ['Typhoid Rats', 'Swamp'], hand: [] },
    bot: { life: 20, battlefield: ['Craw Wurm', 'Forest'], hand: [], attack: ['Craw Wurm'], destroy: ['Craw Wurm'] },
  },
  {
    id: 'the-stack', title: 'The stack: answer a spell', minutes: 2, defend: true,
    blurb: 'Counter the bot\'s spell before it happens.',
    takeaway: 'A spell waits on the stack before it resolves, and that is your chance to answer it. A counterspell removes it from the stack, so it never happens at all.',
    brief: 'It\'s the bot\'s turn and it has just cast Lightning Bolt at you: 3 damage, and you have 3 life. A spell doesn\'t happen as soon as it is cast: it waits on the stack, and you can answer it. Counterspell counters a spell on the stack. The bot waits for you here.',
    goal: 'Survive until your turn.',
    hint: 'While Lightning Bolt is on the stack, press **Counter** next to it (or double-click **Counterspell** in your hand and pick the Bolt). It taps both your Islands.',
    fail: 'Lightning Bolt resolved.',
    wiki: 'term:the stack',
    you: { life: 3, battlefield: ['Island', 'Island'], hand: ['Counterspell'] },
    bot: { life: 20, battlefield: ['Mountain'], hand: ['Lightning Bolt'], cast: { name: 'Lightning Bolt', target: 'you' } },
  },
  {
    id: 'burn', title: 'Burn goes anywhere', minutes: 2,
    blurb: 'Sometimes the right target is the player.',
    takeaway: '"Any target" means a creature, a planeswalker or a player. Late in a game, the player is often the best one.',
    brief: 'The bot has 3 life and a Horned Turtle (1/4) that will block your Grizzly Bears. Lightning Bolt deals 3 damage to any target: a creature, or a player.',
    goal: 'Win this turn.',
    hint: 'Cast **Lightning Bolt** and target the bot itself, not the Turtle.',
    wiki: 'article:burn',
    you: { life: 20, battlefield: ['Grizzly Bears', 'Mountain', 'Forest'], hand: ['Lightning Bolt'] },
    bot: { life: 3, battlefield: ['Horned Turtle', 'Plains', 'Island'], hand: [] },
  },
  {
    id: 'equipment', title: 'Equipment', minutes: 2,
    blurb: 'Pay to attach a weapon, then attack.',
    takeaway: 'Equipment sits on the battlefield and does nothing until you pay its equip cost. It stays if the creature dies, ready to move to the next one.',
    brief: 'The bot has 4 life and no creatures. Your Grizzly Bears deals only 2… but Bonesplitter gives the creature it\'s attached to +2/+0.',
    goal: 'Win this turn.',
    hint: 'Right-click **Bonesplitter** and choose **Equip** ({1}), attaching it to the Bears. Then attack: 4 damage.',
    wiki: 'article:equipment',
    you: { life: 20, battlefield: ['Grizzly Bears', 'Bonesplitter', 'Mountain'], hand: [] },
    bot: { life: 4, battlefield: ['Plains', 'Island'], hand: [] },
  },
  {
    id: 'aura', title: 'Auras', minutes: 2,
    blurb: 'Enchant the bot\'s best blocker so it can\'t block.',
    takeaway: 'An Aura is cast on a target and stays attached to it. Pacifism doesn\'t destroy the creature, it just stops it from attacking or blocking.',
    brief: 'The bot has 4 life and a Serra Angel (4/4) that will block one of your two creatures. You have Pacifism, an Aura: the creature it enchants can\'t attack or block.',
    goal: 'Win this turn.',
    hint: 'Cast **Pacifism** on Serra Angel, then attack with both creatures: 2 + 2 is 4.',
    wiki: 'article:aura',
    you: { life: 20, battlefield: ['Grizzly Bears', 'Gray Ogre', 'Plains', 'Plains'], hand: ['Pacifism'] },
    bot: { life: 4, battlefield: ['Serra Angel', 'Plains', 'Island'], hand: [] },
  },
  {
    id: 'pump-timing', title: 'Pump after blocks', minutes: 3,
    blurb: 'Wait for the blocks, then cast your trick.',
    takeaway: 'Casting an instant after blockers are declared gives your opponent no chance to change their blocks. That timing is what makes combat tricks strong.',
    brief: 'The bot has 5 life and a Horned Turtle (1/4) to block with. You have two 2-power creatures and Giant Growth (+3/+3 until end of turn). An instant can be cast in the middle of combat, after the bot has chosen its blocks.',
    goal: 'Win this turn.',
    hint: 'Attack with both creatures. Once the bot has blocked, cast **Giant Growth** on the attacker it did **not** block. Cast it before combat and the bot just blocks the big one.',
    wiki: 'article:pump',
    you: { life: 20, battlefield: ['Grizzly Bears', 'Gray Ogre', 'Forest', 'Mountain', 'Mountain'], hand: ['Giant Growth'] },
    bot: { life: 5, battlefield: ['Horned Turtle', 'Plains', 'Island'], hand: [] },
  },
];

// Lessons won in this browser (the main screen's short tutorials tick them; the coach adds one when it is won).
const DONE_KEY = 'mtg.lessons.done';
export function lessonsDone() {
  try { return new Set(JSON.parse(globalThis.localStorage?.getItem(DONE_KEY) || '[]')); } catch { return new Set(); }
}
export function markLessonDone(id) {
  const s = lessonsDone(); s.add(id);
  try { globalThis.localStorage?.setItem(DONE_KEY, JSON.stringify([...s])); } catch { /* blocked */ }
}

export const lessonById = (id) => LESSONS.find((l) => l.id === id) || null;
export const nextLesson = (id) => LESSONS[LESSONS.findIndex((l) => l.id === id) + 1] || null;

// Where a lesson game stands, from the learner's view of the state: 'playing', 'won' or 'failed'
// (the turn passed to the bot, or the learner lost).
export function lessonResult(st, me) {
  if (!st?.lesson || !me) return null;
  if (st.phase === 'ended') return st.winner === me ? 'won' : 'failed';
  const meP = st.players?.find((p) => p.id === me);
  const others = (st.players || []).filter((p) => p.id !== me);
  if (meP?.lost || (meP && meP.life <= 0)) return 'failed'; // at 0 life a person may still be asked to concede: the lesson is lost either way
  if (others.length && others.every((p) => p.lost)) return 'won';
  const l = lessonById(st.lesson);
  if (l?.defend) { // made it to my turn, with the board as the goal asks
    if (st.turn?.active !== me) return 'playing';
    const onField = (pid) => (st.zones?.battlefield || []).map((u) => st.objects?.[u]).filter((o) => o?.controller === pid).map((o) => st.cards?.[o.card]?.name);
    const mine = onField(me), theirs = others.flatMap((p) => onField(p.id));
    const ok = (l.bot.destroy || []).every((n) => !theirs.includes(n)) && (l.you.keep || []).every((n) => mine.includes(n));
    return ok ? 'won' : 'failed';
  }
  if (st.turn && (st.turn.active !== me || st.turn.number > 1)) return 'failed';
  return 'playing';
}
