import { TILE_SIZE } from '../constants';
import { findPath } from '../layout/tileMap';
import type { Character, Seat, TileType as TileTypeVal } from '../types';
import { CharacterState, Direction } from '../types';

/** Seconds a character must be idle before eligible for auto-meeting */
const IDLE_THRESHOLD_SEC = 30;
/** Cooldown between auto-triggered meetings */
const MEETING_COOLDOWN_SEC = 60;
/** Minimum idle characters to trigger an auto-meeting */
const MIN_IDLE_FOR_MEETING = 2;
/** How far around the meeting center to spread characters */
const MEETING_SPREAD_RADIUS = 2;

export class MeetingManager {
  /** Accumulated idle time per character id (time since last tool_use) */
  private idleTimers: Map<number, number> = new Map();
  /** Cooldown timer counting down to 0 */
  private cooldownTimer = 0;
  /** Set of character ids currently in a meeting */
  private meetingParticipants: Set<number> = new Set();
  /** Whether a meeting is currently active */
  private meetingActive = false;
  /** Characters walking TO meeting (not yet arrived) */
  private walkingToMeeting: Set<number> = new Set();

  /**
   * Manually trigger a meeting for all idle characters.
   */
  triggerMeeting(
    characters: Map<number, Character>,
    meetingTile: { col: number; row: number },
    tileMap: TileTypeVal[][],
    blockedTiles: Set<string>,
    seats: Map<string, Seat>,
    walkableTiles: Array<{ col: number; row: number }>,
  ): void {
    if (this.meetingActive) return;

    const idleChars: Character[] = [];
    for (const ch of characters.values()) {
      if (ch.isSubagent) continue;
      if (ch.matrixEffect) continue;
      if (!ch.isActive && ch.state !== CharacterState.WALK) {
        idleChars.push(ch);
      }
    }
    if (idleChars.length < 1) return;

    this.startMeeting(idleChars, meetingTile, tileMap, blockedTiles, seats);
  }

  /**
   * Update meeting state. Called each frame from the game loop.
   */
  update(
    dt: number,
    characters: Map<number, Character>,
    meetingTile: { col: number; row: number },
    tileMap: TileTypeVal[][],
    blockedTiles: Set<string>,
    seats: Map<string, Seat>,
    walkableTiles: Array<{ col: number; row: number }>,
  ): void {
    // Tick cooldown
    if (this.cooldownTimer > 0) {
      this.cooldownTimer -= dt;
    }

    // Track idle timers for non-subagent characters
    for (const ch of characters.values()) {
      if (ch.isSubagent || ch.matrixEffect) continue;

      if (ch.isActive) {
        // Active character: reset idle timer
        this.idleTimers.set(ch.id, 0);

        // If this character was in a meeting and just became active, end meeting
        if (this.meetingParticipants.has(ch.id)) {
          this.endMeeting(characters, seats, tileMap, blockedTiles);
          return;
        }
        // If walking to meeting and got a tool_use, redirect to desk
        if (this.walkingToMeeting.has(ch.id)) {
          this.walkingToMeeting.delete(ch.id);
          this.sendToDesk(ch, seats, tileMap, blockedTiles);
        }
      } else {
        // Inactive: accumulate idle time
        const prev = this.idleTimers.get(ch.id) ?? 0;
        this.idleTimers.set(ch.id, prev + dt);
      }
    }

    // Check if meeting participants have arrived
    if (this.walkingToMeeting.size > 0) {
      for (const id of [...this.walkingToMeeting]) {
        const ch = characters.get(id);
        if (!ch) {
          this.walkingToMeeting.delete(id);
          continue;
        }
        // If character became active while walking to meeting, redirect
        if (ch.isActive) {
          this.walkingToMeeting.delete(id);
          this.sendToDesk(ch, seats, tileMap, blockedTiles);
          continue;
        }
        // Check if arrived (no longer walking)
        if (ch.state !== CharacterState.WALK) {
          this.walkingToMeeting.delete(id);
          this.meetingParticipants.add(id);
          // Face toward the meeting center
          this.faceToward(ch, meetingTile);
        }
      }
    }

    // Auto-meeting: check if enough characters have been idle long enough
    if (!this.meetingActive && this.cooldownTimer <= 0) {
      const longIdleChars: Character[] = [];
      for (const ch of characters.values()) {
        if (ch.isSubagent || ch.matrixEffect) continue;
        if (ch.isActive) continue;
        const idle = this.idleTimers.get(ch.id) ?? 0;
        if (idle >= IDLE_THRESHOLD_SEC && ch.state !== CharacterState.WALK) {
          longIdleChars.push(ch);
        }
      }
      if (longIdleChars.length >= MIN_IDLE_FOR_MEETING) {
        this.startMeeting(longIdleChars, meetingTile, tileMap, blockedTiles, seats);
      }
    }

    // Clean up deleted characters from tracking sets
    for (const id of this.meetingParticipants) {
      if (!characters.has(id)) this.meetingParticipants.delete(id);
    }
    for (const id of this.walkingToMeeting) {
      if (!characters.has(id)) this.walkingToMeeting.delete(id);
    }

    // If meeting active but no participants remain, clean up
    if (this.meetingActive && this.meetingParticipants.size === 0 && this.walkingToMeeting.size === 0) {
      this.meetingActive = false;
    }
  }

