import fs from "fs";
import path from "path";
import {
  CLAUDE_PROJECTS_DIR,
  JSONL_POLL_INTERVAL_MS,
  JSONL_WATCH_TIMEOUT_MS,
} from "./constants";

export type LineCallback = (line: string) => void;

export class FileWatcher {
  private fsWatcher: fs.FSWatcher | null = null;
  private pollInterval: ReturnType<typeof setInterval> | null = null;
  private fallbackInterval: ReturnType<typeof setInterval> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private filePosition = 0;
  private lineBuffer = "";
  private stopped = false;

  /**
   * Computes the JSONL path for a Claude Code session.
   * The working directory path is converted by replacing non-alphanumeric chars
   * with hyphens and stripping leading hyphens.
   *
   * Example: /Users/jared/my-app -> Users-jared-my-app
   */
  static resolveJsonlPath(workingDir: string, sessionId: string): string {
    const dirPath = workingDir
      .replace(/[^a-zA-Z0-9]/g, "-")
      .replace(/^-+/, "");
    return path.join(CLAUDE_PROJECTS_DIR, dirPath, `${sessionId}.jsonl`);
  }

  /**
   * Starts watching a JSONL file. If the file does not yet exist, polls every
   * JSONL_POLL_INTERVAL_MS until it appears (up to JSONL_WATCH_TIMEOUT_MS),
   * then sets up triple-redundant watching.
   */
  watch(filePath: string, onLine: LineCallback): void {
    this.stopped = false;

    const startWatching = () => {
      if (this.stopped) return;
      this.startWatchers(filePath, onLine);
    };

    if (fs.existsSync(filePath)) {
      startWatching();
      return;
    }

    // Poll until file appears or timeout
    const deadline = Date.now() + JSONL_WATCH_TIMEOUT_MS;

    this.pollTimer = setInterval(() => {
      if (this.stopped) {
        if (this.pollTimer !== null) {
          clearInterval(this.pollTimer);
          this.pollTimer = null;
        }
        return;
      }

      if (fs.existsSync(filePath)) {
        if (this.pollTimer !== null) {
          clearInterval(this.pollTimer);
          this.pollTimer = null;
        }
        startWatching();
        return;
      }

      if (Date.now() >= deadline) {
        if (this.pollTimer !== null) {
          clearInterval(this.pollTimer);
          this.pollTimer = null;
        }
        // Timed out waiting for file — stop silently
      }
    }, JSONL_POLL_INTERVAL_MS);
  }

  /**
   * Sets up all three watchers: fs.watch, fs.watchFile, and setInterval fallback.
   */
  private startWatchers(filePath: string, onLine: LineCallback): void {
    // Read any bytes already in the file
    this.readNewLines(filePath, onLine);

    // 1. fs.watch — fast OS-level notifications
    try {
      this.fsWatcher = fs.watch(filePath, () => {
        this.readNewLines(filePath, onLine);
      });
      this.fsWatcher.on("error", () => {
        // Ignore errors from fs.watch; fallbacks will cover it
      });
    } catch {
      // fs.watch may not be supported in all environments; fallbacks cover this
    }

    // 2. fs.watchFile — backup polling via stat (1s interval)
    fs.watchFile(filePath, { interval: JSONL_POLL_INTERVAL_MS }, () => {
      this.readNewLines(filePath, onLine);
    });
    this.pollInterval = null; // track that watchFile is registered

    // 3. setInterval — final fallback (2s interval)
    this.fallbackInterval = setInterval(() => {
      this.readNewLines(filePath, onLine);
    }, JSONL_POLL_INTERVAL_MS * 2);

    // Store filePath so stop() can unwatchFile
    this._watchedFilePath = filePath;
  }

  private _watchedFilePath: string | null = null;

  /**
   * Reads new bytes from the file starting at the last known position,
   * buffers partial lines, and emits complete trimmed lines via onLine.
   */
  private readNewLines(filePath: string, onLine: LineCallback): void {
    if (this.stopped) return;

    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return;
    }

    if (stat.size <= this.filePosition) {
      return;
    }

    let fd: number;
    try {
      fd = fs.openSync(filePath, "r");
    } catch {
      return;
    }

    try {
      const length = stat.size - this.filePosition;
      const buffer = Buffer.alloc(length);
      const bytesRead = fs.readSync(fd, buffer, 0, length, this.filePosition);
      this.filePosition += bytesRead;

      const chunk = buffer.slice(0, bytesRead).toString("utf8");
      this.lineBuffer += chunk;

      const lines = this.lineBuffer.split("\n");
      // Keep the last element as the incomplete fragment
      this.lineBuffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.length > 0) {
          onLine(trimmed);
        }
      }
    } finally {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close errors
      }
    }
  }

  /**
   * Cleans up all watchers, intervals, and timers.
   */
  stop(): void {
    this.stopped = true;

    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    if (this.fsWatcher !== null) {
      try {
        this.fsWatcher.close();
      } catch {
        // Ignore
      }
      this.fsWatcher = null;
    }

    if (this._watchedFilePath !== null) {
      try {
        fs.unwatchFile(this._watchedFilePath);
      } catch {
        // Ignore
      }
    }

    if (this.fallbackInterval !== null) {
      clearInterval(this.fallbackInterval);
      this.fallbackInterval = null;
    }

    this._watchedFilePath = null;
    this.filePosition = 0;
    this.lineBuffer = "";
  }
}
