import { useSyncExternalStore, useCallback } from "react";
import type { DirectoryEntry } from "../bridge";

export type FileActiveStatus = "reading" | "writing" | "edited";

interface FileTreeState {
  activeFiles: Map<string, FileActiveStatus>;
}

function createFileTreeStore() {
  let state: FileTreeState = {
    activeFiles: new Map(),
  };

  const listeners = new Set<() => void>();

  function getState(): FileTreeState {
    return state;
  }

  function setState(next: FileTreeState): void {
    state = next;
    listeners.forEach((l) => l());
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function setFileActive(filePath: string, status: FileActiveStatus): void {
    const next = new Map(state.activeFiles);
    next.set(filePath, status);
    setState({ ...state, activeFiles: next });
  }

  function clearFileActive(filePath: string): void {
    const next = new Map(state.activeFiles);
    next.delete(filePath);
    setState({ ...state, activeFiles: next });
  }

  function markFileEdited(filePath: string): void {
    const next = new Map(state.activeFiles);
    next.set(filePath, "edited");
    setState({ ...state, activeFiles: next });
  }

  async function loadDirectory(dirPath: string): Promise<DirectoryEntry[]> {
    return window.electronAPI.readDirectory(dirPath);
  }

  return {
    getState,
    subscribe,
    setFileActive,
    clearFileActive,
    markFileEdited,
    loadDirectory,
  };
}

const store = createFileTreeStore();

export function useFileTreeStore() {
  const state = useSyncExternalStore(store.subscribe, store.getState);

  const setFileActive = useCallback(
    (filePath: string, status: FileActiveStatus) =>
      store.setFileActive(filePath, status),
    [],
  );
  const clearFileActive = useCallback(
    (filePath: string) => store.clearFileActive(filePath),
    [],
  );
  const markFileEdited = useCallback(
    (filePath: string) => store.markFileEdited(filePath),
    [],
  );
  const loadDirectory = useCallback(
    (dirPath: string) => store.loadDirectory(dirPath),
    [],
  );

  return {
    activeFiles: state.activeFiles,
    setFileActive,
    clearFileActive,
    markFileEdited,
    loadDirectory,
  };
}

// Export the raw store for use outside React (e.g., IPC event handlers)
export const fileTreeStore = store;
