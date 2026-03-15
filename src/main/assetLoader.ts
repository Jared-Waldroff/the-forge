/**
 * Asset Loader — PNG parsing and sprite extraction for the main process.
 *
 * Ported from Pixel Agents' assetLoader.ts. All VSCode extension API
 * references removed; uses Node.js fs directly.  Accepts file paths
 * as arguments rather than extension context URIs.
 */

import * as fs from "fs";
import * as path from "path";
import { PNG } from "pngjs";

import type {
  SpriteData,
  FurnitureAsset,
  CharacterDirectionSprites,
} from "./types";

// ── Constants (mirrored from Pixel Agents src/constants.ts) ──────

const PNG_ALPHA_THRESHOLD = 2;
const WALL_PIECE_WIDTH = 16;
const WALL_PIECE_HEIGHT = 32;
const WALL_GRID_COLS = 4;
const WALL_BITMASK_COUNT = 16;
const FLOOR_TILE_SIZE = 16;
const CHARACTER_DIRECTIONS = ["down", "up", "right"] as const;
const CHAR_FRAME_W = 16;
const CHAR_FRAME_H = 32;
const CHAR_FRAMES_PER_ROW = 7;
const CHAR_COUNT = 6;

// ── Manifest types ───────────────────────────────────────────────

interface ManifestAsset {
  type: "asset";
  id: string;
  file: string;
  width: number;
  height: number;
  footprintW: number;
  footprintH: number;
  orientation?: string;
  state?: string;
  frame?: number;
  mirrorSide?: boolean;
}

interface ManifestGroup {
  type: "group";
  groupType: "rotation" | "state" | "animation";
  rotationScheme?: string;
  orientation?: string;
  state?: string;
  members: ManifestNode[];
}

type ManifestNode = ManifestAsset | ManifestGroup;

interface FurnitureManifest {
  id: string;
  name: string;
  category: string;
  canPlaceOnWalls: boolean;
  canPlaceOnSurfaces: boolean;
  backgroundTiles: number;
  type: "asset" | "group";
  file?: string;
  width?: number;
  height?: number;
  footprintW?: number;
  footprintH?: number;
  groupType?: string;
  rotationScheme?: string;
  members?: ManifestNode[];
}

interface InheritedProps {
  groupId: string;
  name: string;
  category: string;
  canPlaceOnWalls: boolean;
  canPlaceOnSurfaces: boolean;
  backgroundTiles: number;
  orientation?: string;
  state?: string;
  rotationScheme?: string;
  animationGroup?: string;
}

// ── RGBA helpers ─────────────────────────────────────────────────

function rgbaToHex(r: number, g: number, b: number, a: number): string {
  if (a < PNG_ALPHA_THRESHOLD) return "";
  const rgb =
    `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`.toUpperCase();
  if (a >= 255) return rgb;
  return `${rgb}${a.toString(16).padStart(2, "0").toUpperCase()}`;
}

// ── Core PNG -> SpriteData ───────────────────────────────────────

export function pngToSpriteData(
  pngBuffer: Buffer,
  width: number,
  height: number,
): SpriteData {
  try {
    const png = PNG.sync.read(pngBuffer);

    if (png.width !== width || png.height !== height) {
      console.warn(
        `[AssetLoader] PNG dimensions mismatch: expected ${width}x${height}, got ${png.width}x${png.height}`,
      );
    }

    const sprite: SpriteData = [];
    const data = png.data;

    for (let y = 0; y < height; y++) {
      const row: string[] = [];
      for (let x = 0; x < width; x++) {
        const idx = (y * png.width + x) * 4;
        row.push(rgbaToHex(data[idx], data[idx + 1], data[idx + 2], data[idx + 3]));
      }
      sprite.push(row);
    }

    return sprite;
  } catch (err) {
    console.warn(
      `[AssetLoader] Failed to parse PNG: ${err instanceof Error ? err.message : err}`,
    );
    const sprite: SpriteData = [];
    for (let y = 0; y < height; y++) {
      sprite.push(new Array(width).fill(""));
    }
    return sprite;
  }
}

/**
 * Read a PNG file from disk and convert it to SpriteData.
 * Returns null if the file does not exist.
 */
export function loadPngFile(
  filePath: string,
  width: number,
  height: number,
): SpriteData | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const buf = fs.readFileSync(filePath);
  return pngToSpriteData(buf, width, height);
}

// ── Character sprite loading ─────────────────────────────────────

