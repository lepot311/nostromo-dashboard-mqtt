export const WIDGET_TYPES = ['light', 'switch', 'plug', 'climate', 'contact', 'motion', 'active', 'sensor', 'raw'] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

export const SYSTEMS = ['power', 'climate', 'lighting', 'security', 'other'] as const;
export type SystemId = (typeof SYSTEMS)[number];

const SYSTEM_OF: Record<WidgetType, SystemId> = {
  light: 'lighting',
  switch: 'other',
  active: 'other',
  plug: 'power',
  climate: 'climate',
  contact: 'security',
  motion: 'security',
  sensor: 'other',
  raw: 'other',
};

export function systemFor(type: WidgetType): SystemId {
  return SYSTEM_OF[type];
}

/** Visual variants each widget type can use. The first entry is never a default; see DEFAULT_VISUAL. */
export const VISUAL_OPTIONS: Record<WidgetType, readonly string[]> = {
  light: ['toggle'],
  switch: ['toggle'],
  plug: ['levels', 'stat'],
  climate: ['area', 'stat'],
  contact: ['plate', 'hex', 'alert'],
  motion: ['hex', 'plate', 'alert'],
  active: ['plate', 'alert'],
  sensor: ['line', 'area', 'wave', 'stat'],
  raw: ['raw'],
};

export const DEFAULT_VISUAL: Record<WidgetType, string> = {
  light: 'toggle',
  switch: 'toggle',
  plug: 'levels',
  climate: 'area',
  contact: 'plate',
  motion: 'hex',
  active: 'plate',
  sensor: 'line',
  raw: 'raw',
};

export const ALL_VISUALS: string[] = [...new Set(Object.values(VISUAL_OPTIONS).flat())];

/** Numeric fields of a payload, for history charts. Plain numbers become { value }. */
export function numericSample(json: unknown, payload: string): Record<string, number> | null {
  if (isRecord(json)) {
    const fields = Object.entries(json).filter(([, v]) => typeof v === 'number' && Number.isFinite(v));
    return fields.length > 0 ? (Object.fromEntries(fields) as Record<string, number>) : null;
  }
  const text = payload.trim();
  const n = typeof json === 'number' ? json : Number(text);
  return text !== '' && Number.isFinite(n) ? { value: n } : null;
}

const AVAILABILITY_WORDS = ['online', 'offline'];

function isAvailabilityWord(value: unknown): boolean {
  return typeof value === 'string' && AVAILABILITY_WORDS.includes(value.trim().toLowerCase());
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parsePayload(payload: string): unknown {
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

/** Infers a widget type from a topic's latest payload. JSON payloads (zigbee2mqtt style) are checked by key. */
export function detectType(topic: string, payload: string, json: unknown = parsePayload(payload)): WidgetType {
  if (isRecord(json)) {
    const has = (key: string) => key in json;
    if (typeof json.contact === 'boolean') return 'contact';
    if (typeof json.online === 'boolean' || isAvailabilityWord(json.state) || isAvailabilityWord(json.availability)) {
      return 'active';
    }
    if (typeof json.occupancy === 'boolean' || typeof json.motion === 'boolean' || typeof json.presence === 'boolean') {
      return 'motion';
    }
    if (has('temperature') || has('humidity')) return 'climate';
    if ((has('power') || has('energy') || has('current') || has('voltage')) && has('state')) return 'plug';
    if (has('state') && (has('brightness') || has('color_temp'))) return 'light';
    if (has('state')) return 'switch';
    return 'raw';
  }

  const text = payload.trim().toLowerCase();
  const lowerTopic = topic.toLowerCase();
  if (AVAILABILITY_WORDS.includes(text)) return 'active';
  if (text === 'on' || text === 'off') return 'switch';
  if (['open', 'closed', 'true', 'false'].includes(text) && /door|window|contact/.test(lowerTopic)) return 'contact';
  if (text !== '' && !Number.isNaN(Number(text))) {
    return /temp|humid/.test(lowerTopic) ? 'climate' : 'sensor';
  }
  return 'raw';
}

/** Builds the publish payload for an ON/OFF command, matching the shape of the device's last state. */
export function commandPayload(json: unknown, state: 'ON' | 'OFF'): string {
  return isRecord(json) && 'state' in json ? JSON.stringify({ state }) : state;
}
