import type { AppState, FeedMessage, HistoryRow, SlotName, Theme, TopicPosition, WidgetFrame } from './types';

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) throw new Error(data.error ?? response.statusText);
  return data;
}

export interface WidgetPatch {
  topic: string;
  enabled?: boolean;
  type?: string | null;
  system?: string | null;
  visual?: string | null;
  title?: string | null;
  commandTopic?: string | null;
  libraryId?: string | null;
}

export const api = {
  state: () => request<AppState>('GET', '/api/state'),
  updateWidget: (patch: WidgetPatch) => request('PUT', '/api/widgets', patch),
  assignLibrary: (topics: string[], libraryId: string | null) =>
    request('POST', '/api/widgets/bulk', { topics, libraryId }),
  command: (topic: string, state: 'ON' | 'OFF') => request('POST', '/api/command', { topic, state }),
  setTheme: (theme: Theme) => request('PUT', '/api/settings/theme', { theme }),
  setTopicPosition: (position: TopicPosition) => request('PUT', '/api/settings/topic-position', { position }),
  setWidgetFrame: (frame: WidgetFrame) => request('PUT', '/api/settings/widget-frame', { frame }),
  setAppTitle: (title: string) => request('PUT', '/api/settings/app-title', { title }),
  messages: () => request<FeedMessage[]>('GET', '/api/messages'),
  history: (topics: string[]) => request<Record<string, HistoryRow[]>>('POST', '/api/history', { topics }),

  createView: (name: string) => request<{ id: number }>('POST', '/api/views', { name }),
  renameView: (id: number, name: string) => request('PATCH', `/api/views/${id}`, { name }),
  deleteView: (id: number) => request('DELETE', `/api/views/${id}`),
  updateView: (id: number, patch: { name?: string; systems?: string[] }) => request('PATCH', `/api/views/${id}`, patch),
  exportConfig: () => '/api/config/export',
  importConfig: (config: unknown) =>
    request<{ systems: number; topics: number; views: number; librariesAdded: number; librariesKept: number }>(
      'POST',
      '/api/config/import',
      config,
    ),
  createSystem: (label: string) => request<{ id: string }>('POST', '/api/systems', { label }),
  renameSystem: (id: string, label: string) => request('PATCH', `/api/systems/${id}`, { label }),
  removeSystem: (id: string) => request('DELETE', `/api/systems/${id}`),
  setViewRows: (id: number, rows: string[][]) => request('PUT', `/api/views/${id}/layout`, { rows }),

  addLibrary: (url: string, name?: string) => request('POST', '/api/libraries', { url, name }),
  updateLibrary: (id: string, patch: { name?: string; isDefault?: boolean; slots?: Partial<Record<SlotName, string | null>> }) =>
    request('PATCH', `/api/libraries/${id}`, patch),
  deleteLibrary: (id: string) => request('DELETE', `/api/libraries/${id}`),
};