/**
 * Load pre-colored character sprites from a directory containing
 * char_0.png through char_5.png (each 112x96).
 *
 * Each PNG has 3 direction rows (down, up, right) x 7 frames (16x32 each).
 * Returns an array of 6 CharacterDirectionSprites (one per character).
 */
export function loadCharacterSprites(
  charDir: string,
): CharacterDirectionSprites[] | null {
  try {
    const characters: CharacterDirectionSprites[] = [];

    for (let ci = 0; ci < CHAR_COUNT; ci++) {
      const filePath = path.join(charDir, `char_${ci}.png`);
      if (!fs.existsSync(filePath)) {
        console.warn(
          `[AssetLoader] Character sprite not found: ${filePath}`,
        );
        return null;
      }

      const pngBuffer = fs.readFileSync(filePath);
      const png = PNG.sync.read(pngBuffer);

      const charData: CharacterDirectionSprites = {
        down: [],
        up: [],
        right: [],
      };

      for (let dirIdx = 0; dirIdx < CHARACTER_DIRECTIONS.length; dirIdx++) {
        const dir = CHARACTER_DIRECTIONS[dirIdx];
        const rowOffsetY = dirIdx * CHAR_FRAME_H;
        const frames: SpriteData[] = [];

        for (let f = 0; f < CHAR_FRAMES_PER_ROW; f++) {
          const sprite: SpriteData = [];
          const frameOffsetX = f * CHAR_FRAME_W;
          for (let y = 0; y < CHAR_FRAME_H; y++) {
            const row: string[] = [];
            for (let x = 0; x < CHAR_FRAME_W; x++) {
              const idx =
                ((rowOffsetY + y) * png.width + (frameOffsetX + x)) * 4;
              row.push(
                rgbaToHex(
                  png.data[idx],
                  png.data[idx + 1],
                  png.data[idx + 2],
                  png.data[idx + 3],
                ),
              );
            }
            sprite.push(row);
          }
          frames.push(sprite);
        }
        charData[dir] = frames;
      }
      characters.push(charData);
    }

    console.log(
      `[AssetLoader] Loaded ${characters.length} character sprites (${CHAR_FRAMES_PER_ROW} frames x 3 directions each)`,
    );
    return characters;
  } catch (err) {
    console.error(
      `[AssetLoader] Error loading character sprites: ${err instanceof Error ? err.message : err}`,
    );
    return null;
  }
}

// ── Floor tile loading ───────────────────────────────────────────

/**
 * Load floor tile patterns from a directory containing floor_0.png
 * through floor_N.png (each 16x16).  Returns array of SpriteData.
 */
export function loadFloorTiles(floorsDir: string): SpriteData[] | null {
  try {
    if (!fs.existsSync(floorsDir)) {
      console.warn(`[AssetLoader] No floors directory: ${floorsDir}`);
      return null;
    }

    const entries = fs.readdirSync(floorsDir);
    const floorFiles: { index: number; filename: string }[] = [];
    for (const entry of entries) {
      const match = /^floor_(\d+)\.png$/i.exec(entry);
      if (match) {
        floorFiles.push({ index: parseInt(match[1], 10), filename: entry });
      }
    }

    if (floorFiles.length === 0) {
      console.warn("[AssetLoader] No floor_N.png files found");
      return null;
    }

    floorFiles.sort((a, b) => a.index - b.index);

    const sprites: SpriteData[] = [];
    for (const { filename } of floorFiles) {
      const filePath = path.join(floorsDir, filename);
      const pngBuffer = fs.readFileSync(filePath);
      sprites.push(
        pngToSpriteData(pngBuffer, FLOOR_TILE_SIZE, FLOOR_TILE_SIZE),
      );
    }

    console.log(
      `[AssetLoader] Loaded ${sprites.length} floor tile patterns`,
    );
    return sprites;
  } catch (err) {
    console.error(
      `[AssetLoader] Error loading floor tiles: ${err instanceof Error ? err.message : err}`,
    );
    return null;
  }
}

// ── Wall tile loading ────────────────────────────────────────────

/**
 * Parse a single wall PNG (64x128, 4x4 grid of 16x32 pieces) into
 * 16 bitmask-indexed sprites.
 * Piece at bitmask M: col = M % 4, row = floor(M / 4).
 */
