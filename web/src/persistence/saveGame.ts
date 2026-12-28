import type { LoadedVariant } from '../variant/loadVariant'
import { allMarkersForColor, ensureUniqueLegionIds } from '../engine/GameEngine'
import { canFlee } from '../engine/engagement'
import { isStackVisibility, type GameState, type PlayerState } from '../engine/types'
import { normalizeAiDifficulty } from '../ai/difficulty'

export const SAVE_STORAGE_KEY = 'colossusweb.save.v1'
export const SAVE_VERSION = 1 as const

/** GameState without the heavy variant payload (re-attached on load). */
export type SavedGameState = Omit<GameState, 'variant'>

export interface SavedGameBlob {
  version: typeof SAVE_VERSION
  savedAt: string
  variantName: string
  state: SavedGameState
}

export interface SavedGameMeta {
  savedAt: string
  variantName: string
  turnNumber: number
  phase: string
  players: string
}

function stripVariant(state: GameState): SavedGameState {
  const { variant: _variant, ...rest } = state
  const saved = structuredClone(rest)
  for (const player of saved.players) player.aiDifficultyId = normalizeAiDifficulty(player.aiDifficultyId)
  return saved
}

export function serializeGame(state: GameState): SavedGameBlob {
  return {
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    variantName: state.variant.data.name,
    state: stripVariant(state),
  }
}

/** Rebuild free-marker pools; remap illegal Rd13+ ids onto free 01–12 markers. */
export function migrateMarkerPools(state: GameState): void {
  for (const player of state.players) {
    const legacy = player as PlayerState & { nextMarker?: number }
    const living = state.legions.filter((l) => l.playerId === player.id)
    const ownPool = allMarkersForColor(player.color.shortName)
    const ownSet = new Set(ownPool)

    // Include full 01–12 sets for any foreign colors already worn by this player's legions
    const legalAll = [...ownPool]
    const seenPrefix = new Set<string>([player.color.shortName])
    for (const leg of living) {
      const m = /^([A-Za-z]+)(\d+)$/.exec(leg.markerId)
      if (!m) continue
      const prefix = m[1]!
      const n = Number(m[2])
      if (n < 1 || n > 12 || seenPrefix.has(prefix)) continue
      seenPrefix.add(prefix)
      for (const id of allMarkersForColor(prefix)) {
        if (!ownSet.has(id)) legalAll.push(id)
      }
    }
    const legalSet = new Set(legalAll)

    const used = new Set<string>()
    let remapped = false
    for (const leg of living) {
      if (legalSet.has(leg.markerId) && !used.has(leg.markerId)) {
        used.add(leg.markerId)
        continue
      }
      const free = legalAll.find((id) => !used.has(id))
      if (!free) {
        throw new Error(`Cannot migrate markers for ${player.name}: more than 12 living legions`)
      }
      leg.markerId = free
      used.add(free)
      remapped = true
    }

    const needsRebuild =
      !Array.isArray(legacy.markersAvailable) ||
      legacy.nextMarker !== undefined ||
      remapped

    if (needsRebuild) {
      const foreignFree = Array.isArray(legacy.markersAvailable)
        ? legacy.markersAvailable.filter((id) => !ownSet.has(id) && !used.has(id))
        : []
      player.markersAvailable = [
        ...ownPool.filter((id) => !used.has(id)),
        ...foreignFree,
      ].sort((a, b) => a.localeCompare(b))
    } else {
      player.markersAvailable = [
        ...new Set(player.markersAvailable.filter((id) => !used.has(id))),
      ].sort((a, b) => a.localeCompare(b))
    }
    delete legacy.nextMarker
  }
}

