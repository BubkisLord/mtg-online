// Cards that finish library decks and more of the most-played Commander cards (cards/scripts-widen.js,
// game/effects-widen.js), with their real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { activatedOf } from '../server/game/triggers.js';
import { moveObject } from '../server/game/zones.js';

const REAL = [
  ["Vaultborn Tyrant","{5}{G}{G}","Creature — Dinosaur","Trample\nWhenever this creature or another creature you control with power 4 or greater enters, you gain 3 life and draw a card.\nWhen this creature dies, if it's not a token, create a token that's a copy of it, except it's an artifact in addition to its other types.","6/6",["Trample"]],
  ["Hydra Broodmaster","{4}{G}{G}","Creature — Hydra","{X}{X}{G}: Monstrosity X. (If this creature isn't monstrous, put X +1/+1 counters on it and it becomes monstrous.)\nWhen this creature becomes monstrous, create X X/X green Hydra creature tokens.","7/7",["Monstrosity"]],
  ["Warren Soultrader","{2}{B}","Creature — Zombie Goblin Wizard","Pay 1 life, Sacrifice another creature: Create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")","3/3",["Treasure"]],
  ["Lazotep Quarry","","Land — Desert","{T}: Add {C}.\n{T}, Sacrifice a creature: Add one mana of any color.\n{X}{2}, {T}, Sacrifice a Desert: Exile target creature card with mana value X from your graveyard. Create a token that's a copy of it, except it's a 4/4 black Zombie. Activate only as a sorcery.","",[]],
  ["Pantlaza, Sun-Favored","{2}{R}{G}{W}","Legendary Creature — Dinosaur","Whenever Pantlaza or another Dinosaur you control enters, you may discover X, where X is that creature's toughness. Do this only once each turn. (Exile cards from the top of your library until you exile a nonland card with that mana value or less. Cast it without paying its mana cost or put it into your hand. Put the rest on the bottom in a random order.)","4/4",["Discover"]],
  ["Wilhelt, the Rotcleaver","{2}{U}{B}","Legendary Creature — Zombie Warrior","Whenever another Zombie you control dies, if it didn't have decayed, create a 2/2 black Zombie creature token with decayed. (It can't block. When it attacks, sacrifice it at end of combat.)\nAt the beginning of your end step, you may sacrifice a Zombie. If you do, draw a card.","3/3",[]],
  ["Kotori, Pilot Prodigy","{1}{W}{U}","Legendary Creature — Moonfolk Pilot","Vehicles you control have crew 2.\nAt the beginning of combat on your turn, target artifact creature you control gains lifelink and vigilance until end of turn.","2/4",[]],
  ["Felothar, Dawn of the Abzan","{W}{B}{G}","Legendary Creature — Human Warrior","Trample\nWhenever Felothar enters or attacks, you may sacrifice a nonland permanent. When you do, put a +1/+1 counter on each creature you control.","3/3",["Trample"]],
  ["Ellivere of the Wild Court","{2}{G}{W}","Legendary Creature — Human Knight","Whenever Ellivere enters or attacks, create a Virtuous Role token attached to another target creature you control. (If you control another Role on it, put that one into the graveyard. Enchanted creature gets +1/+1 for each enchantment you control.)\nWhenever an enchanted creature you control deals combat damage to a player, draw a card.","4/4",["Role token"]],
  ["Sam, Loyal Attendant","{1}{G}{W}","Legendary Creature — Halfling Peasant","Partner with Frodo, Adventurous Hobbit (When this creature enters, target player may put Frodo into their hand from their library, then shuffle.)\nAt the beginning of combat on your turn, create a Food token. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")\nActivated abilities of Foods you control cost {1} less to activate.","2/4",["Partner with","Food","Partner"]],
  ["Sefris of the Hidden Ways","{W}{U}{B}","Legendary Creature — Human Wizard","Whenever one or more creature cards are put into your graveyard from anywhere, venture into the dungeon. This ability triggers only once each turn. (To venture into the dungeon, enter the first room or advance to the next room.)\nCreate Undead — Whenever you complete a dungeon, return target creature card from your graveyard to the battlefield.","2/3",["Venture into the dungeon"]],
  ["Winter, Cynical Opportunist","{2}{B}{G}","Legendary Creature — Human Warlock","Deathtouch\nWhenever Winter attacks, mill three cards.\nDelirium — At the beginning of your end step, you may exile any number of cards from your graveyard with four or more card types among them. If you do, put a permanent card from among them onto the battlefield with a finality counter on it.","2/5",["Deathtouch","Delirium","Mill"]],
  ["Ranar the Ever-Watchful","{2}{W}{U}","Legendary Creature — Spirit Warrior","Flying, vigilance\nThe first card you foretell each turn costs {0} to foretell.\nWhenever one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield, create a 1/1 white Spirit creature token with flying.","2/3",["Flying","Vigilance"]],
  ["Edgar Markov","{3}{R}{W}{B}","Legendary Creature — Vampire Knight","Eminence — Whenever you cast another Vampire spell, if Edgar is in the command zone or on the battlefield, create a 1/1 black Vampire creature token.\nFirst strike, haste\nWhenever Edgar attacks, put a +1/+1 counter on each Vampire you control.","4/4",["First strike","Haste","Eminence"]],
  ["Inalla, Archmage Ritualist","{2}{U}{B}{R}","Legendary Creature — Human Wizard","Eminence — Whenever another nontoken Wizard you control enters, if Inalla is in the command zone or on the battlefield, you may pay {1}. If you do, create a token that's a copy of that Wizard. The token gains haste. Exile it at the beginning of the next end step.\nTap five untapped Wizards you control: Target player loses 7 life.","4/5",["Eminence"]],
  ["Silent Hallcreeper","{1}{U}","Enchantment Creature — Horror","This creature can't be blocked.\nWhenever this creature deals combat damage to a player, choose one that hasn't been chosen —\n• Put two +1/+1 counters on this creature.\n• Draw a card.\n• This creature becomes a copy of another target creature you control.","1/1",[]],
  ["Shardmage's Rescue","{W}","Enchantment — Aura","Flash\nEnchant creature you control\nAs long as this Aura entered this turn, enchanted creature has hexproof.\nEnchanted creature gets +1/+1.","",["Enchant","Flash"]],
  ["Lost in the Maze","{X}{U}{U}","Enchantment","Flash\nWhen this enchantment enters, tap X target creatures. Put a stun counter on each of those creatures you don't control. (If a permanent with a stun counter would become untapped, remove one from it instead.)\nTapped creatures you control have hexproof.","",["Flash"]],
  ["Pawpatch Recruit","{G}","Creature — Rabbit Warrior","Offspring {2} (You may pay an additional {2} as you cast this spell. If you do, when this creature enters, create a 1/1 token copy of it.)\nTrample\nWhenever a creature you control becomes the target of a spell or ability an opponent controls, put a +1/+1 counter on target creature you control other than that creature.","2/1",["Offspring","Trample"]],
  ["Starfield Shepherd","{3}{W}{W}","Creature — Angel","Flying\nWhen this creature enters, search your library for a basic Plains card or a creature card with mana value 1 or less, reveal it, put it into your hand, then shuffle.\nWarp {1}{W} (You may cast this card from your hand for its warp cost. Exile this creature at the beginning of the next end step, then you may cast it from exile on a later turn.)","3/2",["Flying","Warp"]],
  ["Lightstall Inquisitor","{W}","Creature — Angel Wizard","Vigilance\nWhen this creature enters, each opponent exiles a card from their hand and may play that card for as long as it remains exiled. Each spell cast this way costs {1} more to cast. Each land played this way enters tapped.","2/1",["Vigilance"]],
  ["Vrondiss, Rage of Ancients","{3}{R}{G}","Legendary Creature — Dragon Barbarian","Enrage — Whenever Vrondiss is dealt damage, you may create a 5/4 red and green Dragon Spirit creature token with \"When this token deals damage, sacrifice it.\"\nWhenever you roll one or more dice, you may have Vrondiss deal 1 damage to itself.","5/4",["Enrage"]],
  ["Galea, Kindler of Hope","{1}{G}{W}{U}","Legendary Creature — Elf Knight","Vigilance\nYou may look at the top card of your library any time.\nYou may cast Aura and Equipment spells from the top of your library. When you cast an Equipment spell this way, it gains \"When this Equipment enters, attach it to target creature you control.\"","4/4",["Vigilance"]],
  ["Gift of Immortality","{2}{W}","Enchantment — Aura","Enchant creature\nWhen enchanted creature dies, return that card to the battlefield under its owner's control. Return this card to the battlefield attached to that creature at the beginning of the next end step.","",["Enchant"]],
  ["Venom, Eddie Brock","{4}{B}{B}","Legendary Creature — Symbiote Villain","Menace (This creature can't be blocked except by two or more creatures.)\nWhenever another creature dies, put a +1/+1 counter on Venom. If that creature was a Villain, draw a card.","6/4",["Menace"]],
  ["Mechanical Mobster","{3}","Artifact Creature — Human Robot Villain","When this creature enters, exile up to one target card from a graveyard. Target creature you control connives. (Draw a card, then discard a card. If you discarded a nonland card, put a +1/+1 counter on that creature.)","2/1",["Connive"]],
  ["Venom, Evil Unleashed","{4}{B}","Legendary Creature — Symbiote Villain","Deathtouch\n{2}{B}, Exile this card from your graveyard: Put two +1/+1 counters on target creature. It gains deathtouch until end of turn. Activate only as a sorcery.","4/5",["Deathtouch"]],
  ["Scorpion, Seething Striker","{3}{B}","Legendary Creature — Scorpion Human Villain","Deathtouch\nAt the beginning of your end step, if a creature died this turn, target creature you control connives. (Draw a card, then discard a card. If you discarded a nonland card, put a +1/+1 counter on that creature.)","3/3",["Connive","Deathtouch"]],
  ["Silence","{W}","Instant","Your opponents can't cast spells this turn.","",[]],
  ["Cabal Ritual","{1}{B}","Instant","Add {B}{B}{B}.\nThreshold — Add {B}{B}{B}{B}{B} instead if there are seven or more cards in your graveyard.","",["Threshold"]],
  ["Simian Spirit Guide","{2}{R}","Creature — Ape Spirit","Exile this card from your hand: Add {R}.","2/2",[]],
  ["Pyroblast","{R}","Instant","Choose one —\n• Counter target spell if it's blue.\n• Destroy target permanent if it's blue.","",[]],
  ["Chord of Calling","{X}{G}{G}{G}","Instant","Convoke (Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature's color.)\nSearch your library for a creature card with mana value X or less, put it onto the battlefield, then shuffle.","",["Convoke"]],
  ["Green Sun's Zenith","{X}{G}","Sorcery","Search your library for a green creature card with mana value X or less, put it onto the battlefield, then shuffle. Shuffle Green Sun's Zenith into its owner's library.","",[]],
  ["Finale of Devastation","{X}{G}{G}","Sorcery","Search your library and/or graveyard for a creature card with mana value X or less and put it onto the battlefield. If you search your library this way, shuffle. If X is 10 or more, creatures you control get +X/+X and gain haste until end of turn.","",[]],
  ["Exquisite Blood","{4}{B}","Enchantment","Whenever an opponent loses life, you gain that much life.","",[]],
  ["Blazemire Verge","","Land","{T}: Add {B}.\n{T}: Add {R}. Activate only if you control a Swamp or a Mountain.","",[]],
  ["Bleachbone Verge","","Land","{T}: Add {B}.\n{T}: Add {W}. Activate only if you control a Plains or a Swamp.","",[]],
  ["Floodfarm Verge","","Land","{T}: Add {W}.\n{T}: Add {U}. Activate only if you control a Plains or an Island.","",[]],
  ["Gloomlake Verge","","Land","{T}: Add {U}.\n{T}: Add {B}. Activate only if you control an Island or a Swamp.","",[]],
  ["Hushwood Verge","","Land","{T}: Add {G}.\n{T}: Add {W}. Activate only if you control a Forest or a Plains.","",[]],
  ["Riverpyre Verge","","Land","{T}: Add {R}.\n{T}: Add {U}. Activate only if you control an Island or a Mountain.","",[]],
  ["Sunbillow Verge","","Land","{T}: Add {W}.\n{T}: Add {R}. Activate only if you control a Mountain or a Plains.","",[]],
  ["Thornspire Verge","","Land","{T}: Add {R}.\n{T}: Add {G}. Activate only if you control a Mountain or a Forest.","",[]],
  ["Wastewood Verge","","Land","{T}: Add {G}.\n{T}: Add {B}. Activate only if you control a Swamp or a Forest.","",[]],
  ["Willowrush Verge","","Land","{T}: Add {U}.\n{T}: Add {G}. Activate only if you control a Forest or an Island.","",[]],
  ["Emergence Zone","","Land","{T}: Add {C}.\n{1}, {T}, Sacrifice this land: You may cast spells this turn as though they had flash.","",[]],
  ["Thassa's Oracle","{U}{U}","Creature — Merfolk Wizard","When this creature enters, look at the top X cards of your library, where X is your devotion to blue. Put up to one of them on top of your library and the rest on the bottom of your library in a random order. If X is greater than or equal to the number of cards in your library, you win the game. (Each {U} in the mana costs of permanents you control counts toward your devotion to blue.)","1/3",[]],
  ["Laboratory Maniac","{2}{U}","Creature — Human Wizard","If you would draw a card while your library has no cards in it, you win the game instead.","2/2",[]],
  ["Entish Restoration","{2}{G}","Instant","Sacrifice a land. Search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle. If you control a creature with power 4 or greater, instead search your library for up to three basic land cards, put them onto the battlefield tapped, then shuffle.","",[]],
  ["Displacer Kitten","{3}{U}","Creature — Cat Beast","Avoidance — Whenever you cast a noncreature spell, exile up to one target nonland permanent you control, then return that card to the battlefield under its owner's control.","2/2",["Avoidance"]],
  ["Sword of Feast and Famine","{3}","Artifact — Equipment","Equipped creature gets +2/+2 and has protection from black and from green.\nWhenever equipped creature deals combat damage to a player, that player discards a card and you untap all lands you control.\nEquip {2}","",["Equip"]],
  ["Maze of Ith","","Land","{T}: Untap target attacking creature. Prevent all combat damage that would be dealt to and dealt by that creature this turn.","",[]],
  ["Goblin Anarchomancer","{R}{G}","Creature — Goblin Shaman","Each spell you cast that's red or green costs {1} less to cast.","2/2",[]],
  ["Thespian's Stage","","Land","{T}: Add {C}.\n{2}, {T}: This land becomes a copy of target land, except it has this ability.","",[]],
  ["Urza's Incubator","{3}","Artifact","As this artifact enters, choose a creature type.\nCreature spells of the chosen type cost {2} less to cast.","",[]],
  ["Syr Konrad, the Grim","{3}{B}{B}","Legendary Creature — Human Knight","Whenever another creature dies, or a creature card is put into a graveyard from anywhere other than the battlefield, or a creature card leaves your graveyard, Syr Konrad deals 1 damage to each opponent.\n{1}{B}: Each player mills a card. (They each put the top card of their library into their graveyard.)","5/4",["Mill"]],
  ["Terror of the Peaks","{3}{R}{R}","Creature — Dragon","Flying\nSpells your opponents cast that target this creature cost an additional 3 life to cast.\nWhenever another creature you control enters, this creature deals damage equal to that creature's power to any target.","5/4",["Flying"]],
  ["Wishclaw Talisman","{1}{B}","Artifact","This artifact enters with three wish counters on it.\n{1}, {T}, Remove a wish counter from this artifact: Search your library for a card, put it into your hand, then shuffle. An opponent gains control of this artifact. Activate only during your turn.","",[]],
  ["Ragavan, Nimble Pilferer","{R}","Legendary Creature — Monkey Pirate","Whenever Ragavan deals combat damage to a player, create a Treasure token and exile the top card of that player's library. Until end of turn, you may cast that card.\nDash {1}{R} (You may cast this spell for its dash cost. If you do, it gains haste, and it's returned from the battlefield to its owner's hand at the beginning of the next end step.)","2/1",["Treasure","Dash"]],
  ["The Great Henge","{7}{G}{G}","Legendary Artifact","This spell costs {X} less to cast, where X is the greatest power among creatures you control.\n{T}: Add {G}{G}. You gain 2 life.\nWhenever a nontoken creature you control enters, put a +1/+1 counter on it and draw a card.","",[]],
  ["The Reaver Cleaver","{2}{R}","Legendary Artifact — Equipment","Equipped creature gets +1/+1 and has trample and \"Whenever this creature deals combat damage to a player or planeswalker, create that many Treasure tokens.\"\nEquip {3}","",["Treasure","Equip"]],
  ["Three Tree City","","Legendary Land","As Three Tree City enters, choose a creature type.\n{T}: Add {C}.\n{2}, {T}: Choose a color. Add an amount of mana of that color equal to the number of creatures you control of the chosen type.","",[]],
  ["Mistrise Village","","Land","This land enters tapped unless you control a Mountain or a Forest.\n{T}: Add {U}.\n{U}, {T}: The next spell you cast this turn can't be countered.","",[]],
  ["The Ozolith","{1}","Legendary Artifact","Whenever a creature you control leaves the battlefield, if it had counters on it, put those counters on The Ozolith.\nAt the beginning of combat on your turn, if The Ozolith has counters on it, you may move all counters from The Ozolith onto target creature.","",[]],
  ["Hexing Squelcher","{1}{R}","Creature — Goblin Sorcerer","This spell can't be countered.\nWard—Pay 2 life.\nSpells you control can't be countered.\nOther creatures you control have \"Ward—Pay 2 life.\"","2/2",["Ward"]],
  ["Clever Concealment","{2}{W}{W}","Instant","Convoke (Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature's color.)\nAny number of target nonland permanents you control phase out. (Treat them and anything attached to them as though they don't exist until your next turn.)","",["Convoke"]],
  ["Chrome Mox","{0}","Artifact","Imprint — When this artifact enters, you may exile a nonartifact, nonland card from your hand.\n{T}: Add one mana of any of the exiled card's colors.","",["Imprint"]],
  ["Necropotence","{B}{B}{B}","Enchantment","Skip your draw step.\nWhenever you discard a card, exile that card from your graveyard.\nPay 1 life: Exile the top card of your library face down. Put that card into your hand at the beginning of your next end step.","",[]],
  ["Sylvan Library","{1}{G}","Enchantment","At the beginning of your draw step, you may draw two additional cards. If you do, choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library.","",[]],
  ["Underworld Breach","{1}{R}","Enchantment","Each nonland card in your graveyard has escape. The escape cost is equal to the card's mana cost plus exile three other cards from your graveyard. (You may cast cards from your graveyard for their escape cost.)\nAt the beginning of the end step, sacrifice this enchantment.","",[]],
  ["Blasphemous Edict","{3}{B}{B}","Sorcery","You may pay {B} rather than pay this spell's mana cost if there are thirteen or more creatures on the battlefield.\nEach player sacrifices thirteen creatures of their choice.","",[]],
  ["Liquimetal Torque","{2}","Artifact","{T}: Add {C}.\n{T}: Target nonland permanent becomes an artifact in addition to its other types until end of turn.","",[]],
  ["Fanatic of Rhonas","{1}{G}","Creature — Snake Druid","{T}: Add {G}.\nFerocious — {T}: Add {G}{G}{G}{G}. Activate only if you control a creature with power 4 or greater.\nEternalize {2}{G}{G} ({2}{G}{G}, Exile this card from your graveyard: Create a token that's a copy of it, except it's a 4/4 black Zombie Snake Druid with no mana cost. Eternalize only as a sorcery.)","1/4",["Ferocious","Eternalize"]],
];
const db = dbWith([...REAL,
  ['Rainbow', '', 'Land', '{T}: Add one mana of any color.'], ['Bear', '{R}', 'Creature — Bear', '', '2/2'], ['Giant', '{4}{R}', 'Creature — Giant', '', '5/5'],
  ['Bolt', '{R}', 'Instant', 'Bolt deals 3 damage to any target.'], ['Study', '{R}', 'Sorcery', 'Draw two cards.'], ['Rock', '{1}', 'Artifact', '{T}: Add {C}.'],
  ['Blue Bird', '{U}', 'Creature — Bird', '', '1/1'], ['Elf Mite', '{G}', 'Creature — Elf', '', '1/1'], ['Zed', '{B}', 'Creature — Zombie', '', '2/2'], ['Vamp', '{B}', 'Creature — Vampire', '', '2/2'],
  ['Mage', '{U}', 'Creature — Wizard', '', '1/1'], ['Rex', '{3}{G}', 'Creature — Dinosaur', '', '4/3'], ['Tank', '{2}', 'Artifact — Vehicle', 'Crew 4 (Tap any number of creatures you control with total power 4 or more: This Vehicle becomes an artifact creature until end of turn.)', '4/4', ['Crew']],
  ['Golem', '{2}', 'Artifact Creature — Golem', '', '3/3'], ['Blade', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+1.\nEquip {1}', null, ['Equip']], ['Aegis', '{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.', null, ['Enchant']],
  ['Goon', '{B}', 'Creature — Human Villain', '', '1/1'], ['Forest Test', '', 'Basic Land — Forest', '({T}: Add {G}.)'], ['Plains', '', 'Basic Land — Plains', '({T}: Add {W}.)'], ['Swamp Test', '', 'Land — Swamp', '({T}: Add {B}.)'],
  ['Augury', '{1}{U}', 'Sorcery', 'Draw two cards.\nForetell {U} (During your turn, you may pay {2} and exile this card from your hand face down. Cast it on a later turn for its foretell cost.)', null, ['Foretell']],
  ['Nope', '{U}', 'Instant', 'Counter target spell.'], ['Bulk', '{R}', 'Sorcery', 'Put two +1/+1 counters on target creature.'], ['Leech', '{B}', 'Sorcery', 'Target player loses 3 life.'], ['Oops', '{R}', 'Sorcery', 'Discard a card.'],
]);
const plus = (o) => o.counters?.['+1/+1'] || 0;
function start(names, { lands = 8, n = 2 } = {}) {
  const t = table({ ...Object.fromEntries(names.map((x) => [x, 4])), Bear: 4, Bolt: 4, Rainbow: 60 }, db), x = t.playing(n), { g } = x;
  for (const p of g.players) for (let i = 0; i < lands; i++) t.put(g, p.id, 'Rainbow');
  const s = () => { for (let i = 0; i < 8; i++) { t.resolveAll(g); if (g.choices.length || !g.zones.stack.length) return; } };
  s();
  const o = (u) => g.objects.get(u);
  const me = { ...t, ...x, s, o, mine: (p, z) => g.zones.byPlayer[p.id][z], ch: (u) => characteristics(g, o(u)), plus: (u) => plus(o(u)),
    on(p, name) { const u = t.put(g, p.id, name); s(); return u; },
    dead(p, name) { g.act(p.id, { type: 'move', uid: t.toHand(g, p.id, name), to: 'graveyard', free: true }); s(); return g.zones.byPlayer[p.id].graveyard.at(-1); },
    play(p, name, extra) { t.cast(g, p.id, name, extra); s(); },
    say(...values) { const c = g.choices[0]; assert.ok(c, `a question for ${values}`); g.act(c.pid, { type: 'choose', id: c.id, values: values.map((v) => c.options.find((q) => q.value === v || q.label === v)?.value ?? v) }); s(); return c; },
    attack(p, uids, at, blocks = []) {
      for (let i = 0; i < 6 && g.turn.step !== 'attackers'; i++) { g.act(p.id, { type: 'nextStep', to: 'attackers' }); s(); }
      for (const uid of uids) g.act(p.id, { type: 'attack', uid, target: at.id });
      g.act(p.id, { type: 'declareAttackers' }); s();
      me.blocks = [at, blocks];
    },
    // the declared blocks, then on to the end of combat
    hit() {
      const [at, blocks] = me.blocks;
      for (let i = 0; i < 30 && !['endCombat', 'main2'].includes(g.turn.step) && !g.choices.length; i++) {
        if (g.turn.step === 'blockers' && !g.combat?.blocksDone?.includes(at.id)) { for (const [uid, attacker] of blocks) g.act(at.id, { type: 'block', uid, attacker }); g.act(at.id, { type: 'declareBlockers' }); } else if (!g.priority) g.act(g.turn.active, { type: 'nextStep' });
        s();
      }
    },
    fight(p, uids, at, blocks) { me.attack(p, uids, at, blocks); me.hit(); } };
  return me;
}


const idx = (x, u, re) => activatedOf(x.g, x.o(u)).findIndex((a) => re.test(a.text));
// activate the ability of `u` whose text fits
const use = (x, p, u, re, extra = {}) => { const index = idx(x, u, re); assert.ok(index >= 0, `ability ${re}`); x.g.act(p.id, { type: 'activate', uid: u, index, ...extra }); x.s(); };
const life = (x, p) => x.g.playerById(p.id).life;
const toks = (x, name) => x.g.zones.battlefield.map((u) => x.o(u)).filter((o) => o.token && x.ch(o.uid).name === name);
const field = (x, p, name) => x.g.zones.battlefield.filter((u) => x.o(u).controller === p.id && x.ch(u).name === name);
const kill = (x, p, u) => { x.g.act(p.id, { type: 'move', uid: u, to: 'graveyard' }); x.s(); };
const names = (x, p, z) => x.mine(p, z).map((u) => x.g.cardName(x.o(u)));
// down to seven cards, so the turn can end
const shrink = (x) => { const p = x.g.turn.active; while (x.g.turn.step === 'cleanup' && !x.g.choices.length && x.g.zones.byPlayer[p].hand.length > 7) x.g.act(p, { type: 'move', uid: x.g.zones.byPlayer[p].hand[0], to: 'graveyard' }); };
const step = (x, to) => { for (let i = 0; i < 40 && ![to, ...(to === 'end' ? ['cleanup'] : [])].includes(x.g.turn.step) && !x.g.choices.length; i++) { if (!x.g.priority) x.g.act(x.g.turn.active, { type: 'nextStep' }); x.s(); } };
const nextTurn = (x) => { const n = x.g.turn.number; for (let i = 0; i < 60 && x.g.turn.number === n; i++) { shrink(x); if (x.g.choices.length) { const c = x.g.choices[0]; x.g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, c.min).map((v) => v.value) }); } else if (!x.g.priority) x.g.act(x.g.turn.active, { type: 'endTurn' }); x.s(); } };
const inCommand = (x, p, name) => { const o = x.o(x.toHand(x.g, p.id, name)); o.isCommander = true; o.commanderId = o.uid; const { obj } = moveObject(x.g, o, 'command', { by: null }); obj.isCommander = true; x.s(); return obj.uid; };
const pool = (x, p) => Object.fromEntries(Object.entries(x.g.playerById(p.id).manaPool).filter(([, n]) => n > 0));
const stops = (x, fn, re) => assert.throws(fn, (e) => re.test(e.message));

