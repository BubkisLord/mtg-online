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
};
