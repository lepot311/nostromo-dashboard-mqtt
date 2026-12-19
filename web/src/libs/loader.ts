import { useEffect, useState } from 'react';
import type { LibraryInfo } from '../types';

export type LibraryModule = Record<string, unknown>;

const pending = new Map<string, Promise<LibraryModule>>();

/** Loads a built library bundle once per build version and attaches its stylesheet. */
export function loadLibrary(library: LibraryInfo): Promise<LibraryModule> {
  const key = `${library.id}-${library.version}`;
  const cached = pending.get(key);
  if (cached) return cached;

  const stylesheetId = `library-css-${library.id}`;
  let link = document.getElementById(stylesheetId) as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.id = stylesheetId;
    link.rel = 'stylesheet';
    document.head.append(link);
  }
  link.href = `/libs/${library.id}/index.css?v=${library.version}`;

  const promise = import(/* @vite-ignore */ `/libs/${library.id}/index.js?v=${library.version}`) as Promise<LibraryModule>;
  pending.set(key, promise);
  return promise;
}

/** Loads every ready library and returns their modules keyed by library id. */
export function useLibraryModules(libraries: LibraryInfo[]): Record<string, LibraryModule> {
  const [modules, setModules] = useState<Record<string, LibraryModule>>({});
  const readyKey = libraries
    .filter((library) => library.status === 'ready')
    .map((library) => `${library.id}-${library.version}`)
    .join('|');

  useEffect(() => {
    let cancelled = false;
    const ready = libraries.filter((library) => library.status === 'ready');
    Promise.all(
      ready.map(async (library) => [library.id, await loadLibrary(library)] as const),
    )
      .then((entries) => {
        if (!cancelled) setModules(Object.fromEntries(entries));
      })
      .catch((err: unknown) => console.error('Failed to load component library', err));
    return () => {
      cancelled = true;
    };
    // readyKey captures the libraries that matter; the full array would re-run on every state refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyKey]);

  return modules;
}
