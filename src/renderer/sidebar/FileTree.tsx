import React, { useState, useCallback } from "react";
import type { DirectoryEntry } from "../bridge";
import type { FileActiveStatus } from "./fileTreeStore";

export interface FileTreeProps {
  entries: DirectoryEntry[];
  activeFiles: Map<string, FileActiveStatus>;
  onFileClick: (path: string) => void;
  onLoadChildren: (path: string) => Promise<DirectoryEntry[]>;
  depth?: number;
}

const badgeColors: Record<FileActiveStatus, { bg: string; text: string }> = {
  reading: { bg: "rgba(34,197,94,0.15)", text: "#22c55e" },
  writing: { bg: "rgba(245,158,11,0.15)", text: "#f59e0b" },
  edited: { bg: "rgba(107,114,128,0.15)", text: "#9ca3af" },
};

interface TreeNodeProps {
  entry: DirectoryEntry;
  activeFiles: Map<string, FileActiveStatus>;
  onFileClick: (path: string) => void;
  onLoadChildren: (path: string) => Promise<DirectoryEntry[]>;
  depth: number;
}

function TreeNode({
  entry,
  activeFiles,
  onFileClick,
  onLoadChildren,
  depth,
}: TreeNodeProps): React.ReactElement {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<DirectoryEntry[] | null>(null);
  const [loading, setLoading] = useState(false);

  const handleToggle = useCallback(async () => {
    if (!entry.isDirectory) {
      onFileClick(entry.path);
      return;
    }

    if (expanded) {
      setExpanded(false);
      return;
    }

    // Load children on first expand
    if (children === null) {
      setLoading(true);
      try {
        const loaded = await onLoadChildren(entry.path);
        setChildren(loaded);
      } catch {
        setChildren([]);
      }
      setLoading(false);
    }

    setExpanded(true);
  }, [entry, expanded, children, onFileClick, onLoadChildren]);

  const fileStatus = activeFiles.get(entry.path);
  const indent = depth * 14;

  return (
    <div>
      <div
        onClick={handleToggle}
        style={{
          display: "flex",
          alignItems: "center",
          paddingLeft: indent,
          paddingRight: 6,
          height: 22,
          cursor: "pointer",
          fontSize: 11,
          fontFamily: "'SF Mono', 'Fira Code', monospace",
          color: "#c0c0d0",
          userSelect: "none",
          whiteSpace: "nowrap",
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLDivElement).style.background =
            "rgba(99,102,241,0.1)";
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLDivElement).style.background = "transparent";
        }}
      >
        {/* Expand/collapse or file icon */}
        <span
          style={{
            width: 16,
            textAlign: "center",
            flexShrink: 0,
            fontSize: 10,
          }}
        >
          {entry.isDirectory
            ? expanded
              ? "\u25BC"
              : "\u25B6"
            : "\uD83D\uDCC4"}
        </span>

        {/* Folder icon for directories */}
        {entry.isDirectory && (
          <span style={{ marginRight: 4, fontSize: 11 }}>
            {expanded ? "\uD83D\uDCC2" : "\uD83D\uDCC1"}
          </span>
        )}

        {/* Name */}
        <span
          style={{
            flex: 1,
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {entry.name}
        </span>

        {/* Active badge */}
        {fileStatus && (
          <span
            style={{
              fontSize: 9,
              padding: "1px 4px",
              borderRadius: 3,
              marginLeft: 4,
              background: badgeColors[fileStatus].bg,
              color: badgeColors[fileStatus].text,
              flexShrink: 0,
            }}
          >
            {fileStatus}
          </span>
        )}
      </div>

      {/* Children */}
      {entry.isDirectory && expanded && (
        <div>
          {loading && (
            <div
              style={{
                paddingLeft: indent + 14,
                fontSize: 10,
                color: "#6b7280",
                height: 22,
                display: "flex",
                alignItems: "center",
              }}
            >
              Loading...
            </div>
          )}
          {children && children.length > 0 && (
            <FileTree
              entries={children}
              activeFiles={activeFiles}
              onFileClick={onFileClick}
              onLoadChildren={onLoadChildren}
              depth={depth + 1}
            />
          )}
          {children && children.length === 0 && !loading && (
            <div
              style={{
                paddingLeft: indent + 14,
                fontSize: 10,
                color: "#6b7280",
                height: 22,
                display: "flex",
                alignItems: "center",
                fontStyle: "italic",
              }}
            >
              empty
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function FileTree({
  entries,
  activeFiles,
  onFileClick,
  onLoadChildren,
  depth = 0,
}: FileTreeProps): React.ReactElement {
  return (
    <div>
      {entries.map((entry) => (
        <TreeNode
          key={entry.path}
          entry={entry}
          activeFiles={activeFiles}
          onFileClick={onFileClick}
          onLoadChildren={onLoadChildren}
          depth={depth}
        />
      ))}
    </div>
  );
}
