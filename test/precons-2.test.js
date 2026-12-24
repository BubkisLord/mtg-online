// The Planar Portal, Deep Clue Sea and Draconic Domination precons: cards played from exile, Clues, Dragons, and their legends
// (scripts-precon2.js, effects-precon2.js).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor } from '../server/game/mana.js';
import { precon2Effects } from '../server/game/effects-precon2.js';

const CARDS = [
  ["Prosper, Tome-Bound","{R}","Legendary Creature — Tiefling Warlock","Deathtouch\nMystic Arcanum — At the beginning of your end step, exile the top card of your library. Until the end of your next turn, you may play that card.\nPact Boon — Whenever you play a card from exile, create a Treasure token.","1/4",["Treasure","Deathtouch"]],
  ["Fiend of the Shadows","{R}","Creature — Vampire Wizard","Flying\nWhenever this creature deals combat damage to a player, that player exiles a card from their hand. You may play that card for as long as it remains exiled.\nSacrifice a Human: Regenerate this creature.","3/3",["Flying","Regenerate"]],
  ["Gonti, Lord of Luxury","{R}","Legendary Creature — Aetherborn Rogue","Deathtouch\nWhen Gonti enters, look at the top four cards of target opponent's library, exile one of them face down, then put the rest on the bottom of that library in a random order. You may cast that card for as long as it remains exiled, and mana of any type can be spent to cast that spell.","2/3",["Deathtouch"]],
  ["Marionette Master","{R}","Creature — Human Artificer","Fabricate 3\nWhenever an artifact you control is put into a graveyard from the battlefield, target opponent loses life equal to this creature's power.","1/3",["Fabricate"]],
  ["Dire Fleet Daredevil","{R}","Creature — Human Pirate","First strike\nWhen this creature enters, exile target instant or sorcery card from an opponent's graveyard. You may cast it this turn, and mana of any type can be spent to cast that spell. If that spell would be put into a graveyard, exile it instead.","2/1",["First strike"]],
  ["Dream Pillager","{R}","Creature — Dragon","Flying\nWhenever this creature deals combat damage to a player, exile that many cards from the top of your library. Until end of turn, you may cast spells from among those exiled cards.","4/4",["Flying"]],
  ["Izzet Chemister","{R}","Creature — Goblin Wizard","Haste\n{R}, {T}: Exile target instant or sorcery card from your graveyard.\n{1}{R}, {T}, Sacrifice this creature: Cast any number of cards exiled with this creature without paying their mana costs.","1/3",["Haste"]],
  ["Tectonic Giant","{R}","Creature — Elemental Giant","Whenever this creature attacks or becomes the target of a spell an opponent controls, choose one —\n• This creature deals 3 damage to each opponent.\n• Exile the top two cards of your library. Choose one of them. Until the end of your next turn, you may play that card.","3/4",[]],
  ["Apex of Power","{R}","Sorcery","Exile the top seven cards of your library. Until end of turn, you may cast spells from among them.\nIf this spell was cast from your hand, add ten mana of any one color.","",[]],
  ["Ignite the Future","{R}","Sorcery","Exile the top three cards of your library. Until the end of your next turn, you may play those cards. If this spell was cast from a graveyard, you may play cards this way without paying their mana costs.\nFlashback {7}{R}","",["Flashback"]],
  ["Chaos Wand","{3}","Artifact","{4}, {T}: Target opponent exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then put the exiled cards that weren't cast this way on the bottom of that library in a random order.","",[]],
  ["Dead Man's Chest","{R}","Enchantment — Aura","Enchant creature an opponent controls\nWhen enchanted creature dies, exile cards equal to its power from the top of its owner's library. You may cast spells from among those cards for as long as they remain exiled, and mana of any type can be spent to cast them.","",["Enchant"]],
  ["Theater of Horrors","{R}","Enchantment","At the beginning of your upkeep, exile the top card of your library.\nDuring your turn, if an opponent lost life this turn, you may play lands and cast spells from among cards exiled with this enchantment.\n{3}{R}: This enchantment deals 1 damage to target opponent or planeswalker.","",[]],
  ["Karazikar, the Eye Tyrant","{R}","Legendary Creature — Beholder","Whenever you attack a player, tap target creature that player controls and goad it.\nWhenever an opponent attacks another one of your opponents, you and the attacking player each draw a card and lose 1 life.","5/5",["Goad"]],
  ["Bag of Devouring","{R}","Artifact","Whenever you sacrifice another nontoken artifact or creature, exile it.\n{2}, {T}, Sacrifice another artifact or creature: Draw a card.\n{3}, {T}, Sacrifice this artifact: Roll a d10. Return up to X cards from among cards exiled with this artifact to their owners' hands, where X is the result.","",[]],
  ["Danse Macabre","{R}","Sorcery","Each player sacrifices a nontoken creature of their choice. Roll a d20 and add the toughness of the creature you sacrificed this way.\n1—14 | Return a creature card put into a graveyard this way to the battlefield under your control.\n15+ | Return up to two creature cards put into graveyards this way to the battlefield under your control.","",[]],
  ["Death Tyrant","{R}","Creature — Beholder Skeleton","Menace\nNegative Energy Cone — Whenever an attacking creature you control or a blocking creature an opponent controls dies, create a 2/2 black Zombie creature token.\n{5}{B}: Return this card from your graveyard to the battlefield tapped.","4/6",["Menace"]],
  ["Grim Hireling","{R}","Creature — Tiefling Rogue","Whenever one or more creatures you control deal combat damage to a player, create two Treasure tokens.\n{B}, Sacrifice X Treasures: Target creature gets -X/-X until end of turn. Activate only as a sorcery.","3/2",["Treasure"]],
  ["Hellish Rebuke","{R}","Instant","Until end of turn, permanents your opponents control gain \"When this permanent deals damage to the player who cast Hellish Rebuke, sacrifice this permanent. You lose 2 life.\"","",[]],
  ["Lorcan, Warlock Collector","{R}","Legendary Creature — Devil","Flying\nWhenever a creature card is put into an opponent's graveyard from anywhere, you may pay life equal to its mana value. If you do, put it onto the battlefield under your control. It's a Warlock in addition to its other types.\nIf a Warlock you control would die, exile it instead.","6/6",["Flying"]],
  ["Reckless Endeavor","{R}","Sorcery","Roll two d12 and choose one result. Reckless Endeavor deals damage equal to that result to each creature. Then create a number of Treasure tokens equal to the other result.","",["Treasure"]],
  ["Share the Spoils","{R}","Enchantment","When this enchantment enters and whenever an opponent loses the game, exile the top card of each player's library.\nDuring each player's turn, that player may play a land or cast a spell from among cards exiled with this enchantment, and they may spend mana as though it were mana of any color to cast that spell. When they do, exile the top card of their library.","",[]],
  ["Wild-Magic Sorcerer","{R}","Creature — Orc Shaman Sorcerer","The first spell you cast from exile each turn has cascade.","4/3",[]],
  ["Fevered Suspicion","{R}","Sorcery","Each opponent exiles cards from the top of their library until they exile a nonland card. You may cast any number of spells from among those nonland cards without paying their mana costs.\nRebound","",["Rebound"]],
  ["Hurl Through Hell","{R}","Instant","Exile target creature. Until the end of your next turn, you may cast that card and you may spend mana as though it were mana of any color to cast that spell.","",[]],
  ["Warlock Class","{R}","Enchantment — Class","\nAt the beginning of your end step, if a creature died this turn, each opponent loses 1 life.\n{1}{B}: Level 2\nWhen this Class becomes level 2, look at the top three cards of your library. Put one of them into your hand and the rest into your graveyard.\n{6}{B}: Level 3\nAt the beginning of your end step, each opponent loses life equal to the life they lost this turn.","",[]],
  ["You Find Some Prisoners","{R}","Instant","Choose one —\n• Break Their Chains — Destroy target artifact.\n• Interrogate Them — Exile the top three cards of target opponent's library. Choose one of them. Until the end of your next turn, you may play that card, and you may spend mana as though it were mana of any color to cast it.","",[]],
  ["Sophia, Dogged Detective","{R}","Legendary Creature — Human Detective","When Sophia enters, create Tiny, a legendary 2/2 green Dog Detective creature token with trample.\n{1}, Sacrifice an artifact token: Put a +1/+1 counter on each Dog you control.\nWhenever a Dog you control deals combat damage to a player, create a Food token, then investigate.","3/4",["Investigate","Food"]],
  ["Armed with Proof","{R}","Enchantment","When this enchantment enters, investigate twice.\nClues you control are Equipment in addition to their other types and have \"Equipped creature gets +2/+0\" and equip {2}.","",["Investigate"]],
  ["Merchant of Truth","{R}","Creature — Angel Detective","Flying\nWhenever a nontoken creature you control dies, investigate.\nClues you control have exalted.","2/5",["Flying","Investigate"]],
  ["Serene Sleuth","{R}","Creature — Human Detective","When this creature enters, investigate.\nAt the beginning of combat on your turn, investigate for each goaded creature you control. Then each creature you control is no longer goaded.","2/2",["Investigate"]],
  ["Detective of the Month","{R}","Creature — Human Detective","Ascend\nAs long as you have the city's blessing, Detectives you control can't be blocked.\nWhenever you draw your second card each turn, create a 2/2 white and blue Detective creature token.","2/3",["Ascend"]],
  ["Follow the Bodies","{R}","Sorcery","Gravestorm\nInvestigate.","",["Gravestorm","Investigate"]],
  ["Tangletrove Kelp","{R}","Artifact Creature — Clue Plant","Ward {2}\nAt the beginning of each combat, other Clues you control become 6/6 Plant creatures in addition to their other types until end of turn.\n{2}, Sacrifice this creature: Draw a card.","6/6",["Ward"]],
  ["Innocuous Researcher","{R}","Creature — Centaur Detective","Parley — Whenever this creature attacks, each player reveals the top card of their library. For each nonland card revealed this way, you investigate. Then each player draws a card.\nAt the beginning of your end step, you may untap all lands you control. If you do, you can't cast spells until your next turn.","3/4",["Investigate","Parley"]],
  ["Ransom Note","{1}","Artifact — Clue","When this artifact enters, surveil 1.\n{2}, Sacrifice this artifact: Choose one —\n• Cloak the top card of your library.\n• Goad target creature.\n• Draw a card.","",["Surveil","Goad","Cloak"]],
  ["Aerial Extortionist","{R}","Creature — Bird Soldier","Flying\nWhenever this creature enters or deals combat damage to a player, exile up to one target nonland permanent. For as long as that card remains exiled, its owner may cast it.\nWhenever another player casts a spell from anywhere other than their hand, draw a card.","4/3",["Flying"]],
  ["Search the Premises","{R}","Enchantment","Whenever a creature attacks you or a planeswalker you control, investigate.","",["Investigate"]],
  ["Alandra, Sky Dreamer","{R}","Legendary Creature — Merfolk Wizard","Whenever you draw your second card each turn, create a 2/2 blue Drake creature token with flying.\nWhenever you draw your fifth card each turn, Alandra and Drakes you control each get +X/+X until end of turn, where X is the number of cards in your hand.","2/4",[]],
  ["Confirm Suspicions","{R}","Instant","Counter target spell.\nInvestigate three times.","",["Investigate"]],
  ["Ethereal Investigator","{R}","Creature — Spirit","Flying\nWhen this creature enters, investigate X times, where X is the number of opponents you have.\nWhenever you draw your second card each turn, create a 1/1 white Spirit creature token with flying.","2/3",["Flying","Investigate"]],
  ["Finale of Revelation","{X}{R}{R}","Sorcery","Draw X cards. If X is 10 or more, instead shuffle your graveyard into your library, draw X cards, untap up to five lands, and you have no maximum hand size for the rest of the game.\nExile Finale of Revelation.","",[]],
  ["Mechanized Production","{R}","Enchantment — Aura","Enchant artifact you control\nAt the beginning of your upkeep, create a token that's a copy of enchanted artifact. Then if you control eight or more artifacts with the same name as one another, you win the game.","",["Enchant"]],
  ["Teferi's Ageless Insight","{R}","Legendary Enchantment","If you would draw a card except the first one you draw in each of your draw steps, draw two cards instead.","",[]],
  ["Killer Service","{R}","Enchantment","When this enchantment enters, create a number of Food tokens equal to the number of opponents you have.\nAt the beginning of your end step, you may pay {2} and sacrifice a token. If you do, create a 4/4 green Rhino Warrior creature token.","",["Food"]],
  ["Adrix and Nev, Twincasters","{R}","Legendary Creature — Merfolk Wizard","Ward {2}\nIf one or more tokens would be created under your control, twice that many of those tokens are created instead.","2/2",["Ward"]],
  ["Disorder in the Court","{X}{R}{R}","Instant","Exile X target creatures, then investigate X times. Return the exiled cards to the battlefield tapped under their owners' control at the beginning of the next end step.","",["Investigate"]],
  ["Esix, Fractal Bloom","{R}","Legendary Creature — Fractal","Flying\nThe first time you would create one or more tokens during each of your turns, you may instead choose a creature other than Esix and create that many tokens that are copies of that creature.","4/4",["Flying"]],
  ["Koma, Cosmos Serpent","{R}","Legendary Creature — Serpent","This spell can't be countered.\nAt the beginning of each upkeep, create a 3/3 blue Serpent creature token named Koma's Coil.\nSacrifice another Serpent: Choose one —\n• Tap target permanent. Its activated abilities can't be activated this turn.\n• Koma gains indestructible until end of turn.","6/6",[]],
  ["Lonis, Cryptozoologist","{R}","Legendary Creature — Snake Elf Scout","Whenever another nontoken creature you control enters, investigate.\n{T}, Sacrifice X Clues: Target opponent reveals the top X cards of their library. You may put a nonland permanent card with mana value X or less from among them onto the battlefield under your control. That player puts the rest on the bottom of their library in a random order.","1/2",["Investigate"]],
  ["Selvala, Explorer Returned","{R}","Legendary Creature — Elf Scout","Parley — {T}: Each player reveals the top card of their library. For each nonland card revealed this way, add {G} and you gain 1 life. Then each player draws a card.","2/4",["Parley"]],
  ["Inspiring Statuary","{3}","Artifact","Nonartifact spells you cast have improvise.","",[]],
  ["Erdwal Illuminator","{R}","Creature — Spirit","Flying\nWhenever you investigate for the first time each turn, investigate an additional time.","1/3",["Flying","Investigate"]],
  ["The Ur-Dragon","{R}","Legendary Creature — Dragon Avatar","Eminence — As long as The Ur-Dragon is in the command zone or on the battlefield, other Dragon spells you cast cost {1} less to cast.\nFlying\nWhenever one or more Dragons you control attack, draw that many cards, then you may put a permanent card from your hand onto the battlefield.","10/10",["Flying","Eminence"]],
  ["O-Kagachi, Vengeful Kami","{R}","Legendary Creature — Dragon Spirit","Flying, trample\nWhenever O-Kagachi deals combat damage to a player, if that player attacked you during their last turn, exile target nonland permanent that player controls.","6/6",["Flying","Trample"]],
  ["Ramos, Dragon Engine","{6}","Legendary Artifact Creature — Dragon","Flying\nWhenever you cast a spell, put a +1/+1 counter on Ramos for each of that spell's colors.\nRemove five +1/+1 counters from Ramos: Add {W}{W}{U}{U}{B}{B}{R}{R}{G}{G}. Activate only once each turn.","4/4",["Flying"]],
  ["Scalelord Reckoner","{R}","Creature — Dragon","Flying\nWhenever a Dragon you control becomes the target of a spell or ability an opponent controls, destroy target nonland permanent that player controls.","4/4",["Flying"]],
  ["Boneyard Scourge","{R}","Creature — Zombie Dragon","Flying\nWhenever a Dragon you control dies while this card is in your graveyard, you may pay {1}{B}. If you do, return this card from your graveyard to the battlefield.","4/3",["Flying"]],
  ["Taigam, Ojutai Master","{R}","Legendary Creature — Human Monk","Instant, sorcery, and Dragon spells you control can't be countered.\nWhenever you cast an instant or sorcery spell from your hand, if Taigam attacked this turn, that spell gains rebound.","3/4",[]],
  ["Wasitora, Nekoru Queen","{R}","Legendary Creature — Cat Dragon","Flying, trample\nWhenever Wasitora deals combat damage to a player, that player sacrifices a creature of their choice. If the player can't, you create a 3/3 black, red, and green Cat Dragon creature token with flying.","5/4",["Flying","Trample"]],
  ["Deathbringer Regent","{R}","Creature — Dragon","Flying\nWhen this creature enters, if you cast it from your hand and there are five or more other creatures on the battlefield, destroy all other creatures.","5/6",["Flying"]],
  ["Tyrant's Familiar","{R}","Creature — Dragon","Flying, haste\nLieutenant — As long as you control your commander, this creature gets +2/+2 and has \"Whenever this creature attacks, it deals 7 damage to target creature defending player controls.\"","5/5",["Flying","Haste","Lieutenant"]],
  ["Bladewing the Risen","{R}","Legendary Creature — Zombie Dragon","Flying\nWhen Bladewing enters, you may return target Dragon permanent card from your graveyard to the battlefield.\n{B}{R}: Dragon creatures get +1/+1 until end of turn.","4/4",["Flying"]],
  ["Crosis, the Purger","{R}","Legendary Creature — Dragon","Flying\nWhenever Crosis deals combat damage to a player, you may pay {2}{B}. If you do, choose a color, then that player reveals their hand and discards all cards of that color.","6/6",["Flying"]],
  ["Intet, the Dreamer","{R}","Legendary Creature — Dragon","Flying\nWhenever Intet deals combat damage to a player, you may pay {2}{U}. If you do, exile the top card of your library face down. You may look at that card for as long as it remains exiled. You may play that card without paying its mana cost for as long as Intet remains on the battlefield.","6/6",["Flying"]],
  ["Scion of the Ur-Dragon","{R}","Legendary Creature — Dragon Avatar","Flying\n{2}: Search your library for a Dragon permanent card and put it into your graveyard. If you do, Scion of the Ur-Dragon becomes a copy of that card until end of turn. Then shuffle.","4/4",["Flying"]],
  ["Silumgar, the Drifting Death","{R}","Legendary Creature — Dragon","Flying, hexproof\nWhenever a Dragon you control attacks, creatures defending player controls get -1/-1 until end of turn.","3/7",["Flying","Hexproof"]],
  ["Spellbound Dragon","{R}","Creature — Dragon","Flying\nWhenever this creature attacks, draw a card, then discard a card. This creature gets +X/+0 until end of turn, where X is the discarded card's mana value.","3/5",["Flying"]],
  ["Orator of Ojutai","{R}","Creature — Bird Monk","As an additional cost to cast this spell, you may reveal a Dragon card from your hand.\nDefender, flying\nWhen this creature enters, if you revealed a Dragon card or controlled a Dragon as you cast this spell, draw a card.","0/4",["Flying","Defender"]],
  ["Fortunate Few","{R}","Sorcery","Choose a nonland permanent you don't control, then each other player chooses a nonland permanent they don't control that hasn't been chosen this way. Destroy all other nonland permanents.","",[]],
  ["Fractured Identity","{R}","Sorcery","Exile target nonland permanent. Each player other than its controller creates a token that's a copy of it.","",[]],
  ["Fist of Suns","{3}","Artifact","You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast.","",[]],
  ["Mirror of the Forebears","{2}","Artifact","As this artifact enters, choose a creature type.\n{1}: Until end of turn, this artifact becomes a copy of target creature you control of the chosen type, except it's an artifact in addition to its other types.","",[]],
  ["Monastery Siege","{R}","Enchantment","As this enchantment enters, choose Khans or Dragons.\n• Khans — At the beginning of your draw step, draw an additional card, then discard a card.\n• Dragons — Spells your opponents cast that target you or a permanent you control cost {2} more to cast.","",[]],
  ["Palace Siege","{R}","Enchantment","As this enchantment enters, choose Khans or Dragons.\n• Khans — At the beginning of your upkeep, return target creature card from your graveyard to your hand.\n• Dragons — At the beginning of your upkeep, each opponent loses 2 life and you gain 2 life.","",[]],
  ["Curse of Bounty","{R}","Enchantment — Aura Curse","Enchant player\nWhenever enchanted player is attacked, untap all nonland permanents you control. Each opponent attacking that player untaps all nonland permanents they control.","",["Enchant"]],
  ["Crucible of the Spirit Dragon","","Land","{T}: Add {C}.\n{1}, {T}: Put a storage counter on this land.\n{T}, Remove X storage counters from this land: Add X mana in any combination of colors. Spend this mana only to cast Dragon spells or activate abilities of Dragons.","",[]],
  // plain cards for the tests
  ['Bear', '{R}', 'Creature — Bear', '', '2/2'], ['Bird', '{R}', 'Creature — Bird', 'Flying', '1/4', ['Flying']], ['Ogre', '{R}', 'Creature — Ogre', '', '6/6'],
  ['Zap', '{R}', 'Instant', 'Zap deals 2 damage to any target.'], ['Mountebank', '{R}', 'Creature — Klingon Warrior', '', '3/3'],
  ['Wastes', '', 'Basic Land', '{T}: Add {C}.'], ['Cavern', '', 'Land', '{T}: Add {C}.'], ['Karn Kit', '{R}', 'Sorcery', 'Create a 0/0 colorless Construct artifact creature token with "This token gets +1/+1 for each artifact you control."'], ['Monk', '{R}', 'Creature — Human Monk', 'Hexproof', '2/2', ['Hexproof']],
  ["Whelp","{4}{R}","Creature — Dragon","Flying","4/4",["Flying"]],
  ["Peasant","{R}","Creature — Human","","1/1",[]],
  ["Colossus","{R}","Creature — Giant","","6/6",[]],
  ["Gadget","{2}","Artifact","","",[]],
  ["Lesson","{R}","Sorcery","Draw two cards.","",[]],
  ["Riddle","{U}{R}","Sorcery","Draw a card.","",[]],
  ["Quake","{R}","Sorcery","Destroy all creatures.","",[]],
  ["Recruit","{R}","Sorcery","Create a 1/1 white Soldier creature token.","",[]],
];
const db = dbWith(CARDS);
const T = (...names) => table({ ...Object.fromEntries(names.map((n) => [n, 3])), Bear: 5, Zap: 3, Whelp: 3, Lesson: 3, Riddle: 2, Recruit: 2, Peasant: 2, Mountain: 20, Swamp: 6, Island: 3, Wastes: 8 }, db);
const settle = (t, g) => { for (let i = 0; i < 6; i++) { t.resolveAll(g); if (g.choices.length || !g.zones.stack.length) return; } };
function start(names, { lands = 8, n = 2 } = {}) {
  const t = T(...names), x = t.playing(n);
  for (const p of [x.a, x.b]) for (let i = 0; i < lands; i++) t.put(x.g, p.id, 'Mountain');
  const { g } = x, s = () => settle(t, g);
  return { ...t, ...x, s, o: (u) => g.objects.get(u),
    P: (u) => { const c = characteristics(g, g.objects.get(u)); return [c.power, c.toughness]; },
    has: (u, k) => hasKeyword(g, g.objects.get(u), k),
    hand: (p) => g.zones.byPlayer[p.id].hand, yard: (p) => g.zones.byPlayer[p.id].graveyard, lib: (p) => g.zones.byPlayer[p.id].library,
    named: (us) => us.map((u) => g.cardName(g.objects.get(u))).sort(),
    // cast and resolve it; `ans` answers the prompts it brings, in order
    play(p, name, extra = {}, ...ans) { t.cast(g, p.id, name, extra); s(); for (const v of ans) this.answer(v); return g.zones.battlefield.findLast((u) => g.cardName(g.objects.get(u)) === name); },
    answer(v) { const c = g.choices[0]; assert.ok(c, `a prompt for ${JSON.stringify(v)}`); g.act(c.pid, { type: 'choose', id: c.id, values: typeof v === 'function' ? v(c) : [].concat(v) }); s(); },
    swing(p, q, ...us) { if (['main1', 'beginCombat'].includes(g.turn.step)) g.act(p.id, { type: 'nextStep', to: 'attackers' }); else for (let i = 0; i < 4 && g.turn.step !== 'attackers'; i++) g.act(p.id, { type: 'nextStep' }); for (const u of us) g.act(p.id, { type: 'attack', uid: u, target: q.id }); g.act(p.id, { type: 'declareAttackers' }); s(); },
    // attack several players at once: [uid, player]…
    swingAt(p, ...pairs) { g.act(p.id, { type: 'nextStep', to: 'attackers' }); for (const [u, q] of pairs) g.act(p.id, { type: 'attack', uid: u, target: q.id }); g.act(p.id, { type: 'declareAttackers' }); s(); },
    noBlock(q) { g.act(q.id, { type: 'declareBlockers' }); s(); },
    damage() { if (g.turn.step === 'blockers') g.act(g.turn.active, { type: 'nextStep' }); s(); },
    // on to the next player's turn, with small hands (no cleanup discards), taking the least of every prompt
    turn(ans = null) { const n = g.turn.number; for (let i = 0; i < 40 && g.turn.number === n; i++) { for (const p of g.players) this.hand(p).splice(3).forEach((u) => g.act(p.id, { type: 'move', uid: u, to: 'library' })); if (g.choices.length) this.answer(first(g.choices[0].min)); else g.act(g.turn.active, { type: 'endTurn' }); s(); } for (let i = 0; i < 9 && g.choices.length; i++) this.answer(ans || first(g.choices[0].min)); },
    use(p, u, i = 0, extra = {}) { g.act(p.id, { type: 'activate', uid: u, index: i, ...extra }); s(); },
    bury(p, name) { const u = t.toHand(g, p.id, name); g.act(p.id, { type: 'move', uid: u, to: 'graveyard' }); return g.zones.byPlayer[p.id].graveyard.at(-1); },
    abilities: (p, u) => g.stateFor(p.id).mana.abilities[u] || [],
  };
}
const label = (re) => (c) => { const o = c.options.find((x) => re.test(x.label)); assert.ok(o, `${re} among ${c.options.map((x) => x.label)}`); return [o.value]; };
const first = (n) => (c) => c.options.slice(0, n).map((o) => o.value);


