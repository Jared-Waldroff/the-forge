/**
 * Settings overlay modal.
 *
 * Sections: Default Editor, Sound, Terminal, Layout import/export.
 * All settings are persisted via electronAPI config IPC.
 */

import React, { useEffect, useState, useCallback } from "react";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsModal({
  isOpen,
  onClose,
}: SettingsModalProps): React.ReactElement | null {
  const [defaultEditor, setDefaultEditor] = useState("");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [masterVolume, setMasterVolume] = useState(80);
  const [terminalFontSize, setTerminalFontSize] = useState(13);
  const [skipPermissions, setSkipPermissions] = useState(false);

  // Load settings on mount / when opened
  useEffect(() => {
    if (!isOpen) return;
    window.electronAPI.getConfig().then((config) => {
      if (config.defaultEditor !== undefined)
        setDefaultEditor(config.defaultEditor as string);
      if (config.soundEnabled !== undefined)
        setSoundEnabled(config.soundEnabled as boolean);
      if (config.masterVolume !== undefined)
        setMasterVolume(config.masterVolume as number);
      if (config.terminalFontSize !== undefined)
        setTerminalFontSize(config.terminalFontSize as number);
      if (config.skipPermissions !== undefined)
        setSkipPermissions(config.skipPermissions as boolean);
    });
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isOpen, onClose]);

  const updateConfig = useCallback((key: string, value: unknown) => {
    window.electronAPI.setConfig(key, value);
  }, []);

  const handleExportLayout = useCallback(async () => {
    const layout = await window.electronAPI.loadLayout();
    if (!layout) return;
    const blob = new Blob([JSON.stringify(layout, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "the-forge-layout.json";
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleImportLayout = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const layout = JSON.parse(text);
        await window.electronAPI.saveLayout(layout);
        // Reload the page to apply the new layout
        window.location.reload();
      } catch {
        // Invalid JSON — silently ignore
      }
    };
    input.click();
  }, []);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0, 0, 0, 0.6)",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: "#1a1a2e",
          borderRadius: 8,
          border: "1px solid #2a2a4a",
          width: 420,
          maxHeight: "80vh",
          overflow: "auto",
          padding: 24,
          position: "relative",
          color: "#c0c0d0",
          fontFamily: "'SF Mono', 'Fira Code', monospace",
          fontSize: 13,
        }}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          style={{
            position: "absolute",
            top: 12,
            right: 12,
            background: "transparent",
            border: "none",
            color: "#666680",
            fontSize: 18,
            cursor: "pointer",
            padding: "2px 6px",
            borderRadius: 4,
            lineHeight: 1,
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.color = "#bbbbdd";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.color = "#666680";
          }}
        >
          {"\u2715"}
        </button>

        <h2
          style={{
            margin: "0 0 20px 0",
            fontSize: 16,
            fontWeight: 600,
            color: "#e0e0ee",
          }}
        >
          Settings
        </h2>

        {/* Default Editor */}
        <Section title="Default Editor">
          <input
            type="text"
            value={defaultEditor}
            placeholder="VSCode, Cursor, Zed..."
            onChange={(e) => {
              setDefaultEditor(e.target.value);
              updateConfig("defaultEditor", e.target.value);
            }}
            style={inputStyle}
          />
        </Section>

        {/* Sound */}
        <Section title="Sound">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 10,
            }}
          >
            <span>Enabled</span>
            <button
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                updateConfig("soundEnabled", next);
              }}
              style={{
                background: soundEnabled ? "#3a6ea5" : "#333345",
                border: "none",
                borderRadius: 12,
                width: 40,
                height: 22,
                cursor: "pointer",
                position: "relative",
                transition: "background 0.2s",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: 2,
                  left: soundEnabled ? 20 : 2,
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  background: "#e0e0ee",
                  transition: "left 0.2s",
                }}
              />
            </button>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <span>Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              value={masterVolume}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                setMasterVolume(val);
                updateConfig("masterVolume", val);
              }}
              style={{ flex: 1, accentColor: "#3a6ea5" }}
            />
            <span style={{ minWidth: 30, textAlign: "right", fontSize: 11 }}>
              {masterVolume}%
            </span>
          </div>
        </Section>

        {/* Terminal */}
        <Section title="Terminal">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <span>Font Size</span>
            <input
              type="number"
              min={8}
              max={24}
              value={terminalFontSize}
              onChange={(e) => {
                const val = Math.max(8, Math.min(24, parseInt(e.target.value, 10) || 13));
                setTerminalFontSize(val);
                updateConfig("terminalFontSize", val);
              }}
              style={{ ...inputStyle, width: 60, textAlign: "center" }}
            />
          </div>
        </Section>

        {/* Agent */}
        <Section title="Agent">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div>
              <span>Skip Permissions</span>
              <div
                style={{
                  fontSize: 10,
                  color: "#666680",
                  marginTop: 2,
                }}
              >
                Runs claude with --dangerously-skip-permissions
              </div>
            </div>
            <button
              onClick={() => {
                const next = !skipPermissions;
                setSkipPermissions(next);
                updateConfig("skipPermissions", next);
              }}
              style={{
                background: skipPermissions ? "#a53a3a" : "#333345",
                border: "none",
                borderRadius: 12,
                width: 40,
                height: 22,
                cursor: "pointer",
                position: "relative",
                transition: "background 0.2s",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: 2,
                  left: skipPermissions ? 20 : 2,
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  background: "#e0e0ee",
                  transition: "left 0.2s",
                }}
              />
            </button>
          </div>
        </Section>

        {/* Layout */}
        <Section title="Layout">
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={handleImportLayout} style={buttonStyle}>
              Import
            </button>
            <button onClick={handleExportLayout} style={buttonStyle}>
              Export
            </button>
          </div>
        </Section>
      </div>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div style={{ marginBottom: 20 }}>
      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: "#6666aa",
          textTransform: "uppercase",
          letterSpacing: 1,
          marginBottom: 8,
        }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  background: "#0f0f1a",
  border: "1px solid #2a2a4a",
  borderRadius: 4,
  color: "#c0c0d0",
  padding: "6px 10px",
  fontSize: 13,
  width: "100%",
  outline: "none",
  fontFamily: "'SF Mono', 'Fira Code', monospace",
  boxSizing: "border-box",
};

const buttonStyle: React.CSSProperties = {
  background: "#252540",
  border: "1px solid #2a2a4a",
  borderRadius: 4,
  color: "#aaaacc",
  padding: "6px 16px",
  fontSize: 12,
  cursor: "pointer",
  fontFamily: "'SF Mono', 'Fira Code', monospace",
  transition: "background 0.15s",
};
