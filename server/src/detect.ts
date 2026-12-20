export const WIDGET_TYPES = ['light', 'switch', 'plug', 'climate', 'contact', 'motion', 'active', 'sensor', 'raw'] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

/** Systems live in the database. These are the ids a widget type starts in. */
export type SystemId = string;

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

export const DEFAULT_VISUAL: Record<WidgetType, string> = {
  light: 'timeline',
  switch: 'timeline',
  plug: 'levels',
  climate: 'area',
  contact: 'timeline',
  motion: 'timeline',
  active: 'timeline',
  sensor: 'line',
  raw: 'raw',
};

/** Every visual a topic can use. Any of them works for any topic; ones that don't fit its data fall back. */
export const ALL_VISUALS = [
  'toggle',
  'stat',
  'levels',
  'area',
  'line',
  'wave',
  'plate',
  'hex',
  'alert',
  'timeline',
  'statusline',
  'raw',
] as const;

/** Words that stand for 1 or 0 in history: on/off, true/false, open/closed, online/offline. */
const BOOLEAN_WORDS = new Map<string, number>([
  ['on', 1],
  ['off', 0],
  ['true', 1],
  ['false', 0],
  ['open', 0],
  ['closed', 1],
  ['online', 1],
  ['offline', 0],
]);

/** A field's history value: numbers as they are, booleans and on/off words as 1 or 0, anything else not kept. */
function sampleValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') return BOOLEAN_WORDS.get(value.trim().toLowerCase()) ?? null;
  return null;
}

/** Values of a payload for history charts, keyed by field. Plain values become { value }. */
export function numericSample(json: unknown, payload: string): Record<string, number> | null {
  if (isRecord(json)) {
    const fields = Object.entries(json).flatMap(([key, value]) => {
      const sample = sampleValue(value);
      return sample === null ? [] : [[key, sample] as const];
    });
    return fields.length > 0 ? (Object.fromEntries(fields) as Record<string, number>) : null;
  }
  const text = payload.trim();
  if (text === '') return null;
  const word = BOOLEAN_WORDS.get(text.toLowerCase());
  if (word !== undefined) return { value: word };
  const n = typeof json === 'number' ? json : Number(text);
  return Number.isFinite(n) ? { value: n } : null;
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
