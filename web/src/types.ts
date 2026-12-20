export type WidgetType = 'light' | 'switch' | 'plug' | 'climate' | 'contact' | 'motion' | 'active' | 'sensor' | 'raw';
export type SystemId = 'power' | 'climate' | 'lighting' | 'security' | 'other';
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
  raw: 'RAW',
};

export interface TopicInfo {
  topic: string;
  payload: string | null;
  value: unknown;
  lastSeen: number | null;
  count: number;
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
  system: SystemId;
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
  systems: SystemId[];
  slotNames: SlotName[];
}

export const SYSTEM_LABELS: Record<SystemId, string> = {
  power: 'POWER',
  climate: 'CLIMATE',
  lighting: 'LIGHTING',
  security: 'SECURITY',
  other: 'OTHER',
};
