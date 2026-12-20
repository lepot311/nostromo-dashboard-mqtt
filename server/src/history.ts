import type Database from 'better-sqlite3';

/** How far back charts reach. */
export const HISTORY_WINDOW_MS = 12 * 60 * 60 * 1000;
/** Most points returned to a chart for each topic. Longer windows are thinned to this. */
export const HISTORY_POINTS = 200;
/** Readings older than this are pruned. */
export const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const FLUSH_INTERVAL_MS = 1000;
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const MAX_PENDING = 5000;

export const SAMPLES_SCHEMA = `
  CREATE TABLE IF NOT EXISTS samples (
    topic TEXT NOT NULL,
    t INTEGER NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (topic, t)
  );
  CREATE INDEX IF NOT EXISTS samples_t ON samples (t);
`;

export interface HistoryRow {
  t: number;
  [field: string]: number;
}

interface PendingSample {
  topic: string;
  t: number;
  data: string;
}

/** Numeric readings per topic, written in batches and pruned by age. */
export class HistoryStore {
  private pending: PendingSample[] = [];
  private timers: NodeJS.Timeout[] = [];
  private readonly insert: Database.Statement<[string, number, string]>;
  private readonly select: Database.Statement<[string, number], { t: number; data: string }>;
  private readonly prune: Database.Statement<[number]>;

  constructor(private readonly db: Database.Database) {
    this.insert = db.prepare('INSERT OR REPLACE INTO samples (topic, t, data) VALUES (?, ?, ?)');
    this.select = db.prepare('SELECT t, data FROM samples WHERE topic = ? AND t >= ? ORDER BY t ASC');
    this.prune = db.prepare('DELETE FROM samples WHERE t < ?');
  }

  record(topic: string, t: number, sample: Record<string, number>): void {
    this.pending.push({ topic, t, data: JSON.stringify(sample) });
    if (this.pending.length >= MAX_PENDING) this.flush();
  }

  /** Writes queued readings in one transaction. */
  flush(): void {
    if (this.pending.length === 0) return;
    const batch = this.pending;
    this.pending = [];
    this.db.transaction(() => {
      for (const row of batch) this.insert.run(row.topic, row.t, row.data);
    })();
  }

  /** Readings from the last window per topic, oldest first, thinned to at most HISTORY_POINTS. */
  read(topics: string[]): Record<string, HistoryRow[]> {
    const since = Date.now() - HISTORY_WINDOW_MS;
    return Object.fromEntries(
      topics.map((topic) => {
        const rows = this.select.all(topic, since).map((row) => ({ t: row.t, ...(JSON.parse(row.data) as Record<string, number>) }));
        return [topic, thin(rows, HISTORY_POINTS)];
      }),
    );
  }

  /** Deletes readings older than the cutoff. Returns the number of rows removed. */
  pruneBefore(cutoff: number): number {
    const removed = this.prune.run(cutoff).changes;
    if (removed > 0) this.db.exec('PRAGMA incremental_vacuum');
    return removed;
  }

  start(): void {
    this.timers.push(setInterval(() => this.flush(), FLUSH_INTERVAL_MS));
    const pruneOld = () => this.pruneBefore(Date.now() - RETENTION_MS);
    pruneOld();
    this.timers.push(setInterval(pruneOld, PRUNE_INTERVAL_MS));
  }

  stop(): void {
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
    this.flush();
  }
}

/**
 * Thins readings to at most `points`, keeping the first and last reading of each slice of time, so a
 * state change still shows as a step. Shorter lists pass through unchanged.
 */
export function thin(rows: HistoryRow[], points: number): HistoryRow[] {
  if (rows.length <= points) return rows;
  const slices = Math.floor(points / 2);
  const size = Math.ceil(rows.length / slices);
  const kept: HistoryRow[] = [];
  for (let start = 0; start < rows.length; start += size) {
    const end = Math.min(start + size, rows.length) - 1;
    kept.push(rows[start]);
    if (end > start) kept.push(rows[end]);
  }
  return kept;
}
