export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

/** Numeric field from a JSON payload, or the payload itself when it is a plain number. */
export function numberOf(value: unknown, key: string): number | undefined {
  return isRecord(value) ? toNumber(value[key]) : undefined;
}

/** First numeric value of a payload: the number itself, or the first numeric field of an object. */
export function primaryNumber(value: unknown): number | undefined {
  if (!isRecord(value)) return toNumber(value);
  for (const field of Object.values(value)) {
    const n = toNumber(field);
    if (n !== undefined) return n;
  }
  return undefined;
}

export function isOn(value: unknown): boolean {
  const state = isRecord(value) ? value.state : value;
  if (typeof state === 'boolean') return state;
  return typeof state === 'string' && state.trim().toUpperCase() === 'ON';
}

/** Contact sensors report contact=true when closed. Plain payloads may say open/closed or true/false. */
export function isClosed(value: unknown): boolean | undefined {
  if (isRecord(value)) return typeof value.contact === 'boolean' ? value.contact : undefined;
  const text = String(value).trim().toLowerCase();
  if (['closed', 'true'].includes(text)) return true;
  if (['open', 'false'].includes(text)) return false;
  return undefined;
}

/** Availability from an online/offline payload: plain text, a true/false payload, an online boolean, or a state/availability word. */
export function isOnline(value: unknown): boolean | undefined {
  if (isRecord(value)) {
    if (typeof value.online === 'boolean') return value.online;
    for (const word of [value.state, value.availability]) {
      if (typeof word === 'string' && ['online', 'offline'].includes(word.trim().toLowerCase())) {
        return word.trim().toLowerCase() === 'online';
      }
    }
    return undefined;
  }
  if (typeof value === 'boolean') return value;
  const text = String(value).trim().toLowerCase();
  if (['online', 'true'].includes(text)) return true;
  if (['offline', 'false'].includes(text)) return false;
  return undefined;
}

export function isActive(value: unknown): boolean {
  if (isRecord(value)) {
    const flag = [value.occupancy, value.motion, value.presence].find((v) => typeof v === 'boolean');
    return flag === true;
  }
  return String(value).trim().toLowerCase() === 'true';
}

export function formatNumber(n: number, digits = 1): string {
  return n.toFixed(digits);
}

/** One-line preview of a payload for tables. */
export function preview(value: unknown, payload: string | null): string {
  if (value === null || value === undefined) return payload ?? '—';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}
