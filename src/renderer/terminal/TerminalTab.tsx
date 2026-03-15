import React, { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

interface TerminalTabProps {
  agentId: string;
  isActive: boolean;
}

export function TerminalTab({ agentId, isActive }: TerminalTabProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new Terminal({
      theme: {
        background: "#0d0d1a",
        foreground: "#e2e8f0",
        cursor: "#6366f1",
      },
      fontFamily: "Menlo, monospace",
      fontSize: 13,
      cursorBlink: true,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);

    termRef.current = term;
    fitAddonRef.current = fitAddon;

    term.open(container);

    // Initial fit after open
    requestAnimationFrame(() => {
      try {
        fitAddon.fit();
      } catch {
        // container may not be visible yet
      }
    });

    // PTY output listener
    const unsubOutput = window.electronAPI.onPtyOutput(
      (outputAgentId: string, data: string) => {
        if (outputAgentId === agentId) {
          term.write(data);
        }
      },
    );

    // Send user input to PTY
    const inputDisposable = term.onData((data: string) => {
      window.electronAPI.sendPtyInput(agentId, data);
    });

    // Resize PTY when terminal dimensions change
    const resizeDisposable = term.onResize(({ cols, rows }) => {
      window.electronAPI.resizePty(agentId, cols, rows);
    });

    // ResizeObserver for container resize -> re-fit
    const resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(() => {
        try {
          fitAddon.fit();
        } catch {
          // ignore fit errors when container is hidden
        }
      });
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      inputDisposable.dispose();
      resizeDisposable.dispose();
      unsubOutput();
      term.dispose();
      termRef.current = null;
      fitAddonRef.current = null;
    };
  }, [agentId]);

  // Re-fit when becoming active
  useEffect(() => {
    if (isActive && fitAddonRef.current) {
      requestAnimationFrame(() => {
        try {
          fitAddonRef.current?.fit();
        } catch {
          // ignore
        }
      });
    }
  }, [isActive]);

  return (
    <div
      ref={containerRef}
      style={{
        width: "100%",
        height: "100%",
        display: isActive ? "block" : "none",
        overflow: "hidden",
      }}
    />
  );
}