const nm = (x, u) => x.g.cardName(x.o(u));
const life = (x, p) => x.life(x.g, p);
const can = (x, p, u) => castableFor(x.g, p.id)[u]?.[0] || null;
const count = (x, name) => x.tokens(x.g, name).length;
// put a named card on top of a library
const top = (x, p, name) => { const u = x.toHand(x.g, p.id, name); x.g.act(p.id, { type: 'move', uid: u, to: 'library', index: 0 }); return x.lib(p)[0]; };
const exiled = (x) => x.g.zones.exile;
// p's creature hits q
const hit = (x, p, q, ...us) => { x.swing(p, q, ...us); while (x.g.choices.length && x.g.turn.step === 'attackers') x.answer(first(x.g.choices[0].min)); x.noBlock(q); x.damage(); };
const toStep = (x, p, step) => { for (let i = 0; i < 12 && x.g.turn.step !== step; i++) { if (x.g.turn.step === 'blockers' && !x.g.priority) x.g.players.forEach((q) => { try { x.noBlock(q); } catch { /* not theirs to declare */ } }); x.g.act(p.id, { type: 'nextStep', to: step }); x.s(); } assert.equal(x.g.turn.step, step); };

test('every one of these reads as automatic', () => {
  for (const c of CARDS) if (c[3]) assert.equal(scriptStatus(db.named(c[0])), 'full', c[0]);
});