  private startMeeting(
    participants: Character[],
    meetingTile: { col: number; row: number },
    tileMap: TileTypeVal[][],
    blockedTiles: Set<string>,
    seats: Map<string, Seat>,
  ): void {
    this.meetingActive = true;
    this.cooldownTimer = MEETING_COOLDOWN_SEC;
    this.meetingParticipants.clear();
    this.walkingToMeeting.clear();

    // Compute spread positions around the meeting center
    const targets = this.getMeetingPositions(meetingTile, participants.length, tileMap, blockedTiles);

    for (let i = 0; i < participants.length; i++) {
      const ch = participants[i];
      const target = targets[i] || meetingTile;

      // Temporarily unblock own seat for pathfinding
      const seatKey = this.getOwnSeatKey(ch, seats);
      if (seatKey) blockedTiles.delete(seatKey);

      const path = findPath(
        ch.tileCol,
        ch.tileRow,
        target.col,
        target.row,
        tileMap,
        blockedTiles,
      );

      if (seatKey) blockedTiles.add(seatKey);

      if (path.length > 0) {
        ch.path = path;
        ch.moveProgress = 0;
        ch.state = CharacterState.WALK;
        ch.frame = 0;
        ch.frameTimer = 0;
        this.walkingToMeeting.add(ch.id);
      } else {
        // Already near the meeting area
        this.meetingParticipants.add(ch.id);
        this.faceToward(ch, meetingTile);
      }
    }
  }

  private endMeeting(
    characters: Map<number, Character>,
    seats: Map<string, Seat>,
    tileMap: TileTypeVal[][],
    blockedTiles: Set<string>,
  ): void {
    // Send all meeting participants back to their desks
    for (const id of this.meetingParticipants) {
      const ch = characters.get(id);
      if (ch) {
        this.sendToDesk(ch, seats, tileMap, blockedTiles);
      }
    }
    // Also redirect anyone still walking to the meeting
    for (const id of this.walkingToMeeting) {
      const ch = characters.get(id);
      if (ch) {
        this.sendToDesk(ch, seats, tileMap, blockedTiles);
      }
    }
    this.meetingParticipants.clear();
    this.walkingToMeeting.clear();
    this.meetingActive = false;
  }

  private sendToDesk(
    ch: Character,
    seats: Map<string, Seat>,
    tileMap: TileTypeVal[][],
    blockedTiles: Set<string>,
  ): void {
    if (!ch.seatId) return;
    const seat = seats.get(ch.seatId);
    if (!seat) return;

    // Temporarily unblock own seat for pathfinding
    const seatKey = `${seat.seatCol},${seat.seatRow}`;
    blockedTiles.delete(seatKey);

    const path = findPath(
      ch.tileCol,
      ch.tileRow,
      seat.seatCol,
      seat.seatRow,
      tileMap,
      blockedTiles,
    );

    blockedTiles.add(seatKey);

    if (path.length > 0) {
      ch.path = path;
      ch.moveProgress = 0;
      ch.state = CharacterState.WALK;
      ch.frame = 0;
      ch.frameTimer = 0;
    }
  }

  private getMeetingPositions(
    center: { col: number; row: number },
    count: number,
    tileMap: TileTypeVal[][],
    blockedTiles: Set<string>,
  ): Array<{ col: number; row: number }> {
    const positions: Array<{ col: number; row: number }> = [];
    // Spiral outward from center to find walkable tiles
    for (let r = 0; r <= MEETING_SPREAD_RADIUS && positions.length < count; r++) {
      for (let dc = -r; dc <= r && positions.length < count; dc++) {
        for (let dr = -r; dr <= r && positions.length < count; dr++) {
          if (Math.abs(dc) !== r && Math.abs(dr) !== r) continue; // only ring
          const col = center.col + dc;
          const row = center.row + dr;
          const rows = tileMap.length;
          const cols = rows > 0 ? tileMap[0].length : 0;
          if (row < 0 || row >= rows || col < 0 || col >= cols) continue;
          if (tileMap[row][col] === 0 || tileMap[row][col] === 255) continue; // WALL or VOID
          if (blockedTiles.has(`${col},${row}`)) continue;
          positions.push({ col, row });
        }
      }
    }
    // If we couldn't find enough positions, use the center for remaining
    while (positions.length < count) {
      positions.push(center);
    }
    return positions;
  }

  private faceToward(ch: Character, target: { col: number; row: number }): void {
    const dc = target.col - ch.tileCol;
    const dr = target.row - ch.tileRow;
    if (Math.abs(dc) >= Math.abs(dr)) {
      ch.dir = dc >= 0 ? Direction.RIGHT : Direction.LEFT;
    } else {
      ch.dir = dr >= 0 ? Direction.DOWN : Direction.UP;
    }
    ch.state = CharacterState.IDLE;
    ch.frame = 0;
    ch.frameTimer = 0;
  }

  private getOwnSeatKey(ch: Character, seats: Map<string, Seat>): string | null {
    if (!ch.seatId) return null;
    const seat = seats.get(ch.seatId);
    if (!seat) return null;
    return `${seat.seatCol},${seat.seatRow}`;
  }

  /** Whether a meeting is currently in progress */
  isMeetingActive(): boolean {
    return this.meetingActive;
  }

  /** Remove a character from meeting tracking (e.g., on removal) */
  removeCharacter(id: number): void {
    this.idleTimers.delete(id);
    this.meetingParticipants.delete(id);
    this.walkingToMeeting.delete(id);
  }
}
