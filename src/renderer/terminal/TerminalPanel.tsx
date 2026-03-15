import React from "react";
import { TerminalTab } from "./TerminalTab";
import { useTerminalStore, TerminalTabState } from "./terminalStore";

const STATUS_COLORS: Record<TerminalTabState["status"], string> = {
  active: "#22c55e",
  waiting: "#f59e0b",
  error: "#ef4444",
  idle: "#6b7280",
};

export function TerminalPanel(): React.ReactElement {
  const {
    tabs,
    activeTabId,
    isMaximized,
    isSplit,
    splitTabId,
    setActiveTabId,
    setIsMaximized,
    toggleSplit,
  } = useTerminalStore();

  if (tabs.length === 0) {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#3a3a4e",
          fontSize: 14,
          fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
        }}
      >
        No agents running. Click + to start one.
      </div>
    );
  }

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Tab bar */}
      <div
        style={{
          height: 32,
          background: "#12122a",
          display: "flex",
          alignItems: "center",
          paddingLeft: 8,
          paddingRight: 8,
          gap: 2,
          flexShrink: 0,
          overflow: "hidden",
        }}
      >
        {/* Tabs */}
        <div style={{ display: "flex", flex: 1, overflow: "hidden", gap: 2 }}>
          {tabs.map((tab) => {
            const isActive = tab.agentId === activeTabId;
            const isSplitTab = tab.agentId === splitTabId;
            return (
              <button
                key={tab.agentId}
                onClick={() => setActiveTabId(tab.agentId)}
                style={{
                  height: 28,
                  padding: "0 10px",
                  background: isActive ? "#0d0d1a" : "transparent",
                  border: isActive ? "1px solid #2a2a3e" : "1px solid transparent",
                  borderBottom: isActive ? "1px solid #0d0d1a" : "1px solid transparent",
                  borderRadius: "4px 4px 0 0",
                  color: isActive || isSplitTab ? "#e0e0e0" : "#6b6b80",
                  fontSize: 12,
                  fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  whiteSpace: "nowrap",
                  maxWidth: 160,
                  overflow: "hidden",
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: STATUS_COLORS[tab.status],
                    flexShrink: 0,
                  }}
                />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                  {tab.title}
                </span>
              </button>
            );
          })}
        </div>

        {/* Control buttons */}
        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
          <button
            onClick={() => toggleSplit()}
            title={isSplit ? "Close split" : "Split view"}
            style={{
              height: 24,
              padding: "0 8px",
              background: isSplit ? "#2a2a3e" : "transparent",
              border: "1px solid #2a2a3e",
              borderRadius: 4,
              color: "#9090a0",
              fontSize: 11,
              fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            Split
          </button>
          <button
            onClick={() => setIsMaximized(!isMaximized)}
            title={isMaximized ? "Restore" : "Maximize"}
            style={{
              height: 24,
              padding: "0 8px",
              background: "transparent",
              border: "1px solid #2a2a3e",
              borderRadius: 4,
              color: "#9090a0",
              fontSize: 11,
              fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
              cursor: "pointer",
            }}
          >
            {isMaximized ? "Restore" : "Maximize"}
          </button>
        </div>
      </div>

      {/* Terminal content area */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "row",
          overflow: "hidden",
          background: "#0d0d1a",
        }}
      >
        {isSplit && splitTabId ? (
          <>
            {/* Primary pane */}
            <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
              {tabs.map((tab) => (
                <TerminalTab
                  key={tab.agentId}
                  agentId={tab.agentId}
                  isActive={tab.agentId === activeTabId}
                />
              ))}
            </div>
            {/* Split divider */}
            <div
              style={{
                width: 1,
                background: "#2a2a3e",
                flexShrink: 0,
              }}
            />
            {/* Split pane */}
            <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
              <TerminalTab agentId={splitTabId} isActive={true} />
            </div>
          </>
        ) : (
          /* Single pane - render all tabs, only active one is visible */
          tabs.map((tab) => (
            <TerminalTab
              key={tab.agentId}
              agentId={tab.agentId}
              isActive={tab.agentId === activeTabId}
            />
          ))
        )}
      </div>
    </div>
  );
}
