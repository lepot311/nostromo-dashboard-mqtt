export type WidgetType = 'light' | 'switch' | 'plug' | 'climate' | 'contact' | 'motion' | 'active' | 'sensor' | 'raw';
export type SystemId = 'power' | 'climate' | 'lighting' | 'security' | 'other';
export type SlotName = 'Shell' | 'Switch' | 'Meter' | 'Progress' | 'StatTile' | 'StatusPlate';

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
  detectedType: WidgetType;
  type: WidgetType;
  system: SystemId;
}

export interface GroupInfo {
  id: number;
  name: string;
  collapsed: boolean;
  topics: string[];
}

export interface ViewInfo {
  id: number;
  name: string;
  groups: GroupInfo[];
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
