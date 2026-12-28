/**
 * R reinforce + U summon success paths.
 */
import { describe, expect, it } from 'vitest'
import {
  advanceBattlePhase,
  listBattleReinforceOptions,
  listBattleSummonSources,
  listPostBattleReinforceOptions,
  resolveStrike,
  startBattle,
} from '../battle'
import { dispatch } from '../GameEngine'
import { twoPlayerGame, turn1SplitChild } from './helpers'

describe('R reinforce / U summon', () => {
  it('R1–R3: defender can reinforce on turn-4 Recruit when qualified', () => {
    const state = twoPlayerGame(41)
    const alice = state.players[0]!
    const bob = state.players[1]!
    const attacker = state.legions.find((l) => l.playerId === alice.id)!
    const defender = state.legions.find((l) => l.playerId === bob.id)!
    // Marsh: Troll recruits from Ogre (typical Default tree)
    const marsh =
      Object.values(state.variant.board.hexByLabel).find((h) => h.terrain === 'Marsh')?.label ??
      defender.hexLabel
    attacker.hexLabel = marsh
    defender.hexLabel = marsh
    attacker.enteredFrom = 'Bottom'
    defender.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Ogre', hits: 0 },
      { type: 'Ogre', hits: 0 },
    ]
    attacker.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Centaur', hits: 0 },
    ]
    state.caretaker.Troll = Math.max(state.caretaker.Troll ?? 0, 2)
    state.caretaker.Ogre = Math.max(state.caretaker.Ogre ?? 0, 2)

    const battle = startBattle(state, attacker, defender, () => 0.5)
    state.battle = battle
    state.phase = 'Battle'

    const options = listBattleReinforceOptions(state, battle)
    expect(options.length).toBeGreaterThan(0)
    const pick = options.includes('Troll') ? 'Troll' : options[0]!

    battle.turn = 4
    battle.phase = 'Recruit'
    battle.activeHalf = 'defender'
    battle.activePlayerId = bob.id
    battle.defenderReinforced = false
    const heightBefore = defender.creatures.length

    const next = dispatch(state, { type: 'battleReinforce', creatureType: pick })
    expect(next.battle!.defenderReinforced).toBe(true)
    expect(next.battle!.phase).toBe('Move')
    const defAfter = next.legions.find((l) => l.id === defender.id)!
    expect(defAfter.creatures.length).toBe(heightBefore + 1)
    expect(defAfter.creatures.some((c) => c.type === pick)).toBe(true)
    const reinforceUnit = next.battle!.units.find(
      (u) => u.legionId === defender.id && u.creatureType === pick && u.hex == null,
    )
    expect(reinforceUnit).toBeTruthy()
  })

  it('R4: defending win before turn 4 offers post-battle reinforce', () => {
    let state = twoPlayerGame(43)
    const alice = state.players[0]!
    const bob = state.players[1]!
    // Keep Alice's Titan on a separate stack so conceding the fight does not end the game
    const parent = state.legions.find((l) => l.playerId === alice.id)!
    state = dispatch(state, {
      type: 'split',
      parentId: parent.id,
      childCreatures: turn1SplitChild(state, parent),
    })
    const aliceLegs = state.legions.filter((l) => l.playerId === alice.id)
    const attacker = aliceLegs.find((l) => !l.creatures.some((c) => c.type === 'Titan'))!
    const titanStack = aliceLegs.find((l) => l.id !== attacker.id)!
    const defender = state.legions.find((l) => l.playerId === bob.id)!
    const marsh =
      Object.values(state.variant.board.hexByLabel).find((h) => h.terrain === 'Marsh')?.label ??
      defender.hexLabel
    const elsewhere =
      Object.values(state.variant.board.hexByLabel).find(
        (h) => h.terrain === 'Marsh' && h.label !== marsh,
      )?.label ?? titanStack.hexLabel
    attacker.hexLabel = marsh
    defender.hexLabel = marsh
    titanStack.hexLabel = elsewhere
    attacker.enteredFrom = 'Bottom'
    defender.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Ogre', hits: 0 },
      { type: 'Ogre', hits: 0 },
    ]
    attacker.creatures = [
      { type: 'Lion', hits: 0 },
      { type: 'Centaur', hits: 0 },
      { type: 'Ogre', hits: 0 },
    ]
    state.caretaker.Troll = Math.max(state.caretaker.Troll ?? 0, 2)
    state.caretaker.Ogre = Math.max(state.caretaker.Ogre ?? 0, 2)

    const battle = startBattle(state, attacker, defender, () => 0.5)
    state.battle = battle
    battle.attackerCommitted = true
    battle.turn = 2
    battle.defenderReinforced = false
    battle.activePlayerId = alice.id

    state = dispatch(state, { type: 'concedeBattle' })
    expect(state.winnerId).toBeNull()
    expect(state.battle).toBeNull()
    expect(state.pendingPostBattleReinforce?.legionId).toBe(defender.id)

    const opts = listPostBattleReinforceOptions(state, defender.id)
    expect(opts.length).toBeGreaterThan(0)
    const pick = opts.includes('Troll') ? 'Troll' : opts[0]!
    const heightBefore = state.legions.find((l) => l.id === defender.id)!.creatures.length

    state = dispatch(state, { type: 'postBattleReinforce', creatureType: pick })
    expect(state.pendingPostBattleReinforce).toBeNull()
    const defAfter = state.legions.find((l) => l.id === defender.id)!
    expect(defAfter.creatures.length).toBe(heightBefore + 1)
    expect(defAfter.creatures.some((c) => c.type === pick)).toBe(true)
  })

  it('R5: no post-battle reinforce if attacker never committed (conceded on first Move)', () => {
    let state = twoPlayerGame(44)
    const alice = state.players[0]!
    const bob = state.players[1]!
    const parent = state.legions.find((l) => l.playerId === alice.id)!
    state = dispatch(state, {
      type: 'split',
      parentId: parent.id,
      childCreatures: turn1SplitChild(state, parent),
    })
    const aliceLegs = state.legions.filter((l) => l.playerId === alice.id)
    const attacker = aliceLegs.find((l) => !l.creatures.some((c) => c.type === 'Titan'))!
    const titanStack = aliceLegs.find((l) => l.id !== attacker.id)!
    const defender = state.legions.find((l) => l.playerId === bob.id)!
    const marsh =
      Object.values(state.variant.board.hexByLabel).find((h) => h.terrain === 'Marsh')?.label ??
      defender.hexLabel
    const elsewhere =
      Object.values(state.variant.board.hexByLabel).find(
        (h) => h.terrain === 'Marsh' && h.label !== marsh,
      )?.label ?? titanStack.hexLabel
    attacker.hexLabel = marsh
    defender.hexLabel = marsh
    titanStack.hexLabel = elsewhere
    attacker.enteredFrom = 'Bottom'
    defender.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Ogre', hits: 0 },
      { type: 'Ogre', hits: 0 },
    ]
    attacker.creatures = [
      { type: 'Lion', hits: 0 },
      { type: 'Centaur', hits: 0 },
    ]
    state.caretaker.Troll = Math.max(state.caretaker.Troll ?? 0, 2)

    const battle = startBattle(state, attacker, defender, () => 0.5)
    state.battle = battle
    expect(battle.attackerCommitted).toBe(false)
    battle.activePlayerId = alice.id

    state = dispatch(state, { type: 'concedeBattle' })
    expect(state.pendingPostBattleReinforce).toBeNull()
  })

  it('R6: skipping turn-4 reinforce still allows post-battle muster after a win', () => {
    let state = twoPlayerGame(45)
    const alice = state.players[0]!
    const bob = state.players[1]!
    const parent = state.legions.find((l) => l.playerId === alice.id)!
    state = dispatch(state, {
      type: 'split',
      parentId: parent.id,
      childCreatures: turn1SplitChild(state, parent),
    })
    const aliceLegs = state.legions.filter((l) => l.playerId === alice.id)
    const attacker = aliceLegs.find((l) => !l.creatures.some((c) => c.type === 'Titan'))!
    const titanStack = aliceLegs.find((l) => l.id !== attacker.id)!
    const defender = state.legions.find((l) => l.playerId === bob.id)!
    const marsh =
      Object.values(state.variant.board.hexByLabel).find((h) => h.terrain === 'Marsh')?.label ??
      defender.hexLabel
    const elsewhere =
      Object.values(state.variant.board.hexByLabel).find(
        (h) => h.terrain === 'Marsh' && h.label !== marsh,
      )?.label ?? titanStack.hexLabel
    attacker.hexLabel = marsh
    defender.hexLabel = marsh
    titanStack.hexLabel = elsewhere
    attacker.enteredFrom = 'Bottom'
    defender.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Ogre', hits: 0 },
      { type: 'Ogre', hits: 0 },
    ]
    attacker.creatures = [
      { type: 'Lion', hits: 0 },
      { type: 'Centaur', hits: 0 },
      { type: 'Ogre', hits: 0 },
    ]
    state.caretaker.Troll = Math.max(state.caretaker.Troll ?? 0, 2)

    const battle = startBattle(state, attacker, defender, () => 0.5)
    state.battle = battle
    battle.attackerCommitted = true
    battle.turn = 4
    battle.phase = 'Recruit'
    battle.activeHalf = 'defender'
    battle.activePlayerId = bob.id
    battle.defenderReinforced = false

    state = dispatch(state, { type: 'battleSkipReinforce' })
    expect(state.battle!.defenderReinforced).toBe(false)
    expect(state.battle!.phase).toBe('Move')

    state.battle!.activePlayerId = alice.id
    state = dispatch(state, { type: 'concedeBattle' })
    expect(state.winnerId).toBeNull()
    expect(state.pendingPostBattleReinforce?.legionId).toBe(defender.id)
  })

  it('U1–U3: attacker summons Angel from unengaged donor after defender kill', () => {
    let state = twoPlayerGame(42)
    const alice = state.players[0]!
    const bob = state.players[1]!
    // Opening split so Alice has a donor Angel stack
    const parent = state.legions.find((l) => l.playerId === alice.id)!
    state = dispatch(state, {
      type: 'split',
      parentId: parent.id,
      childCreatures: turn1SplitChild(state, parent),
    })
    const aliceLegs = state.legions.filter((l) => l.playerId === alice.id)
    expect(aliceLegs.length).toBe(2)
    const donor = aliceLegs.find((l) => l.creatures.some((c) => c.type === 'Angel'))!
    const attacker = aliceLegs.find((l) => l.id !== donor.id)!
    const defender = state.legions.find((l) => l.playerId === bob.id)!

    const plains =
      Object.values(state.variant.board.hexByLabel).find((h) => h.terrain === 'Plains')?.label ??
      attacker.hexLabel
    attacker.hexLabel = plains
    defender.hexLabel = plains
    // Donor elsewhere, unengaged
    const other =
      Object.values(state.variant.board.hexByLabel).find(
        (h) => h.terrain === 'Plains' && h.label !== plains,
      )?.label ?? donor.hexLabel
    donor.hexLabel = other
    attacker.enteredFrom = 'Bottom'
    attacker.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Lion', hits: 0 },
    ]
    defender.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Ogre', hits: 0 },
    ]

    const battle = startBattle(state, attacker, defender, () => 0.5)
    state.battle = battle
    state.phase = 'Battle'

    const sources = listBattleSummonSources(state, battle)
    expect(sources.some((l) => l.id === donor.id)).toBe(true)

    battle.summonState = 'firstBlood'
    battle.pendingSummon = true
    battle.phase = 'Summon'
    battle.activeHalf = 'attacker'
    battle.activePlayerId = alice.id
    const atkHeight = attacker.creatures.length
    const donorAngels = donor.creatures.filter((c) => c.type === 'Angel').length

    const next = dispatch(state, { type: 'battleSummon', fromLegionId: donor.id })
    expect(next.battle!.attackerSummoned).toBe(true)
    expect(next.battle!.phase).toBe('Move')
    const atkAfter = next.legions.find((l) => l.id === attacker.id)!
    const donorAfter = next.legions.find((l) => l.id === donor.id)!
    expect(atkAfter.creatures.length).toBe(atkHeight + 1)
    expect(atkAfter.creatures.some((c) => c.type === 'Angel')).toBe(true)
    expect(donorAfter.creatures.filter((c) => c.type === 'Angel').length).toBe(donorAngels - 1)
    expect(
      next.battle!.units.some(
        (u) => u.legionId === attacker.id && u.creatureType === 'Angel' && u.hex == null,
      ),
    ).toBe(true)
  })

  it('U5: only ONE Angel summon per player per turn, across battles (Titan; Colossus setSummoned)', () => {
    let state = twoPlayerGame(42)
    const alice = state.players[0]!
    const bob = state.players[1]!
    const parent = state.legions.find((l) => l.playerId === alice.id)!
    state = dispatch(state, {
      type: 'split',
      parentId: parent.id,
      childCreatures: turn1SplitChild(state, parent),
    })
    const aliceLegs = state.legions.filter((l) => l.playerId === alice.id)
    const donor = aliceLegs.find((l) => l.creatures.some((c) => c.type === 'Angel'))!
    const attacker = aliceLegs.find((l) => l.id !== donor.id)!
    const defender = state.legions.find((l) => l.playerId === bob.id)!
    const plainsHexes = Object.values(state.variant.board.hexByLabel)
      .filter((h) => h.terrain === 'Plains')
      .map((h) => h.label)
    attacker.hexLabel = plainsHexes[0]!
    defender.hexLabel = plainsHexes[0]!
    donor.hexLabel = plainsHexes[1]!
    attacker.enteredFrom = 'Bottom'
    attacker.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Lion', hits: 0 },
    ]
    defender.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Ogre', hits: 0 },
    ]
    expect(state.angelSummonedThisTurn).toBe(false)

    const openSummon = (s: typeof state) => {
      const b = s.battle!
      b.summonState = 'firstBlood'
      b.pendingSummon = true
      b.phase = 'Summon'
      b.activeHalf = 'attacker'
      b.activePlayerId = alice.id
    }
    state.battle = startBattle(state, attacker, defender, () => 0.5)
    state.phase = 'Battle'
    openSummon(state)
    const next = dispatch(state, { type: 'battleSummon', fromLegionId: donor.id })
    expect(next.battle!.attackerSummoned).toBe(true)
    expect(next.angelSummonedThisTurn).toBe(true)

    // A second battle in the same turn: the Angel (now in the attacker) must not hop again.
    const atk1 = next.legions.find((l) => l.id === attacker.id)!
    atk1.hexLabel = plainsHexes[1]!
    const other = next.legions.find((l) => l.id === donor.id)!
    other.hexLabel = plainsHexes[2]!
    const def2 = next.legions.find((l) => l.id === defender.id)!
    def2.hexLabel = plainsHexes[2]!
    other.enteredFrom = 'Bottom'
    other.creatures.push({ type: 'Ogre', hits: 0 })
    next.battle = startBattle(next, other, def2, () => 0.5)
    openSummon(next)
    expect(listBattleSummonSources(next, next.battle)).toEqual([])
    const refused = dispatch(next, { type: 'battleSummon', fromLegionId: atk1.id })
    expect(refused.battle!.attackerSummoned).toBe(false)
    expect(refused.legions.find((l) => l.id === atk1.id)!.creatures.some((c) => c.type === 'Angel')).toBe(true)
  })

  it('U4: cannot summon from an engaged donor legion', () => {
    let state = twoPlayerGame(43)
    const alice = state.players[0]!
    const bob = state.players[1]!
    const parent = state.legions.find((l) => l.playerId === alice.id)!
    state = dispatch(state, {
      type: 'split',
      parentId: parent.id,
      childCreatures: turn1SplitChild(state, parent),
    })
    // Also give Bob a second stack by splitting
    const bobParent = state.legions.find((l) => l.playerId === bob.id)!
    state = dispatch(state, { type: 'doneSplit' })
    // End Alice split and do Bob's turn-1 split via advancing — simpler: manually split Bob
    state.phase = 'Split'
    state.activePlayerIndex = state.players.findIndex((p) => p.id === bob.id)
    state = dispatch(state, {
      type: 'split',
      parentId: bobParent.id,
      childCreatures: turn1SplitChild(state, bobParent),
    })

    const aliceLegs = state.legions.filter((l) => l.playerId === alice.id)
    const bobLegs = state.legions.filter((l) => l.playerId === bob.id)
    const donor = aliceLegs.find((l) => l.creatures.some((c) => c.type === 'Angel'))!
    const attacker = aliceLegs.find((l) => l.id !== donor.id)!
    const defender = bobLegs[0]!
    const engager = bobLegs[1]!

    const plains = Object.values(state.variant.board.hexByLabel).find((h) => h.terrain === 'Plains')!
    const hills = Object.values(state.variant.board.hexByLabel).find((h) => h.terrain === 'Hills')!
    attacker.hexLabel = plains.label
    defender.hexLabel = plains.label
    donor.hexLabel = hills.label
    engager.hexLabel = hills.label // engages the donor
    attacker.enteredFrom = 'Bottom'

    const battle = startBattle(state, attacker, defender, () => 0.5)
    state.battle = battle
    expect(listBattleSummonSources(state, battle).some((l) => l.id === donor.id)).toBe(false)
  })

  it('U: denySummon blocks summon phase entry', () => {
    const state = twoPlayerGame(44)
    const alice = state.players[0]!
    const bob = state.players[1]!
    const attacker = state.legions.find((l) => l.playerId === alice.id)!
    const defender = state.legions.find((l) => l.playerId === bob.id)!
    const plains =
      Object.values(state.variant.board.hexByLabel).find((h) => h.terrain === 'Plains')?.label ??
      attacker.hexLabel
    attacker.hexLabel = plains
    defender.hexLabel = plains
    attacker.enteredFrom = 'Bottom'
    const battle = startBattle(state, attacker, defender, () => 0.5)
    state.battle = battle
    battle.denySummon = true
    battle.summonState = 'firstBlood'
    battle.pendingSummon = true
    battle.phase = 'Strikeback'
    battle.activeHalf = 'defender'
    battle.activePlayerId = bob.id
    for (const u of battle.units) {
      u.hex =
        u.legionId === battle.attackerLegionId
          ? battle.attackerEntrances[0]!
          : battle.defenderEntrances[0]!
      u.struck = true
    }
    battle.firstManeuverDone = { attacker: true, defender: true }
    advanceBattlePhase(state, battle)
    expect(battle.phase).not.toBe('Summon')
    expect(battle.pendingSummon).toBe(false)
  })

  it('U: summon window is only the first Maneuver after first blood — later kills do not reopen', () => {
    const state = twoPlayerGame(45)
    const alice = state.players[0]!
    const bob = state.players[1]!
    const attacker = state.legions.find((l) => l.playerId === alice.id)!
    const defender = state.legions.find((l) => l.playerId === bob.id)!
    const plains =
      Object.values(state.variant.board.hexByLabel).find((h) => h.terrain === 'Plains')?.label ??
      attacker.hexLabel
    attacker.hexLabel = plains
    defender.hexLabel = plains
    attacker.enteredFrom = 'Bottom'
    attacker.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Lion', hits: 0 },
    ]
    defender.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Ogre', hits: 0 },
      { type: 'Centaur', hits: 0 },
    ]
    const battle = startBattle(state, attacker, defender, () => 0.5)
    state.battle = battle
    expect(battle.summonState).toBe('noKills')

    // Place Lion adjacent to Centaur and kill Centaur (first blood)
    const lion = battle.units.find(
      (u) => u.legionId === battle.attackerLegionId && u.creatureType === 'Lion',
    )!
    const centaur = battle.units.find(
      (u) => u.legionId === battle.defenderLegionId && u.creatureType === 'Centaur',
    )!
    const ogre = battle.units.find(
      (u) => u.legionId === battle.defenderLegionId && u.creatureType === 'Ogre',
    )!
    const atkHex = battle.attackerEntrances[0]!
    const defHex = battle.defenderEntrances[0]!
    lion.hex = atkHex
    centaur.hex = defHex
    // Force kill: Centaur power 3 — one more hit finishes it
    centaur.hits = 2
    battle.phase = 'Strike'
    battle.activeHalf = 'attacker'
    battle.activePlayerId = alice.id
    resolveStrike(state, battle, lion.id, centaur.id, () => 0.01, [6, 6])
    expect(battle.summonState).toBe('firstBlood')
    expect(battle.pendingSummon).toBe(true)

    // Skip summon → tooLate
    battle.phase = 'Summon'
    battle.activeHalf = 'attacker'
    battle.activePlayerId = alice.id
    let next = dispatch(state, { type: 'battleSkipSummon' })
    expect(next.battle!.summonState).toBe('tooLate')
    expect(next.battle!.pendingSummon).toBe(false)

    // Later kill must not reopen
    const lion2 = next.battle!.units.find((u) => u.id === lion.id)!
    const ogre2 = next.battle!.units.find((u) => u.id === ogre.id)!
    ogre2.hex = defHex
    ogre2.hits = 5
    next.battle!.phase = 'Strike'
    next.battle!.activeHalf = 'attacker'
    next.battle!.activePlayerId = alice.id
    resolveStrike(next, next.battle!, lion2.id, ogre2.id, () => 0.01, [6, 6])
    expect(next.battle!.summonState).toBe('tooLate')
    expect(next.battle!.pendingSummon).toBe(false)
    expect(listBattleSummonSources(next, next.battle!)).toEqual([])

    // Advancing from defender Strikeback must not enter Summon again
    next.battle!.phase = 'Strikeback'
    next.battle!.activeHalf = 'defender'
    next.battle!.activePlayerId = bob.id
    next.battle!.pendingSummon = true // stale flag must not matter
    for (const u of next.battle!.units) {
      u.struck = true
    }
    next.battle!.firstManeuverDone = { attacker: true, defender: true }
    advanceBattlePhase(next, next.battle!)
    expect(next.battle!.phase).not.toBe('Summon')
    expect(next.battle!.summonState).toBe('tooLate')
  })

  it('U: 1-high angel donor is not a legal summon source', () => {
    let state = twoPlayerGame(45)
    const alice = state.players[0]!
    const bob = state.players[1]!
    const parent = state.legions.find((l) => l.playerId === alice.id)!
    state = dispatch(state, {
      type: 'split',
      parentId: parent.id,
      childCreatures: turn1SplitChild(state, parent),
    })
    const aliceLegs = state.legions.filter((l) => l.playerId === alice.id)
    const donor = aliceLegs.find((l) => l.creatures.some((c) => c.type === 'Angel'))!
    const attacker = aliceLegs.find((l) => l.id !== donor.id)!
    const defender = state.legions.find((l) => l.playerId === bob.id)!
    const plains =
      Object.values(state.variant.board.hexByLabel).find((h) => h.terrain === 'Plains')?.label ??
      attacker.hexLabel
    attacker.hexLabel = plains
    defender.hexLabel = plains
    const other =
      Object.values(state.variant.board.hexByLabel).find(
        (h) => h.terrain === 'Plains' && h.label !== plains,
      )?.label ?? donor.hexLabel
    donor.hexLabel = other
    donor.creatures = [{ type: 'Angel', hits: 0 }]
    attacker.enteredFrom = 'Bottom'
    attacker.creatures = [
      { type: 'Titan', hits: 0 },
      { type: 'Lion', hits: 0 },
    ]
    const battle = startBattle(state, attacker, defender, () => 0.5)
    state.battle = battle
    expect(listBattleSummonSources(state, battle).some((l) => l.id === donor.id)).toBe(false)
  })
})
