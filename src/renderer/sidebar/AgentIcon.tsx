import React from "react";

export interface AgentIconProps {
  agentId: string;
  title: string;
  status: "active" | "waiting" | "error" | "idle";
  isSelected: boolean;
  onClick: () => void;
  /** Size in pixels. Default 40 */
  size?: number;
}

const statusColors: Record<string, string> = {
  active: "#22c55e",
  waiting: "#f59e0b",
  error: "#ef4444",
  idle: "#6b7280",
};

export function AgentIcon({
  title,
  status,
  isSelected,
  onClick,
  size = 40,
}: AgentIconProps): React.ReactElement {
  const dotSize = size === 40 ? 10 : 7;
  const fontSize = size === 40 ? 16 : 11;

  // Extract a display character: first letter or first emoji-like char
  const display = title.charAt(0).toUpperCase();

  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        width: size,
        height: size,
        borderRadius: 8,
        border: isSelected ? "2px solid #6366f1" : "2px solid transparent",
        background: isSelected ? "#2a2a5a" : "#1e1e3a",
        color: "#e0e0e0",
        fontSize,
        fontWeight: 700,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        flexShrink: 0,
        padding: 0,
        fontFamily: "'SF Mono', 'Fira Code', monospace",
      }}
    >
      {display}

      {/* Status dot */}
      <span
        style={{
          position: "absolute",
          bottom: -2,
          right: -2,
          width: dotSize,
          height: dotSize,
          borderRadius: "50%",
          background: statusColors[status] || statusColors.idle,
          border: "2px solid #0f0f17",
        }}
      />
    </button>
  );
}
