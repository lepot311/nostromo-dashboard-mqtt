import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { bus } from './bus';
import { config } from './config';
import {
  db,
  history,
  libraryQueries,
  systemQueries,
  viewQueries,
  widgetQueries,
  type LibraryRow,
  type WidgetRow,
} from './db';
import {
  ALL_VISUALS,
  commandPayload,
  DEFAULT_VISUAL,
  detectType,
  systemFor,
  WIDGET_TYPES,
  type SystemId,
  type WidgetType,
} from './detect';
import { createLibrary, deleteLibrary, libraryDistFile, SLOT_NAMES, type SlotName } from './libraries';
import { mqttService } from './mqtt';
import { buildConfig, importConfig } from './transfer';
import { readSetting, readText, THEMES, TOPIC_POSITIONS, WIDGET_FRAMES, writeSetting } from './settings';

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const badRequest = (message: string) => new HttpError(400, message);

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw badRequest(`${field} is required`);
  return value.trim();
}

function optionalChoice<T extends string>(value: unknown, allowed: readonly T[], field: string): T | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (!allowed.includes(value as T)) throw badRequest(`${field} must be one of ${allowed.join(', ')}`);
  return value as T;
}

function libraryId(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !libraryQueries.get.get(value)) throw badRequest('Unknown libraryId');
  return value;
}

/** Whether an id names a system in the database. */
function isSystem(id: string | null | undefined): id is SystemId {
  return !!id && !!systemQueries.get.get(id);
}

/** A widget's system: its override if that exists, else its type's default, else none. */
function effectiveSystem(type: WidgetType, override: string | null): SystemId | null {
  if (isSystem(override)) return override;
  const fallback = systemFor(type);
  return isSystem(fallback) ? fallback : null;
}

/** Validates a system override from a request: null or '' clears it. */
function systemChoice(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (!isSystem(value as string)) throw badRequest('Unknown system');
  return value as string;
}

/** A label's id: lowercase words joined by dashes, made unique. */
function systemIdFor(label: string): string {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'system';
  let id = base;
  for (let n = 2; isSystem(id); n++) id = `${base}-${n}`;
  return id;
}

/** Effective type and system: the user's override if set, otherwise detected from the latest payload. */
function resolveWidget(topic: string, row: WidgetRow | undefined) {
  const latest = mqttService.topics.get(topic);
  const detected: WidgetType = latest ? detectType(topic, latest.payload, latest.json) : 'raw';
  const type = (row?.type as WidgetType | null) ?? detected;
  const system = effectiveSystem(type, row?.system ?? null);
  return { detectedType: detected, type, system, visual: effectiveVisual(type, row?.visual ?? null) };
}

/** The user's visual if it suits the widget's type, otherwise the type's default. */
function effectiveVisual(type: WidgetType, visual: string | null): string {
  return visual && (ALL_VISUALS as readonly string[]).includes(visual) ? visual : DEFAULT_VISUAL[type];
}

function serializeLibrary(row: LibraryRow) {
  return {
    id: row.id,
    name: row.name,
    sourceUrl: row.source_url,
    kind: row.kind,
    status: row.status,
    error: row.error,
    exports: JSON.parse(row.exports) as string[],
    slots: JSON.parse(row.slots) as Partial<Record<SlotName, string>>,
    isDefault: row.is_default === 1,
    version: row.version,
  };
}



/**
 * Identifies the frontend this server is serving. Each build gives its page new asset names, so the hash of
 * the page changes with the build; open browsers compare it to decide when to reload.
 */
const BUILD_ID = (() => {
  try {
    return createHash('sha1').update(readFileSync(join(config.webDist, 'index.html'))).digest('hex').slice(0, 12);
  } catch {
    return 'api-only';
  }
})();

