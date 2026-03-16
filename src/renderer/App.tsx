import React, { useEffect, useState, useCallback, useRef } from "react";
import { TerminalPanel } from "./terminal/TerminalPanel";
import { useTerminalStore } from "./terminal/terminalStore";
import { OfficeCanvas, OfficeCanvasHandle } from "./components/OfficeCanvas";
import { AgentSidebar, AgentInfo as SidebarAgentInfo } from "./sidebar/AgentSidebar";
import { fileTreeStore } from "./sidebar/fileTreeStore";
import { useFileTreeStore } from "./sidebar/fileTreeStore";
import { TitleBar } from "./components/TitleBar";
import { SettingsModal } from "./components/SettingsModal";
import { useToast } from "./components/Toast";
import { ZoomControls } from "./components/ZoomControls";
import { playNotificationChime, setMasterVolume, unlockAudio } from "./audio/soundManager";
import { setCharacterTemplates } from "./sprites/spriteData";
import { setFloorSprites } from "./layout/floorTiles";
import { setWallSprites } from "./layout/wallTiles";
import { buildDynamicCatalog } from "./layout/furnitureCatalog";
import type { ThemeAssets } from "./bridge";
import type { OfficeLayout } from "./types";

const MIN_TERMINAL_HEIGHT = 120;
const DEFAULT_TERMINAL_HEIGHT = 200;

/**
 * Maps string agentIds (from IPC) to numeric IDs (for OfficeState).
 * OfficeState uses number keys; the IPC bridge uses string UUIDs.
 */
let nextNumericId = 1;
const agentIdToNumeric = new Map<string, number>();
const numericToAgentId = new Map<number, string>();

function getOrCreateNumericId(agentId: string): number {
  let n = agentIdToNumeric.get(agentId);
  if (n === undefined) {
    n = nextNumericId++;
    agentIdToNumeric.set(agentId, n);
    numericToAgentId.set(n, agentId);
  }
  return n;
}

function getAgentIdFromNumeric(numericId: number): string | undefined {
  return numericToAgentId.get(numericId);
}

function removeNumericId(agentId: string): void {
  const n = agentIdToNumeric.get(agentId);
  if (n !== undefined) {
    agentIdToNumeric.delete(agentId);
    numericToAgentId.delete(n);
  }
}

