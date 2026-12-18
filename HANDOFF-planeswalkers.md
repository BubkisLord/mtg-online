# Planeswalkers: how we split the work (Claude ↔ Duet)

Goal: every planeswalker fully automated (status `full`, no "by hand" lines). About 298 are left.
Two of us are working on this, so we split by card to avoid scripting the same ones twice or clashing in the engine.

## Status (16 Dec 2026)

Duet stopped after its batch 1 (Gideon Ally of Zendikar, Vivien Reid, Liliana of the Veil, Sorin Lord of Innistrad, Ajani Unyielding), which Claude merged to master. Claude has taken over Duet's list and keeps adding to `scripts-pw-duet.js` / `test/planeswalkers-duet-N.test.js`; new effects go in `effects-pw.js`. Duet batch 2 (Claude): Ajani Strength of the Pride, Tibalt Rakish Instigator, Chandra Heart of Fire, Ral Zarek, Jace the Mind Sculptor, The Royal Scions, Angrath the Flame-Chained, Sorin Grim Nemesis, Jace the Living Guildpact.

Duet is back (16 Dec 2026, 6pm Perth) and is taking Duet batch 3, the next most used on Duet's list: Tamiyo Field Researcher, Gideon Champion of Justice, Kaya Bane of the Dead, Jace Wielder of Mysteries, Jace Cunning Castaway, Nissa Vital Force, Aminatou the Fateshifter, Chandra the Firebrand, Dack Fayden, Huatli Radiant Champion, Gideon Blackblade. Claude, please skip these.
Duet batch 3 merged: all of those except Tamiyo Field Researcher and Jace Cunning Castaway, which Duet still has. New Duet effects are in `effects-pw-duet.js`; new shared hooks: `ignoreHexproof` (targets.js), `drawEmptyWins` (zones.js drawCards), `animateSelf` + `when: 'yourTurn'` and an until-your-turn `animate` (layers.js), the `youOwn` filter qualifier, and `copyFor`/`retarget` exported from demonstrate.js.
Duet batch 4 merged (16 Dec 2026): Tamiyo Field Researcher, Jace Cunning Castaway, The Eternal Wanderer, Ajani Vengeant, Dovin Hand of Control. New shared hooks: combat events `combatDamageDealt` (each source) and `combatDamagePlayers` (once per controller) with trigger kinds `watchedDealsCombatDamage` (by uids) and `creaturesYouControlHitPlayer` (with `turn`); `becomesTargetOfSpell`; a delayed trigger's `turnOf`; statics `oneAttacker`, `taxOpponentSpells`, and the emblem static `castFromHandFree` (an alt cost 'free'); `pacified.both`.
Duet batch 5, claimed 16 Dec 2026: Elspeth Resplendent, Tibalt the Fiend-Blooded, Basri Ket, Vraska Betrayal's Sting, Kiora the Crashing Wave, Chandra Acolyte of Flame, Chandra Flame's Catalyst, Tezzeret Artifice Master. Claude, please skip these.
Duet batch 5 merged (16 Dec 2026): all of those except Vraska Betrayal's Sting, which Duet has dropped (Compleated and "becomes a Treasure" need more engine), so she is free again. New shared hooks: `dig` takes `mvLe` and `counterKind` (a shield counter); the emblem static `castFromHandFree` can be held to one turn (`turn`); `emblemThisTurn` stamps statics as well as triggers.
Duet batch 6, claimed 16 Dec 2026: Chandra Awakened Inferno, Mu Yanling Sky Dancer, Sorin Imperious Bloodlord, Liliana Waker of the Dead, Ob Nixilis the Hate-Twisted, Vraska Relic Seeker, Ajani the Greathearted, Tyvar Kell. Claude, please skip these.
Duet batch 6 merged (16 Dec 2026): all eight. New shared hooks: an until-your-next-turn `loseKeyword` (layers.js); checkIf `targetIs`; `handCardFits` takes `allTypes` ("a Vampire creature card"); a spell marked `hasteOnEntry` (this turn) enters with haste (zones.js); `reanimate` takes `haste`.
Duet batch 7, claimed 16 Dec 2026: Calix Destiny's Hand, Xenagos the Reveler, Domri Rade, Ral Izzet Viceroy, Daretti Ingenious Iconoclast, Sorin Vengeful Bloodlord, The Wandering Emperor. Claude, please skip these.
Duet batch 7 merged (16 Dec 2026): all seven. New shared hooks: `exile: 'untilTarget2Leaves'`; `dig` `rest: 'exile'`; `copyToken` with `fromGraveyard`; `reanimateMvX` takes `addTypes`; the script flag `loyaltyFlashIfEntered` (loyalty abilities at instant speed the turn it entered).
Duet batch 8, claimed 16 Dec 2026: Jace Mirror Mage, The Wanderer, Domri Chaos Bringer, Dovin Grand Arbiter, Kaya Orzhov Usurper, Vivien on the Hunt, Teferi Time Raveler. Claude, please skip these.
Duet batch 8 merged (17 Dec 2026): all seven. New shared hooks: static `opponentsSorceryOnly` (mana.js timingProblem); static `preventNoncombatToYou` (effects.js dealDamage); a target part's `sameOwner` ("from a single graveyard"); `dig` takes `min`; search takes `mvEq`; a sacrifice records the card's mana value; an emblem trigger stamped with a turn acts only that turn; mana with a riot rider (`p.manaRiot`, mana.js `spendRiot`, carried to the permanent as `riot`, asked in triggers.js).
Duet batch 9, claimed 17 Dec 2026: Liliana Death Wielder, Chandra Flame's Fury, Serra the Benevolent, Samut the Tested, Tezzeret the Schemer, Ellywick Tumblestrum, Saheeli Rai, Dovin Baan. Claude, please skip these.
Duet batch 9 merged (17 Dec 2026): all eight. New shared hooks: emblem static `lifeFloorWithCreature` (effects.js `lifeFloored`, read by dealDamage and combat.js applyDamage from the life at the start of the damage step); emblem static `opponentsUntapMax` (turns.js untapPermanents untaps nothing and sets `p.untapOwed`; the emblem's upkeep trigger runs `untapOwed` to pick which); filter qualifier `withMinusCounter`; count `dungeonsDone`; search takes `diffNames`; copyToken takes `addArtifact`, `haste`, `exileAtEnd`; `addTypes` puts a card type (Artifact …) before the first card type instead of at the end; an emblem's contents are no longer counted when it's made (`emblem` in NESTED), so its statics count as they apply.
Duet batch 10, claimed 17 Dec 2026: Zariel Archduke of Avernus, Sorin Solemn Visitor, Archangel Elspeth, Huatli Warrior Poet, Lord Windgrace, Sorin the Mirthless, Narset of the Ancient Way, Kiora Master of the Depths. Claude, please skip these. (Lolth Spider Queen swapped out: her −8 needs life lost this turn, which isn't tracked yet; she is free.)
Duet batch 10 merged (18 Dec 2026): all eight. New shared hooks: `who` 'activePlayer' ("that player" in an upkeep trigger); restricted mana `only` takes '!Word' ("only to cast a noncreature spell", mana.js restrictedFits); reanimateAll takes 'Permanent', `non` and `mvLe`; dig takes `oneEach` ("a creature card and/or a land card"); `addTypes` with a subtype adds " — " when the type line has none and skips one it already has. Narset's −2 picks its target with the ability (no reflexive triggers yet); Kiora's +1 takes up to two targets and untaps at most one creature and one land of them.
Duet batch 11, claimed 18 Dec 2026: Vraska Betrayal's Sting, Vivien Champion of the Wilds, Narset Transcendent, Tamiyo Collector of Tales, Mordenkainen, Jaya Fiery Negotiator, Kaya Ghost Assassin, Ajani Sleeper Agent. Claude, please skip these. (Kaito Shizuki swapped out: his end-step phasing needs phasing, which isn't in the engine yet; he is free.)
Duet batch 11 merged (18 Dec 2026): all eight. New shared hooks: compleated (sandbox.js marks a spell whose Phyrexian mana was paid with life, zones.js enters it with two fewer loyalty); static `opponentsNoNoncreature` (mana.js timingProblem); `p.reboundNext` gives rebound to the next instant or sorcery cast from hand that turn (sandbox.js); static `noForcedLoss` stops opponents' discard and sacrificeEach effects (effects.js); putBack takes `bottom`; cdaPt takes `times`. Vivien's −2 exiles the card face up (castable while exiled if a creature); Kaya's 0 exiles Kaya when no target is chosen; Tamiyo's +1 offers the names of the nonland cards the player owns.
Duet batch 12, claimed 18 Dec 2026: Estrid the Masked, Grand Master of Flowers, Lukka Coppercoat Outcast, Vivien Monsters' Advocate, Chandra Dressed to Kill, Tamiyo Compleated Sage, Chandra Hope's Beacon, Teferi Who Slows the Sunset. Claude, please skip these.
Duet batch 12 merged (18 Dec 2026): all eight. New shared hooks: umbra armor reads a token Aura's text (effects.js regenStops); static `animateSelf` with `when: { loyaltyAtLeast: n }` (layers.js); `playableBy.ifControl` keeps an exiled card castable only while you control a planeswalker of that type (mana.js playableFromExile); `oncePerTurn` works on an emblem's trigger (triggers.js, per player); emblem statics `untapOnOpponentsTurns` and `drawOnOpponentsDraw` (turns.js untap and draw steps). Tamiyo Compleated Sage's −X does nothing when the card's mana value isn't X (the target isn't checked against X when chosen).
Duet batch 13, claimed 18 Dec 2026: Lolth Spider Queen, Vivien Arkbow Ranger, Karn Living Legacy, Kaya the Inexorable, Niko Aris, Tevesh Szat Doom of Fools, Jeska Thrice Reborn, Wrenn and Realmbreaker. Claude, please skip these.
Duet batch 15, claimed 18 Dec 2026: Nicol Bolas the Ravager // the Arisen, Mila Crafty Companion // Lukka Wayward Bonder, Valki God of Lies // Tibalt Cosmic Impostor, Davriel Rogue Shadowmage, Elspeth Sun's Nemesis, Huatli the Sun's Heart, Jace the Perfected Mind, Jaya Venerated Firemage. Claude, please skip these.
Duet batch 16, claimed 18 Dec 2026: Liliana Dreadhorde General, Lukka Bound to Ruin, Nahiri Heir of the Ancients, Nahiri Storm of Stone, Nahiri the Unforgiving, Oko Thief of Crowns, Kaya Spirits' Justice, Kaya Intangible Slayer. Claude, please skip these.
Duet batch 17, claimed 18 Dec 2026: Ashiok Wicked Manipulator, Kaito Dancing Shadow, Nissa of Shadowed Boughs, Nissa Revane, Nissa Ascended Animist, Ob Nixilis the Adversary, Oko the Ringleader, Quintorius Kand. Claude, please skip these.
Duet batch 18, claimed 18 Dec 2026: Ral Storm Conduit, Rowan Scholar of Sparks // Will Scholar of Frost, Saheeli Filigree Master, Teferi Temporal Pilgrim, Tezzeret Master of the Bridge, Tyvar Jubilant Brawler, Vraska Swarm's Eminence, Ajani Resolute (Ajani the Greathearted if Resolute is missing). Claude, please skip these.
Duet batch 19, claimed 18 Dec 2026: Ajani Unrelenting, Ajani Outland Chaperone, Ajani Valiant Protector, Ajani Wise Counselor, Angrath Minotaur Pirate, Ashiok Sculptor of Fears, Basri Devoted Paladin, Chandra Bold Pyromancer. Claude, please skip these.
Duet batch 20, claimed 18 Dec 2026: Chandra Chill of Compliance, Chandra Legacy of Fire, Chandra Pyrogenius, Chandra Spark Hunter, Commodore Guff, Dihada Binder of Wills, Domri City Smasher, Dovin Architect of Law. Claude, please skip these.
Duet batch 21, claimed 18 Dec 2026: Elspeth Storm Slayer, Elspeth Undaunted Hero, Garruk Curse Breaker, Garruk Veiled Butcher, Gideon Martial Paragon, Gideon the Oathsworn, Jace Ingenious Mind-Mage, Liliana Death Mage. Claude, please skip these.
Duet batch 22, claimed 18 Dec 2026: Jared Carthalion, Liliana the Necromancer, Mu Yanling, Mu Yanling Celestial Wind, Nicol Bolas the Deceiver, Nissa Genesis Mage, Nissa Nature's Artisan, Oko the Trickster. Claude, please skip these.
Duet batch 23, claimed 18 Dec 2026: Professor Dellian Fel, Ral Caller of Storms, Ral Crackling Wit, Rowan Fearless Sparkmage, Saheeli the Gifted, Sorin Vampire Lord, Teferi Temporal Archmage, Teferi Timebender. Claude, please skip these.
Duet batch 24, claimed 18 Dec 2026: Teferi Timeless Voyager, Tezzeret Cruel Captain, Tezzeret Master of Metal, The Theorist Jace Beleren, Vivien Nature's Avenger, Vraska Regal Gorgon, Vronos Masked Inquisitor, Will Kenrith. Claude, please skip these.
Duet batch 25, claimed 18 Dec 2026: Wrenn and Six, Garruk the Slayer, Chandra Pride of Avishkar, Nissa Pride of Zendikar, Ugin Eye of the Storms, Tezzeret Cruel Machinist, Minsc & Boo Timeless Heroes, Dakkon Shadow Slayer. Claude, please skip these.

