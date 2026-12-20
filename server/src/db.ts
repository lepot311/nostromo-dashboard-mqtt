import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config';
import { HistoryStore, SAMPLES_SCHEMA } from './history';

mkdirSync(config.dataDir, { recursive: true });

export const db = new Database(join(config.dataDir, 'dashboard.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Pruned history leaves free pages; incremental vacuum returns them to the filesystem.
if (db.pragma('auto_vacuum', { simple: true }) !== 2) {
  db.pragma('auto_vacuum = INCREMENTAL');
  db.exec('VACUUM');
}

db.exec(SAMPLES_SCHEMA);

db.exec(`
  CREATE TABLE IF NOT EXISTS libraries (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    source_url TEXT NOT NULL,
    kind TEXT NOT NULL,
    status TEXT NOT NULL,
    error TEXT,
    exports TEXT NOT NULL DEFAULT '[]',
    slots TEXT NOT NULL DEFAULT '{}',
    is_default INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  -- One row per MQTT topic that has been enabled as a widget. NULL overrides mean "auto".
  CREATE TABLE IF NOT EXISTS widgets (
    topic TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    type TEXT,
    system TEXT,
    title TEXT,
    command_topic TEXT,
    library_id TEXT REFERENCES libraries(id) ON DELETE SET NULL,
    visual TEXT
  );

  CREATE TABLE IF NOT EXISTS views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0,
    systems TEXT NOT NULL DEFAULT '[]'
  );

  -- A view's saved layout: rows of widgets. Which widgets a view shows comes from their systems.
  CREATE TABLE IF NOT EXISTS view_widgets (
    view_id INTEGER NOT NULL REFERENCES views(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    row INTEGER NOT NULL DEFAULT 0,
    sort INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (view_id, topic)
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS systems (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
  );

  -- The latest payload of each topic, kept across restarts. Used until the topic publishes again.
  CREATE TABLE IF NOT EXISTS last_values (
    topic TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    t INTEGER NOT NULL
  );
`);

// The systems a fresh database starts with. Editable in Settings afterwards.
if (db.prepare<[], { count: number }>('SELECT COUNT(*) AS count FROM systems').get()?.count === 0) {
  const seed = db.prepare('INSERT INTO systems (id, label, sort) VALUES (?, ?, ?)');
  [['security', 'SECURITY'], ['lighting', 'LIGHTING'], ['power', 'POWER'], ['climate', 'CLIMATE'], ['other', 'OTHER']].forEach(
    ([id, label], sort) => seed.run(id, label, sort + 1),
  );
}

// Databases created before visuals existed lack this column.
if (!db.prepare<[], { name: string }>('PRAGMA table_info(widgets)').all().some((c) => c.name === 'visual')) {
  db.exec('ALTER TABLE widgets ADD COLUMN visual TEXT');
}

// Databases created before views had systems.
if (!db.prepare<[], { name: string }>('PRAGMA table_info(views)').all().some((c) => c.name === 'systems')) {
  db.exec("ALTER TABLE views ADD COLUMN systems TEXT NOT NULL DEFAULT '[]'");
}

// Views used to hold groups. Each view keeps its rows, with its groups' rows stacked in group order,
// and a view named after a system takes that system.
if (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'groups'").get()) {
  db.transaction(() => {
    const members = db
      .prepare<[], { view_id: number; group_id: number; topic: string; row: number; wsort: number }>(
        `SELECT g.view_id, g.id AS group_id, gw.topic, gw.row, gw.sort AS wsort
         FROM group_widgets gw JOIN groups g ON g.id = gw.group_id
         ORDER BY g.view_id, g.sort, g.id, gw.row, gw.sort`,
      )
      .all();
    const insert = db.prepare('INSERT OR REPLACE INTO view_widgets (view_id, topic, row, sort) VALUES (?, ?, ?, ?)');
    const offset = new Map<number, number>();
    let group = -1;
    let groupRows = 0;
    let view = -1;
    for (const m of members) {
      if (m.group_id !== group) {
        if (view !== -1) offset.set(view, (offset.get(view) ?? 0) + groupRows);
        group = m.group_id;
        view = m.view_id;
        groupRows = 0;
      }
      groupRows = Math.max(groupRows, m.row + 1);
      insert.run(m.view_id, m.topic, (offset.get(m.view_id) ?? 0) + m.row, m.wsort);
    }
    db.exec('DROP TABLE group_widgets');
    db.exec('DROP TABLE groups');
    db.exec("UPDATE views SET systems = json_array(lower(name)) WHERE lower(name) IN ('security', 'lighting', 'power', 'climate', 'other')");
  })();
}

export interface WidgetRow {
  topic: string;
  enabled: number;
  type: string | null;
  system: string | null;
  title: string | null;
  command_topic: string | null;
  library_id: string | null;
  visual: string | null;
}

export interface LibraryRow {
  id: string;
  name: string;
  source_url: string;
  kind: string;
  status: string;
  error: string | null;
  exports: string;
  slots: string;
  is_default: number;
  version: number;
  created_at: string;
}

export interface ViewRow {
  id: number;
  name: string;
  sort: number;
  systems: string;
}

export const widgetQueries = {
  all: db.prepare<[], WidgetRow>('SELECT * FROM widgets'),
  get: db.prepare<[string], WidgetRow>('SELECT * FROM widgets WHERE topic = ?'),
  upsert: db.prepare(`
    INSERT INTO widgets (topic, enabled, type, system, title, command_topic, library_id, visual)
    VALUES (@topic, @enabled, @type, @system, @title, @command_topic, @library_id, @visual)
    ON CONFLICT(topic) DO UPDATE SET
      enabled = excluded.enabled, type = excluded.type, system = excluded.system,
      title = excluded.title, command_topic = excluded.command_topic, library_id = excluded.library_id,
      visual = excluded.visual
  `),
  clearLibrary: db.prepare('UPDATE widgets SET library_id = NULL WHERE library_id = ?'),
};

export const viewQueries = {
  views: db.prepare<[], ViewRow>('SELECT * FROM views ORDER BY sort, id'),
  view: db.prepare<[number], ViewRow>('SELECT * FROM views WHERE id = ?'),
  layouts: db.prepare<[], { view_id: number; topic: string; row: number; sort: number }>(
    'SELECT view_id, topic, row, sort FROM view_widgets ORDER BY view_id, row, sort',
  ),
  nextViewSort: db.prepare<[], { next: number }>('SELECT COALESCE(MAX(sort), 0) + 1 AS next FROM views'),
};

export interface SystemRow {
  id: string;
  label: string;
  sort: number;
}

export const systemQueries = {
  all: db.prepare<[], SystemRow>('SELECT * FROM systems ORDER BY sort, id'),
  get: db.prepare<[string], SystemRow>('SELECT * FROM systems WHERE id = ?'),
  insert: db.prepare<[string, string, number]>('INSERT INTO systems (id, label, sort) VALUES (?, ?, ?)'),
  rename: db.prepare<[string, string]>('UPDATE systems SET label = ? WHERE id = ?'),
  remove: db.prepare<[string]>('DELETE FROM systems WHERE id = ?'),
  nextSort: db.prepare<[], { next: number }>('SELECT COALESCE(MAX(sort), 0) + 1 AS next FROM systems'),
};

export const libraryQueries = {
  all: db.prepare<[], LibraryRow>('SELECT * FROM libraries ORDER BY created_at, id'),
  get: db.prepare<[string], LibraryRow>('SELECT * FROM libraries WHERE id = ?'),
  insert: db.prepare(`
    INSERT INTO libraries (id, name, source_url, kind, status, created_at)
    VALUES (@id, @name, @source_url, @kind, 'building', @created_at)
  `),
  finish: db.prepare(`
    UPDATE libraries SET status = @status, error = @error, exports = @exports, slots = @slots,
      version = @version WHERE id = @id
  `),
  delete: db.prepare('DELETE FROM libraries WHERE id = ?'),
  clearDefault: db.prepare('UPDATE libraries SET is_default = 0'),
};

export const lastValueQueries = {
  all: db.prepare<[], { topic: string; payload: string; t: number }>('SELECT topic, payload, t FROM last_values'),
  upsert: db.prepare<[string, string, number]>(
    'INSERT INTO last_values (topic, payload, t) VALUES (?, ?, ?) ON CONFLICT(topic) DO UPDATE SET payload = excluded.payload, t = excluded.t',
  ),
};

export const history = new HistoryStore(db);
