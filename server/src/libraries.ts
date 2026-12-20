import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { basename, dirname, isAbsolute, join, normalize } from 'node:path';
import { promisify } from 'node:util';
import * as esbuild from 'esbuild';
import { extract } from 'tar';
import { bus } from './bus';
import { config } from './config';
import { db, libraryQueries, type LibraryRow } from './db';

const execFileAsync = promisify(execFile);

/** Slots the dashboard renders through. A library fills a slot with one of its exports. */
export const SLOT_NAMES = [
  'Shell',
  'Switch',
  'Meter',
  'Progress',
  'StatTile',
  'StatusPlate',
  'LineChart',
  'AreaChart',
  'LevelBars',
  'Waveform',
  'HexField',
  'AlertFlash',
  'Flow',
] as const;
export type SlotName = (typeof SLOT_NAMES)[number];

const MAX_REGISTRY_ITEMS = 60;
const GITHUB_RE = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([\w./-]+))?\/?$/;
const PACKAGE_RE = /^(@[\w.-]+\/)?[\w.-]+(@[\w.^~<>=*-]+)?$/;
const ENTRY_CANDIDATES = ['src/index.ts', 'src/index.tsx', 'src/index.js', 'src/index.jsx', 'index.ts', 'index.tsx', 'index.js', 'index.jsx'];
const CODE_FILE = /\.(tsx?|jsx?|css)$/;

// React and friends are not bundled. The browser already has them, so imports resolve to shims that read from it.
const REACT_EXPORTS = [
  'Children', 'Component', 'Fragment', 'PureComponent', 'StrictMode', 'Suspense', 'cloneElement', 'createContext',
  'createElement', 'createRef', 'forwardRef', 'isValidElement', 'lazy', 'memo', 'startTransition', 'use', 'useActionState',
  'useCallback', 'useContext', 'useDebugValue', 'useDeferredValue', 'useEffect', 'useId', 'useImperativeHandle',
  'useInsertionEffect', 'useLayoutEffect', 'useMemo', 'useOptimistic', 'useReducer', 'useRef', 'useState',
  'useSyncExternalStore', 'useTransition', 'version',
];
const REACT_SHIMS: Record<string, string> = {
  react: `const R = globalThis.__DASH_REACT__.React;\nexport default R;\nexport const { ${REACT_EXPORTS.join(', ')} } = R;\n`,
  'react-dom': `const D = globalThis.__DASH_REACT__.ReactDOM;\nexport default D;\nexport const { createPortal, flushSync } = D;\n`,
  'react-dom/client': `const C = globalThis.__DASH_REACT__.ReactDOMClient;\nexport const { createRoot, hydrateRoot } = C;\n`,
  'react/jsx-runtime': `const J = globalThis.__DASH_REACT__.jsxRuntime;\nexport const { jsx, jsxs, Fragment } = J;\n`,
};
// next/font/google is replaced by a stub so Next-only font files still bundle outside Next.
const NEXT_FONTS = [
  'Archivo', 'Barlow_Condensed', 'Courier_Prime', 'Geist', 'Geist_Mono', 'League_Gothic', 'Newsreader',
  'Share_Tech_Mono', 'Shippori_Mincho_B1',
];
const FONT_STUB = `const font = () => ({ className: '', variable: '', style: {} });\n${NEXT_FONTS.map((n) => `export const ${n} = font;`).join('\n')}\nexport default font;\n`;

export function libraryDir(id: string): string {
  return join(config.dataDir, 'libraries', id);
}

export function libraryDistFile(id: string, file: 'index.js' | 'index.css'): string {
  return join(libraryDir(id), 'dist', file);
}

/** Picks the export each slot should use, preferring the Eva-prefixed name. */
export function autoSlots(exports: string[]): Partial<Record<SlotName, string>> {
  const slots: Partial<Record<SlotName, string>> = {};
  for (const slot of SLOT_NAMES) {
    const match = [`Eva${slot}`, slot].find((name) => exports.includes(name));
    if (match) slots[slot] = match;
  }
  return slots;
}

