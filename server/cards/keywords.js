// The keyword registry (DESIGN.md "Card scripting"). One entry per keyword the engine knows: where
// its rules live and the glossary entry right-click shows (public/glossary-data.js; a test checks
// every entry here has one, so the registry and the glossary can't disagree).
//
//   rules: 'combat' (combat.js) · 'targeting' (targets.js) · 'casting' (mana.js / sandbox.js cast) ·
//          'sba' (triggers.js state-based actions) · 'damage' (effects.js and combat.js) ·
//          'trigger' / 'activated' (the triggers or activated abilities below) · 'condition' (an
//          ability word that scripts test with `if`)
//   triggers: [trigger defs]  added to every permanent with the keyword (DESIGN.md trigger format)
//   activated(text) -> def | [def]   abilities read from the card's text (equip's cost)
//   fromHand(text) -> def   an ability its owner activates from their hand (cycling)
//   alt(text) -> { cost }   an alternative cost to cast the card, read from its text
export const KEYWORDS = {
  // day and night (rule 726): turns.js dayNight transforms these as it changes
  daybound: { glossary: 'daybound', rules: 'transform' },
  // Firebending N: "Whenever this creature attacks, add N {R}. This mana lasts until end of combat." (N from its text)
  firebending: { glossary: 'firebending', rules: 'trigger', triggers: [{ on: 'attacks', text: 'Firebending: add {R} for each point of firebending; it lasts until end of combat.', do: [{ firebend: true }] }] },
  nightbound: { glossary: 'nightbound', rules: 'transform' },
  flying: { glossary: 'flying', rules: 'combat' },
  changeling: { glossary: 'changeling', rules: 'targeting' }, // every creature type (targets-filter.js)
  'affinity for artifacts': { glossary: 'affinity', rules: 'casting' }, // {1} less per artifact you control (mana.js)
  reach: { glossary: 'reach', rules: 'combat' },
  'first strike': { glossary: 'first strike', rules: 'combat' },
  'double strike': { glossary: 'double strike', rules: 'combat' },
  deathtouch: { glossary: 'deathtouch', rules: 'damage' },
  wither: { glossary: 'wither', rules: 'damage' }, // damage to creatures as -1/-1 counters (combat.js, effects.js)
  lifelink: { glossary: 'lifelink', rules: 'damage' },
  trample: { glossary: 'trample', rules: 'combat' },
  vigilance: { glossary: 'vigilance', rules: 'combat' },
  haste: { glossary: 'haste', rules: 'combat' },
  menace: { glossary: 'menace', rules: 'combat' },
  decayed: { glossary: 'decayed', rules: 'combat' }, // can't block; sacrificed at end of combat when it attacks (combat.js, effects-lanec.js)
  dethrone: { glossary: 'dethrone', rules: 'triggered', triggers: [{ on: 'attacks', if: { defenderMostLife: true }, text: 'Dethrone: it attacks the player with the most life, so it gets a +1/+1 counter.', do: [{ addCounter: 1, to: 'self' }] }] },
  defender: { glossary: 'defender', rules: 'combat' },
  fear: { glossary: 'fear', rules: 'combat' },
  intimidate: { glossary: 'intimidate', rules: 'combat' },
  skulk: { glossary: 'skulk', rules: 'combat' },
  hexproof: { glossary: 'hexproof', rules: 'targeting' },
  shroud: { glossary: 'shroud', rules: 'targeting' },
  indestructible: { glossary: 'indestructible', rules: 'sba' },
  'umbra armor': { glossary: 'umbra armor', rules: 'sba' }, // effects.js regenStops: the Aura is destroyed instead
  'totem armor': { glossary: 'umbra armor', rules: 'sba' },
  flash: { glossary: 'flash', rules: 'casting' },
  // Evolve: another creature of yours enters bigger in power or toughness: a +1/+1 counter (triggers.js evolve)
  evolve: { glossary: 'evolve', rules: 'trigger', triggers: [{ on: 'etb', who: 'creature.you.other', if: { evolve: true }, text: 'Evolve: a bigger creature entered, so it gets a +1/+1 counter.', do: [{ addCounter: 1, to: 'self' }] }] },
  // Melee: +1/+1 until end of turn for each opponent you attacked this combat (effects.js melee)
  melee: { glossary: 'melee', rules: 'trigger', triggers: [{ on: 'attacks', text: 'Melee: +1/+1 until end of turn for each opponent you attacked this combat.', do: [{ melee: true }] }] },
  // Myriad: a token copy attacking each other opponent, exiled at end of combat (effects.js myriad)
  myriad: { glossary: 'myriad', rules: 'trigger', triggers: [{ on: 'attacks', text: 'Myriad: a token copy attacks each other opponent; exile them at end of combat.', do: [{ myriad: true }] }] },
  prowess: {
    glossary: 'prowess', rules: 'trigger',
    triggers: [{ on: 'youCastNoncreature', text: 'Prowess: +1/+1 until end of turn.', do: [{ pump: [1, 1], to: 'self' }] }],
  },
  // Annihilator N: whenever it attacks, the defending player sacrifices N permanents
  annihilator: { glossary: 'annihilator', rules: 'trigger', triggers: [{ on: 'attacks', n: true, text: 'Annihilator: the defending player sacrifices N permanents.', do: [{ sacrificeEach: { filter: 'permanent', n: '$N', label: 'permanent' }, to: 'defendingPlayer' }] }] },
  // Extort: whenever you cast a spell, you may pay {W/B}; if you do, each opponent loses 1 life and you gain that much
  extort: {
    glossary: 'extort', rules: 'trigger',
    triggers: [{ on: 'youCast', text: 'Extort: you may pay {W/B}. If you do, each opponent loses 1 life and you gain that much life.', do: [{ mayPay: '{W/B}', mark: 'paid' }, { drainOpponents: { n: 1 }, ifMarked: 'paid' }] }],
  },
  ward: {
    glossary: 'ward', rules: 'trigger',
    triggers: [{ on: 'becomesTargetOfOpponent', text: 'Ward: counter it unless its controller pays.', do: [{ ward: true }] }],
  },
  // Vanishing N / Fading N: it enters with N time (fade) counters (zones.js); each of your upkeeps one comes off.
  // Vanishing: with the last one gone, sacrifice it. Fading: when none can come off, sacrifice it. (effects.js counterTimer)
  vanishing: { glossary: 'vanishing', rules: 'trigger', entersWithN: 'time', triggers: [{ on: 'yourUpkeep', text: 'Vanishing: remove a time counter; when the last is removed, sacrifice it.', do: [{ counterTimer: 'vanishing' }] }] },
  fading: { glossary: 'fading', rules: 'trigger', entersWithN: 'fade', triggers: [{ on: 'yourUpkeep', text: "Fading: remove a fade counter; if you can't, sacrifice it.", do: [{ counterTimer: 'fading' }] }] },
  // Evasion read in combat (combat.js evasion): shadow, horsemanship, landwalk. Devoid: the card's colours are already none.
  shadow: { glossary: 'shadow', rules: 'static' },
  horsemanship: { glossary: 'horsemanship', rules: 'static' },
  ...Object.fromEntries(['plainswalk', 'islandwalk', 'swampwalk', 'mountainwalk', 'forestwalk', 'desertwalk'].map((k) => [k, { glossary: 'landwalk', rules: 'static' }])),
  devoid: { glossary: 'devoid', rules: 'static' },
  // Protection from …: what it names can't target, damage or block it (protection.js)
  protection: { glossary: 'protection', rules: 'static' },
  // Combat keywords with triggers (triggers.js withKeywordN reads the number after the keyword into "$N")
  exalted: { glossary: 'exalted', rules: 'trigger', triggers: [{ on: 'creatureYouControlAttacks', if: { attackedAlone: true }, text: 'Exalted: a creature you control attacks alone, so it gets +1/+1 until end of turn.', do: [{ pump: [1, 1], to: 'eventObject' }] }] },
  bushido: { glossary: 'bushido', rules: 'trigger', triggers: ['blocks', 'becomesBlocked'].map((on) => ({ on, n: true, text: 'Bushido: it gets +N/+N until end of turn as it blocks or becomes blocked.', do: [{ pump: ['$N', '$N'], to: 'self' }] })) },
  flanking: { glossary: 'flanking', rules: 'trigger', triggers: [{ on: 'blockedBy', if: { blockerWithout: 'flanking' }, text: 'Flanking: the creature without flanking blocking it gets -1/-1 until end of turn.', do: [{ pump: [-1, -1], to: 'eventBlocker' }] }] },
  afflict: { glossary: 'afflict', rules: 'trigger', triggers: [{ on: 'becomesBlocked', n: true, text: 'Afflict: it became blocked, so the defending player loses N life.', do: [{ loseLife: '$N', to: 'defendingPlayer' }] }] },
  // Toxic N and Infect: combat.js reads them as it deals combat damage (and effects.js dealDamage, infect)
  toxic: { glossary: 'toxic', rules: 'static' },
  infect: { glossary: 'infect', rules: 'static' },
  afterlife: { glossary: 'afterlife', rules: 'trigger', dies: [{ on: 'dies', n: true, text: 'Afterlife: it died, so create N 1/1 white and black Spirit creature tokens with flying.', do: [{ createToken: { name: 'Spirit', pt: [1, 1], colors: ['W', 'B'], types: 'Token Creature — Spirit', keywords: ['flying'], text: '', n: '$N' } }] }] },
  undying: {
    glossary: 'undying', rules: 'trigger',
    dies: [{ on: 'dies', if: 'noPlusCounters', text: 'Undying: it returns with a +1/+1 counter.', do: [{ returnFromGraveyard: '+1/+1' }] }],
  },
  persist: {
    glossary: 'persist', rules: 'trigger',
    dies: [{ on: 'dies', if: 'noMinusCounters', text: 'Persist: it returns with a -1/-1 counter.', do: [{ returnFromGraveyard: '-1/-1' }] }],
  },
  equip: {
    glossary: 'equip', rules: 'activated',
    // "Equip {3}"; "Equip Hero {3}", "Equip legendary creature {3}": only onto that kind of creature
    activated: (text) => {
      const out = [];
      for (const m of String(text || '').matchAll(/^(?:[^—\n]{1,40} — )?Equip(?: ([^{\n]*?))? ?((?:\{[^}]+\})+)/gm)) {
        const only = equipOnly(m[1]);
        if (only === null) continue;
        out.push({ cost: m[2], speed: 'sorcery', equip: true, target: only ? `creature.you.${only}` : 'creature.you', text: `Equip${m[1] ? ` ${m[1].trim()}` : ''} ${m[2]}`, do: [{ attach: true }] });
      }
      return out.length ? out : null;
    },
  },
  // Crew N: tap creatures you control with total power N or more: this Vehicle becomes an artifact
  // creature until end of turn (the tapped creatures are the `crew` of the activate action).
  crew: {
    glossary: 'crew', rules: 'activated',
    activated: (text) => {
      const m = /^Crew (\d+)/m.exec(text || '');
      return m ? { cost: '', crew: Number(m[1]), text: `Crew ${m[1]}`, do: [{ becomeCreature: 'self' }] } : null;
    },
  },
  // Reconfigure {cost}: attach it to a creature you control, or unattach it; while attached it isn't a creature (layers.js)
  reconfigure: {
    glossary: 'reconfigure', rules: 'activated',
    activated: (text) => {
      const m = /^Reconfigure ((?:\{[^}]+\})+)/m.exec(text || '');
      return m ? [{ cost: m[1], speed: 'sorcery', target: 'creature.you.other', text: `Reconfigure ${m[1]}: attach it to target creature you control.`, do: [{ attach: true }] },
        { cost: m[1], speed: 'sorcery', activeIf: { ability: { selfAttached: true } }, activeIfText: "it isn't attached", text: `Reconfigure ${m[1]}: unattach it.`, do: [{ unattachSelf: true }] }] : null;
    },
  },
  // Fuse: an alternative cost of both halves' costs (mana.js altCostsFor); both halves' effects (effects.js scriptFor)
  fuse: { glossary: 'fuse', rules: 'casting' },
  // Station: tap another creature you control: put charge counters equal to its power on this
  // Spacecraft, as a sorcery (the tapped creature is the `crew` of the activate action). Its "N+ |"
  // abilities, and being a creature, count once it has N charge counters (drafter.js, layers.js).
  station: {
    glossary: 'station', rules: 'activated',
    activated: () => ({ cost: '', station: true, speed: 'sorcery', text: 'Station: tap another creature you control to put charge counters equal to its power on this', do: [{ station: true }] }),
  },
  // Storm: copies of the spell for each spell cast before it this turn (sandbox.js, as it's cast).
  storm: { glossary: 'storm', rules: 'trigger' },
  // Read ahead: a Saga enters on the chapter chosen (drafter.js draftSaga, zones.js entersWith 'chapter')
  'read ahead': { glossary: 'read ahead', rules: 'casting' },
  // Demonstrate: as it's cast, copy it and an opponent copies it too (demonstrate.js)
  demonstrate: { glossary: 'demonstrate', rules: 'trigger' },
  // Cascade: exile until a cheaper nonland card, which may be cast free (cascade.js, as it's cast).
  cascade: { glossary: 'cascade', rules: 'trigger' },
  // Rebound: exiled as it resolves (cast from a hand), then free from exile in the next upkeep (mana.js reboundNow)
  rebound: { glossary: 'rebound', rules: 'casting' },
  // Convoke and delve: help paying as it's cast (mana.js helped; the cast action's convoke / delve).
  convoke: { glossary: 'convoke', rules: 'casting' },
  delve: { glossary: 'delve', rules: 'casting' },
  // Improvise: tap artifacts to help pay, each paying {1} (the same convoke action)
  improvise: { glossary: 'improvise', rules: 'casting' },
  // Ninjutsu {cost}: return an unblocked attacker you control to hand, and this card enters tapped and attacking
  // whoever that one attacked (effects.js ninjutsu). Commander ninjutsu works from the command zone too.
  ninjutsu: {
    glossary: 'ninjutsu', rules: 'activated',
    fromHand: (text) => {
      const m = /^Ninjutsu ((?:\{[^}]+\})+)/m.exec(text || '');
      return m ? { cost: m[1], from: 'hand', target: 'creature.you.unblocked', text: `Ninjutsu ${m[1]}: return an unblocked attacker you control to your hand; this enters tapped and attacking.`, do: [{ ninjutsu: true }] } : null;
    },
  },
  'commander ninjutsu': {
    glossary: 'ninjutsu', rules: 'activated',
    fromHand: (text) => {
      const m = /^Commander ninjutsu ((?:\{[^}]+\})+)/im.exec(text || '');
      return m ? { cost: m[1], from: 'hand', orCommand: true, target: 'creature.you.unblocked', text: `Commander ninjutsu ${m[1]}: return an unblocked attacker you control to your hand; this enters from your hand or the command zone tapped and attacking.`, do: [{ ninjutsu: true }] } : null;
    },
  },
  // Suspend N—{cost}: from your hand, any time you could cast it, exile it with N time counters (a special
  // action, triggers.js). Each of your upkeeps takes one off; with the last gone you cast it free (turns.js,
  // as rebound does), and a creature cast this way has haste.
  suspend: {
    glossary: 'suspend', rules: 'activated',
    fromHand: (text) => {
      const m = /^Suspend (\d+)—((?:\{[^}]+\})+)/m.exec(text || '');
      return m ? { cost: m[2], from: 'hand', suspend: Number(m[1]), text: `Suspend ${m[1]}—${m[2]}: exile it with ${m[1]} time counter${m[1] === '1' ? '' : 's'}; cast it free when the last is removed.`, do: [] } : null;
    },
  },
  // Madness: discarded, it's exiled instead (zones.js), and castable from exile for its madness cost that turn, at any time (mana.js, sandbox.js)
  madness: { glossary: 'madness', rules: 'casting', alt: (text) => altCost(text, 'Madness'), from: 'exile', if: 'madness' },
  // Retrace: cast it from your graveyard for its mana cost, discarding a land card as well (mana.js altCostsFor, sandbox.js)
  retrace: { glossary: 'retrace', rules: 'casting', alt: (text) => (/^Retrace\b/m.test(text || '') ? { cost: 'own', discardLand: true } : null), from: 'graveyard', if: 'landInHand' },
  // cast from its back face
  disturb: { glossary: 'disturb', rules: 'casting', alt: (text) => { const c = altCost(text, 'Disturb'); return c && { ...c, face: 1 }; }, from: 'graveyard' },
  'more than meets the eye': { glossary: 'more than meets the eye', rules: 'casting', alt: (text) => { const c = altCost(text, 'More Than Meets the Eye'); return c && { ...c, face: 1 }; } },
  flashback: { glossary: 'flashback', rules: 'casting', alt: (text) => altCost(text, 'Flashback'), from: 'graveyard' },
  // Foretell: during your turn, pay {2} and exile it from your hand face down (a special action, triggers.js
  // activate); cast it on a later turn for its foretell cost (mana.js altCostsFor, sandbox.js cast)
  foretell: { glossary: 'foretell', rules: 'casting', alt: (text) => altCost(text, 'Foretell'), from: 'exile', if: 'foretold',
    fromHand: (text) => (/^Foretell\b/m.test(text || '') ? { cost: '{2}', from: 'hand', foretell: true, text: 'Foretell: pay {2} and exile it face down. Cast it on a later turn for its foretell cost.', do: [] } : null) },
  // Harmonize: cast from your graveyard for this cost, then exiled; you may tap a creature you control to reduce
  // the generic part by its power (sandbox.js: a.harmonize, or the smallest creature that makes it payable)
  harmonize: { glossary: 'harmonize', rules: 'casting', alt: (text) => altCost(text, 'Harmonize'), from: 'graveyard' },
  dash: { glossary: 'dash', rules: 'casting', alt: (text) => altCost(text, 'Dash') },
  // Blitz {cost}: haste, a card when it dies, and sacrificed at the next end step (zones.js obj.blitzed, triggers.js BLITZ)
  blitz: { glossary: 'blitz', rules: 'casting', alt: (text) => altCost(text, 'Blitz') },
  // Warp {cost}: exiled at the next end step; its owner may cast it from exile on a later turn (zones.js obj.warped)
  warp: { glossary: 'warp', rules: 'casting', alt: (text) => altCost(text, 'Warp') },
  // Impending N—{cost}: it enters with N time counters and isn't a creature while it has one; one comes off at your end step
  // (zones.js obj.impending, layers.js, effects-widen10.js impendTick)
  impending: { glossary: 'impending', rules: 'casting', alt: (text) => { const m = /^Impending (\d+)—((?:\{[^}]+\})+)/m.exec(text || ''); return m && { cost: m[2], impending: Number(m[1]) }; },
    triggers: [{ on: 'yourEndStep', if: { ability: { stillImpending: true } }, text: 'Impending: remove a time counter from it.', do: [{ impendTick: true }] }] },
  surge: { glossary: 'surge', rules: 'casting', alt: (text) => altCost(text, 'Surge'), if: 'castAnother', why: 'you have cast another spell this turn' },
  // Mayhem {cost}: from your graveyard, the turn you discarded it (zones.js obj.discardedTurn)
  mayhem: { glossary: 'mayhem', rules: 'casting', alt: (text) => altCost(text, 'Mayhem'), from: 'graveyard', if: 'discardedNow', why: 'you discarded it this turn' },
  // Jump-start: from your graveyard for its own cost and a discarded card, then exiled (sandbox.js cast)
  'jump-start': { glossary: 'jump-start', rules: 'casting', alt: () => ({ cost: 'own', discardAny: true }), from: 'graveyard', if: 'cardInHand', why: 'you have a card to discard' },
  // Plot {cost}: a sorcery-speed special action that exiles it from your hand; cast it free on a later turn, at sorcery speed
  // (triggers.js activate, mana.js playableFromExile)
  plot: { glossary: 'plot', rules: 'casting', fromHand: (text) => { const m = /^Plot ((?:\{[^}]+\})+)/m.exec(text || ''); return m ? { cost: m[1], from: 'hand', plot: true, speed: 'sorcery', text: `Plot ${m[1]}: exile it. Cast it free on a later turn, when you could cast a sorcery.`, do: [] } : null; } },
  miracle: { glossary: 'miracle', rules: 'casting' }, // mana.js altCostsFor: the first card drawn this turn
  aftermath: { glossary: 'aftermath', rules: 'casting' }, // mana.js altCostsFor: the second half, from the graveyard
  evoke: { glossary: 'evoke', rules: 'casting', alt: (text) => altCost(text, 'Evoke') },
  // Overload: cast for this cost, "target" reads "each" (the script's overload part, effects.js scriptFor)
  overload: { glossary: 'overload', rules: 'casting', alt: (text) => altCost(text, 'Overload') },
  // Cleave: cast for this cost, the words in square brackets go (the script's cleaved part, effects.js scriptFor)
  cleave: { glossary: 'cleave', rules: 'casting', alt: (text) => altCost(text, 'Cleave') },
  // Web-slinging: also return a tapped creature you control to its owner's hand (sandbox.js cast; obj.webSlung)
  'web-slinging': { glossary: 'web-slinging', rules: 'casting', alt: (text) => altCost(text, 'Web-slinging'), if: 'tappedCreature' },
  // Sneak: during your declare blockers step, also return an unblocked attacker of yours to hand; it enters tapped and attacking what that one attacked
  sneak: { glossary: 'sneak', rules: 'casting', alt: (text) => altCost(text, 'Sneak'), if: 'unblockedAttacker', why: 'blocks are declared and you have an unblocked attacker to return' },
  megamorph: { glossary: 'morph', rules: 'casting', alt: (text) => { const m = /^Megamorph ((?:\{[^}]+\})+)/m.exec(text || ''); return m ? { cost: '{3}', faceDown: true, morph: m[1] } : null; } }, // as morph, and a +1/+1 counter as it's turned up
  // Morph {cost}: cast face down as a 2/2 creature for {3} (sandbox.js cast, alt.faceDown); turn it face up any
  // time you could pay the morph cost (triggers.js activatedOf: a special action, no stack)
  disguise: { glossary: 'disguise', rules: 'casting', alt: (text) => { const m = /^Disguise ((?:\{[^}]+\})+)/m.exec(text || ''); return m ? { cost: '{3}', faceDown: true, morph: m[1] } : null; } }, // as morph, and it has ward {2} face down (layers.js)
  freerunning: { glossary: 'freerunning', rules: 'casting', alt: (text) => altCost(text, 'Freerunning'), if: 'assassinHit' },
  morph: { glossary: 'morph', rules: 'casting', alt: (text) => { const m = /^Morph ((?:\{[^}]+\})+)/m.exec(text || ''); return m ? { cost: '{3}', faceDown: true, morph: m[1] } : null; } },
  // Escape—{cost}, Exile N other cards from your graveyard: cast from the graveyard (sandbox.js cast exiles them;
  // "escapes with" counters in zones.js)
  escape: { glossary: 'escape', rules: 'casting', alt: (text) => { const m = /^Escape[—-]((?:\{[^}]+\})+), [Ee]xile (\w+) other cards? from your graveyard/m.exec(text || ''); return m ? { cost: m[1], exileOthers: ({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 })[m[2].toLowerCase()] || Number(m[2]) || 0 } : null; }, from: 'graveyard', if: 'escapeExile' },
  // Echo {cost}: in your first upkeep after it came under your control, pay that again or sacrifice it
  // (zones.js marks echoDue as it enters; effects-decks.js echo)
  // Mobilize N: N tapped and attacking 1/1 red Warriors, sacrificed at the next end step (effects-decks.js mobilize)
  mobilize: { glossary: 'mobilize', rules: 'trigger', triggers: [{ on: 'attacks', text: 'Mobilize: create tapped and attacking 1/1 red Warrior tokens; sacrifice them at the beginning of the next end step.', do: [{ mobilize: 'text' }] }] },
  // Fabricate N: as it enters, N +1/+1 counters or N 1/1 Servos (effects-decks.js fabricate)
  fabricate: { glossary: 'fabricate', rules: 'trigger', triggers: [{ on: 'etb', text: 'Fabricate: put +1/+1 counters on it or create 1/1 colorless Servo artifact creature tokens.', do: [{ fabricate: 'text' }] }] },
  // Mentor: a +1/+1 counter on target attacking creature with lesser power (targets-filter.js lessPower)
  mentor: { glossary: 'mentor', rules: 'trigger', triggers: [{ on: 'attacks', target: 'creature.attacking.lessPower', text: 'Mentor: put a +1/+1 counter on target attacking creature with lesser power.', do: [{ addCounter: 1 }] }] },
  'battle cry': { glossary: 'battle cry', rules: 'trigger', triggers: [{ on: 'attacks', text: 'Battle cry: each other attacking creature gets +1/+0 until end of turn.', do: [{ pump: [1, 0], to: 'all:creature.attacking.other' }] }] },
  echo: { glossary: 'echo', rules: 'trigger', triggers: [{ on: 'yourUpkeep', if: 'echoDue', text: 'Echo: pay its echo cost or sacrifice it.', do: [{ echo: true }] }] },
  spectacle: { glossary: 'spectacle', rules: 'casting', alt: (text) => altCost(text, 'Spectacle'), if: 'opponentLostLife' },
  // Abilities a card has in its owner's hand: pay, discard it, then draw (or search for a land).
  cycling: { glossary: 'cycling', rules: 'activated', fromHand: (text) => cycle(text, 'Cycling', { draw: 1 }, 'Draw a card.') },
  'basic landcycling': { glossary: 'landcycling', rules: 'activated', fromHand: (text) => cycle(text, 'Basic landcycling', { search: { type: 'Basic Land', to: 'hand' } }, 'Search for a basic land card, put it into your hand.') },
  landcycling: { glossary: 'landcycling', rules: 'activated', fromHand: (text) => cycle(text, 'Landcycling', { search: { type: 'Land', to: 'hand' } }, 'Search for a land card, put it into your hand.') },
  ...Object.fromEntries(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].map((t) => [`${t.toLowerCase()}cycling`, { glossary: 'landcycling', rules: 'activated', fromHand: (text) => cycle(text, `${t}cycling`, { search: { type: t, to: 'hand' } }, `Search for a ${t} card, put it into your hand.`) }])),
  // Encore {cost}: from your graveyard, exile it: a token copy for each opponent that attacks them
  // this turn, with haste, sacrificed at the next end step (effects.js encore). Sorcery speed.
  // Unearth {cost}: from the graveyard at sorcery speed, back with haste; exiled at the next end step or as it leaves (effects.js unearth)
  unearth: {
    glossary: 'unearth', rules: 'activated',
    fromGraveyard: (text) => {
      const m = /^Unearth ((?:\{[^}]+\})+)/m.exec(text || '');
      return m ? { cost: m[1], from: 'graveyard', speed: 'sorcery', text: `Unearth ${m[1]}: return it to the battlefield with haste; exile it at the next end step or if it would leave.`, do: [{ unearth: true }] } : null;
    },
  },
  encore: {
    glossary: 'encore', rules: 'activated',
    fromGraveyard: (text) => {
      const m = /^Encore ((?:\{[^}]+\})+)/m.exec(text || '');
      return m ? { cost: `${m[1]}, exile`, from: 'graveyard', speed: 'sorcery', text: `Encore ${m[1]}: for each opponent, a token copy with haste that attacks them this turn; sacrifice them at the next end step.`, do: [{ encore: true }] } : null;
    },
  },
  // Embalm / Eternalize {cost}: from your graveyard, exile it: a token copy that's a Zombie too, white
  // (embalm) or a black 4/4 (eternalize), with no mana cost (effects.js graveyardCopy). Sorcery speed.
  embalm: { glossary: 'embalm', rules: 'activated', fromGraveyard: (text) => zombieCopy(text, 'Embalm', { colors: ['W'] }, "a token copy that's white and a Zombie") },
  eternalize: { glossary: 'eternalize', rules: 'activated', fromGraveyard: (text) => zombieCopy(text, 'Eternalize', { colors: ['B'], pt: [4, 4] }, "a token copy that's a 4/4 black Zombie") },
  // Renown N, once: combat damage to a player puts N +1/+1 counters on it (effects-decks.js renown)
  renown: { glossary: 'renown', rules: 'trigger', triggers: [{ on: 'combatDamagePlayer', n: true, if: { ability: { not: { ability: { selfIs: 'renowned' } } } }, text: 'Renown: it isn\'t renowned yet, so it gets N +1/+1 counters and becomes renowned.', do: [{ renown: '$N' }] }] },
  // Riot, unleash and devour: the choice as it enters. Unleashed: it can't block while it has a +1/+1 counter (combat.js cantBlock)
  riot: { glossary: 'riot', rules: 'trigger', triggers: [{ on: 'etb', text: 'Riot (This creature enters with your choice of a +1/+1 counter or haste.)', modes: [
    { text: 'A +1/+1 counter', do: [{ addCounter: 1, to: 'self' }] },
    { text: 'Haste', do: [{ keepKeyword: 'haste', to: 'self' }] },
  ] }] },
  unleash: { glossary: 'unleash', rules: 'trigger', triggers: [{ on: 'etb', text: 'Unleash: it may enter with a +1/+1 counter; with one, it can\'t block.', modes: [
    { text: 'A +1/+1 counter (it can\'t block)', do: [{ addCounter: 1, to: 'self' }] },
    { text: 'No counter (it can block)', do: [{ note: 'it has no counter, so it can block' }] },
  ] }] },
  devour: { glossary: 'devour', rules: 'trigger', triggers: [{ on: 'etb', n: true, printed: /^Devour \d/m, /* not "Devour Food 3": that card's own script */ text: 'Devour N: you may sacrifice any number of creatures; N +1/+1 counters for each.', do: [{ devour: { filter: 'creature', n: '$N', label: 'creatures' } }] }] },
  sunburst: { glossary: 'sunburst', rules: 'static' }, // zones.js: a counter for each colour of mana spent
  // Bloodthirst N and modular N: +1/+1 counters it enters with (zones.js reads the number)
  bloodthirst: { glossary: 'bloodthirst', rules: 'static' },
  modular: { glossary: 'modular', rules: 'trigger', dies: [{ on: 'dies', if: 'hadPlusCounters', target: 'creature.artifact', upTo: 1, text: 'Modular: you may put its +1/+1 counters on target artifact creature.', do: [{ modular: true }] }] },
  // Training: attacks beside a creature with greater power
  training: { glossary: 'training', rules: 'trigger', triggers: [{ on: 'attacks', if: { attacksWithGreater: true }, text: 'Training: it attacked with a creature with greater power, so it gets a +1/+1 counter.', do: [{ addCounter: 1, to: 'self' }] }] },
  outlast: { glossary: 'outlast', rules: 'activated', activated: (text) => { const m = /^Outlast ((?:\{[^}]+\})+)/m.exec(text || ''); return m ? { cost: `${m[1]}, {T}`, speed: 'sorcery', text: `Outlast ${m[1]}: tap it to put a +1/+1 counter on it.`, do: [{ addCounter: 1, to: 'self' }] } : null; } },
  soulshift: { glossary: 'soulshift', rules: 'trigger', dies: [{ on: 'dies', n: true, target: 'card.Spirit.yourGraveyard.mvLe$N', upTo: 1, text: 'Soulshift: you may return target Spirit card with mana value N or less from your graveyard to your hand.', do: [{ toHand: true }] }] },
  // Reinforce N—{cost}: discard it for N +1/+1 counters on a creature. Scavenge {cost}: the same from the graveyard, for its power
  reinforce: { glossary: 'reinforce', rules: 'activated', fromHand: (text) => { const m = /^Reinforce (\d+)—((?:\{[^}]+\})+)/m.exec(text || ''); return m ? { cost: `${m[2]}, discard`, from: 'hand', target: 'creature', text: `Reinforce ${m[1]}—${m[2]}: discard it to put ${m[1] === '1' ? 'a +1/+1 counter' : `${m[1]} +1/+1 counters`} on target creature.`, do: [{ addCounter: Number(m[1]) }] } : null; } },
  scavenge: { glossary: 'scavenge', rules: 'activated', fromGraveyard: (text, face) => { const m = /^Scavenge ((?:\{[^}]+\})+)/m.exec(text || ''), n = Number(face?.pt?.[0]); return m && n >= 0 ? { cost: `${m[1]}, exile`, from: 'graveyard', speed: 'sorcery', target: 'creature', text: `Scavenge ${m[1]}: exile it to put ${n} +1/+1 counter${n === 1 ? '' : 's'} on target creature.`, do: [{ addCounter: n }] } : null; } },
  ingest: { glossary: 'ingest', rules: 'trigger', triggers: [{ on: 'combatDamagePlayer', text: 'Ingest: that player exiles the top card of their library.', do: [{ ingest: true }] }] },
  rampage: { glossary: 'rampage', rules: 'trigger', triggers: [{ on: 'becomesBlocked', n: true, text: 'Rampage: +N/+N until end of turn for each creature blocking it beyond the first.', do: [{ rampage: '$N' }] }] },
  // Bestow {cost}: cast as an Aura with enchant creature; unattached, it's a creature again (effects.js scriptFor, layers.js, triggers.js sba: obj.bestowed)
  // Mutate {cost}: onto a non-Human creature you own, over or under it (game/mutate.js: obj.mutate)
  mutate: { glossary: 'mutate', rules: 'casting', alt: (text) => altCost(text, 'Mutate') },
  bestow: { glossary: 'bestow', rules: 'casting', alt: (text) => altCost(text, 'Bestow') },
  // Speed: 1 as you first control it, then one more on each of your turns in which an opponent loses life, to 4 (abilities.js trackSpeed)
  'start your engines!': { glossary: 'start your engines', rules: 'static' },
  // Cumulative upkeep {1} / —Pay 1 life: an age counter each upkeep, then pay that much for each, or sacrifice it (effects-keywords.js)
  'cumulative upkeep': { glossary: 'cumulative upkeep', rules: 'trigger', triggers: [{ on: 'yourUpkeep', text: 'Cumulative upkeep: put an age counter on it, then pay its upkeep cost for each age counter or sacrifice it.', do: [{ cumulative: true }] }] },
  'split second': { glossary: 'split second', rules: 'casting' }, // mana.js timingProblem, triggers.js whyNot
  // Enlist: tap a creature that isn't attacking to add its power until end of turn (effects-keywords.js)
  enlist: { glossary: 'enlist', rules: 'trigger', triggers: [{ on: 'attacks', text: "Enlist: you may tap a creature you control that isn't attacking and has no summoning sickness; add its power to this creature's until end of turn.", do: [{ enlist: true }] }] },
  // Transmute {cost}: discard it at sorcery speed to find a card with the same mana value
  transmute: { glossary: 'transmute', rules: 'activated', fromHand: (text, face) => { const m = /^Transmute ((?:\{[^}]+\})+)/m.exec(text || ''), mv = face?.mv; return m && mv != null ? { cost: `${m[1]}, discard`, from: 'hand', speed: 'sorcery', text: `Transmute ${m[1]}: discard it to search for a card with mana value ${mv}, and put it into your hand.`, do: [{ search: { mvEq: mv, to: 'hand' } }] } : null; } },
  // Dredge N, from your graveyard: your next draw is N cards milled and this card back instead (zones.js drawCards; p.dredge)
  dredge: { glossary: 'dredge', rules: 'activated', fromGraveyard: (text) => { const m = /^Dredge (\d+)/m.exec(text || ''); return m ? { cost: '', from: 'graveyard', dredge: Number(m[1]), text: `Dredge ${m[1]}: instead of your next draw, mill ${m[1] === '1' ? 'a card' : `${m[1]} cards`} and return this to your hand.`, do: [] } : null; } },
  // Paid as the spell is cast, like kicker (mana.js kickerOf); what they do is in drafter-keywords.js and sandbox.js
  squad: { glossary: 'squad', rules: 'drafted' },
  replicate: { glossary: 'replicate', rules: 'drafted' },
  casualty: { glossary: 'casualty', rules: 'drafted' },
  conspire: { glossary: 'conspire', rules: 'drafted' },
  backup: { glossary: 'backup', rules: 'drafted' },
  morbid: { glossary: 'morbid', rules: 'condition' },
  landfall: { glossary: 'landfall', rules: 'condition' },
  scry: { glossary: 'scry', rules: 'action' },
};