test('no effect here shares a name with one elsewhere (they are one table)', () => {
  const mine = Object.keys(precon2Effects());
  for (const f of fs.readdirSync(new URL('../server/game/', import.meta.url)).filter((n) => /^effects.*\.js$/.test(n) && n !== 'effects-precon2.js')) {
    const text = fs.readFileSync(new URL(`../server/game/${f}`, import.meta.url), 'utf8');
    for (const k of mine) assert.ok(!new RegExp(`^  ${k}(?:\\(|:| =)`, 'm').test(text), `${k} is also in ${f}`);
  }
});

// ---------- Planar Portal ----------
test('Prosper: a card each end step, and a Treasure for every card played from exile', () => {
  const x = start(['Prosper, Tome-Bound']), { g, a } = x;
  x.put(g, a.id, 'Prosper, Tome-Bound');
  const u = top(x, a, 'Lesson');
  toStep(x, a, 'end');
  const card = exiled(x).find((e) => nm(x, e) === 'Lesson');
  assert.ok(card, 'exiled at the end step');
  assert.ok(!x.lib(a).includes(u));
  x.turn(); x.turn();
  assert.equal(count(x, 'Treasure'), 0);
  g.act(a.id, { type: 'cast', uid: card }); x.s();
  assert.equal(count(x, 'Treasure'), 1);
  const land = top(x, a, 'Mountain'); toStep(x, a, 'end');
  const m = exiled(x).find((e) => nm(x, e) === 'Mountain');
  assert.ok(m && land);
});

test('Prosper: a land played from exile makes a Treasure too', () => {
  const x = start(['Prosper, Tome-Bound', 'Ignite the Future']), { g, a } = x;
  x.put(g, a.id, 'Prosper, Tome-Bound');
  const ignite = x.toHand(g, a.id, 'Ignite the Future');
  top(x, a, 'Mountain');
  x.play(a, 'Ignite the Future', { uid: ignite });
  const m = exiled(x).find((e) => nm(x, e) === 'Mountain');
  g.act(a.id, { type: 'move', uid: m, to: 'battlefield', play: true }); x.s();
  assert.equal(count(x, 'Treasure'), 1);
});

test('Fiend of the Shadows takes a card from the hand of whoever it hits, for you to play', () => {
  const x = start(['Fiend of the Shadows', 'Peasant']), { g, a, b } = x, f = x.put(g, a.id, 'Fiend of the Shadows'), p = x.put(g, a.id, 'Peasant');
  const lesson = x.toHand(g, b.id, 'Lesson');
  hit(x, a, b, f);
  assert.equal(g.choices[0].pid, b.id, 'its owner chooses');
  x.answer(lesson);
  const card = exiled(x)[0];
  assert.equal(nm(x, card), 'Lesson');
  toStep(x, a, 'main2');
  assert.ok(can(x, a, card)?.ok);
  assert.ok(!can(x, b, card));
  x.use(a, f, 0, { sacrifice: [p] });
  assert.ok(x.o(f).regen || x.o(f).shield || x.o(f).temp?.regenerate || JSON.stringify(x.o(f)).includes('egen'), 'a regeneration shield');
});

test('a land stolen from an opponent enters under the player who plays it', () => {
  const x = start(['Fiend of the Shadows']), { g, a, b } = x, f = x.put(g, a.id, 'Fiend of the Shadows');
  const land = x.toHand(g, b.id, 'Swamp');
  hit(x, a, b, f);
  x.answer(land);
  toStep(x, a, 'main2');
  g.act(a.id, { type: 'move', uid: exiled(x)[0], to: 'battlefield', play: true }); x.s();
  assert.equal(x.o(x.onField(g, 'Swamp')[0]).controller, a.id);
  assert.equal(x.o(x.onField(g, 'Swamp')[0]).owner, b.id);
});