function parseWallPng(pngBuffer: Buffer): SpriteData[] {
  const png = PNG.sync.read(pngBuffer);
  const sprites: SpriteData[] = [];

  for (let mask = 0; mask < WALL_BITMASK_COUNT; mask++) {
    const ox = (mask % WALL_GRID_COLS) * WALL_PIECE_WIDTH;
    const oy = Math.floor(mask / WALL_GRID_COLS) * WALL_PIECE_HEIGHT;
    const sprite: SpriteData = [];
    for (let r = 0; r < WALL_PIECE_HEIGHT; r++) {
      const row: string[] = [];
      for (let c = 0; c < WALL_PIECE_WIDTH; c++) {
        const idx = ((oy + r) * png.width + (ox + c)) * 4;
        row.push(
          rgbaToHex(
            png.data[idx],
            png.data[idx + 1],
            png.data[idx + 2],
            png.data[idx + 3],
          ),
        );
      }
      sprite.push(row);
    }
    sprites.push(sprite);
  }

  return sprites;
}

/**
 * Load wall tile sets from a directory containing wall_N.png files.
 * Each PNG is a 64x128 grid of 16 bitmask pieces.
 * Returns a flat array of all bitmask sprites (16 per wall set).
 */
export function loadWallTiles(wallsDir: string): SpriteData[] | null {
  try {
    if (!fs.existsSync(wallsDir)) {
      console.warn(`[AssetLoader] No walls directory: ${wallsDir}`);
      return null;
    }

    const entries = fs.readdirSync(wallsDir);
    const wallFiles: { index: number; filename: string }[] = [];
    for (const entry of entries) {
      const match = /^wall_(\d+)\.png$/i.exec(entry);
      if (match) {
        wallFiles.push({ index: parseInt(match[1], 10), filename: entry });
      }
    }

    if (wallFiles.length === 0) {
      console.warn("[AssetLoader] No wall_N.png files found");
      return null;
    }

    wallFiles.sort((a, b) => a.index - b.index);

    // For the theme system we flatten all sets into a single array.
    // Typically there is only one wall_0.png with 16 pieces.
    const allSprites: SpriteData[] = [];
    for (const { filename } of wallFiles) {
      const filePath = path.join(wallsDir, filename);
      const pngBuffer = fs.readFileSync(filePath);
      allSprites.push(...parseWallPng(pngBuffer));
    }

    console.log(
      `[AssetLoader] Loaded ${allSprites.length} wall tile pieces from ${wallFiles.length} set(s)`,
    );
    return allSprites;
  } catch (err) {
    console.error(
      `[AssetLoader] Error loading wall tiles: ${err instanceof Error ? err.message : err}`,
    );
    return null;
  }
}

// ── Furniture manifest loading ───────────────────────────────────

/**
 * Recursively flatten a manifest node into FurnitureAsset[].
 * Inherited properties flow from root to all leaf assets.
 */
function flattenManifest(
  node: ManifestNode,
  inherited: InheritedProps,
): FurnitureAsset[] {
  if (node.type === "asset") {
    const asset = node as ManifestAsset;
    const orientation = asset.orientation ?? inherited.orientation;
    const state = asset.state ?? inherited.state;
    return [
      {
        id: asset.id,
        name: inherited.name,
        label: inherited.name,
        category: inherited.category,
        file: asset.file,
        width: asset.width,
        height: asset.height,
        footprintW: asset.footprintW,
        footprintH: asset.footprintH,
        isDesk: inherited.category === "desks",
        canPlaceOnWalls: inherited.canPlaceOnWalls,
        canPlaceOnSurfaces: inherited.canPlaceOnSurfaces,
        backgroundTiles: inherited.backgroundTiles,
        groupId: inherited.groupId,
        ...(orientation ? { orientation } : {}),
        ...(state ? { state } : {}),
        ...(asset.mirrorSide ? { mirrorSide: true } : {}),
        ...(inherited.rotationScheme
          ? { rotationScheme: inherited.rotationScheme }
          : {}),
        ...(inherited.animationGroup
          ? { animationGroup: inherited.animationGroup }
          : {}),
        ...(asset.frame !== undefined ? { frame: asset.frame } : {}),
      },
    ];
  }

  // Group node
  const group = node as ManifestGroup;
  const results: FurnitureAsset[] = [];

  for (const member of group.members) {
    const childProps: InheritedProps = { ...inherited };

    if (group.groupType === "rotation") {
      if (group.rotationScheme) {
        childProps.rotationScheme = group.rotationScheme;
      }
    }

    if (group.groupType === "state") {
      if (group.orientation) {
        childProps.orientation = group.orientation;
      }
      if (group.state) {
        childProps.state = group.state;
      }
    }

    if (group.groupType === "animation") {
      const orient = group.orientation ?? inherited.orientation ?? "";
      const st = group.state ?? inherited.state ?? "";
      childProps.animationGroup =
        `${inherited.groupId}_${orient}_${st}`.toUpperCase();
      if (group.state) {
        childProps.state = group.state;
      }
    }

    if (group.orientation && !childProps.orientation) {
      childProps.orientation = group.orientation;
    }

    results.push(...flattenManifest(member, childProps));
  }

  return results;
}

