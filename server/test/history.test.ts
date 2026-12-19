import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { HISTORY_LIMIT, HistoryStore, SAMPLES_SCHEMA } from '../src/history';

describe('HistoryStore', () => {
  let store: HistoryStore;

  beforeEach(() => {
    const db = new Database(':memory:');
    db.exec(SAMPLES_SCHEMA);
    store = new HistoryStore(db);
  });

  it('returns readings oldest first, with their fields', () => {
    store.record('climate', 1000, { temperature: 20 });
    store.record('climate', 2000, { temperature: 21, humidity: 40 });
    store.flush();
    expect(store.read(['climate'])).toEqual({
      climate: [
        { t: 1000, temperature: 20 },
        { t: 2000, temperature: 21, humidity: 40 },
      ],
    });
  });

  it('keeps unflushed readings out of reads until flushed', () => {
    store.record('climate', 1000, { temperature: 20 });
    expect(store.read(['climate']).climate).toEqual([]);
    store.flush();
    expect(store.read(['climate']).climate).toHaveLength(1);
  });

  it('returns at most HISTORY_LIMIT of the newest readings', () => {
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) store.record('sensor', i, { value: i });
    store.flush();
    const rows = store.read(['sensor']).sensor;
    expect(rows).toHaveLength(HISTORY_LIMIT);
    expect(rows[rows.length - 1].t).toBe(HISTORY_LIMIT + 4);
  });

  it('prunes readings older than the cutoff and keeps the rest', () => {
    store.record('sensor', 100, { value: 1 });
    store.record('sensor', 200, { value: 2 });
    store.record('sensor', 300, { value: 3 });
    store.flush();
    expect(store.pruneBefore(250)).toBe(2);
    expect(store.read(['sensor']).sensor).toEqual([{ t: 300, value: 3 }]);
  });
});