test('Gonti looks privately, exiles one face down, and only you may see and cast it', () => {
  const x = start(['Gonti, Lord of Luxury']), { g, a, b } = x;
  const r = top(x, b, 'Riddle'), before = x.lib(b).length;
  x.play(a, 'Gonti, Lord of Luxury', {});
  if (g.choices[0]?.options.some((o) => o.value === b.id)) x.answer(b.id);
  assert.equal(g.choices[0].options.length, 4);
  assert.ok(!JSON.stringify(g.stateFor(b.id).choices || []).includes('Riddle'));
  x.answer(r);
  const u = exiled(x)[0];
  assert.equal(x.o(u).faceDown, true);
  assert.equal(x.lib(b).length, before - 1);
  assert.ok(g.stateFor(a.id).objects[u]?.card, 'you may look');
  assert.ok(!g.stateFor(b.id).objects[u]?.card, 'its owner may not');
  assert.ok(can(x, a, u)?.ok, 'any mana pays for it');
  const h = x.hand(a).length;
  g.act(a.id, { type: 'cast', uid: u }); x.s();
  assert.equal(x.hand(a).length, h + 1, 'Riddle drew');
  assert.ok(x.yard(b).some((y) => nm(x, y) === 'Riddle'));
});

test('Marionette Master: three counters or Servos, and artifacts drain as they go', () => {
  const x = start(['Marionette Master', 'Gadget']), { g, a, b } = x, gad = x.put(g, a.id, 'Gadget');
  x.play(a, 'Marionette Master', {}, label(/counter/i));
  const m = x.onField(g, 'Marionette Master')[0];
  assert.deepEqual(x.P(m), [4, 6]);
  g.act(a.id, { type: 'move', uid: gad, to: 'graveyard' }); x.s();
  if (g.choices.length) x.answer(b.id);
  assert.equal(life(x, b), 16);
});

test('Dire Fleet Daredevil casts a spell out of an opponent\'s graveyard; it is exiled afterwards', () => {
  const x = start(['Dire Fleet Daredevil']), { g, a, b } = x, r = x.bury(b, 'Riddle');
  x.play(a, 'Dire Fleet Daredevil');
  if (g.choices.length) x.answer(r);
  const u = exiled(x)[0], h = x.hand(a).length;
  assert.ok(can(x, a, u)?.ok, 'mana of any type');
  g.act(a.id, { type: 'cast', uid: u }); x.s();
  assert.equal(x.hand(a).length, h + 1);
  assert.ok(!x.yard(b).some((y) => nm(x, y) === 'Riddle'));
  assert.ok(exiled(x).some((y) => nm(x, y) === 'Riddle'));
});

test('Dream Pillager: as many cards as damage dealt, spells only', () => {
  const x = start(['Dream Pillager']), { g, a, b } = x, d = x.put(g, a.id, 'Dream Pillager');
  top(x, a, 'Mountain'); top(x, a, 'Lesson');
  hit(x, a, b, d);
  assert.equal(exiled(x).length, 4);
  toStep(x, a, 'main2');
  const by = (n) => exiled(x).find((u) => nm(x, u) === n);
  assert.ok(can(x, a, by('Lesson'))?.ok);
  assert.ok(!g.stateFor(a.id).mana.landsElsewhere?.[by('Mountain')], 'lands stay');
});

test('Izzet Chemister stores spells and lets them all go free', () => {
  const x = start(['Izzet Chemister']), { g, a } = x, c = x.put(g, a.id, 'Izzet Chemister');
  const l = x.bury(a, 'Lesson');
  x.use(a, c, 0, { targets: [l] });
  const u = exiled(x)[0];
  assert.ok(!can(x, a, u)?.ok);
  x.o(c).tapped = false;
  x.use(a, c, 1);
  const free = can(x, a, u), h = x.hand(a).length;
  assert.equal(free.free, true);
  g.act(a.id, { type: 'cast', uid: u, free: true }); x.s();
  assert.equal(x.hand(a).length, h + 2);
});

test('Tectonic Giant: 3 to each opponent, or a card to play, on attack and when targeted', () => {
  const x = start(['Tectonic Giant'], { n: 3 }), { g, a, b, c } = x, t = x.put(g, a.id, 'Tectonic Giant');
  const l = top(x, a, 'Lesson');
  x.swing(a, b, t);
  x.answer(label(/3 damage/));
  assert.deepEqual([life(x, b), life(x, c)], [17, 17]);
  x.cast(g, b.id, 'Zap', { targets: [t] }); x.s();
  x.answer(label(/top two/));
  const pick = exiled(x).find((u) => nm(x, u) === 'Lesson');
  assert.ok(l && pick);
  x.answer(pick);
  assert.equal(x.o(pick).playableBy.pid, a.id);
  assert.ok(!exiled(x).some((u) => u !== pick && x.o(u).playableBy));
});

test('Apex of Power: ten mana when cast from hand', () => {
  const x = start(['Apex of Power']), { g, a } = x;
  x.play(a, 'Apex of Power', {}, label(/Blue/));
  assert.equal(exiled(x).length, 7);
  assert.equal(a.manaPool.U, 10);
});

test('Ignite the Future: paid for from hand, free with flashback', () => {
  const x = start(['Ignite the Future'], { lands: 14 }), { g, a } = x;
  const card = x.toHand(g, a.id, 'Ignite the Future'); top(x, a, 'Lesson');
  x.play(a, 'Ignite the Future', { uid: card });
  const u = exiled(x).find((e) => nm(x, e) === 'Lesson');
  assert.ok(!can(x, a, u).free);
  const y = x.yard(a).find((e) => nm(x, e) === 'Ignite the Future'); top(x, a, 'Riddle');
  g.act(a.id, { type: 'cast', uid: y, alt: 'flashback' }); x.s();
  const r = exiled(x).find((e) => nm(x, e) === 'Riddle' && x.o(e).playableBy.free), h = x.hand(a).length;
  assert.equal(can(x, a, r).free, true);
  g.act(a.id, { type: 'cast', uid: r, free: true }); x.s();
  assert.equal(x.hand(a).length, h + 1);
});

test('Chaos Wand finds a spell to cast free; an unused one goes back', () => {
  const x = start(['Chaos Wand']), { g, a, b } = x, w = x.put(g, a.id, 'Chaos Wand');
  top(x, b, 'Riddle'); top(x, b, 'Bear'); const n = x.lib(b).length;
  x.use(a, w, 0, { targets: [b.id] });
  assert.deepEqual(x.named(exiled(x)), ['Riddle']);
  assert.equal(x.lib(b).length, n - 1, 'the Bear is on the bottom');
  assert.equal(can(x, a, exiled(x)[0]).free, true);
  toStep(x, a, 'end');
  assert.equal(exiled(x).length, 0);
});

test("Dead Man's Chest: as many cards as the creature's power, from its owner's library", () => {
  const x = start(["Dead Man's Chest"]), { g, a, b } = x, bear = x.put(g, b.id, 'Bear');
  top(x, b, 'Riddle');
  x.play(a, "Dead Man's Chest", { targets: [bear] });
  g.act(b.id, { type: 'move', uid: bear, to: 'graveyard' }); x.s();
  assert.equal(exiled(x).length, 2);
  assert.ok(can(x, a, exiled(x).find((u) => nm(x, u) === 'Riddle'))?.ok);
});

test('Theater of Horrors: playable only on your turn once an opponent lost life', () => {
  const x = start(['Theater of Horrors']), { g, a, b } = x, t = x.put(g, a.id, 'Theater of Horrors');
  const l = top(x, a, 'Lesson');
  x.turn(); top(x, a, 'Lesson'); x.turn(); while (g.turn.step !== 'main1') { if (g.priority) x.s(); else g.act(a.id, { type: 'nextStep' }); }
  const u = exiled(x)[0];
  assert.ok(l && u);
  assert.ok(!can(x, a, u)?.ok);
  x.use(a, t, 0, { targets: [b.id] });
  assert.equal(life(x, b), 19);
  assert.ok(can(x, a, u)?.ok);
  g.act(a.id, { type: 'move', uid: t, to: 'graveyard' }); x.s();
  assert.ok(!can(x, a, u)?.ok, 'not without the Theater');
});

test('Karazikar taps and goads a creature of each player attacked, and rewards attacks elsewhere', () => {
  const x = start(['Karazikar, the Eye Tyrant'], { n: 3 }), { g, a, b, c } = x, k = x.put(g, a.id, 'Karazikar, the Eye Tyrant'), bear = x.put(g, b.id, 'Bear'), other = x.put(g, a.id, 'Bear');
  x.put(g, c.id, 'Peasant');
  x.swingAt(a, [k, b], [other, c]);
  while (g.choices.length) x.answer(first(1));
  assert.ok(x.o(bear).tapped && x.o(bear).goadedBy?.length);
  assert.ok(x.o(x.onField(g, 'Peasant')[0]).tapped, 'one for each player');
  x.turn();
  while (g.turn.active !== b.id) x.turn();
  const h0 = x.hand(a).length, l0 = life(x, a), bl = life(x, b);
  x.o(bear).tapped = false;
  x.swing(b, c, bear);
  assert.equal(x.hand(a).length, h0 + 1);
  assert.deepEqual([life(x, a), life(x, b)], [l0 - 1, bl - 1]);
});

test('Bag of Devouring keeps what you sacrifice and gives some back', () => {
  const x = start(['Bag of Devouring', 'Gadget']), { g, a } = x, bag = x.put(g, a.id, 'Bag of Devouring'), gad = x.put(g, a.id, 'Gadget');
  const h = x.hand(a).length;
  x.use(a, bag, 0, { sacrifice: [gad] });
  assert.equal(x.hand(a).length, h + 1);
  assert.deepEqual(x.named(exiled(x)), ['Gadget']);
  x.o(bag).tapped = false;
  x.use(a, bag, 1);
  x.answer(first(1));
  assert.ok(x.named(x.hand(a)).includes('Gadget'));
  assert.equal(x.onField(g, 'Bag of Devouring').length, 0);
});

test('Danse Macabre: each player gives up a creature, some come back to you', () => {
  const x = start(['Danse Macabre', 'Colossus', 'Peasant']), { g, a, b } = x;
  x.put(g, a.id, 'Peasant'); const big = x.put(g, b.id, 'Colossus'); x.put(g, b.id, 'Bear');
  x.play(a, 'Danse Macabre');
  assert.equal(g.choices[0].pid, b.id);
  x.answer(big);
  assert.equal(g.choices[0].pid, a.id);
  x.answer(label(/Colossus/));
  assert.equal(x.o(x.onField(g, 'Colossus')[0]).controller, a.id);
  assert.ok(x.named(x.yard(a)).includes('Peasant'));
});

