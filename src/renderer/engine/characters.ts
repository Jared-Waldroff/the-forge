import {
  SEAT_REST_MAX_SEC,
  SEAT_REST_MIN_SEC,
  TYPE_FRAME_DURATION_SEC,
  WALK_FRAME_DURATION_SEC,
  WALK_SPEED_PX_PER_SEC,
  WANDER_MOVES_BEFORE_REST_MAX,
  WANDER_MOVES_BEFORE_REST_MIN,
  WANDER_PAUSE_MAX_SEC,
  WANDER_PAUSE_MIN_SEC,
  TILE_SIZE,
} from '../constants';
import { findPath } from '../layout/tileMap';
import type { CharacterSprites } from '../sprites/spriteData';
import type { Character, Seat, SpriteData, TileType as TileTypeVal } from '../types';
import { CharacterState, Direction } from '../types';

/** Seconds idle at desk before eligible for idle wandering */
const IDLE_WANDER_THRESHOLD_SEC = 10;
/** Per-second probability of starting an idle wander when threshold is met */
const IDLE_WANDER_CHANCE_PER_SEC = 0.05;

/** Tools that show reading animation instead of typing */
const READING_TOOLS = new Set(['Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch']);

export function isReadingTool(tool: string | null): boolean {
  if (!tool) return false;
  return READING_TOOLS.has(tool);
}

/** Pixel center of a tile */
function tileCenter(col: number, row: number): { x: number; y: number } {
  return {
    x: col * TILE_SIZE + TILE_SIZE / 2,
    y: row * TILE_SIZE + TILE_SIZE / 2,
  };
}

/** Direction from one tile to an adjacent tile */
function directionBetween(
  fromCol: number,
  fromRow: number,
  toCol: number,
  toRow: number,
): Direction {
  const dc = toCol - fromCol;
  const dr = toRow - fromRow;
  if (dc > 0) return Direction.RIGHT;
  if (dc < 0) return Direction.LEFT;
  if (dr > 0) return Direction.DOWN;
  return Direction.UP;
}

export function createCharacter(
  id: number,
  palette: number,
  seatId: string | null,
  seat: Seat | null,
  hueShift = 0,
  entranceTile?: { col: number; row: number } | null,
  loungeSeatId?: string | null,
  deskSeatId?: string | null,
): Character {
  // If entranceTile is provided, spawn there and walk to seat;
  // otherwise spawn directly at the seat (legacy behavior).
  const spawnAtEntrance = entranceTile && seat;
  const col = spawnAtEntrance ? entranceTile.col : seat ? seat.seatCol : 1;
  const row = spawnAtEntrance ? entranceTile.row : seat ? seat.seatRow : 1;
  const center = tileCenter(col, row);
  return {
    id,
    state: spawnAtEntrance ? CharacterState.WALK : CharacterState.WORKING,
    dir: spawnAtEntrance ? Direction.DOWN : seat ? seat.facingDir : Direction.DOWN,
    x: center.x,
    y: center.y,
    tileCol: col,
    tileRow: row,
    path: [],
    moveProgress: 0,
    currentTool: null,
    palette,
    hueShift,
    frame: 0,
    frameTimer: 0,
    wanderTimer: 0,
    wanderCount: 0,
    wanderLimit: randomInt(WANDER_MOVES_BEFORE_REST_MIN, WANDER_MOVES_BEFORE_REST_MAX),
    isActive: false,
    seatId,
    loungeSeatId: loungeSeatId ?? null,
    deskSeatId: deskSeatId ?? null,
    bubbleType: null,
    bubbleTimer: 0,
    seatTimer: 0,
    isSubagent: false,
    parentAgentId: null,
    matrixEffect: null,
    matrixEffectTimer: 0,
    matrixEffectSeeds: [],
    pendingExit: false,
    idleAtDeskTimer: 0,
  };
}

