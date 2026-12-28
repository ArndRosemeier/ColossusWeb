import type { LoadedVariant } from '../variant/loadVariant'
import type { AiProfileId, ResolvedAiProfileId } from '../ai/profiles'
import type { AiDifficultyId } from '../ai/difficulty'

export type Phase = 'Split' | 'Move' | 'Fight' | 'Muster' | 'Battle'
export type PlayerKind = 'human' | 'ai'
export type EntrySide = 'Left' | 'Right' | 'Bottom'
/** `spatial` is the current reference. Other ids are research forks. */
export type AiHeuristicId =
  | 'legacy'
  | 'spatial'
  | 'pipeline'
  | 'delegate'
  | 'perch'
  | 'decisive'
  | 'lookahead'
  | 'lookfight'
  | 'lookplus'

export interface PlayerColor {
  id: string
  name: string
  /** Marker filename prefix, e.g. Rd, Bu */
  shortName: string
  css: string
}

export const PLAYER_COLORS: PlayerColor[] = [
  // Colossus HTMLColor.*Colossus (+ extras for Abyssal9)
  { id: 'Red', name: 'Red', shortName: 'Rd', css: '#bd0018' },
  { id: 'Blue', name: 'Blue', shortName: 'Bu', css: '#10187b' },
  { id: 'Green', name: 'Green', shortName: 'Gr', css: '#18ad42' },
  { id: 'Gold', name: 'Gold', shortName: 'Gd', css: '#a59431' },
  { id: 'Black', name: 'Black', shortName: 'Bk', css: '#000000' },
  { id: 'Brown', name: 'Brown', shortName: 'Br', css: '#782828' },
  { id: 'Orange', name: 'Orange', shortName: 'Or', css: '#ff8415' },
  { id: 'Purple', name: 'Purple', shortName: 'Pu', css: '#cf06cf' },
  { id: 'Silver', name: 'Silver', shortName: 'Si', css: '#999999' },
]

export interface CreatureInstance {
  type: string
  hits: number
}

export interface Legion {
  id: string
  markerId: string
  playerId: string
  hexLabel: string
  creatures: CreatureInstance[]
  /**
   * Creature types publicly known in this legion (multiset).
   * Unknown slots = creatures.length − knownPublic.length (after sync).
   * Cleared on split; filled on recruit/teleport/battle reveals.
   */
  knownPublic: string[]
  moved: boolean
  teleported: boolean
  /** Already recruited this enlistment phase */
  recruited: boolean
  /** Creature type mustered this turn (board badge until that player’s next Move). */
  musteredThisTurn: string | null
  /** Parent already split during this Split phase (cannot split again). */
  splitThisTurn: boolean
  /** Child created this Split phase — points at parent for undoSplit. */
  splitParentId: string | null
  /** Hex at the start of this Move phase (Colossus startingHex); used by undoMove. */
  moveOriginHex: string | null
  enteredFrom: EntrySide | null
}

export interface PlayerState {
  id: string
  name: string
  color: PlayerColor
  kind: PlayerKind
  /** Resolved AI personality; null for humans */
  aiProfileId: ResolvedAiProfileId | null
  /** Planning strength, independent of personality and presentation speed. */
  aiDifficultyId: AiDifficultyId
  /** Board/battle evaluator. `spatial` is the reference; others are research forks. */
  aiHeuristicId: AiHeuristicId
  startingTower: string
  score: number
  dead: boolean
  titanPower: number
  hasTeleported: boolean
  /**
   * Unused legion markers for this player (and any eliminated colors they hold).
   * Colossus: each color has 12 markers (e.g. Rd01–Rd12); splitting requires one free.
   */
  markersAvailable: string[]
}

export type BattlePhase = 'Summon' | 'Recruit' | 'Move' | 'Strike' | 'Strikeback'

/** Whose maneuver/strike half within the current battle turn (1–7). */
export type BattleHalf = 'defender' | 'attacker'

export interface BattleUnit {
  id: string
  legionId: string
  playerId: string
  creatureType: string
  hits: number
  hex: string | null
  struck: boolean
  moved: boolean
  /** Hex at the start of this maneuver phase (null = off-board); used by undo. */
  moveOriginHex: string | null
}