/** Fills in slots for libraries built before a slot existed. Explicit choices always win. */
export function backfillSlots(): void {
  const update = db.prepare<[string, string]>('UPDATE libraries SET slots = ? WHERE id = ?');
  for (const row of libraryQueries.all.all()) {
    if (row.status !== 'ready') continue;
    const merged = JSON.stringify({
      ...autoSlots(JSON.parse(row.exports) as string[]),
      ...(JSON.parse(row.slots) as Partial<Record<SlotName, string>>),
    });
    if (merged !== row.slots) update.run(merged, row.id);
  }
}

/** Builds in progress, by library id, so an import can wait for a library to be ready. */
const builds = new Map<string, Promise<void>>();

/** Resolves once a library's build has finished, whether it succeeded or failed. */
export function libraryBuild(id: string): Promise<void> {
  return builds.get(id) ?? Promise.resolve();
}

export function createLibrary(url: string, name?: string): LibraryRow {
  if (!url.startsWith('https://')) throw new Error('Library URL must use https');
  const kind = GITHUB_RE.test(url) ? 'github' : 'registry';
  const id = randomUUID().slice(0, 8);
  libraryQueries.insert.run({
    id,
    name: name?.trim() || defaultName(url),
    source_url: url,
    kind,
    created_at: new Date().toISOString(),
  });
  builds.set(id, buildLibrary(id));
  return libraryQueries.get.get(id)!;
}

export async function deleteLibrary(id: string): Promise<void> {
  libraryQueries.delete.run(id);
  await rm(libraryDir(id), { recursive: true, force: true });
}

function defaultName(url: string): string {
  const github = GITHUB_RE.exec(url);
  if (github) return github[2];
  return new URL(url).hostname;
}

async function buildLibrary(id: string): Promise<void> {
  const row = libraryQueries.get.get(id);
  if (!row) return;
  const dir = libraryDir(id);
  try {
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    const source = row.kind === 'github' ? await fetchGithub(row.source_url, dir) : await fetchRegistry(row.source_url, dir);
    const exports = await bundle(dir, source.srcDir, source.entry);
    libraryQueries.finish.run({
      id,
      status: 'ready',
      error: null,
      exports: JSON.stringify(exports),
      slots: JSON.stringify(autoSlots(exports)),
      version: Date.now(),
    });
  } catch (err) {
    libraryQueries.finish.run({
      id,
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
      exports: '[]',
      slots: '{}',
      version: 0,
    });
  } finally {
    bus.emit('changed');
  }
}

interface Source {
  srcDir: string;
  entry: string;
}

interface RegistryFile {
  path?: string;
  target?: string;
  content?: string;
}

interface RegistryItem {
  name: string;
  files?: RegistryFile[];
  registryDependencies?: string[];
  dependencies?: string[];
}

/** Fetches a shadcn-style registry item and everything it depends on, then writes its files into the library. */
async function fetchRegistry(url: string, dir: string): Promise<Source> {
  const srcDir = join(dir, 'src');
  await mkdir(srcDir, { recursive: true });

  const items = await fetchRegistryItems(url);
  const packages = new Set<string>();
  const sources: string[] = [];

  for (const item of items) {
    for (const pkg of item.dependencies ?? []) packages.add(pkg);
    for (const file of item.files ?? []) {
      if (typeof file.content !== 'string') {
        throw new Error(`${item.name}: ${file.path ?? 'file'} has no inline content`);
      }
      const rel = file.target ? safeRelative(file.target) : join('components', item.name, basename(file.path ?? 'file'));
      await mkdir(dirname(join(srcDir, rel)), { recursive: true });
      await writeFile(join(srcDir, rel), file.content);
      if (CODE_FILE.test(rel)) sources.push(rel);
    }
  }

  await installPackages(dir, [...packages]);

  const entry = join(srcDir, '__dashboard_entry.ts');
  const lines = sources.map((rel) =>
    rel.endsWith('.css') ? `import "./${rel}";` : `export * from "./${rel.replace(/\.(tsx?|jsx?)$/, '')}";`,
  );
  await writeFile(entry, lines.join('\n') + '\n');
  return { srcDir, entry };
}

