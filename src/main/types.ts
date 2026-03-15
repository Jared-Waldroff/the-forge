export interface AgentInfo {
  agentId: string;
  sessionId: string;
  workingDir: string;
  pid: number;
  status: "active" | "waiting" | "permission" | "error";
  currentTool: string | null;
  currentFile: string | null;
}