export interface BattleState {
  attackerLegionId: string
  defenderLegionId: string
  terrain: string
  activePlayerId: string
  activeHalf: BattleHalf
  phase: BattlePhase
  units: BattleUnit[]
  /**
   * Creatures removed after Strikeback (Colossus removeDeadCreatures).
   * Kept for end-of-battle scoring; not shown on the board.
   */
  fallen: BattleUnit[]
  turn: number
  highlighted: string[]
  selectedUnitId: string | null
  pendingCarry: { fromUnitId: string; hitsLeft: number; targetIds: string[] } | null
  done: boolean
  winnerPlayerId: string | null
  timeLoss: boolean
  /** Battle ended because a Titan was removed after Strikeback (player eliminated). */
  endedByTitanKill?: boolean
  attackerEntrances: string[]
  defenderEntrances: string[]
  firstManeuverDone: { attacker: boolean; defender: boolean }
  /**
   * True once a reinforcement creature was actually added (mid-battle or counts
   * for blocking a second reinforce). Skipping turn-4 Recruit does NOT set this
   * (Titan errata: decline mid-battle, still muster after a win).
   */
  defenderReinforced: boolean
  /**
   * Colossus attackerEntered: attacker finished first Move without conceding
   * (even if all units stayed off-board). Required for post-battle reinforce.
   */
  attackerCommitted: boolean
  attackerSummoned: boolean
  pendingSummon: boolean
  /**
   * Colossus AngelSummoningStates: first defender kill opens one summon window
   * on the attacker's next Maneuver; after that window (used or skipped) → tooLate.
   */
  summonState: 'noKills' | 'firstBlood' | 'tooLate'
  /** Flee denies summon */
  denySummon: boolean
  /** Unit ids moved this maneuver phase, newest last (Colossus undo-last stack). */
  moveStack: string[]
}

export interface EngagementOffer {
  attackerId: string
  defenderId: string
  revealed: boolean
  /** Pending agreement proposal from a player */
  proposal: 'attackerDies' | 'defenderDies' | 'mutual' | 'fight' | null
  proposedBy: string | null
  /**
   * Has the DEFENDER closed the one option the rules give only them — the
   * immediate Flee? While this is `false` the pre-battle window is still the
   * defender's and NO battle may begin ("The defender may immediately opt to
   * Flee", Titan Engagements; Colossus asks only the defender `askFlee` and
   * reaches negotiation — and `fight()` — solely after they decline:
   * `Colossus/.../GameServerSide.java:2719-2728` then `:2747-2754`).
   *
   * Opening shape: `canFlee && false` — a legion that cannot flee (it holds a
   * Lord) has no window to wait on, so it opens already declined.
   */
  fleeDeclined: boolean
}

/** Shown as 3D dice on the board until the roll stops mattering. */
export type DiceRollContext = 'movement' | 'mulligan' | 'strike'

/** `physical` = UI throws dice and commits faces; `rng` = headless/sim. */
export type DiceRollMode = 'rng' | 'physical'

export interface DiceRollDisplay {
  /** Changes on every roll so the UI can replay the tumble animation. */
  id: string
  context: DiceRollContext
  values: number[]
  /** Strike number that counts as a hit (strike rolls only). */
  need?: number
  hits?: number
  label: string
  /** Player whose seat the throw came from. */
  playerId: string
  /** Battle units for the strike arrow overlay (strike rolls only). */
  strike?: {
    attackerId: string
    defenderId: string
  }
}

/**
 * Awaiting a physical (or deferred) die throw before rules resolve.
 * Present only when `diceMode === 'physical'`.
 */
export interface PendingDiceRoll {
  id: string
  context: DiceRollContext
  dieCount: number
  playerId: string
  label: string
  /** Strike: resolve after faces are known. */
  strike?: {
    attackerId: string
    defenderId: string
    need: number
    raisedStrikeNumber?: number
  }
}

export interface GameState {
  variant: LoadedVariant
  players: PlayerState[]
  legions: Legion[]
  caretaker: Record<string, number>
  phase: Phase
  activePlayerIndex: number
  turnNumber: number
  movementRoll: number | null
  /**
   * Last settled die roll for the board overlay (movement or strike).
   * Cleared when the roll is no longer relevant.
   */
  diceRoll: DiceRollDisplay | null
  /** When set, the UI must throw and `commitDice` before play continues. */
  pendingDice: PendingDiceRoll | null
  /** Visual UI uses `physical`; sims/tests leave default `rng`. */
  diceMode: DiceRollMode
  /** Turn-1 mulligan still available for active player */
  mulliganAvailable: boolean
  /**
   * Muster Done was pressed while recruits remained — second press skips them.
   */
  musterSkipWarned: boolean
  /**
   * Split Done was pressed while a size-7 legion could still split — second press skips.
   */
  splitSkipWarned: boolean
  /**
   * The active player has already summoned an Angel this turn. Titan
   * "Summoning Angels": *"Only one Angel can be summoned by a player during his
   * entire Engagement Phase."* Colossus `PlayerServerSide.summoned`
   * (`GameServerSide.java:2385`). Cleared when the next player's turn begins.
   */
  angelSummonedThisTurn: boolean
  /** See {@link StackVisibility}. */
  stackVisibility: StackVisibility
  selectedLegionId: string | null
  legalHexes: string[]
  battle: BattleState | null
  /**
   * After a defending win: defender may still muster a reinforcement
   * (Titan §14 / Colossus finishBattle) if they did not take one mid-battle.
   */
  pendingPostBattleReinforce: { legionId: string } | null
  pendingEngagements: { attackerId: string; defenderId: string }[]
  /** Current engagement being resolved before battle */
  activeEngagement: EngagementOffer | null
  message: string
  winnerId: string | null
  /** True when all living Titans die in the same resolution (Colossus draw). */
  draw: boolean
  log: string[]
}

