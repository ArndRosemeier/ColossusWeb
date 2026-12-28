/**
 * Pre-battle engagement resolution (Colossus GameServerSide flee / concede / negotiate).
 */
import type { GameState, Legion } from './types'
import { isLord, returnEliminatedCreature } from './recruit'
import { revealAll, revealCreatures } from './publicKnowledge'

export function legionPointValue(state: GameState, legion: Legion, full: boolean): number {
  let pts = 0
  for (const c of legion.creatures) {
    const t = state.variant.creatures[c.type]
    if (!t) continue
    const power =
      c.type === 'Titan'
        ? (state.players.find((p) => p.id === legion.playerId)?.titanPower ?? 6)
        : t.power
    const value = power * t.skill
    pts += full ? value : Math.floor(value / 2)
  }
  return pts
}

export function canFlee(state: GameState, defender: Legion): boolean {
  // Colossus Legion.canFlee / Titan 9.2: only a Lord blocks flee; demilords may flee.
  return !defender.creatures.some((c) => isLord(state.variant.creatures, c.type))
}

export function eliminateLegionToCaretaker(state: GameState, legion: Legion): void {
  // Only immortals recycle; ordinary creatures are permanently removed (Titan 9.5 / Colossus).
  for (const c of legion.creatures) {
    returnEliminatedCreature(state, c.type)
  }
  const owner = state.players.find((p) => p.id === legion.playerId)
  if (owner && !owner.markersAvailable.includes(legion.markerId)) {
    owner.markersAvailable.push(legion.markerId)
  }
  state.legions = state.legions.filter((l) => l.id !== legion.id)
}

/**
 * Resolve engagement without battle.
 * flee=true → half points to winner; concede/agree with full wipe → full points.
 */
export function resolveEngagementConcession(
  state: GameState,
  loser: Legion,
  winner: Legion,
  halfPoints: boolean,
): void {
  const winnerPlayer = state.players.find((p) => p.id === winner.playerId)
  if (!winnerPlayer) return
  const scoreBefore = winnerPlayer.score
  winnerPlayer.score += legionPointValue(state, loser, !halfPoints)
  revealAll(loser)
  eliminateLegionToCaretaker(state, loser)
  // A flee denies the SUMMON, not the acquisition: Colossus handleConcession
  // calls awardPoints(points, winner, fled) → acquireMaybe for both cases.
  maybeAcquireAngel(state, winnerPlayer.id, winner, scoreBefore)
}

export type AgreementKind = 'attackerDies' | 'defenderDies' | 'mutual'

export function resolveAgreement(
  state: GameState,
  attacker: Legion,
  defender: Legion,
  kind: AgreementKind,
): void {
  if (kind === 'mutual') {
    eliminateLegionToCaretaker(state, attacker)
    eliminateLegionToCaretaker(state, defender)
    state.log.push('Agreement: mutual elimination (0 points)')
    return
  }
  if (kind === 'attackerDies') {
    const pts = legionPointValue(state, attacker, true)
    const defPlayer = state.players.find((p) => p.id === defender.playerId)!
    const scoreBefore = defPlayer.score
    defPlayer.score += pts
    eliminateLegionToCaretaker(state, attacker)
    state.log.push(`Agreement: ${attacker.markerId} eliminated (${pts} points to defender)`)
    maybeAcquireAngel(state, defPlayer.id, defender, scoreBefore)
    return
  }
  const pts = legionPointValue(state, defender, true)
  const atkPlayer = state.players.find((p) => p.id === attacker.playerId)!
  const scoreBefore = atkPlayer.score
  atkPlayer.score += pts
  eliminateLegionToCaretaker(state, defender)
  state.log.push(`Agreement: ${defender.markerId} eliminated (${pts} points to attacker)`)
  maybeAcquireAngel(state, atkPlayer.id, attacker, scoreBefore)
}

/**
 * THE ONE angel-acquisition seam: every scoring win that crosses a threshold
 * (battle, flee, concession, agreement) acquires here — Colossus
 * `PlayerServerSide.awardPoints` → `GameServerSide.acquireMaybe`. A dead player's
 * leftover half-points never acquire (they do not come through here).
 */
export function maybeAcquireAngel(
  state: GameState,
  playerId: string,
  legion: Legion,
  scoreBefore: number,
): void {
  const player = state.players.find((p) => p.id === playerId)
  if (!player) return
  const acquirables = state.variant.data.acquirables
  if (acquirables.length === 0) return
  const interval = acquirables[0].points
  let earned = Math.floor(player.score / interval) - Math.floor(scoreBefore / interval)
  while (earned > 0 && legion.creatures.length < 7) {
    const pick =
      [...acquirables]
        .filter((a) => player.score >= a.points && (state.caretaker[a.name] ?? 0) > 0)
        .sort((a, b) => b.points - a.points)[0] ?? null
    if (!pick) break
    state.caretaker[pick.name] -= 1
    legion.creatures.push({ type: pick.name, hits: 0 })
    revealCreatures(legion, [pick.name])
    state.log.push(`${player.name} acquires an ${pick.name}!`)
    earned -= 1
  }
}
