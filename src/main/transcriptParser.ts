import { BrowserWindow } from "electron";

const TYPING_TOOLS = new Set(["Write", "Edit", "Bash", "Task", "Agent"]);
const READING_TOOLS = new Set(["Read", "Grep", "Glob", "WebFetch", "WebSearch"]);

function classifyTool(name: string): "typing" | "reading" | "other" {
  if (TYPING_TOOLS.has(name)) return "typing";
  if (READING_TOOLS.has(name)) return "reading";
  return "other";
}

interface ToolUseBlock {
  type: "tool_use";
  id?: string;
  name: string;
  input?: Record<string, unknown>;
}

interface ToolResultBlock {
  type: "tool_result";
}

type ContentBlock = ToolUseBlock | ToolResultBlock | { type: string };

interface TranscriptRecord {
  type: "assistant" | "user" | "system";
  subtype?: string;
  message?: {
    content?: ContentBlock[];
  };
}

export class TranscriptParser {
  private agentId: string;
  private window: BrowserWindow | null = null;
  private activeTools = new Set<string>();
  private doneTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(agentId: string) {
    this.agentId = agentId;
  }

  setWindow(window: BrowserWindow): void {
    this.window = window;
  }

  parseLine(line: string): void {
    let record: TranscriptRecord;
    try {
      record = JSON.parse(line) as TranscriptRecord;
    } catch {
      // Skip lines that cannot be parsed
      return;
    }
    console.log(`[TranscriptParser] Record type=${record.type} subtype=${record.subtype || ''} agent=${this.agentId}`);

    if (record.type === "assistant") {
      const content = record.message?.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "tool_use") {
            const toolBlock = block as ToolUseBlock;
            this.handleToolStart(toolBlock.name, toolBlock.input ?? {});
          }
        }
      }
    } else if (record.type === "user") {
      const content = record.message?.content;
      if (Array.isArray(content)) {
        const hasToolResult = content.some((b) => b.type === "tool_result");
        if (hasToolResult) {
          this.handleToolDone();
        } else {
          // User submitted a prompt (array content without tool_result)
          this.handleUserPrompt();
        }
      } else if (typeof content === "string" || content === undefined) {
        // User submitted a plain text prompt (content is a string, not array)
        this.handleUserPrompt();
      }
    } else if (record.type === "system" && record.subtype === "turn_duration") {
      this.handleTurnEnd();
    }
  }

  private handleUserPrompt(): void {
    console.log(`[TranscriptParser] >>> USER PROMPT SUBMITTED for agent ${this.agentId}`);
    this.send("agent:statusChange", {
      agentId: this.agentId,
      status: "active",
    });
  }

  private handleToolStart(toolName: string, input: Record<string, unknown>): void {
    this.activeTools.add(toolName);

    const filePath =
      (typeof input.file_path === "string" ? input.file_path : null) ??
      (typeof input.path === "string" ? input.path : null);

    console.log(`[TranscriptParser] Tool start: ${toolName} for agent ${this.agentId}`);

    this.send("agent:toolStart", {
      agentId: this.agentId,
      tool: toolName,
      toolType: classifyTool(toolName),
      filePath,
    });

    this.send("agent:statusChange", {
      agentId: this.agentId,
      status: "active",
    });
  }

  private handleToolDone(): void {
    // Clear any previously scheduled done emission
    if (this.doneTimer !== null) {
      clearTimeout(this.doneTimer);
    }

    this.doneTimer = setTimeout(() => {
      this.doneTimer = null;

      for (const tool of this.activeTools) {
        this.send("agent:toolDone", {
          agentId: this.agentId,
          tool,
        });
      }

      this.activeTools.clear();
    }, 300);
  }

  private handleTurnEnd(): void {
    // Cancel any pending done emission
    if (this.doneTimer !== null) {
      clearTimeout(this.doneTimer);
      this.doneTimer = null;
    }

    this.activeTools.clear();

    this.send("agent:statusChange", {
      agentId: this.agentId,
      status: "waiting",
    });
  }

  private send(channel: string, payload: Record<string, unknown>): void {
    if (this.window && !this.window.isDestroyed()) {
      this.window.webContents.send(channel, payload);
    }
  }
}