export function snapshot() {
  const widgetRows = new Map(widgetQueries.all.all().map((row) => [row.topic, row]));
  const topicNames = new Set([...mqttService.topics.keys(), ...widgetRows.keys()]);

  const topics = [...topicNames].sort().map((topic) => {
    const row = widgetRows.get(topic);
    const latest = mqttService.topics.get(topic);
    return {
      topic,
      payload: latest?.payload ?? null,
      value: latest?.json ?? latest?.payload ?? null,
      lastSeen: latest?.lastSeen ?? null,
      count: latest?.count ?? 0,
      cached: latest?.cached ?? false,
      enabled: row?.enabled === 1,
      title: row?.title ?? null,
      commandTopic: row?.command_topic ?? null,
      libraryId: row?.library_id ?? null,
      overrideType: (row?.type as WidgetType | null) ?? null,
      overrideSystem: row?.system ?? null,
      overrideVisual: row?.visual ?? null,
      ...resolveWidget(topic, row),
    };
  });

  // Each view shows the enabled widgets whose system it lists. Its saved rows set their order; any shown
  // widget without a saved place goes in a row at the end.
  const shown = new Map(topics.map((t) => [t.topic, t]));
  const layouts = new Map<number, { topic: string; row: number }[]>();
  for (const { view_id, topic, row } of viewQueries.layouts.all()) {
    layouts.set(view_id, [...(layouts.get(view_id) ?? []), { topic, row }]);
  }
  const views = viewQueries.views.all().map((view) => {
    const systems: string[] = JSON.parse(view.systems);
    const isShown = (topic: string) => {
      const info = shown.get(topic);
      return !!info && info.enabled && info.system !== null && systems.includes(info.system);
    };
    const placed = layouts.get(view.id) ?? [];
    const byRow = new Map<number, string[]>();
    for (const { topic, row } of placed) {
      if (isShown(topic)) byRow.set(row, [...(byRow.get(row) ?? []), topic]);
    }
    const rows = [...byRow.keys()].sort((a, b) => a - b).map((row) => byRow.get(row) ?? []);
    const placedTopics = new Set(placed.map((p) => p.topic));
    const unplaced = topics.filter((t) => isShown(t.topic) && !placedTopics.has(t.topic)).map((t) => t.topic);
    if (unplaced.length > 0) rows.push(unplaced);
    return { id: view.id, name: view.name, systems, rows, topics: rows.flat() };
  });

  return {
    build: BUILD_ID,
    mqtt: mqttService.status,
    topics,
    views,
    libraries: libraryQueries.all.all().map(serializeLibrary),
    widgetTypes: WIDGET_TYPES,
    allVisuals: ALL_VISUALS,
    theme: readSetting('theme', THEMES, 'station'),
    topicPosition: readSetting('topicPosition', TOPIC_POSITIONS, 'top'),
    widgetFrame: readSetting('widgetFrame', WIDGET_FRAMES, 'framed'),
    appTitle: readText('appTitle', 'STATION'),
    defaultVisuals: DEFAULT_VISUAL,
    systems: systemQueries.all.all(),
    slotNames: SLOT_NAMES,
  };
}

const insertView = db.prepare<[string, number]>('INSERT INTO views (name, sort) VALUES (?, ?)');
const insertSystemView = db.prepare<[string, number, string]>('INSERT INTO views (name, sort, systems) VALUES (?, ?, ?)');
const insertViewWidget = db.prepare<[number, string, number, number]>(
  'INSERT INTO view_widgets (view_id, topic, row, sort) VALUES (?, ?, ?, ?)',
);
const setLibraryDefault = db.prepare<[number, string]>('UPDATE libraries SET is_default = ? WHERE id = ?');
const updateLibrary = db.prepare<[string, string, string]>('UPDATE libraries SET name = ?, slots = ? WHERE id = ?');