test('every one of them runs fully', () => { for (const [n] of REAL) assert.equal(scriptStatus(db.named(n)), 'full', n); });

// ---- cards that finish a library deck
test('Vaultborn Tyrant: greets big creatures; a copy that is an artifact, once', () => {
  const x = start(['Vaultborn Tyrant', 'Giant']), { a } = x, n = life(x, a), h = x.mine(a, 'hand').length;
  const t = x.on(a, 'Vaultborn Tyrant'); assert.equal(life(x, a), n + 3); assert.equal(x.mine(a, 'hand').length, h + 1);
  x.on(a, 'Giant'); assert.equal(life(x, a), n + 6); x.on(a, 'Bear'); assert.equal(life(x, a), n + 6);
  kill(x, a, t);
  const [c] = toks(x, 'Vaultborn Tyrant'); assert.ok(c); assert.match(x.ch(c.uid).type, /Artifact/); assert.equal(life(x, a), n + 9, 'the copy enters too');
  kill(x, a, c.uid); assert.equal(toks(x, 'Vaultborn Tyrant').length, 0, 'a token makes no more');
});
test('Hydra Broodmaster: X Hydras of X/X', () => {
  const x = start(['Hydra Broodmaster']), { a } = x, h = x.on(a, 'Hydra Broodmaster');
  use(x, a, h, /Monstrosity/, { x: 3 });
  assert.equal(x.plus(h), 3); const t = toks(x, 'Hydra'); assert.equal(t.length, 3); assert.deepEqual([x.ch(t[0].uid).power, x.ch(t[0].uid).toughness], [3, 3]);
});
test('Warren Soultrader: a life and another creature for a Treasure', () => {
  const x = start(['Warren Soultrader']), { a } = x, w = x.on(a, 'Warren Soultrader'), b = x.on(a, 'Bear'), n = life(x, a);
  stops(x, () => use(x, a, w, /Treasure/, { sacrifice: w }), /sacrifice/);
  use(x, a, w, /Treasure/, { sacrifice: b }); assert.equal(life(x, a), n - 1); assert.equal(toks(x, 'Treasure').length, 1); assert.ok(!x.g.zones.battlefield.includes(b));
});
test('Lazotep Quarry: a 4/4 black Zombie copy, X set by the card', () => {
  const x = start(['Lazotep Quarry', 'Giant', 'Vaultborn Tyrant']), { a } = x, q = x.on(a, 'Lazotep Quarry'), dead = x.dead(a, 'Giant');
  use(x, a, q, /Exile target/, { sacrifice: q, targets: [dead], x: 0 });
  const [t] = toks(x, 'Giant'); assert.ok(t); const c = x.ch(t.uid); assert.deepEqual([c.power, c.toughness], [4, 4]); assert.match(c.type, /Zombie/); assert.doesNotMatch(c.type, /Giant/); assert.deepEqual(c.colors, ['B']);
  assert.equal(names(x, a, 'graveyard').includes('Giant'), false); assert.equal(x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.o(u).tapped).length, 7, '{X}{2} with X = 5');
});
test('Pantlaza: discover the toughness, once each turn', () => {
  const x = start(['Pantlaza, Sun-Favored', 'Rex']), { a } = x;
  x.on(a, 'Pantlaza, Sun-Favored'); assert.match(x.g.choices[0].prompt, /discover 4/); x.say('no');
  x.on(a, 'Rex'); assert.match(x.g.choices[0].prompt, /discover 3/); x.say('yes'); while (x.g.choices.length) x.say(x.g.choices[0].options.at(-1).value);
  x.on(a, 'Rex'); assert.equal(x.g.choices.length, 0, 'done this turn');
});
test('Wilhelt: Zombies without decayed come back as decayed tokens', () => {
  const x = start(['Wilhelt, the Rotcleaver', 'Zed']), { a } = x; x.on(a, 'Wilhelt, the Rotcleaver'); const z = x.on(a, 'Zed');
  kill(x, a, z); const [t] = toks(x, 'Zombie'); assert.ok(t); assert.ok(x.ch(t.uid).keywords.has('decayed'));
  kill(x, a, t.uid); assert.equal(toks(x, 'Zombie').length, 0);
  const z2 = x.on(a, 'Zed'), h = x.mine(a, 'hand').length; step(x, 'end'); x.say(z2); assert.equal(x.mine(a, 'hand').length, h + 1);
});
test('Kotori: Vehicles have crew 2; an artifact creature gains lifelink and vigilance', () => {
  const x = start(['Kotori, Pilot Prodigy', 'Tank', 'Golem']), { a } = x, v = x.on(a, 'Tank'), g = x.on(a, 'Golem'), b = x.on(a, 'Bear');
  x.on(a, 'Kotori, Pilot Prodigy'); use(x, a, v, /[Cc]rew 2/, { crew: [b] }); assert.ok(x.ch(v).creature);
  step(x, 'beginCombat'); if (x.g.choices.length) x.say(g);
  assert.ok(x.ch(g).keywords.has('lifelink') && x.ch(g).keywords.has('vigilance'));
});
test('Felothar: a nonland permanent for a counter on each creature', () => {
  const x = start(['Felothar, Dawn of the Abzan', 'Rock']), { a } = x, r = x.on(a, 'Rock'), b = x.on(a, 'Bear'), f = x.on(a, 'Felothar, Dawn of the Abzan');
  assert.ok(!x.g.choices[0].options.some((q) => q.label === 'Rainbow')); x.say(r); assert.deepEqual([x.plus(b), x.plus(f)], [1, 1]);
  x.attack(a, [f], x.b); x.say(); assert.equal(x.plus(f), 1, 'none given');
});
test('Ellivere: enchanted creatures draw', () => {
  const x = start(['Ellivere of the Wild Court', 'Aegis']), { a, b } = x, c = x.on(a, 'Bear'), d = x.on(a, 'Bear');
  x.on(a, 'Ellivere of the Wild Court'); x.say(c); assert.ok(x.ch(c).power > 2);
  const h = x.mine(a, 'hand').length; x.fight(a, [c, d], b); assert.equal(x.mine(a, 'hand').length, h + 1, 'only the enchanted one');
});
test('Sam: Foods cost {1} less', () => {
  const x = start(['Sam, Loyal Attendant'], { lands: 1 }), { a } = x; x.on(a, 'Sam, Loyal Attendant'); step(x, 'beginCombat');
  const [f] = toks(x, 'Food'), n = life(x, a); use(x, a, f.uid, /./); assert.equal(life(x, a), n + 3, '{2} for one land');
});
test('Sefris: one venture each turn for creature cards', () => {
  const x = start(['Sefris of the Hidden Ways', 'Study']), { a } = x; x.on(a, 'Sefris of the Hidden Ways');
  x.dead(a, 'Study'); assert.equal(x.g.choices.length, 0); x.dead(a, 'Bear'); assert.match(x.g.choices[0].prompt, /ungeon/); while (x.g.choices.length) x.say(...x.g.choices[0].options.slice(0, Math.max(1, x.g.choices[0].min)).map((v) => v.value));
  { const pk = x.g.playerById(a.id).peek; if (pk) x.g.act(a.id, { type: 'peekDone', top: pk.uids || pk.cards }); x.s(); }
  x.dead(a, 'Bear'); assert.equal(x.g.choices.length, 0);
});
test('Winter: four card types exiled, one permanent back with a finality counter', () => {
  const x = start(['Winter, Cynical Opportunist', 'Rock', 'Study', 'Giant']), { a } = x; x.on(a, 'Winter, Cynical Opportunist');
  const cards = ['Rock', 'Study', 'Giant', 'Bolt'].map((n) => x.dead(a, n)); step(x, 'end');
  assert.equal(x.g.zones.stack.length + x.g.choices.length > 0, true, 'artifact, sorcery, creature, instant');
  x.say(...cards.slice(0, 2)); assert.match(x.g.choices[0].prompt, /fewer/); x.say(...cards); x.say('Giant');
  const [g] = field(x, a, 'Giant'); assert.equal(x.o(g).counters.finality, 1); assert.equal(x.mine(a, 'graveyard').length, 0);
});
test('Ranar: the first foretell is free, and exiling makes a Spirit', () => {
  const x = start(['Ranar the Ever-Watchful', 'Augury'], { lands: 2 }), { a } = x; x.on(a, 'Ranar the Ever-Watchful');
  const f = () => { const u = x.toHand(x.g, a.id, 'Augury'); use(x, a, u, /oretell/); };
  const spent = () => x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.o(u).tapped).length;
  f(); assert.equal(spent(), 0); assert.equal(toks(x, 'Spirit').length, 1); f(); assert.equal(spent(), 2); assert.equal(toks(x, 'Spirit').length, 2);
});
test('Edgar Markov: Vampires from the command zone too', () => {
  const x = start(['Edgar Markov', 'Vamp']), { a } = x; inCommand(x, a, 'Edgar Markov');
  x.play(a, 'Bear'); assert.equal(toks(x, 'Vampire').length, 0); x.play(a, 'Vamp'); assert.equal(toks(x, 'Vampire').length, 1);
  const e = x.on(a, 'Edgar Markov'); x.play(a, 'Vamp'); assert.equal(toks(x, 'Vampire').length, 3, 'both copies of him'); x.attack(a, [e], x.b); assert.equal(x.plus(e), 1);
});
test('Edgar Markov: not from the graveyard or the hand', () => {
  const x = start(['Edgar Markov', 'Vamp']), { a } = x; x.dead(a, 'Edgar Markov'); x.play(a, 'Vamp'); assert.equal(toks(x, 'Vampire').length, 0);
});
test('Inalla: {1} for a hasty copy of a nontoken Wizard, exiled at the end', () => {
  const x = start(['Inalla, Archmage Ritualist', 'Mage']), { a } = x; inCommand(x, a, 'Inalla, Archmage Ritualist');
  x.on(a, 'Mage'); x.say('pay'); const [t] = toks(x, 'Mage'); assert.ok(t); assert.ok(x.ch(t.uid).keywords.has('haste')); assert.equal(x.g.choices.length, 0, 'the token doesn’t trigger it');
  step(x, 'end'); assert.equal(toks(x, 'Mage').length, 0);
});
test('Silent Hallcreeper: each choice once', () => {
  const x = start(['Silent Hallcreeper', 'Giant']), { a, b } = x, h = x.on(a, 'Silent Hallcreeper'), g = x.on(a, 'Giant');
  x.fight(a, [h], b); assert.equal(x.g.choices[0].options.length, 3); x.say(x.g.choices[0].options[0].value); assert.equal(x.plus(h), 2);
  nextTurn(x); nextTurn(x); x.fight(a, [h], b); assert.equal(x.g.choices[0].options.length, 2); x.say(x.g.choices[0].options[1].value); if (x.g.choices.length) x.say(g);
  assert.equal(x.ch(h).name, 'Giant');
});
test('Shardmage’s Rescue: hexproof only the turn it enters', () => {
  const x = start(["Shardmage's Rescue"]), { a } = x, b = x.on(a, 'Bear'); x.play(a, "Shardmage's Rescue", { targets: [b] });
  assert.equal(x.ch(b).power, 3); assert.ok(x.ch(b).keywords.has('hexproof')); nextTurn(x); assert.ok(!x.ch(b).keywords.has('hexproof')); assert.equal(x.ch(b).power, 3);
});
test('Lost in the Maze: taps X creatures, stuns theirs, shields your tapped ones', () => {
  const x = start(['Lost in the Maze']), { a, b } = x, m = x.on(a, 'Bear'), t = x.on(b, 'Bear'); x.on(b, 'Bear');
  x.play(a, 'Lost in the Maze', { x: 2 }); x.say(m, t);
  assert.ok(x.o(m).tapped && x.o(t).tapped); assert.equal(x.o(m).counters.stun, undefined); assert.equal(x.o(t).counters.stun, 1);
  assert.ok(x.ch(m).keywords.has('hexproof')); assert.ok(!x.ch(t).keywords.has('hexproof'));
});
test('Pawpatch Recruit: another creature grows when one is targeted', () => {
  const x = start(['Pawpatch Recruit', 'Giant']), { a, b } = x, r = x.on(a, 'Pawpatch Recruit'), g = x.on(a, 'Giant');
  x.play(b, 'Bolt', { targets: [g] }); if (x.g.choices.length) { assert.ok(!x.g.choices[0].options.some((v) => v.value === g)); x.say(r); } assert.equal(x.plus(r), 1); assert.equal(x.plus(g), 0);
  x.play(a, 'Pawpatch Recruit', { kicked: 1 }); assert.equal(toks(x, 'Pawpatch Recruit').length, 1);
});
test('Starfield Shepherd: a basic Plains or a small creature', () => {
  const x = start(['Starfield Shepherd', 'Plains', 'Forest Test', 'Giant', 'Elf Mite']), { a } = x; x.on(a, 'Starfield Shepherd');
  const o = x.g.choices[0].options.map((v) => v.label); assert.ok(o.includes('Plains') && o.includes('Elf Mite')); assert.ok(!o.includes('Giant') && !o.includes('Forest Test'));
  const h = x.mine(a, 'hand').length; x.say('Elf Mite'); assert.equal(x.mine(a, 'hand').length, h + 1); assert.ok(names(x, a, 'hand').includes('Elf Mite'));
});
test('Lightstall Inquisitor: they may play the exiled card, for more', () => {
  const x = start(['Lightstall Inquisitor', 'Rock']), { a, b } = x, land = x.toHand(x.g, b.id, 'Rainbow'), rock = x.toHand(x.g, b.id, 'Rock');
  x.on(a, 'Lightstall Inquisitor'); assert.equal(x.g.choices[0].pid, b.id); x.say(rock);
  x.on(a, 'Lightstall Inquisitor'); x.say(land); nextTurn(x);
  const ex = x.g.zones.exile.filter((u) => x.o(u).owner === b.id), r = ex.find((u) => x.g.cardName(x.o(u)) === 'Rock'), l = ex.find((u) => u !== r);
  step(x, 'main1'); assert.equal(castableFor(x.g, b.id)[r][0].cost, '{2}'); x.g.act(b.id, { type: 'cast', uid: r }); x.s(); assert.equal(field(x, b, 'Rock').length, 1);
  const was = new Set(field(x, b, 'Rainbow')); x.g.act(b.id, { type: 'move', uid: l, to: 'battlefield', play: true }); x.s(); assert.ok(x.o(field(x, b, 'Rainbow').find((u) => !was.has(u))).tapped);
});
test('Vrondiss: a Dragon Spirit when hurt, gone once it deals damage', () => {
  const x = start(['Vrondiss, Rage of Ancients']), { a, b } = x, v = x.on(a, 'Vrondiss, Rage of Ancients');
  x.play(b, 'Bolt', { targets: [v] }); x.say('yes'); const [t] = toks(x, 'Dragon Spirit'); assert.ok(t); t.summoningSick = false;
  x.fight(a, [t.uid], b); assert.equal(toks(x, 'Dragon Spirit').length, 0); assert.equal(life(x, b), 15);
});
test('Galea: Equipment from the top of the library attaches itself', () => {
  const x = start(['Galea, Kindler of Hope', 'Blade']), { a } = x, g = x.on(a, 'Galea, Kindler of Hope');
  const put = (n) => { const u = x.toHand(x.g, a.id, n); x.g.act(a.id, { type: 'move', uid: u, to: 'library', index: 0 }); x.s(); return x.mine(a, 'library')[0]; };
  assert.equal(castableFor(x.g, a.id)[put('Bear')], undefined); x.g.act(a.id, { type: 'cast', uid: put('Blade') }); x.s(); if (x.g.choices.length) x.say(g);
  const [e] = field(x, a, 'Blade'); assert.equal(x.o(e).attachedTo, g); x.play(a, 'Blade'); assert.equal(field(x, a, 'Blade').filter((u) => x.o(u).attachedTo).length, 1, 'not one from the hand');
});
test('Gift of Immortality: the creature now, the Aura at the end step', () => {
  const x = start(['Gift of Immortality']), { a } = x, b = x.on(a, 'Bear'); x.play(a, 'Gift of Immortality', { targets: [b] }); kill(x, a, b);
  const [n] = field(x, a, 'Bear'); assert.ok(n); assert.equal(field(x, a, 'Gift of Immortality').length, 0); step(x, 'end');
  const [g] = field(x, a, 'Gift of Immortality'); assert.equal(x.o(g).attachedTo, n); kill(x, a, n); assert.equal(field(x, a, 'Bear').length, 1, 'again');
});
test('Venom, Eddie Brock: grows, and draws for a Villain', () => {
  const x = start(['Venom, Eddie Brock', 'Goon']), { a } = x, v = x.on(a, 'Venom, Eddie Brock'), b = x.on(a, 'Bear'), g = x.on(a, 'Goon'), h = x.mine(a, 'hand').length;
  kill(x, a, b); assert.equal(x.plus(v), 1); assert.equal(x.mine(a, 'hand').length, h); kill(x, a, g); assert.equal(x.plus(v), 2); assert.equal(x.mine(a, 'hand').length, h + 1);
});
test('Mechanical Mobster: exiles a card, and a creature connives', () => {
  const x = start(['Mechanical Mobster', 'Giant']), { a, b } = x, c = x.on(a, 'Bear'), dead = x.dead(b, 'Bolt'); const g = x.toHand(x.g, a.id, 'Giant'); x.on(a, 'Mechanical Mobster'); x.say(c, dead);
  assert.equal(x.mine(b, 'graveyard').length, 0); x.say(g); assert.equal(x.plus(c), 1);
});
test('Venom, Evil Unleashed from the graveyard', () => {
  const x = start(['Venom, Evil Unleashed']), { a } = x, c = x.on(a, 'Bear'), v = x.dead(a, 'Venom, Evil Unleashed'); use(x, a, v, /counters/, { targets: [c] });
  assert.equal(x.plus(c), 2); assert.ok(x.ch(c).keywords.has('deathtouch')); assert.equal(x.mine(a, 'graveyard').length, 0);
});
test('Scorpion connives only when a creature died', () => {
  for (const died of [false, true]) {
    const x = start(['Scorpion, Seething Striker']), { a } = x; x.on(a, 'Scorpion, Seething Striker'); if (died) kill(x, a, x.on(a, 'Bear'));
    const h = x.mine(a, 'hand').length; step(x, 'end'); assert.equal(x.g.choices.length, died ? 1 : 0); assert.equal(x.mine(a, 'hand').length, h + (died ? 1 : 0));
  }
});

