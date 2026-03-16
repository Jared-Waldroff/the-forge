import crypto from "crypto";
import * as pty from "node-pty";
import { BrowserWindow } from "electron";
import { AgentInfo } from "./types";
import { PTY_KILL_TIMEOUT_MS } from "./constants";
import { FileWatcher } from "./fileWatcher";
import { TranscriptParser } from "./transcriptParser";

interface ManagedAgent {
  info: AgentInfo;
  pty: pty.IPty;
  killTimer: ReturnType<typeof setTimeout> | null;
  watcher: FileWatcher;
  parser: TranscriptParser;
}

export class AgentManager {
  private agents = new Map<string, ManagedAgent>();
  private window: BrowserWindow | null = null;

  setWindow(window: BrowserWindow): void {
    this.window = window;
    // Propagate to any already-created parsers
    for (const agent of this.agents.values()) {
      agent.parser.setWindow(window);
    }
  }

  spawnAgent(workingDir: string, skipPermissions = false): AgentInfo {
    const agentId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();

    const shell = process.env.SHELL || "/bin/zsh";
    const claudeArgs = skipPermissions
      ? `claude --session-id ${sessionId} --dangerously-skip-permissions`
      : `claude --session-id ${sessionId}`;

    const ptyProcess = pty.spawn(shell, ["-l", "-c", claudeArgs], {
      name: "xterm-256color",
      cols: 120,
      rows: 30,
      cwd: workingDir,
      env: {
        ...process.env,
        TERM: "xterm-256color",
      },
    });

    const info: AgentInfo = {
      agentId,
      sessionId,
      workingDir,
      pid: ptyProcess.pid,
      status: "active",
      currentTool: null,
      currentFile: null,
    };

    // Create transcript parser and file watcher for this agent
    const parser = new TranscriptParser(agentId);
    if (this.window) {
      parser.setWindow(this.window);
    }

    const jsonlPath = FileWatcher.resolveJsonlPath(workingDir, sessionId);
    console.log(`[AgentManager] Watching JSONL: ${jsonlPath}`);
    const watcher = new FileWatcher();
    watcher.watch(jsonlPath, (line: string) => parser.parseLine(line));

    const managed: ManagedAgent = {
      info,
      pty: ptyProcess,
      killTimer: null,
      watcher,
      parser,
    };

    this.agents.set(agentId, managed);

    ptyProcess.onData((data: string) => {
      this.sendToRenderer("pty:output", agentId, data);
    });

    ptyProcess.onExit(({ exitCode }) => {
      const agent = this.agents.get(agentId);
      // If killTimer is set, user-initiated kill already sent the removal event
      if (agent?.killTimer) {
        clearTimeout(agent.killTimer);
        agent.killTimer = null;
      }
      // Stop watching the JSONL file
      agent?.watcher.stop();
      this.agents.delete(agentId);

      const reason = exitCode === 0 ? "process_exit" : "crash";
      this.sendToRenderer("agent:removed", {
        agentId,
        reason,
        exitCode,
      });
    });

    this.sendToRenderer("agent:created", {
      agentId,
      cwd: workingDir,
      name: workingDir.split("/").pop() || workingDir,
    });

    return info;
  }

  writeToPty(agentId: string, data: string): void {
    const agent = this.agents.get(agentId);
    if (!agent) return;
    agent.pty.write(data);
  }

  resizePty(agentId: string, cols: number, rows: number): void {
    const agent = this.agents.get(agentId);
    if (!agent) return;
    agent.pty.resize(cols, rows);
  }

  killAgent(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (!agent) return;

    // Send SIGTERM first
    agent.pty.kill("SIGTERM");

    // Set a timer to force-kill with SIGKILL if still alive
    agent.killTimer = setTimeout(() => {
      if (this.agents.has(agentId)) {
        agent.pty.kill("SIGKILL");
      }
    }, PTY_KILL_TIMEOUT_MS);
  }

  killAll(): void {
    for (const agentId of this.agents.keys()) {
      this.killAgent(agentId);
    }
  }

  getAgent(agentId: string): AgentInfo | undefined {
    return this.agents.get(agentId)?.info;
  }

  getAllAgents(): AgentInfo[] {
    return Array.from(this.agents.values()).map((a) => a.info);
  }

  private sendToRenderer(channel: string, ...args: unknown[]): void {
    if (this.window && !this.window.isDestroyed()) {
      this.window.webContents.send(channel, ...args);
    }
  }
}