async function fetchRegistryItems(rootUrl: string): Promise<RegistryItem[]> {
  const queue = [rootUrl];
  const seen = new Set<string>();
  const items: RegistryItem[] = [];

  while (queue.length > 0) {
    const url = queue.shift()!;
    if (seen.has(url)) continue;
    seen.add(url);
    if (seen.size > MAX_REGISTRY_ITEMS) throw new Error(`Registry has more than ${MAX_REGISTRY_ITEMS} items`);

    const response = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Fetching ${url} failed: HTTP ${response.status}`);
    const item = (await response.json()) as RegistryItem;
    items.push(item);

    for (const dep of item.registryDependencies ?? []) {
      queue.push(dep.startsWith('https://') ? dep : new URL(`${dep}.json`, rootUrl).toString());
    }
  }
  return items;
}

/** Downloads a GitHub repo tarball and locates its entry point. */
async function fetchGithub(url: string, dir: string): Promise<Source> {
  const match = GITHUB_RE.exec(url);
  if (!match) throw new Error('Unrecognised GitHub URL');
  const [, owner, repo, ref = 'HEAD'] = match;

  const response = await fetch(`https://codeload.github.com/${owner}/${repo}/tar.gz/${ref}`, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || !response.body) throw new Error(`GitHub download failed: HTTP ${response.status}`);

  const root = join(dir, 'repo');
  await mkdir(root, { recursive: true });
  await pipeline(Readable.fromWeb(response.body as never), extract({ cwd: root, strip: 1 }));

  const entry = ENTRY_CANDIDATES.map((candidate) => join(root, candidate)).find((path) => existsSync(path));
  if (!entry) throw new Error(`No entry point found (looked for ${ENTRY_CANDIDATES.join(', ')})`);

  if (existsSync(join(root, 'package.json'))) {
    await installPackages(root, []);
  }
  return { srcDir: join(root, 'src'), entry };
}

async function installPackages(prefix: string, packages: string[]): Promise<void> {
  const hasManifest = existsSync(join(prefix, 'package.json'));
  if (packages.length === 0 && !hasManifest) return;
  for (const pkg of packages) {
    if (!PACKAGE_RE.test(pkg)) throw new Error(`Refusing to install unusual package name: ${pkg}`);
  }
  await execFileAsync(
    'npm',
    ['install', '--prefix', prefix, '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', ...packages],
    { timeout: 300_000 },
  );
}

/** Resolves `@/...` imports to the library's src directory, the way shadcn projects do. */
function aliasPlugin(srcDir: string): esbuild.Plugin {
  return {
    name: 'dashboard-alias',
    setup(build) {
      build.onResolve({ filter: /^@\// }, async (args) => {
        const resolved = await build.resolve(join(srcDir, args.path.slice(2)), {
          kind: args.kind,
          resolveDir: srcDir,
        });
        return { path: resolved.path, external: resolved.external, errors: resolved.errors };
      });
    },
  };
}

function shimPlugin(): esbuild.Plugin {
  return {
    name: 'dashboard-shims',
    setup(build) {
      build.onResolve({ filter: /^(react|react-dom|react-dom\/client|react\/jsx-runtime|next(\/.*)?)$/ }, (args) => ({
        path: args.path,
        namespace: 'dashboard-shim',
      }));
      build.onLoad({ filter: /.*/, namespace: 'dashboard-shim' }, (args) => ({
        contents: shimSource(args.path),
        loader: 'js',
      }));
    },
  };
}

function shimSource(name: string): string {
  if (name.startsWith('next')) return name.startsWith('next/font') ? FONT_STUB : 'export default {};\n';
  return REACT_SHIMS[name] ?? '';
}

async function bundle(dir: string, srcDir: string, entry: string): Promise<string[]> {
  await mkdir(join(dir, 'dist'), { recursive: true });
  const result = await esbuild.build({
    entryPoints: [entry],
    absWorkingDir: dir,
    outfile: join(dir, 'dist', 'index.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    minify: true,
    metafile: true,
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [aliasPlugin(srcDir), shimPlugin()],
  });

  const js = Object.entries(result.metafile.outputs).find(([path]) => path.endsWith('.js'));
  if (!js) throw new Error('Build produced no JavaScript output');
  return js[1].exports ?? [];
}

function safeRelative(path: string): string {
  const normalized = normalize(path);
  if (isAbsolute(normalized) || normalized.split(/[\\/]/).includes('..') || normalized === '.') {
    throw new Error(`Unsafe file path in library: ${path}`);
  }
  return normalized;
}