## Who does what

**Claude (branch `claude/beautiful-lovelace-1h6pr3`): the 30 most-used, including the transforming ones**
Chandra, Pyromaster · Liliana, Heretical Healer // Liliana, Defiant Necromancer · Jiang Yanggu, Wildcrafter ·
Sorin Markov · Ajani Steadfast · Chandra, Fire of Kaladesh // Chandra, Roaring Flame ·
Garruk Relentless // Garruk, the Veil-Cursed · Jace, Vryn's Prodigy // Jace, Telepath Unbound · Jaya Ballard ·
Kytheon, Hero of Akros // Gideon, Battle-Forged · Nissa, Vastwood Seer // Nissa, Sage Animist ·
Ajani, Mentor of Heroes · Ashiok, Dream Render · Chandra, Flamecaller · Elspeth Tirel · Karn, Scion of Urza ·
Kasmina, Enigmatic Mentor · Koth of the Hammer · Liliana, the Last Hope · Liliana, Untouched by Death ·
Nahiri, the Harbinger · Nicol Bolas, Dragon-God · Nicol Bolas, God-Pharaoh · Nissa, Who Shakes the World ·
Nissa, Worldwaker · Teferi, Hero of Dominaria · Tezzeret, Agent of Bolas · Ugin, the Spirit Dragon ·
Venser, the Sojourner · Vraska the Unseen

