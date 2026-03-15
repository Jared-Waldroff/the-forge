export interface AgentCreatedEvent {
  agentId: string;
  cwd: string;
  name: string;
}

export interface AgentToolEvent {
  agentId: string;
  tool: string;
  input?: unknown;
  output?: unknown;
}

export interface AgentStatusEvent {
  agentId: string;
  status: string;
}

export interface AgentRemovedEvent {
  agentId: string;
}

export interface ThemeInfo {
  name: string;
  path: string;
}

export interface AppConfig {
  [key: string]: unknown;
}

export interface DirectoryEntry {
  name: string;
  path: string;
  isDirectory: boolean;
}

export interface ElectronAPI {
  // Agent lifecycle
  spawnAgent(cwd: string, name?: string): Promise<string>;
  killAgent(agentId: string): Promise<void>;

  // File system
  selectDirectory(): Promise<string | null>;
  openFile(filePath: string): Promise<void>;
  readDirectory(dirPath: string): Promise<DirectoryEntry[]>;

  // PTY
  sendPtyInput(agentId: string, data: string): Promise<void>;
  resizePty(agentId: string, cols: number, rows: number): Promise<void>;
  onPtyOutput(callback: (agentId: string, data: string) => void): () => void;

  // Agent events
  onAgentCreated(callback: (event: AgentCreatedEvent) => void): () => void;
  onAgentToolStart(callback: (event: AgentToolEvent) => void): () => void;
  onAgentToolDone(callback: (event: AgentToolEvent) => void): () => void;
  onAgentStatusChange(callback: (event: AgentStatusEvent) => void): () => void;
  onAgentRemoved(callback: (event: AgentRemovedEvent) => void): () => void;

  // Theme
  switchTheme(themeName: string): Promise<void>;
  getThemeList(): Promise<ThemeInfo[]>;
  onThemeLoaded(callback: (theme: ThemeInfo) => void): () => void;

  // Layout
  saveLayout(layout: unknown): Promise<void>;
  loadLayout(): Promise<unknown>;

  // Config
  getConfig(): Promise<AppConfig>;
  setConfig(key: string, value: unknown): Promise<void>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

export function api(): ElectronAPI {
  return window.electronAPI;
}