// ---- the most-played Commander cards
test('Silence: opponents can’t cast this turn', () => {
  const x = start(['Silence']), { a, b } = x; x.play(a, 'Silence'); stops(x, () => x.play(b, 'Bolt', { targets: [a.id] }), /Silence/); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, b), 17);
  nextTurn(x); x.play(b, 'Bolt', { targets: [a.id] }); assert.equal(life(x, a), 17);
});
test('Cabal Ritual: three, or five with threshold', () => {
  const x = start(['Cabal Ritual', 'Study']), { a } = x; x.play(a, 'Cabal Ritual'); assert.equal(pool(x, a).B, 3);
  for (let i = 0; i < 4; i++) x.dead(a, 'Bear'); for (let i = 0; i < 3; i++) x.dead(a, 'Study'); const b = pool(x, a).B; x.play(a, 'Cabal Ritual', { pay: [] }); assert.equal(pool(x, a).B, b - 2 + 5);
});
test('Simian Spirit Guide: {R} from the hand', () => {
  const x = start(['Simian Spirit Guide'], { lands: 0 }), { a } = x, u = x.toHand(x.g, a.id, 'Simian Spirit Guide'); use(x, a, u, /Add/); assert.deepEqual(pool(x, a), { R: 1 });
  assert.ok(x.g.zones.exile.some((v) => x.g.cardName(x.o(v)) === 'Simian Spirit Guide')); assert.ok(!x.mine(a, 'hand').includes(u));
});
test('Pyroblast: only what is blue', () => {
  const x = start(['Pyroblast', 'Blue Bird']), { a, b } = x, r = x.on(b, 'Bear'), u = x.on(b, 'Blue Bird');
  for (const [t, gone] of [[r, false], [u, true]]) { x.play(a, 'Pyroblast', { modes: [1], targets: [t] }); assert.equal(!x.g.zones.battlefield.includes(t), gone); }
  const sp = x.toHand(x.g, a.id, 'Blue Bird'); x.g.act(a.id, { type: 'cast', uid: sp }); x.play(b, 'Pyroblast', { modes: [0], targets: [x.g.zones.stack.at(-1)] }); assert.equal(field(x, a, 'Blue Bird').length, 0);
});
test('Chord of Calling and Green Sun’s Zenith find up to X', () => {
  const x = start(['Chord of Calling', "Green Sun's Zenith", 'Elf Mite', 'Giant', 'Rex']), { a } = x;
  x.play(a, 'Chord of Calling', { x: 1 }); let o = x.g.choices[0].options.map((v) => v.label); assert.ok(o.includes('Bear') && !o.includes('Rex')); x.say('Bear'); assert.equal(field(x, a, 'Bear').length, 1);
  x.play(a, "Green Sun's Zenith", { x: 1 }); o = x.g.choices[0].options.map((v) => v.label); assert.ok(o.includes('Elf Mite') && !o.includes('Bear')); x.say('Elf Mite'); assert.equal(field(x, a, 'Elf Mite').length, 1);
  assert.ok(!names(x, a, 'graveyard').includes("Green Sun's Zenith")); assert.ok(names(x, a, 'library').includes("Green Sun's Zenith"));
});
test('Finale of Devastation: library or graveyard, and the big finish at 10', () => {
  const x = start(['Finale of Devastation', 'Giant'], { lands: 12 }), { a } = x, dead = x.dead(a, 'Giant'), b = x.on(a, 'Bear');
  x.play(a, 'Finale of Devastation', { x: 10 }); assert.ok(x.g.choices[0].options.length > 1); x.say(dead); const [g] = field(x, a, 'Giant');
  assert.equal(x.ch(g).power, 15); assert.equal(x.ch(b).power, 12); assert.ok(x.ch(g).keywords.has('haste'));
});
test('Exquisite Blood: what they lose, you gain', () => {
  const x = start(['Exquisite Blood', 'Leech']), { a, b } = x; x.on(a, 'Exquisite Blood'); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(life(x, a), 23); x.play(a, 'Leech', { targets: [b.id] }); assert.equal(life(x, a), 26);
  x.play(b, 'Bolt', { targets: [a.id] }); assert.equal(life(x, a), 23);
});
test('Blazemire Verge: red with a Swamp or a Mountain', () => {
  const x = start(['Blazemire Verge', 'Swamp Test'], { lands: 0 }), { a } = x, v = x.on(a, 'Blazemire Verge'); const c = () => manaAbilitiesOf(x.g, x.o(v)).flatMap((q) => q.choices.flat()).join('');
  assert.equal(c(), 'B'); x.on(a, 'Swamp Test'); assert.equal(c(), 'BR');
});
test('the other Verges: their second colour needs either land', () => {
  const BASIC = { Plains: 'Plains', Forest: 'Forest Test', Swamp: 'Swamp Test' };
  for (const [name, , , text] of REAL.filter(([n]) => / Verge$/.test(n))) {
    const [, one, two, , l1, l2] = /Add \{(.)\}\.\n\{T\}: Add \{(.)\}\. (Activate only if you control an? (\w+) or an? (\w+))/.exec(text), x = start([name, 'Plains', 'Forest Test', 'Swamp Test'], { lands: 0 }), { a } = x, v = x.on(a, name);
    const c = () => manaAbilitiesOf(x.g, x.o(v)).flatMap((q) => q.choices.flat()).join(''); assert.equal(c(), one, name);
    for (const l of [l1, l2].filter((q) => BASIC[q])) { const u = x.on(a, BASIC[l]); assert.equal(c(), one + two, `${name} with ${l}`); kill(x, a, u); }
  }
});
test('Emergence Zone: sorceries at any time this turn', () => {
  const x = start(['Emergence Zone', 'Study']), { a, b } = x; const z = x.on(b, 'Emergence Zone'); stops(x, () => x.play(b, 'Study'), /turn/);
  use(x, b, z, /flash/); const h = x.mine(b, 'hand').length; x.play(b, 'Study'); assert.equal(x.mine(b, 'hand').length, h + 2); x.play(b, 'Bear'); assert.equal(field(x, b, 'Bear').length, 1); assert.ok(a);
});
test('Thassa’s Oracle: looks at devotion, and wins on an empty library', () => {
  const x = start(["Thassa's Oracle"]), { a } = x, top = x.mine(a, 'library').slice(0, 2); x.on(a, "Thassa's Oracle"); const c = x.g.choices[0]; assert.equal(c.max, 1); assert.equal(c.options.length, 2);
  const now = c.options.map((o) => o.value); x.say(now[1]); assert.equal(x.mine(a, 'library')[0], now[1]); assert.equal(x.mine(a, 'library').at(-1), now[0]); assert.ok(top);
  const keep = x.toHand(x.g, a.id, "Thassa's Oracle"); for (const u of [...x.mine(a, 'library')]) moveObject(x.g, x.o(u), 'exile', { by: null, quiet: true });
  x.g.act(a.id, { type: 'move', uid: keep, to: 'battlefield', free: true }); x.s(); assert.equal(x.g.winner ?? x.g.over?.winner ?? (x.g.playerById(x.b.id).lost && a.id), a.id);
});
test('Laboratory Maniac: an empty library wins', () => {
  const x = start(['Laboratory Maniac', 'Study']), { a, b } = x; x.on(a, 'Laboratory Maniac'); const s = x.toHand(x.g, a.id, 'Study'); for (const u of [...x.mine(a, 'library')]) moveObject(x.g, x.o(u), 'exile', { by: null, quiet: true });
  x.play(a, 'Study', { uid: s }); assert.ok(x.g.playerById(b.id).lost); assert.ok(!x.g.playerById(a.id).lost);
});
test('Entish Restoration: two basics, or three with power 4', () => {
  for (const [big, n] of [[false, 2], [true, 3]]) {
    const x = start(['Entish Restoration', 'Forest Test', 'Giant']), { a } = x; for (const u of [...x.mine(a, 'hand')]) if (x.g.cardName(x.o(u)) === 'Forest Test') moveObject(x.g, x.o(u), 'library', { by: null, quiet: true }); if (big) x.on(a, 'Giant'); x.play(a, 'Entish Restoration'); x.say('Rainbow');
    assert.equal(x.g.choices[0].max, n); x.say(...x.g.choices[0].options.slice(0, n).map((v) => v.value)); const f = field(x, a, 'Forest Test'); assert.equal(f.length, n); assert.ok(f.every((u) => x.o(u).tapped));
  }
});
test('Displacer Kitten blinks on a noncreature spell', () => {
  const x = start(['Displacer Kitten', 'Study']), { a } = x; x.on(a, 'Displacer Kitten'); const b = x.on(a, 'Bear'); x.play(a, 'Bear'); assert.equal(x.g.choices.length, 0);
  x.play(a, 'Study'); assert.ok(!x.g.choices[0].options.some((v) => v.label === 'Rainbow')); x.say(b); assert.ok(!x.g.zones.battlefield.includes(b)); assert.equal(field(x, a, 'Bear').length, 2);
});
test('Sword of Feast and Famine: a discard, and your lands untap', () => {
  const x = start(['Sword of Feast and Famine']), { a, b } = x, c = x.on(a, 'Bear'), s = x.on(a, 'Sword of Feast and Famine'); use(x, a, s, /quip/, { targets: [c] }); assert.equal(x.ch(c).power, 4);
  assert.equal(x.g.zones.battlefield.filter((u) => x.o(u).tapped).length, 2); const h = x.mine(b, 'hand').length; x.fight(a, [c], b); if (x.g.choices.length) x.say(x.mine(b, 'hand')[0]);
  assert.equal(x.mine(b, 'hand').length, h - 1); assert.ok(field(x, a, 'Rainbow').every((u) => !x.o(u).tapped));
});
test('Maze of Ith: no combat damage either way', () => {
  const x = start(['Maze of Ith']), { a, b } = x, c = x.on(a, 'Bear'), d = x.on(b, 'Bear'), m = x.on(b, 'Maze of Ith'); x.attack(a, [c], b, [[d, c]]); use(x, b, m, /Untap/, { targets: [c] }); assert.ok(!x.o(c).tapped); x.hit();
  assert.ok(x.g.zones.battlefield.includes(c) && x.g.zones.battlefield.includes(d)); assert.equal(life(x, b), 20);
});
test('Goblin Anarchomancer: red or green, once', () => {
  const x = start(['Goblin Anarchomancer', 'Giant', 'Blue Bird', 'Pantlaza, Sun-Favored', 'Lost in the Maze']), { a } = x; x.on(a, 'Goblin Anarchomancer'); const cost = (n) => { const u = x.toHand(x.g, a.id, n); return castableFor(x.g, a.id)[u][0].cost; };
  assert.equal(cost('Giant'), '{3}{R}'); assert.equal(cost('Pantlaza, Sun-Favored'), '{1}{R}{G}{W}'); assert.equal(cost('Blue Bird'), '{U}');
});
test('Thespian’s Stage: a copy that can copy again', () => {
  const x = start(["Thespian's Stage", 'Swamp Test', 'Forest Test']), { a } = x, t = x.on(a, "Thespian's Stage"), s = x.on(a, 'Swamp Test'), f = x.on(a, 'Forest Test');
  use(x, a, t, /copy of target land/, { targets: [s] }); assert.equal(x.ch(t).name, 'Swamp Test'); assert.equal(manaAbilitiesOf(x.g, x.o(t))[0].choices.flat().join(''), 'B');
  x.o(t).tapped = false; use(x, a, t, /copy of target land/, { targets: [f] }); assert.equal(x.ch(t).name, 'Forest Test'); assert.ok(idx(x, t, /copy of target land/) >= 0);
});
test('Urza’s Incubator: {2} less for the chosen type', () => {
  const x = start(["Urza's Incubator", 'Giant', 'Rex']), { a } = x, i = x.on(a, "Urza's Incubator"); x.o(i).chosenType = 'Giant'; const cost = (n) => { const u = x.toHand(x.g, a.id, n); return castableFor(x.g, a.id)[u][0].cost; };
  assert.equal(cost('Giant'), '{2}{R}'); assert.equal(cost('Rex'), '{3}{G}');
});
test('Syr Konrad: deaths, cards from elsewhere, and cards leaving your graveyard', () => {
  const x = start(['Syr Konrad, the Grim', 'Study']), { a, b } = x, b1 = x.on(a, 'Bear'); x.on(a, 'Syr Konrad, the Grim'); kill(x, a, b1); assert.equal(life(x, b), 19, 'a death counts once');
  const d = x.dead(b, 'Bear'); assert.equal(life(x, b), 18, 'any graveyard'); x.g.act(b.id, { type: 'move', uid: d, to: 'exile' }); x.s(); assert.equal(life(x, b), 18, 'theirs leaving doesn’t count');
  const m = x.dead(a, 'Bear'); assert.equal(life(x, b), 17); x.g.act(a.id, { type: 'move', uid: m, to: 'exile' }); x.s(); assert.equal(life(x, b), 16); x.dead(a, 'Study'); assert.equal(life(x, b), 16);
});
test('Terror of the Peaks: 3 life to target it, and damage for what enters', () => {
  const x = start(['Terror of the Peaks', 'Giant']), { a, b } = x, t = x.on(a, 'Terror of the Peaks'); x.on(a, 'Giant'); x.say(b.id); assert.equal(life(x, b), 15);
  x.play(b, 'Bolt', { targets: [t] }); assert.equal(life(x, b), 12); x.play(a, 'Bolt', { targets: [t] }); assert.equal(life(x, a), 20, 'yours don’t pay');
  const y = start(['Terror of the Peaks']), u = y.on(y.a, 'Terror of the Peaks'); y.g.playerById(y.b.id).life = 2; stops(y, () => y.play(y.b, 'Bolt', { targets: [u] }), /life/); assert.equal(life(y, y.b), 2);
});
test('Wishclaw Talisman: a card for you, the Talisman for them', () => {
  const x = start(['Wishclaw Talisman', 'Giant'], { n: 3 }), { a, c } = x, w = x.on(a, 'Wishclaw Talisman'); assert.equal(x.o(w).counters.wish, 3); use(x, a, w, /wish/); x.say('Giant'); x.say(c.id);
  assert.ok(names(x, a, 'hand').includes('Giant')); assert.equal(x.o(w).controller, c.id); assert.equal(x.o(w).counters.wish, 2);
});
test('Ragavan: a Treasure, and their top card at its own cost', () => {
  const x = start(['Ragavan, Nimble Pilferer']), { a, b } = x, r = x.on(a, 'Ragavan, Nimble Pilferer'), top = x.g.cardName(x.o(x.mine(b, 'library')[0])); x.fight(a, [r], b); assert.equal(toks(x, 'Treasure').length, 1);
  const e = x.o(x.g.zones.exile.at(-1)); assert.equal(x.g.cardName(e), top); assert.equal(e.playableBy.pid, a.id); assert.ok(!e.playableBy.anyMana);
});
test('The Great Henge: less for your strongest creature; mana and life; a counter and a card', () => {
  const x = start(['The Great Henge', 'Giant', 'Elf Mite']), { a } = x; x.on(a, 'Giant'); const u = x.toHand(x.g, a.id, 'The Great Henge'); assert.equal(castableFor(x.g, a.id)[u][0].cost, '{2}{G}{G}');
  const h = x.on(a, 'The Great Henge'), n = x.mine(a, 'hand').length, b = x.on(a, 'Bear'); assert.equal(x.plus(b), 1); assert.equal(x.mine(a, 'hand').length, n + 1);
  for (const l of field(x, a, 'Rainbow')) x.o(l).tapped = true; const v = life(x, a); x.play(a, 'Elf Mite', { pay: [h] }); assert.equal(life(x, a), v + 2);
});
test('The Reaver Cleaver: a Treasure for each damage', () => {
  const x = start(['The Reaver Cleaver']), { a, b } = x, c = x.on(a, 'Bear'), r = x.on(a, 'The Reaver Cleaver'); use(x, a, r, /quip/, { targets: [c] }); assert.equal(x.ch(c).power, 3); assert.ok(x.ch(c).keywords.has('trample'));
  x.fight(a, [c], b); assert.equal(toks(x, 'Treasure').length, 3); assert.equal(life(x, b), 17);
});
test('Three Tree City: mana for the chosen type', () => {
  const x = start(['Three Tree City']), { a } = x, t = x.on(a, 'Three Tree City'); x.o(t).chosenType = 'Bear'; x.on(a, 'Bear'); x.on(a, 'Bear'); use(x, a, t, /Choose a color/); x.say('G'); assert.equal(pool(x, a).G, 2);
});
test('Mistrise Village: the next spell only', () => {
  const x = start(['Mistrise Village', 'Nope', 'Giant']), { a, b } = x, m = x.on(a, 'Mistrise Village'); x.o(m).tapped = false; use(x, a, m, /countered/);
  for (const [n, left] of [['Bear', 1], ['Bear', 1]]) { x.g.act(a.id, { type: 'cast', uid: x.toHand(x.g, a.id, n) }); x.play(b, 'Nope', { targets: [x.g.zones.stack.at(-1)] }); assert.equal(field(x, a, 'Bear').length, left); }
});
test('The Ozolith keeps counters and hands them on', () => {
  const x = start(['The Ozolith', 'Bulk', 'Giant']), { a } = x, z = x.on(a, 'The Ozolith'), b = x.on(a, 'Bear'), g = x.on(a, 'Giant'); x.play(a, 'Bulk', { targets: [b] }); kill(x, a, b); assert.equal(x.plus(z), 2);
  step(x, 'beginCombat'); x.say(g); assert.deepEqual([x.plus(z), x.plus(g)], [0, 2]);
});
test('Hexing Squelcher: your spells are safe, your creatures warded', () => {
  const x = start(['Hexing Squelcher', 'Nope']), { a, b } = x; x.on(a, 'Hexing Squelcher'); x.g.act(a.id, { type: 'cast', uid: x.toHand(x.g, a.id, 'Bear') }); x.play(b, 'Nope', { targets: [x.g.zones.stack.at(-1)] });
  const [c] = field(x, a, 'Bear'); assert.ok(c); const n = life(x, b); x.play(b, 'Bolt', { targets: [c] }); if (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(life(x, b), n - 2);
});
test('Clever Concealment phases out any number', () => {
  const x = start(['Clever Concealment', 'Rock']), { a } = x, b = x.on(a, 'Bear'), r = x.on(a, 'Rock'), c = x.on(a, 'Bear'); x.play(a, 'Clever Concealment', { targets: [b, r] }); assert.deepEqual([b, r, c].map((u) => x.o(u).zone), ['phased', 'phased', 'battlefield']);
});
test('Chrome Mox: the colors of the card it exiled', () => {
  const x = start(['Chrome Mox', 'Blue Bird', 'Rock']), { a } = x, c = x.toHand(x.g, a.id, 'Blue Bird'), r = x.toHand(x.g, a.id, 'Rock'), m = x.on(a, 'Chrome Mox'); assert.ok(!x.g.choices[0].options.some((v) => v.value === r)); x.say(c);
  assert.equal(x.o(m).imprintColors.join(''), 'U'); assert.equal(manaAbilitiesOf(x.g, x.o(m)).flatMap((q) => q.choices.flat()).join(''), 'U');
  x.toHand(x.g, a.id, 'Bear'); const n = x.on(a, 'Chrome Mox'); x.say(); assert.equal(manaAbilitiesOf(x.g, x.o(n)).length, 0);
});
test('Necropotence: life for hidden cards at your end step; discards are exiled', () => {
  const x = start(['Necropotence', 'Oops']), { a } = x, n = x.on(a, 'Necropotence'), top = x.mine(a, 'library')[0], h = x.mine(a, 'hand').length; use(x, a, n, /Pay 1 life/); assert.equal(life(x, a), 19); assert.equal(x.mine(a, 'hand').length, h);
  const ex = x.o(x.g.zones.exile.at(-1)); assert.ok(ex.faceDown); assert.equal(x.g.stateFor(a.id).objects?.[ex.uid]?.card ?? null, null, 'not even you may look'); assert.ok(top);
  const o = x.toHand(x.g, a.id, 'Oops'), b = x.toHand(x.g, a.id, 'Bear'); x.play(a, 'Oops', { uid: o }); if (x.g.choices.length) x.say(b); assert.ok(!names(x, a, 'graveyard').includes('Bear'));
  const k = x.mine(a, 'hand').length; step(x, 'end'); assert.equal(x.mine(a, 'hand').length, k + 1);
});
test('Sylvan Library: two more, then life or back on top', () => {
  const x = start(['Sylvan Library']), { a } = x; x.on(a, 'Sylvan Library'); nextTurn(x); for (let i = 0; i < 60 && !x.g.choices.length; i++) { shrink(x); if (!x.g.priority) x.g.act(x.g.turn.active, { type: 'endTurn' }); x.s(); }
  const h = x.mine(a, 'hand').length; x.say('yes'); assert.equal(x.mine(a, 'hand').length, h + 2); const [p, q] = x.g.choices[0].options.map((v) => v.value); assert.equal(x.g.choices[0].options.length, 3, 'only cards drawn this turn'); x.say(p, q); x.say(p);
  assert.equal(life(x, a), 16); assert.equal(x.mine(a, 'hand').length, h + 1); assert.ok(x.mine(a, 'hand').includes(q)); assert.ok(!x.mine(a, 'hand').includes(p));
});
test('Underworld Breach: escape for three other cards; gone at the end step', () => {
  const x = start(['Underworld Breach']), { a, b } = x; const u = x.dead(a, 'Bolt'); x.on(a, 'Underworld Breach'); x.dead(a, 'Bear'); x.dead(a, 'Bear'); stops(x, () => { x.g.act(a.id, { type: 'cast', uid: u, targets: [b.id] }); }, /exile 3/);
  x.dead(a, 'Bear'); x.g.act(a.id, { type: 'cast', uid: u, targets: [b.id] }); x.s(); assert.equal(life(x, b), 17); assert.deepEqual(names(x, a, 'graveyard'), ['Bolt']); step(x, 'end'); assert.equal(field(x, a, 'Underworld Breach').length, 0);
});
test('Blasphemous Edict: {B} with thirteen creatures', () => {
  const x = start(['Blasphemous Edict'], { lands: 1 }), { a, b } = x, u = x.toHand(x.g, a.id, 'Blasphemous Edict'), alt = () => castableFor(x.g, a.id)[u][0].alts?.find((q) => q.cost === '{B}');
  const token = () => { const o = x.o(x.on(b, 'Bear')); return o; }; for (let i = 0; i < 3; i++) token(); assert.ok(!alt()?.ok);
  for (let i = 0; i < 10; i++) { const o = { ...structuredClone(x.o(field(x, b, 'Bear')[0])), uid: `t${i}` }; x.g.objects.set(o.uid, o); x.g.zones.battlefield.push(o.uid); }
  assert.ok(alt().ok); x.play(a, 'Blasphemous Edict', { uid: u, alt: alt().alt }); while (x.g.choices.length) x.say(...x.g.choices[0].options.slice(0, x.g.choices[0].min).map((v) => v.value)); assert.equal(field(x, b, 'Bear').length, 0);
});
test('Liquimetal Torque and Fanatic of Rhonas', () => {
  const x = start(['Liquimetal Torque', 'Fanatic of Rhonas', 'Giant']), { a } = x, t = x.on(a, 'Liquimetal Torque'), b = x.on(a, 'Bear'); use(x, a, t, /artifact/, { targets: [b] }); assert.match(x.ch(b).type, /Artifact/); nextTurn(x); assert.doesNotMatch(x.ch(b).type, /Artifact/);
  const f = x.on(a, 'Fanatic of Rhonas'), most = () => Math.max(...manaAbilitiesOf(x.g, x.o(f)).flatMap((q) => q.choices.map((c) => c.length))); assert.equal(most(), 1); x.on(a, 'Giant'); assert.equal(most(), 4);
});
