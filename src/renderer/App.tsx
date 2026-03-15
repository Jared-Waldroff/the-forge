import React, { useEffect, useState, useCallback, useRef } from "react";
import { TerminalPanel } from "./terminal/TerminalPanel";
import { useTerminalStore } from "./terminal/terminalStore";

const MIN_TERMINAL_HEIGHT = 120;
const DEFAULT_TERMINAL_HEIGHT = 200;

export function App(): React.ReactElement {
  const {
    isMaximized,
    setIsMaximized,
    addTab,
    removeTab,
    updateTabStatus,
  } = useTerminalStore();

  const [terminalHeight, setTerminalHeight] = useState(DEFAULT_TERMINAL_HEIGHT);
  const isDraggingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Listen for agent lifecycle events
  useEffect(() => {
    const unsubCreated = window.electronAPI.onAgentCreated((event) => {
      addTab(event.agentId, event.name);
    });
    return unsubCreated;
  }, [addTab]);

  useEffect(() => {
    const unsubRemoved = window.electronAPI.onAgentRemoved((event) => {
      removeTab(event.agentId);
    });
    return unsubRemoved;
  }, [removeTab]);

  useEffect(() => {
    const unsubStatus = window.electronAPI.onAgentStatusChange((event) => {
      const status = event.status as "active" | "waiting" | "error" | "idle";
      updateTabStatus(event.agentId, status);
    });
    return unsubStatus;
  }, [updateTabStatus]);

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
          {/* Canvas Placeholder - hidden when maximized */}
          <div
            style={{
              flex: 1,
              display: isMaximized ? "none" : "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#3a3a4e",
              fontSize: 14,
            }}
          >
            Canvas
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
