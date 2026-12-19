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
    sort INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    view_id INTEGER NOT NULL REFERENCES views(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0,
    collapsed INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS group_widgets (
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (group_id, topic)
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// Databases created before visuals existed lack this column.
if (!db.prepare<[], { name: string }>('PRAGMA table_info(widgets)').all().some((c) => c.name === 'visual')) {
  db.exec('ALTER TABLE widgets ADD COLUMN visual TEXT');
}

// Databases created before rows existed keep each group's widgets in one row, in their saved order.
if (!db.prepare<[], { name: string }>('PRAGMA table_info(group_widgets)').all().some((c) => c.name === 'row')) {
  db.exec('ALTER TABLE group_widgets ADD COLUMN row INTEGER NOT NULL DEFAULT 0');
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
}

export interface GroupRow {
  id: number;
  view_id: number;
  name: string;
  sort: number;
  collapsed: number;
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
  groups: db.prepare<[], GroupRow>('SELECT * FROM groups ORDER BY sort, id'),
  group: db.prepare<[number], GroupRow>('SELECT * FROM groups WHERE id = ?'),
  groupWidgets: db.prepare<[], { group_id: number; topic: string; row: number }>(
    'SELECT group_id, topic, row FROM group_widgets ORDER BY group_id, row, sort',
  ),
  nextViewSort: db.prepare<[], { next: number }>('SELECT COALESCE(MAX(sort), 0) + 1 AS next FROM views'),
  nextGroupSort: db.prepare<[number], { next: number }>(
    'SELECT COALESCE(MAX(sort), 0) + 1 AS next FROM groups WHERE view_id = ?',
  ),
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

export const history = new HistoryStore(db);
