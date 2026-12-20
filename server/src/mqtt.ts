import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import mqtt, { type MqttClient } from 'mqtt';
import { config } from './config';
import { db, history, lastValueQueries } from './db';
import { numericSample, parsePayload } from './detect';

export interface TopicState {
  topic: string;
  payload: string;
  json: unknown;
  lastSeen: number;
  count: number;
  /** Numeric fields of this message, or null when it had none. */
  sample: Record<string, number> | null;
  /** True when this is the last value saved before a restart, not a message received since. */
  cached: boolean;
}

/** How often changed last values are written to the database. */
const SAVE_INTERVAL_MS = 1000;

/** One message as it arrived, kept so the message feed has something to show on open. */
export interface FeedMessage {
  topic: string;
  payload: string;
  t: number;
}

/** How many recent messages the server keeps for the feed. */
const FEED_LIMIT = 500;

export interface MqttStatus {
  connected: boolean;
  error: string | null;
}

/** Holds the MQTT connection and the latest value of every topic seen. Emits 'topic' and 'status'. */
export class MqttService extends EventEmitter {
  readonly topics = new Map<string, TopicState>();
  status: MqttStatus = { connected: false, error: null };
  /** The most recent messages, oldest first. */
  readonly feed: FeedMessage[] = [];
  private client?: MqttClient;
  /** Topics whose latest value has changed since it was last saved. */
  private unsaved = new Set<string>();

  constructor() {
    super();
    for (const row of lastValueQueries.all.all()) {
      this.topics.set(row.topic, {
        topic: row.topic,
        payload: row.payload,
        json: parsePayload(row.payload),
        lastSeen: row.t,
        count: 0,
        sample: null,
        cached: true,
      });
    }
  }

  start(): void {
    setInterval(() => this.saveValues(), SAVE_INTERVAL_MS).unref();
    this.client = mqtt.connect(config.mqttUrl, {
      username: config.mqttUsername,
      password: config.mqttPassword,
      ca: config.mqttCaFile ? readFileSync(config.mqttCaFile) : undefined,
      rejectUnauthorized: !config.mqttTlsInsecure,
      reconnectPeriod: 5000,
      clientId: `dashboard-${Math.random().toString(16).slice(2, 10)}`,
    });

    this.client.on('connect', () => {
      this.setStatus(true, null);
      this.client?.subscribe(config.mqttTopicFilters, (err) => {
        if (err) this.setStatus(false, err.message);
      });
    });
    this.client.on('error', (err) => this.setStatus(false, err.message));
    this.client.on('close', () => this.setStatus(false, this.status.error));
    this.client.on('message', (topic, buffer) => this.onMessage(topic, buffer.toString('utf8')));
  }

  publish(topic: string, payload: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.client) return reject(new Error('MQTT client not started'));
      this.client.publish(topic, payload, { qos: 1 }, (err) => (err ? reject(err) : resolve()));
    });
  }

  /** Writes the topics that changed since the last save. */
  saveValues(): void {
    if (this.unsaved.size === 0) return;
    const batch = [...this.unsaved];
    this.unsaved = new Set();
    db.transaction(() => {
      for (const topic of batch) {
        const state = this.topics.get(topic);
        if (state) lastValueQueries.upsert.run(topic, state.payload, state.lastSeen);
      }
    })();
  }

  private onMessage(topic: string, payload: string): void {
    const previous = this.topics.get(topic);
    const json = parsePayload(payload);
    const state: TopicState = {
      topic,
      payload,
      json,
      lastSeen: Date.now(),
      count: (previous?.count ?? 0) + 1,
      sample: numericSample(json, payload),
      cached: false,
    };
    this.topics.set(topic, state);
    this.unsaved.add(topic);
    this.feed.push({ topic, payload, t: state.lastSeen });
    if (this.feed.length > FEED_LIMIT) this.feed.splice(0, this.feed.length - FEED_LIMIT);
    if (state.sample) history.record(topic, state.lastSeen, state.sample);
    this.emit('topic', state);
  }

  private setStatus(connected: boolean, error: string | null): void {
    this.status = { connected, error };
    this.emit('status', this.status);
  }
}

export const mqttService = new MqttService();
