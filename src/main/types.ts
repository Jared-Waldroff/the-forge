export interface AgentInfo {
  agentId: string;
  sessionId: string;
  workingDir: string;
  pid: number;
  status: "active" | "waiting" | "permission" | "error";
  currentTool: string | null;
  currentFile: string | null;
}

// ── Sprite types ─────────────────────────────────────────────────

/**
 * 2D array of hex color strings.
 * '' = transparent, '#RRGGBB' = opaque, '#RRGGBBAA' = semi-transparent.
 * Indexed as [row][col].
 */
export type SpriteData = string[][];

/** Directional frame arrays for a single character sprite sheet. */
export interface CharacterDirectionSprites {
  down: SpriteData[];
  up: SpriteData[];
  right: SpriteData[];
}

// ── Furniture types ──────────────────────────────────────────────

export interface FurnitureAsset {
  id: string;
  name: string;
  label: string;
  category: string;
  file: string;
  width: number;
  height: number;
  footprintW: number;
  footprintH: number;
  isDesk: boolean;
  canPlaceOnWalls: boolean;
  canPlaceOnSurfaces?: boolean;
  backgroundTiles?: number;
  groupId?: string;
  orientation?: string;
  state?: string;
  mirrorSide?: boolean;
  rotationScheme?: string;
  animationGroup?: string;
  frame?: number;
}

// ── Theme types ──────────────────────────────────────────────────

export interface ThemeManifest {
  id: string;
  name: string;
  description: string;
  icon: string;
  palette: {
    primary: string;
    secondary: string;
    background: string;
    accent: string;
  };
  characters: { types: string[] };
  entrance: { type: string; animation: string };
  meetingArea: { type: string; radius: number };
}

export interface ThemeInfo {
  id: string;
  name: string;
  icon: string;
}

export interface ThemeAssets {
  manifest: ThemeManifest;
  /** 6 characters, each with directional frame arrays */
  characters: CharacterDirectionSprites[];
  /** Up to 9 floor tile patterns (16x16 each) */
  floors: SpriteData[];
  /** 16 bitmask wall pieces (16x32 each) */
  walls: SpriteData[];
  /** Raw manifest data for furniture catalog building */
  furnitureManifests: FurnitureAsset[];
  /** Sprite ID -> sprite data for all furniture */
  furnitureSprites: Record<string, SpriteData>;
  /** Raw layout JSON */
  defaultLayout: Record<string, unknown> | null;
}