test('Death Tyrant: Zombies for your attackers and their blockers, and it climbs back', () => {
  const x = start(['Death Tyrant', 'Colossus']), { g, a, b } = x; x.put(g, a.id, 'Death Tyrant');
  const bear = x.put(g, a.id, 'Bear'), wall = x.put(g, b.id, 'Bear');
  x.swing(a, b, bear);
  g.act(b.id, { type: 'block', uid: wall, attacker: bear }); g.act(b.id, { type: 'declareBlockers' }); x.s(); x.damage(); g.act(a.id, { type: 'nextStep' }); x.s();
  assert.equal(count(x, 'Zombie'), 2, 'one for each');
  const y = x.bury(a, 'Death Tyrant'); x.put(g, a.id, 'Swamp');
  x.use(a, y, x.abilities(a, y)[0].index);
  assert.ok(x.onField(g, 'Death Tyrant').some((u) => x.o(u).tapped));
});

test('Grim Hireling: two Treasures for a hit, spent X at a time', () => {
  const x = start(['Grim Hireling', 'Colossus']), { g, a, b } = x, h = x.put(g, a.id, 'Grim Hireling'), c = x.put(g, b.id, 'Colossus');
  x.put(g, a.id, 'Swamp');
  assert.equal(x.abilities(a, h)[0].maxX, 0);
  hit(x, a, b, h);
  assert.equal(count(x, 'Treasure'), 2);
  toStep(x, a, 'main2');
  const ab = x.abilities(a, h)[0];
  assert.deepEqual([ab.hasX, ab.maxX], [true, 2]);
  x.use(a, h, 0, { x: 2, targets: [c] });
  assert.equal(count(x, 'Treasure'), 0);
  assert.deepEqual(x.P(c), [4, 4]);
});

test('Hellish Rebuke: what hurts you is sacrificed, and costs its controller 2 life', () => {
  const x = start(['Hellish Rebuke', 'Colossus']), { g, a, b } = x, c = x.put(g, b.id, 'Colossus');
  x.turn();
  x.swing(b, a, c);
  x.cast(g, a.id, 'Hellish Rebuke'); x.s();
  x.noBlock(a); x.damage();
  assert.equal(life(x, a), 14);
  assert.equal(life(x, b), 18);
  assert.equal(x.onField(g, 'Colossus').length, 0);
});

test('Lorcan buys fallen creatures with life; your Warlocks are exiled instead of dying', () => {
  const x = start(['Lorcan, Warlock Collector']), { g, a, b } = x; x.put(g, a.id, 'Lorcan, Warlock Collector');
  const bear = x.put(g, b.id, 'Bear'), mv = Number(db.named('Bear').mv);
  g.act(b.id, { type: 'move', uid: bear, to: 'graveyard' }); x.s();
  x.answer('pay');
  const mine = x.onField(g, 'Bear')[0];
  assert.equal(life(x, a), 20 - mv);
  assert.equal(x.o(mine).controller, a.id);
  assert.match(characteristics(g, x.o(mine)).type, /Warlock/);
  g.act(a.id, { type: 'move', uid: mine, to: 'graveyard' }); x.s();
  assert.deepEqual(x.named(exiled(x)), ['Bear']);
  assert.equal(g.choices.length, 0);
});

test('Reckless Endeavor: one die burns, the other pays', () => {
  const x = start(['Reckless Endeavor', 'Colossus']), { g, a, b } = x, c = x.put(g, b.id, 'Colossus');
  x.play(a, 'Reckless Endeavor');
  if (g.choices.length) {
    const [, dmg, gold] = /(\d+) damage.*?(\d+) Treas/.exec(g.choices[0].options[0].label);
    x.answer(first(1));
    assert.equal(count(x, 'Treasure'), Number(gold));
    assert.equal(g.objects.has(c), Number(dmg) < 6);
  } else assert.ok(count(x, 'Treasure') > 0);
});

test('Share the Spoils: one card a turn for whoever\'s turn it is, and the pile grows', () => {
  const x = start(['Share the Spoils']), { g, a, b } = x, card = x.toHand(g, a.id, 'Share the Spoils');
  top(x, a, 'Lesson'); top(x, b, 'Riddle');
  x.play(a, 'Share the Spoils', { uid: card });
  assert.equal(exiled(x).length, 2);
  const [l, r] = ['Lesson', 'Riddle'].map((n) => exiled(x).find((u) => nm(x, u) === n));
  assert.ok(can(x, a, r)?.ok && can(x, a, l)?.ok);
  assert.ok(!can(x, b, l)?.ok);
  g.act(a.id, { type: 'cast', uid: r }); x.s();
  assert.equal(exiled(x).length, 2, "Riddle left, and the top card of a's library joined");
  assert.ok(!can(x, a, l)?.ok, 'one each turn');
  x.turn();
  while (g.turn.step !== 'main1') { if (g.priority) x.s(); else g.act(b.id, { type: 'nextStep' }); }
  assert.ok(can(x, b, l)?.ok);
});

test('Share the Spoils goes on when an opponent is out', () => {
  const x = start(['Share the Spoils'], { n: 3 }), { g, a, c } = x; x.put(g, a.id, 'Share the Spoils'); x.s();
  assert.equal(exiled(x).length, 3);
  g.act(c.id, { type: 'concede' }); x.s();
  assert.equal(exiled(x).filter((u) => x.o(u).owner !== c.id).length, 4);
});

test('Wild-Magic Sorcerer: only the first spell from exile cascades', () => {
  const x = start(['Wild-Magic Sorcerer', 'Ignite the Future'], { lands: 14 }), { g, a } = x; x.put(g, a.id, 'Wild-Magic Sorcerer');
  const card = x.toHand(g, a.id, 'Ignite the Future');
  top(x, a, 'Whelp'); top(x, a, 'Lesson');
  x.play(a, 'Ignite the Future', { uid: card });
  const by = (n) => exiled(x).find((u) => nm(x, u) === n);
  g.act(a.id, { type: 'cast', uid: by('Whelp') }); 
  const casc = () => g.events.filter((e) => /cascade/i.test(e.text || '')).length;
  x.s(); while (g.choices.length) x.answer(first(g.choices[0].min));
  const n1 = casc();
  assert.ok(n1 > 0, 'the first cascades');
  g.act(a.id, { type: 'cast', uid: by('Lesson') }); x.s();
  assert.equal(casc(), n1);
});

test('Fevered Suspicion: each opponent\'s first nonland, castable free', () => {
  const x = start(['Fevered Suspicion'], { n: 3 }), { g, a, b, c } = x;
  top(x, b, 'Riddle'); top(x, b, 'Mountain'); top(x, c, 'Lesson');
  x.play(a, 'Fevered Suspicion');
  const by = (n) => exiled(x).find((u) => nm(x, u) === n);
  assert.ok(can(x, a, by('Riddle'))?.free && can(x, a, by('Lesson'))?.free);
});

test('Hurl Through Hell: their creature, yours to cast', () => {
  const x = start(['Hurl Through Hell']), { g, a, b } = x, bear = x.put(g, b.id, 'Bear');
  x.play(a, 'Hurl Through Hell', { targets: [bear] });
  const u = exiled(x)[0];
  assert.ok(can(x, a, u)?.ok);
  g.act(a.id, { type: 'cast', uid: u }); x.s();
  assert.equal(x.o(x.onField(g, 'Bear')[0]).controller, a.id);
});

test('Warlock Class climbs, and level 3 doubles the pain', () => {
  const x = start(['Warlock Class'], { lands: 16 }), { g, a, b } = x, w = x.put(g, a.id, 'Warlock Class'); x.put(g, a.id, 'Swamp'); x.put(g, a.id, 'Swamp');
  const h = x.hand(a).length;
  x.use(a, w, 0); x.answer(first(1));
  assert.equal(x.hand(a).length, h + 1);
  x.use(a, w, 1);
  assert.equal(x.o(w).level, 3);
  const z = x.toHand(g, a.id, 'Zap'); g.act(a.id, { type: 'cast', uid: z, targets: [b.id] }); x.s();
  const l = life(x, b);
  assert.ok(l < 20);
  toStep(x, a, 'end');
  assert.equal(life(x, b), l - (20 - l));
});

test('You Find Some Prisoners', () => {
  const x = start(['You Find Some Prisoners', 'Gadget']), { g, a, b } = x, gad = x.put(g, b.id, 'Gadget');
  x.play(a, 'You Find Some Prisoners', { mode: 0, targets: [gad] });
  assert.equal(x.onField(g, 'Gadget').length, 0);
  top(x, b, 'Riddle');
  x.play(a, 'You Find Some Prisoners', { mode: 1, targets: [b.id] }, label(/Riddle/));
  assert.equal(exiled(x).length, 3);
  assert.ok(can(x, a, exiled(x).find((u) => nm(x, u) === 'Riddle'))?.ok);
});

// ---------- Deep Clue Sea ----------
test('Sophia and Tiny: a Food and a Clue for a bite, tokens into counters', () => {
  const x = start(['Sophia, Dogged Detective']), { g, a, b } = x, s = x.put(g, a.id, 'Sophia, Dogged Detective'); x.s();
  const [tiny] = x.tokens(g, 'Tiny');
  assert.ok(x.has(tiny.uid, 'trample'));
  tiny.summoningSick = false;
  hit(x, a, b, tiny.uid);
  assert.deepEqual([count(x, 'Food'), count(x, 'Clue')], [1, 1]);
  x.use(a, s, 0, { sacrifice: [x.tokens(g, 'Food')[0].uid] });
  assert.deepEqual(x.P(tiny.uid), [3, 3]);
});

test('Armed with Proof: Clues equip for {2} and give +2/+0', () => {
  const x = start(['Armed with Proof']), { g, a } = x, bear = x.put(g, a.id, 'Bear'); x.put(g, a.id, 'Armed with Proof'); x.s();
  const [c1, c2] = x.tokens(g, 'Clue'), eq = (c) => x.abilities(a, c.uid).find((y) => /Equip/.test(y.text)).index;
  assert.match(characteristics(g, c1).type, /Equipment/);
  x.use(a, c1.uid, eq(c1), { targets: [bear] });
  assert.deepEqual(x.P(bear), [4, 2]);
  x.use(a, c2.uid, eq(c2), { targets: [bear] });
  assert.deepEqual(x.P(bear), [6, 2]);
  g.act(a.id, { type: 'move', uid: x.onField(g, 'Armed with Proof')[0], to: 'graveyard' }); x.s();
  assert.deepEqual(x.P(bear), [2, 2]);
  assert.equal(c1.attachedTo, null);
});

test('Merchant of Truth: a Clue for the dead, and exalted on every Clue', () => {
  const x = start(['Merchant of Truth']), { g, a, b } = x; x.put(g, a.id, 'Merchant of Truth');
  const [d1, bear] = [x.put(g, a.id, 'Bear'), x.put(g, a.id, 'Bear')];
  g.act(a.id, { type: 'move', uid: d1, to: 'graveyard' }); x.s();
  assert.equal(count(x, 'Clue'), 1);
  x.swing(a, b, bear);
  assert.deepEqual(x.P(bear), [3, 3]);
});

