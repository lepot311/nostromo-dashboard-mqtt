import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { api } from '../api';
import { useLibraryModules, type LibraryModule } from '../libs/loader';
import { renderSlotComponent, type SlotProps } from '../libs/slots';
import type { AppState, FeedMessage, HistoryRow, SlotName, TopicInfo } from '../types';

interface DashboardContextValue {
  state: AppState | null;
  error: string | null;
  refresh: () => Promise<void>;
  topic: (name: string) => TopicInfo | undefined;
  /** True while a topic shows a value saved before a restart, until it publishes again. */
  isCached: (name: string) => boolean;
  /** When each topic last sent a message, in ms since the epoch. */
  activity: Record<string, number>;
  /** Recent MQTT messages of every topic, newest first. */
  feed: FeedMessage[];
  /** Running count of MQTT messages received. A ref, so counting does not re-render the app. */
  messageCount: MutableRefObject<number>;
  /** Recent numeric samples for a topic, oldest first. */
  historyOf: (name: string) => HistoryRow[];
  /** Latest value for a topic: live over WebSocket when available, otherwise the last snapshot. */
  valueOf: (name: string) => unknown;
  command: (name: string, state: 'ON' | 'OFF') => Promise<void>;
  /** The default library's component for a slot, such as its Shell. Null when no library provides it. */
  libraryComponent: (slot: SlotName) => Parameters<typeof renderSlotComponent>[1] | null;
  /** Returns the library's component for a widget's slot, or null to fall back to built-in rendering. */
  renderSlot: (topicName: string, slot: SlotName, props: SlotProps) => ReactNode | null;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

// Live readings older than the chart window are dropped, so the charts keep the same span as fetched history.
const HISTORY_WINDOW_MS = 12 * 60 * 60 * 1000;
// Upper bound on live readings kept per topic, so a busy topic can't grow without limit.
const HISTORY_CAP = 2000;
const NO_HISTORY: HistoryRow[] = [];
// How many messages the browser keeps for the message feed.
const FEED_LIMIT = 500;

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
  const [history, setHistory] = useState<Record<string, HistoryRow[]>>({});
  const [activity, setActivity] = useState<Record<string, number>>({});
  const [feed, setFeed] = useState<FeedMessage[]>([]);
  const messageCount = useRef(0);
  // The frontend build this page was loaded from. A different one on the server means the code has changed.
  const loadedBuild = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const modules = useLibraryModules(state?.libraries ?? []);

  const refresh = useCallback(async () => {
    try {
      const next = await api.state();
      if (loadedBuild.current === null) loadedBuild.current = next.build;
      if (next.build !== loadedBuild.current) {
        window.location.reload();
        return;
      }
      setState(next);
      setHistory(await api.history(next.topics.filter((t) => t.enabled).map((t) => t.topic)));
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
      // Refresh on every (re)connect: after a server restart, this is how a page learns the build changed.
      socket.onopen = () => void refresh();
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data as string) as {
          type: string;
          topic?: string;
          json?: unknown;
          payload?: string;
          lastSeen?: number;
          sample?: Record<string, number> | null;
        };
        if (message.type === 'topic' && message.topic) {
          messageCount.current += 1;
          const value = message.json ?? message.payload;
          setLive((previous) => ({ ...previous, [message.topic!]: value }));
          setActivity((previous) => ({ ...previous, [message.topic!]: Date.now() }));
          if (message.lastSeen) {
            const entry: FeedMessage = { topic: message.topic, payload: message.payload ?? '', t: message.lastSeen };
            setFeed((previous) => [entry, ...previous].slice(0, FEED_LIMIT));
          }
          if (message.sample && message.lastSeen) {
            const row: HistoryRow = { t: message.lastSeen, ...message.sample };
            setHistory((previous) => ({
              ...previous,
              [message.topic!]: [...(previous[message.topic!] ?? []), row]
                .filter((r) => r.t >= Date.now() - HISTORY_WINDOW_MS)
                .slice(-HISTORY_CAP),
            }));
          }
        } else if (message.type === 'changed' || message.type === 'status') {
          void refresh();
        }
      };
      socket.onclose = () => {
        if (!closed) retry = window.setTimeout(connect, 3000);
      };
    };

    void refresh();
    void api.messages().then(setFeed).catch(() => undefined);
    connect();
    return () => {
      closed = true;
      window.clearTimeout(retry);
      socket?.close();
    };
  }, [refresh]);

  const topic = useCallback((name: string) => state?.topics.find((t) => t.topic === name), [state]);

  const isCached = useCallback(
    (name: string) => !!state?.topics.find((t) => t.topic === name)?.cached && !(name in live),
    [state, live],
  );

  const historyOf = useCallback((name: string) => history[name] ?? NO_HISTORY, [history]);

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

  const libraryComponent = useCallback(
    (slot: SlotName) => {
      const library = state?.libraries.find((l) => l.isDefault && l.status === 'ready');
      const exportName = library && library.slots[slot];
      if (!library || !exportName) return null;
      return (modules[library.id]?.[exportName] as Parameters<typeof renderSlotComponent>[1] | undefined) ?? null;
    },
    [state, modules],
  );

  const value = useMemo<DashboardContextValue>(
    () => ({ state, error, refresh, topic, isCached, activity, feed, messageCount, historyOf, valueOf, command, renderSlot, libraryComponent }),
    [state, error, refresh, topic, isCached, activity, feed, messageCount, historyOf, valueOf, command, renderSlot, libraryComponent],
  );

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}
