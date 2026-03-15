import React, { useState, useCallback } from "react";
import type { FileActiveStatus } from "./fileTreeStore";
import { AgentIcon } from "./AgentIcon";
import { AgentDetail } from "./AgentDetail";

export interface AgentInfo {
  agentId: string;
  title: string;
  status: "active" | "waiting" | "error" | "idle";
  workingDir: string;
}

export interface AgentSidebarProps {
  agents: AgentInfo[];
  selectedAgentId: string | null;
  activeFiles: Map<string, FileActiveStatus>;
  onSelectAgent: (agentId: string) => void;
  onSpawnAgent: () => void;
  /** When true, the "+" button pulses to guide first-run users */
  pulseAddButton?: boolean;
}

const COLLAPSED_WIDTH = 56;
const EXPANDED_WIDTH = 260;

/** CSS keyframe animation for the first-run pulsing glow effect */
const PULSE_STYLE_ID = "forge-pulse-style";
function ensurePulseStyle(): void {
  if (document.getElementById(PULSE_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = PULSE_STYLE_ID;
  style.textContent = `
    @keyframes forge-pulse-glow {
      0% { box-shadow: 0 0 4px rgba(99, 102, 241, 0.4); border-color: #6366f1; }
      50% { box-shadow: 0 0 16px rgba(99, 102, 241, 0.8), 0 0 32px rgba(99, 102, 241, 0.3); border-color: #818cf8; }
      100% { box-shadow: 0 0 4px rgba(99, 102, 241, 0.4); border-color: #6366f1; }
    }
    .forge-pulse-add-btn {
      animation: forge-pulse-glow 2s ease-in-out infinite;
    }
  `;
  document.head.appendChild(style);
}

export function AgentSidebar({
  agents,
  selectedAgentId,
  activeFiles,
  onSelectAgent,
  onSpawnAgent,
  pulseAddButton = false,
}: AgentSidebarProps): React.ReactElement {
  // Inject pulse animation CSS if needed
  if (pulseAddButton) ensurePulseStyle();

  const [expandedAgentId, setExpandedAgentId] = useState<string | null>(null);

  const handleAgentClick = useCallback(
    (agentId: string) => {
      if (expandedAgentId === agentId) {
        // Clicking the same agent collapses
        setExpandedAgentId(null);
      } else {
        setExpandedAgentId(agentId);
        onSelectAgent(agentId);
      }
    },
    [expandedAgentId, onSelectAgent],
  );

  const handleClose = useCallback(() => {
    setExpandedAgentId(null);
  }, []);

  const isExpanded = expandedAgentId !== null;
  const expandedAgent = agents.find((a) => a.agentId === expandedAgentId);
  const otherAgents = agents.filter((a) => a.agentId !== expandedAgentId);

  return (
    <div
      style={{
        width: isExpanded ? EXPANDED_WIDTH : COLLAPSED_WIDTH,
        display: "flex",
        flexDirection: "column",
        borderRight: "1px solid #1a1a2e",
        flexShrink: 0,
        overflow: "hidden",
        transition: "width 150ms ease",
        background: "#0f0f17",
      }}
    >
      {/* Expanded: AgentDetail + compact list */}
      {isExpanded && expandedAgent ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            height: "100%",
          }}
        >
          {/* Detail panel */}
          <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
            <AgentDetail
              agentId={expandedAgent.agentId}
              title={expandedAgent.title}
              status={expandedAgent.status}
              workingDir={expandedAgent.workingDir}
              activeFiles={activeFiles}
              onClose={handleClose}
            />
          </div>

          {/* Other agents (compact list) */}
          {otherAgents.length > 0 && (
            <div
              style={{
                borderTop: "1px solid #1a1a2e",
                padding: "6px 8px",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  fontSize: 9,
                  color: "#6b7280",
                  textTransform: "uppercase",
                  letterSpacing: 0.5,
                  marginBottom: 4,
                }}
              >
                Other Agents
              </div>
              {otherAgents.map((agent) => (
                <div
                  key={agent.agentId}
                  onClick={() => handleAgentClick(agent.agentId)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "3px 4px",
                    cursor: "pointer",
                    borderRadius: 4,
                  }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLDivElement).style.background =
                      "rgba(99,102,241,0.1)";
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLDivElement).style.background =
                      "transparent";
                  }}
                >
                  <AgentIcon
                    agentId={agent.agentId}
                    title={agent.title}
                    status={agent.status}
                    isSelected={agent.agentId === selectedAgentId}
                    onClick={() => handleAgentClick(agent.agentId)}
                    size={24}
                  />
                  <span
                    style={{
                      fontSize: 11,
                      color: "#c0c0d0",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {agent.title}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Spawn button (expanded) */}
          <div
            style={{
              padding: "8px 8px",
              borderTop: "1px solid #1a1a2e",
              flexShrink: 0,
            }}
          >
            <button
              onClick={onSpawnAgent}
              className={pulseAddButton ? "forge-pulse-add-btn" : undefined}
              style={{
                width: "100%",
                height: 32,
                borderRadius: 6,
                border: "1px dashed #6366f1",
                background: "transparent",
                color: "#6366f1",
                fontSize: 13,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                // @ts-expect-error Electron-specific CSS property
                WebkitAppRegion: "no-drag",
              }}
              title="New Agent"
            >
              + New Agent
            </button>
          </div>
        </div>
      ) : (
        /* Collapsed: icon column */
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            paddingTop: 12,
            gap: 8,
            flex: 1,
          }}
        >
          {agents.map((agent) => (
            <AgentIcon
              key={agent.agentId}
              agentId={agent.agentId}
              title={agent.title}
              status={agent.status}
              isSelected={agent.agentId === selectedAgentId}
              onClick={() => handleAgentClick(agent.agentId)}
            />
          ))}

          {/* Spacer */}
          <div style={{ flex: 1 }} />

          {/* Spawn button (collapsed) */}
          <button
            onClick={onSpawnAgent}
            className={pulseAddButton ? "forge-pulse-add-btn" : undefined}
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              border: "1px dashed #6366f1",
              background: "transparent",
              color: "#6366f1",
              fontSize: 20,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 12,
              flexShrink: 0,
              // @ts-expect-error Electron-specific CSS property
              WebkitAppRegion: "no-drag",
            }}
            title="New Agent"
          >
            +
          </button>
        </div>
      )}
    </div>
  );
}