export type GameCommand =
  | { type: 'selectLegion'; legionId: string }
  | { type: 'deselectLegion' }
  /**
   * Put a sentence on the app's ONE message surface WITHOUT changing the game.
   * The board's way to explain a click it refuses (`ui/boardInteraction.ts`);
   * LOCAL-ONLY, so it never publishes (`sync.ts`'s `LOCAL_ONLY_COMMANDS`).
   */
  | { type: 'notice'; message: string }
  | { type: 'split'; parentId: string; childCreatures: string[]; childHex?: string }
  | { type: 'undoSplit'; childId: string }
  | { type: 'doneSplit' }
  | { type: 'move'; legionId: string; toHex: string; teleport?: boolean }
  | { type: 'undoMove'; legionId: string }
  | { type: 'doneMove' }
  | { type: 'mulligan' }
  | { type: 'startEngagement'; attackerId: string; defenderId: string }
  | { type: 'revealEngagement' }
  | { type: 'flee' }
  /**
   * The DEFENDER's "I stand and fight" answer to their own pre-battle window.
   * It closes Flee for this engagement and is what lets a battle begin; it
   * awards nothing by itself (Titan Engagements: the defender declines to
   * flee, and Battle becomes the fallback).
   */
  | { type: 'standFight' }
  | { type: 'concedeEngagement'; loserId: string }
  | { type: 'proposeAgreement'; kind: 'attackerDies' | 'defenderDies' | 'mutual' | 'fight' }
  | { type: 'acceptAgreement' }
  | { type: 'refuseAgreement' }
  | { type: 'concedeBattle' }
  | { type: 'battleSelectUnit'; unitId: string }
  | { type: 'battleMove'; unitId: string; toHex: string }
  | { type: 'battleUndoLastMove' }
  | { type: 'battleUndoAllMoves' }
  | { type: 'battleStrike'; attackerId: string; defenderId: string; raisedStrikeNumber?: number }
  | { type: 'battleCarry'; targetId: string }
  | { type: 'battleDonePhase' }
  | { type: 'battleReinforce'; creatureType: string }
  | { type: 'battleSkipReinforce' }
  | { type: 'postBattleReinforce'; creatureType: string }
  | { type: 'postBattleSkipReinforce' }
  | { type: 'battleSummon'; fromLegionId: string }
  | { type: 'battleSkipSummon' }
  | { type: 'recruit'; legionId: string; creatureType: string }
  | { type: 'undoRecruit'; legionId: string }
  | { type: 'doneMuster' }
  | { type: 'pass' }
  /**
   * GIVE UP: a player leaves the game OUTSIDE a battle, with their Titan alive.
   * A SHARED command (never LOCAL_ONLY) — it changes the board every client
   * shares. What it DOES is what Colossus does when a player withdraws
   * (`PlayerServerSide.java:606-661`, `die`): every legion of the resigner
   * leaves the board, and HALF the value of a legion that was in an engagement
   * goes to the enemy legion on that hex — with no enemy there is no score, and
   * with no `slayer` the resigner's markers are NOT inherited. Whether the GAME
   * ends is not decided here: that stays the ONE elimination ending's job
   * (`checkTitanDeath`, `battle.ts`).
   *
   * The id travels with the command so the engine can name WHO gives up; which
   * CLIENT may send it is the UI's seat question (`GameControls`), and a
   * command with no player id is refused.
   */
  | { type: 'resign'; playerId?: string }
  /**
   * Finish `pendingDice`. With `values`, use those faces (physical throw).
   * Without `values`, roll via rng (instant AI / reduced motion / sims).
   */
  | { type: 'commitDice'; values?: number[] }

/**
 * What a player sees inside OTHER players' stacks, chosen per game.
 *  - `open`: everything, always.
 *  - `revealed`: only what play has revealed (recruiters, engagements, battle
 *    survivors) — how AI stacks have always been shown. The default.
 *  - `hidden`: nothing but the stack height, except while the stack is in the
 *    engagement or battle on the board (the rules reveal both legions there).
 * Your OWN stacks are always fully visible to you.
 */
export type StackVisibility = 'open' | 'revealed' | 'hidden'

export const STACK_VISIBILITIES: readonly StackVisibility[] = ['revealed', 'hidden', 'open']

export function isStackVisibility(value: unknown): value is StackVisibility {
  return value === 'open' || value === 'revealed' || value === 'hidden'
}

export interface NewGameOptions {
  players: {
    name: string
    kind: PlayerKind
    colorId?: string
    /** AI personality; `random` is resolved at createGame */
    aiProfileId?: AiProfileId
    /** Planning strength; omitted means Normal. */
    aiDifficultyId?: AiDifficultyId
    /** Evaluator generation; omitted means `spatial`. */
    aiHeuristicId?: AiHeuristicId
  }[]
  seed?: number
  /** Default `rng`. App UI should pass `physical`. */
  diceMode?: DiceRollMode
  /** Variant folder name under public/variants (Default, Abyssal6, …). */
  variantName?: string
  /** Omitted means `revealed`. */
  stackVisibility?: StackVisibility
}
