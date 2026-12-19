import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../api';
import { useLibraryModules, type LibraryModule } from '../libs/loader';
import { renderSlotComponent, type SlotProps } from '../libs/slots';
import type { AppState, SlotName, TopicInfo } from '../types';

interface DashboardContextValue {
  state: AppState | null;
  error: string | null;
  refresh: () => Promise<void>;
  topic: (name: string) => TopicInfo | undefined;
  /** Latest value for a topic: live over WebSocket when available, otherwise the last snapshot. */
  valueOf: (name: string) => unknown;
  command: (name: string, state: 'ON' | 'OFF') => Promise<void>;
  /** Returns the library's component for a widget's slot, or null to fall back to built-in rendering. */
  renderSlot: (topicName: string, slot: SlotName, props: SlotProps) => ReactNode | null;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function useDashboard(): DashboardContextValue {
  const value = useContext(DashboardContext);
  if (!value) throw new Error('useDashboard must be used inside DashboardProvider');
  return value;
}

function wsUrl(): string {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${location.host}/ws`;
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [live, setLive] = useState<Record<string, unknown>>({});
  const [error, setError] = useState<string | null>(null);
  const modules = useLibraryModules(state?.libraries ?? []);

  const refresh = useCallback(async () => {
    try {
      setState(await api.state());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    let socket: WebSocket | undefined;
    let retry: number | undefined;
    let closed = false;

    const connect = () => {
      socket = new WebSocket(wsUrl());
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data as string) as { type: string; topic?: string; json?: unknown; payload?: string };
        if (message.type === 'topic' && message.topic) {
          const value = message.json ?? message.payload;
          setLive((previous) => ({ ...previous, [message.topic!]: value }));
        } else if (message.type === 'changed' || message.type === 'status') {
          void refresh();
        }
      };
      socket.onclose = () => {
        if (!closed) retry = window.setTimeout(connect, 3000);
      };
    };

    void refresh();
    connect();
    return () => {
      closed = true;
      window.clearTimeout(retry);
      socket?.close();
    };
  }, [refresh]);

  const topic = useCallback((name: string) => state?.topics.find((t) => t.topic === name), [state]);

  const valueOf = useCallback(
    (name: string) => (name in live ? live[name] : state?.topics.find((t) => t.topic === name)?.value),
    [live, state],
  );

  const command = useCallback(
    async (name: string, next: 'ON' | 'OFF') => {
      try {
        await api.command(name, next);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [],
  );

  const renderSlot = useCallback(
    (topicName: string, slot: SlotName, props: SlotProps): ReactNode | null => {
      if (!state) return null;
      const info = state.topics.find((t) => t.topic === topicName);
      const libraryId = info?.libraryId ?? state.libraries.find((l) => l.isDefault)?.id;
      const library = state.libraries.find((l) => l.id === libraryId);
      if (!library || library.status !== 'ready') return null;
      const exportName = library.slots[slot];
      if (!exportName) return null;
      const module: LibraryModule | undefined = modules[library.id];
      const Component = module?.[exportName] as Parameters<typeof renderSlotComponent>[1] | undefined;
      if (!Component) return null;
      return renderSlotComponent(slot, Component, props);
    },
    [state, modules],
  );

  const value = useMemo<DashboardContextValue>(
    () => ({ state, error, refresh, topic, valueOf, command, renderSlot }),
    [state, error, refresh, topic, valueOf, command, renderSlot],
  );

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}