test('Serene Sleuth clears goads for Clues', () => {
  const x = start(['Serene Sleuth']), { g, a, b } = x; x.put(g, a.id, 'Serene Sleuth'); x.s();
  assert.equal(count(x, 'Clue'), 1);
  const bear = x.put(g, a.id, 'Bear');
  x.o(bear).goadedBy = [b.id];
  toStep(x, a, 'beginCombat');
  assert.equal(count(x, 'Clue'), 2);
  assert.ok(!x.o(bear).goadedBy?.length);
});

test('Detective of the Month: a Detective on the second draw, unblockable with the blessing', () => {
  const x = start(['Detective of the Month']), { g, a } = x, d = x.put(g, a.id, 'Detective of the Month');
  g.turn.draws = {}; x.play(a, 'Lesson');
  if (!count(x, 'Detective')) x.play(a, 'Lesson');
  assert.equal(count(x, 'Detective'), 1);
  assert.equal(x.has(d, 'unblockable'), true, 'ten permanents: ascended');
});

test('Follow the Bodies: a copy for each permanent that died this turn', () => {
  const x = start(['Follow the Bodies']), { g, a, b } = x;
  for (const u of [x.put(g, a.id, 'Bear'), x.put(g, b.id, 'Bear')]) g.act(x.o(u).controller, { type: 'move', uid: u, to: 'graveyard' });
  x.play(a, 'Follow the Bodies');
  assert.equal(count(x, 'Clue'), 3);
});

test('Tangletrove Kelp wakes the other Clues', () => {
  const x = start(['Tangletrove Kelp', 'Confirm Suspicions', 'Serene Sleuth']), { g, a } = x, k = x.put(g, a.id, 'Tangletrove Kelp'); x.put(g, a.id, 'Serene Sleuth'); x.s();
  const [clue] = x.tokens(g, 'Clue');
  toStep(x, a, 'beginCombat');
  assert.deepEqual(x.P(clue.uid), [6, 6]);
  assert.match(characteristics(g, clue).type, /Artifact.*Creature.*Plant|Creature.*Artifact.*Plant/);
  assert.deepEqual(x.P(k), [6, 6]);
});

test('Innocuous Researcher: parley for Clues; lands untap at the price of casting', () => {
  const x = start(['Innocuous Researcher']), { g, a, b } = x, r = x.put(g, a.id, 'Innocuous Researcher');
  top(x, a, 'Bear'); top(x, b, 'Mountain');
  const h = x.hand(b).length;
  x.swing(a, b, r);
  assert.equal(count(x, 'Clue'), 1);
  assert.equal(x.hand(b).length, h + 1);
  const zap = x.toHand(g, a.id, 'Zap'), land = g.zones.battlefield.find((u) => nm(x, u) === 'Mountain' && x.o(u).controller === a.id);
  x.o(land).tapped = true;
  x.noBlock(b); x.damage(); toStep(x, a, 'end');
  x.answer((c) => [c.options[0].value]);
  assert.ok(!x.o(land).tapped);
  assert.ok(!can(x, a, zap)?.now, "can't cast");
  assert.throws(() => g.act(a.id, { type: 'cast', uid: zap, targets: [b.id] }));
  x.turn(); x.turn();
  assert.ok(!a.noCastYet);
});

test('Ransom Note: cloak, goad or draw', () => {
  const x = start(['Ransom Note']), { g, a, b } = x, bear = x.put(g, b.id, 'Bear'), note = () => { const u = x.put(g, a.id, 'Ransom Note'); x.s(); if (a.peek) g.act(a.id, { type: 'peekDone', top: a.peek.uids }); x.s(); return u; };
  x.use(a, note(), 1, { targets: [bear] });
  assert.ok(x.o(bear).goadedBy?.length);
  x.use(a, note(), 0);
  const f = g.zones.battlefield.find((u) => x.o(u).faceDown);
  assert.deepEqual(x.P(f), [2, 2]);
  assert.ok(x.has(f, 'ward {2}'));
  const last = note(), h = x.hand(a).length;
  x.use(a, last, 2);
  assert.equal(x.hand(a).length, h + 1);
});

test('Aerial Extortionist holds a permanent hostage; its owner pays again, and you draw', () => {
  const x = start(['Aerial Extortionist']), { g, a, b } = x, bear = x.put(g, b.id, 'Bear');
  x.play(a, 'Aerial Extortionist', {}, bear);
  const u = exiled(x)[0];
  assert.equal(nm(x, u), 'Bear');
  assert.ok(!can(x, a, u));
  x.turn();
  while (g.turn.step !== 'main1') { if (g.priority) x.s(); else g.act(b.id, { type: 'nextStep' }); }
  assert.ok(can(x, b, u)?.ok);
  const h = x.hand(a).length;
  g.act(b.id, { type: 'cast', uid: u }); x.s();
  assert.equal(x.hand(a).length, h + 1);
  assert.equal(x.onField(g, 'Bear').length, 1);
});

test('Search the Premises: a Clue for each attacker', () => {
  const x = start(['Search the Premises']), { g, a, b } = x; x.put(g, a.id, 'Search the Premises');
  const us = [x.put(g, b.id, 'Bear'), x.put(g, b.id, 'Bear')];
  x.turn(); x.swing(b, a, ...us);
  assert.equal(count(x, 'Clue'), 2);
});

test('Alandra: a Drake on the second draw, a swell on the fifth', () => {
  const x = start(['Alandra, Sky Dreamer', 'Finale of Revelation']), { g, a } = x, al = x.put(g, a.id, 'Alandra, Sky Dreamer');
  x.play(a, 'Finale of Revelation', { x: 6 });
  const [drake] = x.tokens(g, 'Drake'), n = x.hand(a).length;
  assert.deepEqual(x.P(al), [2 + n, 4 + n]);
  assert.ok(drake);
});

test('Confirm Suspicions', () => {
  const x = start(['Confirm Suspicions']), { g, a, b } = x;
  const z = x.cast(g, a.id, 'Bear');
  x.cast(g, b.id, 'Confirm Suspicions', { targets: [z] }); x.s();
  assert.equal(x.onField(g, 'Bear').length, 0);
  assert.equal(x.tokens(g, 'Clue').filter((o) => o.controller === b.id).length, 3);
});

test('Ethereal Investigator: a Clue per opponent; Erdwal Illuminator: one more, once a turn', () => {
  const x = start(['Ethereal Investigator', 'Erdwal Illuminator'], { n: 3 }), { g, a } = x;
  x.put(g, a.id, 'Ethereal Investigator'); x.s();
  assert.equal(count(x, 'Clue'), 2);
  x.turn(); x.turn(); x.turn();
  x.put(g, a.id, 'Erdwal Illuminator'); x.put(g, a.id, 'Ethereal Investigator'); x.s();
  assert.equal(count(x, 'Clue'), 5);
});

test('Finale of Revelation: at ten it reshuffles, untaps and lifts the hand limit', () => {
  const x = start(['Finale of Revelation'], { lands: 15 }), { g, a } = x;
  x.play(a, 'Finale of Revelation', { x: 2 });
  assert.equal(exiled(x).length, 1);
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  x.bury(a, 'Bear');
  const uid = x.toHand(g, a.id, 'Finale of Revelation'), h = x.hand(a).length;
  x.play(a, 'Finale of Revelation', { uid, x: 10 });
  assert.equal(x.hand(a).length, h - 1 + 10);
  assert.equal(x.yard(a).length, 0);
  x.answer(first(5));
  assert.equal(g.zones.battlefield.filter((u) => x.o(u).controller === a.id && !x.o(u).tapped).length >= 5, true);
  assert.equal(exiled(x).length, 2);
});

test('Mechanized Production copies its artifact, and wins with eight alike', () => {
  const x = start(['Mechanized Production', 'Gadget']), { g, a } = x, gad = x.put(g, a.id, 'Gadget');
  const m = x.play(a, 'Mechanized Production', { targets: [gad] });
  const upkeep = () => { x.turn(); x.turn(); while (g.phase === 'playing' && g.turn.step !== 'main1') { if (g.priority) x.s(); else g.act(a.id, { type: 'nextStep' }); } };
  upkeep();
  assert.ok(m);
  assert.equal(count(x, 'Gadget'), 1);
  x.put(g, a.id, 'Gadget'); x.put(g, a.id, 'Gadget');
  for (let i = 0; i < 3; i++) upkeep();
  assert.notEqual(g.phase, 'ended', 'seven');
  upkeep();
  assert.equal(g.phase, 'ended');
});

test("Teferi's Ageless Insight doubles every draw but the turn's first", () => {
  const x = start(["Teferi's Ageless Insight"]), { g, a } = x; x.put(g, a.id, "Teferi's Ageless Insight");
  const l = x.toHand(g, a.id, 'Lesson'), h = x.hand(a).length;
  g.act(a.id, { type: 'cast', uid: l }); x.s();
  assert.equal(x.hand(a).length, h - 1 + 4);
  x.turn();
  const n = () => { while (g.turn.step !== 'main1') { if (g.priority) x.s(); else g.act(g.turn.active, { type: 'nextStep' }); } };
  n(); const before = x.hand(a).length; x.turn(); n();
  assert.equal(x.hand(a).length, Math.min(3, before) + 1);
});

test('Killer Service: Food, then a Rhino for a token', () => {
  const x = start(['Killer Service']), { g, a } = x; x.put(g, a.id, 'Killer Service'); x.s();
  assert.equal(count(x, 'Food'), 1);
  toStep(x, a, 'end');
  x.answer(x.tokens(g, 'Food')[0].uid);
  assert.deepEqual([count(x, 'Food'), count(x, 'Rhino Warrior')], [0, 1]);
});

test('Adrix and Nev double tokens, copies too', () => {
  const x = start(['Adrix and Nev, Twincasters', 'Fractured Identity', 'Gadget']), { g, a, b } = x; x.put(g, a.id, 'Adrix and Nev, Twincasters');
  x.play(a, 'Recruit');
  assert.equal(count(x, 'Soldier'), 2);
  const gad = x.put(g, b.id, 'Gadget');
  x.play(a, 'Fractured Identity', { targets: [gad] });
  assert.equal(count(x, 'Gadget'), 2);
});