export function registerApi(app: FastifyInstance): void {
  app.setErrorHandler((error, _request, reply) => {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) app.log.error(error);
    const message = error instanceof Error ? error.message : String(error);
    reply.code(status).send({ error: message });
  });

  app.get('/api/state', async () => snapshot());

  /** The customizations as a file to download. */
  app.get('/api/config/export', async (_request, reply) => {
    reply.header('content-disposition', 'attachment; filename="dashboard-config.json"');
    return buildConfig();
  });

  /** Replaces the customizations with an exported file's. */
  app.post('/api/config/import', async (request) => {
    try {
      return await importConfig(request.body);
    } catch (err) {
      throw badRequest(err instanceof Error ? err.message : String(err));
    }
  });

  /** Recent MQTT messages, newest first. */
  app.get('/api/messages', async () => [...mqttService.feed].reverse());

  app.put('/api/settings/theme', async (request) => {
    const theme = optionalChoice((request.body as { theme?: unknown })?.theme, THEMES, 'theme');
    if (!theme) throw badRequest('theme is required');
    writeSetting('theme', theme);
    return { ok: true };
  });

  app.put('/api/settings/app-title', async (request) => {
    const title = requireString((request.body as { title?: unknown })?.title, 'title');
    if (title.length > 40) throw badRequest('title must be 40 characters or fewer');
    writeSetting('appTitle', title);
    return { ok: true };
  });

  app.put('/api/settings/widget-frame', async (request) => {
    const frame = optionalChoice((request.body as { frame?: unknown })?.frame, WIDGET_FRAMES, 'frame');
    if (!frame) throw badRequest('frame is required');
    writeSetting('widgetFrame', frame);
    return { ok: true };
  });

  app.put('/api/settings/topic-position', async (request) => {
    const position = optionalChoice((request.body as { position?: unknown })?.position, TOPIC_POSITIONS, 'position');
    if (!position) throw badRequest('position is required');
    writeSetting('topicPosition', position);
    return { ok: true };
  });

  /** Recent numeric samples for the given topics, oldest first. */
  app.post('/api/history', async (request) => {
    const topics = (request.body as { topics?: unknown })?.topics;
    if (!Array.isArray(topics) || topics.some((t) => typeof t !== 'string')) {
      throw badRequest('topics must be an array of strings');
    }
    return history.read(topics as string[]);
  });

  app.put('/api/widgets', async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const topic = requireString(body.topic, 'topic');
    const existing = widgetQueries.get.get(topic);
    const type = optionalChoice(body.type, WIDGET_TYPES, 'type');
    const system = systemChoice(body.system);
    const next = {
      topic,
      enabled: body.enabled === undefined ? (existing?.enabled ?? 0) : body.enabled ? 1 : 0,
      type: type === undefined ? (existing?.type ?? null) : type,
      system: system === undefined ? (existing?.system ?? null) : system,
      title: body.title === undefined ? (existing?.title ?? null) : (String(body.title).trim() || null),
      command_topic:
        body.commandTopic === undefined ? (existing?.command_topic ?? null) : (String(body.commandTopic).trim() || null),
      library_id: body.libraryId === undefined ? (existing?.library_id ?? null) : libraryId(body.libraryId),
      visual:
        body.visual === undefined
          ? (existing?.visual ?? null)
          : (optionalChoice(body.visual, ALL_VISUALS, 'visual') ?? null),
    };
    widgetQueries.upsert.run(next);
    bus.emit('changed');
    return { ok: true };
  });

  app.post('/api/widgets/bulk', async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    if (!Array.isArray(body.topics) || body.topics.some((t) => typeof t !== 'string')) {
      throw badRequest('topics must be an array of strings');
    }
    const id = libraryId(body.libraryId);
    db.transaction(() => {
      for (const topic of body.topics as string[]) {
        const existing = widgetQueries.get.get(topic);
        widgetQueries.upsert.run({
          topic,
          enabled: existing?.enabled ?? 1,
          type: existing?.type ?? null,
          system: existing?.system ?? null,
          title: existing?.title ?? null,
          command_topic: existing?.command_topic ?? null,
          library_id: id,
          visual: existing?.visual ?? null,
        });
      }
    })();
    bus.emit('changed');
    return { ok: true };
  });

  app.post('/api/command', async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const topic = requireString(body.topic, 'topic');
    if (body.state !== 'ON' && body.state !== 'OFF') throw badRequest('state must be ON or OFF');
    const row = widgetQueries.get.get(topic);
    const latest = mqttService.topics.get(topic);
    const target = row?.command_topic ?? `${topic}/set`;
    try {
      await mqttService.publish(target, commandPayload(latest?.json ?? null, body.state));
    } catch (err) {
      throw new HttpError(502, err instanceof Error ? err.message : 'Publish failed');
    }
    return { ok: true, topic: target };
  });

  app.post('/api/views', async (request) => {
    const name = requireString((request.body as { name?: unknown })?.name, 'name');
    const next = (viewQueries.nextViewSort.get()?.next ?? 1);
    const id = Number(insertView.run(name, next).lastInsertRowid);
    bus.emit('changed');
    return { id };
  });

  /** Adds a system, with a view of its own named after it. */
  app.post('/api/systems', async (request) => {
    const label = requireString((request.body as { label?: unknown })?.label, 'label');
    const id = systemIdFor(label);
    const viewId = db.transaction(() => {
      systemQueries.insert.run(id, label.toUpperCase(), systemQueries.nextSort.get()?.next ?? 1);
      const view = insertSystemView.run(label, viewQueries.nextViewSort.get()?.next ?? 1, JSON.stringify([id]));
      return Number(view.lastInsertRowid);
    })();
    bus.emit('changed');
    return { id, viewId };
  });

  app.patch<{ Params: { id: string } }>('/api/systems/:id', async (request) => {
    const id = request.params.id;
    if (!isSystem(id)) throw new HttpError(404, 'System not found');
    const label = requireString((request.body as { label?: unknown })?.label, 'label');
    const previous = systemQueries.get.get(id)!.label;
    db.transaction(() => {
      systemQueries.rename.run(label.toUpperCase(), id);
      // A view made for this system alone takes the new name too, when it still has the old one.
      for (const view of viewQueries.views.all()) {
        const systems: string[] = JSON.parse(view.systems);
        if (systems.length === 1 && systems[0] === id && view.name.toUpperCase() === previous) {
          db.prepare('UPDATE views SET name = ? WHERE id = ?').run(label, view.id);
        }
      }
    })();
    bus.emit('changed');
    return { ok: true };
  });

  /**
   * Removes a system. Its widgets fall back to their type's default. A view that showed only this system
   * is removed with it; a view that showed other systems too just stops listing it.
   */
  app.delete<{ Params: { id: string } }>('/api/systems/:id', async (request) => {
    const id = request.params.id;
    if (!isSystem(id)) throw new HttpError(404, 'System not found');
    db.transaction(() => {
      db.prepare('UPDATE widgets SET system = NULL WHERE system = ?').run(id);
      for (const view of viewQueries.views.all()) {
        const systems: string[] = JSON.parse(view.systems);
        if (!systems.includes(id)) continue;
        if (systems.length === 1) {
          db.prepare('DELETE FROM views WHERE id = ?').run(view.id);
        } else {
          db.prepare('UPDATE views SET systems = ? WHERE id = ?').run(JSON.stringify(systems.filter((s) => s !== id)), view.id);
        }
      }
      systemQueries.remove.run(id);
    })();
    bus.emit('changed');
    return { ok: true };
  });

  /** Renames a view and/or sets the systems whose widgets it shows. */
  app.patch<{ Params: { id: string } }>('/api/views/:id', async (request) => {
    const view = viewQueries.view.get(Number(request.params.id));
    if (!view) throw new HttpError(404, 'View not found');
    const body = (request.body ?? {}) as { name?: unknown; systems?: unknown };
    const name = body.name === undefined ? view.name : requireString(body.name, 'name');
    let systems = view.systems;
    if (body.systems !== undefined) {
      if (!Array.isArray(body.systems) || body.systems.some((s) => !isSystem(s as string))) {
        throw badRequest('systems must be a list of known systems');
      }
      systems = JSON.stringify([...new Set(body.systems as string[])]);
    }
    db.prepare('UPDATE views SET name = ?, systems = ? WHERE id = ?').run(name, systems, view.id);
    bus.emit('changed');
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/api/views/:id', async (request) => {
    db.prepare('DELETE FROM views WHERE id = ?').run(Number(request.params.id));
    bus.emit('changed');
    return { ok: true };
  });

  /** Replaces a view's saved layout: rows of widgets, each row ordered left to right. */
  app.put<{ Params: { id: string } }>('/api/views/:id/layout', async (request) => {
    const viewId = Number(request.params.id);
    if (!viewQueries.view.get(viewId)) throw new HttpError(404, 'View not found');
    const rows = (request.body as { rows?: unknown })?.rows;
    if (!Array.isArray(rows) || rows.some((row) => !Array.isArray(row) || row.some((t) => typeof t !== 'string'))) {
      throw badRequest('rows must be an array of arrays of strings');
    }
    const flat = (rows as string[][]).flat();
    if (new Set(flat).size !== flat.length) throw badRequest('a widget can appear only once in a view');
    db.transaction(() => {
      db.prepare('DELETE FROM view_widgets WHERE view_id = ?').run(viewId);
      (rows as string[][]).forEach((row, rowIndex) =>
        row.forEach((topic, sort) => insertViewWidget.run(viewId, topic, rowIndex, sort)),
      );
    })();
    bus.emit('changed');
    return { ok: true };
  });

  app.post('/api/libraries', async (request) => {
    const body = (request.body ?? {}) as { url?: unknown; name?: unknown };
    const url = requireString(body.url, 'url');
    try {
      new URL(url);
    } catch {
      throw badRequest('url is not a valid URL');
    }
    const row = createLibrary(url, typeof body.name === 'string' ? body.name : undefined);
    bus.emit('changed');
    return serializeLibrary(row);
  });

  app.patch<{ Params: { id: string } }>('/api/libraries/:id', async (request, reply) => {
    const row = libraryQueries.get.get(request.params.id);
    if (!row) return reply.code(404).send({ error: 'Library not found' });
    const body = (request.body ?? {}) as { name?: unknown; slots?: unknown; isDefault?: unknown };
    const exports = JSON.parse(row.exports) as string[];

    const slots = JSON.parse(row.slots) as Partial<Record<SlotName, string>>;
    if (body.slots !== undefined) {
      for (const [slot, exported] of Object.entries(body.slots as Record<string, unknown>)) {
        if (!(SLOT_NAMES as readonly string[]).includes(slot)) throw badRequest(`Unknown slot ${slot}`);
        if (exported === null || exported === '') {
          delete slots[slot as SlotName];
        } else if (typeof exported === 'string' && exports.includes(exported)) {
          slots[slot as SlotName] = exported;
        } else {
          throw badRequest(`${String(exported)} is not an export of this library`);
        }
      }
    }
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : row.name;
    updateLibrary.run(name, JSON.stringify(slots), row.id);

    if (body.isDefault === true) {
      db.transaction(() => {
        libraryQueries.clearDefault.run();
        setLibraryDefault.run(1, row.id);
      })();
    }
    bus.emit('changed');
    return serializeLibrary(libraryQueries.get.get(row.id)!);
  });

  app.delete<{ Params: { id: string } }>('/api/libraries/:id', async (request) => {
    if (!libraryQueries.get.get(request.params.id)) throw new HttpError(404, 'Library not found');
    widgetQueries.clearLibrary.run(request.params.id);
    await deleteLibrary(request.params.id);
    bus.emit('changed');
    return { ok: true };
  });

  app.get<{ Params: { id: string; file: string } }>('/libs/:id/:file', async (request, reply) => {
    const { id, file } = request.params;
    const known = file === 'index.js' || file === 'index.css';
    if (!known || !/^[a-f0-9-]+$/.test(id) || !libraryQueries.get.get(id)) {
      return reply.code(404).send({ error: 'Not found' });
    }
    const path = libraryDistFile(id, file);
    if (!existsSync(path)) return reply.code(404).send({ error: 'Not built' });
    reply.header('cache-control', 'no-cache');
    return reply.type(file.endsWith('.js') ? 'text/javascript' : 'text/css').send(createReadStream(path));
  });
}
