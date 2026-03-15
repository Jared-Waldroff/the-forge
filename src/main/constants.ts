import path from "path";
import os from "os";

export const FORGE_DIR = path.join(os.homedir(), ".the-forge");
export const LAYOUTS_DIR = path.join(FORGE_DIR, "layouts");
export const CONFIG_PATH = path.join(FORGE_DIR, "config.json");
export const SESSIONS_PATH = path.join(FORGE_DIR, "agents", "sessions.json");
export const CLAUDE_PROJECTS_DIR = path.join(
  os.homedir(),
  ".claude",
  "projects",
);
export const PTY_KILL_TIMEOUT_MS = 5000;
export const JSONL_WATCH_TIMEOUT_MS = 10000;
export const JSONL_POLL_INTERVAL_MS = 1000;
