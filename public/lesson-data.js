// Lessons (DESIGN.md "Rules wiki and tutorials"): short puzzles on a board set up for one idea, each
// won this turn by the right play. The server builds the board from this list (server/practice.js);
// the table's coach shows the brief, the hint and the result (public/table/coach-data.js). No DOM.
//
// A side: { life, battlefield: [card names], hand: [card names] }. Every permanent starts untapped and
// able to attack; `sick` lists the ones that arrived this turn. Both libraries get basic lands, so no
// one draws from an empty library. The learner always plays first: turn 1, first main phase.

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

// Lessons won in this browser (the Learn tab ticks them; the coach adds one when it is won).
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
  if (meP?.lost) return 'failed';
  if (others.length && others.every((p) => p.lost)) return 'won';
  if (st.turn && (st.turn.active !== me || st.turn.number > 1)) return 'failed';
  return 'playing';
}
