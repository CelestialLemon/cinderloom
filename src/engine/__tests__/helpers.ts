import {
  STARTER_DECKS,
  applyAction,
  createGame,
  createUnitState,
  getCard,
  type ActionResult,
  type EffectContext,
  type GameAction,
  type GameEvent,
  type GameState,
  type PlayerIndex,
  type ShrineId,
  type SlotId,
  type UnitState,
} from '../index';

/** Create a game with both players keeping their opening hands (P1 is on Turn 1). */
export function startedGame(seed = 7, decks: [string[], string[]] = [STARTER_DECKS[0]!.cards, STARTER_DECKS[1]!.cards]): GameState {
  let s = createGame({ seed, decks });
  s = applyAction(s, { type: 'mulligan', playerIndex: 0, cardInstanceIds: [] }).state;
  s = applyAction(s, { type: 'mulligan', playerIndex: 1, cardInstanceIds: [] }).state;
  return s;
}

/** A started game with empty boards & hands and plenty of Loom for the active player. */
export function sandbox(seed = 7): GameState {
  const s = startedGame(seed);
  for (const p of s.players) {
    p.hand = [];
    for (const shrine of ['verdant', 'crown', 'cinder'] as const) p.board[shrine] = { vanguard: null, sanctum: null };
  }
  s.players[0].currentLoom = 10;
  s.players[0].maxLoom = 8;
  return s;
}

let counter = 0;

/** Place a ready (not summoned-this-turn) unit directly onto the board. */
export function place(
  s: GameState,
  cardId: string,
  owner: PlayerIndex,
  shrine: ShrineId,
  slot: SlotId,
  overrides: Partial<UnitState> = {},
): UnitState {
  const u = createUnitState(getCard(cardId), owner, `t${++counter}`, shrine, slot);
  u.summonedThisTurn = false;
  Object.assign(u, overrides);
  s.players[owner].board[shrine][slot] = u;
  return u;
}

/** Put a card in a player's hand; returns its instance id. */
export function give(s: GameState, owner: PlayerIndex, cardId: string): string {
  const instanceId = `h${++counter}`;
  getCard(cardId);
  s.players[owner].hand.push({ instanceId, cardId, owner });
  return instanceId;
}

export function act(s: GameState, action: GameAction): ActionResult {
  return applyAction(s, action);
}

export function unit(s: GameState, id: string): UnitState | null {
  for (const p of s.players)
    for (const shrine of ['verdant', 'crown', 'cinder'] as const)
      for (const slot of ['vanguard', 'sanctum'] as const) if (p.board[shrine][slot]?.instanceId === id) return p.board[shrine][slot];
  return null;
}

export function ctxFor(s: GameState): EffectContext {
  return { state: s, events: [], getCard };
}

export function types(events: GameEvent[]): string[] {
  return events.map((e) => e.type);
}

/** End the active player's turn and the opponent's turn (back to the same player). */
export function passRound(s: GameState): ActionResult {
  const a = act(s, { type: 'end_turn' });
  const b = act(a.state, { type: 'end_turn' });
  return { state: b.state, events: [...a.events, ...b.events] };
}
