export type WidgetType = 'light' | 'switch' | 'plug' | 'climate' | 'contact' | 'motion' | 'active' | 'sensor' | 'raw';
/** A system's id, as stored in the database. */
export type SystemId = string;

export interface SystemInfo {
  id: SystemId;
  label: string;
  sort: number;
}
export type SlotName =
  | 'Shell'
  | 'Switch'
  | 'Meter'
  | 'Progress'
  | 'StatTile'
  | 'StatusPlate'
  | 'LineChart'
  | 'AreaChart'
  | 'LevelBars'
  | 'Waveform'
  | 'HexField'
  | 'AlertFlash'
  | 'Flow';

/** One MQTT message from the server's recent feed. */
export interface FeedMessage {
  topic: string;
  payload: string;
  t: number;
}

export interface HistoryRow {
  t: number;
  [field: string]: number;
}

export type Theme = 'station' | 'nostromo' | 'eva';
export type TopicPosition = 'top' | 'bottom';
export type WidgetFrame = 'framed' | 'frameless';

export const THEME_LABELS: Record<Theme, string> = {
  station: '80s STATION',
  nostromo: '1979 NOSTROMO',
  eva: 'EVA',
};

export const VISUAL_LABELS: Record<string, string> = {
  toggle: 'TOGGLE',
  stat: 'READOUT',
  levels: 'LEVEL BARS',
  area: 'AREA CHART',
  line: 'LINE CHART',
  wave: 'WAVEFORM',
  plate: 'STATUS PLATE',
  hex: 'HEX FIELD',
  alert: 'ALERT FLASH',
  timeline: 'TIMELINE',
  statusline: 'STATUSLINE',
  raw: 'RAW',
};

export interface TopicInfo {
  topic: string;
  payload: string | null;
  value: unknown;
  lastSeen: number | null;
  count: number;
  /** The value is the last one saved before a server restart, not one received since. */
  cached: boolean;
  enabled: boolean;
  title: string | null;
  commandTopic: string | null;
  libraryId: string | null;
  overrideType: WidgetType | null;
  overrideSystem: SystemId | null;
  overrideVisual: string | null;
  visual: string;
  detectedType: WidgetType;
  type: WidgetType;
  /** Null when the widget's type has no system that still exists. */
  system: SystemId | null;
}

export interface ViewInfo {
  id: number;
  name: string;
  /** The systems whose widgets this view shows. */
  systems: SystemId[];
  /** Widgets shown in this view, in layout order: each inner array is one row, left to right. */
  rows: string[][];
  /** Every widget shown in this view, flattened from rows. */
  topics: string[];
}

export interface LibraryInfo {
  id: string;
  name: string;
  sourceUrl: string;
  kind: 'registry' | 'github';
  status: 'building' | 'ready' | 'error';
  error: string | null;
  exports: string[];
  slots: Partial<Record<SlotName, string>>;
  isDefault: boolean;
  version: number;
}

export interface AppState {
  /** Identifies the frontend build the server is serving. */
  build: string;
  mqtt: { connected: boolean; error: string | null };
  topics: TopicInfo[];
  views: ViewInfo[];
  libraries: LibraryInfo[];
  widgetTypes: WidgetType[];
  allVisuals: string[];
  theme: Theme;
  topicPosition: TopicPosition;
  widgetFrame: WidgetFrame;
  appTitle: string;
  defaultVisuals: Record<WidgetType, string>;
  systems: SystemInfo[];
  slotNames: SlotName[];
}