export function App(): React.ReactElement {
  const {
    isMaximized,
    setIsMaximized,
    addTab,
    removeTab,
    updateTabStatus,
    setActiveTabId,
  } = useTerminalStore();

  const [terminalHeight, setTerminalHeight] = useState(DEFAULT_TERMINAL_HEIGHT);
  const isDraggingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasHandleRef = useRef<OfficeCanvasHandle>(null);

  // --- Settings modal ---
  const [settingsOpen, setSettingsOpen] = useState(false);

  // --- Toast notifications ---
  const { showToast, ToastContainer } = useToast();

  // --- Sidebar agent list ---
  const [sidebarAgents, setSidebarAgents] = useState<SidebarAgentInfo[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const { activeFiles } = useFileTreeStore();

  // --- Sound config ---
  const soundEnabledRef = useRef(true);
  const audioUnlockedRef = useRef(false);

  // --- First-run experience ---
  const [isFirstRun, setIsFirstRun] = useState(false);

  // Load config on mount (sound + first-run)
  useEffect(() => {
    window.electronAPI.getConfig().then((config: Record<string, unknown>) => {
      if (typeof config.soundEnabled === "boolean") {
        soundEnabledRef.current = config.soundEnabled;
      }
      if (typeof config.masterVolume === "number") {
        setMasterVolume(config.masterVolume);
      }
      if (config.firstRunComplete === false) {
        setIsFirstRun(true);
      }
    });
  }, []);

  // --- Load theme on mount: initialize all sprite systems ---
  useEffect(() => {
    async function loadTheme() {
      try {
        const assets: ThemeAssets = await window.electronAPI.switchTheme("office");
        if (!assets) return;

        // Initialize character sprites
        if (assets.characters?.length > 0) {
          setCharacterTemplates(assets.characters);
        }

        // Initialize floor tile sprites
        if (assets.floors?.length > 0) {
          setFloorSprites(assets.floors);
        }

        // Initialize wall tile sprites (walls is a flat array of 16 bitmask pieces; wrap as one set)
        if (assets.walls?.length > 0) {
          setWallSprites([assets.walls]);
        }

        // Build furniture catalog from loaded manifests + sprites
        if (assets.furnitureManifests?.length > 0 && assets.furnitureSprites) {
          buildDynamicCatalog({
            catalog: assets.furnitureManifests,
            sprites: assets.furnitureSprites,
          });
          canvasHandleRef.current?.setLoadedAssets({
            catalog: assets.furnitureManifests,
            sprites: assets.furnitureSprites,
          });
        }

        // Load the theme's default layout (or saved layout) into OfficeState
        const os = canvasHandleRef.current?.officeState;
        if (os) {
          // Try saved layout first, fall back to theme's default
          const savedLayout = await window.electronAPI.loadLayout();
          const layoutData = savedLayout || assets.defaultLayout;
          if (layoutData) {
            const layout: OfficeLayout = {
              version: 1,
              cols: layoutData.cols as number,
              rows: layoutData.rows as number,
              tiles: layoutData.tiles as number[],
              furniture: (layoutData.furniture as OfficeLayout["furniture"]) || [],
              tileColors: (layoutData.tileColors as OfficeLayout["tileColors"]) || [],
              layoutRevision: (layoutData.layoutRevision as number) || 1,
            };
            os.rebuildFromLayout(layout);
          }
        }

        console.log("[App] Theme loaded successfully:", assets.manifest?.name);
      } catch (err) {
        console.error("[App] Failed to load theme:", err);
      }
    }

    loadTheme();
  }, []);

  // Unlock Web Audio on first click anywhere in the app
  useEffect(() => {
    const handler = () => {
      if (!audioUnlockedRef.current) {
        unlockAudio();
        audioUnlockedRef.current = true;
      }
    };
    window.addEventListener("click", handler, { once: true });
    return () => window.removeEventListener("click", handler);
  }, []);

  // --- Load saved seat assignments from previous session ---
  useEffect(() => {
    window.electronAPI.loadSeatAssignments().then((data: { seats?: Array<{ workingDir: string; seatId?: string }> } | null) => {
      if (data?.seats) {
        const os = canvasHandleRef.current?.officeState;
        if (os) {
          os.loadSeatAssignments(data.seats);
        }
      }
    });
  }, []);

  // --- Save seat assignments before window unload ---
  useEffect(() => {
    const handler = () => {
      const os = canvasHandleRef.current?.officeState;
      if (os) {
        const assignments = os.getCurrentSeatAssignments();
        if (assignments.length > 0) {
          window.electronAPI.saveSeatAssignments({ seats: assignments });
        }
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  // --- Agent created: add terminal tab + add character to office + sidebar ---
  useEffect(() => {
    const unsubCreated = window.electronAPI.onAgentCreated((event) => {
      addTab(event.agentId, event.name);

      // Add to sidebar agent list
      setSidebarAgents((prev) => {
        if (prev.find((a) => a.agentId === event.agentId)) return prev;
        return [
          ...prev,
          {
            agentId: event.agentId,
            title: event.name,
            status: "active" as const,
            workingDir: event.cwd,
          },
        ];
      });
      setSelectedAgentId(event.agentId);

      // Complete first-run experience after first agent is spawned
      if (isFirstRun) {
        setIsFirstRun(false);
        window.electronAPI.setConfig("firstRunComplete", true);
      }

      const numId = getOrCreateNumericId(event.agentId);
      const os = canvasHandleRef.current?.officeState;
      if (os) {
        // Extract folder name from cwd for display
        const parts = event.cwd ? event.cwd.split("/") : [];
        const folderName = parts[parts.length - 1] || event.name;
        os.addAgent(numId, undefined, undefined, undefined, false, folderName, event.cwd);
        // Don't activate immediately — agent starts idle at the lounge.
        // setAgentActive(true) will be called by the transcript parser
        // when Claude actually starts using tools.
      }
    });
    return unsubCreated;
  }, [addTab, isFirstRun]);

  // --- Agent removed: remove terminal tab + remove character + sidebar ---
  useEffect(() => {
    const unsubRemoved = window.electronAPI.onAgentRemoved((event) => {
      removeTab(event.agentId);

      // Remove from sidebar agent list
      setSidebarAgents((prev) => prev.filter((a) => a.agentId !== event.agentId));
      setSelectedAgentId((prev) => (prev === event.agentId ? null : prev));

      const numId = agentIdToNumeric.get(event.agentId);
      if (numId !== undefined) {
        const os = canvasHandleRef.current?.officeState;
        if (os) {
          os.removeAllSubagents(numId);
          os.removeAgent(numId);
        }
        removeNumericId(event.agentId);
      }
    });
    return unsubRemoved;
  }, [removeTab]);

  // --- Agent status change: update terminal tab status + office bubbles + sidebar ---
  useEffect(() => {
    const unsubStatus = window.electronAPI.onAgentStatusChange((event) => {
      const status = event.status as "active" | "waiting" | "error" | "idle";
      updateTabStatus(event.agentId, status);

      // Update sidebar agent status
      setSidebarAgents((prev) =>
        prev.map((a) =>
          a.agentId === event.agentId ? { ...a, status } : a,
        ),
      );

      const numId = agentIdToNumeric.get(event.agentId);
      if (numId === undefined) return;
      const os = canvasHandleRef.current?.officeState;
      if (!os) return;

      if (status === "active") {
        os.setAgentActive(numId, true);
        os.clearPermissionBubble(numId);
      } else if (status === "waiting") {
        os.setAgentActive(numId, false);
        os.showWaitingBubble(numId);
        // Play notification chime if sound is enabled
        if (soundEnabledRef.current) {
          playNotificationChime();
        }
      } else if (status === "idle") {
        os.setAgentActive(numId, false);
        os.setAgentTool(numId, null);
      } else if (status === "error") {
        os.setAgentActive(numId, false);
        os.setAgentTool(numId, null);
      }
    });
    return unsubStatus;
  }, [updateTabStatus]);

  // --- Tool start: transition character to WORKING with tool animation + file tracking ---
  useEffect(() => {
    const unsubToolStart = window.electronAPI.onAgentToolStart((event) => {
      // Track file activity for the sidebar file tree
      const input = event.input as Record<string, unknown> | null;
      if (input && typeof input === "object") {
        const filePath =
          (input.file_path as string) ||
          (input.path as string) ||
          (input.filename as string);
        if (filePath) {
          const isWrite =
            event.tool === "Edit" ||
            event.tool === "Write" ||
            event.tool === "MultiEdit";
          fileTreeStore.setFileActive(
            filePath,
            isWrite ? "writing" : "reading",
          );
        }
      }

      const numId = agentIdToNumeric.get(event.agentId);
      if (numId === undefined) return;
      const os = canvasHandleRef.current?.officeState;
      if (!os) return;

      // Only the Agent tool dispatches real sub-agent processes
      if (event.tool === "Agent") {
        const toolId =
          typeof event.input === "object" && event.input !== null && "description" in event.input
            ? String((event.input as Record<string, unknown>).description)
            : `agent-${Date.now()}`;
        os.addSubagent(numId, toolId);
      }

      os.setAgentTool(numId, event.tool);
      os.setAgentActive(numId, true);
    });
    return unsubToolStart;
  }, []);

  // --- Tool done: return character to idle tool state + update file tracking ---
  useEffect(() => {
    const unsubToolDone = window.electronAPI.onAgentToolDone((event) => {
      // Update file activity: mark as edited (for write tools) or clear (for read tools)
      const input = event.input as Record<string, unknown> | null;
      if (input && typeof input === "object") {
        const filePath =
          (input.file_path as string) ||
          (input.path as string) ||
          (input.filename as string);
        if (filePath) {
          const isWrite =
            event.tool === "Edit" ||
            event.tool === "Write" ||
            event.tool === "MultiEdit";
          if (isWrite) {
            fileTreeStore.markFileEdited(filePath);
          } else {
            fileTreeStore.clearFileActive(filePath);
          }
        }
      }

      const numId = agentIdToNumeric.get(event.agentId);
      if (numId === undefined) return;
      const os = canvasHandleRef.current?.officeState;
      if (!os) return;

      // Remove sub-agent when Agent tool completes
      if (event.tool === "Agent") {
        // Remove all sub-agents for this parent since toolDone doesn't carry the original ID
        os.removeAllSubagents(numId);
      }

      // Clear tool (back to default typing animation)
      os.setAgentTool(numId, null);
    });
    return unsubToolDone;
  }, []);

  // --- Character selection: sync canvas to terminal tab ---
  const handleSelectCharacter = useCallback(
    (numericId: number | null) => {
      if (numericId === null) return;
      const agentId = getAgentIdFromNumeric(numericId);
      if (agentId) {
        setActiveTabId(agentId);
      }
    },
    [setActiveTabId],
  );

  // Keyboard shortcut: Cmd+Shift+T to toggle maximize
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.metaKey && e.shiftKey && e.key === "T") {
        e.preventDefault();
        setIsMaximized(!isMaximized);
      }
      // E key to toggle editor (only when not typing in an input)
      const tag = (e.target as HTMLElement).tagName;
      if (e.key === "e" && !e.metaKey && !e.ctrlKey && tag !== "INPUT" && tag !== "TEXTAREA") {
        canvasHandleRef.current?.toggleEditor();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isMaximized, setIsMaximized]);

  // Sidebar: select agent → switch terminal tab + highlight character
  const handleSelectAgent = useCallback(
    (agentId: string) => {
      setActiveTabId(agentId);
      setSelectedAgentId(agentId);

      // Also highlight the character on the canvas
      const numId = agentIdToNumeric.get(agentId);
      if (numId !== undefined) {
        const os = canvasHandleRef.current?.officeState;
        if (os) {
          os.selectedAgentId = numId;
        }
      }
    },
    [setActiveTabId],
  );

  // "+" button handler (used by both sidebar and fallback)
  const handleNewAgent = useCallback(async () => {
    const dir = await window.electronAPI.selectDirectory();
    if (dir) {
      await window.electronAPI.spawnAgent(dir);
    }
  }, []);

  // Draggable divider handlers
  const handleDividerMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      isDraggingRef.current = true;

      const startY = e.clientY;
      const startHeight = terminalHeight;

      const onMouseMove = (moveEvent: MouseEvent) => {
        if (!isDraggingRef.current) return;
        const delta = startY - moveEvent.clientY;
        const maxHeight = window.innerHeight * 0.8;
        const newHeight = Math.min(
          maxHeight,
          Math.max(MIN_TERMINAL_HEIGHT, startHeight + delta),
        );
        setTerminalHeight(newHeight);
      };

      const onMouseUp = () => {
        isDraggingRef.current = false;
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      };

      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
      document.body.style.cursor = "row-resize";
      document.body.style.userSelect = "none";
    },
    [terminalHeight],
  );

  return (
    <div
      ref={containerRef}
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        background: "#0f0f17",
        color: "#e0e0e0",
        fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
      }}
    >
      {/* Title Bar */}
      <TitleBar
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleEditor={() => canvasHandleRef.current?.toggleEditor()}
        isEditorActive={canvasHandleRef.current?.isEditorActive() ?? false}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Toast Notifications */}
      <ToastContainer />

      {/* Main Content */}
      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Agent Sidebar */}
        <AgentSidebar
          agents={sidebarAgents}
          selectedAgentId={selectedAgentId}
          activeFiles={activeFiles}
          onSelectAgent={handleSelectAgent}
          onSpawnAgent={handleNewAgent}
          pulseAddButton={isFirstRun}
        />

        {/* Canvas + Terminal */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          {/* Office Canvas - hidden when maximized */}
          <div
            style={{
              flex: 1,
              display: isMaximized ? "none" : "flex",
              minHeight: 0,
              position: "relative",
            }}
          >
            <OfficeCanvas
              ref={canvasHandleRef}
              onSelectCharacter={handleSelectCharacter}
            />
            <ZoomControls canvasRef={canvasHandleRef} />
          </div>

          {/* Draggable divider - hidden when maximized */}
          {!isMaximized && (
            <div
              onMouseDown={handleDividerMouseDown}
              style={{
                height: 4,
                cursor: "row-resize",
                background: "transparent",
                flexShrink: 0,
                position: "relative",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: 1,
                  left: 0,
                  right: 0,
                  height: 1,
                  background: "#1a1a2e",
                }}
              />
            </div>
          )}

          {/* Terminal Panel */}
          <div
            style={{
              height: isMaximized ? "100%" : terminalHeight,
              flex: isMaximized ? 1 : undefined,
              borderTop: isMaximized ? "1px solid #1a1a2e" : "none",
              flexShrink: 0,
              overflow: "hidden",
            }}
          >
            <TerminalPanel />
          </div>
        </div>
      </div>
    </div>
  );
}