export interface LoadedFurniture {
  catalog: FurnitureAsset[];
  sprites: Record<string, SpriteData>;
}

/**
 * Load furniture assets from a directory containing per-item subdirectories,
 * each with a manifest.json and associated PNGs.
 */
export function loadFurnitureAssets(
  furnitureDir: string,
): LoadedFurniture | null {
  try {
    if (!fs.existsSync(furnitureDir)) {
      console.warn(
        `[AssetLoader] No furniture directory: ${furnitureDir}`,
      );
      return null;
    }

    const entries = fs.readdirSync(furnitureDir, { withFileTypes: true });
    const dirs = entries.filter((e) => e.isDirectory());

    if (dirs.length === 0) {
      console.warn("[AssetLoader] No furniture subdirectories found");
      return null;
    }

    const catalog: FurnitureAsset[] = [];
    const sprites: Record<string, SpriteData> = {};

    for (const dir of dirs) {
      const itemDir = path.join(furnitureDir, dir.name);
      const manifestPath = path.join(itemDir, "manifest.json");

      if (!fs.existsSync(manifestPath)) {
        console.warn(
          `[AssetLoader] No manifest.json in ${dir.name}`,
        );
        continue;
      }

      try {
        const manifestContent = fs.readFileSync(manifestPath, "utf-8");
        const manifest = JSON.parse(manifestContent) as FurnitureManifest;

        const inherited: InheritedProps = {
          groupId: manifest.id,
          name: manifest.name,
          category: manifest.category,
          canPlaceOnWalls: manifest.canPlaceOnWalls,
          canPlaceOnSurfaces: manifest.canPlaceOnSurfaces,
          backgroundTiles: manifest.backgroundTiles,
        };

        let assets: FurnitureAsset[];

        if (manifest.type === "asset") {
          assets = [
            {
              id: manifest.id,
              name: manifest.name,
              label: manifest.name,
              category: manifest.category,
              file: manifest.file ?? `${manifest.id}.png`,
              width: manifest.width!,
              height: manifest.height!,
              footprintW: manifest.footprintW!,
              footprintH: manifest.footprintH!,
              isDesk: manifest.category === "desks",
              canPlaceOnWalls: manifest.canPlaceOnWalls,
              canPlaceOnSurfaces: manifest.canPlaceOnSurfaces,
              backgroundTiles: manifest.backgroundTiles,
              groupId: manifest.id,
            },
          ];
        } else {
          if (manifest.rotationScheme) {
            inherited.rotationScheme = manifest.rotationScheme;
          }
          const rootGroup: ManifestGroup = {
            type: "group",
            groupType: manifest.groupType as
              | "rotation"
              | "state"
              | "animation",
            rotationScheme: manifest.rotationScheme,
            members: manifest.members!,
          };
          assets = flattenManifest(rootGroup, inherited);
        }

        // Load PNGs for each asset
        for (const asset of assets) {
          try {
            const assetPath = path.join(itemDir, asset.file);
            if (!fs.existsSync(assetPath)) {
              console.warn(
                `[AssetLoader] Asset file not found: ${asset.file} in ${dir.name}`,
              );
              continue;
            }

            const pngBuffer = fs.readFileSync(assetPath);
            sprites[asset.id] = pngToSpriteData(
              pngBuffer,
              asset.width,
              asset.height,
            );
          } catch (err) {
            console.warn(
              `[AssetLoader] Error loading ${asset.id}: ${err instanceof Error ? err.message : err}`,
            );
          }
        }

        catalog.push(...assets);
      } catch (err) {
        console.warn(
          `[AssetLoader] Error processing ${dir.name}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    console.log(
      `[AssetLoader] Loaded ${Object.keys(sprites).length} / ${catalog.length} furniture assets`,
    );
    return { catalog, sprites };
  } catch (err) {
    console.error(
      `[AssetLoader] Error loading furniture: ${err instanceof Error ? err.message : err}`,
    );
    return null;
  }
}
