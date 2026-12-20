import { ALL_VISUALS, WIDGET_TYPES } from './detect';
import { bus } from './bus';
import { db, libraryQueries, systemQueries, viewQueries, widgetQueries } from './db';
import { createLibrary, libraryBuild, SLOT_NAMES, type SlotName } from './libraries';
import { readSetting, readText, THEMES, TOPIC_POSITIONS, WIDGET_FRAMES, writeSetting } from './settings';

/** The customizations a dashboard keeps, as a file. MQTT credentials come from environment variables and are not included. */
export interface ConfigFile {
  format: 'dashboard-config';
  version: 1;
  exportedAt: string;
  settings: { theme: string; topicPosition: string; widgetFrame: string; appTitle: string };
  systems: { id: string; label: string; sort: number }[];
  libraries: { sourceUrl: string; name: string; slots: Partial<Record<SlotName, string>>; isDefault: boolean }[];
  topics: {
    topic: string;
    enabled: boolean;
    type: string | null;
    system: string | null;
    title: string | null;
    commandTopic: string | null;
    visual: string | null;
    /** The source URL of the library this widget uses, since library ids differ between machines. */
    library: string | null;
  }[];
  views: { name: string; sort: number; systems: string[]; layout: { topic: string; row: number; sort: number }[] }[];
}

export function buildConfig(): ConfigFile {
  const libraries = libraryQueries.all.all();
  const urlOf = new Map(libraries.map((library) => [library.id, library.source_url]));
  const layouts = viewQueries.layouts.all();
  return {
    format: 'dashboard-config',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: {
      theme: readSetting('theme', THEMES, 'station'),
      topicPosition: readSetting('topicPosition', TOPIC_POSITIONS, 'top'),
      widgetFrame: readSetting('widgetFrame', WIDGET_FRAMES, 'framed'),
      appTitle: readText('appTitle', 'STATION'),
    },
    systems: systemQueries.all.all().map(({ id, label, sort }) => ({ id, label, sort })),
    libraries: libraries.map((library) => ({
      sourceUrl: library.source_url,
      name: library.name,
      slots: JSON.parse(library.slots) as Partial<Record<SlotName, string>>,
      isDefault: library.is_default === 1,
    })),
    topics: widgetQueries.all.all().map((widget) => ({
      topic: widget.topic,
      enabled: widget.enabled === 1,
      type: widget.type,
      system: widget.system,
      title: widget.title,
      commandTopic: widget.command_topic,
      visual: widget.visual,
      library: widget.library_id ? (urlOf.get(widget.library_id) ?? null) : null,
    })),
    views: viewQueries.views.all().map((view) => ({
      name: view.name,
      sort: view.sort,
      systems: JSON.parse(view.systems) as string[],
      layout: layouts
        .filter((entry) => entry.view_id === view.id)
        .map(({ topic, row, sort }) => ({ topic, row, sort })),
    })),
  };
}

export interface ImportSummary {
  systems: number;
  topics: number;
  views: number;
  librariesAdded: number;
  librariesKept: number;
}

/** Checks the file's shape before anything is written. Throws with a message naming the first problem. */
export function parseConfig(value: unknown): ConfigFile {
  const file = value as Partial<ConfigFile> | null;
  if (!file || file.format !== 'dashboard-config' || file.version !== 1) {
    throw new Error('Not a dashboard configuration file (version 1)');
  }
  for (const key of ['systems', 'libraries', 'topics', 'views'] as const) {
    if (!Array.isArray(file[key])) throw new Error(`"${key}" must be a list`);
  }
  for (const library of file.libraries!) {
    if (typeof library.sourceUrl !== 'string' || !library.sourceUrl.startsWith('https://')) {
      throw new Error('Every library needs an https source URL');
    }
  }
  for (const topic of file.topics!) {
    if (typeof topic.topic !== 'string' || !topic.topic) throw new Error('Every widget needs a topic');
  }
  for (const view of file.views!) {
    if (typeof view.name !== 'string' || !view.name.trim()) throw new Error('Every view needs a name');
  }
  return file as ConfigFile;
}

/**
 * Replaces the dashboard's settings, systems, widgets and views with the file's. Libraries in the file are
 * added (fetched and built again from their URLs); libraries already here are kept.
 */