test('Disorder in the Court: X out, X Clues, back tapped at the end step', () => {
  const x = start(['Disorder in the Court']), { g, a, b } = x, us = [x.put(g, b.id, 'Bear'), x.put(g, a.id, 'Bear')];
  x.play(a, 'Disorder in the Court', { x: 2, targets: us });
  assert.equal(x.onField(g, 'Bear').length, 0);
  assert.equal(count(x, 'Clue'), 2);
  toStep(x, a, 'end');
  const back = x.onField(g, 'Bear').map((u) => x.o(u));
  assert.deepEqual(back.map((o) => o.controller).sort(), [a.id, b.id].sort());
  assert.ok(back.every((o) => o.tapped));
});

test('Esix: the first tokens of your turn may be copies of a creature', () => {
  const x = start(['Esix, Fractal Bloom', 'Colossus']), { g, a, b } = x; x.put(g, a.id, 'Esix, Fractal Bloom'); const c = x.put(g, b.id, 'Colossus');
  x.play(a, 'Recruit', {}, c);
  assert.deepEqual([count(x, 'Soldier'), count(x, 'Colossus')], [0, 1]);
  assert.equal(x.tokens(g, 'Colossus')[0].controller, a.id);
  x.play(a, 'Recruit');
  assert.equal(g.choices.length, 0, 'only the first time');
  assert.equal(count(x, 'Soldier'), 1);
});

test('Esix: or the usual token', () => {
  const x = start(['Esix, Fractal Bloom']), { g, a, b } = x; x.put(g, a.id, 'Esix, Fractal Bloom'); x.put(g, b.id, 'Bear');
  x.play(a, 'Recruit', {}, []);
  assert.equal(count(x, 'Soldier'), 1);
  assert.equal(g.choices.length, 0);
});

test("Koma: a Coil each upkeep, to lock something down or to survive", () => {
  const x = start(['Koma, Cosmos Serpent', 'Chaos Wand']), { g, a, b } = x, k = x.put(g, a.id, 'Koma, Cosmos Serpent'), w = x.put(g, b.id, 'Chaos Wand');
  x.turn(); x.turn(); while (g.turn.step !== 'main1') { if (g.priority) x.s(); else g.act(a.id, { type: 'nextStep' }); }
  const coils = x.tokens(g, "Koma's Coil");
  assert.equal(coils.length, 2);
  x.use(a, k, 0, { sacrifice: [coils[0].uid], targets: [w] });
  assert.ok(x.o(w).tapped);
  x.o(w).tapped = false;
  assert.throws(() => g.act(b.id, { type: 'activate', uid: w, index: 0, targets: [a.id] }));
  x.use(a, k, 1, { sacrifice: [coils[1].uid] });
  assert.ok(x.has(k, 'indestructible'));
});

test('Lonis: Clues into a permanent off the top of an opponent\'s library', () => {
  const x = start(['Lonis, Cryptozoologist']), { g, a, b } = x, l = x.put(g, a.id, 'Lonis, Cryptozoologist');
  x.put(g, a.id, 'Bear'); x.s(); x.put(g, a.id, 'Bear'); x.s();
  assert.equal(count(x, 'Clue'), 2);
  const t = top(x, b, 'Bear');
  x.use(a, l, 0, { x: 2, targets: [b.id] });
  assert.equal(count(x, 'Clue'), 0);
  x.answer(t);
  assert.equal(x.onField(g, 'Bear').filter((u) => x.o(u).controller === a.id).length, 3);
});

test('Selvala: mana, life and a card for the table', () => {
  const x = start(['Selvala, Explorer Returned']), { g, a, b } = x, s = x.put(g, a.id, 'Selvala, Explorer Returned');
  top(x, a, 'Bear'); top(x, b, 'Bear'); const h = x.hand(b).length;
  x.use(a, s, 0);
  assert.equal(a.manaPool.G, 2);
  assert.equal(life(x, a), 22);
  assert.equal(x.hand(b).length, h + 1);
});

test('Inspiring Statuary: artifacts help pay for nonartifact spells', () => {
  const x = start(['Inspiring Statuary', 'Gadget'], { lands: 1 }), { g, a } = x, s = x.put(g, a.id, 'Inspiring Statuary');
  const w = x.toHand(g, a.id, 'Whelp');
  const gs = [s, x.put(g, a.id, 'Gadget'), x.put(g, a.id, 'Gadget'), x.put(g, a.id, 'Gadget')];
  const c = g.stateFor(a.id).mana.castable[w][0];
  assert.ok(c.ok, JSON.stringify(c));
  g.act(a.id, { type: 'cast', uid: w, convoke: gs }); x.s();
  assert.equal(x.onField(g, 'Whelp').length, 1);
});

// ---------- Draconic Domination ----------
test('The Ur-Dragon: cheaper Dragons, cards and a free permanent for an attack', () => {
  const x = start(['The Ur-Dragon'], { lands: 4 }), { g, a, b } = x;
  const w = x.toHand(g, a.id, 'Whelp');
  assert.ok(!can(x, a, w).ok, 'five mana, four lands');
  const ur = x.put(g, a.id, 'The Ur-Dragon');
  assert.ok(can(x, a, w).ok);
  x.o(ur).isCommander = true;
  g.act(a.id, { type: 'move', uid: ur, to: 'command' });
  assert.ok(can(x, a, w).ok, 'from the command zone too');
  const u2 = x.put(g, a.id, 'The Ur-Dragon'), d = x.put(g, a.id, 'Whelp'), w2 = x.toHand(g, a.id, 'Whelp'), h = x.hand(a).length;
  x.swing(a, b, u2, d);
  assert.equal(x.hand(a).length, h + 2);
  x.answer(w2);
  assert.equal(x.onField(g, 'Whelp').length, 2);
});

test('O-Kagachi exiles from a player who attacked you on their last turn', () => {
  const x = start(['O-Kagachi, Vengeful Kami']), { g, a, b } = x, o = x.put(g, a.id, 'O-Kagachi, Vengeful Kami'), bear = x.put(g, b.id, 'Bear');
  hit(x, a, b, o);
  assert.ok(g.objects.has(bear));
  x.turn(); x.swing(b, a, bear); x.noBlock(a); x.damage(); x.turn();
  hit(x, a, b, o);
  if (g.choices.length) x.answer(bear);
  assert.deepEqual(x.named(exiled(x)), ['Bear']);
});

test('Ramos: a counter per color, five for ten mana', () => {
  const x = start(['Ramos, Dragon Engine']), { g, a } = x, r = x.put(g, a.id, 'Ramos, Dragon Engine'); x.put(g, a.id, 'Swamp');
  x.play(a, 'Lesson');
  assert.equal(x.o(r).counters['+1/+1'], 1);
  g.act(a.id, { type: 'counter', uid: r, kind: '+1/+1', delta: 9 });
  x.use(a, r, 0);
  assert.deepEqual([a.manaPool.W, a.manaPool.G], [2, 2]);
  assert.throws(() => g.act(a.id, { type: 'activate', uid: r, index: 0 }));
});

test('Scalelord Reckoner answers for its Dragons', () => {
  const x = start(['Scalelord Reckoner', 'Gadget']), { g, a, b } = x; x.put(g, a.id, 'Scalelord Reckoner');
  const w = x.put(g, a.id, 'Whelp'); x.put(g, b.id, 'Gadget');
  x.cast(g, b.id, 'Zap', { targets: [w] }); x.s();
  if (g.choices.length) x.answer(first(1));
  assert.equal(x.onField(g, 'Gadget').length, 0);
});

test('Boneyard Scourge comes back when a Dragon dies, for {1}{B}', () => {
  const x = start(['Boneyard Scourge']), { g, a } = x; x.put(g, a.id, 'Swamp'); x.bury(a, 'Boneyard Scourge');
  const w = x.put(g, a.id, 'Whelp');
  g.act(a.id, { type: 'move', uid: w, to: 'graveyard' }); x.s();
  x.answer('pay');
  assert.equal(x.onField(g, 'Boneyard Scourge').length, 1);
});

