/**
 * Config persistence — reads/writes ~/.the-forge/config.json.
 *
 * Provides a simple key-value config store that persists across sessions.
 * Creates the ~/.the-forge/ directory if it doesn't exist.
 */

import * as fs from "fs";
import * as path from "path";
import { app } from "electron";

export interface AppConfig {
  defaultEditor: string;
  soundEnabled: boolean;
  masterVolume: number;
  activeTheme: string;
  terminalFontSize: number;
  terminalFontFamily: string;
  firstRunComplete: boolean;
  skipPermissions: boolean;
  [key: string]: unknown;
}

const DEFAULT_CONFIG: AppConfig = {
  defaultEditor: "",
  soundEnabled: true,
  masterVolume: 80,
  activeTheme: "office",
  terminalFontSize: 13,
  terminalFontFamily: "Menlo",
  firstRunComplete: false,
  skipPermissions: false,
};

export class ConfigStore {
  private configDir: string;
  private configPath: string;
  private config: AppConfig;

  constructor() {
    this.configDir = path.join(app.getPath("home"), ".the-forge");
    this.configPath = path.join(this.configDir, "config.json");
    this.config = { ...DEFAULT_CONFIG };
    this.load();
  }

  /** Read config from disk. Merges with defaults for any missing keys. */
  private load(): void {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, "utf-8");
        const parsed = JSON.parse(raw) as Partial<AppConfig>;
        this.config = { ...DEFAULT_CONFIG, ...parsed };
      }
    } catch (err) {
      console.warn(
        "[ConfigStore] Failed to load config, using defaults:",
        err instanceof Error ? err.message : err,
      );
      this.config = { ...DEFAULT_CONFIG };
    }
  }

  /** Write current config to disk. Creates directory if needed. */
  private save(): void {
    try {
      fs.mkdirSync(this.configDir, { recursive: true });
      fs.writeFileSync(
        this.configPath,
        JSON.stringify(this.config, null, 2),
        "utf-8",
      );
    } catch (err) {
      console.error(
        "[ConfigStore] Failed to save config:",
        err instanceof Error ? err.message : err,
      );
    }
  }

  /** Get a single config value. */
  get<K extends keyof AppConfig>(key: K): AppConfig[K] {
    return this.config[key];
  }

  /** Set a single config value and persist. */
  set<K extends keyof AppConfig>(key: K, value: AppConfig[K]): void {
    this.config[key] = value;
    this.save();
  }

  /** Get all config values. */
  getAll(): AppConfig {
    return { ...this.config };
  }
}