// What an "Equip <kind>" restricts to: '' none, 'Hero', 'Legendary'; null when it isn't understood.
export function equipOnly(words) {
  const w = String(words || '').trim();
  if (!w) return '';
  if (/^legendary creature$/i.test(w)) return 'Legendary';
  if (/^commander$/i.test(w)) return 'commander'; // Commander's Plate
  const m = /^([A-Z][a-z]+)$/.exec(w);
  return m ? m[1] : null;
}
function zombieCopy(text, word, spec, what) {
  const m = new RegExp(`^${word} ((?:\\{[^}]+\\})+)`, 'm').exec(text || '');
  return m ? { cost: `${m[1]}, exile`, from: 'graveyard', speed: 'sorcery', text: `${word} ${m[1]}: ${what}.`, do: [{ graveyardCopy: { ...spec, addType: 'Zombie' } }] } : null;
}
function cycle(text, word, effect, what) {
  const m = new RegExp(`^${word} ((?:\\{[^}]+\\})+)`, 'm').exec(text || '');
  return m ? { cost: `${m[1]}, discard`, from: 'hand', text: `${word} ${m[1]}: ${what}`, do: [effect] } : null;
}

function altCost(text, word) {
  const six = new RegExp(`^${word}—Pay six \\{C\\}`, 'm').test(text || ''); // Emrakul, the World Anew
  if (six) return { cost: '{C}'.repeat(6) };
  const m = new RegExp(`^${word}[ —]*((?:\\{[^}]+\\})+)(?:, [Pp]ay (\\d+) life)?`, 'm').exec(text || '');
  return m ? { cost: m[1], ...(m[2] && { life: Number(m[2]) }) } : null;
}

export const keywordNames = () => Object.keys(KEYWORDS);
