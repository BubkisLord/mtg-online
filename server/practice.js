// Practice games (DESIGN.md "Rules wiki and tutorials"): a new player against a bot, with fixed decks
// from decks/practice/ and the coach's tips on the table (public/table/coach-data.js). The decks are
// built from the card index each time it changes; they never go into the deck library.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDeckText, resolveDeck } from './decks/text.js';
import { GameError } from './game/engine.js';
import { newObject, moveObject, zoneList } from './game/zones.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decks', 'practice');
export const PRACTICE_DECKS = { you: 'practice-you', bot: 'practice-bot' };
export const isPracticeDeck = (id) => Object.values(PRACTICE_DECKS).includes(id);

let cache = { db: null, decks: null };

// { you, bot }: deck objects as decks/format.js has them (id, name, main…). Throws a GameError when
// the card index lacks one of the cards.
export function practiceDecks(db) {
  if (cache.db === db && cache.decks) return cache.decks;
  const decks = {};
  for (const [who, id] of Object.entries(PRACTICE_DECKS)) {
    const text = fs.readFileSync(path.join(DIR, `${who}.txt`), 'utf8');
    const parsed = parseDeckText(text);
    const r = resolveDeck(parsed, db, { format: 'constructed' });
    if (r.unknown.length) throw new GameError(`Practice games need the card index to have ${r.unknown.slice(0, 3).join(', ')}: run \`npm run scryfall\` on the host`);
    decks[who] = { schema: 1, id, name: parsed.name || id, owner: 'library', format: 'constructed', version: 1, commander: null, partner: null, main: r.main, sideboard: [], tags: ['practice'], source: 'built' };
  }
  cache = { db, decks };
  return decks;
}

// A practice deck by id, or null (for the lobby's deck lookups: a rematch keeps the same decks).
export function practiceDeck(db, id) {
  if (!isPracticeDeck(id)) return null;
  const d = practiceDecks(db);
  return id === PRACTICE_DECKS.you ? d.you : d.bot;
}

// A lesson game (public/lesson-data.js): the same two players, but a board set up for one idea and
// turn 1 already under way (the learner's, or for a defending lesson the bot's, mid-attack). Call it
// right after game.start() with no decks, which skips the mulligans; `lessonFirst` says who starts. Both libraries get basic lands, so nobody loses by drawing from an empty library.
const FILLER = 10;
const LESSON_WINDOW_MS = 10 * 60 * 1000; // a lesson's opening window: time to read the brief
export const lessonFirst = (lesson, { you, bot }) => (lesson.defend ? bot : you);
export function setupLesson(game, db, lesson, { you, bot }) {
  const ref = (name) => {
    const c = db.named(name);
    if (!c) throw new GameError(`Lessons need the card index to have ${name}: run \`npm run scryfall\` on the host`);
    game.cardNames[c.id] = c.name;
    return c.id;
  };
  for (const [pid, side] of [[you, lesson.you], [bot, lesson.bot]]) {
    const p = game.playerById(pid);
    p.life = p.lastLife = side.life;
    for (const [zone, names] of [['battlefield', side.battlefield], ['hand', side.hand]]) {
      for (const name of names) {
        const o = newObject(game, { card: ref(name), owner: pid, zone: 'library' });
        zoneList(game, 'library', pid).push(o.uid);
        const { obj } = moveObject(game, o, zone, { quiet: true });
        if (obj && zone === 'battlefield') obj.summoningSick = false; // it has been there since an earlier turn
      }
    }
    const basic = side.battlefield.find((n) => /^(Plains|Island|Swamp|Mountain|Forest)$/.test(n)) || 'Plains';
    for (let i = 0; i < FILLER; i++) zoneList(game, 'library', pid).push(newObject(game, { card: ref(basic), owner: pid, zone: 'library' }).uid);
  }
  game.trig = []; // setting the board up is not a game event: nothing triggers on it
  game.lesson = lesson.id;
  // A defending lesson: the bot (playing first) is already attacking with its `attack` creatures.
  if (lesson.bot.attack?.length) {
    game.act(bot, { type: 'nextStep', to: 'attackers' });
    const used = new Set();
    for (const name of lesson.bot.attack) {
      const uid = game.zones.battlefield.find((u) => !used.has(u) && game.objects.get(u).controller === bot && game.cardName(game.objects.get(u)) === name);
      used.add(uid);
      game.act(bot, { type: 'attack', uid, target: you });
    }
    game.act(bot, { type: 'declareAttackers' });
  }
  // …or it has just cast a spell at the learner, and the window to answer it waits for them.
  if (lesson.bot.cast) {
    const { name, target } = lesson.bot.cast;
    const uid = game.zones.byPlayer[bot].hand.find((u) => game.cardName(game.objects.get(u)) === name);
    game.act(bot, { type: 'cast', uid, targets: [target === 'you' ? you : target] });
    const pr = game.priority;
    if (pr) pr.endsAt = pr.baseEndsAt = Date.now() + LESSON_WINDOW_MS;
  }
  game.log(lesson.id ? `Lesson: ${lesson.title}. ${lesson.goal}` : `You’re ${lesson.title}. ${lesson.goal}`);
}

