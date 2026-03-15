/**
 * Zoom controls overlaid on the canvas area.
 *
 * Three buttons: + (zoom in), - (zoom out), reset (1x).
 * Positioned in the bottom-right corner.
 */

import React, { useCallback } from "react";
import type { OfficeCanvasHandle } from "./OfficeCanvas";

interface ZoomControlsProps {
  canvasRef: React.RefObject<OfficeCanvasHandle | null>;
}

export function ZoomControls({
  canvasRef,
}: ZoomControlsProps): React.ReactElement {
  const getCamera = useCallback(() => {
    // Access the camera through the OfficeState which has the officeState ref
    // The camera is managed externally in OfficeCanvas, so we expose it
    // through the canvas handle's officeState.
    // For zoom controls, we need direct camera access. We'll use a workaround:
    // OfficeCanvas stores camera state in a ref, and we can access zoom via
    // a method on the handle. Since the handle doesn't expose camera directly,
    // we'll signal zoom changes through the officeState.
    return canvasRef.current;
  }, [canvasRef]);

  const handleZoomIn = useCallback(() => {
    const handle = getCamera();
    if (!handle?.officeState) return;
    // Trigger a synthetic zoom by dispatching a custom event that OfficeCanvas listens to
    const canvas = document.querySelector("canvas");
    if (canvas) {
      canvas.dispatchEvent(
        new CustomEvent("forge:zoom", { detail: { direction: 1 } }),
      );
    }
  }, [getCamera]);

  const handleZoomOut = useCallback(() => {
    const handle = getCamera();
    if (!handle?.officeState) return;
    const canvas = document.querySelector("canvas");
    if (canvas) {
      canvas.dispatchEvent(
        new CustomEvent("forge:zoom", { detail: { direction: -1 } }),
      );
    }
  }, [getCamera]);

  const handleReset = useCallback(() => {
    const handle = getCamera();
    if (!handle?.officeState) return;
    const canvas = document.querySelector("canvas");
    if (canvas) {
      canvas.dispatchEvent(
        new CustomEvent("forge:zoom", { detail: { reset: true } }),
      );
    }
  }, [getCamera]);

  return (
    <div
      style={{
        position: "absolute",
        bottom: 12,
        right: 12,
        display: "flex",
        flexDirection: "column",
        gap: 2,
        zIndex: 100,
      }}
    >
      <ZoomButton label="+" title="Zoom in" onClick={handleZoomIn} />
      <ZoomButton label="-" title="Zoom out" onClick={handleZoomOut} />
      <ZoomButton label="1x" title="Reset zoom" onClick={handleReset} />
    </div>
  );
}

function ZoomButton({
  label,
  title,
  onClick,
}: {
  label: string;
  title: string;
  onClick: () => void;
}): React.ReactElement {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        width: 28,
        height: 28,
        background: "rgba(20, 20, 40, 0.75)",
        border: "1px solid #2a2a4a",
        borderRadius: 4,
        color: "#9090b0",
        fontSize: 12,
        fontWeight: 600,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "'SF Mono', monospace",
        padding: 0,
        transition: "background 0.15s, color 0.15s",
        // @ts-expect-error Electron-specific CSS property
        WebkitAppRegion: "no-drag",
      }}
      onMouseEnter={(e) => {
        const el = e.currentTarget as HTMLElement;
        el.style.background = "rgba(40, 40, 70, 0.9)";
        el.style.color = "#c0c0dd";
      }}
      onMouseLeave={(e) => {
        const el = e.currentTarget as HTMLElement;
        el.style.background = "rgba(20, 20, 40, 0.75)";
        el.style.color = "#9090b0";
      }}
    >
      {label}
    </button>
  );
}
