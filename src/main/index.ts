import { app, BrowserWindow, dialog, ipcMain } from "electron";
import path from "path";
import { AgentManager } from "./agentManager";
import { ThemeManager } from "./themeManager";

let mainWindow: BrowserWindow | null = null;

const isDev = !app.isPackaged;
const agentManager = new AgentManager();

// Resolve themes directory: in dev use project root, in production use app resources
const themesDir = isDev
  ? path.join(__dirname, "..", "..", "themes")
  : path.join(process.resourcesPath, "themes");
const themeManager = new ThemeManager(themesDir);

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
  const info = agentManager.spawnAgent(workingDir);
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

// ── App lifecycle ─────────────────────────────────────────────

app.on("before-quit", () => {
  agentManager.killAll();
});

app.whenReady().then(createWindow);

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
