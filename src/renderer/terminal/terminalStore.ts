import { useSyncExternalStore, useCallback } from "react";

export interface TerminalTabState {
  agentId: string;
  title: string;
  status: "active" | "waiting" | "error" | "idle";
}

interface TerminalStoreState {
  tabs: TerminalTabState[];
  activeTabId: string | null;
  isMaximized: boolean;
  isSplit: boolean;
  splitTabId: string | null;
}

function createTerminalStore() {
  let state: TerminalStoreState = {
    tabs: [],
    activeTabId: null,
    isMaximized: false,
    isSplit: false,
    splitTabId: null,
  };

  const listeners = new Set<() => void>();

  function getState(): TerminalStoreState {
    return state;
  }

  function setState(next: Partial<TerminalStoreState>): void {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function addTab(agentId: string, title: string): void {
    const existing = state.tabs.find((t) => t.agentId === agentId);
    if (existing) return;

    const tab: TerminalTabState = { agentId, title, status: "active" };
    setState({
      tabs: [...state.tabs, tab],
      activeTabId: agentId,
    });
  }

  function removeTab(agentId: string): void {
    const newTabs = state.tabs.filter((t) => t.agentId !== agentId);
    const updates: Partial<TerminalStoreState> = { tabs: newTabs };

    if (state.activeTabId === agentId) {
      updates.activeTabId = newTabs.length > 0 ? newTabs[newTabs.length - 1].agentId : null;
    }
    if (state.splitTabId === agentId) {
      updates.splitTabId = null;
      updates.isSplit = false;
    }

    setState(updates);
  }

  function updateTabStatus(agentId: string, status: TerminalTabState["status"]): void {
    const newTabs = state.tabs.map((t) =>
      t.agentId === agentId ? { ...t, status } : t,
    );
    setState({ tabs: newTabs });
  }

  function setActiveTabId(tabId: string | null): void {
    setState({ activeTabId: tabId });
  }

  function setIsMaximized(maximized: boolean): void {
    setState({ isMaximized: maximized });
  }

  function toggleSplit(tabId?: string): void {
    if (state.isSplit) {
      setState({ isSplit: false, splitTabId: null });
    } else {
      // Find a tab to split with that isn't the active tab
      let splitId = tabId ?? null;
      if (!splitId) {
        const other = state.tabs.find((t) => t.agentId !== state.activeTabId);
        splitId = other?.agentId ?? null;
      }
      if (splitId && splitId !== state.activeTabId) {
        setState({ isSplit: true, splitTabId: splitId });
      }
    }
  }

  return {
    getState,
    subscribe,
    addTab,
    removeTab,
    updateTabStatus,
    setActiveTabId,
    setIsMaximized,
    toggleSplit,
  };
}

const store = createTerminalStore();

export function useTerminalStore() {
  const state = useSyncExternalStore(store.subscribe, store.getState);

  const addTab = useCallback(
    (agentId: string, title: string) => store.addTab(agentId, title),
    [],
  );
  const removeTab = useCallback(
    (agentId: string) => store.removeTab(agentId),
    [],
  );
  const updateTabStatus = useCallback(
    (agentId: string, status: TerminalTabState["status"]) =>
      store.updateTabStatus(agentId, status),
    [],
  );
  const setActiveTabId = useCallback(
    (tabId: string | null) => store.setActiveTabId(tabId),
    [],
  );
  const setIsMaximized = useCallback(
    (maximized: boolean) => store.setIsMaximized(maximized),
    [],
  );
  const toggleSplit = useCallback(
    (tabId?: string) => store.toggleSplit(tabId),
    [],
  );

  return {
    ...state,
    addTab,
    removeTab,
    updateTabStatus,
    setActiveTabId,
    setIsMaximized,
    toggleSplit,
  };
}
