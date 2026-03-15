import React from "react";

export function App(): React.ReactElement {
  return (
    <div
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
          {/* Canvas Placeholder */}
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#3a3a4e",
              fontSize: 14,
            }}
          >
            Canvas
          </div>

          {/* Terminal Placeholder */}
          <div
            style={{
              height: 200,
              borderTop: "1px solid #1a1a2e",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#3a3a4e",
              fontSize: 14,
              flexShrink: 0,
            }}
          >
            Terminal
          </div>
        </div>
      </div>
    </div>
  );
}
