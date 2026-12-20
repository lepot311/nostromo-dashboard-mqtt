import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { HISTORY_POINTS, HISTORY_WINDOW_MS, HistoryStore, SAMPLES_SCHEMA, thin } from '../src/history';

describe('HistoryStore', () => {
  let store: HistoryStore;

  beforeEach(() => {
    const db = new Database(':memory:');
    db.exec(SAMPLES_SCHEMA);
    store = new HistoryStore(db);
  });

  it('returns readings oldest first, with their fields', () => {
    const now = Date.now();
    store.record('climate', now - 2000, { temperature: 20 });
    store.record('climate', now - 1000, { temperature: 21, humidity: 40 });
    store.flush();
    expect(store.read(['climate'])).toEqual({
      climate: [
        { t: now - 2000, temperature: 20 },
        { t: now - 1000, temperature: 21, humidity: 40 },
      ],
    });
  });

  it('keeps unflushed readings out of reads until flushed', () => {
    store.record('climate', Date.now(), { temperature: 20 });
    expect(store.read(['climate']).climate).toEqual([]);
    store.flush();
    expect(store.read(['climate']).climate).toHaveLength(1);
  });

  it('leaves out readings older than the window', () => {
    const now = Date.now();
    store.record('sensor', now - HISTORY_WINDOW_MS - 1000, { value: 1 });
    store.record('sensor', now - 1000, { value: 2 });
    store.flush();
    expect(store.read(['sensor']).sensor).toEqual([{ t: now - 1000, value: 2 }]);
  });

  it('thins a long window to at most HISTORY_POINTS, keeping its ends', () => {
    const now = Date.now();
    const count = HISTORY_POINTS * 3;
    for (let i = 0; i < count; i++) store.record('sensor', now - HISTORY_WINDOW_MS + 1000 + i, { value: i });
    store.flush();
    const rows = store.read(['sensor']).sensor;
    expect(rows.length).toBeLessThanOrEqual(HISTORY_POINTS);
    expect(rows[0].value).toBe(0);
    expect(rows[rows.length - 1].value).toBe(count - 1);
  });

  it('thin passes short lists through unchanged', () => {
    const rows = [{ t: 1, value: 1 }, { t: 2, value: 2 }];
    expect(thin(rows, 10)).toBe(rows);
  });

  it('prunes readings older than the cutoff and keeps the rest', () => {
    const now = Date.now();
    store.record('sensor', 100, { value: 1 });
    store.record('sensor', 200, { value: 2 });
    store.record('sensor', now, { value: 3 });
    store.flush();
    expect(store.pruneBefore(250)).toBe(2);
    expect(store.read(['sensor']).sensor).toEqual([{ t: now, value: 3 }]);
  });
});
