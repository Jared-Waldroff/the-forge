/**
 * Custom frameless title bar for The Forge.
 *
 * - Draggable region for window movement
 * - macOS traffic light offset (70px)
 * - Center: app name
 * - Right: theme cycle button + settings gear
 */

import React, { useEffect, useState, useCallback } from "react";

interface ThemeInfo {
  id: string;
  name: string;
  icon: string;
}

interface TitleBarProps {
  onOpenSettings: () => void;
  onToggleEditor?: () => void;
  isEditorActive?: boolean;
}

export function TitleBar({ onOpenSettings, onToggleEditor, isEditorActive }: TitleBarProps): React.ReactElement {
  const [themes, setThemes] = useState<ThemeInfo[]>([]);
  const [currentThemeIndex, setCurrentThemeIndex] = useState(0);

  // Load available themes on mount
  useEffect(() => {
    window.electronAPI.getThemeList().then((list: ThemeInfo[]) => {
      if (list && list.length > 0) {
        setThemes(list);
      }
    });
  }, []);

  const handleCycleTheme = useCallback(() => {
    if (themes.length === 0) return;
    const nextIndex = (currentThemeIndex + 1) % themes.length;
    setCurrentThemeIndex(nextIndex);
    const nextTheme = themes[nextIndex];
    window.electronAPI.switchTheme(nextTheme.id);
  }, [themes, currentThemeIndex]);

  const currentTheme = themes[currentThemeIndex];

  return (
    <div
      style={{
        height: 36,
        background: "#1a1a2e",
        borderBottom: "1px solid #2a2a4a",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        // @ts-expect-error Electron-specific CSS property
        WebkitAppRegion: "drag",
        userSelect: "none",
        flexShrink: 0,
        position: "relative",
      }}
    >
      {/* Left: space for macOS traffic lights */}
      <div style={{ marginLeft: 70, flex: 1 }} />

      {/* Center: app name */}
      <div
        style={{
          color: "#8888aa",
          fontSize: 12,
          fontWeight: 500,
          letterSpacing: 0.5,
          position: "absolute",
          left: "50%",
          transform: "translateX(-50%)",
          whiteSpace: "nowrap",
        }}
      >
        The Forge
      </div>

      {/* Right: theme + settings buttons */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 4,
          marginRight: 12,
          // @ts-expect-error Electron-specific CSS property
          WebkitAppRegion: "no-drag",
        }}
      >
        {/* Theme cycle button */}
        {currentTheme && (
          <button
            onClick={handleCycleTheme}
            title={`Theme: ${currentTheme.name} (click to cycle)`}
            style={{
              background: "transparent",
              border: "1px solid #2a2a4a",
              borderRadius: 4,
              color: "#8888aa",
              fontSize: 11,
              padding: "3px 8px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 4,
              transition: "background 0.15s",
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.background = "#2a2a4a";
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.background = "transparent";
            }}
          >
            <span>{currentTheme.icon}</span>
            <span>{currentTheme.name}</span>
          </button>
        )}

        {/* Editor toggle */}
        <button
          onClick={onToggleEditor}
          title={isEditorActive ? "Exit Editor (E)" : "Edit Layout (E)"}
          style={{
            background: isEditorActive ? "#3a3a6a" : "transparent",
            border: "1px solid #2a2a4a",
            borderRadius: 4,
            color: isEditorActive ? "#bbbbdd" : "#8888aa",
            fontSize: 11,
            padding: "3px 8px",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 4,
            transition: "background 0.15s",
          }}
          onMouseEnter={(e) => {
            if (!isEditorActive) (e.currentTarget as HTMLElement).style.background = "#2a2a4a";
          }}
          onMouseLeave={(e) => {
            if (!isEditorActive) (e.currentTarget as HTMLElement).style.background = "transparent";
          }}
        >
          <span>{"\u270E"}</span>
          <span>{isEditorActive ? "Editing" : "Edit"}</span>
        </button>

        {/* Settings gear */}
        <button
          onClick={onOpenSettings}
          title="Settings"
          style={{
            background: "transparent",
            border: "none",
            color: "#8888aa",
            fontSize: 16,
            padding: "4px 6px",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 4,
            transition: "background 0.15s, color 0.15s",
          }}
          onMouseEnter={(e) => {
            const el = e.currentTarget as HTMLElement;
            el.style.background = "#2a2a4a";
            el.style.color = "#bbbbdd";
          }}
          onMouseLeave={(e) => {
            const el = e.currentTarget as HTMLElement;
            el.style.background = "transparent";
            el.style.color = "#8888aa";
          }}
        >
          {"\u2699"}
        </button>
      </div>
    </div>
  );
}
