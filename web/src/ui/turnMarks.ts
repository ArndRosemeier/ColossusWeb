import { activePlayer, playerLegions, unseparatedSplitStacks } from '../engine/GameEngine'
import type { GameState, Legion } from '../engine/types'

/**
 * THE seam for "where is each of the active player's stacks in this turn":
 * moved or not, split or not, and the player's OWN notes that a stack stays put
 * or will not split. Friends playing online asked to see at a glance which
 * stacks are still open and which they already decided to leave alone.
 *
 * The notes ("stay", "no split") are planning marks only: they change nothing
 * in the rules and are never published. They live in the client (`App.tsx`)
 * as keys from {@link turnMarkKey}, which name the turn, the player and the
 * phase — so a mark lapses by itself when the phase or turn moves on.
 */
export type LegionTurnStatus =
  /** Split phase: may still split. */
  | 'splitOpen'
  /** Split phase: taller than 7, so it MUST split before the phase ends. */
  | 'mustSplit'
  /** Split phase: split this turn. */
  | 'split'
  /** Split phase: the player noted it will not split. */
  | 'noSplit'
  /** Move phase: has not moved yet. */
  | 'unmoved'
  /** Move phase: has moved. */
  | 'moved'
  /** Move phase: the player noted it stays where it is. */
  | 'staying'
  /** Move phase: shares a hex with its split sibling, so one of them MUST move. */
  | 'mustLeave'

export type TurnMarks = ReadonlySet<string>

/** The phases a planning mark exists in. */
export type MarkPhase = 'Split' | 'Move'

export function turnMarkKey(state: GameState, legionId: string): string | null {
  if (state.phase !== 'Split' && state.phase !== 'Move') return null
  return `${state.turnNumber}:${state.activePlayerIndex}:${state.phase}:${legionId}`
}

export function isMarked(state: GameState, marks: TurnMarks, legionId: string): boolean {
  const key = turnMarkKey(state, legionId)
  return key !== null && marks.has(key)
}

/** May the active player note "stay" / "no split" on this legion now? */
export function canMark(state: GameState, legion: Legion): boolean {
  const status = legionTurnStatus(state, legion, new Set())
  return status === 'splitOpen' || status === 'unmoved'
}

/** Toggle a planning mark; returns the new set (or the same one when no mark applies). */
export function toggleMark(state: GameState, marks: TurnMarks, legion: Legion): TurnMarks {
  const key = turnMarkKey(state, legion.id)
  if (key === null) return marks
  const next = new Set(marks)
  if (next.has(key)) next.delete(key)
  else if (canMark(state, legion)) next.add(key)
  else return marks
  return next
}

function maySplit(state: GameState, legion: Legion): boolean {
  const owner = activePlayer(state)
  if (legion.creatures.length < 4 || owner.markersAvailable.length === 0) return false
  // Turn 1: only the one opening split.
  if (state.turnNumber === 1 && playerLegions(state, owner.id).length > 1) return false
  return true
}

/**
 * Status of `legion` in the current turn, or `null` when there is nothing to
 * say (not the active player's stack, or not the Split / Move phase).
 */
export function legionTurnStatus(
  state: GameState,
  legion: Legion,
  marks: TurnMarks,
): LegionTurnStatus | null {
  if (state.winnerId || state.draw) return null
  if (legion.playerId !== activePlayer(state).id) return null
  if (state.phase === 'Split') {
    if (legion.splitThisTurn) return 'split'
    if (!maySplit(state, legion)) return null
    if (legion.creatures.length > 7) return 'mustSplit'
    return isMarked(state, marks, legion.id) ? 'noSplit' : 'splitOpen'
  }
  if (state.phase === 'Move') {
    if (legion.moved) return 'moved'
    const mustLeave = unseparatedSplitStacks(state).some((g) => g.hexLabel === legion.hexLabel)
    if (mustLeave) return 'mustLeave'
    return isMarked(state, marks, legion.id) ? 'staying' : 'unmoved'
  }
  return null
}

/** Short words for the side list and the board's tooltip. */
export const TURN_STATUS_LABEL: Record<LegionTurnStatus, string> = {
  splitOpen: 'may split',
  mustSplit: 'must split',
  split: 'split',
  noSplit: 'no split',
  unmoved: 'not moved',
  moved: 'moved',
  staying: 'stays',
  mustLeave: 'must leave',
}

/** The note's toggle label for the side list. */
export function markToggleLabel(state: GameState, marked: boolean): string {
  if (state.phase === 'Split') return marked ? 'Undo “no split”' : 'No split'
  return marked ? 'Undo “stay”' : 'Stay'
}
