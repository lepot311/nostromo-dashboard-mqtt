import { EventEmitter } from 'node:events';

/** Fires 'changed' whenever dashboard configuration changes, so connected browsers reload their state. */
export const bus = new EventEmitter();