export function deserializeGame(blob: SavedGameBlob, variant: LoadedVariant): GameState {
  if (blob.version !== SAVE_VERSION) {
    throw new Error(`Unsupported save version: ${String(blob.version)}`)
  }
  if (blob.variantName !== variant.data.name) {
    throw new Error(
      `Save is for variant "${blob.variantName}", but loaded "${variant.data.name}"`,
    )
  }
  const s = blob.state
  if (!Array.isArray(s.players) || !Array.isArray(s.legions) || typeof s.phase !== 'string') {
    throw new Error('Save file is corrupt or incomplete')
  }
  const state = { ...structuredClone(s), variant } as GameState
  for (const player of state.players) player.aiDifficultyId = normalizeAiDifficulty(player.aiDifficultyId)
  if (state.battle && !Array.isArray(state.battle.fallen)) {
    state.battle.fallen = []
  }
  if (state.battle && state.battle.attackerCommitted === undefined) {
    // Legacy: treat completed attacker first-maneuver as committed
    state.battle.attackerCommitted = Boolean(state.battle.firstManeuverDone?.attacker)
  }
  if (state.pendingPostBattleReinforce === undefined) {
    state.pendingPostBattleReinforce = null
  }
  if (state.diceRoll === undefined) {
    state.diceRoll = null
  }
  if (state.pendingDice === undefined) {
    state.pendingDice = null
  }
  if (state.diceMode === undefined) {
    state.diceMode = 'physical'
  }
  if (state.diceRoll && state.diceRoll.playerId === undefined) {
    state.diceRoll.playerId = state.players[state.activePlayerIndex]?.id ?? ''
  }
  if (state.activeEngagement && state.activeEngagement.fleeDeclined === undefined) {
    // Legacy saves/snapshots written before S8: no defender window was recorded,
    // because the attacker could start the battle immediately. Derive the one
    // honest reading for a resumed pre-battle engagement — a legion that cannot
    // flee has no window to wait on — rather than leaving the flag undefined
    // (which would strand a resumed engagement with no way to start the battle).
    const defender = state.legions.find((l) => l.id === state.activeEngagement!.defenderId)
    state.activeEngagement.fleeDeclined = defender ? !canFlee(state, defender) : true
  }
  if (state.activeEngagement && !state.activeEngagement.fleeDeclined) {
    // Saves written while an AI defender's window was left open (it had declined
    // to flee but never closed it), which stranded a human attacker's Fight!.
    const defender = state.legions.find((l) => l.id === state.activeEngagement!.defenderId)
    const defPlayer = state.players.find((p) => p.id === defender?.playerId)
    if (defPlayer?.kind === 'ai') state.activeEngagement.fleeDeclined = true
  }
  migrateMarkerPools(state)
  for (const leg of state.legions) {
    if (!Array.isArray(leg.knownPublic)) {
      // Legacy saves: treat contents as fully known
      leg.knownPublic = leg.creatures.map((c) => c.type)
    }
    if (leg.musteredThisTurn === undefined) {
      leg.musteredThisTurn = null
    }
    if (leg.splitThisTurn === undefined) {
      leg.splitThisTurn = false
    }
    if (leg.splitParentId === undefined) {
      leg.splitParentId = null
    }
    if (leg.moveOriginHex === undefined) {
      leg.moveOriginHex = null
    }
  }
  if (state.musterSkipWarned === undefined) {
    state.musterSkipWarned = false
  }
  if (state.splitSkipWarned === undefined) {
    state.splitSkipWarned = false
  }
  if (state.stackVisibility === undefined) {
    // Saves from before the setting showed every human stack in full.
    state.stackVisibility = 'revealed'
  } else if (!isStackVisibility(state.stackVisibility)) {
    throw new Error(`Saved game has an unknown stackVisibility: ${String(state.stackVisibility)}`)
  }
  if (state.angelSummonedThisTurn === undefined) {
    // Legacy saves did not track it; the open battle is the only evidence left.
    state.angelSummonedThisTurn = state.battle?.attackerSummoned === true
  }
  ensureUniqueLegionIds(state)
  if (state.battle) {
    if (!Array.isArray(state.battle.moveStack)) {
      state.battle.moveStack = []
    }
    if (state.battle.summonState === undefined) {
      // Legacy: infer Colossus summon window from flags
      state.battle.summonState = state.battle.attackerSummoned
        ? 'tooLate'
        : state.battle.pendingSummon
          ? 'firstBlood'
          : 'noKills'
    }
    for (const u of state.battle.units) {
      if (u.moveOriginHex === undefined) {
        u.moveOriginHex = u.moved ? null : u.hex
      }
    }
    for (const u of state.battle.fallen) {
      if (u.moveOriginHex === undefined) {
        u.moveOriginHex = u.hex
      }
    }
  }
  return state
}

export function saveGameToLocalStorage(state: GameState): SavedGameBlob {
  const blob = serializeGame(state)
  localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(blob))
  return blob
}

export function readSavedGameBlob(): SavedGameBlob | null {
  const raw = localStorage.getItem(SAVE_STORAGE_KEY)
  if (!raw) return null
  const parsed: unknown = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object') return null
  const blob = parsed as SavedGameBlob
  if (blob.version !== SAVE_VERSION || !blob.state || typeof blob.savedAt !== 'string') {
    return null
  }
  return blob
}

export function loadGameFromLocalStorage(variant: LoadedVariant): GameState | null {
  const blob = readSavedGameBlob()
  if (!blob) return null
  return deserializeGame(blob, variant)
}

export function clearSavedGame(): void {
  localStorage.removeItem(SAVE_STORAGE_KEY)
}

export function peekSavedGameMeta(): SavedGameMeta | null {
  const blob = readSavedGameBlob()
  if (!blob) return null
  const names = blob.state.players.map((p) => p.name).join(' vs ')
  return {
    savedAt: blob.savedAt,
    variantName: blob.variantName,
    turnNumber: blob.state.turnNumber,
    phase: blob.state.phase,
    players: names,
  }
}