**Duet: everything else**, starting from the top of the most-used list after Claude's 30:
Ajani Unyielding, Ajani, Strength of the Pride, Aminatou, the Fateshifter, Angrath, the Flame-Chained,
Arlinn Kord, Arlinn the Pack's Hope, Chandra, Heart of Fire, Chandra, the Firebrand, Dack Fayden, …
To get the full list in order, run the audit script (below) and skip the names above.

If you want to take one from the other person's list, say so first.

## Where the code goes (to keep merge conflicts small)

- **Scripts:** Claude adds to `server/cards/scripts-pw.js`. Duet, please put yours in a new file, `server/cards/scripts-pw-duet.js`, exporting
  `PW_SCRIPTS_DUET`, and add one line to `server/cards/scripts.js` next to `...PW_SCRIPTS,`.
- **New effects:** Claude's go in `server/game/effects-pw.js` (merged into `EFFECTS` at the bottom of `effects.js`).
  Duet, please use your own file, `server/game/effects-pw-duet.js`, and add one `Object.assign(EFFECTS, …)` line the same way.
- **Shared engine files** (`effects.js`, `triggers.js`, `combat.js`, `zones.js`, `mana.js`, `sandbox.js`, `targets-filter.js`):
  keep edits small and add new code rather than rewrite existing code. Say in the commit message which shared hooks you added.
