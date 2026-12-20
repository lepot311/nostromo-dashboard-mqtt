import { bus } from './bus';
import { db } from './db';

export const THEMES = ['station', 'nostromo', 'eva'] as const;

export const TOPIC_POSITIONS = ['top', 'bottom'] as const;
export const WIDGET_FRAMES = ['framed', 'frameless'] as const;

/** A server-wide setting, falling back when unset or not one of the allowed values. */
export function readSetting<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const row = db.prepare<[string], { value: string }>('SELECT value FROM settings WHERE key = ?').get(key);
  return row && (allowed as readonly string[]).includes(row.value) ? (row.value as T) : fallback;
}

/** A server-wide text setting, falling back when unset or blank. */
export function readText(key: string, fallback: string): string {
  const row = db.prepare<[string], { value: string }>('SELECT value FROM settings WHERE key = ?').get(key);
  return row?.value.trim() ? row.value : fallback;
}

export function writeSetting(key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
  bus.emit('changed');
}
