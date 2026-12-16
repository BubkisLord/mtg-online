// The last cards keeping the Middle-earth precons (LTR, LTC) off 100%. Effects in game/effects-me2.js.
const FOOD = { kind: 'Food' };
const WRAITH = { name: 'Wraith', pt: [3, 3], colors: ['B'], types: 'Token Creature — Wraith', keywords: ['menace'], text: '' };

export const ME2_SCRIPTS = {
  'Bitter Downfall': { status: 'full', costLessDamaged: 3, spell: [{ target: 'creature', text: 'Destroy target creature. Its controller loses 2 life.', do: [{ destroy: true }, { loseLife: 2, to: 'targetController' }] }] },
  'East-Mark Cavalier': { status: 'full', static: [{ damageDestroys: 'Goblin|Orc' }] },
  // the Food mana ability goes on the stack here (a short window), not straight into the pool
  'Gilded Goose': { status: 'full', triggers: [{ on: 'etb', text: 'When this creature enters, create a Food token.', do: [{ createToken: FOOD }] }],
    activated: [
      { cost: '{1}{G}, {T}', text: '{1}{G}, {T}: Create a Food token.', do: [{ createToken: FOOD }] },
      { cost: '{T}', sacrificeCost: 'artifact.you.Food', text: '{T}, Sacrifice a Food: Add one mana of any color.', do: [{ addManaCombo: { n: 1 } }] },
    ] },
  'Fires of Mount Doom': { status: 'full', triggers: [
    { on: 'etb', target: 'creature.notYou', text: 'When Fires of Mount Doom enters, it deals 2 damage to target creature an opponent controls. Destroy all Equipment attached to that creature.', do: [{ damage: 2 }, { destroyAttached: 'Equipment' }] },
  ], activated: [{ cost: '{2}{R}', text: '{2}{R}: Exile the top card of your library. You may play that card this turn. When you play a card this way, Fires of Mount Doom deals 2 damage to each player.', do: [{ impulse: 1, onPlayDamageEach: 2 }] }] },
  'The Black Gate': { status: 'full', entersTapped: { payLife: 3 }, activated: [{ cost: '{1}{B}, {T}', target: 'creature', text: '{1}{B}, {T}: Choose a player with the most life or tied for most life. Target creature can\'t be blocked by creatures that player controls this turn.', do: [{ unblockableByMostLife: true }] }] },
  Lignify: { status: 'full', static: [{ loseAbilities: true }, { basePt: [0, 4], filter: 'creature.enchanted' }, { setSubtype: 'Treefolk', filter: 'creature.enchanted' }] },
  'Lord of the Nazgûl': { status: 'full', static: [{ protectFromRingBearers: true }], triggers: [
    { on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'], text: 'Whenever you cast an instant or sorcery spell, create a 3/3 black Wraith creature token with menace. Then if you control nine or more Wraiths, Wraiths you control have base power and toughness 9/9 until end of turn.',
      do: [{ createToken: WRAITH }, { basePt: [9, 9], to: 'all:creature.you.Wraith', onlyIf: { control: 'creature.you.Wraith', n: 9 } }] },
  ] },
  'The Balrog of Moria': { status: 'full', cycled: { text: 'When you cycle this card, create two Treasure tokens.', do: [{ createToken: { kind: 'Treasure', n: 2 } }] },
    triggers: [{ on: 'dies', target: 'creature.notYou', upTo: 7, text: 'When The Balrog of Moria dies, you may exile it. When you do, for each opponent, exile up to one target creature that player controls.',
      do: [{ may: { prompt: 'exile The Balrog of Moria (and the creatures chosen, one per opponent)?', do: [{ balrogExile: true }] } }] }] },
  Dusk: { status: 'full', spell: [{ text: 'Destroy all creatures with power 3 or greater.', do: [{ destroyAll: { filter: 'creature.power3' } }] }] },
  Dawn: { status: 'full', spell: [{ text: 'Return all creature cards with power 2 or less from your graveyard to your hand.', do: [{ yardCreaturesToHand: 2 }] }] },
  'Devastation Tide': { status: 'full', spell: [{ text: "Return all nonland permanents to their owners' hands.", do: [{ bounceAll: 'permanent.nonland' }] }] },
  'Riders of Rohan': { status: 'full', triggers: [{ on: 'etb', text: 'When this creature enters, create two 2/2 red Human Knight creature tokens with trample and haste.', do: [{ createToken: { name: 'Human Knight', pt: [2, 2], colors: ['R'], types: 'Token Creature — Human Knight', keywords: ['trample', 'haste'], text: 'Trample, haste', n: 2 } }] }] },
  'Flamerush Rider': { status: 'full', triggers: [{ on: 'attacks', target: 'creature.attacking.other', text: 'Whenever this creature attacks, create a token that\'s a copy of another target attacking creature and that\'s tapped and attacking. Exile the token at end of combat.', do: [{ copyAttacking: true }] }] },
  'Mystic Confluence': { status: 'full', choose: 3, repeatModes: true, modes: [
    { target: 'spell', text: 'Counter target spell unless its controller pays {3}', do: [{ counterUnless: '{3}' }] },
    { target: 'creature', text: "Return target creature to its owner's hand", do: [{ toHand: true }] },
    { text: 'Draw a card', do: [{ draw: 1 }] },
  ] },
  'Inscription of Abundance': { status: 'full', kicker: true, kickedChooseAny: true, modes: [
    { target: 'creature', text: 'Put two +1/+1 counters on target creature', do: [{ addCounter: 2 }] },
    { target: 'player', text: 'Target player gains X life, where X is the greatest power among creatures they control', do: [{ gainLife: { forEach: 'greatestPowerTargetPlayer' }, to: 'target' }] },
    { target: 'creature.you', target2: 'creature.notYou', text: "Target creature you control fights target creature you don't control", do: [{ fight: 'targets' }] },
  ] },
  'Sylvan Offering': { status: 'full', choose: 2, chooseMin: 1, modes: [
    { target: 'opponent', text: 'Choose an opponent. You and that player each create an X/X green Treefolk creature token', do: [
      { createToken: { name: 'Treefolk', pt: [{ forEach: 'X' }, { forEach: 'X' }], colors: ['G'], types: 'Token Creature — Treefolk', keywords: [], text: '' } },
      { createToken: { name: 'Treefolk', pt: [{ forEach: 'X' }, { forEach: 'X' }], colors: ['G'], types: 'Token Creature — Treefolk', keywords: [], text: '' }, to: 'target' }] },
    { target: 'opponent', text: 'Choose an opponent. You and that player each create X 1/1 green Elf Warrior creature tokens', do: [
      { createToken: { name: 'Elf Warrior', pt: [1, 1], colors: ['G'], types: 'Token Creature — Elf Warrior', keywords: [], text: '', n: { forEach: 'X' } } },
      { createToken: { name: 'Elf Warrior', pt: [1, 1], colors: ['G'], types: 'Token Creature — Elf Warrior', keywords: [], text: '', n: { forEach: 'X' } }, to: 'target' }] },
  ] },
  'Selfless Squire': { status: 'full', static: [{ growOnPrevented: true }], triggers: [{ on: 'etb', text: 'When this creature enters, prevent all damage that would be dealt to you this turn.', do: [{ preventAllToYou: true }] }] },
  'Harsh Mentor': { status: 'full', triggers: [{ on: 'opponentActivates', text: "Whenever an opponent activates an ability of an artifact, creature, or land on the battlefield, if it isn't a mana ability, this creature deals 2 damage to that player.", do: [{ damage: 2, to: 'eventPlayer' }] }] },
  'Visions of Glory': { status: 'full', flashbackLessCommanderMv: true, spell: [{ text: 'Create a 1/1 white Human creature token for each creature you control.', do: [{ createToken: { name: 'Human', pt: [1, 1], colors: ['W'], types: 'Token Creature — Human', keywords: [], text: '', n: { forEach: 'creature.you', times: 1 } } }] }] },
};
