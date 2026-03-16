import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import path from "path";
import fs from "fs";
import { spawn } from "child_process";
import { AgentManager } from "./agentManager";
import { ThemeManager } from "./themeManager";
import { ConfigStore } from "./configStore";

let mainWindow: BrowserWindow | null = null;

const isDev = !app.isPackaged;
const agentManager = new AgentManager();

// Resolve themes directory: in dev use project root, in production use app resources
const themesDir = isDev
  ? path.join(__dirname, "..", "..", "themes")
  : path.join(process.resourcesPath, "themes");
const themeManager = new ThemeManager(themesDir);
let configStore: ConfigStore | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 12, y: 12 },
    backgroundColor: "#0f0f17",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  agentManager.setWindow(mainWindow);
}

// ── IPC Handlers ──────────────────────────────────────────────

ipcMain.handle("agent:spawn", (_event, workingDir: string) => {
  const skipPermissions = configStore?.get("skipPermissions") ?? false;
  const info = agentManager.spawnAgent(workingDir, skipPermissions);
  return { agentId: info.agentId, sessionId: info.sessionId };
});

ipcMain.handle("agent:kill", (_event, agentId: string) => {
  agentManager.killAgent(agentId);
});

ipcMain.handle("dialog:selectDirectory", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  return result.filePaths[0];
});

ipcMain.handle("pty:input", (_event, agentId: string, data: string) => {
  agentManager.writeToPty(agentId, data);
});

ipcMain.handle("pty:resize", (_event, agentId: string, cols: number, rows: number) => {
  agentManager.resizePty(agentId, cols, rows);
});

// ── File System IPC Handlers ──────────────────────────────────

ipcMain.handle("fs:readDirectory", async (_event, dirPath: string) => {
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => !entry.name.startsWith("."))
      .sort((a, b) => {
        // Directories first, then files, both alphabetical
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name);
      })
      .map((entry) => ({
        name: entry.name,
        path: path.join(dirPath, entry.name),
        isDirectory: entry.isDirectory(),
      }));
  } catch {
    return [];
  }
});

ipcMain.handle("fs:openFile", async (_event, filePath: string) => {
  try {
    // On macOS, use 'open' command. Try default editor first, fall back to system default.
    if (process.platform === "darwin") {
      // Try to detect a preferred editor from common environment variables
      const editor = process.env.VISUAL || process.env.EDITOR;
      if (editor) {
        spawn("open", ["-a", editor, filePath], { detached: true, stdio: "ignore" });
      } else {
        // Fall back to system default for the file type
        shell.openPath(filePath);
      }
    } else {
      shell.openPath(filePath);
    }
  } catch {
    // Silently fail — the file may not exist or editor not found
  }
});

// ── Theme IPC Handlers ────────────────────────────────────────

ipcMain.handle("theme:list", () => {
  return themeManager.listThemes();
});

ipcMain.handle("theme:switch", (_event, themeId: string) => {
  const assets = themeManager.loadTheme(themeId);

  // Notify renderer that the theme has been loaded
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("theme:loaded", assets);
  }

  return assets;
});

// ── Layout Persistence IPC Handlers ───────────────────────────

const layoutsDir = path.join(
  app.getPath("home"),
  ".the-forge",
  "layouts",
);

ipcMain.handle("layout:save", async (_event, layout: unknown) => {
  try {
    await fs.promises.mkdir(layoutsDir, { recursive: true });
    const filePath = path.join(layoutsDir, "layout.json");
    await fs.promises.writeFile(filePath, JSON.stringify(layout, null, 2), "utf-8");
  } catch (err) {
    console.error("[layout:save] Failed to save layout:", err);
  }
});

ipcMain.handle("layout:load", async () => {
  try {
    const filePath = path.join(layoutsDir, "layout.json");
    const data = await fs.promises.readFile(filePath, "utf-8");
    return JSON.parse(data);
  } catch {
    // File doesn't exist or is invalid — return null
    return null;
  }
});

// ── Config IPC Handlers ───────────────────────────────────────

ipcMain.handle("config:get", () => {
  if (!configStore) configStore = new ConfigStore();
  return configStore.getAll();
});

ipcMain.handle("config:set", (_event, key: string, value: unknown) => {
  if (!configStore) configStore = new ConfigStore();
  configStore.set(key as keyof import("./configStore").AppConfig, value as never);
});

// ── Session Persistence IPC Handlers ──────────────────────────

const agentsDir = path.join(app.getPath("home"), ".the-forge", "agents");
const sessionsPath = path.join(agentsDir, "sessions.json");

ipcMain.handle("session:saveSeatAssignments", (_event, assignments: unknown) => {
  try {
    fs.mkdirSync(agentsDir, { recursive: true });
    fs.writeFileSync(sessionsPath, JSON.stringify(assignments, null, 2), "utf-8");
  } catch (err) {
    console.error("[session:saveSeatAssignments] Failed:", err);
  }
});

ipcMain.handle("session:loadSeatAssignments", () => {
  try {
    if (fs.existsSync(sessionsPath)) {
      const raw = fs.readFileSync(sessionsPath, "utf-8");
      return JSON.parse(raw);
    }
  } catch {
    // File doesn't exist or is invalid
  }
  return null;
});

// ── App lifecycle ─────────────────────────────────────────────

app.on("before-quit", () => {
  // Save current seat assignments before quitting
  try {
    const agents = agentManager.getAllAgents();
    if (agents.length > 0) {
      const seats = agents.map((a) => ({
        workingDir: a.workingDir,
        agentId: a.agentId,
      }));
      fs.mkdirSync(agentsDir, { recursive: true });
      fs.writeFileSync(
        sessionsPath,
        JSON.stringify({ seats }, null, 2),
        "utf-8",
      );
    }
  } catch (err) {
    console.error("[before-quit] Failed to save seat assignments:", err);
  }

  agentManager.killAll();
});

app.whenReady().then(() => {
  // Initialize ConfigStore after app is ready (needs app.getPath)
  configStore = new ConfigStore();
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (mainWindow === null) {
    createWindow();
  }
});