// Trying out a custom card (the card editor): it is in hand, with mana of every colour and something on each side to aim
// at. Lands and creatures are the practice decks' own kinds, which the card index is known to have.
export function setupTrial(game, db, card, { you, bot }) {
  const basics = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].filter((n) => db.named(n));
  const decks = practiceDecks(db);
  const bodies = (deck) => deck.main.map((e) => db.get(e.card)).filter((c) => /\bCreature\b/.test(c?.type || '')).sort((a, b) => a.mv - b.mv).map((c) => c.name).slice(0, 2);
  const others = bodies(decks.you), foes = bodies(decks.bot);
  setupLesson(game, db, {
    id: null, title: `trying out ${card.name}`, goal: 'Two copies are in your hand. Leave whenever you’ve seen enough.',
    you: { life: 20, battlefield: [...basics, ...basics, ...others], hand: [card.name, card.name] },
    bot: { life: 20, battlefield: ['Forest', 'Forest', ...foes], hand: [] },
  }, { you, bot });
  delete game.lesson;
}

// The Tutorial game (public/guide-data.js TUTORIAL): a whole practice game with a fixed start, so the
// guide's opening turns always fit. Each side gets its set opening hand and next draws, then the rest
// of its practice deck shuffled below them. Call it right after game.start() with no decks (which
// skips the mulligans), with the learner playing first.
export function setupTutorial(game, db, setup, { you, bot }) {
  const decks = practiceDecks(db);
  for (const [pid, side, deck] of [[you, setup.you, decks.you], [bot, setup.bot, decks.bot]]) {
    const rest = deck.main.flatMap((e) => Array(e.qty).fill(e));
    const take = (name) => {
      const i = rest.findIndex((e) => e.name === name);
      if (i < 0) throw new GameError(`The tutorial needs ${name} in the practice deck`);
      const [e] = rest.splice(i, 1);
      game.cardNames[e.card] = e.name;
      return e.card;
    };
    const lib = zoneList(game, 'library', pid);
    for (const name of side.hand) {
      const o = newObject(game, { card: take(name), owner: pid, zone: 'library' });
      lib.push(o.uid);
      moveObject(game, o, 'hand', { quiet: true });
    }
    const top = side.top.map(take);
    const below = game.shuffle(rest.map((e) => { game.cardNames[e.card] = e.name; return e.card; }));
    for (const card of [...top, ...below]) lib.push(newObject(game, { card, owner: pid, zone: 'library' }).uid);
  }
  game.trig = [];
  game.playerById(bot).botLevel = 'easy'; // a first game should be won: a beginner's plain plan beats easy about 19 times in 20, medium 1 in 4
  game.tutorial = true;
  game.log('Tutorial: your first game, one step at a time.');
}
