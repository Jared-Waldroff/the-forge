/**
 * Theme Manager — discovers, validates, and loads theme packs from
 * the themes/ directory.  Each theme is a subdirectory containing:
 *
 *   theme.json          — metadata / manifest
 *   characters/          — char_0.png .. char_5.png  (112x96 each)
 *   floors/              — floor_0.png .. floor_8.png (16x16 each)
 *   walls/               — wall_0.png  (64x128)
 *   furniture/           — per-item subdirs with manifest.json + PNGs
 *   default-layout.json  — starting office layout
 */

import * as fs from "fs";
import * as path from "path";

import {
  loadCharacterSprites,
  loadFloorTiles,
  loadWallTiles,
  loadFurnitureAssets,
} from "./assetLoader";

import type {
  ThemeManifest,
  ThemeInfo,
  ThemeAssets,
} from "./types";

// Files that must exist in a valid theme directory.
const REQUIRED_FILES = ["theme.json"];

export class ThemeManager {
  private themesDir: string;

  constructor(themesDir: string) {
    this.themesDir = themesDir;
  }

  // ── Discovery ────────────────────────────────────────────────

  /**
   * Read all subdirectories of themesDir, parse their theme.json,
   * and return summary info for each valid theme.
   */
  listThemes(): ThemeInfo[] {
    if (!fs.existsSync(this.themesDir)) {
      console.warn(
        `[ThemeManager] Themes directory does not exist: ${this.themesDir}`,
      );
      return [];
    }

    const entries = fs.readdirSync(this.themesDir, { withFileTypes: true });
    const themes: ThemeInfo[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;

      const themeDir = path.join(this.themesDir, entry.name);
      const manifestPath = path.join(themeDir, "theme.json");

      if (!fs.existsSync(manifestPath)) {
        console.warn(
          `[ThemeManager] Skipping ${entry.name}: no theme.json`,
        );
        continue;
      }

      try {
        const raw = fs.readFileSync(manifestPath, "utf-8");
        const manifest = JSON.parse(raw) as ThemeManifest;
        themes.push({
          id: manifest.id,
          name: manifest.name,
          icon: manifest.icon,
        });
      } catch (err) {
        console.warn(
          `[ThemeManager] Skipping ${entry.name}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    console.log(
      `[ThemeManager] Found ${themes.length} theme(s) in ${this.themesDir}`,
    );
    return themes;
  }

  // ── Loading ──────────────────────────────────────────────────

  /**
   * Fully load all assets for a given theme.
   * Throws on malformed theme.json; logs warnings for missing PNGs
   * (renderer will show magenta placeholder for null sprites).
   */
  loadTheme(themeId: string): ThemeAssets {
    const themeDir = path.join(this.themesDir, themeId);

    // ── Read & validate theme.json ──
    const manifestPath = path.join(themeDir, "theme.json");
    if (!fs.existsSync(manifestPath)) {
      throw new Error(
        `Theme "${themeId}" not found — missing ${manifestPath}`,
      );
    }

    let manifest: ThemeManifest;
    try {
      const raw = fs.readFileSync(manifestPath, "utf-8");
      manifest = JSON.parse(raw) as ThemeManifest;
    } catch (err) {
      throw new Error(
        `Malformed theme.json for "${themeId}": ${err instanceof Error ? err.message : err}`,
      );
    }

    if (!manifest.id || !manifest.name) {
      throw new Error(
        `theme.json for "${themeId}" is missing required id/name fields`,
      );
    }

    console.log(
      `[ThemeManager] Loading theme "${manifest.name}" (${themeId})`,
    );

    // ── Characters ──
    const charDir = path.join(themeDir, "characters");
    const characters = loadCharacterSprites(charDir);
    if (!characters) {
      console.warn(
        `[ThemeManager] No character sprites loaded for theme "${themeId}"`,
      );
    }

    // ── Floors ──
    const floorsDir = path.join(themeDir, "floors");
    const floors = loadFloorTiles(floorsDir);
    if (!floors) {
      console.warn(
        `[ThemeManager] No floor tiles loaded for theme "${themeId}"`,
      );
    }

    // ── Walls ──
    const wallsDir = path.join(themeDir, "walls");
    const walls = loadWallTiles(wallsDir);
    if (!walls) {
      console.warn(
        `[ThemeManager] No wall tiles loaded for theme "${themeId}"`,
      );
    }

    // ── Furniture ──
    const furnitureDir = path.join(themeDir, "furniture");
    const furniture = loadFurnitureAssets(furnitureDir);

    // ── Default layout ──
    let defaultLayout: Record<string, unknown> | null = null;
    const layoutPath = path.join(themeDir, "default-layout.json");
    if (fs.existsSync(layoutPath)) {
      try {
        const raw = fs.readFileSync(layoutPath, "utf-8");
        defaultLayout = JSON.parse(raw) as Record<string, unknown>;
        console.log(
          `[ThemeManager] Loaded default layout (${defaultLayout.cols}x${defaultLayout.rows})`,
        );
      } catch (err) {
        console.warn(
          `[ThemeManager] Error reading default-layout.json: ${err instanceof Error ? err.message : err}`,
        );
      }
    } else {
      console.warn(
        `[ThemeManager] No default-layout.json for theme "${themeId}"`,
      );
    }

    const assets: ThemeAssets = {
      manifest,
      characters: characters ?? [],
      floors: floors ?? [],
      walls: walls ?? [],
      furnitureManifests: furniture?.catalog ?? [],
      furnitureSprites: furniture?.sprites ?? {},
      defaultLayout,
    };

    const charCount = assets.characters.length;
    const floorCount = assets.floors.length;
    const wallCount = assets.walls.length;
    const furnitureCount = assets.furnitureManifests.length;
    console.log(
      `[ThemeManager] Theme "${manifest.name}" loaded: ` +
        `${charCount} characters, ${floorCount} floors, ${wallCount} walls, ${furnitureCount} furniture`,
    );

    return assets;
  }

  // ── Validation ───────────────────────────────────────────────

  /**
   * Check whether a theme directory has all expected files.
   * Returns a list of missing file paths (empty = valid).
   */
  validateTheme(themeId: string): string[] {
    const themeDir = path.join(this.themesDir, themeId);
    const missing: string[] = [];

    // Required root files
    for (const file of REQUIRED_FILES) {
      const filePath = path.join(themeDir, file);
      if (!fs.existsSync(filePath)) {
        missing.push(file);
      }
    }

    // Character sprites (char_0..5.png)
    for (let i = 0; i < 6; i++) {
      const charFile = path.join(themeDir, "characters", `char_${i}.png`);
      if (!fs.existsSync(charFile)) {
        missing.push(`characters/char_${i}.png`);
      }
    }

    // Floor tiles (floor_0..8.png)
    for (let i = 0; i <= 8; i++) {
      const floorFile = path.join(themeDir, "floors", `floor_${i}.png`);
      if (!fs.existsSync(floorFile)) {
        missing.push(`floors/floor_${i}.png`);
      }
    }

    // Wall tiles (wall_0.png)
    const wallFile = path.join(themeDir, "walls", "wall_0.png");
    if (!fs.existsSync(wallFile)) {
      missing.push("walls/wall_0.png");
    }

    // Default layout
    const layoutFile = path.join(themeDir, "default-layout.json");
    if (!fs.existsSync(layoutFile)) {
      missing.push("default-layout.json");
    }

    if (missing.length > 0) {
      console.warn(
        `[ThemeManager] Theme "${themeId}" is missing ${missing.length} file(s): ${missing.join(", ")}`,
      );
    }

    return missing;
  }
}
