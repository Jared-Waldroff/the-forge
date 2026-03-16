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
  id: string;
  name: string;
  icon: string;
}

export interface ThemeAssets {
  manifest: {
    id: string;
    name: string;
    description: string;
    icon: string;
    palette: { primary: string; secondary: string; background: string; accent: string };
    characters: { types: string[] };
    entrance: { type: string; animation: string };
    meetingArea: { type: string; radius: number };
  };
  characters: Array<{ down: string[][][]; up: string[][][]; right: string[][][] }>;
  floors: string[][][];
  walls: string[][][];
  furnitureManifests: Array<{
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
  }>;
  furnitureSprites: Record<string, string[][]>;
  defaultLayout: Record<string, unknown> | null;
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
  switchTheme(themeName: string): Promise<ThemeAssets>;
  getThemeList(): Promise<ThemeInfo[]>;
  onThemeLoaded(callback: (assets: ThemeAssets) => void): () => void;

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
