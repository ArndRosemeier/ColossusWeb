import { describe, expect, it } from 'vitest'
import { dispatch } from '../../engine/GameEngine'
import { turn1SplitChild, twoPlayerGame } from '../../engine/__tests__/helpers'
import { canMark, legionTurnStatus, toggleMark, type TurnMarks } from '../turnMarks'

describe('turn marks: moved / unmoved / stay / no split', () => {
  it('Split phase: a splittable stack is open until marked "no split"; a split stack says so', () => {
    const g = twoPlayerGame(5)
    const alice = g.players[0]!
    const leg = g.legions.find((l) => l.playerId === alice.id)!
    expect(g.phase).toBe('Split')
    // The 8-high opening stack MUST split: nothing to note.
    expect(legionTurnStatus(g, leg, new Set())).toBe('mustSplit')
    expect(canMark(g, leg)).toBe(false)
    leg.creatures = leg.creatures.slice(0, 7)
    expect(legionTurnStatus(g, leg, new Set())).toBe('splitOpen')
    const marks = toggleMark(g, new Set(), leg)
    expect(legionTurnStatus(g, leg, marks)).toBe('noSplit')
    expect(legionTurnStatus(g, leg, toggleMark(g, marks, leg))).toBe('splitOpen')

    const fresh = twoPlayerGame(5)
    const freshLeg = fresh.legions.find((l) => l.playerId === alice.id)!
    const after = dispatch(fresh, { type: 'split', parentId: freshLeg.id, childCreatures: turn1SplitChild(fresh, freshLeg) })
    const parent = after.legions.find((l) => l.id === freshLeg.id)!
    expect(legionTurnStatus(after, parent, new Set())).toBe('split')
    // Opponents' stacks carry no status.
    const bob = after.legions.find((l) => l.playerId === after.players[1]!.id)!
    expect(legionTurnStatus(after, bob, new Set())).toBeNull()
  })

  it('Move phase: unmoved → stays (a note) → moved; a split pair on one hex must leave and cannot be noted', () => {
    let g = twoPlayerGame(5)
    const alice = g.players[0]!
    const parent = g.legions.find((l) => l.playerId === alice.id)!
    g = dispatch(g, { type: 'split', parentId: parent.id, childCreatures: turn1SplitChild(g, parent) })
    g = dispatch(g, { type: 'doneSplit' })
    expect(g.phase).toBe('Move')
    const mine = g.legions.filter((l) => l.playerId === alice.id)
    for (const leg of mine) {
      expect(legionTurnStatus(g, leg, new Set())).toBe('mustLeave')
      expect(canMark(g, leg)).toBe(false)
    }
    const leg = mine[0]!
    // Once separated, the other stack is simply unmoved and may be noted.
    const moved = { ...leg, moved: true }
    g.legions = g.legions.map((l) => (l.id === leg.id ? moved : l))
    g.legions.find((l) => l.id === leg.id)!.hexLabel = 'elsewhere'
    const other = mine[1]!
    expect(legionTurnStatus(g, moved, new Set())).toBe('moved')
    expect(legionTurnStatus(g, other, new Set())).toBe('unmoved')
    const marks: TurnMarks = toggleMark(g, new Set(), other)
    expect(legionTurnStatus(g, other, marks)).toBe('staying')
    // The note lapses with the phase: it names the turn, the player and the phase.
    const nextPhase = { ...g, phase: 'Muster' as const }
    expect(legionTurnStatus(nextPhase, other, marks)).toBeNull()
  })
})