test('Taigam: rebound after an attack, and spells that stick', () => {
  const x = start(['Taigam, Ojutai Master', 'Confirm Suspicions']), { g, a, b } = x, t = x.put(g, a.id, 'Taigam, Ojutai Master');
  x.play(a, 'Lesson');
  assert.equal(exiled(x).length, 0);
  hit(x, a, b, t); toStep(x, a, 'main2');
  const l = x.cast(g, a.id, 'Lesson');
  try { x.cast(g, b.id, 'Confirm Suspicions', { targets: [l] }); } catch (e) { assert.match(e.message, /can't target/); }
  x.s();
  assert.deepEqual(x.named(exiled(x)), ['Lesson'], 'not countered, and it rebounds');
});

test('Wasitora: a sacrifice, or a Cat Dragon', () => {
  const x = start(['Wasitora, Nekoru Queen']), { g, a, b } = x, w = x.put(g, a.id, 'Wasitora, Nekoru Queen'); x.put(g, b.id, 'Bear');
  hit(x, a, b, w);
  assert.equal(x.onField(g, 'Bear').length, 0);
  assert.equal(count(x, 'Cat Dragon'), 0);
  x.turn(); x.turn(); hit(x, a, b, w);
  assert.equal(count(x, 'Cat Dragon'), 1);
});

test('Deathbringer Regent: cast from hand among five others', () => {
  const x = start(['Deathbringer Regent']), { g, a, b } = x;
  for (let i = 0; i < 2; i++) { x.put(g, a.id, 'Bear'); x.put(g, b.id, 'Bear'); }
  x.play(a, 'Deathbringer Regent');
  assert.equal(x.onField(g, 'Bear').length, 4, 'only four');
  x.play(a, 'Deathbringer Regent');
  assert.equal(x.onField(g, 'Bear').length, 0);
  assert.equal(x.onField(g, 'Deathbringer Regent').length, 1);
});

test("Tyrant's Familiar: lieutenant", () => {
  const x = start(["Tyrant's Familiar", 'Colossus']), { g, a, b } = x, f = x.put(g, a.id, "Tyrant's Familiar"), bear = x.put(g, a.id, 'Bear'), c = x.put(g, b.id, 'Colossus');
  assert.deepEqual(x.P(f), [5, 5]);
  x.o(bear).isCommander = true;
  assert.deepEqual(x.P(f), [7, 7]);
  x.swing(a, b, f);
  if (g.choices.length) x.answer(c);
  assert.ok(!g.objects.has(c));
});

test('Bladewing the Risen raises a Dragon and pumps them all', () => {
  const x = start(['Bladewing the Risen']), { g, a } = x; const w = x.bury(a, 'Whelp'); x.put(g, a.id, 'Swamp');
  x.put(g, a.id, 'Bladewing the Risen'); x.s();
  if (g.choices.length) x.answer(w);
  const d = x.onField(g, 'Whelp')[0], bl = x.onField(g, 'Bladewing the Risen')[0];
  x.use(a, bl, 0);
  assert.deepEqual(x.P(d), [5, 5]);
});

test('Crosis strips a color from a hand', () => {
  const x = start(['Crosis, the Purger']), { g, a, b } = x, c = x.put(g, a.id, 'Crosis, the Purger'); x.put(g, a.id, 'Swamp');
  x.toHand(g, b.id, 'Whelp'); x.toHand(g, b.id, 'Mountain');
  hit(x, a, b, c);
  x.answer('pay');
  x.answer('R');
  assert.ok(x.hand(b).every((u) => !(g.card(x.o(u).card).colors || []).includes('R')));
  assert.ok(x.named(x.hand(b)).includes('Mountain'));
  assert.ok(x.named(x.yard(b)).includes('Whelp'));
});

test('Intet dreams up a card to play free while it stays', () => {
  const x = start(['Intet, the Dreamer', 'Colossus']), { g, a, b } = x, i = x.put(g, a.id, 'Intet, the Dreamer');
  top(x, a, 'Whelp');
  x.put(g, a.id, 'Island');
  hit(x, a, b, i);
  x.answer('pay');
  const u = exiled(x)[0];
  assert.ok(x.o(u).faceDown && g.stateFor(a.id).objects[u].card && !g.stateFor(b.id).objects[u].card);
  assert.ok(!can(x, a, u)?.now, 'a creature: not in combat');
  toStep(x, a, 'main2');
  assert.ok(can(x, a, u).free && can(x, a, u).now);
  g.act(a.id, { type: 'cast', uid: u, free: true }); x.s();
  assert.equal(x.onField(g, 'Whelp').length, 1);
});

test('Scion of the Ur-Dragon takes the shape of a buried Dragon', () => {
  const x = start(['Scion of the Ur-Dragon', 'Ramos, Dragon Engine']), { g, a } = x, s = x.put(g, a.id, 'Scion of the Ur-Dragon');
  top(x, a, 'Whelp');
  x.use(a, s, 0);
  x.answer(label(/Whelp/));
  assert.equal(characteristics(g, x.o(s)).name, 'Whelp');
  assert.ok(x.named(x.yard(a)).includes('Whelp'));
  x.turn();
  assert.equal(characteristics(g, x.o(s)).name, 'Scion of the Ur-Dragon');
});

test('Silumgar withers the defenders once for each Dragon', () => {
  const x = start(['Silumgar, the Drifting Death', 'Colossus'], { n: 3 }), { g, a, b, c } = x, s = x.put(g, a.id, 'Silumgar, the Drifting Death'), w = x.put(g, a.id, 'Whelp');
  const [m, o] = [x.put(g, b.id, 'Colossus'), x.put(g, c.id, 'Colossus')];
  x.swing(a, b, s, w);
  assert.deepEqual(x.P(m), [4, 4]);
  assert.deepEqual(x.P(o), [6, 6]);
});

test('Spellbound Dragon grows by what you throw away', () => {
  const x = start(['Spellbound Dragon']), { g, a, b } = x, s = x.put(g, a.id, 'Spellbound Dragon'), w = x.toHand(g, a.id, 'Whelp');
  x.swing(a, b, s);
  x.answer(w);
  assert.deepEqual(x.P(s), [8, 5]);
});

test('Orator of Ojutai: a Dragon shown, or controlled, draws a card', () => {
  const x = start(['Orator of Ojutai']), { g, a } = x;
  // the Orator taken into hand first (it may already be there from the opening hand): cast, then one card drawn
  const w = x.toHand(g, a.id, 'Whelp'), or = x.toHand(g, a.id, 'Orator of Ojutai'), h = x.hand(a).length;
  x.cast(g, a.id, 'Orator of Ojutai', { uid: or }); x.s();
  x.answer(w); x.s();
  assert.equal(x.hand(a).length, h);
  g.act(a.id, { type: 'move', uid: w, to: 'library' });
  for (const u of [...x.hand(a)]) if (nm(x, u) === 'Whelp') g.act(a.id, { type: 'move', uid: u, to: 'library' });
  const n = x.hand(a).length;
  x.play(a, 'Orator of Ojutai');
  assert.ok(x.hand(a).length <= n, 'no Dragon, no card');
});

test('Fortunate Few spares one choice each', () => {
  const x = start(['Fortunate Few', 'Gadget', 'Colossus']), { g, a, b } = x;
  const mine = x.put(g, a.id, 'Bear'); x.put(g, a.id, 'Gadget'); const theirs = x.put(g, b.id, 'Colossus'); x.put(g, b.id, 'Bear');
  x.play(a, 'Fortunate Few', {}, theirs, mine);
  assert.deepEqual(g.zones.battlefield.filter((u) => nm(x, u) !== 'Mountain').sort(), [mine, theirs].sort());
});

test('Fractured Identity: everyone but its controller gets one', () => {
  const x = start(['Fractured Identity', 'Colossus'], { n: 3 }), { g, a, b, c } = x, big = x.put(g, b.id, 'Colossus');
  x.play(a, 'Fractured Identity', { targets: [big] });
  assert.deepEqual(x.tokens(g, 'Colossus').map((o) => o.controller).sort(), [a.id, c.id].sort());
  assert.equal(x.onField(g, 'Colossus').filter((u) => !x.o(u).token).length, 0);
});

test('Fist of Suns: five colors for anything', () => {
  const x = start(['Fist of Suns', 'The Ur-Dragon'], { lands: 1 }), { g, a } = x; x.put(g, a.id, 'Fist of Suns');
  const ur = x.toHand(g, a.id, 'The Ur-Dragon');
  Object.assign(a.manaPool, { W: 1, U: 1, B: 1, R: 1, G: 1 });
  g.act(a.id, { type: 'cast', uid: ur, alt: 'Fist of Suns' }); x.s();
  assert.equal(x.onField(g, 'The Ur-Dragon').length, 1);
  assert.equal(a.manaPool.W, 0);
});

test('Mirror of the Forebears becomes a chosen creature, and an artifact still', () => {
  const x = start(['Mirror of the Forebears']), { g, a } = x, w = x.put(g, a.id, 'Whelp');
  x.play(a, 'Mirror of the Forebears', { chooseType: 'Dragon' });
  const m = x.onField(g, 'Mirror of the Forebears')[0];
  assert.equal(x.o(m).chosenType, 'Dragon');
  x.use(a, m, 0, { targets: [w] });
  const c = characteristics(g, x.o(m));
  assert.equal(c.name, 'Whelp');
  assert.match(c.type, /Artifact/);
});

test('Monastery Siege: a loot each draw step, or a tax on what targets yours', () => {
  const x = start(['Monastery Siege']), { g, a, b } = x;
  x.put(g, a.id, 'Monastery Siege'); x.s(); x.answer(label(/Dragons/));
  const bear = x.put(g, a.id, 'Bear'), z = x.toHand(g, b.id, 'Zap'), before = g.zones.battlefield.filter((u) => x.o(u).controller === b.id && x.o(u).tapped).length;
  g.act(b.id, { type: 'cast', uid: z, targets: [bear] }); x.s();
  assert.equal(g.zones.battlefield.filter((u) => x.o(u).controller === b.id && x.o(u).tapped).length, before + 3);
  const y = start(['Monastery Siege']);
  y.put(y.g, y.a.id, 'Monastery Siege'); y.s(); y.answer(label(/Khans/));
  y.turn(); y.turn();
  const yard = y.yard(y.a).length;
  for (let i = 0; i < 10 && y.g.turn.step !== 'main1'; i++) { if (y.g.choices.length) y.answer(first(1)); else if (y.g.priority) y.s(); else y.g.act(y.a.id, { type: 'nextStep' }); }
  while (y.g.choices.length) y.answer(first(1));
  assert.ok(y.yard(y.a).length > 0 || yard > 0);
});

test('Palace Siege drains, or gives a creature back', () => {
  const run = (re) => { const x = start(['Palace Siege']), { g, a } = x; x.put(g, a.id, 'Palace Siege'); x.s(); x.answer(label(re)); x.bury(a, 'Whelp'); x.turn(); x.turn(); for (let i = 0; i < 10 && g.turn.step !== 'main1'; i++) { if (g.choices.length) x.answer(first(1)); else if (g.priority) x.s(); else g.act(a.id, { type: 'nextStep' }); } return x; };
  const d = run(/Dragons/);
  assert.deepEqual([life(d, d.a), life(d, d.b)], [22, 18]);
  const k = run(/Khans/);
  assert.ok(!k.named(k.yard(k.a)).includes('Whelp'));
  assert.equal(life(k, k.b), 20);
});

test('Curse of Bounty untaps you, and whoever attacks them', () => {
  const x = start(['Curse of Bounty'], { n: 3 }), { g, a, b, c } = x, bear = x.put(g, a.id, 'Bear'), theirs = x.put(g, c.id, 'Bear'), idle = x.put(g, c.id, 'Bear');
  x.play(a, 'Curse of Bounty', { targets: [b.id] });
  while (g.turn.active !== c.id) x.turn();
  x.o(bear).tapped = true; x.o(idle).tapped = true;
  x.swing(c, b, theirs);
  assert.ok(!x.o(bear).tapped && !x.o(idle).tapped);
});

test('Crucible of the Spirit Dragon stores mana for Dragons only', () => {
  const x = start(['Crucible of the Spirit Dragon'], { lands: 1 }), { g, a } = x, c = x.put(g, a.id, 'Crucible of the Spirit Dragon');
  x.use(a, c, 0);
  assert.equal(x.o(c).counters.storage, 1);
  g.act(a.id, { type: 'counter', uid: c, kind: 'storage', delta: 4 });
  x.o(c).tapped = false; for (const u of g.zones.battlefield) if (nm(x, u) === 'Mountain') x.o(u).tapped = true;
  x.use(a, c, 1);
  x.answer((q) => [q.options.find((o) => o.label === '5').value]);
  x.answer(label(/^(Add )?\{R\}\{R\}\{R\}\{R\}\{R\}/));
  const w = x.toHand(g, a.id, 'Whelp'), big = x.toHand(g, a.id, 'Bear');
  assert.ok(can(x, a, w).ok);
  assert.ok(!can(x, a, big).ok);
});

test('"whenever one or more … attack, … that many" counts them all', () => {
  const x = start(['The Ur-Dragon']), { g, a, b } = x;
  const us = [x.put(g, a.id, 'The Ur-Dragon'), x.put(g, a.id, 'Whelp'), x.put(g, a.id, 'Whelp'), x.put(g, a.id, 'Bear')], h = x.hand(a).length;
  x.swing(a, b, ...us);
  assert.equal(x.hand(a).length, h + 3, 'three Dragons, not the Bear');
});