export async function importConfig(value: unknown): Promise<ImportSummary> {
  const config = parseConfig(value);

  // Libraries first, since widgets point at them by id. Builds run in the background; their slots and
  // default are applied once each one is ready.
  const libraryIds = new Map<string, string>();
  let librariesAdded = 0;
  for (const library of config.libraries) {
    const existing = libraryQueries.all.all().find((row) => row.source_url === library.sourceUrl);
    const id = existing?.id ?? createLibrary(library.sourceUrl, library.name).id;
    if (!existing) librariesAdded += 1;
    libraryIds.set(library.sourceUrl, id);
    void applyLibraryChoices(id, library.slots, library.isDefault);
  }

  const systemIds = new Set(config.systems.map((system) => system.id));
  const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | null =>
    allowed.includes(value as T) ? (value as T) : null;

  db.transaction(() => {
    writeSetting('theme', pick(config.settings.theme, THEMES) ?? 'station');
    writeSetting('topicPosition', pick(config.settings.topicPosition, TOPIC_POSITIONS) ?? 'top');
    writeSetting('widgetFrame', pick(config.settings.widgetFrame, WIDGET_FRAMES) ?? 'framed');
    if (typeof config.settings.appTitle === 'string' && config.settings.appTitle.length <= 40) {
      writeSetting('appTitle', config.settings.appTitle);
    }

    db.prepare('DELETE FROM systems').run();
    const insertSystem = db.prepare('INSERT INTO systems (id, label, sort) VALUES (?, ?, ?)');
    for (const system of config.systems) insertSystem.run(system.id, system.label, system.sort);

    db.prepare('DELETE FROM widgets').run();
    for (const topic of config.topics) {
      const system = topic.system && systemIds.has(topic.system) ? topic.system : null;
      widgetQueries.upsert.run({
        topic: topic.topic,
        enabled: topic.enabled ? 1 : 0,
        type: pick(topic.type, WIDGET_TYPES),
        system,
        title: topic.title ?? null,
        command_topic: topic.commandTopic ?? null,
        library_id: topic.library ? (libraryIds.get(topic.library) ?? null) : null,
        visual: pick(topic.visual, ALL_VISUALS),
      });
    }

    db.prepare('DELETE FROM views').run();
    const insertView = db.prepare<[string, number, string]>('INSERT INTO views (name, sort, systems) VALUES (?, ?, ?)');
    const insertLayout = db.prepare<[number, string, number, number]>(
      'INSERT INTO view_widgets (view_id, topic, row, sort) VALUES (?, ?, ?, ?)',
    );
    for (const view of config.views) {
      const systems = view.systems.filter((system) => systemIds.has(system));
      const viewId = Number(insertView.run(view.name.trim(), view.sort, JSON.stringify(systems)).lastInsertRowid);
      for (const entry of view.layout) insertLayout.run(viewId, entry.topic, entry.row, entry.sort);
    }
  })();

  bus.emit('changed');
  return {
    systems: config.systems.length,
    topics: config.topics.length,
    views: config.views.length,
    librariesAdded,
    librariesKept: config.libraries.length - librariesAdded,
  };
}

/** Waits for a library to finish building, then sets the slots and default the file asked for. */
async function applyLibraryChoices(id: string, slots: Partial<Record<SlotName, string>>, isDefault: boolean): Promise<void> {
  await libraryBuild(id);
  const row = libraryQueries.get.get(id);
  if (!row || row.status !== 'ready') return;
  const exports = JSON.parse(row.exports) as string[];
  const chosen: Partial<Record<SlotName, string>> = {};
  for (const slot of SLOT_NAMES) {
    const exported = slots[slot];
    if (exported && exports.includes(exported)) chosen[slot] = exported;
  }
  db.prepare('UPDATE libraries SET slots = ? WHERE id = ?').run(JSON.stringify(chosen), id);
  if (isDefault) {
    db.transaction(() => {
      libraryQueries.clearDefault.run();
      db.prepare('UPDATE libraries SET is_default = 1 WHERE id = ?').run(id);
    })();
  }
  bus.emit('changed');
}