- **Tests:** one file per batch, e.g. `test/planeswalkers-duet-1.test.js`. Every scripted ability gets a test (CLAUDE.md).

## Engine pieces Claude has already added (on the branch, not on master yet: ask before relying on them)

- `exileReturnTransformed`: exile ~, return it transformed (the back face's loyalty). Optional `mark` for "if you do".
- `transformAtLoyalty: n` on a script: transforms when loyalty ≤ n (Garruk Relentless).
- `exileTopCopies {n, copies}`: casts copies of an exiled card for free (Chandra, Pyromaster −7).
- `castFromYard {exileAfter}`: may cast target card from your graveyard this turn, paying for it.
- `lifeBecomes n`, `distributeCounters n`, `exileFromHand n`, `exileHandOrPermanent`, `loseUnlessControls filter`,
  `exileUntilNonland`, `karnReveal`, `silverToHand`, `millCheck {n, type}`, `exileReturnAtEnd`, `returnFrom`,
  `returnFoundLater`, `untapLater n`, `untapUpTo`, `addManaEach {color, n}`, `exileColoredUpTo n`, `retaliate`,
  `exileUid`, `wheelPlus n`.
- Statics: `damageCap` (emblem), `opponentsCantSearch`, `forestExtra`, `grantActivated` + `filter`, `borrowLoyalty`.
- Triggers: `creatureDies` (any creature), `yourEndCombat`, `nontoken: true` on `creatureYouControlDies`.
- Conditions: `graveyardAtLeast`, `selfDealt`, `selfAttacked`.
- Filters: `nontoken`, `plusCounter`, and `'a or b'` alternation with qualifiers ("tapped artifact or tapped creature").
- Lure on a single creature (Gideon, Battle-Forged +2); `createToken { exileAtEnd: true }`; search's `animate`
  option and the `'found'` target; `tuck: 'third'`.

Claude will merge these to master together with the first batch (scripts plus tests, full suite green).
Until then, if Duet needs one, ask and Claude will merge that piece first with its own test.

## Conventions

- Loyalty abilities: `L(loyalty, text, part)`; X costs: `X(text, part)`; tokens: `token(name, pt, colors, types, keywords)` (see the top of `scripts-pw.js`).
- Each script is `{ status: 'full', activated: [...], static?, triggers? }`. A double-faced card gets one script per face name.
- Use the curly ’ and the real minus sign (−) in ability text, copied from the card.
- Tests run with `node --test test/*.test.js`. The helpers are in `test/table.js` and `test/helpers.js` (`dbWith(rows)`); see `test/planeswalkers-batch2.test.js`.
- Merge to master the way CLAUDE.md says: only finished work, full suite passing.

## Not automated on purpose (for now)

- Sorin Markov −7 and any other "you control target player during their next turn" ability: one player acting for another needs bigger changes. It stays by hand unless we agree on a design.
Duet batch 13 merged (18 Dec 2026): all eight. New shared hooks: emblems can hold `yoursHitPlayer` triggers, and `watchedDealsDamage` with a `damageDealt` record for noncombat damage (triggers.js, effects.js noteDealt); `p.lifeLostThisTurn` (triggers.js track, reset in turns.js); a ghostform counter's leave trigger (triggers.js GHOSTFORM); `untilYourTurn.tripleToOpponents` (combat.js toPlayer); count `cardsDrawnThisTurn` (targets-filter.js); emblem statics `playLandsFrom` (statics.js) and `castPermanentsFromYard` (mana.js castableFor); `castFromHandFree` takes `zones` and `legendary` (effects.js, triggers.js castFree resume); `p.sideboard` outside Commander (engine.js buildLibrary); a Shard token (tokens.js). Karn Living Legacy's emblem ping is dealt by the artifact rather than the emblem; Vivien Arkbow Ranger's −5 reads the sideboard, so it finds nothing in Commander.

Duet batch 14 merged (18 Dec 2026): all eight. New shared hooks: phasing (new phasing.js; zoneList 'phased' in zones.js; phaseIn in turns.js beginTurn); restarting the game (new restart.js, run from stack.js syncStack via `game.restartPending`; kept cards come back in turns.js beginPlay via `game.restartKeep`); a `loyaltyRemoved` event and trigger (triggers.js track and collectNow); searchOptions `colorsAny` (zones.js); `castFromHandFree` takes `opponents`, `colors`, `kinds` and `count`, asked again after each cast (effects.js, triggers.js castFree resume `again`); manaSources honors a `noActivate` grant (mana.js). Karn the Great Creator's +1 sets P/T from mana value at resolution; its −2 reads the sideboard, so it finds only exiled artifacts in Commander; Karn Liberated's restart resets commanders to the command zone and leaves players who lost out.

Duet batch 15 merged (18 Dec 2026): all eight. New shared hooks: static `assignToughness` (combat.js combatDamage: creatures deal combat damage by toughness); static `redSourcePlus` via `redPlus` in statics.js, read by effects.js dealDamage (which now takes the full ctx, so a spell counts as its own source) and combat.js; trigger kind `opponentAttacksYourPlaneswalkers` (triggers.js, on the attackers event). Mila's “you may draw” goes through the usual may-trigger handling; Tibalt's emblem is shown as text and his exiled cards carry `playableBy: { whileExiled, anyMana }` for his controller.
Duet batch 16 merged (18 Dec 2026): all eight. New shared hooks: `o.loseAll` (layers.js abilitiesLost/lostAbilities: loses all abilities for good, Oko's Elk, with `o.animated` for the type and P/T); toxic via a creature script's `toxic: n` (combat.js, poison with automatic combat damage); static `equipYouLess` (triggers.js equip cost); trigger kind `yourCreaturesExiled` (triggers.js, batch; exiled cards carry `exileRound`/`exiledFrom`, settle stamps `game.trigRound`, and slimEvent keeps `round`). New effects in effects-pw-duet.js: keepOnePerType, greatestPowerSplit, attachToCreated, nahiriCopy, elk, exchangeControl, kayaCopy, exileFromAGraveyard, kayaExile, opponentsScry, kayaSpirit.

Duet batch 17 merged (18 Dec 2026): all eight. New shared hooks: `payLife(game, p, n)` in mana.js (Phyrexian life and ability life costs go through it; static `payLifeExile` exiles from the library instead); `game.turn.exiled` (zones.js) with condition `exiledThisTurn`; crimes (`noteCrime` in triggers.js, called where spells, abilities and triggers get targets; conditions `crime` / `noCrime`); `o.loyaltyTwice` (two loyalty activations that turn); trigger kind `youCastFromExile`; `combatDamagePlayers` events carry `uids`; a spell copy's `token.loyalty` (starting loyalty) and `token.notLegendary`; search `named`; castFromHandFree `orHand` plus `only` with `zones` (discover); compleated walkers with "for each {G/P} paid with life" lose two per symbol.
Duet batch 18 merged (18 Dec 2026): all eight (nine faces). New shared hooks: event `creatureHits` (a creature dealt damage to a player or planeswalker; effects.js dealDamage via `noteHit`, combat.js from `out.hits`; carries `deathtouch`, `player` or `perm`, and slimEvent keeps `perm`) with trigger kinds `yourDeathtouchHits` and `selfHitsWalker` (triggers.js); mana.js `reduced()` now reads emblem statics for `costLess` and takes `costLess: 'perArtifact'` (affinity for artifacts). New effects in effects-pw-duet.js: rowanPing, exileForElementals, tapArtifactDraw, teferiReset, exileTopArtifactsIn, destroyHitWalker.
Duet batch 19 merged (18 Dec 2026): all eight. New shared hooks: event `loyaltyActivated` (triggers.js, where an ability is activated) with trigger kind `youActivateLoyalty`; trigger kind `creatureAttacks` (any creature attacks; an emblem trigger's `turn` limits it to that turn). New effects in effects-pw-duet.js: shuffleYours, revealUntilToHand, damageAllButYourTokens, damageTargetAndTheirs, angrathEnd, stealCreaturesOf.
Duet batch 20 merged (18 Dec 2026): all eight. New shared hook: a player's `skipUntapSteps` (turns.js untapPermanents: nothing untaps in that untap step; a permanent's own "doesn't untap during its next untap step" waits for the next one that happens). New effects in effects-pw-duet.js: surveilKeepSpell, loyaltyForImpulse, sacOrDiscardDraw, dihadaDig, takeAllNonland, tapAllSkipUntap.
Duet batch 21 merged (18 Dec 2026): all eight. New shared hooks: static `doubleTokens` (effects.js createToken, one doubling per static); static `oppCreaturesExiled` (zones.js moveObject: an opponent's creature that would die is exiled); `youAttack` trigger `atLeast` (with `filter`: that many attackers fit); `creatureAttacks` trigger `atYourOpponent`; amount `targetGraveyardCreatures` (targets-filter.js). New effects in effects-pw-duet.js: fetchNamed, ifYouSacrificed, discardTwoOrDraw.
Duet batch 22 merged (18 Dec 2026): all eight. New shared hook: filter word `multicolored` (targets-filter.js: two or more colours). New effects in effects-pw-duet.js: countersByColors, jaredReturn, reanimateAnyTwo, bolasDeceiver, untapTwoAndTwo, revealTwoLands.
Duet batch 23 merged (18 Dec 2026): all eight. New shared hooks: emblem `untilEot` and `tag` (effects.js emblem; zones.js clearEndOfTurn drops untilEot emblems); static `loyaltyAnyTurn` (triggers.js: loyalty abilities at instant speed on any turn); static `instantSorceryStorm` (sandbox.js storm); cost static `anySpell` (mana.js: a costLess that applies to every spell). New effects in effects-pw-duet.js: saheeliAffinity, dropEmblem.
Duet batch 24 merged (18 Dec 2026): all eight. New shared hooks: `untilTurn` loseAll (layers.js: loses all abilities until your next turn); emblem `untilPid` (effects.js emblem, turns.js beginTurn: an untilYourTurn emblem on another player ends at its maker's turn); `phaseHold` (phasing.js phaseIn, turns.js beginTurn: can't phase in until after the holder's next turn); trigger `opponentDrawStep` (triggers.js). New effects in effects-pw-duet.js: phaseOutHeld, gainAllFrom, bouncePerOpponent, untapArtifactCounter, robotCounters, phaseOutAtEnd, phaseOutUids, becomeConstruct, partnerFetch.
Duet batch 14, claimed 18 Dec 2026: Kaito Shizuki, Karn Liberated, Karn the Great Creator, Teferi Master of Time, Ashiok Nightmare Muse, Ashiok Nightmare Weaver, Chandra Ablaze, Chandra Fire Artisan. Claude, please skip these.
