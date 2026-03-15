import React, { useEffect, useState, useCallback } from "react";
import type { DirectoryEntry } from "../bridge";
import type { FileActiveStatus } from "./fileTreeStore";
import { AgentIcon } from "./AgentIcon";
import { FileTree } from "./FileTree";

export interface AgentDetailProps {
  agentId: string;
  title: string;
  status: "active" | "waiting" | "error" | "idle";
  workingDir: string;
  activeFiles: Map<string, FileActiveStatus>;
  onClose: () => void;
}

const statusLabels: Record<string, string> = {
  active: "Active",
  waiting: "Waiting for permission",
  error: "Error",
  idle: "Idle",
};

const statusColors: Record<string, string> = {
  active: "#22c55e",
  waiting: "#f59e0b",
  error: "#ef4444",
  idle: "#6b7280",
};

export function AgentDetail({
  agentId,
  title,
  status,
  workingDir,
  activeFiles,
  onClose,
}: AgentDetailProps): React.ReactElement {
  const [entries, setEntries] = useState<DirectoryEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    window.electronAPI.readDirectory(workingDir).then((result) => {
      if (!cancelled) setEntries(result);
    }).catch(() => {
      if (!cancelled) setEntries([]);
    });
    return () => { cancelled = true; };
  }, [workingDir]);

  const handleFileClick = useCallback((filePath: string) => {
    window.electronAPI.openFile(filePath);
  }, []);

  const handleLoadChildren = useCallback(
    (dirPath: string): Promise<DirectoryEntry[]> => {
      return window.electronAPI.readDirectory(dirPath);
    },
    [],
  );

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          padding: "10px 10px 8px",
          borderBottom: "1px solid #1a1a2e",
          gap: 8,
          flexShrink: 0,
        }}
      >
        <AgentIcon
          agentId={agentId}
          title={title}
          status={status}
          isSelected={true}
          onClick={() => {}}
          size={28}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "#e0e0e0",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: 10,
              color: statusColors[status],
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: statusColors[status],
                flexShrink: 0,
              }}
            />
            {statusLabels[status] || status}
          </div>
        </div>
        <button
          onClick={onClose}
          style={{
            width: 22,
            height: 22,
            border: "none",
            background: "transparent",
            color: "#6b7280",
            fontSize: 14,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 4,
            flexShrink: 0,
          }}
          title="Close"
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background =
              "rgba(255,255,255,0.05)";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background =
              "transparent";
          }}
        >
          {"\u2715"}
        </button>
      </div>

      {/* Working Directory */}
      <div
        style={{
          padding: "6px 10px",
          borderBottom: "1px solid #1a1a2e",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            fontSize: 9,
            color: "#6b7280",
            textTransform: "uppercase",
            letterSpacing: 0.5,
            marginBottom: 2,
          }}
        >
          Working Directory
        </div>
        <div
          style={{
            fontSize: 10,
            fontFamily: "'SF Mono', 'Fira Code', monospace",
            color: "#9ca3af",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
          title={workingDir}
        >
          {workingDir}
        </div>
      </div>

      {/* File Tree */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          overflowX: "hidden",
          paddingTop: 4,
        }}
      >
        <FileTree
          entries={entries}
          activeFiles={activeFiles}
          onFileClick={handleFileClick}
          onLoadChildren={handleLoadChildren}
        />
      </div>
    </div>
  );
}
