import { contextBridge, ipcRenderer } from "electron";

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

export interface AppConfig {
  [key: string]: unknown;
}

export interface DirectoryEntry {
  name: string;
  path: string;
  isDirectory: boolean;
}

contextBridge.exposeInMainWorld("electronAPI", {
  // Agent lifecycle
  spawnAgent: (cwd: string, name?: string) =>
    ipcRenderer.invoke("agent:spawn", cwd, name),
  killAgent: (agentId: string) =>
    ipcRenderer.invoke("agent:kill", agentId),

  // File system
  selectDirectory: () =>
    ipcRenderer.invoke("dialog:selectDirectory"),
  openFile: (filePath: string) =>
    ipcRenderer.invoke("fs:openFile", filePath),
  readDirectory: (dirPath: string) =>
    ipcRenderer.invoke("fs:readDirectory", dirPath),

  // PTY
  sendPtyInput: (agentId: string, data: string) =>
    ipcRenderer.invoke("pty:input", agentId, data),
  resizePty: (agentId: string, cols: number, rows: number) =>
    ipcRenderer.invoke("pty:resize", agentId, cols, rows),
  onPtyOutput: (callback: (agentId: string, data: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, agentId: string, data: string) =>
      callback(agentId, data);
    ipcRenderer.on("pty:output", listener);
    return () => ipcRenderer.removeListener("pty:output", listener);
  },

  // Agent events
  onAgentCreated: (callback: (event: AgentCreatedEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: AgentCreatedEvent) =>
      callback(data);
    ipcRenderer.on("agent:created", listener);
    return () => ipcRenderer.removeListener("agent:created", listener);
  },
  onAgentToolStart: (callback: (event: AgentToolEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: AgentToolEvent) =>
      callback(data);
    ipcRenderer.on("agent:toolStart", listener);
    return () => ipcRenderer.removeListener("agent:toolStart", listener);
  },
  onAgentToolDone: (callback: (event: AgentToolEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: AgentToolEvent) =>
      callback(data);
    ipcRenderer.on("agent:toolDone", listener);
    return () => ipcRenderer.removeListener("agent:toolDone", listener);
  },
  onAgentStatusChange: (callback: (event: AgentStatusEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: AgentStatusEvent) =>
      callback(data);
    ipcRenderer.on("agent:statusChange", listener);
    return () => ipcRenderer.removeListener("agent:statusChange", listener);
  },
  onAgentRemoved: (callback: (event: AgentRemovedEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: AgentRemovedEvent) =>
      callback(data);
    ipcRenderer.on("agent:removed", listener);
    return () => ipcRenderer.removeListener("agent:removed", listener);
  },

  // Theme
  switchTheme: (themeName: string) =>
    ipcRenderer.invoke("theme:switch", themeName),
  getThemeList: () =>
    ipcRenderer.invoke("theme:list"),
  onThemeLoaded: (callback: (assets: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: unknown) =>
      callback(data);
    ipcRenderer.on("theme:loaded", listener);
    return () => ipcRenderer.removeListener("theme:loaded", listener);
  },

  // Layout
  saveLayout: (layout: unknown) =>
    ipcRenderer.invoke("layout:save", layout),
  loadLayout: () =>
    ipcRenderer.invoke("layout:load"),

  // Config
  getConfig: () =>
    ipcRenderer.invoke("config:get"),
  setConfig: (key: string, value: unknown) =>
    ipcRenderer.invoke("config:set", key, value),

  // Session persistence
  saveSeatAssignments: (assignments: unknown) =>
    ipcRenderer.invoke("session:saveSeatAssignments", assignments),
  loadSeatAssignments: () =>
    ipcRenderer.invoke("session:loadSeatAssignments"),
});