export function updateCharacter(
  ch: Character,
  dt: number,
  walkableTiles: Array<{ col: number; row: number }>,
  seats: Map<string, Seat>,
  tileMap: TileTypeVal[][],
  blockedTiles: Set<string>,
): void {
  ch.frameTimer += dt;

  switch (ch.state) {
    case CharacterState.WORKING: {
      if (ch.frameTimer >= TYPE_FRAME_DURATION_SEC) {
        ch.frameTimer -= TYPE_FRAME_DURATION_SEC;
        ch.frame = (ch.frame + 1) % 2;
      }
      // If no longer active, stand up and start wandering (after seatTimer expires)
      if (!ch.isActive) {
        if (ch.seatTimer > 0) {
          ch.seatTimer -= dt;
          // Track idle-at-desk time for idle wandering
          ch.idleAtDeskTimer += dt;
          // Idle wandering: after 10+ seconds at desk, random chance to get up
          if (ch.idleAtDeskTimer >= IDLE_WANDER_THRESHOLD_SEC && walkableTiles.length > 0) {
            if (Math.random() < IDLE_WANDER_CHANCE_PER_SEC * dt) {
              ch.seatTimer = 0;
              ch.idleAtDeskTimer = 0;
              ch.state = CharacterState.IDLE;
              ch.frame = 0;
              ch.frameTimer = 0;
              ch.wanderTimer = 0; // wander immediately
              ch.wanderCount = 0;
              ch.wanderLimit = randomInt(1, 3); // short wander
              break;
            }
          }
          break;
        }
        ch.seatTimer = 0; // clear sentinel
        ch.idleAtDeskTimer = 0;
        ch.state = CharacterState.IDLE;
        ch.frame = 0;
        ch.frameTimer = 0;
        ch.wanderTimer = randomRange(WANDER_PAUSE_MIN_SEC, WANDER_PAUSE_MAX_SEC);
        ch.wanderCount = 0;
        ch.wanderLimit = randomInt(WANDER_MOVES_BEFORE_REST_MIN, WANDER_MOVES_BEFORE_REST_MAX);
      } else {
        // Reset idle-at-desk timer when actively working
        ch.idleAtDeskTimer = 0;
      }
      break;
    }

    case CharacterState.IDLE: {
      // No idle animation -- static pose
      ch.frame = 0;
      if (ch.seatTimer < 0) ch.seatTimer = 0; // clear turn-end sentinel
      // If active, go to desk seat; if inactive, go to lounge seat
      const targetSeatId = ch.isActive
        ? (ch.deskSeatId || ch.seatId)
        : (ch.loungeSeatId || ch.seatId);
      if (ch.isActive && targetSeatId) {
        ch.seatId = targetSeatId;
        const seat = seats.get(targetSeatId);
        if (seat) {
          const path = findPath(
            ch.tileCol,
            ch.tileRow,
            seat.seatCol,
            seat.seatRow,
            tileMap,
            blockedTiles,
          );
          if (path.length > 0) {
            ch.path = path;
            ch.moveProgress = 0;
            ch.state = CharacterState.WALK;
            ch.frame = 0;
            ch.frameTimer = 0;
          } else {
            // Already at seat or no path -- sit down and work
            ch.state = CharacterState.WORKING;
            ch.dir = seat.facingDir;
            ch.frame = 0;
            ch.frameTimer = 0;
          }
        }
        break;
      }
      // Countdown wander timer
      ch.wanderTimer -= dt;
      if (ch.wanderTimer <= 0) {
        // Check if we've wandered enough -- return to lounge seat for a rest
        const restSeatId = ch.loungeSeatId || ch.seatId;
        if (ch.wanderCount >= ch.wanderLimit && restSeatId) {
          const seat = seats.get(restSeatId);
          if (seat) {
            const path = findPath(
              ch.tileCol,
              ch.tileRow,
              seat.seatCol,
              seat.seatRow,
              tileMap,
              blockedTiles,
            );
            if (path.length > 0) {
              ch.path = path;
              ch.moveProgress = 0;
              ch.state = CharacterState.WALK;
              ch.frame = 0;
              ch.frameTimer = 0;
              break;
            }
          }
        }
        if (walkableTiles.length > 0) {
          const target = walkableTiles[Math.floor(Math.random() * walkableTiles.length)];
          const path = findPath(
            ch.tileCol,
            ch.tileRow,
            target.col,
            target.row,
            tileMap,
            blockedTiles,
          );
          if (path.length > 0) {
            ch.path = path;
            ch.moveProgress = 0;
            ch.state = CharacterState.WALK;
            ch.frame = 0;
            ch.frameTimer = 0;
            ch.wanderCount++;
          }
        }
        ch.wanderTimer = randomRange(WANDER_PAUSE_MIN_SEC, WANDER_PAUSE_MAX_SEC);
      }
      break;
    }

    case CharacterState.WALK: {
      // Walk animation
      if (ch.frameTimer >= WALK_FRAME_DURATION_SEC) {
        ch.frameTimer -= WALK_FRAME_DURATION_SEC;
        ch.frame = (ch.frame + 1) % 4;
      }

      // Determine correct target seat based on active state
      const walkTargetId = ch.isActive
        ? (ch.deskSeatId || ch.seatId)
        : (ch.loungeSeatId || ch.seatId);

      // If active state changed, repath to correct seat immediately
      if (walkTargetId && walkTargetId !== ch.seatId) {
        ch.seatId = walkTargetId;
        const newSeat = seats.get(walkTargetId);
        if (newSeat) {
          const repath = findPath(
            ch.tileCol, ch.tileRow,
            newSeat.seatCol, newSeat.seatRow,
            tileMap, blockedTiles,
          );
          if (repath.length > 0) {
            ch.path = repath;
            ch.moveProgress = 0;
          }
        }
      }

      if (ch.path.length === 0) {
        // Path complete -- snap to tile center and transition
        const center = tileCenter(ch.tileCol, ch.tileRow);
        ch.x = center.x;
        ch.y = center.y;

        if (ch.isActive) {
          const deskId = ch.deskSeatId || ch.seatId;
          if (!deskId) {
            console.log(`[WALK-ARRIVE] id=${ch.id} ACTIVE but no desk seat, working in place at (${ch.tileCol},${ch.tileRow})`);
            ch.state = CharacterState.WORKING;
          } else {
            const seat = seats.get(deskId);
            console.log(`[WALK-ARRIVE] id=${ch.id} ACTIVE arrived at (${ch.tileCol},${ch.tileRow}) deskSeat=${deskId} seatPos=${seat ? `(${seat.seatCol},${seat.seatRow})` : 'null'} match=${seat ? (ch.tileCol === seat.seatCol && ch.tileRow === seat.seatRow) : false}`);
            if (seat && ch.tileCol === seat.seatCol && ch.tileRow === seat.seatRow) {
              console.log(`[WALK-ARRIVE] id=${ch.id} SITTING at desk (${ch.tileCol},${ch.tileRow}) facing=${seat.facingDir}`);
              ch.state = CharacterState.WORKING;
              ch.dir = seat.facingDir;
              ch.seatId = deskId;
            } else {
              console.log(`[WALK-ARRIVE] id=${ch.id} NOT at desk seat, going IDLE to repath`);
              ch.state = CharacterState.IDLE;
            }
          }
        } else {
          // Check if arrived at lounge seat -- sit down for a rest
          const loungeId = ch.loungeSeatId || ch.seatId;
          if (loungeId) {
            const seat = seats.get(loungeId);
            if (seat && ch.tileCol === seat.seatCol && ch.tileRow === seat.seatRow) {
              ch.state = CharacterState.WORKING;
              ch.dir = seat.facingDir;
              ch.seatId = loungeId;
              if (ch.seatTimer < 0) {
                ch.seatTimer = 0;
              } else {
                ch.seatTimer = randomRange(SEAT_REST_MIN_SEC, SEAT_REST_MAX_SEC);
              }
              ch.wanderCount = 0;
              ch.wanderLimit = randomInt(
                WANDER_MOVES_BEFORE_REST_MIN,
                WANDER_MOVES_BEFORE_REST_MAX,
              );
              ch.frame = 0;
              ch.frameTimer = 0;
              break;
            }
          }
          ch.state = CharacterState.IDLE;
          ch.wanderTimer = randomRange(WANDER_PAUSE_MIN_SEC, WANDER_PAUSE_MAX_SEC);
        }
        ch.frame = 0;
        ch.frameTimer = 0;
        break;
      }

      // Move toward next tile in path
      const nextTile = ch.path[0];
      ch.dir = directionBetween(ch.tileCol, ch.tileRow, nextTile.col, nextTile.row);

      ch.moveProgress += (WALK_SPEED_PX_PER_SEC / TILE_SIZE) * dt;

      const fromCenter = tileCenter(ch.tileCol, ch.tileRow);
      const toCenter = tileCenter(nextTile.col, nextTile.row);
      const t = Math.min(ch.moveProgress, 1);
      ch.x = fromCenter.x + (toCenter.x - fromCenter.x) * t;
      ch.y = fromCenter.y + (toCenter.y - fromCenter.y) * t;

      if (ch.moveProgress >= 1) {
        // Arrived at next tile
        ch.tileCol = nextTile.col;
        ch.tileRow = nextTile.row;
        ch.x = toCenter.x;
        ch.y = toCenter.y;
        ch.path.shift();
        ch.moveProgress = 0;
      }

      // If active and not heading to desk, repath
      if (ch.isActive) {
        const deskId = ch.deskSeatId || ch.seatId;
        if (deskId) {
          const seat = seats.get(deskId);
          if (seat) {
            const lastStep = ch.path[ch.path.length - 1];
            if (!lastStep || lastStep.col !== seat.seatCol || lastStep.row !== seat.seatRow) {
              const newPath = findPath(
                ch.tileCol, ch.tileRow,
                seat.seatCol, seat.seatRow,
                tileMap, blockedTiles,
              );
              if (newPath.length > 0) {
                ch.path = newPath;
                ch.moveProgress = 0;
                ch.seatId = deskId;
              }
            }
          }
        }
      }
      break;
    }
  }
}

/** Get the correct sprite frame for a character's current state and direction */
export function getCharacterSprite(ch: Character, sprites: CharacterSprites): SpriteData {
  switch (ch.state) {
    case CharacterState.WORKING:
      if (isReadingTool(ch.currentTool)) {
        return sprites.reading[ch.dir][ch.frame % 2];
      }
      return sprites.typing[ch.dir][ch.frame % 2];
    case CharacterState.WALK:
      return sprites.walk[ch.dir][ch.frame % 4];
    case CharacterState.IDLE:
      return sprites.walk[ch.dir][1];
    default:
      return sprites.walk[ch.dir][1];
  }
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}
