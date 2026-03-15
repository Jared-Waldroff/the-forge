import React, { useEffect, useState, useCallback, useRef } from "react";
import { TerminalPanel } from "./terminal/TerminalPanel";
import { useTerminalStore } from "./terminal/terminalStore";
import { OfficeCanvas, OfficeCanvasHandle } from "./components/OfficeCanvas";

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

  // --- Agent created: add terminal tab + add character to office ---
  useEffect(() => {
    const unsubCreated = window.electronAPI.onAgentCreated((event) => {
      addTab(event.agentId, event.name);

      const numId = getOrCreateNumericId(event.agentId);
      const os = canvasHandleRef.current?.officeState;
      if (os) {
        // Extract folder name from cwd for display
        const parts = event.cwd ? event.cwd.split("/") : [];
        const folderName = parts[parts.length - 1] || event.name;
        os.addAgent(numId, undefined, undefined, undefined, false, folderName);
        os.setAgentActive(numId, true);
      }
    });
    return unsubCreated;
  }, [addTab]);

  // --- Agent removed: remove terminal tab + remove character ---
  useEffect(() => {
    const unsubRemoved = window.electronAPI.onAgentRemoved((event) => {
      removeTab(event.agentId);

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

  // --- Agent status change: update terminal tab status + office bubbles ---
  useEffect(() => {
    const unsubStatus = window.electronAPI.onAgentStatusChange((event) => {
      const status = event.status as "active" | "waiting" | "error" | "idle";
      updateTabStatus(event.agentId, status);

      const numId = agentIdToNumeric.get(event.agentId);
      if (numId === undefined) return;
      const os = canvasHandleRef.current?.officeState;
      if (!os) return;

      if (status === "active") {
        os.setAgentActive(numId, true);
        os.clearPermissionBubble(numId);
      } else if (status === "waiting") {
        os.showWaitingBubble(numId);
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

  // --- Tool start: transition character to WORKING with tool animation ---
  useEffect(() => {
    const unsubToolStart = window.electronAPI.onAgentToolStart((event) => {
      const numId = agentIdToNumeric.get(event.agentId);
      if (numId === undefined) return;
      const os = canvasHandleRef.current?.officeState;
      if (!os) return;

      // Check if this is a sub-agent tool (Task tool)
      if (event.tool === "Task" || event.tool === "TaskCreate") {
        // Spawn a sub-agent character
        const toolId =
          typeof event.input === "object" && event.input !== null && "task_id" in event.input
            ? String((event.input as Record<string, unknown>).task_id)
            : `task-${Date.now()}`;
        os.addSubagent(numId, toolId);
      }

      os.setAgentTool(numId, event.tool);
      os.setAgentActive(numId, true);
    });
    return unsubToolStart;
  }, []);

  // --- Tool done: return character to idle tool state ---
  useEffect(() => {
    const unsubToolDone = window.electronAPI.onAgentToolDone((event) => {
      const numId = agentIdToNumeric.get(event.agentId);
      if (numId === undefined) return;
      const os = canvasHandleRef.current?.officeState;
      if (!os) return;

      // Check if a sub-agent tool completed
      if (event.tool === "Task" || event.tool === "TaskCreate") {
        const toolId =
          typeof event.input === "object" && event.input !== null && "task_id" in event.input
            ? String((event.input as Record<string, unknown>).task_id)
            : `task-${Date.now()}`;
        os.removeSubagent(numId, toolId);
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
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isMaximized, setIsMaximized]);

  // "+" button handler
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
      <div
        style={{
          height: 36,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          // @ts-expect-error Electron-specific CSS property
          WebkitAppRegion: "drag",
          userSelect: "none",
          fontSize: 13,
          fontWeight: 600,
          color: "#9090a0",
          borderBottom: "1px solid #1a1a2e",
          flexShrink: 0,
        }}
      >
        The Forge
      </div>

      {/* Main Content */}
      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Sidebar */}
        <div
          style={{
            width: 56,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            paddingTop: 12,
            borderRight: "1px solid #1a1a2e",
            flexShrink: 0,
          }}
        >
          <button
            onClick={handleNewAgent}
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              border: "1px solid #2a2a3e",
              background: "transparent",
              color: "#9090a0",
              fontSize: 20,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              // @ts-expect-error Electron-specific CSS property
              WebkitAppRegion: "no-drag",
            }}
            title="New Agent"
          >
            +
          </button>
        </div>

        {/* Canvas + Terminal */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          {/* Office Canvas - hidden when maximized */}
          <div
            style={{
              flex: 1,
              display: isMaximized ? "none" : "flex",
              minHeight: 0,
            }}
          >
            <OfficeCanvas
              ref={canvasHandleRef}
              onSelectCharacter={handleSelectCharacter}
            />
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
